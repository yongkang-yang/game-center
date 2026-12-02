import assert from 'node:assert/strict';
import { apply, newGarden, normalize, join, Garden, wxz, migratePoint, petGround, petWalkable, petPathClear, shownIslands, DEFAULT_PET_BED, ISLET_AT, BRIDGE_A, BRIDGE_B } from '../src/sim';
import {
  HOME, FLOWER_ISLET, FARM, ISLAND_DESIGN, LINKS, defaultIslands, normalizeIslands, toWorld, toLocal, islandAt, bridgeLanding, linkEnds, linkDeckY, BRIDGE_BOARD_HEIGHT, reachable, linksFor, homeOutline, isletSceneryPoint, type Island,
} from '../src/islands';
import { islandRadius } from '../src/layout';
import { LANDSCAPE, landscapeItem, landscapePosition } from '../src/landscape';
import { CHEST_AT, MAP_X } from '../../../lib/garden-mysteries';

const now = Date.UTC(2026, 9, 15, 12);
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

// ---- a save from before islands existed: world x/z, no island ids anywhere ----
const g = newGarden('旧花园', { id: 'a', nick: '甲' }, now);
join(g, { id: 'b', nick: '乙' }, now);
apply(g, { op: 'adopt', name: '金毛' }, 'a', now);
const old = JSON.parse(JSON.stringify(g)) as Garden & Record<string, unknown>;
delete old.islands;
old.decor = [
  { id: 'd1', kind: 'bench', x: -6.43, z: 1.27, rot: 0.5, by: 'a', at: now },
  { id: 'd2', kind: 'lamp', x: 5.91, z: 4.38, rot: 0, by: 'b', at: now },
  // nothing can be placed on the islet today, but a migration must still keep such a point exactly in place
  { id: 'd3', kind: 'pot', x: 12.13, z: 7.71, rot: 1.2, by: 'a', at: now },
] as unknown as Garden['decor'];
old.trees = [{ id: 't1', kind: 'maple', x: 4.1, z: -5.2, plantedAt: now, by: 'a', shaken: {} }] as unknown as Garden['trees'];
old.pet!.bed = { x: 2, z: 5.25 } as Garden['pet'] extends null ? never : NonNullable<Garden['pet']>['bed'];
const before = [...old.decor, ...old.trees, old.pet!.bed!].map((o) => ({ x: o.x, z: o.z }));

const migrated = normalize(JSON.parse(JSON.stringify(old)) as Garden, now);
assert.deepEqual(migrated.islands.map((i) => i.id), [HOME, FLOWER_ISLET], 'old saves get the main island and the flower islet');
assert.ok(migrated.islands.every((i) => i.level === 1), 'every island starts at level 1');
const after = [...migrated.decor, ...migrated.trees, migrated.pet!.bed!];
assert.deepEqual(after.map((o) => o.island), [HOME, HOME, FLOWER_ISLET, HOME, HOME], 'each object goes to the island it stands on');
for (const [i, o] of after.entries()) {
  const w = wxz(o);
  assert.ok(close(w.x, before[i].x) && close(w.z, before[i].z), `world position unchanged after migration (${JSON.stringify(o)})`);
}
// main-island objects keep their numbers bit for bit (local = world there)
assert.deepEqual(migrated.decor.slice(0, 2).map((d) => [d.x, d.z]), [[-6.43, 1.27], [5.91, 4.38]]);
assert.deepEqual([migrated.pet!.bed!.x, migrated.pet!.bed!.z], [2, 5.25]);
// the islet object is stored locally around the islet's centre
assert.ok(close(migrated.decor[2].x, 12.13 - ISLAND_DESIGN[FLOWER_ISLET].at.x) && close(migrated.decor[2].z, 7.71 - ISLAND_DESIGN[FLOWER_ISLET].at.z));
// migrating twice is a no-op, and so is a JSON round trip
const twice = normalize(JSON.parse(JSON.stringify(migrated)) as Garden, now);
assert.deepEqual(twice.decor, migrated.decor);
assert.deepEqual(twice.islands, migrated.islands);

