// Project storage. Each project folder holds:
//   project.json   settings and custom items
//   files/         only what the user changed or added, laid out exactly like the final pack
//   studio/        editor-only data such as texture layers (never exported)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ZipReader, ZipWriter } from './zip.mjs';
import { writeSafe, readIf, minecraftDir } from './versions.mjs';
import { capabilities, packMcmeta, readMcmeta, categoryOf, isMerged, mergeFile, diffFile, parseLang, writeLang, slug, idToPath, fullId, FORMATS } from '../shared/pack.js';
import { renamed, convertEffect, convertShader, convertModel } from '../shared/changes.js';
import { splitItemDef, buildItemDef, itemNode, splitOverrides, buildOverrides } from '../shared/customItems.js';

const uid = () => crypto.randomBytes(6).toString('hex');
const J = (o) => JSON.stringify(o, null, 2);
const parse = (b) => JSON.parse(b.toString('utf8').replace(/^\uFEFF/, ''));
const tryParse = (b) => { try { return b ? parse(b) : null; } catch { return null; } };
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

const zipName = (s) => `${String(s).replace(/\.zip$/i, '').replace(/[\x00-\x1f\\/:*?"<>|]/g, '').replace(/[. ]+$/, '').trim() || 'pack'}.zip`;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** Accepts only plain relative pack paths, so nothing can escape the project folder. */
export function cleanPath(p) {
  const s = String(p).replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = s.split('/');
  if (!s || s.length > 400 || /[\x00-\x1f:*?"<>|]/.test(s) || parts.some((x) => !x || x === '.' || x === '..' || RESERVED.test(x) || /[. ]$/.test(x))) throw fail(`"${p}" is not a valid pack file name.`);
  return s;
}

async function walk(dir, base = '') {
  const out = [];
  let list; try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of list) {
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...await walk(path.join(dir, d.name), rel));
    else if (d.isFile() && !d.name.endsWith('.tmp')) { const s = await fsp.stat(path.join(dir, d.name)); out.push([rel, { size: s.size, t: Math.round(s.mtimeMs) }]); }
  }
  return out;
}

export class Projects {
  constructor(root, versions) { this.root = root; this.versions = versions; this.loaded = new Map(); this.jobs = new Map(); }

  dir(id) { if (!/^[a-z0-9_-]{3,80}$/.test(id)) throw fail('Unknown project.', 404); return path.join(this.root, id); }

  async list() {
    await fsp.mkdir(this.root, { recursive: true });
    const out = [];
    for (const n of await fsp.readdir(this.root)) {
      const m = tryParse(await readIf(path.join(this.root, n, 'project.json')));
      if (m) out.push({ id: n, name: m.name, version: m.version, modified: m.modified, created: m.created, hasIcon: fs.existsSync(path.join(this.root, n, 'files/pack.png')) });
    }
    return out.sort((a, b) => b.modified - a.modified);
  }

  async load(id) {
    let p = this.loaded.get(id);
    if (p) return p;
    const dir = this.dir(id);
    const meta = tryParse(await readIf(path.join(dir, 'project.json')));
    if (!meta) throw fail('This project could not be found.', 404);
    p = this.loaded.get(id);
    if (p) return p;
    p = { id, dir, meta, files: new Map(await walk(path.join(dir, 'files'))), chain: Promise.resolve() };
    this.loaded.set(id, p);
    return p;
  }

  /** Runs changes one at a time per project. */
  lock(p, fn) { const r = p.chain.then(fn); p.chain = r.catch(() => {}); return r; }
  async saveMeta(p) { p.meta.modified = Date.now(); await writeSafe(path.join(p.dir, 'project.json'), J(p.meta)); }
  caps(p) { return capabilities(p.meta.format, p.meta.version); }
  van(p) { return this.versions.get(p.meta.version); }

