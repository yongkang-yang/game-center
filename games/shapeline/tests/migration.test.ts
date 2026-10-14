// The enlarged map must reproduce every ore tile of the old 96x96 map, shifted to the new centre,
// and old saves must keep their buildings on the same ore relative to the hub.
import assert from 'node:assert/strict';
import * as OLD from './legacy/factory96';
import { newFactory, fromSave, MAP, LEGACY_MAP, cellIdx, HUB_X } from '../src/sim/factory';

const shift = (MAP - LEGACY_MAP) / 2;
for (const seed of [1, 7, 42, 123456, 987654321]) {
  const a = OLD.newFactory(seed), b = newFactory(seed);
  let n = 0;
  for (let y = 0; y < LEGACY_MAP; y++) for (let x = 0; x < LEGACY_MAP; x++) {
    const ra = a.resources[y * LEGACY_MAP + x], rb = b.resources[cellIdx(x + shift, y + shift)];
    assert.equal(rb, ra, `seed ${seed} tile ${x},${y}`);
    if (ra) n++;
  }
  console.log(`seed ${seed}: ${n} legacy ore tiles identical`);
}
// An old save (no map field) lands shifted, extractor still on ore, hub-relative layout intact.
const old = OLD.newFactory(7);
old.unlocked = new Set(['belt', 'extractor'] as never);
const ox = 36, oy = 47; // starter circle patch in the old map
assert.ok(old.resources[oy * LEGACY_MAP + ox]);
OLD.place(old, 'extractor', ox, oy, 1);
for (let x = ox + 1; x < OLD.HUB_X; x++) OLD.place(old, 'belt', x, oy, 1);
const save = OLD.toSave(old);
const f = fromSave(save as never);
const ext = [...f.entities.values()].find((e) => e.type === 'extractor')!;
assert.equal(ext.x, ox + shift); assert.equal(ext.resource, 'CuCuCuCu');
const belts = [...f.entities.values()].filter((e) => e.type === 'belt');
assert.equal(belts.length, OLD.HUB_X - ox - 1);
assert.equal(Math.max(...belts.map((e) => e.x)) + 1, HUB_X, 'belt still ends at the hub');
console.log('migration tests passed');
