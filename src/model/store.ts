import { create } from 'zustand';
import { apply, closers, oops, readJson, useStore } from '../core/store';
import { flushers } from '../texture/docs';
import { dropHooks } from '../core/actions';
import { autoUv, FACES } from '../core/three';
import type { Element } from '../core/resolve';

export interface El extends Element { group?: string; hidden?: boolean }
export interface Model { parent?: string; textures: Record<string, any>; elements?: El[]; display?: Record<string, any>; [k: string]: any }
export interface MState { path: string; m: Model; past: Model[]; future: Model[]; sel: number[]; face: string; dirty: boolean }
export const useModels = create<{ all: Record<string, MState> }>(() => ({ all: {} }));
const G = useModels.getState;
const patch = (p: string, x: Partial<MState>) => { if (G().all[p]) useModels.setState((s) => ({ all: { ...s.all, [p]: { ...s.all[p], ...x } } })); };

export function load(j: any): Model {
  const { groups, ...m } = j; const el = m.elements?.map((e: El) => ({ ...e, faces: e.faces || {} }));
  const walk = (g: any, name: string) => { for (const c of g.children || []) typeof c === 'number' ? el?.[c] && (el[c].group = name) : walk(c, name || c.name); };
  for (const g of groups || []) if (typeof g === 'object') walk(g, g.name || 'Group');
  return { ...m, textures: m.textures || {}, ...(el ? { elements: el } : {}) };
}
/** Plain Minecraft JSON. Groups use the same extra key Blockbench writes; the game ignores it. */
export function save(m: Model): any {
  const { elements, textures, ...r } = m, out: any = { ...r }; if (Object.keys(textures).length) out.textures = textures;
  if (elements) {
    const n = (x: number[]) => x.map((v) => Math.round(v * 1e4) / 1e4);
    out.elements = elements.map(({ group: _g, hidden: _h, ...e }) => ({ ...e, from: n(e.from), to: n(e.to), faces: Object.fromEntries(Object.entries(e.faces).map(([k, f]) => [k, f.uv ? { ...f, uv: n(f.uv) } : f])) }));
    const names = [...new Set(elements.map((e) => e.group).filter(Boolean))]; if (names.length) out.groups = [...names.map((name) => ({ name, origin: [8, 8, 8], color: 0, children: elements.flatMap((e, i) => e.group === name ? [i] : []) })), ...elements.flatMap((e, i) => e.group ? [] : [i])];
  }
  return out;
}
export async function openModel(path: string) { if (G().all[path]) return true; const id = useStore.getState().projectId, j = await readJson(path); if (!j || id !== useStore.getState().projectId) return !!j; useModels.setState((s) => ({ all: { ...s.all, [path]: { path, m: load(j), past: [], future: [], sel: j.elements?.length ? [0] : [], face: 'north', dirty: false } } })); return true; }
const timers = new Map<string, any>(), busy = new Set<Promise<any>>();
const touch = (p: string) => { patch(p, { dirty: true }); clearTimeout(timers.get(p)); timers.set(p, setTimeout(() => flush(p), 500)); };
function flush(p: string) { clearTimeout(timers.get(p)); const s = G().all[p]; if (!s?.dirty) return; patch(p, { dirty: false }); const q = apply([{ op: 'put', path: p, json: save(s.m) }]).catch(oops).finally(() => busy.delete(q)); busy.add(q); }
flushers.add(async () => { Object.keys(G().all).forEach(flush); await Promise.all(busy); });
closers.add(() => useModels.setState({ all: {} }));
dropHooks.revert.add((p) => { clearTimeout(timers.get(p)); if (G().all[p]) useModels.setState((s) => { const { [p]: _, ...all } = s.all; return { all }; }); });

export const live = (p: string, m: Model) => patch(p, { m });
export function commit(p: string, m: Model, base?: Model, sel?: number[]) { const s = G().all[p]; if (!s) return; patch(p, { m, past: [...s.past.slice(-149), base || s.m], future: [], ...(sel ? { sel } : {}) }); touch(p); }
export function step(p: string, back: boolean) { const s = G().all[p], l = back ? s?.past : s?.future; if (!l?.length) return; const m = l[l.length - 1], was = s.m.elements || [], now = m.elements || [], n = now.length, came = n > was.length ? now.flatMap((e, i) => was.includes(e) ? [] : [i]) : [];
  // Pieces that come back are selected, so you can carry on with them.
  patch(p, { m, sel: came.length && came.length <= n - was.length ? came : s.sel.filter((i) => i < n), past: back ? s.past.slice(0, -1) : [...s.past, s.m], future: back ? [...s.future, s.m] : s.future.slice(0, -1) }); touch(p); }
export const select = (p: string, sel: number[]) => patch(p, { sel });
export const setFace = (p: string, face: string) => patch(p, { face });
export const updEls = (m: Model, idx: number[], fn: (e: El, i: number) => El): Model => ({ ...m, elements: (m.elements || []).map((e, i) => idx.includes(i) ? fn(e, i) : e) });
export function addEls(p: string, els: El[], more: Partial<Model> = {}) { const s = G().all[p], n = s.m.elements || []; commit(p, { ...s.m, ...more, elements: [...n, ...els] }, undefined, els.map((_, i) => n.length + i)); }
export function cube(from: number[], to: number[], tex: string, name = 'Cube'): El { return { name, from, to, faces: Object.fromEntries(FACES.map((f) => [f, { uv: autoUv(f, from, to).map((x) => Math.min(16, Math.max(0, x))), texture: tex }])) }; }
export function setRotation(e: El, r: { x: number; y: number; z: number }, free: boolean): El {
  const o = e.rotation?.origin || [0, 1, 2].map((i) => (e.from[i] + e.to[i]) / 2), k = (['x', 'y', 'z'] as const).filter((a) => Math.abs(r[a]) > 1e-4), extra = e.rotation?.rescale ? { rescale: true } : {};
  if (!k.length) return { ...e, rotation: undefined };
  if (k.length === 1 && Math.abs(r[k[0]]) <= 45 && (!free || r[k[0]] % 22.5 === 0)) return { ...e, rotation: { origin: o, axis: k[0], angle: free ? r[k[0]] : Math.round(r[k[0]] / 22.5) * 22.5, ...extra } };
  if (!free) { const a = k.reduce((m, x) => Math.abs(r[x]) > Math.abs(r[m]) ? x : m); return { ...e, rotation: { origin: o, axis: a, angle: Math.max(-45, Math.min(45, Math.round(r[a] / 22.5) * 22.5)), ...extra } }; }
  return { ...e, rotation: { origin: o, x: r.x, y: r.y, z: r.z, ...extra } };
}
export const getRotation = (e?: El) => { const r = e?.rotation; return !r ? { x: 0, y: 0, z: 0 } : r.axis ? { x: 0, y: 0, z: 0, [r.axis]: r.angle || 0 } as any : { x: r.x || 0, y: r.y || 0, z: r.z || 0 }; };
