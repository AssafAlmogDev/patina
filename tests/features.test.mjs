import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { call, make, prep, exportZip, J } from './helper.mjs';
import { giveCommands, splitItemDef, buildItemDef } from '../shared/customItems.js';

const item = (o) => ({ id: o.name, item: 'diamond_sword', model: `x:item/${o.name}`, cmd: null, text: '', flag: null, color: '', ...o });
test('custom items can be recognised by text, number, switch or colour', async () => {
  const list = [item({ name: 'a', text: 'ruby', color: '#ff0000' }), item({ name: 'b', cmd: 7 }), item({ name: 'c', flag: 2 })];
  const base = { model: { type: 'minecraft:model', model: 'minecraft:item/diamond_sword' } }, def = buildItemDef(base, list), { base: back, found } = splitItemDef(def);
  assert.deepEqual(back, base);
  assert.deepEqual(found.map((f) => [f.text, f.cmd, f.flag ?? null, f.model, f.color || '']).sort(), [['', 7, null, 'x:item/b', ''], ['', null, 2, 'x:item/c', ''], ['ruby', null, null, 'x:item/a', '#ff0000']].sort());
  assert.equal(giveCommands(list[0], { customItems: 'items' })[0], '/give @s minecraft:diamond_sword[minecraft:custom_model_data={strings:["ruby"],colors:[16711680]}]');
});
test('text-only items get a free number on versions that only know numbers', async () => {
  const p = await make('1.21.11'); await prep('1.20.1');
  await call('PUT', `${p}/items`, { items: [item({ name: 'a', text: 'ruby' }), item({ name: 'b', cmd: 1 })] });
  await call('POST', `${p}/version`, { version: '1.20.1' });
  const { zip } = await exportZip(p, { mode: 'changed' }), o = J(zip, 'assets/minecraft/models/item/diamond_sword.json').overrides;
  assert.deepEqual(o.map((x) => x.predicate.custom_model_data), [1, 2]); assert.ok(o.some((x) => x.model === 'x:item/a'));
});
test('install says what it would replace', async () => {
  const p = await make('1.21.11', 'Asked'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patina-mc-')), was = process.env.PATINA_MINECRAFT;
  try { process.env.PATINA_MINECRAFT = dir; assert.equal((await call('POST', `${p}/installed`, { name: 'Asked' })).zip, null);
    fs.mkdirSync(path.join(dir, 'resourcepacks')); fs.writeFileSync(path.join(dir, 'resourcepacks', 'Asked.zip'), 'x'); const r = await call('POST', `${p}/installed`, { name: 'Asked' }); assert.equal(r.zip.name, 'Asked.zip'); assert.equal(r.folder, null);
    assert.equal((await call('PATCH', p, { askInstall: false })).askInstall, false);
  } finally { process.env.PATINA_MINECRAFT = was; fs.rmSync(dir, { recursive: true, force: true }); }
});
test('mob shapes come with sensible boxes', async () => {
  const s = await call('GET', `${await make('26.4.1')}/shapes`); assert.ok(Object.keys(s.shapes || s).length > 20);
});
