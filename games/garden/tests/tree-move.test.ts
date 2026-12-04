// #124: a planted tree can be moved to another spot on the grass and keeps its kind, growth and shakes.
import assert from 'node:assert/strict';
import { ISLAND_DESIGN, toWorld, decorSpotOk, apply, applyAll, Garden, HOUR, join, newGarden, normalize, petDecorRadius, treeAge, treeMoveOk, treeSpotOk, wxz, dayOf } from '../src/sim';

const t0 = Date.UTC(2026, 10, 4, 8);
const g = newGarden('搬树', { id: 'a', nick: 'A' }, t0, 0);
join(g, { id: 'b', nick: 'B' }, t0);
g.decor = []; // this test is about trees, not the starter wheelbarrow / barrel / can
g.saplings = { sakura: 1, maple: 1 };
apply(g, { op: 'plantTree', id: 't1', kind: 'sakura', x: 5.4, z: 1.6 }, 'a', t0);
apply(g, { op: 'plantTree', id: 't2', kind: 'maple', x: -1, z: 5 }, 'a', t0);

// A grown, already-shaken tree moves and keeps everything but its position.
const grown = t0 + 7 * 24 * HOUR;
apply(g, { op: 'shakeTree', id: 't1' }, 'b', grown);
const before = structuredClone(g.trees.find((t) => t.id === 't1')!);
const petals = g.petals, saplings = structuredClone(g.saplings);
assert(treeMoveOk(g, 't1', 4.6, -1));
applyAll(g, [{ op: 'relocateTree', id: 't1', x: 4.6, z: -1 }], 'b', grown + HOUR);
const reloaded = normalize(JSON.parse(JSON.stringify(g)) as Garden, grown + HOUR);
const moved = reloaded.trees.find((t) => t.id === 't1')!;
assert.deepEqual({ ...moved, x: 0, z: 0 }, { ...before, x: 0, z: 0 }, 'id, kind, plantedAt, planter and shakes are kept');
assert.deepEqual([wxz(moved).x, wxz(moved).z], [4.6, -1], 'the tree stands at the new spot');
assert.equal(moved.island, 'home');
assert.equal(treeAge(moved, grown + HOUR).stage, 2, 'still a grown tree');
assert.equal(moved.shaken.b, dayOf(reloaded, grown), 'today\'s shake still counts');
assert.throws(() => apply(reloaded, { op: 'shakeTree', id: 't1' }, 'b', grown + HOUR), /摇过/, 'moving does not reset the daily shake');
assert.equal(reloaded.trees.length, 2);
assert.equal(reloaded.petals, petals, 'moving is free');
assert.deepEqual(reloaded.saplings, saplings, 'no sapling is created or used');

// A young tree can be moved too, by either member; its growth carries on from the original planting time.
apply(reloaded, { op: 'relocateTree', id: 't2', x: 2.5, z: 5.2 }, 'a', t0 + HOUR);
assert.equal(reloaded.trees.find((t) => t.id === 't2')!.plantedAt, t0);

// Invalid spots use the planting rules and leave the tree where it was.
const spot = (id: string) => { const t = reloaded.trees.find((x) => x.id === id)!; return [t.island, t.x, t.z]; };
const keep = spot('t1');
const bad: [number, number, RegExp | undefined][] = [
  [0, 0.7, /种不下/], // the flower beds
  [8, 0, /种不下/], // off the rim
  [2.5, 5.6, /种不下/], // next to the other tree
  [4.65, -1.05, /种不下/], // where it already stands
  [NaN, 1, /种不下/], [Infinity, 1, /种不下/],
];
for (const [x, z, err] of bad) {
  assert(!treeMoveOk(reloaded, 't1', x, z), `${x},${z} is not a valid new spot`);
  assert.throws(() => apply(reloaded, { op: 'relocateTree', id: 't1', x, z }, 'a', grown), err);
  assert.deepEqual(spot('t1'), keep, `${x},${z} leaves the tree where it was`);
}
assert.throws(() => apply(reloaded, { op: 'relocateTree', id: 't1', x: '4' as unknown as number, z: 1 }, 'a', grown), /种不下/);
// a decoration keeps the usual distance
reloaded.decor.push({ id: 'bench', kind: 'bench', island: 'home', x: -4, z: 4.5, rot: 0, at: t0, by: 'a' });
assert(!treeSpotOk(reloaded, -4.3, 4.8, 't1'));
assert.throws(() => apply(reloaded, { op: 'relocateTree', id: 't1', x: -4.3, z: 4.8 }, 'a', grown), /种不下/);
// the tree's own spot doesn't block a short step to the side
assert(treeMoveOk(reloaded, 't1', 4.6 + 0.8, -1));