  async create({ name, version, description = '' }) {
    name = String(name || '').trim().slice(0, 80) || 'Untitled pack';
    const v = this.versions.get(version);
    const id = `${slug(name).replace(/\./g, '_') || 'pack'}-${uid().slice(0, 5)}`;
    const ns = slug(name).replace(/[.-]/g, '_') || 'custom';
    const meta = { name, version, format: v.format, description, namespace: ns === 'minecraft' ? 'custom' : ns, created: Date.now(), modified: Date.now(), customItems: [], extraMeta: {}, compat: {} };
    await fsp.mkdir(path.join(this.dir(id), 'files'), { recursive: true });
    await writeSafe(path.join(this.dir(id), 'project.json'), J(meta));
    return this.load(id);
  }

  async duplicate(id) {
    const p = await this.load(id);
    const nid = `${p.id.replace(/-[a-z0-9]+$/, '')}-${uid().slice(0, 5)}`;
    await fsp.cp(p.dir, this.dir(nid), { recursive: true, filter: (s) => path.basename(s) !== 'exports' });
    const q = await this.load(nid);
    q.meta.name = `${p.meta.name} copy`; q.meta.created = Date.now(); await this.saveMeta(q);
    return q;
  }

  async remove(id) {
    const p = await this.load(id);
    await this.lock(p, async () => { this.loaded.delete(id); await fsp.rm(p.dir, { recursive: true, force: true }); });
  }

  async read(p, file, source = 'any') {
    if (source !== 'vanilla' && p.files.has(file)) return fsp.readFile(path.join(p.dir, 'files', file));
    if (source === 'project') return null;
    const v = this.van(p);
    return v.files.has(file) ? this.versions.read(p.meta.version, file) : null;
  }

  async _put(p, file, data) {
    file = cleanPath(file);
    await writeSafe(path.join(p.dir, 'files', file), data);
    p.files.set(file, { size: data.length, t: Date.now() });
  }
  async _del(p, file) {
    file = cleanPath(file);
    p.files.delete(file);
    await fsp.rm(path.join(p.dir, 'files', file), { force: true });
  }
  studioPath(p, file) { return path.join(p.dir, 'studio', `${cleanPath(file)}.json`); }

  /** ops: put {path,data(base64)|text|json,auto} · delete {path} · move {from,to} · copy {from,to} · studio {path,data|null} */
  apply(p, ops) {
    return this.lock(p, async () => {
      for (const o of ops) {
        if (o.op === 'put') {
          const data = o.json !== undefined ? Buffer.from(J(o.json)) : o.text !== undefined ? Buffer.from(o.text) : Buffer.from(o.data, 'base64');
          const fresh = !p.files.has(o.path);
          await this._put(p, o.path, data);
          // Minecraft ignores the original .mcmeta once the image is overridden, so carry it along
          // (GUI nine-slice scaling and animations would silently break otherwise).
          const mc = `${o.path}.mcmeta`;
          if (fresh && o.path.endsWith('.png') && !p.files.has(mc) && this.van(p).files.has(mc)) await this._put(p, mc, await this.read(p, mc, 'vanilla'));
        } else if (o.op === 'delete') {
          await this._del(p, o.path);
          if (o.path.endsWith('.png')) await this._del(p, `${o.path}.mcmeta`);
          await fsp.rm(this.studioPath(p, o.path), { force: true });
        } else if (o.op === 'move' || o.op === 'copy') {
          if (p.files.has(cleanPath(o.to)) && !o.overwrite) throw fail(`There is already a file called "${path.basename(o.to)}".`);
          const pairs = [[o.from, o.to]];
          if (o.from.endsWith('.png')) pairs.push([`${o.from}.mcmeta`, `${o.to}.mcmeta`]);
          let moved = false;
          for (const [a, b] of pairs) {
            const data = await this.read(p, a);
            if (!data) continue;
            moved = true;
            await this._put(p, b, data);
            if (o.op === 'move') await this._del(p, a);
          }
          if (!moved) throw fail(`"${path.basename(o.from)}" no longer exists.`);
          const st = await readIf(this.studioPath(p, o.from));
          if (st) { await writeSafe(this.studioPath(p, o.to), st); if (o.op === 'move') await fsp.rm(this.studioPath(p, o.from), { force: true }); }
        } else if (o.op === 'studio') {
          if (o.data == null) await fsp.rm(this.studioPath(p, o.path), { force: true });
          else await writeSafe(this.studioPath(p, o.path), JSON.stringify(o.data));
        } else throw fail('Unknown change.');
      }
      await this.saveMeta(p);
      return this.overlay(p);
    });
  }
  overlay(p) { return [...p.files].map(([f, s]) => [f, s.size, s.t]); }

