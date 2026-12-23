// The scene and the rules must agree on where everything stands as the manor grows.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { availableProjects, layStone, shownIslands, type ProjectId } from '../src/expansion';
import { homePondShape, homeTerrainLevel, inPond, POND_FALL_ANGLE, pondCenter } from '../src/home-expansion';
import { FARM, FLOWER_ISLET, GARDEN_ISLET, GARDEN_ISLET_PROPS, HOME, ISLAND_DESIGN, ISLET_BEDS_LV3, insideIsland, isletOutline, isletScale, islandDisc, linkEnds, linksFor, manorIslandPose, reachable, toLocal, toWorld } from '../src/islands';
import { LANDSCAPE, landscapeItem, landscapePosition, LV2_RESERVED, sceneryThinned } from '../src/landscape';
import { COTTAGE_LV3_SHIFT, cottagePoint, cottageShift } from '../src/layout';
import { AMENITIES, inAmenity, type Amenity } from '../src/manor-amenities';
import { groundPropDistance, LV2_GROUND_PROPS, LV3_GROUND_PROPS, manorGroundProps } from '../src/manor-grounds';
import { plotPlace } from '../src/plot-layout';
import { DogClearance, dogScenery } from '../src/scene/dog-clearance';
import { PetNavigation } from '../src/scene/pet-navigation';
import { inSecondaryCottage } from '../src/secondary-cottage';
import { boardAt, decorSpotOk, defaultPetBed, ISLET_WIDE_RING, newGarden, normalize, petBowlAt, petDoorAt, petPathClear, petWalkable, treeSpotOk, wxz, PLOTS, MAIN_PLOTS, type Garden } from '../src/sim';

const now = Date.UTC(2026, 11, 1, 12);
const LV2: ProjectId[] = ['farm', 'home_land', 'home_cottage', 'home_pond'];
const LAND: ProjectId[] = [...LV2, 'factory', 'sawmill', 'brick_kiln', 'home_final_land'];
const LV3: ProjectId[] = [...LAND, 'home_landscape'];
function manor(projects: ProjectId[], layout: 2 | undefined = 2): Garden {
  const g = newGarden('Manor', { id: 'a', nick: 'A' }, now);
  g.decor = []; g.trees = []; g.starterDecor = 1; g.isletOpen = true;
  g.islands.push({ ...ISLAND_DESIGN[FARM], at: { ...ISLAND_DESIGN[FARM].at }, level: 3 });
  g.expansion.built = projects.map(project => ({ project, at: now, by: ['a'], names: ['A'], ...(layout && project.startsWith('manor_') ? { amenityLayout: layout } : {}) }));
  return normalize(g, now);
}
const pot = (x: number, z: number) => ({ id: `pot:${x}:${z}`, kind: 'pot' as const, island: HOME, x, z, rot: 0, by: 'a', at: now });

// --- flower beds ---
for (let i = 0; i < PLOTS; i++) {
  // Final land alone leaves the main garden alone. The islet's own plots follow their island.
  assert.deepEqual([plotPlace(i, 3).island, plotPlace(i, 3).field], i < MAIN_PLOTS ? [HOME, true] : [FLOWER_ISLET, false]);
  if (i < MAIN_PLOTS) assert.deepEqual(plotPlace(i, 3), plotPlace(i, 1));
}
const islet = manorIslandPose(FLOWER_ISLET, 3);
const beds = Array.from({ length: PLOTS }, (_, i) => plotPlace(i, 3, true));
for (const [i, bed] of beds.entries()) {
  const l = toLocal(islet, bed.x, bed.z);
  assert.equal(bed.y, islet.at.y + .2, 'a moved plot is level with its raised bed');
  assert.equal(ISLET_BEDS_LV3.centers.filter(([x, z]) => Math.abs(l.x - x) < ISLET_BEDS_LV3.half && Math.abs(l.z - z) < ISLET_BEDS_LV3.half).length, 1, `plot ${i} lies in one bed`);
  for (const other of beds.slice(i + 1)) assert.ok(Math.hypot(bed.x - other.x, bed.z - other.z) > .5, 'plots stay separately tappable');
}
for (const [x, z] of ISLET_BEDS_LV3.centers) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  const cx = x + sx * ISLET_BEDS_LV3.half, cz = z + sz * ISLET_BEDS_LV3.half;
  assert.ok(Math.hypot(cx, cz) < isletOutline(Math.atan2(cz, cx)) * isletScale(3) - .3, 'raised beds stay on the grass');
}
for (const id of ['native-tree:islet', 'islet-bush']) {
  const at = landscapePosition(landscapeItem(id)!, 3, 3), l = toLocal(islet, at.x, at.z);
  assert.ok(Math.abs(l.x) > ISLET_BEDS_LV3.hx + .1 || Math.abs(l.z) > ISLET_BEDS_LV3.hz + .1, `${id} is clear of the beds`);
}