// Unknown trees and outsiders are rejected.
assert.throws(() => apply(reloaded, { op: 'relocateTree', id: 'nope', x: 4.6, z: 2 }, 'a', grown), /不见了/);
assert.throws(() => apply(reloaded, { op: 'relocateTree', id: 't1', x: 4.6, z: 2 }, 'outsider', grown), /主人/);
assert.deepEqual(spot('t1'), keep);

// Old clients' moveTree still digs the tree up into a sapling.
apply(reloaded, { op: 'moveTree', id: 't2' }, 'a', grown);
assert.equal(reloaded.trees.length, 1);
assert.equal(reloaded.saplings.maple, 1);

console.log('tree-move ok');


// Factory planting and decor use island-local positions and preserve shared rail and lot clearance.
const industry = newGarden('Factory grass', { id: 'a', nick: 'A' }, t0);
industry.decor = [];
industry.saplings.maple = 2;
industry.inventory.barrel = 2;
const factory = { ...ISLAND_DESIGN.factory, level: 1 };
const treePoint = toWorld(factory, -1.5, -5);
const decorPoint = toWorld(factory, -2, 4);
assert(!treeSpotOk(industry, treePoint.x, treePoint.z), 'An unbuilt factory island cannot accept trees');
industry.islands.push(factory);
industry.expansion.built.push({ project: 'factory', at: t0, by: ['a'], names: ['A'] });
apply(industry, { op: 'plantTree', id: 'factory-maple', kind: 'maple', ...treePoint }, 'a', t0);
apply(industry, { op: 'place', id: 'factory-barrel', kind: 'barrel', ...decorPoint, rot: 0 }, 'a', t0);
assert.deepEqual(industry.trees[0] && [industry.trees[0].island, industry.trees[0].x, industry.trees[0].z], ['factory', -1.5, -5]);
assert.deepEqual(industry.decor[0] && [industry.decor[0].island, industry.decor[0].x, industry.decor[0].z], ['factory', -2, 4]);
for (const [lx, lz] of [[0, 0], [0, 5.5], [2, -2.5], [-4.5, 1.65], [-.8, .1]]) {
  const { x, z } = toWorld(factory, lx, lz);
  assert(!decorSpotOk(x, z, industry, .71), `rail, workshop lot, warehouse or path at ${lx},${lz}`);
  assert(!treeSpotOk(industry, x, z), `no tree at ${lx},${lz}`);
  assert.throws(() => apply(industry, { op: 'place', kind: 'barrel', id: 'blocked', x, z, rot: 0 }, 'a', t0), /放不下/);
}
assert.equal(industry.inventory.barrel, 1, 'Rejected placements keep the item in inventory');
const expanded = toWorld(factory, 6, 0);
assert(!treeSpotOk(industry, expanded.x, expanded.z), 'Expanded turf is unavailable at level 1');
factory.level = 2;
assert(treeSpotOk(industry, expanded.x, expanded.z), 'Expanded turf is plantable');
apply(industry, { op: 'relocateTree', id: 'factory-maple', ...expanded }, 'a', t0);
const restored = normalize(JSON.parse(JSON.stringify(industry)) as Garden, t0);
assert.equal(restored.trees[0].island, 'factory');
assert.deepEqual(wxz(restored.trees[0]), { x: expanded.x, y: expanded.y, z: expanded.z });

