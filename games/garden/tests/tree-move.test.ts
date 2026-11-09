// #124: a planted tree can be moved to another spot on the grass and keeps its kind, growth and shakes.
import assert from 'node:assert/strict';
import { apply, applyAll, Garden, HOUR, join, newGarden, normalize, treeAge, treeMoveOk, treeSpotOk, wxz, dayOf } from '../src/sim';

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
