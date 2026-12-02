import assert from 'node:assert/strict';
import { Mesh, Object3D, Scene, Vector3 } from 'three';
import { apply, applyAll, ballSpotOk, DEFAULT_PET_BED, Garden, HOUR, join, newGarden, normalize, petBedSpotOk, petWalkable, petPathClear } from '../src/sim';
import { Dog } from '../src/scene/dog';
import { DogClearance, dogScenery } from '../src/scene/dog-clearance';
import { BALL_RADIUS, FETCH_RETURN, THROW_FROM, ballPoint, flightDuration } from '../src/scene/ball-flight';
import { landscapeItem, landscapePosition } from '../src/landscape';

const now = Date.UTC(2026, 9, 15, 12);
const garden = newGarden('一起玩球', { id: 'a', nick: '甲' }, now);
join(garden, { id: 'b', nick: '乙' }, now);
garden.decor = []; // this test is about the bed and the ball, not the starter wheelbarrow / barrel / can
assert.throws(() => apply(garden, { op: 'movePetBed', x: 4.5, z: 2 }, 'a', now), /还没有小狗/);
apply(garden, { op: 'adopt', name: '金毛' }, 'a', now);
normalize(garden);
assert.deepEqual(garden.pet!.bed, DEFAULT_PET_BED, 'old pets retain the existing bed location');
const rewardBefore = [garden.pet!.affection, garden.petals];
applyAll(garden, [{ op: 'movePetBed', x: 4.5, z: 2 }], 'a', now);
const reloaded = normalize(JSON.parse(JSON.stringify(garden)) as Garden, now);
assert.deepEqual(reloaded.pet!.bed, { island: 'home', x: 4.5, z: 2 }, 'move survives server serialization and reload');
applyAll(reloaded, [{ op: 'movePetBed', x: 2, z: 5 }], 'b', now);
assert.deepEqual(reloaded.pet!.bed, { island: 'home', x: 2, z: 5 }, 'both members can update the same saved position');
assert.deepEqual([reloaded.pet!.affection, reloaded.petals], rewardBefore, 'moving has no reward or cost');
assert.throws(() => apply(reloaded, { op: 'movePetBed', x: 4.5, z: 2 }, 'outsider', now), /主人/);

for (const [x, z] of [[0, 0.7], [-5.6, -3.3], [-4.7, 3.7], [5.2, -3.5], [6.6, -1.2], [2.4, -5.4], [4.4, 2.9], [-6.9, 1.7], [8, 0], [3.3, 1], [NaN, 1], [Infinity, 1]]) {
  assert(!petBedSpotOk(reloaded, x, z), `bed must reject obstacle or edge ${x},${z}`);
  assert.throws(() => apply(reloaded, { op: 'movePetBed', x, z }, 'a', now));
}
reloaded.decor.push({ id: 'swing', kind: 'swing', x: 4.5, z: 2, rot: 0, at: now, by: 'a' });
reloaded.trees.push({ id: 'tree', kind: 'maple', x: -1, z: 5, plantedAt: now, by: 'a', shaken: {} });
assert(!petBedSpotOk(reloaded, 4.5, 2));
assert(!ballSpotOk(reloaded, 4.5, 2));
assert(!petBedSpotOk(reloaded, -1, 5));
assert(!ballSpotOk(reloaded, 2, 5), 'cannot throw into the bed');
reloaded.inventory.pot = 1;
assert.throws(() => apply(reloaded, { op: 'place', id: 'p', kind: 'pot', x: 2, z: 5, rot: 0 }, 'a', now), /放不下/);
const beforeBadThrow = structuredClone(reloaded.pet);
for (const action of [{ op: 'ball', x: NaN, z: 5 }, { op: 'ball', x: 4.5 }, { op: 'ball', x: -4.7, z: 3.7 }] as const) {
  assert.throws(() => apply(reloaded, action, 'a', now));
}
assert.deepEqual(reloaded.pet, beforeBadThrow, 'invalid targets do not consume rewards or play counts');
for (let i = 0; i < 4; i++) apply(reloaded, { op: 'ball', x: 5, z: 0 }, 'a', now);
assert.equal(reloaded.pet!.plays!.a[1], 4);
assert.equal(reloaded.pet!.affection, rewardBefore[0] + 10, 'only the first two plays raise affection');
assert.equal(reloaded.petals, rewardBefore[1], 'playing still grants no petals');
reloaded.pet!.fedUntil = now - HOUR;
assert.throws(() => apply(reloaded, { op: 'ball', x: 5, z: 0 }, 'a', now), /喂/);

