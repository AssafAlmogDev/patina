import test from 'node:test';
import assert from 'node:assert/strict';
import { U, call, make, prep, exportZip, J, PNG, put } from './helper.mjs';

const VERSIONS = { '1.12.2': 3, '1.14.4': 4, '1.20.1': 15, '1.21.1': 34, '1.21.4': 46, '1.21.11': 75, '26.4.1': 104 };
await Promise.all(Object.keys(VERSIONS).map(prep));

for (const [v, fmt] of Object.entries(VERSIONS)) {
  test(`${v}: metadata and custom items are generated in the right format`, async () => {
    const p = await make(v);
    const M = 'test_pack:item/ruby';
    await call('POST', `${p}/apply`, { ops: [put('assets/test_pack/textures/item/ruby.png', PNG), { op: 'put', path: 'assets/test_pack/models/item/ruby.json', json: { parent: 'item/handheld', textures: { layer0: M } } }] });
    await call('PUT', `${p}/items`, { items: [{ item: 'diamond_sword', name: 'Ruby', model: M, cmd: 7, text: '' }, { item: 'bow', name: 'B', model: M, cmd: 3, text: '' }] });
    const { zip, job } = await exportZip(p, { mode: 'changed' });
    assert.deepEqual(job.issues.filter((i) => i.level === 'error'), []);
    const pk = J(zip, 'pack.mcmeta').pack;
    if (fmt >= 65) { assert.equal(pk.min_format, fmt); assert.equal(pk.max_format, fmt); assert.equal(pk.pack_format, undefined); }
    else assert.equal(pk.pack_format, fmt);
    if (fmt >= 46) {
      const d = J(zip, 'assets/minecraft/items/bow.json');
      assert.equal(d.model.entries[0].threshold, 3);
      assert.equal(d.model.fallback.type, 'minecraft:condition', 'original bow behaviour is kept');
      assert.equal(J(zip, 'assets/test_pack/items/ruby.json').model.model, M);
    } else {
      const d = J(zip, 'assets/minecraft/models/item/bow.json');
      assert.ok(d.overrides.some((o) => o.predicate.pulling === 1), 'original overrides are kept');
      const pr = J(zip, 'assets/minecraft/models/item/diamond_sword.json').overrides[0].predicate;
      if (fmt >= 4) assert.equal(pr.custom_model_data, 7); else assert.ok(Math.abs(pr.damage * 1561 - 7) < 1e-9);
    }
    // Removing the items restores the originals exactly.
    const r = await call('PUT', `${p}/items`, { items: [] });
    assert.ok(!r.overlay.some(([f]) => /minecraft\/(items|models)/.test(f)));
  });
}

