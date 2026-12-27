// How Minecraft attaches an item to a player, and friendly presets built on it.
import * as THREE from 'three';
import { displayMatrix } from '../core/three';
import type { Element } from '../core/resolve';

const T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z), RX = (d: number) => new THREE.Matrix4().makeRotationX((d * Math.PI) / 180), RZ = (d: number) => new THREE.Matrix4().makeRotationZ((d * Math.PI) / 180), RY = (d: number) => new THREE.Matrix4().makeRotationY((d * Math.PI) / 180), SC = (x: number, y: number, z: number) => new THREE.Matrix4().makeScale(x, y, z);
/** Everything the game does before the model's own display settings. */
export function anchor(slot: string) {
  const k = slot.endsWith('lefthand') ? -1 : 1, body = SC(-1, -1, 1).multiply(T(0, -1.501, 0));
  if (slot.startsWith('thirdperson')) return body.multiply(T((-5 * k) / 16, 2 / 16, 0)).multiply(RX(-90)).multiply(RY(180)).multiply(T(k / 16, 0.125, -0.625));
  if (slot === 'head') return body.multiply(T(0, -0.25, 0)).multiply(RY(180)).multiply(SC(0.625, -0.625, -0.625));
  if (slot.startsWith('firstperson')) return T(0.56 * k, -0.52, -0.72);
  if (slot === 'fixed') return T(0, 0, 0.4375).multiply(SC(0.5, 0.5, 0.5));
  return new THREE.Matrix4();
}
export const place = (slot: string, d: any) => anchor(slot).multiply(displayMatrix(d, slot.endsWith('lefthand')));

export type Pull = 'bow' | 'crossbow' | 'trident';
/** How long each one takes, when its picture changes, and the endings Minecraft uses for those models. */
export const PULL: Record<Pull, { ticks: number; at: number[]; names: string[]; labels: string[] }> = { bow: { ticks: 20, at: [0, 0.65, 0.9], names: ['_pulling_0', '_pulling_1', '_pulling_2'], labels: ['Starting', 'Halfway', 'Fully pulled'] }, crossbow: { ticks: 25, at: [0, 0.58, 1], names: ['_pulling_0', '_pulling_1', '_pulling_2', '_arrow'], labels: ['Starting', 'Halfway', 'Fully pulled', 'Loaded'] }, trident: { ticks: 10, at: [0], names: ['_throwing'], labels: ['Ready to throw'] } };
/** What the game adds in first person while an item is being pulled back. `t` is in game ticks. */
export function pulled(kind: Pull, t: number): THREE.Matrix4 {
  if (t <= 0) return new THREE.Matrix4(); const p = Math.min(1, t / PULL[kind].ticks), f = kind === 'bow' ? Math.min(1, (p * p + p * 2) / 3) : p, shake = f > 0.1 ? Math.sin((t - 0.1) * 1.3) * (f - 0.1) * 0.004 : 0;
  const m = kind === 'bow' ? T(-0.2785682, 0.18344387, 0.15731531).multiply(RX(-13.935)).multiply(RY(35.3)) : kind === 'crossbow' ? T(-0.4785682, -0.094387, 0.05731531).multiply(RX(-11.935)).multiply(RY(65.3)) : T(-0.5, 0.7, 0.1).multiply(RX(-55)).multiply(RY(35.3));
  return m.multiply(RZ(-9.785)).multiply(T(0, shake, f * (kind === 'trident' ? 0.2 : 0.04))).multiply(SC(1, 1, 1 + f * 0.2)).multiply(RY(-45));
}
/** A loaded crossbow is held a little further in. */
export const loaded = () => T(-0.641864, 0, 0).multiply(RY(10));

export const HEAD: [id: string, label: string, hint: string][] = [['hat', 'Hat', 'Sits on top'], ['helmet', 'Helmet', 'Covers the head'], ['mask', 'Mask', 'In front of the face'], ['halo', 'Halo', 'Floats above'], ['side', 'On the side', 'Like an ear or horn'], ['back', 'Behind', 'Back of the head']];
/** Works out position and size so a model of any shape lands in the right spot. The head is 12.8 units wide here. */
export function headPreset(id: string, els: Element[]) {
  const lo = [0, 1, 2].map((i) => Math.min(...els.map((e) => e.from[i]))), hi = [0, 1, 2].map((i) => Math.max(...els.map((e) => e.to[i]))), size = lo.map((v, i) => hi[i] - v), H = 6.4, flat = size[2] <= 1.5;
  const want = id === 'helmet' ? 14.6 : id === 'side' ? 8 : id === 'back' ? 12 : 13.6, s = Math.min(4, Math.max(0.1, want / Math.max(0.5, id === 'mask' || id === 'back' ? Math.max(size[0], size[1]) : id === 'side' ? Math.max(...size) : id === 'helmet' ? Math.max(...size) : Math.max(size[0], flat ? 0 : size[2])))), t = lo.map((v, i) => -((v + hi[i]) / 2 - 8) * s);
  const r = [0, 0, 0]; if (id === 'halo' && flat) { r[0] = -90; const c = lo.map((v, i) => ((v + hi[i]) / 2 - 8) * s); t[0] = -c[0]; t[1] = H + 3.5 - c[2]; t[2] = c[1]; }
  else if (id === 'hat') t[1] = H - (lo[1] - 8) * s; else if (id === 'halo') t[1] = H + 3.5 - (lo[1] - 8) * s; else if (id === 'mask') t[2] = -H - 0.15 - (hi[2] - 8) * s; else if (id === 'back') t[2] = H + 0.15 - (lo[2] - 8) * s; else if (id === 'side') t[0] = H - (lo[0] - 8) * s;
  const q = (n: number) => Math.round(Math.max(-80, Math.min(80, n)) * 100) / 100; return { rotation: r, translation: t.map(q), scale: [s, s, s].map((x) => Math.round(x * 1000) / 1000) };
}
