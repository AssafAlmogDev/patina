// Adding Minecraft items and pictures to a model as pieces you can move and stretch, and putting a finished model into the game.
import { apply, exists, readJson, toast, useStore, nice, type Op } from '../core/store';
import { itemModel, resolveModel, texId, texPath, type Resolved } from '../core/resolve';
import { texCanvas } from '../core/three';
import { extrude, modelId } from './io';
import type { El } from './store';
import type { Picked } from '../ui/pick';
import { buildItemDef, buildOverrides, splitItemDef, splitOverrides } from '../../shared/customItems.js';

const plate = (ref: string): El => ({ name: 'Picture', from: [0, 0, 7.5], to: [16, 16, 8.5], faces: { south: { uv: [0, 0, 16, 16], texture: ref }, north: { uv: [16, 0, 0, 16], texture: ref } } });
/** Returns ready-to-place cubes plus the textures they need, reusing texture slots the model already has. */
export async function piecesFrom(p: Picked, have: Record<string, string>): Promise<{ els: El[]; textures: Record<string, string>; name: string }> {
  const src: Resolved[] = []; let name = nice(p.path || p.id);
  if (p.kind === 'item') for (const x of await itemModel(p.id)) src.push(await resolveModel(x.model)); else if (p.kind === 'model') src.push(await resolveModel(p.id)); else src.push({ id: p.id, kind: 'flat', elements: [], textures: { layer0: p.id }, display: {} });
  const textures: Record<string, string> = {}, slot = new Map<string, string>(); for (const k of Object.keys(have)) { const id = texId(have, `#${k}`); if (id && k !== 'particle' && !slot.has(id)) slot.set(id, k); }
  const key = (id: string) => { if (!slot.has(id)) { let n = 0; while (String(n) in have || String(n) in textures) n++; slot.set(id, String(n)); textures[n] = id; } return `#${slot.get(id)}`; }, els: El[] = [];
  for (const r of src) {
    let l: El[]; if (r.kind === 'flat') { const c = await Promise.all(Object.keys(r.textures).filter((k) => /^layer\d$/.test(k)).map((k) => texCanvas(texPath(texId(r.textures, `#${k}`) || '')))); l = c.some((x) => x && Math.max(x.width, x.height) > 32) ? Object.keys(r.textures).filter((k) => /^layer\d$/.test(k)).map((k) => plate(`#${k}`)) : await extrude(r.textures); } else l = structuredClone(r.elements) as El[];
    for (const e of l) els.push({ ...e, group: name, faces: Object.fromEntries(Object.entries(e.faces).flatMap(([f, q]) => { const id = texId(r.textures, q.texture); return id ? [[f, { ...q, texture: key(id), cullface: undefined }]] : []; })) });
  }
  if (!els.length) throw new Error(`Minecraft draws ${name.toLowerCase()} in code, so it has no shape to copy. Pick a different one, or use its texture.`);
  name = els[0].group!; return { els, textures, name };
}

/** Makes an item look like this model everywhere, while keeping its custom items. */
async function itemOp(id: string, model: string): Promise<Op> {
  const { caps } = useStore.getState();
  if (caps.customItems === 'items') { const f = `assets/minecraft/items/${id}.json`, { base, found } = splitItemDef(await readJson(f) || {}); return { op: 'put', path: f, json: buildItemDef({ ...base, model: { type: 'minecraft:model', model } }, found as any) }; }
  const f = `assets/minecraft/models/item/${id}.json`, { base, found } = splitOverrides(await readJson(f) || {}, id, caps.customItems); return { op: 'put', path: f, json: buildOverrides({ parent: model, ...(base.overrides ? { overrides: base.overrides } : {}) }, found as any, id, caps.customItems) };
}
export async function useAs(path: string, target: Picked, both = true) {
  const { caps, overlay } = useStore.getState(), id = modelId(path), ops: Op[] = [];
  if (target.kind === 'item') ops.push(await itemOp(target.id, id));
  else {
    let ref = id; if (!caps.flat && !/:block\//.test(id)) { const p = path.replace(/\/models\/(item\/)?/, '/models/block/'); if (p !== path && !exists(p)) ops.push({ op: 'put', path: p, json: { parent: id } }); ref = modelId(p).replace(':block/', ':'); } else if (!caps.flat) ref = id.replace(':block/', ':');
    const j = await readJson(target.path), variants: any = {}; for (const [k, v] of Object.entries<any>(j?.variants || { '': {} })) { const o = [v].flat()[0]; variants[k] = { model: ref, ...(o.x ? { x: o.x } : {}), ...(o.y ? { y: o.y } : {}) }; }
    ops.push({ op: 'put', path: target.path, json: { variants } }); const item = caps.customItems === 'items' ? `assets/minecraft/items/${target.id}.json` : `assets/minecraft/models/item/${target.id}.json`; if (both && exists(item)) ops.push(await itemOp(target.id, id));
  }
  const before: Op[] = []; for (const o of ops) { const p = (o as any).path; before.push(overlay.has(p) ? { op: 'put', path: p, json: await readJson(p) } : { op: 'delete', path: p }); }
  await apply(ops); toast(`${nice(target.id)} now looks like this model`, 'ok', { label: 'Undo', run: () => apply(before) });
}