for (const to of [new Vector3(2.5, 0, 5), new Vector3(5, 0, 0), new Vector3(-1, 0, -5)]) {
  assert.deepEqual(ballPoint(to, 0).toArray(), THROW_FROM.toArray());
  for (const dt of [1 / 30, 1 / 60, 1 / 144, 0.1]) {
    let elapsed = 0;
    while (elapsed < flightDuration(to)) elapsed += dt;
    assert(ballPoint(to, elapsed).distanceTo(new Vector3(to.x, BALL_RADIUS, to.z)) < 1e-10, 'flight lands exactly at the selected point');
  }
  assert(ballPoint(to, flightDuration(to) / 2).y > THROW_FROM.y, 'arc rises before landing');
}

{
  const rock = landscapeItem('pond-stone:9')!;
  const { x, z } = landscapePosition(rock, 1);
  const bank = new Vector3(x - .48, 0, z);
  const bounds = (level: number, cleared: string[] = [], grown = new Map<string, number>(), art = false) =>
    new DogClearance(dogScenery({ decor: [], cleared }, grown, garden.islands, 2, level, art), level, art);
  const normal = bounds(1);
  assert(petWalkable(garden, bank.x, bank.z), 'the old center check lets paws reach a rim rock');
  assert(!normal.pose(bank, Math.PI / 2, 1), 'an adult aligned towards the rim cannot plant a paw in the stone');
  const below = landscapeItem('pond-stone:4')!;
  const expanded = landscapePosition(below, 2);
  assert(expanded.z > below.z + .6, 'an expanded pond moves the removable stones with the bank');
  assert(!bounds(2).center({ x: expanded.x, z: expanded.z + .46 }, 1));
  assert(!bounds(2, [], new Map(), true).center({ x: expanded.x, z: expanded.z + .30 }, 1), 'the loaded rock-lined bank retains clearance');
  const boundsWithoutRim = new DogClearance([], 1, false);
  assert(!boundsWithoutRim.pose({ x: -4.7, z: 2.1 }, 0, 1), 'cleared stones cannot open a route into the cattails');

  const steppingStone = landscapeItem('path-stone:1')!;
  const outer = { x: steppingStone.x + .46, z: steppingStone.z };
  assert(!normal.center(outer, 1));
  assert(bounds(1, [steppingStone.id]).center(outer, 1), 'removed scenery frees its footprint');
  assert(!bounds(1, [steppingStone.id], new Map([[steppingStone.id, 1]])).center(outer, 1), 'regrowth restores the footprint');

  const obstacle = new DogClearance([{ x: 0, z: 0, radius: .25 }], 1, false);
  const a = { x: -.7, z: .40 }, b = { x: .7, z: .40 };
  assert(obstacle.center(a, 1) && obstacle.center(b, 1));
  assert(!obstacle.path(a, b, 1), 'the whole segment must clear the prop');
  const grass = { x: 0, z: .91 };
  assert(obstacle.pose(grass, Math.PI, 1));
  assert(!obstacle.pose(grass, Math.PI, 1, grass, true), 'a lying pose needs space for outstretched paws');
  const nearProp = { x: 0, z: .60 };
  assert(!obstacle.pose(nearProp, Math.PI, 1) && obstacle.pose(nearProp, Math.PI, .55), 'clearance follows the existing age scale');
  assert(obstacle.pose(nearProp, Math.PI / 2, 1) && obstacle.pose(nearProp, -Math.PI / 2, 1));
  assert(!obstacle.turn(nearProp, Math.PI / 2, Math.PI, 1), 'both ends of a turn may clear while the middle clips the prop');
}

// Exercise navigation and pickup without a WebGL renderer; the existing animation test covers GLB sockets.
const dog = new Dog(), scene = new Scene();
dog.addTo(scene);
const state = dog as unknown as { modelRequested: boolean; mode: string; timer: number; ball: Mesh; ballFlying: boolean;
  bedAt: Vector3; clearance: DogClearance };
