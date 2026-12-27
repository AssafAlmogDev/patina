// Finds which in-game shape a texture belongs to, e.g. entity/pig/pig_cold_baby -> pig_baby.
const ALIAS = [
  [/^entity\/(player\/slim|alex)/, 'player_slim'], [/^entity\/(player\/wide|steve)/, 'player'],
  [/^entity\/pig\/(pig_)?cold(_pig)?$/, 'cold_pig'], [/^entity\/cow\/(cow_)?cold(_cow)?$/, 'cold_cow'], [/^entity\/cow\/(cow_)?cold(_cow)?_baby$/, 'cold_cow_baby'], [/^entity\/cow\/(cow_)?warm(_cow)?_baby$/, 'warm_cow_baby'], [/^entity\/cow\/(cow_)?warm(_cow)?$/, 'warm_cow'], [/^entity\/chicken\/(chicken_)?cold(_chicken)?$/, 'cold_chicken'],
  [/^entity\/pig\/.*baby/, 'pig_baby'], [/^entity\/pig\/.*saddle/, 'pig#saddle'], [/^entity\/pig\//, 'pig'], [/^entity\/cow\/.*mooshroom.*baby/, 'mooshroom_baby'], [/^entity\/cow\/.*mooshroom/, 'mooshroom'], [/^entity\/cow\/.*baby/, 'cow_baby'], [/^entity\/cow\//, 'cow'], [/^entity\/chicken\/.*baby/, 'chicken_baby'], [/^entity\/chicken/, 'chicken'],
  [/^entity\/sheep\/sheep_(fur|wool)_undercoat/, 'sheep#wool_undercoat'], [/^entity\/sheep\/.*(fur|wool).*baby|^entity\/sheep\/.*baby.*wool/, 'sheep_baby#wool'], [/^entity\/sheep\/.*(fur|wool)/, 'sheep#wool'],
  [/^entity\/cat\/.*ocelot.*baby/, 'ocelot_baby'], [/^entity\/cat\/ocelot/, 'ocelot'], [/^entity\/cat\/.*collar.*baby|^entity\/cat\/.*baby.*collar/, 'cat_baby#collar'], [/^entity\/cat\/.*collar/, 'cat#collar'], [/^entity\/cat\/.*baby/, 'cat_baby'], [/^entity\/cat\//, 'cat'],
  [/^entity\/wolf\/.*baby/, 'wolf_baby'], [/^entity\/wolf\//, 'wolf'], [/^entity\/horse\/armor/, 'horse_armor'], [/^entity\/horse\/.*donkey.*baby/, 'donkey_baby'], [/^entity\/horse\/donkey/, 'donkey'], [/^entity\/horse\/.*mule.*baby/, 'mule_baby'], [/^entity\/horse\/mule/, 'mule'], [/^entity\/horse\/.*baby/, 'horse_baby'], [/^entity\/horse\//, 'horse'],
  [/^entity\/llama\/decor/, 'llama#decor'], [/^entity\/llama\/spit/, 'llama_spit'], [/^entity\/llama\/.*baby/, 'llama_baby'], [/^entity\/llama\//, 'llama'], [/^entity\/(bear\/)?polar_?bear.*baby|^entity\/bear\/.*baby/, 'polar_bear_baby'], [/^entity\/bear\//, 'polar_bear'],
  [/^entity\/(villager|zombie_villager)\/(biome|type|profession|profession_level)\//, 'villager'], [/^entity\/villager\/.*baby/, 'villager_baby'], [/^entity\/villager\//, 'villager'], [/^entity\/zombie_villager\/.*baby/, 'zombie_villager_baby'], [/^entity\/zombie_villager\//, 'zombie_villager'],
  [/^entity\/signs?\//, null], [/^entity\/bed\//, null], [/^entity\/banner_base|^entity\/banner\/base/, 'standing_banner'], [/^entity\/(banner)\//, 'standing_banner#flag'], [/^entity\/shield(_base|\/)/, 'shield'],
  [/^entity\/chest\/.*_left$/, 'double_chest_left'], [/^entity\/chest\/.*_right$/, 'double_chest_right'], [/^entity\/chest\//, 'chest'], [/^entity\/shulker\/.*(spark|bullet)/, 'shulker_bullet'], [/^entity\/shulker\//, 'shulker'], [/^entity\/decorated_pot\/decorated_pot_base/, 'decorated_pot_base'],
  [/^entity\/enchanting_table_book|^entity\/.*lectern_book|enchantment\/.*book/, 'book'], [/^entity\/end_crystal/, 'end_crystal'], [/^entity\/enderdragon\/dragon(_eyes)?$/, 'ender_dragon'], [/^entity\/wither\/wither_armor/, 'wither#armor'], [/^entity\/wither\//, 'wither'], [/^entity\/creeper\/creeper_armor/, 'creeper#armor'],
  [/^entity\/projectiles?\/.*arrow/, 'arrow'], [/^entity\/(projectiles\/)?wind_charge/, 'wind_charge'], [/^entity\/trident|trident_riptide$/, 'trident'], [/^entity\/minecart/, 'minecart'], [/^entity\/lead_knot|leash_knot/, 'leash_knot'], [/^entity\/iron_golem/, 'iron_golem'], [/^entity\/snow_golem/, 'snow_golem'], [/^entity\/illager\/vex/, 'vex'], [/^entity\/illager\/ravager/, 'ravager'], [/^entity\/illager\/evoker_fangs/, 'evoker_fangs'],
  [/^entity\/fish\/tropical_a_pattern/, 'tropical_fish_small#pattern'], [/^entity\/fish\/tropical_b_pattern/, 'tropical_fish_large#pattern'], [/^entity\/fish\/tropical_a/, 'tropical_fish_small'], [/^entity\/fish\/tropical_b/, 'tropical_fish_large'], [/^entity\/fish\/pufferfish/, 'pufferfish_big'], [/^entity\/slime\/magmacube/, 'magma_cube'], [/^entity\/elytra/, 'elytra'], [/^entity\/bee\/bee_stinger/, 'bee_stinger'],
  [/^entity\/equipment\/humanoid_leggings/, 'player#leggings'], [/^entity\/equipment\/humanoid_baby/, 'zombie_baby#chestplate'], [/^entity\/equipment\/humanoid/, 'player#chestplate'], [/^models\/armor\/.*layer_2/, 'player#leggings'], [/^models\/armor\//, 'player#chestplate'], [/^entity\/equipment\/wings/, 'elytra'], [/^entity\/equipment\/wolf_body/, 'wolf_armor'], [/^entity\/equipment\/horse_body/, 'horse_armor'], [/^entity\/equipment\/llama_body\/.*baby/, 'llama_baby#decor'], [/^entity\/equipment\/llama_body/, 'llama#decor'], [/^entity\/equipment\/pig_saddle/, 'pig#saddle'], [/^entity\/equipment\/strider_saddle/, 'strider#saddle'], [/^entity\/equipment\/camel.*saddle/, 'camel#saddle'], [/^entity\/equipment\/(donkey|mule)_saddle/, 'donkey#saddle'], [/^entity\/equipment\/(\w*horse)_saddle/, 'horse#saddle'], [/^entity\/equipment\/nautilus_body/, 'nautilus_armor'], [/^entity\/equipment\/nautilus_saddle/, 'nautilus#saddle'], [/^entity\/equipment\/happy_ghast_body/, 'happy_ghast_harness'],
];
const words = (s) => s.split(/[^a-z0-9]+/).filter(Boolean);
/** Best shape name for a texture path, or null. `shapes` maps names to { w, h }. */
export function shapeName(path, shapes, tw, th) {
  const t = path.replace(/^assets\/[^/]+\/textures\//, '').replace(/\.png$/, '');
  if (!/^(entity|models\/armor)/.test(t)) return null;
  const fits = (n) => shapes[n] && (!tw || Math.abs(shapes[n].w / shapes[n].h - tw / th) < 0.01);
  for (const [r, n] of ALIAS) if (r.test(t)) { if (n === null) return null; if (fits(n)) return n; }
  const file = new Set(words(t.split('/').pop())), dir = new Set(words(t.slice(7))), flat = t.replace(/[^a-z0-9]/g, ''); let best = null, top = 0;
  for (const n of Object.keys(shapes)) {
    if (!fits(n) || /#(helmet|chestplate|leggings|boots)$/.test(n)) continue;
    const w = words(n); if (!w.every((x) => dir.has(x) || (x !== 'baby' && x.length > 2 && flat.includes(x)))) continue;
    if (dir.has('baby') !== w.includes('baby') && dir.has('baby')) continue;
    const s = w.reduce((a, x) => a + (file.has(x) ? 3 : 2), 0) - (w.length > 1 && !file.has(w[w.length - 1]) ? 1 : 0); if (s > top) { top = s; best = n; }
  }
  return best;
}
/** Shapes drawn together so the texture is shown whole, e.g. a full suit of armour. */
export const shapeSet = (n) => /#chestplate$/.test(n) ? ['helmet', 'chestplate', 'boots'].map((p) => n.replace('chestplate', p)) : /^conduit/.test(n) ? [n] : [n];