// ---- the default bed and new placements from clients (which send world x/z, old and new alike) ----
assert.equal(DEFAULT_PET_BED.island, HOME);
apply(migrated, { op: 'buyDecor', kind: 'pot' }, 'a', now);
apply(migrated, { op: 'place', id: 'd4', kind: 'pot', x: 4.5, z: 2, rot: 0 }, 'a', now);
assert.deepEqual(migrated.decor.at(-1)!.island, HOME);
assert.deepEqual([migrated.decor.at(-1)!.x, migrated.decor.at(-1)!.z], [4.5, 2]);

// ---- island geometry ----
for (const i of defaultIslands()) {
  for (const [x, z] of [[0, 0], [1.3, -0.7], [-2.4, 3.1]]) {
    const w = toWorld(i.id, x, z), l = toLocal(i.id, w.x, w.z);
    assert.ok(close(l.x, x) && close(l.z, z), 'local ↔ world round trip');
  }
}
assert.equal(islandAt(defaultIslands(), 0.6, 0.8)?.id, HOME);
assert.equal(islandAt(defaultIslands(), ISLET_AT.x + 0.5, ISLET_AT.z - 0.3)?.id, FLOWER_ISLET);
assert.equal(islandAt(defaultIslands(), 9.5, -6), null, 'the sea between islands belongs to no island');
assert.equal(homeOutline(1), islandRadius, 'the level-1 main island keeps its exact outline');
assert.ok(homeOutline(2)(0.4) > islandRadius(0.4), 'higher levels only grow outward');
assert.deepEqual(normalizeIslands([{ id: HOME, level: 9 } as Island]).find((i) => i.id === HOME)!.level, 3, 'the main island tops out at level 3');

// ---- links: the rope bridge sits exactly where it always did ----
const bridge = LINKS.find((l) => l.id === 'home-islet')!;
const ends = linkEnds(bridge);
assert.ok(close(ends.a.x, 6.85) && close(ends.a.y, -0.05) && close(ends.a.z, 3.55));
assert.ok(close(ends.b.x, 10.35) && close(ends.b.y, -0.72) && close(ends.b.z, 6.05));
assert.ok(close(BRIDGE_A[0], 6.85) && close(BRIDGE_B[2], 6.05));
assert.deepEqual(reachable(defaultIslands(), HOME, 'bridge').sort(), [FLOWER_ISLET, HOME].sort(), 'the dog can reach the islet over the bridge');
assert.deepEqual(reachable(defaultIslands(), HOME, 'rail'), [HOME], 'no rails yet');
assert.equal(linksFor(defaultIslands().filter((i) => i.id === HOME), 'bridge').length, 0, 'a bridge needs both islands');

// ---- the dog's ground and walkable areas are unchanged ----
assert.equal(petGround(0, 0), 0);
assert.ok(close(petGround(ISLET_AT.x + 1.3, ISLET_AT.z), ISLET_AT.y));
assert.ok(petGround(8.6, 4.8) < -0.3, 'mid-bridge the deck sags');
assert.ok(petWalkable(migrated, ISLET_AT.x + 1.3, ISLET_AT.z), 'islet grass ring is walkable');
assert.ok(!petWalkable(migrated, ISLET_AT.x, ISLET_AT.z), 'but not the islet beds');

// ---- environment objects and dig spots carry their island ----
assert.equal(landscapeItem('native-tree:islet')!.island, FLOWER_ISLET);
assert.ok(close(landscapeItem('native-tree:islet')!.lx, 12.6 - 11.7) && landscapeItem('native-tree:islet')!.x === 12.6, 'islet tree: local coords, world kept exactly');
assert.ok(LANDSCAPE.filter((x) => x.island === HOME).every((x) => x.lx === x.x && x.lz === x.z), 'main-island scenery: local = world');
assert.equal(CHEST_AT.island, HOME);
assert.equal(MAP_X.island, HOME);
assert.deepEqual(migratePoint(defaultIslands(), 1.5, -2), { island: HOME, x: 1.5, z: -2 });

