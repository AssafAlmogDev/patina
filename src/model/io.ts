// Creating, converting and importing models.
import { pick } from '../ui/pick';
import { apply, go, putBytes, toast, useStore, readJson, allFiles, exists, type Op } from '../core/store';
import { freePath, ownPath } from '../core/actions';
import { decodeImage, encodePng, blank, type Bitmap } from '../core/png';
import { ask } from '../ui/kit';
import { cube, type El, type Model } from './store';
import { resolveModel, resolveJson, texId, texPath } from '../core/resolve';
import { texCanvas, FACES } from '../core/three';
import { slug } from '../../shared/pack.js';

export const modelId = (path: string) => path.replace(/^assets\/([^/]+)\/models\/(.+)\.json$/, '$1:$2');
export const texRef = (path: string) => path.replace(/^assets\/([^/]+)\/textures\/(.+)\.png$/, '$1:$2');
const GUI3D = { thirdperson_righthand: { rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375] }, thirdperson_lefthand: { rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375] }, firstperson_righthand: { rotation: [0, 45, 0], scale: [0.4, 0.4, 0.4] }, firstperson_lefthand: { rotation: [0, 225, 0], scale: [0.4, 0.4, 0.4] }, ground: { translation: [0, 3, 0], scale: [0.25, 0.25, 0.25] }, gui: { rotation: [30, 225, 0], scale: [0.625, 0.625, 0.625] }, head: { translation: [0, 0, 0], scale: [1, 1, 1] }, fixed: { scale: [0.5, 0.5, 0.5] } };
export { GUI3D };

/** Shelf-packs every face of every cube onto one sheet and paints a soft guide colour on each. */
export function unwrap(els: El[]): { elements: El[]; image: Bitmap } {
  const fs = els.flatMap((e, i) => FACES.filter((f) => e.faces[f]).map((f) => { const d = [0, 1, 2].map((k) => Math.max(1, Math.round(Math.abs(e.to[k] - e.from[k])))); const [w, h] = f === 'up' || f === 'down' ? [d[0], d[2]] : f === 'north' || f === 'south' ? [d[0], d[1]] : [d[2], d[1]]; return { i, f, w, h, x: 0, y: 0 }; })).sort((a, b) => b.h - a.h || b.w - a.w);
  let S = 16; for (; S <= 1024; S *= 2) { let x = 0, y = 0, row = 0, ok = true; for (const r of fs) { if (x + r.w > S) { x = 0; y += row; row = 0; } if (y + r.h > S || r.w > S) { ok = false; break; } r.x = x; r.y = y; x += r.w; row = Math.max(row, r.h); } if (ok) break; }
  const img = blank(S, S), tone: Record<string, number> = { up: 1.12, north: 1, south: 0.96, east: 0.88, west: 0.88, down: 0.72 }, out = els.map((e) => ({ ...e, faces: { ...e.faces } }));
  for (const r of fs) { const hue = (r.i * 67) % 360, c = [0, 8, 4].map((n) => { const k = (n + hue / 30) % 12; return (0.62 - 0.16 * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255 * tone[r.f]; }); for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) img.data.set([...c, 255], (y * S + x) * 4); const k = 16 / S; out[r.i].faces[r.f] = { uv: [r.x * k, r.y * k, (r.x + r.w) * k, (r.y + r.h) * k], texture: '#0' }; }
  return { elements: out, image: img };
}
/** Turns a flat icon into cubes by merging neighbouring pixels into as few boxes as possible. */
export async function extrude(textures: Record<string, string>): Promise<El[]> {
  const out: El[] = [];
  for (let l = 0; l < 5; l++) {
    const id = texId(textures, `#layer${l}`); if (!id) break; const c = await texCanvas(texPath(id)); if (!c) continue; const { width: w, height: h } = c;
    if (w > 64 || h > 64) throw new Error('Only icons up to 64 × 64 can be turned into cubes. Lower the resolution first.');
    const d = c.getContext('2d')!.getImageData(0, 0, w, h).data, used = new Uint8Array(w * h), k = 16 / Math.max(w, h), on = (x: number, y: number) => x < w && y < h && !used[y * w + x] && d[(y * w + x) * 4 + 3] > 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!on(x, y)) continue; let a = 1, b = 1; while (on(x + a, y)) a++; row: for (;;) { for (let i = 0; i < a; i++) if (!on(x + i, y + b)) break row; b++; } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) used[(y + j) * w + x + i] = 1;
      const uv = [x * k, y * k, (x + a) * k, (y + b) * k], t = `#layer${l}`; out.push({ name: `Pixels ${out.length + 1}`, from: [x * k, 16 - (y + b) * k, 7.5], to: [(x + a) * k, 16 - y * k, 8.5], faces: { south: { uv, texture: t }, north: { uv: [uv[2], uv[1], uv[0], uv[3]], texture: t }, up: { uv: [uv[0], uv[1], uv[2], uv[1] + k], texture: t }, down: { uv: [uv[0], uv[3] - k, uv[2], uv[3]], texture: t }, west: { uv: [uv[0], uv[1], uv[0] + k, uv[3]], texture: t }, east: { uv: [uv[2] - k, uv[1], uv[2], uv[3]], texture: t } } }); }
  }
  return out;
}