// Both actions work on the other built islands and keep their positions relative to the owning island.
for (const [id, lx, lz, blockedX, blockedZ] of [
  ['garden-islet', 1, 2, .2, .62], ['farm', -3.5, -1, .9, -1.75],
  ['resource-beach', 5, -.5, -.2, 3.1], ['resource-snow', 0, 4, -4, 2],
  ['resource-volcano', 4, -5, -2, -3], ['resource-tropical', 3, -1, 3.15, 1.35],
  ['runway-2', -3, -3, 0, 0], ['runway-3', -3, -3, 0, 0],
] as const) {
  const local = newGarden('Placement surfaces', { id: 'a', nick: 'A' }, t0);
  const island = { ...ISLAND_DESIGN[id], level: 1 };
  local.islands = local.islands.filter(row => row.id !== id).concat(island);
  local.saplings.maple = 1;
  local.inventory.pot = 1;
  const point = toWorld(island, lx, lz);
  const reserved = toWorld(island, blockedX, blockedZ);
  assert(!decorSpotOk(reserved.x, reserved.z, local), `${id} reserves existing facilities and water`);
  assert(decorSpotOk(point.x, point.z, local, .71), `${id} has usable open ground`);
  apply(local, { op: 'place', kind: 'pot', id: 'trial-pot', ...point, rot: 0 }, 'a', t0);
  assert.equal(local.decor.at(-1)?.island, id);
  apply(local, { op: 'pickup', id: 'trial-pot' }, 'a', t0);
  apply(local, { op: 'plantTree', kind: 'maple', id: 'trial-maple', ...point }, 'a', t0);
  assert.deepEqual([local.trees[0].island, local.trees[0].x, local.trees[0].z], [id, lx, lz]);
}

for (const [id, lx, lz] of [
  ['flower-islet', 1.5, .5], ['lighthouse', 2.75, 0], ['runway-1', 0, -2.8],
] as const) {
  const local = newGarden('Reserved ground', { id: 'a', nick: 'A' }, t0);
  const island = { ...ISLAND_DESIGN[id], level: 1 };
  if (!local.islands.some(row => row.id === id)) local.islands.push(island);
  const { x, z } = toWorld(island, lx, lz);
  assert(!decorSpotOk(x, z, local, .71), `${id} reserves the structure for decorations`);
  assert(!treeSpotOk(local, x, z), `${id} reserves the structure for trees`);
}

// These island-local spots were legal on the old layout. Preserve item identity and growth on reload.
for (const [id, x, z, destination] of [
  ['resource-snow', 5.5, -.9, 'resource-snow'], ['runway-1', 1, -3.4, 'runway-2'], ['runway-1', 1, -3.4, 'home'],
] as const) {
  for (const kind of ['tree', 'decor'] as const) {
    const save = newGarden('Old transport layout', { id: 'a', nick: 'A' }, t0);
    const island = { ...ISLAND_DESIGN[id], level: 1 };
    save.islands.push(island);
    if (destination === 'runway-2') save.islands.push({ ...ISLAND_DESIGN['runway-2'], level: 1 });
    const old = { island: id, x, z, id: 'placed', by: 'a' };
    const spot = toWorld(island, x, z);
    if (kind === 'tree') {
      save.trees.push({ ...old, kind: 'maple', plantedAt: t0 - 72 * HOUR, shaken: { a: 10 } });
      assert(!treeSpotOk(save, spot.x, spot.z, old.id));
    } else {
      save.decor.push({ ...old, kind: 'pot', rot: .8, at: t0 - HOUR });
      assert(!decorSpotOk(spot.x, spot.z, save, petDecorRadius('pot') + .16));
    }
    const before = structuredClone(save[kind === 'tree' ? 'trees' : 'decor']);
    const after = normalize(structuredClone(save), t0);
    const items = after[kind === 'tree' ? 'trees' : 'decor'], moved = items.at(-1)!;
    assert.deepEqual(items.slice(0, -1), before.slice(0, -1));
    assert.deepEqual({ ...moved, island: id, x, z }, before.at(-1));
    assert.equal(moved.island, destination);
    const world = wxz(moved);
    if (destination !== 'home') assert(Math.hypot(world.x - spot.x, world.z - spot.z) < 10, 'repair stays near the old placement');
    assert(kind === 'tree' ? treeSpotOk(after, world.x, world.z, moved.id)
      : decorSpotOk(world.x, world.z, after, petDecorRadius('pot') + .16));
    assert.deepEqual(normalize(structuredClone(after), t0)[kind === 'tree' ? 'trees' : 'decor'], items);
    assert.deepEqual(after.saplings, save.saplings);
    assert.deepEqual(after.inventory, save.inventory);
  }
}