console.log('islands: list, local coordinates, save migration (world positions unchanged), bridge graph and dig spots passed');

// ---- the scene: the islet built in its own coordinates is the very same geometry as before ----
{
  const { Geo, Rand } = await import('../src/scene/artisan');
  const art = await import('../src/scene/scenery');
  const { isletOutline } = await import('../src/islands');
  const at = ISLAND_DESIGN[FLOWER_ISLET].at;
  const positions = (g: InstanceType<typeof Geo>, shift = { x: 0, y: 0, z: 0 }) => {
    const p = g.geometry('all')!.getAttribute('position');
    return Array.from({ length: p.count }, (_, i) => [p.getX(i) + shift.x, p.getY(i) + shift.y, p.getZ(i) + shift.z]);
  };
  const same = (a: number[][], b: number[][], what: string) => {
    assert.equal(a.length, b.length, `${what}: vertex count`);
    let worst = 0;
    for (let i = 0; i < a.length; i++) for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(a[i][k] - b[i][k]));
    assert.ok(worst < 1e-5, `${what}: vertices match (max diff ${worst})`);
  };
  // terrain: before = world-space at the islet centre; now = local, moved by the islet group
  const oldTerrain = new Geo(), newTerrain = new Geo();
  art.island(oldTerrain, (a) => 1.95 + 0.12 * Math.sin(a * 3 + 1) + 0.25 * Math.abs(Math.cos(a)), 11.7, 7.2, -0.75, 2.6, 990, 'summer', { vines: 10, pillars: 9, stones: 28 });
  art.island(newTerrain, isletOutline, 0, 0, 0, 2.6, 990, 'summer', { vines: 10, pillars: 9, stones: 28 });
  same(positions(oldTerrain), positions(newTerrain, at), 'islet terrain');
  // beds
  const oldBeds = new Geo(), newBeds = new Geo(), r1 = new Rand(5), r2 = new Rand(5);
  for (let k = 0; k < 4; k++) {
    const lx = (k % 2 - 0.5) * 0.98, lz = (Math.floor(k / 2) - 0.5) * 0.9;
    art.bed(oldBeds, r1, 11.7 + lx, 7.2 + lz, 0.8, -0.75);
    art.bed(newBeds, r2, lx, lz, 0.8, 0);
  }
  same(positions(oldBeds), positions(newBeds, at), 'islet beds');
  // the rope bridge from the link data
  const oldBridge = new Geo(), newBridge = new Geo(), { a, b } = linkEnds(bridge);
  art.ropeBridge(oldBridge, [6.85, -0.05, 3.55], [10.35, -0.72, 6.05], 8, 0.45);
  art.ropeBridge(newBridge, [a.x, a.y, a.z], [b.x, b.y, b.z], 8, bridge.sag);
  same(positions(oldBridge), positions(newBridge), 'rope bridge');
  console.log('islands: islet terrain, beds and bridge geometry identical to before');
}