  // ---- Custom items ---------------------------------------------------------------------
  itemFile(caps, item) { return caps.customItems === 'items' ? `assets/minecraft/items/${item}.json` : `assets/minecraft/models/item/${item}.json`; }

  async _syncItems(p, items) {
    const caps = this.caps(p);
    const touched = new Set([...(p.meta.customItems || []), ...items].map((c) => c.item));
    if (caps.customItems === 'none') return;
    // Older versions only know numbers, so items recognised by text or a switch get a free one.
    if (caps.customItems !== 'items') for (const c of items) if (c.cmd == null && !c.raw) c.cmd = Math.max(0, ...items.filter((x) => x.item === c.item).map((x) => x.cmd || 0)) + 1;
    for (const item of touched) {
      const file = this.itemFile(caps, item);
      const van = tryParse(await this.read(p, file, 'vanilla'));
      const def = caps.customItems === 'items' ? { model: { type: 'minecraft:model', model: `minecraft:item/${item}` } } : { parent: 'item/generated', textures: { layer0: `${caps.itemDir}/${item}` } };
      const cur = tryParse(await this.read(p, file)) || def;
      const mine = items.filter((c) => c.item === item && (c.model || c.raw));
      const next = caps.customItems === 'items' ? buildItemDef(cur, mine) : buildOverrides(cur, mine, item, caps.customItems);
      if (van && J(next) === J(van) || !van && !mine.length) await this._del(p, file);
      else await this._put(p, file, Buffer.from(J(next)));
    }
    // Also give every custom model its own item definition so /give …[item_model=…] works.
    if (caps.customItems === 'items') {
      const want = new Map(items.filter((c) => c.model && !fullId(c.model).startsWith('minecraft:')).map((c) => [idToPath(fullId(c.model).replace(/:item\//, ':'), 'items', '.json'), J({ model: itemNode(c) })]));
      for (const c of p.meta.customItems || []) {
        if (!c.model) continue;
        const was = J({ model: itemNode(c) }), f = idToPath(fullId(c.model).replace(/:item\//, ':'), 'items', '.json');
        if (want.get(f) !== was && !this.van(p).files.has(f)) {
          const j = tryParse(await this.read(p, f, 'project'));
          if (j && J(j) === was) await this._del(p, f);
        }
      }
      for (const [f, json] of want) if (!p.files.has(f)) await this._put(p, f, Buffer.from(json));
    }
  }

  setItems(p, items) {
    return this.lock(p, async () => {
      if (!Array.isArray(items)) throw fail('Invalid custom item list.');
      items = items.map((c) => {
        if (!/^[a-z0-9_./-]+$/.test(c.item)) throw fail(`"${c.item}" is not a Minecraft item.`);
        return { id: c.id || uid(), item: c.item, name: String(c.name || c.item).slice(0, 100), model: c.model || null, cmd: c.cmd == null || c.cmd === '' ? null : Number(c.cmd), text: String(c.text || ''), flag: Number.isInteger(c.flag) && c.flag >= 0 && c.flag < 64 ? c.flag : null, color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color.toLowerCase() : '', ...(c.raw ? { raw: c.raw } : {}) };
      });
      await this._syncItems(p, items);
      p.meta.customItems = items;
      await this.saveMeta(p);
      return { items, overlay: this.overlay(p) };
    });
  }

  async _harvestItems(p) {
    const caps = this.caps(p), items = [];
    const re = caps.customItems === 'items' ? /^assets\/minecraft\/items\/(.+)\.json$/ : /^assets\/minecraft\/models\/item\/(.+)\.json$/;
    if (caps.customItems !== 'none') for (const f of p.files.keys()) {
      const m = re.exec(f); if (!m) continue;
      const j = tryParse(await this.read(p, f, 'project')); if (!j) continue;
      const { found } = caps.customItems === 'items' ? splitItemDef(j) : splitOverrides(j, m[1], caps.customItems);
      for (const x of found) {
        const nm = (x.model || x.text || `${m[1]} ${x.cmd ?? `switch ${x.flag}`}`).split(/[/:]/).pop().replace(/_/g, ' ');
        items.push({ id: uid(), item: m[1], name: nm.replace(/\b\w/g, (c) => c.toUpperCase()), ...x, model: x.model || null });
      }
    }
    p.meta.customItems = items;
  }

  // ---- Settings and version switching ---------------------------------------------------
  update(p, patch) {
    return this.lock(p, async () => {
      if (patch.name !== undefined) p.meta.name = String(patch.name).trim().slice(0, 80) || p.meta.name;
      if (patch.description !== undefined) p.meta.description = patch.description;
      if (patch.namespace !== undefined) { const n = slug(patch.namespace); if (n && n !== 'minecraft') p.meta.namespace = n; }
      if (patch.compat !== undefined) p.meta.compat = { from: patch.compat.from || null, to: patch.compat.to || null };
      if (patch.languages !== undefined) {
        const l = {};
        for (const [k, v] of Object.entries(patch.languages || {})) if (/^[a-z0-9_]{2,16}$/.test(k)) l[k] = { name: String(v.name || k).slice(0, 60), region: String(v.region || '').slice(0, 60), bidirectional: !!v.bidirectional };
        const { language: _old, ...rest } = p.meta.extraMeta || {};
        p.meta.extraMeta = Object.keys(l).length ? { ...rest, language: l } : rest;
      }
      if (patch.askInstall !== undefined) p.meta.askInstall = !!patch.askInstall;
      if (patch.dismissMigration) p.meta.migration = (p.meta.migration || []).filter((m) => m.path !== patch.dismissMigration);
      await this.saveMeta(p);
      return p.meta;
    });
  }

  switchVersion(p, version) {
    return this.lock(p, async () => {
      const from = this.van(p), to = this.versions.get(version);
      const a = this.caps(p), b = capabilities(to.format, version);
      const items = p.meta.customItems || [];
      await this._syncItems(p, []);
      p.meta.customItems = [];
      const problems = [];
      const inv = new Map();
      for (const f of to.files.keys()) { const k = path.posix.basename(f); if (!inv.has(k)) inv.set(k, []); inv.get(k).push(f); }

      if (a.flat !== b.flat) {
        for (const f of [...p.files.keys()]) {
          let n = f.replace(/(\/textures\/)(blocks?|items?)\//, (_, t, d) => `${t}${d.startsWith('b') ? b.blockDir : b.itemDir}/`);
          let data = null;
          const lang = /^(assets\/[^/]+\/lang\/)([^/]+)\.(lang|json)$/.exec(f);
          if (lang && (lang[3] === 'json') !== b.flat) {
            const o = lang[3] === 'lang' ? parseLang((await this.read(p, f)).toString()) : tryParse(await this.read(p, f)) || {};
            n = `${lang[1]}${lang[2].toLowerCase()}.${b.flat ? 'json' : 'lang'}`;
            data = Buffer.from(b.flat ? J(o) : writeLang(o));
          } else if (/\/models\/.*\.json$/.test(f)) {
            const j = tryParse(await this.read(p, f));
            if (j?.textures) {
              for (const k in j.textures) if (typeof j.textures[k] === 'string') j.textures[k] = j.textures[k].replace(/^((?:minecraft:)?)(blocks?|items?)\//, (_, ns, d) => `${ns}${d.startsWith('b') ? b.blockDir : b.itemDir}/`);
              data = Buffer.from(J(j));
            }
          }
          if (n !== f || data) { const d = data || await this.read(p, f, 'project'); await this._del(p, f); await this._put(p, n, d); }
        }
      }
      const F = from.format[0], T = to.format[0];
      for (const f of [...p.files.keys()]) {
        const n = renamed(f, F, T);
        if (n && !p.files.has(n)) { const d = await this.read(p, f, 'project'); await this._del(p, f); await this._put(p, n, d); continue; }
        if (/\/models\/.+\.json$/.test(f) && (F >= 91) !== (T >= 91)) { const j = convertModel(tryParse(await this.read(p, f, 'project')), T); if (j) await this._put(p, f, Buffer.from(J(j))); }
        if (/\/post_effect\/.+\.json$/.test(f) && F >= 55 && T >= 55) { const j = convertEffect(tryParse(await this.read(p, f, 'project')) || {}, T); if (j) await this._put(p, f, Buffer.from(J(j))); }
        if (/\/shaders\/.+\.(fsh|vsh|glsl)$/.test(f) && F >= 63 && T >= 63 && (F >= 93) !== (T >= 93)) {
          const r = convertShader((await this.read(p, f, 'project')).toString(), f, F, T);
          await this._put(p, f, Buffer.from(r.text));
          if (!r.ok) problems.push({ path: f, suggestions: [], note: 'Converted to the new shader rules, but it has several inputs or outputs. Check that their numbers match between the vertex and fragment shader.' });
        }
      }
      for (const f of p.files.keys()) {
        if (f.endsWith('.mcmeta') || !f.startsWith('assets/minecraft/')) continue;
        const wasOriginal = from.files.has(f) || a.flat !== b.flat;
        if (wasOriginal && !to.files.has(f) && /\/(textures|models|blockstates|items|particles|post_effect|shaders|equipment|sounds)\//.test(f)) {
          const base = path.posix.basename(f), stem = base.replace(/\.[^.]+$/, '');
          let s = (inv.get(base) || []).filter((x) => categoryOf(x) === categoryOf(f));
          if (!s.length) s = [...to.files.keys()].filter((x) => categoryOf(x) === categoryOf(f) && !x.endsWith('.mcmeta') && path.posix.basename(x).startsWith(stem + '_')).slice(0, 6);
          problems.push({ path: f, suggestions: s.slice(0, 6) });
        }
      }
      if (a.postDir !== b.postDir || a.postEffects !== b.postEffects || a.postUniforms !== b.postUniforms) {
        for (const f of p.files.keys()) if (/\/(post_effect|shaders)\//.test(f) && !problems.some((x) => x.path === f)) problems.push({ path: f, suggestions: [], note: 'Minecraft changed its shader format between these versions. Recreate this effect for the new version.' });
      }
      p.meta.version = version; p.meta.format = to.format;
      await this._syncItems(p, items);
      p.meta.customItems = items;
      p.meta.migration = problems;
      await this.saveMeta(p);
      return { meta: p.meta, problems };
    });
  }

  // ---- Import ---------------------------------------------------------------------------
  static inspect(buf) {
    const zip = ZipReader.fromBuffer(buf);
    const names = [...zip.entries.keys()];
    const mc = names.filter((n) => /(^|\/)pack\.mcmeta$/.test(n)).sort((a, b) => a.length - b.length)[0];
    const as = names.find((n) => /(^|\/)assets\//.test(n));
    if (!mc && !as) throw fail('This ZIP does not look like a resource pack: it has no pack.mcmeta and no assets folder.');
    const root = mc ? mc.slice(0, -'pack.mcmeta'.length) : as.slice(0, as.indexOf('assets/'));
    let info = { description: '', format: null, extra: {} };
    if (mc) try { info = readMcmeta(parse(zip.read(mc))); } catch { /* tolerate broken metadata; it is regenerated */ }
    const release = info.format && Object.entries(FORMATS).find(([, f]) => f[0] === info.format[0]);
    const newest = Object.keys(FORMATS)[0];
    return { zip, root, info, suggested: release ? release[0] : info.format && info.format[0] > FORMATS[newest][0] ? newest : null, count: names.filter((n) => n.startsWith(root)).length };
  }

  importZip(p, buf) {
    return this.lock(p, async () => {
      const { zip, root, info } = Projects.inspect(buf);
      const van = this.van(p);
      const res = { added: 0, unchanged: 0, skipped: [] };
      for (const name of zip.entries.keys()) {
        if (!name.startsWith(root)) continue;
        const rel = name.slice(root.length);
        if (rel === 'pack.mcmeta' || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|^__MACOSX/i.test(rel)) continue;
        try {
          const file = cleanPath(rel);
          let data = zip.read(name);
          if (van.files.has(file)) {
            const size = van.files.get(file), obj = van.objects[file];
            let same = false;
            if (size === data.length) same = obj ? crypto.createHash('sha1').update(data).digest('hex') === obj.hash : data.equals(van.zip.read(file));
            if (!same && isMerged(file)) {
              const d = diffFile(file, data.toString('utf8').replace(/^\uFEFF/, ''), (await this.read(p, file, 'vanilla')).toString());
              if (d === null) same = true; else data = Buffer.from(d);
            }
            if (same) { res.unchanged++; continue; }
          }
          await this._put(p, file, data);
          await fsp.rm(this.studioPath(p, file), { force: true });
          res.added++;
        } catch (e) { res.skipped.push({ file: rel, reason: e.message }); }
      }
      if (info.description && !p.meta.description) p.meta.description = info.description;
      p.meta.extraMeta = { ...p.meta.extraMeta, ...info.extra };
      await this._harvestItems(p);
      await this.saveMeta(p);
      return res;
    });
  }

  // ---- Export ---------------------------------------------------------------------------
  /** Decides which files go in. Returns Map(path -> 'ours' | 'vanilla' | 'merged'). */
  plan(p, { mode, categories, paths, exclude }) {
    const van = this.van(p), out = new Map();
    const skip = new Set(exclude || []);
    const pick = mode === 'custom' && paths ? new Set(paths) : null;
    const addOurs = (f, full) => out.set(f, full && isMerged(f) && van.files.has(f) ? 'merged' : 'ours');
    if (mode === 'complete') {
      for (const f of van.files.keys()) {
        if (skip.has(categoryOf(f))) continue;
        // An original .mcmeta must not attach itself to an image that was made static.
        if (f.endsWith('.png.mcmeta') && p.files.has(f.slice(0, -7)) && !p.files.has(f)) continue;
        out.set(f, 'vanilla');
      }
      for (const f of p.files.keys()) if (!skip.has(categoryOf(f))) addOurs(f, true);
    } else if (mode === 'changed') {
      for (const f of p.files.keys()) addOurs(f, false);
    } else if (pick) {
      for (const f of pick) {
        if (p.files.has(f)) addOurs(f, false); else if (van.files.has(f)) out.set(f, 'vanilla');
        const mc = `${f}.mcmeta`;
        if (p.files.has(mc)) out.set(mc, 'ours'); else if (!p.files.has(f) && van.files.has(mc)) out.set(mc, 'vanilla');
      }
      if (p.files.has('pack.png')) out.set('pack.png', 'ours');
    } else {
      const cats = categories || {};
      for (const f of van.files.keys()) if (cats[categoryOf(f)] === 'all' && !(f.endsWith('.png.mcmeta') && p.files.has(f.slice(0, -7)) && !p.files.has(f))) out.set(f, 'vanilla');
      for (const f of p.files.keys()) { const c = cats[categoryOf(f)]; if (c || f === 'pack.png') addOurs(f, c === 'all'); }
    }
    out.delete('pack.mcmeta');
    return out;
  }

  preview(p, opt) {
    const van = this.van(p), plan = this.plan(p, opt), cats = {};
    let bytes = 0; const n = { ours: 0, vanilla: 0, added: 0, modified: 0 };
    for (const [f, k] of plan) {
      const ours = k !== 'vanilla';
      const raw = (ours ? p.files.get(f).size : 0) + (k !== 'ours' ? van.files.get(f) : 0);
      const e = !van.objects[f] && van.zip.entries.get(f);
      const size = /\.(ogg|png|zip)$/.test(f) ? raw : Math.min(raw, k === 'vanilla' && e ? e.csize : Math.ceil(raw * 0.3) + 40);
      bytes += size + 2 * f.length + 76;
      n[ours ? 'ours' : 'vanilla']++;
      if (ours) n[van.files.has(f) ? 'modified' : 'added']++;
      const c = cats[categoryOf(f)] ||= { files: 0, bytes: 0 }; c.files++; c.bytes += size;
    }
    return { files: plan.size + 1, bytes, counts: n, categories: cats };
  }

  mcmeta(p) {
    const f = (id) => id && (FORMATS[id] || (this.versions.jarPath(id) && this.versions.get(id).format));
    return packMcmeta({ description: p.meta.description, format: p.meta.format, from: f(p.meta.compat?.from), to: f(p.meta.compat?.to), extra: p.meta.extraMeta });
  }

  async validate(p, plan = this.plan(p, { mode: 'changed' })) {
    const van = this.van(p), issues = [];
    const has = (f) => plan.has(f) || van.files.has(f);
    const add = (level, file, message) => issues.push({ level, file, message });
    const caps = this.caps(p);
    for (const [f, kind] of plan) {
      if (kind === 'vanilla') continue;
      if (f.startsWith('assets/') && /[^a-z0-9/._-]/.test(f)) { add('error', f, 'Minecraft only accepts lowercase letters, numbers, dots, dashes and underscores in file names.'); continue; }
      if (/\.(json|mcmeta)$/.test(f)) {
        let j; try { j = parse(await this.read(p, f, 'project')); } catch (e) { add('error', f, `Not valid JSON: ${e.message}`); continue; }
        if (/\/models\/.+\.json$/.test(f)) {
          for (const [k, t0] of Object.entries(j.textures || {})) {
            const t = typeof t0 === 'object' ? t0?.sprite : t0;
            if (!t || t.startsWith('#')) continue;
            if (!has(idToPath(t, 'textures', '.png'))) add('warning', f, `Texture "${k}" points to ${t}, which does not exist. It will look purple and black.`);
          }
          if (j.parent && !/^(minecraft:)?builtin\//.test(j.parent) && !has(idToPath(j.parent, 'models', '.json'))) add('error', f, `Parent model ${j.parent} does not exist.`);
          for (const e of j.elements || []) {
            if ([...(e.from || []), ...(e.to || [])].some((n) => n < -16 || n > 32)) { add('error', f, 'A cube reaches outside the -16 to 32 range Minecraft allows, so the whole model will fail to load.'); break; }
          }
          if (!caps.freeRotation && (j.elements || []).some((e) => e.rotation && ![0, 22.5, 45, -22.5, -45].includes(e.rotation.angle))) add('error', f, `Minecraft ${p.meta.version} only allows cube rotation in 22.5° steps up to 45° on one axis.`);
        }
        if (f.endsWith('/sounds.json')) for (const [ev, d] of Object.entries(j)) for (const s of d.sounds || []) {
          if (s.type === 'event') continue;
          const n = typeof s === 'string' ? s : s.name;
          if (!has(idToPath(n, 'sounds', '.ogg'))) add('warning', f, `Sound event ${ev} uses ${n}, which does not exist.`);
        }
      } else if (/\/textures\/(blocks?|items?)\/.+\.png$/.test(f)) {
        const b = await this.read(p, f, 'project');
        if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) { add('error', f, 'This is not a valid PNG image.'); continue; }
        const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
        const anim = tryParse(await this.read(p, `${f}.mcmeta`, 'project'))?.animation;
        if (h > w && h % w === 0 && !anim) add('warning', f, 'This texture is taller than it is wide but has no animation. Open it and turn on animation, or crop it.');
      }
    }
    for (const c of p.meta.customItems || []) if (!c.model && !c.raw) add('warning', this.itemFile(caps, c.item), `Custom item "${c.name}" has no model yet and was left out.`);
    return issues;
  }

  startExport(p, opt) {
    const id = uid();
    const job = { id, state: 'working', progress: 0, message: 'Preparing' };
    this.jobs.set(id, job);
    const ac = { stop: false }; job.cancel = () => { ac.stop = true; };
    this.lock(p, () => this._export(p, opt, job, ac)).then(() => { job.state = 'done'; job.progress = 1; }).catch((e) => { job.state = 'error'; job.message = e.message; });
    return job;
  }

  /** What Install would replace in Minecraft's resource pack folder. */
  async installed(p, name) {
    const n = zipName(name || p.meta.name), st = async (f) => { try { const s = await fsp.stat(path.join(minecraftDir(), 'resourcepacks', f)); return { name: f, folder: s.isDirectory(), time: Math.round(s.mtimeMs), bytes: s.isDirectory() ? 0 : s.size }; } catch { return null; } };
    return { file: n, zip: await st(n), folder: await st(n.slice(0, -4)) };
  }

  async _export(p, opt, job, ac) {
    const plan = this.plan(p, opt), van = this.van(p);
    if (!plan.size) throw fail('There is nothing to export yet. Change or add an asset first, or choose the complete pack.');
    const name = zipName(opt.fileName || p.meta.name);
    const dir = path.join(p.dir, 'exports'); await fsp.mkdir(dir, { recursive: true });
    const out = path.join(dir, name), tmp = `${out}.part`;
    const s = fs.createWriteStream(tmp);
    s.on('error', () => {});
    const w = new ZipWriter(s);
    try {
      await w.add('pack.mcmeta', Buffer.from(J(this.mcmeta(p))));
      let i = 0; const entries = [...plan];
      const step = 24; // sounds may need downloading, so read ahead in small groups
      for (let k = 0; k < entries.length; k += step) {
        if (ac.stop) throw fail('Export cancelled.');
        const group = entries.slice(k, k + step);
        const datas = await Promise.all(group.map(async ([f, kind]) => {
          if (kind === 'merged') return Buffer.from(mergeFile(f, (await this.read(p, f, 'project')).toString(), (await this.read(p, f, 'vanilla')).toString()));
          return this.read(p, f, kind === 'ours' ? 'project' : 'vanilla');
        }));
        for (let q = 0; q < group.length; q++) { await w.add(group[q][0], datas[q]); i++; }
        job.progress = i / entries.length; job.message = `Packing ${i.toLocaleString('en-US')} of ${entries.length.toLocaleString('en-US')} files`;
        await new Promise((r) => setImmediate(r));
      }
      await w.finish();
      await new Promise((ok, no) => { s.end((e) => e ? no(e) : ok()); });
      await fsp.rename(tmp, out);
    } catch (e) { s.destroy(); await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
    job.issues = await this.validate(p, plan);
    job.file = name; job.bytes = (await fsp.stat(out)).size; job.count = plan.size + 1;
    job.message = 'Pack ready';
    if (opt.install) {
      const rp = path.join(minecraftDir(), 'resourcepacks');
      await fsp.mkdir(rp, { recursive: true });
      await fsp.copyFile(out, path.join(rp, name));
      job.installed = path.join(rp, name);
    }
  }
}
