import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Versions, minecraftDir } from './versions.mjs';
import { Projects, cleanPath } from './projects.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', mcmeta: 'application/json', png: 'image/png', ogg: 'audio/ogg', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', zip: 'application/zip', wasm: 'application/wasm', txt: 'text/plain; charset=utf-8' };
const typeOf = (f) => TYPES[f.split('.').pop().toLowerCase()] || 'application/octet-stream';
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });

function body(req, max = 1024 * 1024 * 1024) {
  return new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { no(bad('That file is too large.', 413)); req.destroy(); } else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
  });
}

export async function startServer({ port = 4872, home = process.env.PATINA_HOME || path.join(os.homedir(), 'Patina'), cache = path.join(home, 'cache') } = {}) {
  const versions = new Versions(cache);
  const projects = new Projects(path.join(home, 'projects'), versions);
  const dist = path.join(here, '../dist');

  const routes = {
    'GET system': async () => ({ home, minecraft: fs.existsSync(minecraftDir()) }),
    'GET versions': () => versions.list(),
    'POST versions/:v/prepare': (q) => versions.prepare(q.v),
    'GET projects': () => projects.list(),
    'POST projects': async (q) => { const p = await projects.create(await q.json()); return { id: p.id }; },
    'POST inspect': async (q) => { const r = Projects.inspect(await q.body()); return { description: r.info.description, format: r.info.format, suggested: r.suggested, count: r.count }; },
    'GET jobs/:j': (q) => { const j = projects.jobs.get(q.j); if (!j) throw bad('Unknown job.', 404); return j; },
    'DELETE jobs/:j': (q) => { projects.jobs.get(q.j)?.cancel(); return {}; },
    'DELETE p/:id': async (q) => { await projects.remove(q.id); return {}; },
    'POST p/:id/duplicate': async (q) => ({ id: (await projects.duplicate(q.id)).id }),
    'GET p/:id': async (q) => { const p = await projects.load(q.id); return { id: p.id, meta: p.meta }; },
    'GET p/:id/index': async (q) => { const p = await projects.load(q.id); return { vanilla: [...versions.get(p.meta.version).files], overlay: projects.overlay(p) }; },
    'PATCH p/:id': async (q) => projects.update(await projects.load(q.id), await q.json()),
    'POST p/:id/apply': async (q) => projects.apply(await projects.load(q.id), (await q.json()).ops),
    'PUT p/:id/items': async (q) => projects.setItems(await projects.load(q.id), (await q.json()).items),
    'POST p/:id/version': async (q) => projects.switchVersion(await projects.load(q.id), (await q.json()).version),
    'POST p/:id/import': async (q) => projects.importZip(await projects.load(q.id), await q.body()),
    'POST p/:id/preview': async (q) => projects.preview(await projects.load(q.id), await q.json()),
    'GET p/:id/validate': async (q) => projects.validate(await projects.load(q.id)),
    'GET p/:id/mcmeta': async (q) => projects.mcmeta(await projects.load(q.id)),
    'GET p/:id/shapes': async (q) => versions.shapes((await projects.load(q.id)).meta.version),
    'POST p/:id/installed': async (q) => projects.installed(await projects.load(q.id), (await q.json()).name),
    'POST p/:id/export': async (q) => projects.startExport(await projects.load(q.id), await q.json()),
  };
  const table = Object.entries(routes).map(([k, fn]) => { const [method, pat] = k.split(' '); return { method, parts: pat.split('/'), fn }; });

  const server = http.createServer(async (req, res) => {
    const send = (code, type, data, headers = {}) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Content-Length': data.length, ...headers }); res.end(data); };
    try {
      // Local use only: reject other hosts (DNS rebinding) and cross-site writes.
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) throw bad('Forbidden', 403);
      if (req.method !== 'GET' && req.headers['x-patina'] !== '1') throw bad('Forbidden', 403);
      if (req.headers['sec-fetch-site'] === 'cross-site') throw bad('Forbidden', 403);
      const url = new URL(req.url, 'http://localhost');
      const seg = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (seg[0] !== 'api') {
        let f = path.normalize(path.join(dist, ...seg));
        if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
        return send(200, typeOf(f), await fsp.readFile(f), { 'Cache-Control': f.includes('assets') ? 'max-age=31536000' : 'no-cache' });
      }
      seg.shift();
      if (seg[0] === 'p' && (seg[2] === 'file' || seg[2] === 'studio' || seg[2] === 'download') && req.method === 'GET') {
        const p = await projects.load(seg[1]);
        const rest = cleanPath(seg.slice(3).join('/'));
        if (seg[2] === 'download') {
          const f = path.join(p.dir, 'exports', path.basename(rest));
          if (!fs.existsSync(f)) throw bad('This export no longer exists.', 404);
          res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': fs.statSync(f).size, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(f))}` });
          return fs.createReadStream(f).pipe(res);
        }
        const data = seg[2] === 'studio' ? await fsp.readFile(projects.studioPath(p, rest)).catch(() => null) : await projects.read(p, rest, url.searchParams.get('src') || 'any');
        if (!data) return send(seg[2] === 'studio' ? 200 : 404, 'application/json', Buffer.from('null'));
        return send(200, seg[2] === 'studio' ? TYPES.json : typeOf(rest), data, { 'Cache-Control': url.searchParams.has('v') ? 'private, max-age=86400' : 'no-store' });
      }
      const q = { json: async () => JSON.parse((await body(req)).toString() || '{}'), body: () => body(req) };
      const r = table.find((t) => t.method === req.method && t.parts.length === seg.length && t.parts.every((x, i) => x[0] === ':' || x === seg[i]));
      if (!r) throw bad('Not found', 404);
      r.parts.forEach((x, i) => { if (x[0] === ':') q[x.slice(1)] = seg[i]; });
      send(200, TYPES.json, Buffer.from(JSON.stringify(await r.fn(q) ?? {})));
    } catch (e) {
      if (!e.status && e.code !== 'NOT_READY') console.error(e);
      if (!res.headersSent) send(e.code === 'NOT_READY' ? 409 : e.status || 500, TYPES.json, Buffer.from(JSON.stringify({ error: e.message, code: e.code })));
      else res.destroy();
    }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return { server, port: server.address().port, home };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const { port, home } = await startServer({ port: i > 0 ? +process.argv[i + 1] : 4872 });
  console.log(`Patina is running at http://localhost:${port}\nProjects are stored in ${home}`);
}
