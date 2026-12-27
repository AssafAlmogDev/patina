// Reads Blockbench projects and Bedrock geometry and turns them into plain Minecraft Java cubes.
const FACES = ['north', 'east', 'south', 'west', 'up', 'down'], D = Math.PI / 180, r4 = (n) => Math.round(n * 1e4) / 1e4 || 0;
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1], mul = (a, b) => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6])), app = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
/** Blockbench and Minecraft both turn X first, then Y, then Z. */
export function euler(x = 0, y = 0, z = 0) { const [a, b, c, d, e, f] = [x, y, z].flatMap((v) => [Math.cos(v * D), Math.sin(v * D)]); return mul([e, -f, 0, f, e, 0, 0, 0, 1], mul([c, 0, d, 0, 1, 0, -d, 0, c], [1, 0, 0, 0, a, -b, 0, b, a])); }
export function angles(m) { const s = Math.max(-1, Math.min(1, -m[6])); return (Math.abs(s) > 0.999999 ? [0, Math.asin(s), Math.atan2(-m[1], m[4])] : [Math.atan2(m[7], m[8]), Math.asin(s), Math.atan2(m[3], m[0])]).map((v) => r4(v / D)); }
const apart = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a.reduce((s, v, i) => s + v * b[i], 0) - 1) / 2))) / D;
const QUARTERS = (() => { const l = []; for (const x of [0, 90, 180, 270]) for (const y of [0, 90, 180, 270]) for (const z of [0, 90, 180, 270]) { const m = euler(x, y, z).map((v) => Math.round(v) || 0); if (!l.some((q) => q.every((v, i) => v === m[i]))) l.push(m); } return l.sort((a, b) => apart(ID, a) - apart(ID, b)); })();

const NORMAL = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const QUAD = { north: [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]], south: [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]], west: [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]], east: [[1, 1, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0]], up: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], down: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] };
const corner = (uv, k) => [uv[k === 0 || k === 1 ? 0 : 2], uv[k === 0 || k === 3 ? 1 : 3]];
/** Turns the pictures on a cube along with a quarter turn of the cube itself. */
export function turnFaces(faces, q) {
  const out = {}; for (const [f, face] of Object.entries(faces)) {
    const n = app(q, NORMAL[f]), to = FACES.find((k) => NORMAL[k].every((v, i) => v === (Math.round(n[i]) || 0))), old = QUAD[f].map((p) => app(q, p.map((v) => v * 2 - 1)).map(Math.round)), r = ((face.rotation || 0) / 90) % 4;
    const want = QUAD[to].map((p) => { const i = old.findIndex((o) => o.every((v, k) => v === p[k] * 2 - 1)); return corner(face.uv, (i + r) % 4); }), [a, b, c, d] = face.uv; let best = null;
    for (const t of [0, 1, 2, 3]) for (const uv of [[a, b, c, d], [c, b, a, d], [a, d, c, b], [c, d, a, b]]) if (!best && want.every((w, j) => { const x = corner(uv, (j + t) % 4); return x[0] === w[0] && x[1] === w[1]; })) best = { uv, t };
    const { rotation: _r, cullface: _c, ...rest } = face; out[to] = { ...rest, uv: best.uv, ...(best.t ? { rotation: best.t * 90 } : {}) };
  }
  return out;
}

/** The classic folded-out cube layout used by mobs and players. */
export function boxUv(from, to, [u, v] = [0, 0], mirror = false) {
  const [w, h, d] = from.map((x, i) => Math.floor(Math.abs(to[i] - x) + 1e-6)), l = { east: [0, d, d, h], west: [d + w, d, d, h], up: [d + w, d, -w, -d], down: [d + w * 2, 0, -w, d], south: [d * 2 + w, d, w, h], north: [d, d, w, h] };
  if (mirror) { for (const f of FACES) { l[f][0] += l[f][2]; l[f][2] *= -1; } [l.east, l.west] = [l.west, l.east]; }
  return Object.fromEntries(FACES.map((f) => [f, { uv: [l[f][0] + u, l[f][1] + v, l[f][0] + l[f][2] + u, l[f][1] + l[f][3] + v] }]));
}

