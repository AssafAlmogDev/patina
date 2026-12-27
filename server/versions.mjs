// Finds, downloads and reads official Minecraft versions.
// Order of preference for every file: our cache, the local .minecraft folder, Mojang's servers.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { ZipReader } from './zip.mjs';
import { readShapes } from './mobs.mjs';

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const OBJECTS = 'https://resources.download.minecraft.net';
const OLDEST = Date.parse('2013-10-25T00:00:00Z'); // 1.7.2: first version with the current asset layout

export function minecraftDir() {
  if (process.env.PATINA_MINECRAFT) return process.env.PATINA_MINECRAFT;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || os.homedir(), '.minecraft');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library/Application Support/minecraft');
  return path.join(os.homedir(), '.minecraft');
}

// Used only for jars too old to state their own pack format.
export function legacyFormat(id) {
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(id);
  if (!m) return 4;
  const a = +m[1], b = +(m[2] || 0);
  if (a <= 8) return 1;
  if (a <= 10) return 2;
  if (a <= 12) return 3;
  if (a <= 14) return 4;
  if (a === 15 || (a === 16 && b <= 1)) return 5;
  if (a === 16) return 6;
  return 7;
}

const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
async function readIf(f) { try { return await fsp.readFile(f); } catch { return null; } }
async function writeSafe(f, data) {
  await fsp.mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await fsp.writeFile(tmp, data);
  // Windows refuses the swap while another reader has the file open for a moment.
  for (let i = 0; ; i++) try { return await fsp.rename(tmp, f); } catch (e) { if (i < 6 && /EPERM|EACCES|EBUSY/.test(e.code)) await new Promise((r) => setTimeout(r, 20 << i)); else { await fsp.rm(tmp, { force: true }); throw e; } }
}
async function download(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Mojang's server answered ${r.status} for ${path.basename(url)}.`);
  const total = +r.headers.get('content-length') || 0;
  const parts = []; let got = 0;
  for await (const c of r.body) { parts.push(c); got += c.length; onProgress?.(got, total); }
  return Buffer.concat(parts);
}

export class Versions {
  constructor(cacheDir) { this.cache = cacheDir; this.open = new Map(); this.jobs = new Map(); }

  async manifest() {
    if (this._m && Date.now() - this._mt < 600e3) return this._m;
    const file = path.join(this.cache, 'version_manifest.json');
    let buf = null;
    try { buf = await Promise.race([download(MANIFEST), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]); await writeSafe(file, buf); }
    catch { buf = await readIf(file) || await readIf(path.join(minecraftDir(), 'versions/version_manifest_v2.json')); }
    if (!buf) throw new Error('Could not load the Minecraft version list. Check your internet connection.');
    this._m = JSON.parse(buf); this._mt = Date.now();
    return this._m;
  }

  jarPath(id) {
    for (const f of [path.join(this.cache, 'versions', id, 'client.jar'), path.join(minecraftDir(), 'versions', id, `${id}.jar`)])
      if (fs.existsSync(f) && fs.statSync(f).size > 1e6) return f;
    return null;
  }

  async list() {
    const m = await this.manifest();
    return m.versions.filter((v) => Date.parse(v.releaseTime) >= OLDEST).map((v) => ({
      id: v.id, type: v.type, released: v.releaseTime, ready: !!this.jarPath(v.id),
    }));
  }

  /** Starts (or joins) preparation of a version; poll job() for progress. */
  prepare(id) {
    const j = this.jobs.get(id);
    if (j && j.state !== 'error') return j;
    const job = { id, state: 'working', message: 'Reading version details', progress: 0 };
    this.jobs.set(id, job);
    this._prepare(id, job).then(() => { job.state = 'done'; job.progress = 1; job.message = 'Ready'; })
      .catch((e) => { job.state = 'error'; job.message = e.message; });
    return job;
  }

