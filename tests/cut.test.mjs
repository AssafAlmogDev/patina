import test from 'node:test';
import assert from 'node:assert/strict';
import { cutOverlaps } from '../shared/cut.js';
const F = ['north', 'east', 'south', 'west', 'up', 'down'], box = (from, to, more = {}) => ({ from, to, faces: Object.fromEntries(F.map((f) => [f, { uv: [0, 0, 16, 16], texture: '#0' }])), ...more }), vol = (l) => l.reduce((s, e) => s + e.from.reduce((v, x, i) => v * (e.to[i] - x), 1), 0), yes = () => true;
test('a rod through a block is split in two and its picture stays in place', () => {
  const r = cutOverlaps([box([4, 4, 4], [12, 12, 12]), box([0, 7, 7], [16, 9, 9])], yes); assert.deepEqual([r.elements.length, r.cut, r.skipped, vol(r.elements)], [3, 1, 0, 8 ** 3 + 2 * 2 * 8]);
  const w = r.elements.find((e) => e.to[0] === 4 && e.from[0] === 0); assert.deepEqual(w.faces.south.uv, [0, 0, 4, 16]); assert.deepEqual(w.faces.north.uv, [12, 0, 16, 16]); assert.ok(!w.faces.east && w.faces.west);
});
test('nothing overlaps afterwards, however many pieces', () => {
  let s = 7; const n = () => (s = (s * 16807) % 2147483647) % 13; const l = Array.from({ length: 9 }, () => { const a = [n(), n(), n()]; return box(a, a.map((v) => v + 1 + n() / 3)); }), r = cutOverlaps(l, yes).elements;
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) assert.ok(r[i].from.some((v, k) => Math.min(r[i].to[k], r[j].to[k]) - Math.max(v, r[j].from[k]) < 2e-3));
  const inside = (list, p) => list.some((e) => e.from.every((v, k) => p[k] > v && p[k] < e.to[k])); for (let i = 0; i < 4000; i++) { const p = [n() + 0.41, n() + 0.41, n() + 0.41]; assert.equal(inside(r, p), inside(l, p)); }
});
test('see-through cubes, touching cubes and tilted cubes are left alone', () => {
  const a = box([0, 0, 0], [8, 8, 8]), hat = box([-1, -1, -1], [9, 9, 9], { hat: 1 }); assert.equal(cutOverlaps([a, hat], (e) => !e.hat).cut, 0); assert.equal(cutOverlaps([a, box([8, 0, 0], [16, 8, 8])], yes).cut, 0);
  const t = cutOverlaps([a, box([4, 0, 0], [12, 8, 8], { rotation: { origin: [8, 8, 8], axis: 'y', angle: 22.5 } })], yes); assert.deepEqual([t.cut, t.skipped], [0, 1]);
  const rot = { origin: [8, 8, 8], axis: 'y', angle: 45 }, both = cutOverlaps([box([0, 0, 0], [8, 8, 8], { rotation: rot }), box([4, 0, 0], [12, 8, 8], { rotation: rot })], yes); assert.deepEqual([both.cut, both.skipped, both.elements.length], [1, 0, 2]);
});
test('a turned picture is cropped the right way round', () => {
  const b = box([0, 7, 7], [16, 9, 9]); b.faces.up = { uv: [0, 0, 16, 16], rotation: 90, texture: '#0' }; const w = cutOverlaps([box([4, 4, 4], [12, 12, 12]), b], yes).elements.find((e) => e.to[0] === 4 && e.from[0] === 0); assert.equal(w.faces.up.rotation, 90); assert.deepEqual(w.faces.up.uv, [0, 12, 16, 16]);
});