// --- one answer for the meadow, cottage and pond ---
const done = manor(LV3), before = manor(LAND);
assert.equal(homeTerrainLevel(before), 3);
assert.equal(petWalkable(before, 2.6, 1.6), false, 'the main garden is still planted');
assert.equal(petWalkable(done, 2.6, 1.6), true, 'the finished meadow is open');
assert.equal(decorSpotOk(2.6, 1.6, done), true);
assert.deepEqual(cottageShift(before), { x: 0, z: 0 });
assert.deepEqual(cottageShift(done), COTTAGE_LV3_SHIFT);
for (const [lx, lz] of [[1.5, 0], [1.5, 1], [0, 2.8], [-1.5, 1]]) {
  const [x, z] = cottagePoint(lx, lz), at = { x: x + COTTAGE_LV3_SHIFT.x, z: z + COTTAGE_LV3_SHIFT.z };
  assert.equal(petWalkable(done, at.x, at.z), false, 'no walking through the moved house');
  assert.equal(decorSpotOk(at.x, at.z, done), false);
}
{ // the porch things move together, and nothing they need is blocked
  const bed = defaultPetBed(done), door = petDoorAt(done), bowl = petBowlAt(done), board = boardAt(done), old = boardAt(before);
  assert.ok(Math.abs(board[0] - old[0] - COTTAGE_LV3_SHIFT.x) < 1e-9 && Math.abs(board[1] - old[1] - COTTAGE_LV3_SHIFT.z) < 1e-9);
  const all = manor([...LV3, 'manor_fountain', 'manor_woodshop', 'manor_observatory']);
  for (const p of [bed, door, { x: bowl.x, z: bowl.z + .35 }]) assert.ok(petWalkable(all, p.x, p.z), JSON.stringify(p));
}
assert.equal(homePondShape(done), 3);
for (let x = -11; x < 3; x += .2) for (let z = 0; z < 10; z += .2) if (inPond(x, z, 3)) {
  assert.equal(petWalkable(done, x, z), false);
  assert.equal(decorSpotOk(x, z, done), false);
}
assert.notDeepEqual(pondCenter(3), pondCenter(2));

{ // every new garden owns these decorations, so the finished layout must fit around them
  const starter = newGarden('Starter', { id: 'a', nick: 'A' }, now);
  starter.expansion.built = [];
  normalize(starter, now);
  assert.ok(starter.decor.length >= 3);
  starter.islands.push({ ...ISLAND_DESIGN[FARM], at: { ...ISLAND_DESIGN[FARM].at }, level: 1 });
  starter.expansion.built = LV3.map(project => ({ project, at: now, by: ['a'], names: ['A'] }));
  const kept = structuredClone(starter.decor);
  normalize(starter, now);
  assert.deepEqual(starter.decor, kept);
  assert.equal(homePondShape(starter), 3);
  assert.deepEqual(cottageShift(starter), COTTAGE_LV3_SHIFT);
  for (const d of starter.decor) assert.equal(inPond(d.x, d.z, 3, .5), false, `${d.kind} is clear of the water and waterfall`);
}
{ // the waterfall's rocks are part of the pond for placement, walking and saved objects
  const at = pondCenter(3), r = 3.6, rock = { x: at.x + Math.cos(POND_FALL_ANGLE) * r, z: at.z + Math.sin(POND_FALL_ANGLE) * r };
  assert.equal(petWalkable(done, rock.x, rock.z), false);
  assert.equal(decorSpotOk(rock.x, rock.z, done), false);
  assert.equal(homePondShape({ ...done, decor: [pot(rock.x, rock.z)] }), 2, 'a saved object there keeps the smaller pond');
  for (let x = -11; x < 2; x += .15) for (let z = 0; z < 10.5; z += .15) {
    if (decorSpotOk(x, z, done, .71)) assert.equal(homePondShape({ ...done, decor: [pot(x, z)] }), 3, `a legal pot at ${x},${z} must not shrink the pond`);
  }
}

