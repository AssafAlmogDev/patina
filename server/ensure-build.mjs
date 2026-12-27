// Builds the interface when it is missing or older than its source.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'dist/index.html');
const newest = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((m, e) => Math.max(m, e.isDirectory() ? newest(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).mtimeMs), 0);
const src = Math.max(newest(path.join(root, 'src')), newest(path.join(root, 'shared')), ...['index.html', 'package.json', 'vite.config.ts'].map((f) => fs.statSync(path.join(root, f)).mtimeMs));
if (!fs.existsSync(out) || fs.statSync(out).mtimeMs < src) { console.log('Preparing Patina…'); const { build } = await import('vite'); await build({ root, logLevel: 'warn' }); }
