import test from 'node:test';
import assert from 'node:assert/strict';
import { U, call, make, prep, exportZip, J, PNG, put } from './helper.mjs';

test('import finds custom items, drops untouched originals, and keeps extra metadata', async () => {
  const a = await make('26.4.1');
  await call('POST', `${a}/apply`, { ops: [put('assets/minecraft/textures/block/stone.png', PNG), { op: 'put', path: 'assets/minecraft/lang/en_us.json', json: { 'block.minecraft.stone': 'Rock' } }, { op: 'put', path: 'assets/minecraft/sounds.json', json: { 'my.sound': { sounds: ['mob/cow/say1'] } } }] });
  await call('PUT', `${a}/items`, { items: [{ item: 'stick', name: 'Wand', model: 'minecraft:item/bone', cmd: 5, text: 'wand' }] });
  const { zip, buf } = await exportZip(a, { mode: 'complete', exclude: ['sounds'] });
  assert.ok(zip.entries.size > 9000);
  const lang = J(zip, 'assets/minecraft/lang/en_us.json');
  assert.equal(lang['block.minecraft.stone'], 'Rock'); assert.ok(Object.keys(lang).length > 5000);
  const b = await make('26.4.1', 'Copy');
  const r = await call('POST', `${b}/import`, buf, true);
  assert.deepEqual(r.skipped, []);
  assert.ok(r.added <= 4, `only changed files come back (${r.added})`);
  const { meta } = await call('GET', b);
  assert.deepEqual(meta.customItems.map((c) => [c.item, c.cmd, c.text]).sort(), [['stick', 5, ''], ['stick', null, 'wand']].sort());
  const l = await (await fetch(`${U}${b}/file/assets/minecraft/lang/en_us.json?src=project`)).json();
  assert.deepEqual(l, { 'block.minecraft.stone': 'Rock' });
});

test('switching version converts folders, languages and custom items', async () => {
  const p = await make('1.12.2');
  await call('POST', `${p}/apply`, { ops: [put('assets/minecraft/textures/blocks/stone.png', PNG), { op: 'put', path: 'assets/minecraft/lang/en_us.lang', text: 'a.b=C\n' }, put('assets/minecraft/textures/entity/cow/cow.png', PNG)] });
  await call('PUT', `${p}/items`, { items: [{ item: 'diamond_sword', name: 'x', model: 'minecraft:item/bone', cmd: 9 }] });
  const r = await call('POST', `${p}/version`, { version: '26.4.1' });
  const { overlay } = await call('GET', `${p}/index`);
  const names = overlay.map((x) => x[0]);
  for (const f of ['assets/minecraft/textures/block/stone.png', 'assets/minecraft/lang/en_us.json', 'assets/minecraft/items/diamond_sword.json']) assert.ok(names.includes(f), f);
  assert.ok(!names.some((f) => f.includes('models/item/diamond_sword')));
  const cow = r.problems.find((x) => x.path.endsWith('cow/cow.png'));
  assert.ok(cow.suggestions.some((s) => s.endsWith('cow_temperate.png')));
});

test('GUI scaling metadata follows an edited sprite', async () => {
  const p = await make('26.4.1');
  const o = await call('POST', `${p}/apply`, { ops: [put('assets/minecraft/textures/gui/sprites/widget/button.png', PNG)] });
  assert.ok(o.some(([f]) => f.endsWith('button.png.mcmeta')));
});

test('unsafe paths and cross-site writes are refused', async () => {
  const p = await make('26.4.1');
  for (const f of ['../evil.txt', 'assets/../../x', 'C:/x', 'a/con.txt']) await assert.rejects(call('POST', `${p}/apply`, { ops: [put(f, 'x')] }));
  assert.equal((await fetch(`${U}projects`, { method: 'POST', body: '{}' })).status, 403);
});

test('range of versions writes both metadata styles', async () => {
  const p = await make('1.21.11');
  await call('PATCH', p, { compat: { from: '1.20.1', to: '26.4.1' } });
  const { pack } = await call('GET', `${p}/mcmeta`);
  assert.deepEqual(pack, { description: '', pack_format: 75, supported_formats: { min_inclusive: 15, max_inclusive: 104 }, min_format: 15, max_format: 104 });
});

test('26.3 and 26.4 format changes are converted when switching versions', async () => {
  const { convertShader, convertEffect, convertModel, renamed, lockedKey } = await import('../shared/changes.js');
  const old = '#version 330\n#moj_import <minecraft:globals.glsl>\nuniform sampler2D InSampler;\nin vec2 texCoord;\nout vec4 fragColor;\nvoid main(){}\n';
  const up = convertShader(old, 'a.fsh', 75, 104);
  assert.ok(up.ok); assert.match(up.text, /#include <minecraft:globals/); assert.match(up.text, /layout\(location = 0\) in vec2 texCoord;/); assert.match(up.text, /layout\(location = 0\) out vec4 fragColor;/);
  assert.equal(convertShader(up.text, 'a.fsh', 104, 75).text, old);
  assert.equal(convertEffect({ passes: [{ vertex_shader: 'minecraft:core/screenquad' }] }, 104).passes[0].vertex_shader, 'minecraft:core/screentriangle');
  assert.equal(convertEffect({ passes: [{ vertex_shader: 'minecraft:core/screentriangle' }] }, 97).passes[0].vertex_shader, 'minecraft:core/screenquad');
  assert.deepEqual(convertModel({ elements: [{ shade: false }] }, 104), { elements: [{ shade_direction_override: 'up' }] });
  assert.equal(renamed('assets/minecraft/textures/gui/sprites/friends/button.png', 97, 104), 'assets/minecraft/textures/gui/sprites/friends/tab.png');
  assert.ok(lockedKey('menu.custom_options', 104) && !lockedKey('menu.custom_options', 97));
});
