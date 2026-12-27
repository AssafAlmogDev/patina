// Open texture documents. Pixel arrays are never mutated after being stored, so undo is just a
// list of earlier documents that share all unchanged pixels.
import { create } from 'zustand';
import { decodeImage, encodePng, crop, toCanvas, blank, type Bitmap } from '../core/png';
import { apply, readBytes, readJson, useStore, closers, oops, putBytes, type Op } from '../core/store';
import { publishTexture } from '../core/three';
import { dropHooks } from '../core/actions';
import { b64, unb64, api } from '../core/api';

export type Px = Uint8ClampedArray;
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'add'] as const;
export interface Layer { id: string; name: string; visible: boolean; locked: boolean; opacity: number; blend: (typeof BLENDS)[number]; cels: Px[] }
export interface Doc { w: number; h: number; layers: Layer[]; times: number[]; animated: boolean; frametime: number; interpolate: boolean; extra: any }
export interface DocState { path: string; doc: Doc; past: Doc[]; future: Doc[]; frame: number; layer: string; sel: Uint8Array | null; dirty: boolean }
export const useDocs = create<{ order: string[]; docs: Record<string, DocState> }>(() => ({ order: [], docs: {} }));
const S = useDocs.getState;
export const uid = () => Math.random().toString(36).slice(2, 9);
export const getDoc = (p: string) => S().docs[p];
export const newLayer = (name: string, w: number, h: number, frames: number, cels?: Px[]): Layer => ({ id: uid(), name, visible: true, locked: false, opacity: 1, blend: 'normal', cels: cels || Array.from({ length: frames }, () => new Uint8ClampedArray(w * h * 4)) });

const patch = (path: string, p: Partial<DocState>) => { const d = S().docs[path]; if (d) useDocs.setState((s) => ({ docs: { ...s.docs, [path]: { ...s.docs[path], ...p } } })); };

export function composite(d: Doc, f: number, skip?: (l: Layer) => boolean): Px {
  const ls = d.layers.filter((l) => l.visible && l.opacity > 0 && !skip?.(l));
  if (ls.length === 1 && ls[0].opacity === 1) return ls[0].cels[f];
  const out = new Uint8ClampedArray(d.w * d.h * 4);
  for (const l of ls) blendInto(out, l.cels[f], l.opacity, l.blend);
  return out;
}
export function blendInto(out: Px, src: Px, opacity: number, mode: Layer['blend']) {
  for (let i = 0; i < out.length; i += 4) {
    const sa = (src[i + 3] / 255) * opacity; if (sa === 0) continue;
    const da = out[i + 3] / 255, oa = sa + da * (1 - sa);
    if (sa === 1 && mode === 'normal') { out[i] = src[i]; out[i + 1] = src[i + 1]; out[i + 2] = src[i + 2]; out[i + 3] = 255; continue; }
    for (let k = 0; k < 3; k++) {
      const s = src[i + k] / 255, b = out[i + k] / 255;
      const m = mode === 'normal' ? s : mode === 'multiply' ? s * b : mode === 'screen' ? s + b - s * b : mode === 'add' ? Math.min(1, s + b) : b < 0.5 ? 2 * s * b : 1 - 2 * (1 - s) * (1 - b);
      out[i + k] = ((sa * (1 - da) * s + sa * da * m + (1 - sa) * da * b) / oa) * 255;
    }
    out[i + 3] = oa * 255;
  }
}

