// Creating, converting and importing models.
import { pick } from '../ui/pick';
import { apply, go, putBytes, toast, useStore, readJson, pickFiles, exists, type Op } from '../core/store';
import { freePath, ownPath } from '../core/actions';
import { decodeImage, encodePng, blank, type Bitmap } from '../core/png';
import { ask } from '../ui/kit';
import { cube, type El, type Model } from './store';
import { resolveModel, resolveJson, texId, texPath } from '../core/resolve';
import { texCanvas, FACES } from '../core/three';
import { fullId, slug } from '../../shared/pack.js';
import { fromGeometry, isBlockbench, isGeometry, readBlockbench } from '../../shared/blockbench.js';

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
const isModelFile = (f: File) => /\.(json|bbmodel)$/i.test(f.name), base = (s: string) => slug(s.split(/[\\/:]/).pop()!.replace(/\.\w+$/, ''));
export interface Loaded { name: string; m: any; ops: Op[]; notes: string[]; used: Set<File> }
/** Reads a Blockbench, Bedrock or Minecraft model. Pictures are matched by name, and asked for when they are missing. */
export async function readModel(f: File, pics: File[] = []): Promise<Loaded> {
  const { caps, meta } = useStore.getState(); let j: any; try { j = JSON.parse((await f.text()).replace(/^\uFEFF/, '')); } catch { throw new Error(`${f.name} is not a readable model file.`); }
  const name = f.name.replace(/(\.geo)?\.(json|bbmodel)$/i, ''), ops: Op[] = [], notes: string[] = [], used = new Set<File>(), taken = new Set<string>(); let m: any;
  const save = (label: string, png: Bitmap, anim?: any) => { let p = freePath(ownPath(`textures/${caps.itemDir}`, label, '.png')); while (taken.has(p)) p = p.replace(/\.png$/, '_b.png'); taken.add(p); ops.push(putBytes(p, encodePng(png))); if (anim) ops.push({ op: 'put', path: `${p}.mcmeta`, json: { animation: anim } }); return texRef(p); };
  /** Finds the missing pictures among the dropped files, then asks once. */
  const find = async (want: string[]) => { const get = (l: File[]) => want.map((w) => l.find((x) => base(x.name) === base(w))); let got = get(pics); if (got.some((x) => !x)) { const miss = want.filter((_, i) => !got[i]); if (miss.length === 1 && pics.length === 1 && !got.includes(pics[0])) got = got.map((x) => x || pics[0]); else if (await ask({ title: miss.length === 1 ? 'Add the picture for this model?' : `Add the ${miss.length} pictures for this model?`, body: `${name} doesn’t include ${miss.length === 1 ? 'its texture' : 'these textures'}: ${miss.slice(0, 6).join(', ')}. You can also continue without and paint or choose one later.`, ok: 'Choose pictures', cancel: 'Continue without' })) { const more = await pickFiles('image/*', true), g2 = get(more); let rest = more.filter((x) => !g2.includes(x)); got = got.map((x, i) => x || g2[i] || rest.shift()); } } got.forEach((x) => x && used.add(x)); return got; };
  const geo = isGeometry(j);
  if (geo || isBlockbench(j)) {
    const r = readBlockbench(geo ? fromGeometry(j) : j, { free: caps.freeRotation }), tx: Record<string, string> = {};
    if (!r.elements.length) throw new Error(r.notes.shapes ? `${f.name} is made of smooth shapes (meshes). Minecraft Java models can only have cubes.` : `${f.name} has no cubes in it.`);
    if (!r.textures.length) r.textures.push({ name: 'texture', source: null, ratio: 0, frametime: 1, interpolate: false });
    const files = r.textures.some((t) => !t.source) ? await find(r.textures.filter((t) => !t.source).map((t) => t.name)) : []; let n = 0;
    for (const [i, t] of r.textures.entries()) {
      const file = t.source ? null : files[n++], img = t.source ? await decodeImage(await (await fetch(t.source)).blob()) : file ? await decodeImage(file) : plain(r.resolution), frames = t.ratio ? img.h / img.w / t.ratio : 1;
      tx[i] = save(r.textures.length === 1 ? name : `${name} ${t.name}`, img, frames > 1 && Number.isInteger(frames) ? { ...(t.frametime !== 1 ? { frametime: t.frametime } : {}), ...(t.interpolate ? { interpolate: true } : {}), ...(t.ratio !== 1 ? { width: img.w, height: img.h / frames } : {}) } : undefined); if (!i) tx.particle = tx[i];
    }
    for (const e of r.elements) { if (e.shade === false && caps.shadeOverride) { delete e.shade; e.shade_direction_override = 'up'; } for (const q of Object.values<any>(e.faces)) if (!(q.texture.slice(1) in tx)) q.texture = '#0'; }
    const k = Math.min(1, 16 / Math.max(1, r.size)), fit = Object.fromEntries(Object.entries<any>(GUI3D).map(([s, d]) => [s, s === 'head' ? { ...d, scale: d.scale.map(() => Math.min(4, Math.round(1000 / r.notes.scaled) / 1000)) } : { ...d, scale: d.scale.map((x: number) => Math.round(x * k * 1000) / 1000) }]));
    const { save: write } = await import('./store'); m = { ...r.more, ...write({ textures: tx, elements: r.elements, display: Object.keys(r.display).length ? r.display : fit }) };
    if (r.notes.shapes) notes.push(`${r.notes.shapes} smooth ${r.notes.shapes === 1 ? 'shape was' : 'shapes were'} left out, because Minecraft only allows cubes.`);
    if (r.notes.rounded) notes.push(`${r.notes.rounded} ${r.notes.rounded === 1 ? 'cube was' : 'cubes were'} straightened to the closest angle ${meta!.version} allows.`);
    if (r.notes.scaled < 1) notes.push('It was too big for Minecraft, so it was shrunk to fit.'); else if (r.notes.moved) notes.push('It was moved to fit inside Minecraft’s limits.');
    if (r.notes.animations) notes.push('Its animations were left out. Resource packs can’t animate models.');
  } else if (j.elements || j.parent || j.textures) {
    m = { ...j }; const own: [string, string][] = Object.entries<any>(j.textures || {}).filter((x): x is [string, string] => typeof x[1] === 'string' && !x[1].startsWith('#')), dropped = (id: string) => pics.some((p) => base(p.name) === base(id)), want = [...new Set(own.map((x) => x[1]))].filter((id) => dropped(id) || !exists(texPath(fullId(id))));
    if (want.length) { const files = await find(want), map = new Map<string, string>(); for (const [i, id] of want.entries()) if (files[i]) map.set(id, save(want.length === 1 ? name : `${name} ${base(id)}`, await decodeImage(files[i]!))); m.textures = Object.fromEntries(Object.entries<any>(j.textures).map(([k, v]) => [k, map.get(v) || v])); if (map.size < want.length) notes.push(`${want.length - map.size} ${want.length - map.size === 1 ? 'picture is' : 'pictures are'} still missing. Click it under Textures to choose one.`); }
  } else throw new Error(`${f.name} doesn’t look like a 3D model.`);
  return { name, m, ops, notes, used };
}
const plain = ({ width: w, height: h }: { width: number; height: number }) => { const b = blank(Math.min(512, w), Math.min(512, h)); for (let i = 0; i < b.data.length; i += 4) { const x = (i / 4) % b.w, y = Math.floor(i / 4 / b.w); b.data.set((x + y) % 2 ? [196, 190, 184, 255] : [208, 202, 196, 255], i); } return b; };
export async function importModel(f: File, pics: File[] = []) {
  const r = await readModel(f, pics), path = freePath(ownPath('models/item', r.name, '.json')); await apply([...r.ops, { op: 'put', path, json: r.m }]);
  toast(`${r.name} imported${r.notes.length ? `. ${r.notes.join(' ')}` : ''}`, 'ok'); go('models', path); return r.used;
}
export const pickModels = async () => { const l = await pickFiles('.bbmodel,.json,image/*', true), pics = l.filter((f) => f.type.startsWith('image/')), files = l.filter(isModelFile); if (l.length && !files.length) throw new Error('Choose a .bbmodel or .json model. You can pick its pictures at the same time.'); return { files, pics }; };
export const inherited = (m: Model) => m.elements ? null : m.parent ? resolveModel(m.parent) : null;
