// Mob shapes for previewing entity textures. Minecraft keeps these in code, so packs cannot change
// them; they exist here only to show how a texture wraps around the mob.
import type { Element } from '../core/resolve';
interface Bx { uv: [number, number]; size: [number, number, number]; at: [number, number, number]; grow?: number; mirror?: boolean; rot?: [number, number, number, number] }
type Shape = { w: number; boxes: Bx[] };
const human = (arm = 4, modern = false, off = 0): Bx[] => [
  { uv: [0, 0], size: [8, 8, 8], at: [-4, 24, -4] }, { uv: [32, 0], size: [8, 8, 8], at: [-4, 24, -4], grow: 0.5 + off }, { uv: [16, 16], size: [8, 12, 4], at: [-4, 12, -2] },
  { uv: [40, 16], size: [arm, 12, arm === 2 ? 2 : 4], at: [4, 12, arm === 2 ? -1 : -2] }, modern ? { uv: [32, 48], size: [arm, 12, 4], at: [-4 - arm, 12, -2] } : { uv: [40, 16], size: [arm, 12, arm === 2 ? 2 : 4], at: [-4 - arm, 12, arm === 2 ? -1 : -2], mirror: true },
  { uv: [0, 16], size: [arm === 2 ? 2 : 4, 12, arm === 2 ? 2 : 4], at: [arm === 2 ? 1 : 0, 0, arm === 2 ? -1 : -2] }, modern ? { uv: [16, 48], size: [4, 12, 4], at: [-4, 0, -2] } : { uv: [0, 16], size: [arm === 2 ? 2 : 4, 12, arm === 2 ? 2 : 4], at: [arm === 2 ? -3 : -4, 0, arm === 2 ? -1 : -2], mirror: true }];
const legs = (uv: [number, number], s: [number, number, number], x: number, z1: number, z2: number): Bx[] => [[x - s[0] / 2, z1], [-x - s[0] / 2, z1], [x - s[0] / 2, z2], [-x - s[0] / 2, z2]].map(([a, z], i) => ({ uv, size: s, at: [a, 0, z - s[2] / 2], mirror: i % 2 === 1 }));
const SHAPES: [RegExp, Shape][] = [
  [/entity\/creeper\/creeper\.png/, { w: 64, boxes: [{ uv: [0, 0], size: [8, 8, 8], at: [-4, 18, -4] }, { uv: [16, 16], size: [8, 12, 4], at: [-4, 6, -2] }, ...legs([0, 16], [4, 6, 4], 2, -4, 4)] }],
  [/entity\/player\/(wide|slim)\//, { w: 64, boxes: human(4, true) }],
  [/entity\/(zombie\/(zombie|husk)|piglin\/zombified_piglin)\.png/, { w: 64, boxes: human() }],
  [/entity\/skeleton\/(skeleton|wither_skeleton|stray)\.png/, { w: 64, boxes: human(2) }],
  [/entity\/enderman\/enderman\.png/, { w: 64, boxes: [{ uv: [0, 0], size: [8, 8, 8], at: [-4, 38, -4] }, { uv: [32, 16], size: [8, 12, 4], at: [-4, 26, -2] }, { uv: [56, 0], size: [2, 30, 2], at: [-6, 8, -1] }, { uv: [56, 0], size: [2, 30, 2], at: [4, 8, -1], mirror: true }, { uv: [56, 0], size: [2, 30, 2], at: [-3, -4, -1] }, { uv: [56, 0], size: [2, 30, 2], at: [1, -4, -1], mirror: true }] }],
  [/entity\/pig\/(pig|pig_temperate)\.png/, { w: 64, boxes: [{ uv: [0, 0], size: [8, 8, 8], at: [-4, 8, -14] }, { uv: [16, 16], size: [4, 3, 1], at: [-2, 9, -15] }, { uv: [28, 8], size: [10, 16, 8], at: [-5, 2, -3], rot: [0, 10, 1, 90] }, ...legs([0, 16], [4, 6, 4], 3, -5, 7)] }],
  [/entity\/sheep\/sheep\.png/, { w: 64, boxes: [{ uv: [0, 0], size: [6, 6, 8], at: [-3, 16, -14] }, { uv: [28, 8], size: [8, 16, 6], at: [-4, 7, -3], rot: [0, 15, 0, 90] }, ...legs([0, 16], [4, 12, 4], 3, -5, 7)] }],
  [/entity\/spider\/(cave_)?spider\.png/, { w: 64, boxes: [{ uv: [32, 4], size: [8, 8, 8], at: [-4, 5, -11] }, { uv: [0, 0], size: [6, 6, 6], at: [-3, 6, -3] }, { uv: [0, 12], size: [10, 8, 12], at: [-5, 5, 3] }, ...[-2, -1, 0, 1].flatMap((z): Bx[] => [{ uv: [18, 0], size: [16, 2, 2], at: [-19, 8, z * 2], rot: [2, 0, 9, 20] }, { uv: [18, 0], size: [16, 2, 2], at: [3, 8, z * 2], mirror: true, rot: [2, 0, 9, -20] }])] }],
  [/(equipment\/humanoid(_leggings)?|models\/armor)\//, { w: 64, boxes: human(4, false, 0.6).map((b) => ({ ...b, grow: (b.grow || 0) + 0.8 })) }],
];
export const hasShape = (path: string) => SHAPES.some(([r]) => r.test(path));
export function entityElements(path: string, tw: number, th: number, S = 0.62, off = 8): Element[] | null {
  const s = SHAPES.find(([r]) => r.test(path))?.[1]; if (!s) return null;
  const k = 16 / s.w, ky = 16 / ((th / tw) * s.w);
  return s.boxes.map((b) => {
    const [w, h, d] = b.size, [u, v] = b.uv, g = b.grow || 0;
    const f = (x: number, y: number, a: number, c: number, flipX = false, flipY = false) => { let q = [x, y, x + a, y + c]; if (flipX !== !!b.mirror) q = [q[2], q[1], q[0], q[3]]; if (flipY) q = [q[0], q[3], q[2], q[1]]; return [q[0] * k, q[1] * ky, q[2] * k, q[3] * ky]; };
    const P = (n: number, i: number) => n * S + (i === 1 ? 0 : off);
    const side = [f(u, v + d, d, h), f(u + d + w, v + d, d, h)]; if (b.mirror) side.reverse();
    return { from: b.at.map((n, i) => P(n - g, i)), to: b.at.map((n, i) => P(n + b.size[i] + g, i)),
      rotation: b.rot && (b.rot[0] === 2 ? { origin: [P(b.at[0] < 0 ? b.at[0] + w : b.at[0], 0), P(b.rot[2], 1), off], axis: 'z', angle: b.rot[3] } : { origin: [off, P(b.rot[1], 1), P(b.rot[2], 2)], axis: 'x', angle: b.rot[3] }),
      faces: { north: { uv: f(u + d, v + d, w, h), texture: '#t' }, south: { uv: f(u + d + w + d, v + d, w, h), texture: '#t' }, east: { uv: side[0], texture: '#t' }, west: { uv: side[1], texture: '#t' }, up: { uv: f(u + d, v, w, d, true, true), texture: '#t' }, down: { uv: f(u + d + w, v, w, d, true), texture: '#t' } } } as Element;
  });
}
