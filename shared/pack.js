// Version rules shared by the server and the interface.

/** Pack formats read from version.json inside each official client jar. */
export const FORMATS = {
  '26.4.1':[104,0],'26.4':[104,0],'26.3':[97,1],'26.2':[88,0],'26.1.2':[84,0],'26.1.1':[84,0],'26.1':[84,0],
  '1.21.11':[75,0],'1.21.10':[69,0],'1.21.9':[69,0],'1.21.8':[64,0],'1.21.7':[64,0],'1.21.6':[63,0],'1.21.5':[55,0],'1.21.4':[46,0],
  '1.21.3':[42,0],'1.21.2':[42,0],'1.21.1':[34,0],'1.21':[34,0],'1.20.6':[32,0],'1.20.5':[32,0],'1.20.4':[22,0],'1.20.3':[22,0],
  '1.20.2':[18,0],'1.20.1':[15,0],'1.20':[15,0],'1.19.4':[13,0],'1.19.3':[12,0],'1.19.2':[9,0],'1.19.1':[9,0],'1.19':[9,0],
  '1.18.2':[8,0],'1.18.1':[8,0],'1.18':[8,0],'1.17.1':[7,0],'1.17':[7,0],'1.16.5':[6,0],'1.16.4':[6,0],'1.16.3':[6,0],'1.16.2':[6,0],
  '1.16.1':[5,0],'1.16':[5,0],'1.15.2':[5,0],'1.15.1':[5,0],'1.15':[5,0],'1.14.4':[4,0],'1.14.3':[4,0],'1.14.2':[4,0],'1.14.1':[4,0],'1.14':[4,0],
  '1.13.2':[4,0],'1.13.1':[4,0],'1.13':[4,0],'1.12.2':[3,0],'1.12.1':[3,0],'1.12':[3,0],'1.11.2':[3,0],'1.11.1':[3,0],'1.11':[3,0],
  '1.10.2':[2,0],'1.10.1':[2,0],'1.10':[2,0],'1.9.4':[2,0],'1.9.3':[2,0],'1.9.2':[2,0],'1.9.1':[2,0],'1.9':[2,0],
  '1.8.9':[1,0],'1.8.8':[1,0],'1.8.7':[1,0],'1.8.6':[1,0],'1.8.5':[1,0],'1.8.4':[1,0],'1.8.3':[1,0],'1.8.2':[1,0],'1.8.1':[1,0],'1.8':[1,0],
  '1.7.10':[1,0],'1.7.9':[1,0],'1.7.8':[1,0],'1.7.7':[1,0],'1.7.6':[1,0],'1.7.5':[1,0],'1.7.4':[1,0],'1.7.2':[1,0],
};

/** What a version can do. `version` disambiguates format 4, which spans 1.13 (no custom model data) and 1.14. */
export function capabilities(format, version = '') {
  const f = Array.isArray(format) ? format[0] : format;
  return {
    flat: f >= 4,                         // textures/block + JSON language files instead of textures/blocks + .lang
    blockDir: f >= 4 ? 'block' : 'blocks',
    itemDir: f >= 4 ? 'item' : 'items',
    customItems: f >= 46 ? 'items' : f >= 4 && !/^1\.13/.test(version) ? 'overrides' : f >= 2 ? 'damage' : 'none',
    components: f >= 32,                  // /give uses item components
    itemStrings: f >= 46,                 // text custom model data and item_model
    fontProviders: f >= 4,
    postEffects: f >= 55 ? 'inline' : f >= 42 ? 'program' : f >= 1 ? 'legacy' : 'none',
    postUniforms: f >= 63 ? 'blocks' : 'list',
    postDir: f >= 42 ? 'post_effect' : 'shaders/post',
    equipment: f >= 42,
    atlases: f >= 12,
    freeRotation: f >= 75,                // any angle on model elements
    minMax: f >= 65,
    postCommand: f >= 91,                 // /posteffect and the always-on end_of_frame effect
    shadeOverride: f >= 91,               // shade_direction_override replaced shade
  };
}

const cmp = (a, b) => a[0] - b[0] || a[1] - b[1];

export function packMcmeta({ description, format, from, to, extra }) {
  let min = from && cmp(from, format) < 0 ? from : format;
  let max = to && cmp(to, format) > 0 ? to : format;
  const pack = { description: description ?? '' };
  if (min[0] < 65) {
    pack.pack_format = Math.min(format[0], max[0]);
    if (min[0] !== max[0]) pack.supported_formats = { min_inclusive: min[0], max_inclusive: max[0] };
  }
  if (max[0] >= 65) {
    pack.min_format = min[1] ? min : min[0];
    pack.max_format = max[0];
  }
  return { ...(extra || {}), pack };
}

/** Reads formats out of any historical pack.mcmeta shape. */
export function readMcmeta(json) {
  const p = json?.pack || {};
  const norm = (x) => Array.isArray(x) ? [x[0], x[1] || 0] : typeof x === 'number' ? [x, 0] : null;
  const s = p.supported_formats;
  const list = Array.isArray(s) ? s : s ? [s.min_inclusive, s.max_inclusive] : null;
  const { pack: _drop, ...extra } = json || {};
  const target = norm(p.pack_format) || norm(p.max_format) || norm(p.min_format);
  return { description: p.description ?? '', format: target, min: norm(p.min_format) || (list && norm(list[0])) || target, max: norm(p.max_format) || (list && norm(list[1])) || target, extra };
}