// ---- Loading ----
export function frameSize(w: number, h: number, a: any): [number, number] { if (!a) return [w, h]; const m = Math.min(w, h); if (a.width || a.height) return [a.width || w, a.height || h]; return [m, m]; }
export function docFromBitmap(b: Bitmap, meta: any): Doc {
  const { animation: a, ...extra } = meta || {};
  let [w, h] = frameSize(b.w, b.h, a); if (b.w % w || b.h % h) { w = b.w; h = b.h; }
  const cols = b.w / w, n = Math.max(1, cols * (b.h / h));
  const list: any[] = a?.frames?.length ? a.frames : Array.from({ length: n }, (_, i) => i);
  const cache = new Map<number, Px>(), times: number[] = [], cels: Px[] = [];
  for (const f of list) { const i = typeof f === 'object' ? f.index : f; if (!(i >= 0 && i < n)) continue; if (!cache.has(i)) cache.set(i, crop(b, (i % cols) * w, Math.floor(i / cols) * h, w, h).data); cels.push(cache.get(i)!); times.push((typeof f === 'object' && f.time) || a?.frametime || 1); }
  if (!cels.length) { cels.push(crop(b, 0, 0, w, h).data); times.push(1); }
  return { w, h, layers: [newLayer('Base', w, h, cels.length, cels)], times, animated: !!a, frametime: a?.frametime || 1, interpolate: !!a?.interpolate, extra };
}
const loading = new Map<string, Promise<DocState | null>>();
export function openDoc(path: string): Promise<DocState | null> {
  const have = S().docs[path]; if (have) return Promise.resolve(have);
  let p = loading.get(path);
  if (!p) { p = load(path).finally(() => loading.delete(path)); loading.set(path, p); }
  return p;
}
async function load(path: string): Promise<DocState | null> {
  const { overlay, projectId } = useStore.getState();
  const bytes = await readBytes(path); if (!bytes) return null;
  const mc = `${path}.mcmeta`, meta = !overlay.has(path) || overlay.has(mc) ? await readJson(mc) : null;
  let doc: Doc | null = null;
  if (overlay.has(path)) {
    const st = await api('GET', `p/${projectId}/studio/${path.split('/').map(encodeURIComponent).join('/')}`).catch(() => null);
    if (st?.layers) doc = { ...st, layers: await Promise.all(st.layers.map(async (l: any) => ({ ...l, id: uid(), cels: await Promise.all(l.cels.map(async (c: string) => (await decodeImage(unb64(c))).data)) }))) };
  }
  doc ||= docFromBitmap(await decodeImage(bytes), meta);
  if (useStore.getState().projectId !== projectId) return null;
  const st: DocState = { path, doc, past: [], future: [], frame: 0, layer: doc.layers[doc.layers.length - 1].id, sel: null, dirty: false };
  useDocs.setState((s) => ({ order: s.order.includes(path) ? s.order : [...s.order, path], docs: { ...s.docs, [path]: st } }));
  return st;
}
export function closeDoc(path: string) { flush(path); useDocs.setState((s) => { const { [path]: _, ...docs } = s.docs; return { order: s.order.filter((p) => p !== path), docs }; }); publishSoon(path, true); }

// ---- Changing ----
const pub = new Set<string>(), canv = new Map<string, HTMLCanvasElement>();
function publishSoon(path: string, closed = false) {
  if (closed) { setTimeout(() => { if (!S().docs[path]) { publishTexture(path, null); canv.delete(path); } }, 1500); return; }
  if (!pub.size) requestAnimationFrame(() => { for (const p of pub) { const d = S().docs[p]; if (!d) continue; let c = canv.get(p); if (!c) canv.set(p, (c = document.createElement('canvas'))); toCanvas({ w: d.doc.w, h: d.doc.h, data: composite(d.doc, d.frame) }, c); publishTexture(p, c); } pub.clear(); });
  pub.add(path);
}
/** Show a document without recording history (used while dragging). */
export function setLive(path: string, doc: Doc) { patch(path, { doc }); publishSoon(path); }
/** Store a finished change. `base` is the document from before a live drag. */
export function commit(path: string, doc: Doc, base?: Doc, more: Partial<DocState> = {}) {
  const d = S().docs[path]; if (!d) return; const from = base || d.doc;
  if (from === doc) return;
  const frame = Math.min(more.frame ?? d.frame, doc.times.length - 1), layer = more.layer ?? d.layer;
  const resized = from.w !== doc.w || from.h !== doc.h;
  patch(path, { sel: resized ? null : d.sel, ...more, doc, frame, layer: doc.layers.some((l) => l.id === layer) ? layer : doc.layers[doc.layers.length - 1].id, past: [...d.past.slice(-199), from], future: [] });
  touch(path);
}
function touch(path: string) { patch(path, { dirty: true }); publishSoon(path); clearTimeout(timers.get(path)); timers.set(path, setTimeout(() => flush(path), 600)); }
function step(path: string, back: boolean) {
  const d = S().docs[path]; const from = back ? d?.past : d?.future; if (!from?.length) return;
  const doc = from[from.length - 1];
  patch(path, { doc, past: back ? d.past.slice(0, -1) : [...d.past, d.doc], future: back ? [...d.future, d.doc] : d.future.slice(0, -1), frame: Math.min(d.frame, doc.times.length - 1), layer: doc.layers.some((l) => l.id === d.layer) ? d.layer : doc.layers[doc.layers.length - 1].id, sel: doc.w === d.doc.w && doc.h === d.doc.h ? d.sel : null });
  touch(path);
}
export const undo = (p: string) => step(p, true);
export const redo = (p: string) => step(p, false);
export const setFrame = (p: string, frame: number) => { patch(p, { frame }); publishSoon(p); };
export const setLayer = (p: string, layer: string) => patch(p, { layer });
export const setSel = (p: string, sel: Uint8Array | null) => patch(p, { sel: sel && sel.some(Boolean) ? sel : null });
export const cel = (d: DocState) => d.doc.layers.find((l) => l.id === d.layer)!.cels[d.frame];
export const withCel = (d: DocState, px: Px, doc = d.doc): Doc => ({ ...doc, layers: doc.layers.map((l) => l.id === d.layer ? { ...l, cels: l.cels.map((c, i) => i === d.frame ? px : c) } : l) });
/** Edits the active layer's current frame on a copy and stores it. */
export function edit(path: string, fn: (px: Px, d: DocState) => void) { const d = getDoc(path); if (!d) return; const l = d.doc.layers.find((x) => x.id === d.layer)!; if (l.locked) return; const px = cel(d).slice(); fn(px, d); commit(path, withCel(d, px)); }