state.modelRequested = true; // use the synchronous fallback model in this test
dog.setGarden(garden);
dog.setState({ visible: true, age: 1, hungry: false, night: false });
let t = 0;
const advance = (dt = 1 / 60) => { t += dt; dog.update(dt, t); };
for (const target of [new Vector3(2.5, 0, 5), new Vector3(5, 0, 0), new Vector3(-1, 0, -5)]) {
  dog.position.copy(FETCH_RETURN);
  assert(dog.canFetch(target), 'reachable grass must be selectable');
  dog.throwBall(target);
  while (state.ballFlying) advance(0.1);
  if (state.ball.parent === scene) assert(state.ball.position.distanceTo(new Vector3(target.x, BALL_RADIUS, target.z)) < 1e-8);
  else assert(dog.position.distanceTo(target) < 0.3, 'pickup may happen on the landing frame');
  let carried = state.mode === 'bring', returned = false;
  for (let i = 0; i < 4800; i++) {
    advance();
    assert(petWalkable(garden, dog.position.x, dog.position.z), `dog must stay on walkable grass: ${dog.position.toArray()} to ${target.toArray()}`);
    if (state.mode === 'bring' && !carried) {
      carried = true;
      assert(dog.position.distanceTo(target) < 0.3, 'dog reaches selected target before picking up');
      assert.notEqual(state.ball.parent, scene);
    }
    if (carried && state.mode === 'happy') { returned = true; break; }
  }
  assert(carried && returned, `dog must fetch and return from ${target.toArray()}`);
  assert.equal(state.ball.parent, scene);
  assert(dog.position.distanceTo(FETCH_RETURN) < 0.3, 'dog returns the ball to the player');
}
// The default dog starts beside the pond, across the narrow grass passage from
// the fetch-return area. Previously only tests starting at FETCH_RETURN existed.
for(const start of [new Vector3(DEFAULT_PET_BED.x+.7,0,DEFAULT_PET_BED.z+.6),new Vector3(-6,0,2)]) {
  dog.position.copy(start);
  const target=new Vector3(5,0,0);
  assert(dog.canFetch(target),`pond-side dog must reach open grass from ${start.toArray()}`);
  dog.throwBall(target);
  let carried=false,returned=false;
  for(let i=0;i<6000;i++) {
    advance();
    assert(petWalkable(garden,dog.position.x,dog.position.z),'pond route must stay on grass');
    assert(state.clearance.pose(dog.position, dog.group.rotation.y, 1), 'the moving capsule stays clear as the dog turns beside the pond');
    if(state.mode==='bring')carried=true;
    if(carried && state.mode==='happy'){returned=true;break;}
  }
  assert(carried && returned,'dog must leave the pond, pick up the ball and return');
}
const oldPondStop = new Vector3(-6.5, 0, 3);
dog.position.copy(oldPondStop);
state.mode = 'rest'; state.timer = 6;
advance();
assert(dog.position.distanceTo(oldPondStop) > .1, 'a dog already overlapping the rocks settles on dry grass');
assert(state.clearance.pose(dog.position, dog.group.rotation.y, 1, dog.position, true));
dog.position.copy(FETCH_RETURN);
state.mode = 'idle';
advance();
assert(!petPathClear(garden,{x:-3.1329726,z:-2.3566696},{x:-2.75,z:-2.75}),'reject very short crossings of the plot corner');
garden.decor.push({ id: 'blocking-pot', kind: 'pot', x: 5, z: 0, rot: 0, by: 'a', at: now });
dog.setGarden(garden);
assert(!dog.canFetch(new Vector3(5, 0, 0)), 'new decorations invalidate routes into their footprint');
garden.decor.pop();
dog.setGarden(garden);
assert(dog.canFetch(new Vector3(5, 0, 0)), 'picking up a decoration restores the route');
dog.setGiftObstacle({ x: 5, z: 0, radius: .34 });
assert(!dog.canFetch(new Vector3(5, 0, 0)), 'a shown gift blocks the route even though it is not a saved decoration');
dog.setGiftObstacle(null);
assert(dog.canFetch(new Vector3(5, 0, 0)), 'claiming the gift clears the route');
// A decoration at the usual drop-off spot must not prevent a throw.
garden.decor.push({id:'return-blocker',kind:'pot',x:FETCH_RETURN.x,z:FETCH_RETURN.z,rot:0,by:'a',at:now});
dog.setGarden(garden);
assert(petWalkable(garden,dog.position.x,dog.position.z),'new obstacles must free an overlapped dog');
assert(dog.canReach(new Vector3(5,0,0)));
assert(dog.canFetch(new Vector3(5,0,0)));
dog.throwBall(new Vector3(5,0,0));
let carriedAroundPot = false;
for (let i = 0; i < 3000; i++) {
  advance();
  if (state.mode === 'bring') carriedAroundPot = true;
  if (carriedAroundPot && state.mode === 'happy') break;
}
assert(carriedAroundPot && state.mode === 'happy');
assert(dog.position.distanceTo(FETCH_RETURN) > .5 && dog.position.distanceTo(FETCH_RETURN) < 1.3);
garden.decor.pop();dog.setGarden(garden);