export type Shape = 'flat' | 'handheld' | 'cube' | 'blank' | 'copy';
/** Creates model + texture in one go. Returns the model path. */
export async function createModel(name: string, kind: 'item' | 'block', shape: Shape, from?: string): Promise<string> {
  const { caps } = useStore.getState(), path = freePath(ownPath(`models/${kind}`, name, '.json')), base = path.split('/').pop()!.slice(0, -5), tp = freePath(ownPath(`textures/${kind === 'item' ? caps.itemDir : caps.blockDir}`, base, '.png')), t = texRef(tp), ops: Op[] = []; let m: any;
  if (shape === 'copy' && from) {
    const src = await readJson(from), r = await resolveJson(modelId(from), src); m = { ...src };
    // Own copies of the textures, so editing never touches the original item.
    const seen = new Map<string, string>(); for (const [k, v] of Object.entries(r.textures)) { const id = texId(r.textures, v); if (!id) continue; const p = texPath(id); if (!exists(p)) continue; if (!seen.has(p)) { const n = seen.size ? freePath(tp.replace(/\.png$/, `_${slug(k)}.png`)) : tp; seen.set(p, n); ops.push({ op: 'copy', from: p, to: n }); } if (!String(v).startsWith('#')) m.textures = { ...m.textures, [k]: texRef(seen.get(p)!) }; }
  } else if (shape === 'cube') { const u = unwrap([cube([4, 0, 4], [12, 8, 12], '#0')]); m = { textures: { 0: t, particle: t }, elements: u.elements, display: GUI3D }; ops.push(putBytes(tp, encodePng(u.image))); }
  else { const src = from && await texCanvas(from); m = { parent: shape === 'handheld' ? 'minecraft:item/handheld' : kind === 'block' ? 'minecraft:block/cube_all' : 'minecraft:item/generated', textures: kind === 'block' ? { all: t } : { layer0: t } }; ops.push(src && from ? { op: 'copy', from, to: tp } : putBytes(tp, encodePng(starter()))); }
  if (!caps.flat && m.parent) m.parent = m.parent.replace('minecraft:', '');
  ops.push({ op: 'put', path, json: m }); await apply(ops); return path;
}
function starter(): Bitmap { const b = blank(16, 16); for (let i = 3; i < 13; i++) for (let j = 3; j < 13; j++) { const e = i === 3 || j === 3 || i === 12 || j === 12; b.data.set(e ? [92, 52, 38, 255] : (i + j) % 5 === 0 ? [240, 164, 122, 255] : [214, 120, 80, 255], (j * 16 + i) * 4); } return b; }
export const guessParent = (item: string) => /_(sword|pickaxe|axe|shovel|hoe)$|^(stick|bone|blaze_rod|breeze_rod|bamboo|mace|trident|fishing_rod)$/.test(item) ? 'handheld' : 'flat';

