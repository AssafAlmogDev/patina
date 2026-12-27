// Trims cubes where they run into each other, so nothing overlaps or flickers.
import { euler } from './blockbench.js';
const E = 1e-3, r4 = (n) => Math.round(n * 1e4) / 1e4 || 0, app = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]), back = (m, v) => [0, 1, 2].map((c) => m[c] * v[0] + m[c + 3] * v[1] + m[c + 6] * v[2]);
const QUAD = { north: [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]], south: [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]], west: [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]], east: [[1, 1, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0]], up: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], down: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] }, SIDE = [['west', 'east'], ['down', 'up'], ['north', 'south']];
/** The part of a side's picture that is left when its cube is cut down to lo..hi. Every face needs its uv. */
export function cropFace(f, face, from, to, lo, hi) {
  const q = QUAD[f], r = ((face.rotation || 0) / 90) % 4, uv = q.map((_, i) => { const k = (i + r) % 4; return [face.uv[k < 2 ? 0 : 2], face.uv[k === 0 || k === 3 ? 1 : 3]]; }), ax = (a, b) => q[a].findIndex((v, i) => v !== q[b][i]), va = ax(0, 1), ha = ax(0, 3);
  const at = (i) => { const p = q[i].map((v, k) => v ? hi[k] : lo[k]), part = (k, a, b) => { const s = q[a][k] ? to[k] : from[k], e = q[b][k] ? to[k] : from[k]; return Math.abs(e - s) < 1e-6 ? 0 : (p[k] - s) / (e - s); }, s = part(va, 0, 1), t = part(ha, 0, 3); return [0, 1].map((k) => uv[0][k] + s * (uv[1][k] - uv[0][k]) + t * (uv[3][k] - uv[0][k])); };
  const a = at((4 - r) % 4), b = at((6 - r) % 4); return { ...face, uv: [...a, ...b].map(r4) };
}
const frame = (e) => { const r = e.rotation; if (!r) return { R: euler(), off: [0, 0, 0] }; const R = r.axis ? euler(...['x', 'y', 'z'].map((a) => a === r.axis ? r.angle || 0 : 0)) : euler(r.x, r.y, r.z), o = r.origin || [8, 8, 8]; return { R, off: back(R, o).map((v, i) => v - o[i]), odd: !!r.rescale }; };
const same = (a, b) => !a.odd && !b.odd && a.R.every((v, i) => Math.abs(v - b.R[i]) < 1e-4);
/** Whether two boxes at different angles run into each other. */
function touch(a, b) {
  const mid = (p) => app(p.R, p.lo.map((v, i) => (v + p.hi[i]) / 2)), half = (p) => p.lo.map((v, i) => (p.hi[i] - v) / 2), ax = (p) => [0, 1, 2].map((c) => [p.R[c], p.R[c + 3], p.R[c + 6]]), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], A = ax(a), B = ax(b), ha = half(a), hb = half(b), m = mid(a), d = mid(b).map((v, i) => v - m[i]);
  const l = [...A, ...B, ...A.flatMap((u) => B.map((v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]))].filter((v) => dot(v, v) > 1e-6).map((v) => { const n = Math.sqrt(dot(v, v)); return v.map((x) => x / n); });
  return l.every((n) => Math.abs(dot(d, n)) < ha.reduce((s, h, i) => s + h * Math.abs(dot(A[i], n)), 0) + hb.reduce((s, h, i) => s + h * Math.abs(dot(B[i], n)), 0) - 0.01);
}
const volume = (p) => p.lo.reduce((s, v, i) => s * (p.hi[i] - v), 1);
/** What is left of b outside a, or null when they don't overlap. */
function minus(b, a) {
  if (volume(a) < 1e-6 || b.lo.some((v, i) => Math.min(b.hi[i], a.hi[i]) - Math.max(v, a.lo[i]) < E && !(b.hi[i] - v < E && v > a.lo[i] + E && v < a.hi[i] - E))) return null;
  const out = [], lo = [...b.lo], hi = [...b.hi];
  for (const k of [1, 0, 2]) { if (lo[k] < a.lo[k] - E) { out.push({ lo: [...lo], hi: hi.map((v, i) => i === k ? a.lo[k] : v), gone: SIDE[k][1] }); lo[k] = a.lo[k]; } if (hi[k] > a.hi[k] + E) { out.push({ lo: lo.map((v, i) => i === k ? a.hi[k] : v), hi: [...hi], gone: SIDE[k][0] }); hi[k] = a.hi[k]; } }
  return out;
}
/**
 * Cuts overlapping cubes. `solid(e)` says whether nothing can be seen through a cube; only solid cubes hide what is inside them.
 * `only` limits it to some cubes. Returns the new list, where each old index went, and what happened.
 */
export function cutOverlaps(elements, solid, only) {
  let parts = elements.map((e, i) => { const { R, off, odd } = frame(e); return { e, i, R, off, odd, lo: e.from.map((v, k) => Math.min(v, e.to[k]) + off[k]), hi: e.to.map((v, k) => Math.max(v, e.from[k]) + off[k]), solid: solid(e), faces: e.faces, on: !only || only.includes(i), cut: false }; });
  const hit = new Set(), skipped = new Set(); let guard = 0;
  again: for (;;) { if (guard++ > 4000) break; for (let x = 0; x < parts.length; x++) for (let y = x + 1; y < parts.length; y++) {
    const a = parts[x], b = parts[y]; if (!a.on || !b.on || a.i === b.i) continue; if (!same(a, b)) { if (volume(a) > 1e-6 && volume(b) > 1e-6 && touch(a, b)) skipped.add([a.i, b.i].sort((p, q) => p - q).join()); continue; }
    const swallow = (o, n) => o.lo.every((v, i) => v <= n.lo[i] + E) && o.hi.every((v, i) => v >= n.hi[i] - E), A = a.solid && !(swallow(b, a) && !swallow(a, b)) ? minus(b, a) : null, B = b.solid && !(swallow(a, b) && !swallow(b, a)) ? minus(a, b) : null; if (!A && !B) continue;
    // Whichever cut leaves the fewest pieces wins; on a tie the bigger cube stays whole.
    const cutB = A && (!B || A.length < B.length || A.length === B.length && volume(a) >= volume(b)), t = cutB ? b : a, left = cutB ? A : B; hit.add(t.i);
    parts = parts.flatMap((p) => p !== t ? [p] : left.map((n) => ({ ...t, lo: n.lo, hi: n.hi, cut: true, faces: Object.fromEntries(Object.entries(t.faces).filter(([f]) => f !== n.gone && SIDE.some((s, k) => (s[0] === f && Math.abs(n.lo[k] - t.lo[k]) < E) || (s[1] === f && Math.abs(n.hi[k] - t.hi[k]) < E))).map(([f, q]) => [f, cropFace(f, q, t.lo, t.hi, n.lo, n.hi)])) }))); continue again;
  } break; }
  const out = [], map = elements.map(() => []); for (const p of parts) { if (p.cut && !Object.keys(p.faces).length) continue; map[p.i].push(out.length); out.push(p.cut ? { ...p.e, from: p.lo.map((v, k) => r4(v - p.off[k])), to: p.hi.map((v, k) => r4(v - p.off[k])), faces: p.faces } : p.e); }
  return { elements: out, map, cut: hit.size, skipped: skipped.size, removed: map.filter((l) => !l.length).length };
}
