// The game's real mob, boat and chest shapes, turned into boxes this app can draw and paint on.
import * as THREE from 'three';
import { api } from '../core/api';
import { useStore, closers } from '../core/store';
import type { Element } from '../core/resolve';
import { shapeName, shapeSet } from '../../shared/shapes.js';
import { entityElements, hasShape } from './entities';

interface Box { part: string; at: number[]; size: number[]; uv: number[]; grow: number[]; mirror: boolean; chain: number[][] }
export interface Shape { w: number; h: number; boxes: Box[] }
let loaded: { key: string; p: Promise<{ from: string | null; shapes: Record<string, Shape> | null; latest?: string }> } | null = null;
export function shapes() { const { projectId, meta } = useStore.getState(), key = `${projectId}|${meta?.version}`; if (loaded?.key !== key) { const p = api('GET', `p/${projectId}/shapes`).catch(() => ({ from: null, shapes: null })); loaded = { key, p }; } return loaded!.p; }
export const forgetShapes = () => { loaded = null; };
closers.add(forgetShapes);

const F = new THREE.Matrix4().set(-1, 0, 0, 0, 0, -1, 0, 24, 0, 0, 1, 0, 0, 0, 0, 1); // the game builds mobs upside down
export function shapeElements(list: Shape[]): Element[] {
  const raw: { e: Element; m: THREE.Matrix4 }[] = [], box = new THREE.Box3(), v = new THREE.Vector3();
  for (const s of list) for (const b of s.boxes) {
    const m = new THREE.Matrix4(); for (const [x, y, z, rx, ry, rz, sx, sy, sz] of b.chain) m.multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX'))).multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    const M = F.clone().multiply(m).multiply(F), [w, h, d] = b.size, [u, t] = b.uv, kx = 16 / (s.w || 64), ky = 16 / (s.h || 32);
    const uv = (x: number, y: number, a: number, c: number, fx = false, fy = false) => { let q = [x, y, x + a, y + c]; if (fx !== b.mirror) q = [q[2], q[1], q[0], q[3]]; if (fy) q = [q[0], q[3], q[2], q[1]]; return [q[0] * kx, q[1] * ky, q[2] * kx, q[3] * ky]; };
    const side = [uv(u, t + d, d, h), uv(u + d + w, t + d, d, h)]; if (b.mirror) side.reverse();
    const lo = b.at.map((n, i) => n - b.grow[i]), hi = b.at.map((n, i) => n + b.size[i] + b.grow[i]), from = [-hi[0], 24 - hi[1], lo[2]], to = [-lo[0], 24 - lo[1], hi[2]], T = '#t';
    raw.push({ m: M, e: { name: b.part.replace(/_/g, ' '), from, to, faces: { north: { uv: uv(u + d, t + d, w, h), texture: T }, south: { uv: uv(u + 2 * d + w, t + d, w, h), texture: T }, east: { uv: side[0], texture: T }, west: { uv: side[1], texture: T }, up: { uv: uv(u + d, t, w, d, true, true), texture: T }, down: { uv: uv(u + d + w, t, w, d, true), texture: T } } } });
    for (let i = 0; i < 8; i++) box.expandByPoint(v.set(i & 1 ? to[0] : from[0], i & 2 ? to[1] : from[1], i & 4 ? to[2] : from[2]).applyMatrix4(M));
  }
  if (!raw.length) return []; const size = box.getSize(new THREE.Vector3()), S = Math.min(1.6, 24 / Math.max(size.x, size.y, size.z)), c = box.getCenter(new THREE.Vector3());
  const A = new THREE.Matrix4().makeTranslation(8, 0, 8).multiply(new THREE.Matrix4().makeScale(S, S, S)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  return raw.map(({ e, m }) => ({ ...e, matrix: A.clone().multiply(m).elements.slice() }));
}
/** How a texture wraps around its mob, boat, chest or armour. Null when it has no 3D shape. */
export async function shapeFor(path: string, w: number, h: number): Promise<{ elements: Element[]; name: string } | null> {
  if (!/\/textures\/(entity|models\/armor)\//.test(path)) return null;
  const { shapes: s } = await shapes(), n = s && shapeName(path, s, w, h);
  if (n) return { name: n.replace(/#.*/, '').replace(/[_/]/g, ' '), elements: shapeElements(shapeSet(n).map((x) => s![x]).filter(Boolean)) };
  const e = hasShape(path) ? entityElements(path, w, h) : null; return e && { name: path.split('/').pop()!.slice(0, -4).replace(/_/g, ' '), elements: e };
}
