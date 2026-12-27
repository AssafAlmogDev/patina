// Resource format changes between versions, taken from Mojang's changelogs (26.3, 26.4) and checked against the game files.
/** Files that moved: [pack format where the new name starts, old, new] (relative to assets/minecraft/textures/). */
export const RENAMES = [
  [89, 'trims/color_palettes/trim_palette.png', 'palettes/trim_base.png'],
  ...['amethyst', 'copper', 'copper_darker', 'diamond', 'diamond_darker', 'emerald', 'gold', 'gold_darker', 'iron', 'iron_darker', 'lapis', 'netherite', 'netherite_darker', 'quartz', 'redstone', 'resin'].map((n) => [89, `trims/color_palettes/${n}.png`, `palettes/trim/${n}.png`]),
  [97, 'item/jungle_temple_map.png', 'item/jungle_pyramid_map.png'], [97, 'item/trial_chamber_map.png', 'item/buried_trial_chambers_map.png'],
  [100, 'gui/sprites/friends/button.png', 'gui/sprites/friends/tab.png'], [100, 'gui/sprites/friends/button_highlighted.png', 'gui/sprites/friends/tab_highlighted.png'],
  [100, 'gui/sprites/friends/loading.png', 'gui/sprites/widget/loading.png'], [100, 'gui/sprites/pause_menu/social_interactions.png', 'gui/sprites/pause_menu/feedback.png'],
];
export function renamed(path, from, to) {
  const m = /^assets\/minecraft\/textures\/(.+?)(\.mcmeta)?$/.exec(path); if (!m) return null; let p = m[1];
  if (to > from) for (const [f, a, b] of RENAMES) { if (from < f && to >= f && p === a) p = b; }
  else for (const [f, a, b] of [...RENAMES].reverse()) if (from >= f && to < f && p === b) p = a;
  return p === m[1] ? null : `assets/minecraft/textures/${p}${m[2] || ''}`;
}
/** 26.4 locks these texts so packs cannot replace them. */
export const lockedKey = (key, format) => format >= 104 && /^menu\.custom_(options|screen_info)/.test(key);

const QUAD = [[0, 'minecraft:core/screenquad'], [99, 'minecraft:core/screentriangle']];
export const screenVertex = (format) => QUAD[format >= 99 ? 1 : 0][1];
export function convertEffect(j, to) {
  let hit = false; const passes = (j.passes || []).map((p) => { const v = /(^|:)core\/screen(quad|triangle)$/.test(p.vertex_shader || '') ? screenVertex(to) : p.vertex_shader; if (v !== p.vertex_shader) { hit = true; return { ...p, vertex_shader: v }; } return p; });
  return hit ? { ...j, passes } : null;
}
/** From format 93 shaders use #include and numbered inputs/outputs. Returns { text, ok }. */
export function convertShader(src, name, from, to) {
  const now = to >= 93; if (from >= 93 === now) return { text: src, ok: true }; let ok = true, text = src;
  if (now) {
    text = text.replace(/^([ \t]*)#moj_import\b/gm, '$1#include').replace(/\bgl_VertexID\b/g, 'gl_VertexIndex');
    for (const dir of ['in', 'out']) { let n = 0; const vin = dir === 'in' && name.endsWith('.vsh'); text = text.replace(new RegExp(`^([ \\t]*)((?:flat\\s+|smooth\\s+)?${dir}\\s+\\w+\\s+\\w+\\s*;)`, 'gm'), (_, s, d) => `${s}layout(location = ${n++}) ${d}`); if (n > 1 || vin && n) ok = false; }
    text = /^#version.*$/m.test(text) ? text.replace(/^#version.*$/m, '#version 330') : `#version 330\n${text}`;
    if (!/GL_ARB_separate_shader_objects/.test(text)) text = text.replace(/^#version.*$/m, '$&\n#extension GL_ARB_separate_shader_objects : require');
  } else text = text.replace(/^([ \t]*)#include\b/gm, '$1#moj_import').replace(/\bgl_VertexIndex\b/g, 'gl_VertexID').replace(/^#extension GL_ARB_separate_shader_objects.*\r?\n/gm, '').replace(/layout\s*\(\s*location\s*=\s*\d+\s*\)\s*((?:flat\s+|smooth\s+)?(?:in|out)\s)/g, '$1');
  return { text, ok };
}
/** `shade: false` became `shade_direction_override: "up"` in format 91. */
export function convertModel(j, to) {
  let hit = false; if (!Array.isArray(j?.elements)) return null;
  const elements = j.elements.map((e) => { if (to >= 91 && 'shade' in e) { const { shade, ...r } = e; hit = true; return shade === false ? { shade_direction_override: 'up', ...r } : r; } if (to < 91 && 'shade_direction_override' in e) { const { shade_direction_override: d, ...r } = e; hit = true; return d === 'up' ? { ...r, shade: false } : r; } return e; });
  return hit ? { ...j, elements } : null;
}
