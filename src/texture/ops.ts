// Pixel operations. All work on RGBA arrays; `sel` limits them to the selection.
import { create } from 'zustand';
import type { Px } from './docs';
export type RGBA = [number, number, number, number];
export type Tool = 'pencil' | 'eraser' | 'fill' | 'picker' | 'line' | 'rect' | 'ellipse' | 'gradient' | 'shade' | 'dither' | 'select' | 'wand' | 'move';
interface Paint { tool: Tool; a: RGBA; b: RGBA; size: number; round: boolean; strength: number; filled: boolean; contiguous: boolean; tolerance: number; mirrorX: boolean; mirrorY: boolean; darken: boolean; recent: string[]; grid: boolean; tile: boolean; onion: boolean }
export const usePaint = create<Paint>(() => ({ tool: 'pencil', a: [201, 98, 60, 255], b: [255, 255, 255, 255], size: 1, round: false, strength: 1, filled: false, contiguous: true, tolerance: 0, mirrorX: false, mirrorY: false, darken: false, recent: [], grid: true, tile: false, onion: false }));
export const setPaint = usePaint.setState;
export const hex = (c: RGBA) => '#' + c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('') + (c[3] < 255 ? Math.round(c[3]).toString(16).padStart(2, '0') : '');
export function unhex(s: string): RGBA | null { let h = s.trim().replace(/^#/, ''); if (/^[0-9a-f]{3,4}$/i.test(h)) h = [...h].map((c) => c + c).join(''); if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(h)) return null; return [0, 2, 4, 6].map((i) => i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255) as RGBA; }
export function remember(c: RGBA) { const h = hex(c); setPaint((p) => ({ recent: [h, ...p.recent.filter((x) => x !== h)].slice(0, 18) })); }
export function toHsv([r, g, b]: number[]): [number, number, number] { r /= 255; g /= 255; b /= 255; const m = Math.max(r, g, b), d = m - Math.min(r, g, b); const h = !d ? 0 : m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, m ? d / m : 0, m]; }
export function fromHsv(h: number, s: number, v: number): [number, number, number] { const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255); }; return [f(5), f(3), f(1)]; }