  async _prepare(id, job) {
    const m = await this.manifest();
    const v = m.versions.find((x) => x.id === id);
    if (!v) throw new Error(`Minecraft ${id} is not in Mojang's version list.`);
    const dir = path.join(this.cache, 'versions', id);
    let meta = await readIf(path.join(dir, 'version.json'));
    if (!meta) { meta = await download(v.url); await writeSafe(path.join(dir, 'version.json'), meta); }
    const j = JSON.parse(meta);
    let idx = await readIf(path.join(dir, 'assets.json'));
    if (!idx) {
      idx = await readIf(path.join(minecraftDir(), 'assets/indexes', `${j.assetIndex.id}.json`));
      if (!idx || sha1(idx) !== j.assetIndex.sha1) idx = await download(j.assetIndex.url);
      await writeSafe(path.join(dir, 'assets.json'), idx);
    }
    if (!this.jarPath(id)) {
      const c = j.downloads.client;
      job.message = 'Downloading original assets from Mojang';
      const jar = await download(c.url, (g) => { job.progress = 0.05 + 0.9 * (g / c.size); });
      if (sha1(jar) !== c.sha1) throw new Error('The download was corrupted. Try again.');
      await writeSafe(path.join(dir, 'client.jar'), jar);
    }
    job.message = 'Indexing assets'; job.progress = 0.97;
    this.get(id);
  }

  /** Synchronous access to a prepared version. */
  get(id) {
    const hit = this.open.get(id);
    if (hit) return hit;
    const jar = this.jarPath(id);
    const af = path.join(this.cache, 'versions', id, 'assets.json');
    if (!jar || !fs.existsSync(af)) { const e = new Error(`Minecraft ${id} still needs to be loaded.`); e.code = 'NOT_READY'; throw e; }
    const zip = ZipReader.fromFile(jar);
    const objects = {};
    for (const [k, o] of Object.entries(JSON.parse(fs.readFileSync(af)).objects)) {
      // Built-in packs, icons and the launcher's own metadata are not pack content.
      if (k.startsWith('icons/') || k.includes('/icons/') || k === 'pack.mcmeta' || k.includes('/resourcepacks/')) continue;
      objects[`assets/${k}`] = o;
    }
    const files = new Map();
    for (const [n, e] of zip.entries) if (n.startsWith('assets/') && n !== 'assets/.mcassetsroot') files.set(n, e.size);
    for (const [n, o] of Object.entries(objects)) files.set(n, o.size);
    let format = [legacyFormat(id), 0];
    if (zip.has('version.json')) {
      const pv = JSON.parse(zip.read('version.json')).pack_version;
      if (typeof pv === 'number') format = [pv, 0];
      else if (pv?.resource_major) format = [pv.resource_major, pv.resource_minor || 0];
      else if (pv?.resource) format = [pv.resource, 0];
    }
    const v = { id, zip, objects, files, format };
    this.open.set(id, v);
    return v;
  }

  /** Real mob, boat and chest shapes, read from the game itself. Versions before 26.1 hide their names, so those borrow the newest one available. */
  async shapes(id) {
    this._sh ||= new Map(); if (this._sh.has(id)) return this._sh.get(id);
    const list = [id, ...(await this.manifest()).versions.filter((v) => v.type === 'release' && /^(2[6-9]|[3-9]\d)\.\d/.test(v.id)).map((v) => v.id)];
    for (const v of list) {
      const jar = this.jarPath(v); if (!jar) continue;
      const file = path.join(this.cache, 'versions', v, 'shapes2.json'); let s = JSON.parse(await readIf(file) || 'null');
      if (!s) try { const zip = this.open.get(v)?.zip || ZipReader.fromFile(jar); s = readShapes((n) => zip.has(n) ? zip.read(n) : null); if (s) await writeSafe(file, JSON.stringify(s)); } catch { s = null; }
      if (s) { const r = { from: v, shapes: s }; this._sh.set(id, r); return r; }
    }
    return { from: null, shapes: null, latest: list[1] || null };
  }

  async read(id, file) {
    const v = this.get(id);
    const o = v.objects[file];
    if (!o) return v.zip.read(file);
    const rel = `${o.hash.slice(0, 2)}/${o.hash}`;
    const own = path.join(this.cache, 'objects', rel);
    const local = await readIf(own) || await readIf(path.join(minecraftDir(), 'assets/objects', rel));
    if (local && local.length === o.size) return local;
    const b = await download(`${OBJECTS}/${rel}`);
    if (sha1(b) !== o.hash) throw new Error(`${path.basename(file)} was corrupted while downloading.`);
    await writeSafe(own, b);
    return b;
  }
}
export { writeSafe, readIf };
