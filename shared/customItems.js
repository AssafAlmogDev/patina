// Custom items are stored once, in version-neutral form, and turned into whatever files the
// project's Minecraft version understands. Switching versions simply regenerates them.
//
// { id, item: 'diamond_sword', name, model: 'ns:item/ruby', cmd: 1001 | null, text: 'ruby' | '', flag: 0 | null, color: '#ff0000' | '', raw?: item-model JSON }
// An item is recognised by its text, its number, or an on/off switch. Several can be set at once.

export const DURABILITY = {
  wooden_sword: 59, wooden_pickaxe: 59, wooden_axe: 59, wooden_shovel: 59, wooden_hoe: 59,
  stone_sword: 131, stone_pickaxe: 131, stone_axe: 131, stone_shovel: 131, stone_hoe: 131,
  iron_sword: 250, iron_pickaxe: 250, iron_axe: 250, iron_shovel: 250, iron_hoe: 250,
  golden_sword: 32, golden_pickaxe: 32, golden_axe: 32, golden_shovel: 32, golden_hoe: 32,
  diamond_sword: 1561, diamond_pickaxe: 1561, diamond_axe: 1561, diamond_shovel: 1561, diamond_hoe: 1561,
  bow: 384, shears: 238, fishing_rod: 64, flint_and_steel: 64, carrot_on_a_stick: 25, elytra: 432, shield: 336, trident: 250,
};

const strip = (s) => String(s || '').replace(/^minecraft:/, '');
const isCmd = (m) => m && strip(m.property) === 'custom_model_data' && !(m.index > 0);
const TINT = 'minecraft:custom_model_data', hex = (n) => `#${((n >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`, rgb = (c) => parseInt(c.slice(1), 16);
/** Reads a model node back into { model, color } or keeps it whole as { raw }. */
function readModel(m) {
  if (m && strip(m.type) === 'model' && !m.transformation) {
    if (!m.tints) return { model: m.model };
    const t = m.tints[0]; if (m.tints.length === 1 && strip(t?.type) === 'custom_model_data' && !(t.index > 0) && typeof t.default === 'number') return { model: m.model, color: hex(t.default) };
  }
  return { model: null, raw: m };
}
export const itemNode = (c) => c.raw || { type: 'minecraft:model', model: c.model, ...(c.color ? { tints: [{ type: TINT, index: 0, default: rgb(c.color) }] } : {}) };

/** Splits an items/<id>.json into our custom entries and the untouched base model. */
export function splitItemDef(def) {
  const found = [];
  let m = def?.model;
  for (;;) {
    if (isCmd(m) && strip(m.type) === 'range_dispatch' && m.fallback) {
      const scale = m.scale ?? 1;
      for (const e of m.entries || []) found.push({ cmd: e.threshold / scale, text: '', ...readModel(e.model) });
      m = m.fallback;
    } else if (isCmd(m) && strip(m.type) === 'select' && m.fallback) {
      for (const c of m.cases || []) for (const w of [c.when].flat())
        found.push({ cmd: null, text: w, ...readModel(c.model) });
      m = m.fallback;
    } else if (m && strip(m.type) === 'condition' && strip(m.property) === 'custom_model_data' && m.on_false) {
      found.push({ cmd: null, text: '', flag: m.index || 0, ...readModel(m.on_true) });
      m = m.on_false;
    } else break;
  }
  return { base: { ...def, model: m }, found };
}

export function buildItemDef(baseDef, items) {
  const { base } = splitItemDef(baseDef);
  const model = itemNode;
  let m = base.model;
  for (const c of items.filter((c) => c.flag != null).sort((a, b) => b.flag - a.flag)) m = { type: 'minecraft:condition', property: 'minecraft:custom_model_data', index: c.flag, on_true: model(c), on_false: m };
  const nums = items.filter((c) => c.cmd != null).sort((a, b) => a.cmd - b.cmd);
  if (nums.length) m = { type: 'minecraft:range_dispatch', property: 'minecraft:custom_model_data', index: 0, entries: nums.map((c) => ({ threshold: c.cmd, model: model(c) })), fallback: m };
  const texts = items.filter((c) => c.text);
  if (texts.length) m = { type: 'minecraft:select', property: 'minecraft:custom_model_data', index: 0, cases: texts.map((c) => ({ when: c.text, model: model(c) })), fallback: m };
  return { ...base, model: m };
}

const only = (p, k) => p && Object.keys(p).length === 1 && p[k] != null;

export function splitOverrides(model, item, mode) {
  const found = [], keep = [];
  const max = DURABILITY[item];
  for (const o of model?.overrides || []) {
    const p = o.predicate;
    if (mode === 'overrides' && only(p, 'custom_model_data')) found.push({ cmd: p.custom_model_data, text: '', model: o.model });
    else if (mode === 'damage' && max && p?.damaged === 0 && p.damage > 0 && Object.keys(p).length === 2) found.push({ cmd: Math.round(p.damage * max), text: '', model: o.model });
    // Restores normal looks for damaged tools; regenerated together with the entries above.
    else if (mode === 'damage' && p?.damaged === 1 && p.damage === 0 && Object.keys(p).length === 2) continue;
    else keep.push(o);
  }
  const base = { ...model };
  if (keep.length) base.overrides = keep; else delete base.overrides;
  return { base, found };
}

export function buildOverrides(baseModel, items, item, mode) {
  const { base } = splitOverrides(baseModel, item, mode);
  const list = items.filter((c) => c.cmd != null && c.model).sort((a, b) => a.cmd - b.cmd);
  const extra = mode === 'damage'
    ? (DURABILITY[item] ? list.map((c) => ({ predicate: { damaged: 0, damage: c.cmd / DURABILITY[item] }, model: c.model })) : [])
    : list.map((c) => ({ predicate: { custom_model_data: c.cmd }, model: c.model }));
  if (extra.length && mode === 'damage') extra.push({ predicate: { damaged: 1, damage: 0 }, model: `item/${item}` });
  const all = [...(base.overrides || []), ...extra];
  return all.length ? { ...base, overrides: all } : base;
}

/** The custom_model_data value for 1.21.4 and newer, e.g. {strings:["ruby"]}. */
export function modelData(c) {
    const parts = [];
    if (c.cmd != null) parts.push(`floats:[${c.cmd}f]`);
    if (c.flag != null) parts.push(`flags:[${Array.from({ length: c.flag + 1 }, (_, i) => i === c.flag).join(',')}]`);
    if (c.text) parts.push(`strings:[${JSON.stringify(c.text)}]`);
    if (parts.length && c.color) parts.push(`colors:[${rgb(c.color)}]`);
    return parts;
}
export function giveCommands(c, caps) {
  const out = [];
  if (caps.customItems === 'items') {
    const parts = modelData(c);
    if (parts.length) out.push(`/give @s minecraft:${c.item}[minecraft:custom_model_data={${parts.join(',')}}]`);
  } else if (caps.customItems === 'overrides') {
    if (c.cmd != null) out.push(caps.components ? `/give @s minecraft:${c.item}[minecraft:custom_model_data=${c.cmd}]` : `/give @s minecraft:${c.item}{CustomModelData:${c.cmd}}`);
  } else if (caps.customItems === 'damage' && c.cmd != null) {
    out.push(caps.flat ? `/give @s minecraft:${c.item}{Damage:${c.cmd},Unbreakable:1b}` : `/give @p minecraft:${c.item} 1 ${c.cmd} {Unbreakable:1}`);
  }
  return out;
}