export const CATEGORIES = [
  ['block', 'Blocks'], ['item', 'Items'], ['entity', 'Entities'], ['gui', 'Interface'], ['particle', 'Particles'],
  ['armor', 'Armor & equipment'], ['painting', 'Paintings'], ['environment', 'Environment'], ['effect', 'Effects & misc'],
  ['texother', 'Other textures'], ['models', 'Models'], ['itemdefs', 'Item definitions'], ['blockstates', 'Block states'],
  ['sounds', 'Sounds'], ['fonts', 'Fonts'], ['lang', 'Languages'], ['shaders', 'Shaders & post effects'], ['texts', 'Texts'], ['other', 'Other files'],
];

export function categoryOf(path) {
  const m = /^(?:[^/]+\/)?assets\/([^/]+)\/(.+)$/.exec(path);
  if (!m) return 'other';
  const r = m[2];
  if (r.startsWith('textures/')) {
    const t = r.slice(9);
    if (/^(font)\//.test(t)) return 'fonts';
    if (/^blocks?\//.test(t)) return 'block';
    if (/^items?\//.test(t)) return 'item';
    if (/^(entity\/equipment|models\/armor|trims|palettes|entity\/shield|entity\/banner)/.test(t) || /^entity\/(shield|banner)_base/.test(t)) return 'armor';
    if (/^entity\//.test(t)) return 'entity';
    if (/^gui\//.test(t)) return 'gui';
    if (/^particle\//.test(t)) return 'particle';
    if (/^painting\//.test(t)) return 'painting';
    if (/^(environment|colormap)\//.test(t)) return 'environment';
    if (/^(effect|mob_effect|misc)\//.test(t)) return 'effect';
    return 'texother';
  }
  if (r.startsWith('models/')) return 'models';
  if (r.startsWith('items/')) return 'itemdefs';
  if (r.startsWith('blockstates/')) return 'blockstates';
  if (r.startsWith('sounds/') || r === 'sounds.json') return 'sounds';
  if (r.startsWith('font/')) return 'fonts';
  if (r.startsWith('lang/')) return 'lang';
  if (r.startsWith('shaders/') || r.startsWith('post_effect/')) return 'shaders';
  if (r.startsWith('texts/')) return 'texts';
  if (r.startsWith('particles/')) return 'particle';
  if (r.startsWith('equipment/')) return 'armor';
  return 'other';
}

export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
export const fullId = (id, ns = 'minecraft') => String(id).includes(':') ? String(id) : `${ns}:${id}`;
export function idToPath(id, dir, ext) {
  const [ns, p] = fullId(id).split(':');
  return `assets/${ns}/${dir}/${p}${ext}`;
}

// ---- Files Minecraft merges across packs -------------------------------------------------
// The project stores only the changed part of these. A complete export writes them joined.
export function isMerged(path) {
  return /^assets\/[^/]+\/(sounds\.json|lang\/[^/]+\.(json|lang)|font\/.+\.json|atlases\/.+\.json)$/.test(path);
}
export function parseLang(text) {
  const o = {};
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('='); if (i > 0) o[line.slice(0, i)] = line.slice(i + 1);
  }
  return o;
}
export const writeLang = (o) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';

export function mergeFile(path, ours, vanilla) {
  if (path.endsWith('.lang')) return writeLang({ ...parseLang(vanilla), ...parseLang(ours) });
  const a = JSON.parse(ours), b = JSON.parse(vanilla);
  if (path.endsWith('/sounds.json')) {
    const out = {};
    for (const [k, v] of Object.entries(b)) out[k] = { ...v, replace: true };
    for (const [k, v] of Object.entries(a)) {
      const old = b[k];
      out[k] = !old || v.replace ? { ...v, replace: true } : { ...old, ...v, sounds: [...(old.sounds || []), ...(v.sounds || [])], replace: true };
    }
    return JSON.stringify(out, null, 2);
  }
  if (path.includes('/lang/')) return JSON.stringify({ ...b, ...a }, null, 2);
  if (path.includes('/font/')) return JSON.stringify({ ...b, ...a, providers: [...(a.providers || []), ...(b.providers || [])] }, null, 2);
  if (path.includes('/atlases/')) return JSON.stringify({ sources: [...(b.sources || []), ...(a.sources || [])] }, null, 2);
  return ours;
}

/** Reverse of mergeFile, used on import: keep only what differs from the original. Null means nothing differs. */
export function diffFile(path, ours, vanilla) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  if (path.endsWith('.lang')) {
    const a = parseLang(ours), b = parseLang(vanilla), o = {};
    for (const k in a) if (a[k] !== b[k]) o[k] = a[k];
    return Object.keys(o).length ? writeLang(o) : null;
  }
  const a = JSON.parse(ours), b = JSON.parse(vanilla);
  if (path.endsWith('/sounds.json')) {
    const o = {};
    for (const k in a) {
      const { replace: _r1, ...x } = a[k], { replace: _r2, ...y } = b[k] || {};
      if (!b[k] || !same(x, y)) o[k] = a[k];
    }
    return Object.keys(o).length ? JSON.stringify(o, null, 2) : null;
  }
  if (path.includes('/lang/')) {
    const o = {}; for (const k in a) if (a[k] !== b[k]) o[k] = a[k];
    return Object.keys(o).length ? JSON.stringify(o, null, 2) : null;
  }
  const key = path.includes('/font/') ? 'providers' : 'sources';
  const left = (a[key] || []).filter((p) => !(b[key] || []).some((q) => same(p, q)));
  return left.length ? JSON.stringify({ ...a, [key]: left }, null, 2) : null;
}