export const isGeometry = (j) => Array.isArray(j?.['minecraft:geometry']) || Object.keys(j || {}).some((k) => k.startsWith('geometry.'));
export const isBlockbench = (j) => !!j?.meta?.model_format || Array.isArray(j?.outliner) && Array.isArray(j?.elements);
/** Bedrock geometry, rewritten as if Blockbench had saved it. */
export function fromGeometry(j) {
  let g = j['minecraft:geometry']?.[0], w, h; if (g) { w = g.description?.texture_width; h = g.description?.texture_height; } else { g = Object.entries(j).find(([k]) => k.startsWith('geometry.'))[1]; w = g.texturewidth; h = g.textureheight; }
  const elements = [], nodes = new Map(), flip = (r = [0, 0, 0]) => [-r[0], -r[1], r[2]], side = (p = [0, 0, 0]) => [-p[0], p[1], p[2]]; let id = 0;
  for (const b of g.bones || []) nodes.set(String(b.name).toLowerCase(), { b, n: { name: b.name, origin: side(b.pivot), rotation: flip(b.rotation || b.bind_pose_rotation), children: [] } });
  const outliner = []; for (const { b, n } of nodes.values()) {
    const up = b.parent && nodes.get(String(b.parent).toLowerCase()); (up && up.n !== n ? up.n.children : outliner).push(n);
    for (const s of b.cubes || []) {
      const from = [-(s.origin[0] + s.size[0]), s.origin[1], s.origin[2]], to = from.map((x, i) => x + s.size[i]), faces = {}; let box = true;
      if (s.uv && !Array.isArray(s.uv)) { box = false; for (const f of FACES) { const q = s.uv[f]; if (!q) { faces[f] = { uv: [0, 0, 0, 0], texture: null }; continue; } const sz = q.uv_size || (f === 'up' || f === 'down' ? [s.size[0], s.size[2]] : f === 'east' || f === 'west' ? [s.size[2], s.size[1]] : [s.size[0], s.size[1]]), uv = [q.uv[0], q.uv[1], q.uv[0] + sz[0], q.uv[1] + sz[1]]; faces[f] = { uv: f === 'up' || f === 'down' ? [uv[2], uv[3], uv[0], uv[1]] : uv, rotation: q.uv_rotation, texture: 0 }; } }
      elements.push({ uuid: `c${id}`, name: b.name, from, to, origin: side(s.pivot || b.pivot), rotation: flip(s.rotation), inflate: s.inflate ?? b.inflate ?? 0, box_uv: box, uv_offset: Array.isArray(s.uv) ? s.uv : [0, 0], mirror_uv: s.mirror ?? b.mirror ?? false, faces }); n.children.push(`c${id++}`);
    }
  }
  return { meta: { model_format: 'bedrock' }, resolution: { width: w || 64, height: h || 64 }, elements, outliner, textures: [{ name: 'texture' }] };
}

/**
 * Turns a Blockbench project into Java cubes. `free` is whether this Minecraft version can turn a cube to any angle.
 * Textures are named #0, #1… in the order of `textures`.
 */
