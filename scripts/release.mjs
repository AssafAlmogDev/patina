// Makes release/release.zip: a ready-to-run Windows copy of Patina that needs nothing installed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';
import { build } from 'vite';
import { ico } from './icon.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'release'), app = path.join(out, 'app');
const { name, productName, version, description, type, main } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(app, { recursive: true });
await build({ root, logLevel: 'warn' });
// The interface is already bundled and the server only uses Node itself, so no packages are shipped.
for (const d of ['dist', 'electron', 'server', 'shared']) fs.cpSync(path.join(root, d), path.join(app, d), { recursive: true, filter: (f) => !/(dev-test|ensure-build)\.mjs$/.test(f) });
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name, productName, version, description, type, main }, null, 2));
fs.writeFileSync(path.join(out, 'icon.ico'), ico());
const electronVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;
const [made] = await packager({ dir: app, out, name: productName, executableName: productName, platform: 'win32', arch: 'x64', electronVersion, icon: path.join(out, 'icon.ico'), prune: false, asar: false, overwrite: true, win32metadata: { FileDescription: productName, ProductName: productName, CompanyName: '' } });
fs.renameSync(made, path.join(out, productName));
execFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32/tar.exe'), ['-a', '-c', '-f', 'release.zip', productName], { cwd: out });
fs.rmSync(app, { recursive: true }); fs.rmSync(path.join(out, 'icon.ico'));
console.log(`release/release.zip, ${(fs.statSync(path.join(out, 'release.zip')).size / 1048576).toFixed(0)} MB, Patina ${version}`);