export async function newModel() {
  const v = await ask({ title: 'New 3D model', ok: 'Create', fields: [{ key: 'name', label: 'Name', value: 'My model' }, { key: 'kind', label: 'Made for', type: 'select', options: [['item', 'An item'], ['block', 'A block']] }, { key: 'shape', label: 'Start with', type: 'select', options: [['cube', 'A cube with its own texture'], ['flat', 'A flat icon (or full block)'], ['copy', 'A copy of an existing model']] }], check: (v) => !slug(v.name) ? 'Enter a name with letters or numbers.' : null });
  if (!v) return; const src = v.shape === 'copy' ? (await pick({ title: 'Which model do you want to copy?', kinds: ['model'] }))?.path : undefined; if (v.shape === 'copy' && !src) return;
  go('models', await createModel(v.name, v.kind, v.shape, src));
}
export async function importModel(f: File) {
  const { caps } = useStore.getState(); let j: any; try { j = JSON.parse((await f.text()).replace(/^\uFEFF/, '')); } catch { throw new Error(`${f.name} is not a readable model file.`); }
  const name = f.name.replace(/\.(json|bbmodel)$/i, ''), path = freePath(ownPath('models/item', name, '.json')), ops: Op[] = []; let m: any;
  if (j.meta?.model_format || Array.isArray(j.outliner)) {
    const res = j.resolution || { width: 16, height: 16 }, tx: Record<string, string> = {};
    for (const [i, t] of (j.textures || []).entries()) { if (!t.source?.startsWith('data:')) continue; const p = freePath(ownPath(`textures/${caps.itemDir}`, `${name}_${String(t.name || i).replace(/\.png$/, '')}`, '.png')); ops.push(putBytes(p, encodePng(await decodeImage(await (await fetch(t.source)).blob())))); tx[i] = texRef(p); if (i === 0) tx.particle = tx[i]; }
    const group = new Map<string, string>(); const walk = (l: any[], g: string) => l?.forEach((n) => typeof n === 'string' ? g && group.set(n, g) : walk(n.children, g || n.name || (j.groups || []).find((x: any) => x.uuid === n.uuid)?.name || 'Group')); walk(j.outliner, '');
    const els: El[] = []; for (const e of j.elements || []) {
      if (e.type && e.type !== 'cube') continue; const r = e.rotation || [0, 0, 0], n = r.filter((x: number) => x).length, g = e.inflate || 0, faces: any = {}; let uvs = e.faces;
      if (e.box_uv && !uvs?.north?.uv) uvs = {}; for (const k of FACES) { const q = uvs?.[k]; if (!q || q.texture === null) continue; const ti = q.texture ?? 0, tt = j.textures?.[ti] || {}, W = tt.uv_width || res.width, H = tt.uv_height || res.height; faces[k] = { uv: [q.uv[0] * 16 / W, q.uv[1] * 16 / H, q.uv[2] * 16 / W, q.uv[3] * 16 / H], texture: `#${ti}`, ...(q.rotation ? { rotation: q.rotation } : {}), ...(q.cullface ? { cullface: q.cullface } : {}), ...(q.tint >= 0 ? { tintindex: q.tint } : {}) }; }
      if (n > 1 && !caps.freeRotation) toast(`“${e.name}” uses rotation on several axes, which ${useStore.getState().meta!.version} can’t show. Only one axis was kept.`); const a = r.findIndex((x: number) => x), rot = !n ? undefined : n === 1 && Math.abs(r[a]) <= 45 && r[a] % 22.5 === 0 || !caps.freeRotation ? { origin: e.origin || [8, 8, 8], axis: 'xyz'[a], angle: Math.max(-45, Math.min(45, Math.round(r[a] / 22.5) * 22.5)) } : { origin: e.origin || [8, 8, 8], x: r[0], y: r[1], z: r[2] };
      els.push({ name: e.name, from: e.from.map((x: number) => x - g), to: e.to.map((x: number) => x + g), ...(rot ? { rotation: rot } : {}), ...(e.shade === false ? useStore.getState().caps.shadeOverride ? { shade_direction_override: 'up' } : { shade: false } : {}), faces, group: group.get(e.uuid) });
    }
    if (!els.length) throw new Error('This Blockbench file has no cubes. Meshes are not supported by Minecraft.');
    const { save } = await import('./store'); m = save({ textures: tx, elements: els, display: j.display && Object.keys(j.display).length ? j.display : GUI3D });
    const out = els.some((e) => [...e.from, ...e.to].some((n) => n < -16 || n > 32)); if (out) toast('Some cubes are outside Minecraft’s size limit. Move or shrink them before exporting.', 'error');
  } else if (j.elements || j.parent || j.textures) m = j; else throw new Error(`${f.name} doesn’t look like a Minecraft model.`);
  ops.push({ op: 'put', path, json: m }); await apply(ops); toast('Model imported', 'ok'); go('models', path);
}
export const inherited = (m: Model) => m.elements ? null : m.parent ? resolveModel(m.parent) : null;