{ // on a smaller contour, new objects clear both its water and the ground reserved for the full basin
  const r = 3.6, at = pondCenter(3);
  const small = { ...done, decor: [pot(at.x + Math.cos(POND_FALL_ANGLE) * r, at.z + Math.sin(POND_FALL_ANGLE) * r)] };
  assert.equal(homePondShape(small), 2);
  for (let x = -11; x < 2; x += .15) for (let z = 0; z < 10.5; z += .15) if (decorSpotOk(x, z, small, .71)) {
    assert.equal(inPond(x, z, 2), false);
    assert.equal(homePondShape({ ...small, decor: [...small.decor, pot(x, z)] }), 2, `a legal pot at ${x},${z} must not shrink the pond again`);
    assert.equal(homePondShape({ ...done, decor: [pot(x, z)] }), 3);
  }
}

// --- saved objects win over the new layout, and legal placements never flip it ---
{
  const [x, z] = cottagePoint(1.9, 1), spot = { x: x + COTTAGE_LV3_SHIFT.x, z: z + COTTAGE_LV3_SHIFT.z };
  const kept = structuredClone(done);
  kept.decor.push(pot(spot.x, spot.z));
  const saved = structuredClone(kept.decor);
  assert.deepEqual(cottageShift(kept), { x: 0, z: 0 }, 'the house waits for an occupied spot');
  assert.deepEqual(normalize(kept, now).decor, saved);
  for (let px = -8; px < 0; px += .1) for (let pz = -7; pz < 2; pz += .1) {
    if (decorSpotOk(px, pz, done)) assert.deepEqual(cottageShift({ ...done, decor: [pot(px, pz)] }), COTTAGE_LV3_SHIFT, `${px},${pz}`);
  }
}

// --- facilities ---
for (const kind of Object.keys(AMENITIES) as Amenity[]) {
  const { project, x, z, radius } = AMENITIES[kind];
  const g = manor(LV3);
  assert.ok(availableProjects(g).some(p => p.id === project), `${project} is open to ordinary gardens`);
  // Clear only what the scene draws: hidden scenery cannot be tapped, so it must not block the site.
  g.cleared = LANDSCAPE.filter(o => o.island === HOME && !sceneryThinned(o, 3, true) && inAmenity(o.x, o.z, kind, o.radius)).map(o => o.id);
  layStone(g, 'a', project, now);
  assert.equal(g.expansion.site?.project, project);
  const finished = manor([...LV3, project]);
  assert.equal(petWalkable(finished, x, z), false);
  assert.equal(decorSpotOk(x + radius, z, finished), false);
  for (const other of Object.keys(AMENITIES) as Amenity[]) if (other !== kind) {
    const b = AMENITIES[other];
    assert.ok(Math.hypot(x - b.x, z - b.z) > radius + b.radius, `${kind} and ${other} have separate plots`);
  }
  for (let a = 0; a < 64; a++) assert.equal(inSecondaryCottage(x + Math.cos(a / 10) * radius, z + Math.sin(a / 10) * radius), false, `${kind} is clear of the guest cottage`);
}
assert.equal(petWalkable(done, AMENITIES.observatory.x, AMENITIES.observatory.z), true, 'an unbuilt observatory takes no land');
{ // an old workshop that cannot move yet keeps the observatory from being built through it
  const g = manor([...LV3, 'manor_woodshop'], undefined);
  delete g.expansion.built.find(b => b.project === 'manor_woodshop')!.amenityLayout;
  g.cleared = LANDSCAPE.map(o => o.id);
  assert.throws(() => layStone(g, 'a', 'manor_observatory', now), /木工作坊新用地/, 'the message names the plot to clear');
}