// Expanding the mainland takes both bridges and their satellite-side content with it.
{
  const expanded = structuredClone(migrated);
  expanded.islands.push({ ...ISLAND_DESIGN[FARM], level: 1 });
  const saved = structuredClone(expanded.decor);
  let previous = linksFor(shownIslands(expanded), 'bridge');
  for (const tier of [2, 3]) {
    expanded.islands.find(i => i.id === HOME)!.terrainLevel = tier;
    const islands = shownIslands(expanded);
    const islet = islands.find(i => i.id === FLOWER_ISLET)!;
    const decor = wxz(expanded.decor[2], tier);
    assert.deepEqual(expanded.decor, saved, 'expansion preserves every saved island-local coordinate');
    assert.ok(close(toLocal(islet, decor.x, decor.z).x, saved[2].x));
    assert.ok(close(toLocal(islet, decor.x, decor.z).z, saved[2].z));
    const tree = landscapeItem('native-tree:islet')!;
    const natural = landscapePosition(tree, tier, tier);
    const rooted = isletSceneryPoint(tree.id, tree.lx, tree.lz, tier);
    assert.ok(close(natural.x, toWorld(islet, rooted.x, rooted.z).x));
    assert.ok(close(natural.z, toWorld(islet, rooted.x, rooted.z).z));
    assert.equal(islandAt(islands, islet.at.x, islet.at.z)?.id, FLOWER_ISLET);
    const bridges = linksFor(islands, 'bridge');
    for (const [index, link] of bridges.entries()) {
      const { a, b } = linkEnds(link), old = linkEnds(previous[index]);
      const landing = islands.find(i => i.id === link.b.island)!;
      assert.deepEqual(b, { ...toWorld(landing, link.b.x, link.b.z), y: landing.at.y + link.b.y });
      assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > Math.hypot(old.b.x - old.a.x, old.b.z - old.a.z) + .5);
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      assert.ok(close(petGround(mid.x, mid.z, islands), linkDeckY(link, .5) + BRIDGE_BOARD_HEIGHT));
      assert.ok(petPathClear(expanded, link.raisedLanding ? bridgeLanding(link) : a, { x: b.x + (b.x - a.x) * .05, z: b.z + (b.z - a.z) * .05 }));
    }
    previous = bridges;
  }
  assert.deepEqual(normalize(structuredClone(expanded), now).decor, saved);
}

// ---- layout D: the industrial port and the planned islands keep clear lanes (BD-224 / BD-330) ----
{
  const { WORLD_PLAN, ISLAND_DESIGN, FACTORY } = await import('../src/islands');
  const { POWER_RANGE } = await import('../src/lighthouse');
  const light = { x: -34, z: -30, r: 4.4 }, home = { x: 0, z: 0, r: 9.6 }, port = { ...ISLAND_DESIGN[FACTORY].at, r: 6.7 };
  const segDist = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) => {
    const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
  };
  const islands = [WORLD_PLAN.beach, WORLD_PLAN.volcano, WORLD_PLAN.ice, WORLD_PLAN.tropical].map((p) => ({ ...p, r: 7 }));
  const runway = [-1, 0, 1].map((k) => ({ x: WORLD_PLAN.airport.x + k * WORLD_PLAN.airport.segment, z: WORLD_PLAN.airport.z, r: 6 }));
  const all = [light, home, port, ...islands, ...runway];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
    if (!(i >= 7 && j >= 7)) assert.ok(Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z) > all[i].r + all[j].r + 2, `islands ${i} and ${j} keep apart`);
  for (const r of islands) assert.ok(Math.hypot(r.x - light.x, r.z - light.z) <= POWER_RANGE[1], 'every resource island is in the lighthouse’s first range');
  const lanes = [[WORLD_PLAN.beach, WORLD_PLAN.beach.dock], [WORLD_PLAN.volcano, WORLD_PLAN.volcano.dock], [WORLD_PLAN.ice, WORLD_PLAN.ice.dock],
    [WORLD_PLAN.airport.cargoEnd, WORLD_PLAN.airport.dock]] as const;
  for (const [a, b] of lanes) {
    assert.ok(segDist(light, a, b) > light.r + 3, 'routes pass clear of the lighthouse');
    assert.ok(segDist(home, a, b) > home.r + 10, 'routes stay away from the main island');
    assert.ok(Math.abs(Math.hypot(b.x - port.x, b.z - port.z) - port.r) < 0.3, 'each dock sits on the port’s rim');
  }
  console.log('islands: layout D lanes, spacing and lighthouse range');
}
