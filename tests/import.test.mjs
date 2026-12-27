import test from 'node:test';
import assert from 'node:assert/strict';
import { readBlockbench, fromGeometry, isGeometry, euler, angles, boxUv, turnFaces } from '../shared/blockbench.js';

const mul = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
const QUAD = { north: [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]], south: [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]], west: [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]], east: [[1, 1, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0]], up: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], down: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] };
/** Every corner of every side in the world, with the picture position shown there. */
const corners = (e) => { const r = e.rotation, R = r ? r.axis ? euler(...['x', 'y', 'z'].map((a) => a === r.axis ? r.angle : 0)) : euler(r.x, r.y, r.z) : euler(), o = r?.origin || [0, 0, 0]; return Object.entries(e.faces).flatMap(([f, q]) => QUAD[f].map((c, i) => { const p = mul(R, c.map((v, k) => (v ? e.to[k] : e.from[k]) - o[k])).map((v, k) => v + o[k]), k = (i + (q.rotation || 0) / 90) % 4; return [...p, q.uv[k < 2 ? 0 : 2], q.uv[k === 0 || k === 3 ? 1 : 3]].map((v) => (Math.round(v * 50) / 50 || 0).toFixed(2)).join(); })).sort(); };
const face = (n) => Object.fromEntries(['north', 'east', 'south', 'west', 'up', 'down'].map((f, i) => [f, { uv: [i, n, i + 1, n + 3], texture: 0 }]));
const bb = (elements, more = {}) => ({ meta: { model_format: 'java_block' }, resolution: { width: 16, height: 16 }, elements, outliner: elements.map((e) => e.uuid), textures: [{ name: 'a.png', source: 'data:image/png;base64,' }], ...more });

test('angles survive a round trip', () => { for (const a of [[10, 20, 30], [-80, 45, 170], [0, 90, 25], [33, -90, 0]]) { const m = euler(...a), n = euler(...angles(m)); m.forEach((v, i) => assert.ok(Math.abs(v - n[i]) < 1e-5, `${a}`)); } });
test('a plain Java model keeps its numbers', () => {
  const r = readBlockbench(bb([{ uuid: 'a', name: 'Blade', from: [1, 2, 3], to: [4, 5, 6], origin: [8, 8, 8], rotation: [0, 22.5, 0], faces: face(0) }], { display: { head: { scale: [2, 2, 2] } } }));
  assert.deepEqual(r.elements[0].rotation, { origin: [8, 8, 8], axis: 'y', angle: 22.5 }); assert.deepEqual([r.elements[0].from, r.elements[0].to, r.display.head.scale], [[1, 2, 3], [4, 5, 6], [2, 2, 2]]);
});
test('turned groups are built into the cubes', () => {
  const el = { uuid: 'a', name: 'Arm', from: [8, 8, 8], to: [10, 12, 9], origin: [8, 8, 8], rotation: [0, 0, 30], faces: face(1) }, r = readBlockbench(bb([el], { groups: [{ uuid: 'g', name: 'Body', origin: [4, 4, 4], rotation: [90, 0, 0] }], outliner: [{ uuid: 'g', children: ['a'] }] }));
  const inner = euler(0, 0, 30), outer = euler(90, 0, 0), want = [[8, 8, 8], [10, 8, 8], [8, 12, 8], [10, 12, 9]].map((p) => mul(outer, mul(inner, p.map((v) => v - 8)).map((v) => v + 4)).map((v) => v + 4)), all = corners(r.elements[0]);
  for (const p of want) assert.ok(all.some((c) => c.split(',').slice(0, 3).every((v, i) => Math.abs(v - p[i]) < 0.03)), `${p}`); assert.equal(r.elements[0].group, 'Body');
});
test('quarter turns look the same on versions that only tilt', () => {
  for (const rotation of [[90, 0, 0], [0, -90, 0], [0, 180, 0], [90, 90, 0], [0, 0, 112.5], [90, 22.5, 0]]) { const m = bb([{ uuid: 'a', from: [2, 3, 4], to: [6, 9, 5], origin: [8, 8, 8], rotation, faces: { ...face(2), up: { uv: [3, 4, 9, 6], rotation: 90, texture: 0 } } }]), a = readBlockbench(m, { free: true }), b = readBlockbench(m, { free: false }); assert.deepEqual(corners(b.elements[0]), corners(a.elements[0]), `${rotation}`); assert.equal(b.notes.rounded, 0); }
  assert.equal(readBlockbench(bb([{ uuid: 'a', from: [0, 0, 0], to: [1, 1, 1], origin: [0, 0, 0], rotation: [13, 27, 8], faces: face(0) }]), { free: false }).notes.rounded, 1);
});
test('Bedrock geometry becomes centred Java cubes with the folded layout', () => {
  const j = { format_version: '1.12.0', 'minecraft:geometry': [{ description: { texture_width: 64, texture_height: 32 }, bones: [{ name: 'body', pivot: [0, 10, 0] }, { name: 'leg', parent: 'body', pivot: [2, 6, 0], rotation: [90, 0, 0], cubes: [{ origin: [1, 0, -2], size: [4, 6, 4], uv: [0, 16] }] }] }] };
  assert.ok(isGeometry(j)); const r = readBlockbench(fromGeometry(j)); assert.equal(r.elements.length, 1); const e = r.elements[0]; assert.deepEqual(e.faces.north.uv, [1, 10, 2, 13]); assert.equal(e.group, 'leg');
  const x = corners(e).map((c) => +c.split(',')[0]); assert.deepEqual([Math.min(...x), Math.max(...x)], [3, 7]);
  assert.deepEqual(boxUv([0, 0, 0], [4, 6, 4], [0, 16], true).north.uv, [8, 20, 4, 26]); assert.ok(turnFaces);
});
test('big models shrink to fit and smooth shapes are counted', () => {
  const r = readBlockbench(bb([{ uuid: 'a', from: [-40, 0, 0], to: [56, 10, 10], origin: [0, 0, 0], faces: face(0) }, { uuid: 'm', type: 'mesh' }], { display: { head: { scale: [1, 1, 1] } } }));
  assert.ok(r.elements[0].from.every((v) => v >= -16) && r.elements[0].to.every((v) => v <= 32)); assert.equal(r.notes.scaled, 0.5); assert.equal(r.notes.shapes, 1); assert.deepEqual(r.display.head.scale, [2, 2, 2]);
});