// --- lawn furniture ---
for (const [g, props] of [[manor(LV2), LV2_GROUND_PROPS], [done, LV3_GROUND_PROPS]] as const) {
  const standing = manorGroundProps(g);
  assert.equal(standing.length, props.length, `missing: ${JSON.stringify(props.filter(p => !standing.includes(p)))}`);
  const home = shownIslands(g).find(i => i.id === HOME)!;
  for (const p of standing) {
    assert.ok(insideIsland(home, p.x, p.z));
    assert.equal(petWalkable(g, p.x, p.z), false);
    assert.equal(petPathClear(g, { x: p.x - 1.2, z: p.z - .05 }, { x: p.x + 1.2, z: p.z + .05 }), false);
    const taken = { ...g, decor: [pot(p.x, p.z)] };
    assert.ok(!manorGroundProps(taken).includes(p), 'furniture makes room for a decoration');
    assert.ok(groundPropDistance(p, p.x, p.z) < 1e-9);
  }
}
assert.ok(manorGroundProps(manor([...LV3, 'manor_fountain', 'manor_woodshop', 'manor_observatory'])).length >= LV3_GROUND_PROPS.length - 1);

for (const item of LANDSCAPE) if (item.island === HOME && !item.spot && ['stone', 'shrub', 'flower'].includes(item.kind)
  && LV2_RESERVED.some(p => Math.abs(item.x - p.x) < p.w / 2 && Math.abs(item.z - p.z) < p.d / 2)) assert.ok(sceneryThinned(item, 2), `${item.id} is off the reserved earth`);

// --- the garden islet ---
assert.ok(!shownIslands(before).some(i => i.id === GARDEN_ISLET), 'it appears only with the finished manor');
const noFarm = manor(LV3);
noFarm.islands = noFarm.islands.filter(i => i.id !== FARM);
assert.ok(!shownIslands(noFarm).some(i => i.id === GARDEN_ISLET));
const islands = shownIslands(done), garden = islands.find(i => i.id === GARDEN_ISLET)!;
assert.ok(garden);
assert.ok(!normalize(structuredClone(done), now).islands.some(i => i.id === GARDEN_ISLET), 'it is never saved');
assert.ok(reachable(islands, HOME, 'bridge').includes(GARDEN_ISLET));
assert.equal(shownIslands({ ...done, islands }).filter(i => i.id === GARDEN_ISLET).length, 1, 'showing shown islands again adds nothing');
for (const [i, a] of islands.filter(x => x.region === 'manor').map(islandDisc).entries()) {
  for (const b of islands.filter(x => x.region === 'manor').map(islandDisc).slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r - 1.5, 'manor islands do not overlap');
}
const bridge = linksFor(islands, 'bridge').find(l => l.b.island === GARDEN_ISLET)!, ends = linkEnds(bridge);
const farm = islands.find(i => i.id === FARM)!;
assert.ok(Math.hypot(ends.a.x - farm.at.x, ends.a.z - farm.at.z) < 4.8, 'the bridge starts at the moved farm');
assert.ok(Math.hypot(ends.b.x - garden.at.x, ends.b.z - garden.at.z) < 3.4);
for (const p of Object.values(GARDEN_ISLET_PROPS)) {
  const w = toWorld(garden, p.x, p.z);
  assert.equal(petWalkable(done, w.x, w.z), false);
}