state.mode = 'idle';
apply(garden, { op: 'movePetBed', x: 2, z: 5 }, 'b', now);
dog.setGarden(garden);
assert.equal(state.mode, 'walk', 'an idle dog visits the relocated bed during the day');
for (let i = 0; i < 2400 && state.mode === 'walk'; i++) advance();
assert.equal(state.mode, 'sit');
assert(dog.position.distanceTo(new Vector3(2, 0, 5)) < .3);
dog.setState({ visible: true, age: 1, hungry: false, night: true });
state.mode = 'idle'; state.timer = 0;
for (let i = 0; i < 3000 && state.mode !== 'sleep'; i++) advance();
assert.equal(state.mode, 'sleep', 'dog sleeps at the moved bed');
assert(dog.position.distanceTo(new Vector3(2, 0, 5)) < 0.5);
apply(garden, { op: 'movePetBed', x: 4.5, z: 2 }, 'b', now);
dog.setGarden(garden);
assert.equal(state.mode, 'walk', 'the sleeping dog gets up when its bed moves');
for (let i = 0; i < 3000 && state.mode !== 'sleep'; i++) advance();
assert.equal(state.mode, 'sleep');
assert(dog.position.distanceTo(new Vector3(4.5, 0, 2)) < .3);
const secondDog = new Dog();
secondDog.setGarden(JSON.parse(JSON.stringify(garden)));
assert.deepEqual((secondDog as unknown as { bedAt: Object3D['position'] }).bedAt.toArray(), state.bedAt.toArray(), 'two clients render the same saved bed');
console.log('pet interactions: placement, persistence, members, rewards, exact flight, fetch and moved-bed sleep passed');

// the islet: every valid ball spot over the bridge is fetched and brought back (no getting stuck at a bed corner)
{
  const { ISLET_RING } = await import('../src/sim');
  const g2 = newGarden('小岛', { id: 'a', nick: '甲' }, now);
  apply(g2, { op: 'adopt', name: '金毛' }, 'a', now);
  g2.decor.push({ id: 'bench', kind: 'bench', x: 5.43, z: -1.31, rot: 0, at: now, by: 'a' });
  const d = new Dog(); d.addTo(new Scene()); d.setGarden(g2);
  Object.assign(d as unknown as Record<string, unknown>, { visible: true, size: 1, hungry: false, night: false });
  let fetched = 0;
  for (const p of ISLET_RING) {
    const at = new Vector3(p.x, -0.75, p.z);
    if (!ballSpotOk(g2, at.x, at.z)) continue;
    d.position.set(1.4, 0, 5.3);
    d.throwBall(at);
    let t = 0, brought = false;
    for (let i = 0; i < 3000 && !brought; i++) { t += 1 / 30; d.update(1 / 30, t); brought = (d as unknown as { mode: string }).mode === 'happy'; }
    assert(brought, `fetched the ball from the islet at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
    fetched++;
  }
  assert(fetched >= 3, 'several islet spots are valid ball targets');
  console.log(`islet fetch: ${fetched} spots fetched over the bridge`);
}
