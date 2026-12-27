// Quick changes to the selected pieces: turning, mirroring, dropping, and cutting overlaps.
import * as THREE from 'three';
import { getRotation, setRotation, updEls, type El, type Model } from './store';
import { bounds, shift, spin } from './Viewport';
import { autoUv, texCanvas } from '../core/three';
import { texId, texPath } from '../core/resolve';
import { euler, turnFaces } from '../../shared/blockbench.js';
import { cutOverlaps } from '../../shared/cut.js';

const withUv = (e: El) => Object.fromEntries(Object.entries(e.faces).map(([f, q]) => [f, { ...q, uv: q.uv || autoUv(f, e.from, e.to) }]));
/** A clean 90° turn. Straight cubes stay straight, so this works in every Minecraft version. */
export function quarter(m: Model, sel: number[], axis: number, dir: number, free: boolean): { m: Model; skipped: number } {
  const a = [0, 0, 0]; a[axis] = 90 * dir; const R = euler(...(a as [number, number, number])).map((v) => Math.round(v) || 0), { lo, hi } = bounds(m.elements || [], sel), c = lo.map((v, i) => (v + hi[i]) / 2), at = (p: number[]) => [0, 3, 6].map((r, i) => R[r] * (p[0] - c[0]) + R[r + 1] * (p[1] - c[1]) + R[r + 2] * (p[2] - c[2]) + c[i]);
  let skipped = 0, out = updEls(m, sel, (e) => { if (e.rotation) return e; const p = at(e.from), q = at(e.to); return { ...e, from: p.map((v, i) => Math.min(v, q[i])), to: p.map((v, i) => Math.max(v, q[i])), faces: turnFaces(withUv(e), R) }; });
  const turned = sel.filter((i) => m.elements![i].rotation); if (turned.length) { if (free) out = spin(out, turned, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().setComponent(axis, 1), (Math.PI / 2) * dir), new THREE.Vector3(c[0], c[1], c[2]), true); else skipped = turned.length; }
  const b = bounds(out.elements!, sel), d = b.lo.map((v, i) => v < -16 ? -16 - v : b.hi[i] > 32 ? 32 - b.hi[i] : 0); return { m: d.some(Boolean) ? shift(out, sel, d) : out, skipped };
}
/** The same piece on the other side of the model. */
export function mirror(x: El, free: boolean): El {
  const f = x.faces, sw: any = { ...f }; delete sw.east; delete sw.west; if (f.west) sw.east = f.west; if (f.east) sw.west = f.east; for (const [to, from] of [['north', 'north'], ['south', 'south'], ['up', 'up'], ['down', 'down'], ['east', 'west'], ['west', 'east']]) if (sw[to]) { const u = sw[to].uv || autoUv(from, x.from, x.to), r = sw[to].rotation; sw[to] = { ...sw[to], uv: r === 90 || r === 270 ? [u[0], u[3], u[2], u[1]] : [u[2], u[1], u[0], u[3]] }; }
  const r = getRotation(x), o = x.rotation?.origin, y: El = { ...x, from: [16 - x.to[0], x.from[1], x.from[2]], to: [16 - x.from[0], x.to[1], x.to[2]], faces: sw }; return o ? setRotation({ ...y, rotation: { ...x.rotation, origin: [16 - o[0], o[1], o[2]] } }, { x: r.x, y: -r.y, z: -r.z }, free) : y;
}
/** Lets the pieces fall until they touch something, or the floor. */
export function drop(m: Model, sel: number[]): Model {
  const els = m.elements || [], { lo, hi } = bounds(els, sel); let to = lo[1] < 0 ? lo[1] : 0; els.forEach((e, i) => { if (sel.includes(i) || e.hidden) return; const b = bounds(els, [i]); if (b.hi[1] <= lo[1] + 1e-3 && b.hi[1] > to && [0, 2].every((k) => Math.min(b.hi[k], hi[k]) - Math.max(b.lo[k], lo[k]) > 1e-3)) to = b.hi[1]; }); if (lo[1] < 0) to = 0;
  return shift(m, sel, [0, to - lo[1], 0]);
}
export const centre = (m: Model, sel: number[]) => { const { lo, hi } = bounds(m.elements || [], sel); return shift(m, sel, [8 - (lo[0] + hi[0]) / 2, 0, 8 - (lo[2] + hi[2]) / 2]); };

/** Trims pieces that run into each other. See-through pieces, like hats and glass, never cut others. */
export async function cut(m: Model, textures: Record<string, string>, only?: number[]) {
  const els = (m.elements || []).map((e) => ({ ...e, faces: withUv(e) })), px = new Map<string, ImageData | null>();
  for (const e of els) for (const q of Object.values(e.faces)) { const id = texId(textures, q.texture); if (id && !px.has(id)) { const c = await texCanvas(texPath(id)); px.set(id, c && c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)); } }
  const known = new Map<El, boolean>(), solid = (e: El) => { let v = known.get(e); if (v === undefined) { let all = 0, clear = 0; for (const q of Object.values(e.faces)) { const d = px.get(texId(textures, q.texture) || ''); if (!d) continue; const u = q.uv!, X = (n: number, s: number) => (n * s) / 16, x0 = Math.floor(X(Math.min(u[0], u[2]), d.width) + 1e-3), x1 = Math.max(x0 + 1, Math.ceil(X(Math.max(u[0], u[2]), d.width) - 1e-3)), y0 = Math.floor(X(Math.min(u[1], u[3]), d.height) + 1e-3), y1 = Math.max(y0 + 1, Math.ceil(X(Math.max(u[1], u[3]), d.height) - 1e-3)); for (let y = Math.max(0, y0); y < Math.min(d.height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(d.width, x1); x++) { all++; if (d.data[(y * d.width + x) * 4 + 3] < 250) clear++; } } v = Object.keys(e.faces).length > 2 && clear <= all * 0.08; known.set(e, v); } return v; };
  const list = only?.length && only.length > 1 ? only : undefined, r = cutOverlaps(els, solid, list), clear = r.cut ? 0 : cutOverlaps(els, () => true, list).cut;
  return { ...r, clear, m: { ...m, elements: r.elements as El[] } };
}