export function readBlockbench(j, { free = true } = {}) {
  const res = { width: j.resolution?.width || 16, height: j.resolution?.height || 16 }, format = j.meta?.model_format || '', java = /^java_block$/.test(format), perTexture = java || /^free$/.test(format), centred = !java && !/^(image|skin_overlay)$/.test(format);
  const notes = { rounded: 0, shapes: 0, animations: j.animations?.length || 0, scaled: 1, moved: false };
  const info = new Map((j.groups || []).map((g) => [g.uuid, g])), where = new Map();
  const walk = (list, R, t, name) => { for (const x of list || []) { if (typeof x === 'string') { where.set(x, { R, t, name }); continue; } const g = { ...info.get(x.uuid), ...x }, o = g.origin || [0, 0, 0], r = g.rotation || [0, 0, 0]; let R2 = R, t2 = t; if (r.some((v) => v)) { const q = euler(...r), a = app(q, o); R2 = mul(R, q); t2 = app(R, o.map((v, i) => v - a[i])).map((v, i) => v + t[i]); } walk(x.children, R2, t2, g.name || name || 'Group'); } };
  walk(j.outliner, ID, [0, 0, 0], '');
  const elements = [];
  for (const e of j.elements || []) {
    if (e.type && e.type !== 'cube') { if (['mesh', 'texture_mesh', 'spline'].includes(e.type)) notes.shapes++; continue; } if (e.export === false || !e.from || !e.to) continue;
    const at = where.get(e.uuid) || { R: ID, t: [0, 0, 0], name: '' }, g = e.inflate || 0, st = e.stretch || [1, 1, 1]; let from = [], to = [];
    e.from.forEach((v, i) => { const a = Math.min(v, e.to[i]), b = Math.max(v, e.to[i]), c = (a + b) / 2, half = Math.max(0, ((b - a) / 2 + g) * st[i]); from.push(c - half); to.push(c + half); });
    const box = e.box_uv ?? j.meta?.box_uv, has = FACES.some((f) => e.faces?.[f]?.uv?.some((v) => v)), src = box && !has ? boxUv(e.from, e.to, e.uv_offset, e.mirror_uv) : e.faces || {}; let faces = {};
    for (const f of FACES) { const q = src[f]; if (!q?.uv || q.texture === null) continue; const ti = Number.isInteger(q.texture) ? q.texture : 0, tt = j.textures?.[ti] || {}, W = perTexture && tt.uv_width || res.width, H = perTexture && tt.uv_height || res.height; faces[f] = { uv: [q.uv[0] * 16 / W, q.uv[1] * 16 / H, q.uv[2] * 16 / W, q.uv[3] * 16 / H].map(r4), texture: `#${ti}`, ...(q.rotation ? { rotation: q.rotation } : {}), ...(q.cullface ? { cullface: q.cullface } : {}), ...(q.tint >= 0 ? { tintindex: q.tint } : {}) }; }
    const own = euler(...(e.rotation || [0, 0, 0])), turned = at.R !== ID, R = mul(at.R, own); let o = e.origin || [8, 8, 8], rotation;
    if (turned) { const c = from.map((v, i) => (v + to[i]) / 2), a = app(own, c.map((v, i) => v - o[i])).map((v, i) => v + o[i]), w = app(at.R, a).map((v, i) => v + at.t[i]); from = from.map((v, i) => v - c[i] + w[i]); to = to.map((v, i) => v - c[i] + w[i]); o = w; }
    if (apart(R, ID) > 0.01) {
      const single = (q) => { for (const [i, axis] of ['x', 'y', 'z'].entries()) for (const angle of [-45, -22.5, 22.5, 45]) if (apart(q, euler(...[0, 0, 0].map((_, k) => k === i ? angle : 0))) < 0.01) return { axis, angle }; };
      const one = single(R); if (one) rotation = { origin: o, ...one }; else if (free) { const [x, y, z] = angles(R); rotation = { origin: o, x, y, z }; } else {
        // Older versions only tilt one axis up to 45°, so a quarter turn is built into the cube and the rest becomes the closest tilt.
        let best = { d: 999 }; for (const q of QUARTERS) for (const [i, axis] of ['x', 'y', 'z'].entries()) for (const angle of [0, -45, -22.5, 22.5, 45]) { const d = apart(R, mul(euler(...[0, 0, 0].map((_, k) => k === i ? angle : 0)), q)); if (d < best.d - 0.01) best = { d, q, axis, angle }; }
        if (best.d > 0.5) notes.rounded++; const c = from.map((v, i) => (v + to[i]) / 2), half = to.map((v, i) => v - c[i]), h = app(best.q, half).map(Math.abs), p = app(R, c.map((v, i) => v - o[i])).map((v, i) => v + o[i]); from = p.map((v, i) => v - h[i]); to = p.map((v, i) => v + h[i]); faces = turnFaces(faces, best.q); if (best.angle) rotation = { origin: p, axis: best.axis, angle: best.angle };
      }
      if (rotation && e.rescale) rotation.rescale = true;
    }
    if (centred) { from[0] += 8; from[2] += 8; to[0] += 8; to[2] += 8; if (rotation) rotation.origin = [rotation.origin[0] + 8, rotation.origin[1], rotation.origin[2] + 8]; }
    elements.push({ name: e.name || 'Cube', from, to, ...(rotation ? { rotation } : {}), ...(e.shade === false ? { shade: false } : {}), ...(e.light_emission ? { light_emission: e.light_emission } : {}), faces, group: at.name || undefined });
  }
  // Minecraft only allows cubes between -16 and 32.
  const lo = [0, 1, 2].map((i) => Math.min(...elements.map((e) => e.from[i]))), hi = [0, 1, 2].map((i) => Math.max(...elements.map((e) => e.to[i]))), span = Math.max(...hi.map((v, i) => v - lo[i]));
  if (elements.length && (lo.some((v) => v < -16) || hi.some((v) => v > 32))) {
    const k = Math.min(1, 48 / span), pin = [8, 0, 8], d = pin.map((p, i) => { const a = p + (lo[i] - p) * k, b = p + (hi[i] - p) * k; return a < -16 ? -16 - a : b > 32 ? 32 - b : 0; }), f = (v, i) => pin[i] + (v - pin[i]) * k + d[i]; notes.scaled = k; notes.moved = d.some((v) => Math.abs(v) > 1e-3);
    for (const e of elements) { e.from = e.from.map(f); e.to = e.to.map(f); if (e.rotation) e.rotation.origin = e.rotation.origin.map(f); }
  }
  for (const e of elements) { e.from = e.from.map(r4); e.to = e.to.map(r4); if (e.rotation) e.rotation.origin = e.rotation.origin.map(r4); }
  const display = {}; for (const [k, v] of Object.entries(j.display || {})) { const o = {}; for (const f of ['rotation', 'translation', 'scale']) if (Array.isArray(v?.[f])) o[f] = f === 'scale' ? v[f].map((x) => r4(Math.min(4, x / notes.scaled))) : v[f]; if (Object.keys(o).length) display[k] = o; }
  const textures = (j.textures || []).map((t, i) => ({ name: String(t.name || `texture ${i + 1}`).replace(/\.\w+$/, ''), source: typeof t.source === 'string' && t.source.startsWith('data:') ? t.source : null, ratio: java ? (t.uv_height || res.height) / (t.uv_width || res.width) : 0, frametime: t.frame_time || 1, interpolate: !!t.frame_interpolate }));
  return { elements, textures, display, resolution: res, size: span * notes.scaled, notes, more: { ...(j.ambientocclusion === false ? { ambientocclusion: false } : {}), ...(j.front_gui_light ? { gui_light: 'front' } : {}) } };
}
