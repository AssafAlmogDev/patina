// What a texture looks like in the world: the 3D shape to paint on, and the other textures next to it.
import { create } from 'zustand';
import { closers, exists, filesIn, go, nice } from '../core/store';
import { blockIcon, blockTint, blockVariants, resolveModel, texId, texPath, type Element, type Resolved } from '../core/resolve';
import { flatElements } from '../core/three';
import { shapeFor } from '../model/shapes';
import { dropHooks } from '../core/actions';
import { fullId } from '../../shared/pack.js';

export interface Ctx { back?: { page: string; arg?: string; label: string }; model?: string; block?: string }
export const useCtx = create<{ by: Record<string, Ctx> }>(() => ({ by: {} }));
closers.add(() => useCtx.setState({ by: {} }));
dropHooks.back = (p) => useCtx.getState().by[p]?.back;
/** Opens a texture and remembers where the person came from, so they can go straight back. */
export function paintFrom(path: string, ctx: Ctx) { useCtx.setState((s) => ({ by: { ...s.by, [path]: ctx } })); go('textures', path); }

export interface Side { path: string; label: string; dup?: boolean }
export interface Scene { kind: 'block' | 'entity' | 'item' | 'model'; elements: Element[]; textures: Record<string, string>; sides: Side[]; tint?: number; title: string; block?: string; model?: string }
const DIR: Record<string, string> = { up: 'Top', down: 'Bottom', north: 'Front', south: 'Back', east: 'Right', west: 'Left' };
/** Names each texture of a model by the faces it covers. */
export function sidesOf(r: Resolved): Side[] {
  const m = new Map<string, Set<string>>(); for (const e of r.elements) for (const [f, q] of Object.entries(e.faces)) { const id = texId(r.textures, q.texture); if (!id || !exists(texPath(id))) continue; const p = texPath(id); if (!m.has(p)) m.set(p, new Set()); m.get(p)!.add(f); }
  const out: Side[] = [...m].map(([path, s]) => { const h = ['north', 'south', 'east', 'west'].filter((x) => s.has(x)), v = [s.has('up') && 'Top', s.has('down') && 'Bottom'].filter(Boolean) as string[]; return { path, label: h.length === 4 && v.length === 2 ? (m.size === 1 ? 'All sides' : nice(path)) : [...v, ...(h.length >= 3 ? ['Sides'] : h.map((x) => DIR[x]))].slice(0, 2).join(' and ') }; });
  for (const s of out) if (out.filter((x) => x.label === s.label).length > 1) s.dup = true; for (const s of out) if (s.dup && out.findIndex((x) => x.dup && x.label === s.label) !== out.indexOf(s)) s.label = nice(s.path);
  const rank = (l: string) => ['Top', 'Sides', 'Front', 'Bottom'].findIndex((x) => l.startsWith(x)) + 1 || 9; out.sort((a, b) => rank(a.label) - rank(b.label));
  for (const k of Object.keys(r.textures)) { const id = texId(r.textures, `#${k}`), p = id && texPath(id); if (p && exists(p) && !out.some((x) => x.path === p)) out.push({ path: p, label: k === 'particle' ? 'Break particles' : r.kind === 'flat' ? `Layer ${out.length + 1}` : nice(p) }); }
  return out;
}
const uses = (r: Resolved, path: string) => Object.keys(r.textures).some((k) => { const t = texId(r.textures, `#${k}`); return t && texPath(t) === path; });
/** Every texture of a block over all of its states, and the state that shows the wanted one best. */
export async function blockScene(state: string, path?: string): Promise<Scene | null> {
  const ids = [...new Set([...(await blockIcon(state)), ...(await blockVariants(state))].map((v) => v.model))].slice(0, 80), rs = (await Promise.all(ids.map((m) => resolveModel(m)))).filter((r) => r.elements.length); if (!rs.length) return null;
  const sides: Side[] = []; for (const r of rs) for (const s of sidesOf(r)) if (!sides.some((x) => x.path === s.path)) sides.push(rs.length > 1 && r !== rs[0] && sides.some((x) => x.label === s.label) ? { ...s, label: nice(s.path) } : s);
  const r = path ? rs.find((r) => uses(r, path)) : rs[0]; if (!r) return null;
  return { kind: 'block', elements: r.elements, textures: r.textures, sides, tint: blockTint(state), title: nice(state), block: state };
}
/** Finds a model that actually uses this texture so the preview matches the game. */
async function findModel(path: string): Promise<Resolved | null> {
  const m = /^assets\/([^/]+)\/textures\/(blocks?|items?)\/(.+)\.png$/.exec(path); if (!m) return null;
  const kind = m[2].startsWith('b') ? 'block' : 'item', n = m[3], c = [n, n.replace(/_(top|side|front|bottom|end|on|off|inner|outer|back|stage\d+|\d+)$/, ''), n.replace(/_(front|side|top)_on$/, ''), `${n}_block`];
  for (const x of c) { if (!exists(`assets/${m[1]}/models/${kind}/${x}.json`)) continue; const r = await resolveModel(`${m[1]}:${kind}/${x}`); if (uses(r, path) && (r.kind === 'flat' || r.elements.length)) return r; }
  if (m[1] !== 'minecraft') for (const f of filesIn('models').filter((f) => f.startsWith(`assets/${m[1]}/`))) { const r = await resolveModel(f.replace(/^assets\/([^/]+)\/models\/(.+)\.json$/, '$1:$2')); if (uses(r, path)) return r; }
  return null;
}
const states = (path: string) => { const m = /^assets\/([^/]+)\/textures\/blocks?\/(?:.*\/)?([^/]+)\.png$/.exec(path); if (!m) return []; const n = m[2], out: string[] = []; const w = n.split('_'); for (let i = w.length; i > 0; i--) { const b = w.slice(0, i).join('_'); for (const x of [b, `${b}_block`, `${b}_planks`, `${b}_door`, `${b}_plant`]) out.push(`assets/${m[1]}/blockstates/${x}.json`); } return out.filter(exists).slice(0, 6); };
export async function sceneFor(path: string, w: number, h: number, ctx?: Ctx): Promise<Scene | null> {
  const id = path.replace(/^assets\/([^/]+)\/textures\/(.+)\.png$/, '$1:$2');
  const model = async (r: Resolved, kind: Scene['kind']): Promise<Scene> => ({ kind, elements: r.kind === 'flat' ? await flatElements(r) : r.elements, textures: r.textures, sides: sidesOf(r), title: nice(r.id), model: r.id });
  if (ctx?.model) { const r = await resolveModel(ctx.model); if (uses(r, path)) return model(r, r.kind === 'flat' ? 'item' : 'model'); }
  if (ctx?.block) { const s = await blockScene(ctx.block, path); if (s) return s; }
  const sh = await shapeFor(path, w, h); if (sh) { const dir = path.slice(0, path.lastIndexOf('/') + 1), l = filesIn('entity').concat(filesIn('armor')).filter((f) => f.endsWith('.png') && f.startsWith(dir) && !f.slice(dir.length).includes('/')); return { kind: 'entity', elements: sh.elements, textures: { t: id }, title: sh.name, sides: l.length > 1 && l.length <= 48 ? l.map((p) => ({ path: p, label: nice(p) })) : [] }; }
  for (const s of states(path)) { const b = await blockScene(s, path); if (b) return b; }
  const r = await findModel(path); if (r) return model(r, r.kind === 'flat' ? 'item' : 'block');
  if (/\/textures\/items?\//.test(path)) return { kind: 'item', elements: await flatElements({ textures: { layer0: id } } as any), textures: { layer0: id }, sides: [], title: nice(path) };
  if (/\/textures\/blocks?\//.test(path)) { const f = { texture: '#t' }; return { kind: 'block', elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { north: f, south: f, east: f, west: f, up: f, down: f } }], textures: { t: id }, sides: [], title: nice(path) }; }
  return null;
}
export { fullId };