// ---- Saving ----
const timers = new Map<string, any>();
const eq = (a: Px, b: Px) => { if (a === b) return true; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
/** Flattens a document into the PNG strip and the animation data Minecraft expects. */
export function build(doc: Doc): { image: Bitmap; meta: any | null } {
  const n = doc.animated ? doc.times.length : 1, uniq: Px[] = [], index: number[] = [];
  for (let i = 0; i < n; i++) { const c = composite(doc, i); let k = uniq.findIndex((u) => eq(u, c)); if (k < 0) k = uniq.push(c) - 1; index.push(k); }
  const image = blank(doc.w, doc.h * uniq.length); uniq.forEach((u, i) => image.data.set(u, i * u.length));
  const meta: any = { ...doc.extra };
  if (doc.animated) {
    const t = doc.times.slice(0, n), base = t.every((x) => x === t[0]) ? t[0] : doc.frametime, a: any = {};
    if (base !== 1) a.frametime = base; if (doc.interpolate) a.interpolate = true;
    if (doc.w !== doc.h) { a.width = doc.w; a.height = doc.h; }
    if (index.some((x, i) => x !== i) || uniq.length !== n || t.some((x) => x !== base)) a.frames = index.map((x, i) => t[i] === base ? x : { index: x, time: t[i] });
    meta.animation = a;
  }
  return { image, meta: Object.keys(meta).length ? meta : null };
}
const pack = (doc: Doc) => ({ ...doc, layers: doc.layers.map(({ id: _i, cels, ...l }) => ({ ...l, cels: cels.map((data) => b64(encodePng({ w: doc.w, h: doc.h, data }))) })) });
const pending = new Set<Promise<any>>();
export function flush(path: string) {
  clearTimeout(timers.get(path)); timers.delete(path);
  const d = S().docs[path]; if (!d?.dirty) return;
  patch(path, { dirty: false });
  const { image, meta } = build(d.doc);
  const simple = d.doc.layers.length === 1 && d.doc.layers[0].visible && d.doc.layers[0].opacity === 1 && (d.doc.animated || d.doc.times.length === 1);
  const ops: Op[] = [putBytes(path, encodePng(image)), meta ? { op: 'put', path: `${path}.mcmeta`, json: meta } : { op: 'delete', path: `${path}.mcmeta` }, { op: 'studio', path, data: simple ? null : pack(d.doc) }];
  const p = apply(ops).catch((e) => { patch(path, { dirty: true }); oops(e); }).finally(() => pending.delete(p)); pending.add(p); return p;
}
export async function flushAll() { for (const p of [...S().order]) flush(p); await Promise.all(pending); for (const f of flushers) await f(); }
/** Other editors register here so exports always include their latest edits. */
export const flushers = new Set<() => Promise<any> | void>();
closers.add(() => { for (const p of S().order) flush(p); for (const f of flushers) f(); for (const p of S().order) publishTexture(p, null); canv.clear(); useDocs.setState({ order: [], docs: {} }); });
dropHooks.flush = flushAll;
dropHooks.revert.add((path) => { clearTimeout(timers.get(path)); timers.delete(path); if (S().docs[path]) { patch(path, { dirty: false }); useDocs.setState((s) => { const { [path]: _, ...docs } = s.docs; return { order: s.order.filter((p) => p !== path), docs }; }); publishTexture(path, null); canv.delete(path); } });
addEventListener('beforeunload', (e) => { if (S().order.some((p) => S().docs[p]?.dirty)) { flushAll(); e.preventDefault(); } });

export async function createTexture(path: string, w: number, h: number, from?: Bitmap) { await apply([putBytes(path, encodePng(from || blank(w, h)))]); return path; }
