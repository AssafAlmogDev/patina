// Uses real Minecraft versions. Files come from the local .minecraft folder or Mojang and are cached between runs.
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.mjs';
import { ZipReader } from '../server/zip.mjs';

const base = process.env.PATINA_TEST_HOME || path.join(os.tmpdir(), 'patina-test');
process.env.PATINA_MINECRAFT ||= path.join(process.env.APPDATA || os.homedir(), '.minecraft');
// Every test file gets its own projects folder but shares downloaded versions.
const home = path.join(base, path.basename(process.argv[1] || 'x').split('.')[0]);
fs.rmSync(path.join(home, 'projects'), { recursive: true, force: true });
const { server, port } = await startServer({ port: 0, home, cache: path.join(base, 'cache') });
test.after(() => server.close());
export const U = `http://127.0.0.1:${port}/api/`;
export const call = async (m, u, b, raw) => {
  const r = await fetch(U + u, { method: m, headers: { 'x-patina': '1' }, body: raw ? b : b && JSON.stringify(b) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
export const until = async (get) => { for (;;) { const j = await get(); if (j.state === 'done') return j; if (j.state === 'error') throw new Error(j.message); await new Promise((r) => setTimeout(r, 100)); } };
export const prep = (v) => until(() => call('POST', `versions/${v}/prepare`));
export const make = async (version, name = 'Test Pack') => { await prep(version); return `p/${(await call('POST', 'projects', { name, version })).id}`; };
export const exportZip = async (p, opt) => {
  const j = await call('POST', `${p}/export`, opt);
  const d = await until(() => call('GET', `jobs/${j.id}`));
  const b = Buffer.from(await (await fetch(`${U}${p}/download/${encodeURIComponent(d.file)}`)).arrayBuffer());
  return { zip: ZipReader.fromBuffer(b), job: d, buf: b };
};
export const J = (z, f) => JSON.parse(z.read(f));
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
export const put = (path, data) => ({ op: 'put', path, data: Buffer.from(data).toString('base64') });

