// Gives new cubes their own space on a texture, so they look right and can be painted straight away.
import { apply, exists, nice, putBytes, readBytes, statusOf, useStore } from '../core/store';
import { freePath, ownPath } from '../core/actions';
import { blank, decodeImage, encodePng, type Bitmap } from '../core/png';
import { autoUv, FACES } from '../core/three';
import { texId, texPath } from '../core/resolve';
import { composite, getDoc, commit as commitDoc, openDoc } from '../texture/docs';
import { useModels, type El, type Model } from './store';
import { texRef } from './io';

type Rect = [number, number, number, number];
/** Spots Patina filled itself. They may be reused once no version of the model needs them. */
const filled = new Map<string, Rect[]>();
const TONE: Record<string, number> = { up: 1.1, north: 1, south: 0.96, east: 0.88, west: 0.88, down: 0.74 };
let hue = 0; const nextColor = (): number[] => { const h = (18 + 67 * hue++) % 360; return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return (0.62 - 0.2 * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }); };
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const net = (e: El) => { const [w, h, d] = [0, 1, 2].map((i) => Math.max(1, Math.round(Math.abs(e.to[i] - e.from[i])))); return { w: 2 * (d + w), h: d + h, at: { up: [d, 0, w, d], down: [d + w, 0, w, d], west: [0, d, d, h], north: [d, d, w, h], east: [d + w, d, d, h], south: [2 * d + w, d, w, h] } as Record<string, Rect> }; };

function used(path: string, models: Model[], textures: Record<string, string>, S: number): Uint8Array {
  const m = new Uint8Array(S * S), k = S / 16; for (const x of models) { const tx = { ...textures, ...x.textures }; for (const e of x.elements || []) for (const [f, q] of Object.entries(e.faces)) { const id = texId(tx, q.texture); if (!id || texPath(id) !== path) continue; const uv = q.uv || autoUv(f, e.from, e.to), a = Math.max(0, Math.floor(Math.min(uv[0], uv[2]) * k + 1e-3)), b = Math.max(0, Math.floor(Math.min(uv[1], uv[3]) * k + 1e-3)), c = Math.min(S, Math.ceil(Math.max(uv[0], uv[2]) * k - 1e-3)), d = Math.min(S, Math.ceil(Math.max(uv[1], uv[3]) * k - 1e-3)); for (let j = b; j < d; j++) m.fill(1, j * S + a, j * S + c); } } return m;
}
const spot = (busy: Uint8Array, S: number, w: number, h: number): [number, number] | null => { for (let y = 0; y + h <= S; y++) next: for (let x = 0; x + w <= S; x++) { for (let j = 0; j < h; j++) for (let i = w - 1; i >= 0; i--) if (busy[(y + j) * S + x + i]) { x += i; continue next; } return [x, y]; } return null; };

/**
 * Puts each cube on its own free area of one of the model's textures. The texture grows, or a new one is made, when there is no room.
 * Growing makes a new file, so undo always finds the picture the older model used.
 */