export function* linePts(x0: number, y0: number, x1: number, y1: number): Generator<[number, number]> {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
  for (;;) { yield [x0, y0]; if (x0 === x1 && y0 === y1) return; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
export function brushPts(x: number, y: number, size: number, round: boolean): [number, number][] {
  const o = Math.floor((size - 1) / 2), r = size / 2, out: [number, number][] = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) if (!round || size < 3 || (i + 0.5 - r) ** 2 + (j + 0.5 - r) ** 2 <= r * r + 0.1) out.push([x - o + i, y - o + j]);
  return out;
}
export function rectPts(x0: number, y0: number, x1: number, y1: number, filled: boolean) { const out: [number, number][] = [], [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)]; for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) if (filled || x === a || x === b || y === c || y === d) out.push([x, y]); return out; }
export function ellipsePts(x0: number, y0: number, x1: number, y1: number, filled: boolean) {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)], rx = (b - a + 1) / 2, ry = (d - c + 1) / 2, cx = a + rx, cy = c + ry, inn = (x: number, y: number) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
  const out: [number, number][] = []; for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) if (inn(x, y) && (filled || !inn(x - 1, y) || !inn(x + 1, y) || !inn(x, y - 1) || !inn(x, y + 1))) out.push([x, y]); return out;
}
/** Draws a set of pixels once, always starting from `base`, so overlapping strokes do not build up. */
export function plot(px: Px, base: Px, w: number, h: number, pts: Iterable<[number, number]>, sel: Uint8Array | null, fn: (c: RGBA, x: number, y: number) => RGBA | null, mx = false, my = false) {
  const one = (x: number, y: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (sel && !sel[i]) return; const o = i * 4, r = fn([base[o], base[o + 1], base[o + 2], base[o + 3]], x, y); if (r) { px[o] = r[0]; px[o + 1] = r[1]; px[o + 2] = r[2]; px[o + 3] = r[3]; } };
  for (const [x, y] of pts) { one(x, y); if (mx) one(w - 1 - x, y); if (my) one(x, h - 1 - y); if (mx && my) one(w - 1 - x, h - 1 - y); }
}
export const over = (c: RGBA, n: RGBA, k: number): RGBA => { const sa = (n[3] / 255) * k, da = c[3] / 255, oa = sa + da * (1 - sa); if (!oa) return [0, 0, 0, 0]; return [0, 1, 2].map((i) => (n[i] * sa + c[i] * da * (1 - sa)) / oa).concat(oa * 255) as RGBA; };
export function paintFn(tool: Tool, col: RGBA, k: number, darken: boolean): (c: RGBA, x: number, y: number) => RGBA | null {
  if (tool === 'eraser') return (c) => k >= 1 ? [0, 0, 0, 0] : [c[0], c[1], c[2], c[3] * (1 - k)];
  if (tool === 'shade') return (c) => { if (!c[3]) return null; const [h, s, v] = toHsv(c), d = 0.12 * k; const n = darken ? fromHsv((h - 4 + 360) % 360, Math.min(1, s + d * 0.4), Math.max(0, v - d)) : fromHsv((h + 4) % 360, Math.max(0, s - d * 0.4), Math.min(1, v + d)); return [...n, c[3]] as RGBA; };
  if (tool === 'dither') return (c, x, y) => (x + y) % 2 ? null : over(c, col, k);
  if (col[3] === 0) return () => [0, 0, 0, 0];
  // A full-strength pencil writes the exact colour, including its transparency.
  return k >= 1 ? () => col : (c) => over(c, col, k);
}
export function region(px: Px, w: number, h: number, x: number, y: number, tol: number, contiguous: boolean): Uint8Array {
  const m = new Uint8Array(w * h), o = (y * w + x) * 4, t = [px[o], px[o + 1], px[o + 2], px[o + 3]], lim = tol * 4;
  const hit = (i: number) => { const q = i * 4; if (!t[3] && !px[q + 3]) return true; return Math.abs(px[q] - t[0]) + Math.abs(px[q + 1] - t[1]) + Math.abs(px[q + 2] - t[2]) + Math.abs(px[q + 3] - t[3]) <= lim; };
  if (!contiguous) { for (let i = 0; i < m.length; i++) m[i] = hit(i) ? 1 : 0; return m; }
  const st = [y * w + x]; m[st[0]] = 1;
  while (st.length) { const i = st.pop()!, cx = i % w; for (const n of [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < m.length && !m[n] && hit(n)) { m[n] = 1; st.push(n); } }
  return m;
}
export function moved(src: Px, w: number, h: number, dx: number, dy: number, sel: Uint8Array | null): { px: Px; sel: Uint8Array | null } {
  const px = sel ? src.slice() : new Uint8ClampedArray(src.length), ns = sel ? new Uint8Array(sel.length) : null;
  if (sel) for (let i = 0; i < sel.length; i++) if (sel[i]) px.fill(0, i * 4, i * 4 + 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (sel && !sel[i]) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const n = ny * w + nx; if (ns) ns[n] = 1; if (sel && !src[i * 4 + 3]) continue; for (let k = 0; k < 4; k++) px[n * 4 + k] = src[i * 4 + k]; }
  return { px, sel: ns };
}
export function mapXY(src: Px, w: number, h: number, nw: number, nh: number, from: (x: number, y: number) => [number, number]): Px { const o = new Uint8ClampedArray(nw * nh * 4); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const [a, b] = from(x, y); if (a < 0 || b < 0 || a >= w || b >= h) continue; const s = (b * w + a) * 4, d = (y * nw + x) * 4; for (let k = 0; k < 4; k++) o[d + k] = src[s + k]; } return o; }
export interface Adjust { hue: number; sat: number; light: number; contrast: number; tint: string; tintAmt: number; noise: number; invert: boolean; gray: boolean; outline: boolean; outlineColor: string }
export const NO_ADJUST: Adjust = { hue: 0, sat: 0, light: 0, contrast: 0, tint: '#4a7ac8', tintAmt: 0, noise: 0, invert: false, gray: false, outline: false, outlineColor: '#1a1a1a' };
export function adjust(src: Px, w: number, h: number, a: Adjust, sel: Uint8Array | null): Px {
  const o = src.slice(), t = unhex(a.tint)!; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let i = 0; i < w * h; i++) {
    const q = i * 4, n = rnd(); if (!src[q + 3] || (sel && !sel[i])) continue;
    let c = [src[q], src[q + 1], src[q + 2]];
    if (a.gray) c = Array(3).fill(c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11); if (a.invert) c = c.map((x) => 255 - x);
    if (a.tintAmt) { const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255; c = c.map((x, k) => x + ((l < 0.5 ? 2 * l * t[k] : 255 - 2 * (1 - l) * (255 - t[k])) - x) * a.tintAmt); }
    if (a.hue || a.sat) { const [H, S, V] = toHsv(c); c = fromHsv((H + a.hue + 360) % 360, Math.max(0, Math.min(1, S * (1 + a.sat))), V); }
    if (a.light) c = c.map((x) => a.light > 0 ? x + (255 - x) * a.light : x * (1 + a.light)); if (a.contrast) { const f = (1 + a.contrast) / (1.001 - a.contrast); c = c.map((x) => (x - 128) * f + 128); }
    if (a.noise) c = c.map((x) => x + n * a.noise * 60);
    for (let k = 0; k < 3; k++) o[q + k] = c[k];
  }
  if (a.outline) { const oc = unhex(a.outlineColor)!; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (src[i * 4 + 3] || (sel && !sel[i])) continue; if ((x > 0 && src[(i - 1) * 4 + 3]) || (x < w - 1 && src[(i + 1) * 4 + 3]) || (y > 0 && src[(i - w) * 4 + 3]) || (y < h - 1 && src[(i + w) * 4 + 3])) o.set(oc, i * 4); } }
  return o;
}
export function palette(px: Px, max = 48): string[] { const m = new Map<number, number>(); for (let i = 0; i < px.length; i += 4) if (px[i + 3]) { const k = ((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]) >>> 0; m.set(k, (m.get(k) || 0) + 1); } const l = (k: number) => (k >> 16) * 0.3 + ((k >> 8) & 255) * 0.59 + (k & 255) * 0.11; return [...m].sort((a, b) => b[1] - a[1]).slice(0, max).sort((a, b) => l(a[0]) - l(b[0])).map(([k]) => '#' + k.toString(16).padStart(6, '0')); }
