// Turns Minecraft's linked JSON (block states -> models -> parents -> textures) into something drawable.
import { readJson, useStore } from './store';
import { fullId, idToPath } from '../../shared/pack.js';

export interface Face { uv?: number[]; texture: string; rotation?: number; cullface?: string; tintindex?: number }
export interface Element { name?: string; from: number[]; to: number[]; rotation?: any; faces: Record<string, Face>; shade?: boolean; shade_direction_override?: string; light_emission?: number; matrix?: number[] }
export interface Resolved { id: string; kind: 'cubes' | 'flat' | 'special'; elements: Element[]; textures: Record<string, string>; display: Record<string, any>; missing?: boolean }

export async function resolveModel(id: string, depth = 0): Promise<Resolved> {
  id = fullId(id);
  const name = id.replace('minecraft:', '');
  if (name === 'builtin/generated') return { id, kind: 'flat', elements: [], textures: {}, display: {} };
  if (name.startsWith('builtin/')) return { id, kind: 'special', elements: [], textures: {}, display: {} };
  const j = await readJson(idToPath(id, 'models', '.json'));
  if (!j) return { id, kind: 'special', elements: [], textures: {}, display: {}, missing: true };
  return resolveJson(id, j, depth);
}
export async function resolveJson(id: string, j: any, depth = 0): Promise<Resolved> {
  const p: Resolved = j.parent && depth < 24 ? await resolveModel(j.parent, depth + 1) : { id, kind: 'cubes', elements: [], textures: {}, display: {} };
  const tx: Record<string, string> = { ...p.textures };
  for (const [k, v] of Object.entries<any>(j.textures || {})) tx[k] = typeof v === 'object' ? v.sprite : v;
  return { id, kind: j.elements ? 'cubes' : p.kind, elements: j.elements || p.elements, textures: tx, display: { ...p.display, ...(j.display || {}) }, missing: p.missing };
}
export function texId(textures: Record<string, string>, ref: string): string | null {
  let t: string | undefined = ref;
  for (let i = 0; i < 12 && t; i++) { if (t.startsWith('#')) t = textures[t.slice(1)]; else if (i === 0 && textures[t]) t = textures[t]; else return fullId(t); }
  return null;
}
export const texPath = (id: string) => idToPath(id, 'textures', '.png');

const strip = (s?: string) => String(s || '').replace(/^minecraft:/, '');
export interface ItemPart { model: string; tints?: number[] }
const GRASS = 0x7cbd6b;
export function itemParts(node: any): ItemPart[] {
  if (!node) return [];
  switch (strip(node.type)) {
    case 'model': return [{ model: node.model, tints: node.tints?.map((t: any) => strip(t.type) === 'grass' ? GRASS : typeof t.value === 'number' ? t.value & 0xffffff : typeof t.default === 'number' ? t.default & 0xffffff : 0xffffff) }];
    case 'condition': return itemParts(node.on_false);
    case 'range_dispatch': case 'select': return itemParts(node.fallback || (node.cases || node.entries)?.[0]?.model);
    case 'composite': return (node.models || []).flatMap(itemParts);
    case 'special': return node.base ? [{ model: node.base }] : [];
    default: return [];
  }
}
/** Every model mentioned anywhere in an item definition. */
export function allItemModels(node: any, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => allItemModels(n, out));
  else if (node && typeof node === 'object') { if (typeof node.model === 'string') out.add(fullId(node.model)); if (typeof node.base === 'string') out.add(fullId(node.base)); Object.values(node).forEach((n) => allItemModels(n, out)); }
  return out;
}
export const itemDefPath = (id: string) => idToPath(id, 'items', '.json');
export async function itemModel(id: string): Promise<ItemPart[]> {
  if (useStore.getState().caps.customItems === 'items') { const d = await readJson(itemDefPath(id)); return itemParts(d?.model); }
  const [ns, n] = fullId(id).split(':'); return [{ model: `${ns}:item/${n}` }];
}

export interface Variant { model: string; x: number; y: number; when: string }
const norm = (m: string) => { const f = fullId(m); return useStore.getState().caps.flat || f.includes(':block/') ? f : f.replace(':', ':block/'); };
export async function blockVariants(path: string): Promise<Variant[]> {
  const j = await readJson(path); if (!j) return [];
  const out: Variant[] = [], add = (v: any, when: string) => { for (const o of [v].flat()) if (o?.model) out.push({ model: norm(o.model), x: o.x || 0, y: o.y || 0, when }); };
  for (const [k, v] of Object.entries<any>(j.variants || {})) add(v, k);
  for (const p of j.multipart || []) add(p.apply, p.when ? JSON.stringify(p.when).replace(/["{}]/g, '') : 'always');
  return out;
}
/** Picks the state that looks most like the block's icon. */
export async function blockIcon(path: string): Promise<Variant[]> {
  const j = await readJson(path); if (!j) return [];
  const v = await blockVariants(path);
  if (j.multipart) { const base = v.filter((x) => x.when === 'always'); return base.length ? base.slice(0, 1) : v.slice(0, 1); }
  const pref = v.find((x) => /facing=south|facing=north/.test(x.when) && !/half=(upper|top)|open=true|part=head/.test(x.when)) || v.find((x) => !/half=upper/.test(x.when)) || v[0];
  return pref ? [pref] : [];
}
export const blockTint = (name: string) => /grass|fern|leaves|vine|lily_pad|sugar_cane|stem|bush/.test(name) && !/cherry|azalea|pale|dead|firefly/.test(name) ? GRASS : 0xffffff;