export async function giveSpots(path: string, m: Model, textures: Record<string, string>, els: El[], color?: string): Promise<{ m: Model; els: El[]; key: string }> {
  const st = useModels.getState().all[path], versions = [m, ...(st ? [st.m, ...st.past, ...st.future] : [])], nets = els.map(net), all = { ...textures, ...m.textures }, dir = useStore.getState().caps.itemDir;
  let best: { key: string; path: string; img: Bitmap } | null = null, at: [number, number][] | null = null, img: Bitmap | null = null, S = 0;
  const pack = (busy: Uint8Array, s: number) => { const b = busy.slice(), l: [number, number][] = []; for (const n of nets) { const p = spot(b, s, n.w, n.h); if (!p) return null; l.push(p); for (let j = 0; j < n.h; j++) b.fill(1, (p[1] + j) * s + p[0], (p[1] + j) * s + p[0] + n.w); } return l; };
  const busyOf = (p: string, i: Bitmap) => { const b = used(p, versions, textures, i.w), ours = new Uint8Array(i.w * i.w); for (const [x, y, w, h] of filled.get(p) || []) for (let j = y; j < y + h; j++) ours.fill(1, j * i.w + x, j * i.w + x + w); for (let n = 0; n < b.length; n++) if (i.data[n * 4 + 3] && !ours[n]) b[n] = 1; return b; };
  for (const k of Object.keys(all)) {
    const id = k !== 'particle' && texId(all, `#${k}`), p = id && texPath(id); if (!p || !exists(p) || statusOf(p) !== 'new' || exists(`${p}.mcmeta`)) continue;
    const d = getDoc(p), i = d ? { w: d.doc.w, h: d.doc.h, data: composite(d.doc, 0) } : await decodeImage((await readBytes(p))!); if (i.w !== i.h || i.w < 16 || i.w > 256) continue;
    const l = pack(busyOf(p, i), i.w); if (l) { best = { key: k, path: p, img: i }; at = l; break; } if (!best && i.w <= 128 && filled.has(p)) best = { key: k, path: p, img: i };
  }
  const paint = (data: Uint8ClampedArray, s: number, l: [number, number][]) => els.forEach((e, n) => { const c = color ? rgb(color) : nextColor(); for (const f of FACES) { const [x, y, w, h] = nets[n].at[f]; if (!e.faces[f]) continue; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const edge = !color && w > 2 && h > 2 && (i === 0 || j === 0 || i === w - 1 || j === h - 1) ? 0.86 : 1; data.set([...c.map((v) => v * TONE[f] * edge), 255], ((l[n][1] + y + j) * s + l[n][0] + x + i) * 4); } } });
  let key: string, model = m, file: string;
  if (best && at) {
    key = best.key; S = best.img.w; file = best.path; const d = await openDoc(file); if (!d) throw new Error('That texture could not be opened.');
    // Painted into every layer's place on top, whatever layer is active, because this area is empty.
    const top = d.doc.layers[d.doc.layers.length - 1], cels = top.cels.map((c) => { const x = c.slice(); paint(x, S, at!); return x; }); commitDoc(file, { ...d.doc, layers: d.doc.layers.map((x) => x === top ? { ...x, cels } : x) });
  } else {
    S = best ? best.img.w * 2 : 32; let busy: Uint8Array; const grow = (from: Bitmap | null, s: number) => { const b = blank(s, s); if (from) for (let y = 0; y < from.h; y++) b.data.set(from.data.subarray(y * from.w * 4, (y + 1) * from.w * 4), y * s * 4); return b; };
    for (;; S *= 2) { busy = new Uint8Array(S * S); if (best) for (let y = 0; y < best.img.h; y++) busy.fill(1, y * S, y * S + best.img.w); at = pack(busy, S); if (at || S >= 512) break; } if (!at) throw new Error('These pieces are too big for one texture.');
    img = grow(best?.img || null, S); paint(img.data, S, at); file = freePath(best ? best.path.replace(/(_\d+)?\.png$/, '.png') : ownPath(`textures/${dir}`, `${nice(path)} paint`, '.png')); await apply([putBytes(file, encodePng(img))]);
    if (best) { const old = best.path, k = best.img.w / S, tx = all, keys = Object.keys(all).filter((x) => { const id = texId(tx, `#${x}`); return id && texPath(id) === old; }); key = best.key; filled.set(file, [...(filled.get(old) || [])]); model = { ...m, textures: { ...m.textures, ...Object.fromEntries(keys.map((x) => [x, texRef(file)])) }, elements: (m.elements || []).map((e) => ({ ...e, faces: Object.fromEntries(Object.entries(e.faces).map(([f, q]) => { const id = texId(tx, q.texture); return [f, id && texPath(id) === old ? { ...q, uv: (q.uv || autoUv(f, e.from, e.to)).map((v) => v * k) } : q]; })) })) }; }
    else { let n = 0; while (String(n) in all) n++; key = String(n); model = { ...m, textures: { ...m.textures, [key]: texRef(file), ...(all.particle ? {} : { particle: texRef(file) }) } }; }
  }
  const k = 16 / S; filled.set(file, [...(filled.get(file) || []), ...nets.map((n, i): Rect => [at![i][0], at![i][1], n.w, n.h])]);
  return { m: model, key, els: els.map((e, i) => ({ ...e, faces: Object.fromEntries(Object.entries(e.faces).map(([f, q]) => { const [x, y, w, h] = nets[i].at[f], a = at![i]; const { rotation: _, tintindex: _t, ...rest } = q; return [f, { ...rest, uv: [(a[0] + x) * k, (a[1] + y) * k, (a[0] + x + w) * k, (a[1] + y + h) * k], texture: `#${key}` }]; })) })) };
}
