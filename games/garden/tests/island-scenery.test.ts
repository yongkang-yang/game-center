// The generated satellite-island scenery must stay clear of buildings, paths, the creek and each other,
// and every row must reach the world landscape with a stable, unique id.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ISLAND_SCENERY } from '../src/island-scenery';
import { LANDSCAPE } from '../src/landscape';
import { FARM_BUILDINGS, inCreek, FOOTBRIDGE } from '../src/farm';
import { FACTORIES, REFINERY_FOOTPRINT, WAREHOUSE_AT, factoryOf } from '../src/industry';
import { farmOutline, toWorld } from '../src/islands';
import { WALKS, factoryIslandOutline } from '../src/scene/industry-scene';
import { inRailCorridor } from '../src/scene/rail-path';

const segs = WALKS.flatMap((p) => p.slice(1).map((b, i) => [p[i], b] as const));
const pathDistance = (x: number, z: number) => Math.min(...segs.map(([a, b]) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}));

const ids = new Set<string>();
const refinery = factoryOf('refinery')!;
for (const r of ISLAND_SCENERY) {
  assert.ok(!ids.has(r.id), `duplicate ${r.id}`); ids.add(r.id);
  const a = Math.atan2(r.lz, r.lx), d = Math.hypot(r.lx, r.lz);
  if (r.island === 'farm') {
    assert.ok(d <= farmOutline(a) * 0.98, `${r.id} off the farm island`);
    if (r.kind !== 'tree') {
      assert.ok(!FARM_BUILDINGS.some((b) => Math.abs(r.lx - b.x) < b.hx + 0.3 && Math.abs(r.lz - b.z) < b.hz + 0.3), `${r.id} inside a farm building`);
      assert.ok(!inCreek(r.lx, r.lz, 0.1), `${r.id} in the creek`);
      assert.ok(Math.hypot(r.lx - FOOTBRIDGE.x, r.lz - FOOTBRIDGE.z) > 0.6, `${r.id} on the footbridge`);
    }
  } else {
    const world = toWorld(r.island, r.lx, r.lz);
    assert.ok(!inRailCorridor(world.x, world.z, .78 + r.radius), `${r.id} obstructs the railway`);
    assert.ok(d <= factoryIslandOutline(a) * 0.98, `${r.id} off the factory island`);
    assert.ok(Math.abs(r.lx - refinery.x) >= REFINERY_FOOTPRINT.halfWidth + r.radius ||
      Math.abs(r.lz - refinery.z) >= REFINERY_FOOTPRINT.halfDepth + r.radius, `${r.id} in the refinery lot`);
    if (r.kind !== 'tree') {
      assert.ok(pathDistance(r.lx, r.lz) > 0.55, `${r.id} on a walk`);
      assert.ok(!(Math.abs(r.lx - WAREHOUSE_AT.x) < 1.4 && Math.abs(r.lz - WAREHOUSE_AT.z) < 1.35), `${r.id} in the warehouse`);
      assert.ok(!FACTORIES.some(f => {
        if (f.id === 'refinery') return false; // Its smaller lot is checked for trees as well as props.
        const [w, d] = f.id === 'blacksmith' ? [1.29, 1.26] : f.id === 'mixer' ? [1.41, 1] : [1.75, 1.8];
        return Math.abs(r.lx - f.x) < w + r.radius && Math.abs(r.lz - f.z) < d + r.radius;
      }), `${r.id} inside a factory`);
    }
  }
}
for (const isl of ['farm', 'factory'] as const) {
  const rows = ISLAND_SCENERY.filter((r) => r.island === isl);
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const p = rows[i], q = rows[j];
    assert.ok(Math.hypot(p.lx - q.lx, p.lz - q.lz) >= p.radius + q.radius, `${p.id} overlaps ${q.id}`);
  }
  assert.ok(rows.some((r) => r.kind === 'tree') && rows.some((r) => r.kind === 'stone') && rows.some((r) => r.kind === 'flower'), `${isl} has every kind`);
}
// Reaches the landscape catalogue after the v1 items, once each.
for (const r of ISLAND_SCENERY) assert.equal(LANDSCAPE.filter((o) => o.id === r.id).length, 1, `${r.id} in LANDSCAPE`);
assert.equal(new Set(LANDSCAPE.map((o) => o.id)).size, LANDSCAPE.length, 'landscape ids unique');
// Frozen: saves keep cleared/regrow state by these ids. Append new rows instead of regenerating (see the script).
assert.equal(createHash('sha256').update(JSON.stringify(ISLAND_SCENERY)).digest('hex'),
  '0171a6f05bea681f8d4eb5162880ace8ba385b6e3e05d507c06cfada5b0437ee', 'released island scenery rows changed');
console.log(`island scenery: ${ISLAND_SCENERY.length} rows clear of buildings, walks, creek and each other`);