// --- the dog really gets everywhere, with every farm building and facility in place ---
{
  const g = manor([...LV3, 'pigsty', 'barn', 'manor_fountain', 'manor_woodshop', 'manor_observatory']);
  const shown = shownIslands(g), nav = new PetNavigation();
  const obstacles = { decor: g.decor, trees: g.trees, cleared: g.cleared, islands: shown, expansion: g.expansion, pet: g.pet };
  // an adult dog's whole body, not just its centre
  const clearance = new DogClearance(dogScenery(g, new Map(), shown, 3, 3, true), 3, true);
  const body = { center: (p: Vector3) => clearance.center(p, 1), path: (a: Vector3, b: Vector3) => clearance.path(a, b, 1) };
  for (let x = -11; x < 2; x += .2) for (let z = 1; z < 11; z += .2) if (inPond(x, z, 3)) assert.equal(clearance.center({ x, z }, 1), false, `wet paws at ${x},${z}`);
  for (const p of manorGroundProps(g)) assert.equal(clearance.center(p, 1), false, 'the body keeps off furniture');
  for (const p of manorGroundProps(g)) if (p.kind === 'fence') {
    const mid = { x: (p.x + p.x2) / 2, z: (p.z + p.z2) / 2 };
    assert.equal(clearance.center({ x: mid.x + .08, z: mid.z }, 1), false, 'no walking with shoulders through a fence');
  }
  for (const p of Object.values(GARDEN_ISLET_PROPS)) assert.equal(clearance.center(toWorld(garden, p.x, p.z), 1), false);
  const at = (id: string, x: number, z: number) => { const w = toWorld(shown.find(i => i.id === id)!, x, z); return new Vector3(w.x, 0, w.z); };
  const door = petDoorAt(g), start = new Vector3(door.x, 0, door.z);
  for (const goal of [at(FLOWER_ISLET, ISLET_WIDE_RING, 0), at(FLOWER_ISLET, -ISLET_WIDE_RING, 0), at(FARM, 3.9, -.2), at(GARDEN_ISLET, 0, 0), new Vector3(1.8, 0, 1.2)]) {
    assert.ok(petWalkable(g, goal.x, goal.z), `goal ${goal.toArray()}`);
    const route = nav.plan(obstacles, start, goal, body);
    assert.ok(route.length, `no route to ${goal.toArray()}`);
    let from = start;
    for (const step of route) { assert.ok(petPathClear(g, from, step)); from = step; }
  }
}
{ // narrow gaps between decorations on the meadow stay reachable
  const g = manor([...LV3, 'manor_fountain']);
  g.decor = [[-3, 3.22], [1.38, .9], [-1.02, 2.21], [1.9, -.85], [1.19, -1.98], [2.53, 2.54], [-.77, -.29], [-2.08, -.51], [2.62, 1.04], [2.45, -1.97]].map(([x, z]) => pot(x, z));
  const obstacles = { decor: g.decor, trees: g.trees, cleared: g.cleared, islands: shownIslands(g), expansion: g.expansion, pet: g.pet };
  const door = petDoorAt(g), nav = new PetNavigation();
  for (const [x, z] of [[.5, 2.6], [.75, 2.85]]) {
    assert.ok(nav.plan(obstacles, new Vector3(door.x, 0, door.z), new Vector3(x, 0, z), { center: () => true, path: () => true }).length, `${x},${z} is reachable`);
  }
}
{ // the beds grew: whatever stood where they now lie moves to the nearest free legal spot once, and then stays put
  const g = manor(LV3), spot = (x: number, z: number) => ({ ...pot(x, z), island: FLOWER_ISLET });
  g.decor = [spot(1.75, .4), spot(-1.7, -1.7), spot(0, 2.4), spot(0, 0)].map((d, i) => ({ ...d, id: `d${i}` }));
  g.trees = [{ id: 't', kind: 'maple', island: FLOWER_ISLET, x: 2.1, z: -.9, plantedAt: 0, by: 'a', shaken: {} }] as Garden['trees'];
  normalize(g, now);
  for (const d of g.decor) {
    const rest = { ...g, decor: g.decor.filter(o => o !== d) } as Garden, at = wxz(d, 3);
    assert.ok(decorSpotOk(at.x, at.z, rest, .71), `${d.id} ${d.x},${d.z}`);
    assert.ok(rest.decor.every(o => Math.hypot(wxz(o, 3).x - at.x, wxz(o, 3).z - at.z) >= .7), `${d.id} has room`);
  }
  assert.ok(treeSpotOk(g, wxz(g.trees[0], 3).x, wxz(g.trees[0], 3).z, 't'), 'the tree stands clear of the beds');
  const once = JSON.stringify([g.decor, g.trees]); normalize(g, now); assert.equal(JSON.stringify([g.decor, g.trees]), once);
}
console.log('manor layout: beds, cottage, pond, facilities, furniture and the garden islet agree between scene and rules');
