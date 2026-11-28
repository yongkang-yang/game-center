import assert from 'node:assert/strict';
import { apply, newGarden, join, normalize, tick, Garden, HOUR, dayOf } from '../src/sim';
import { projectOf, type ProjectId } from '../src/expansion';
import { store, have } from '../src/materials';
import { FARM } from '../src/islands';
import { fullness, mood, animalState, hensOut, canMilk, hasFarm, farmHas, MAX_MANURE, henNextSpot, henCanStand, henPathClear, coopDoor, FARM_BUILDINGS } from '../src/farm';

const tz = 0, t0 = Date.UTC(2026, 9, 16, 9); // 09:00 garden time
const make = () => { const g = newGarden('农场', { id: 'a', nick: '甲' }, t0, tz); join(g, { id: 'b', nick: '乙' }, t0); return g; };
/** Build a project straight away (the flow itself is tested in expansion.test.ts). */
function build(g: Garden, id: ProjectId, at: number) {
  const p = projectOf(id)!;
  apply(g, { op: 'layStone', project: id }, 'a', at); apply(g, { op: 'layStone', project: id }, 'b', at);

  g.petals += p.petals;
  for (const what of [...Object.keys(p.materials), 'petals']) {
    if (what !== 'petals') store(g.warehouse, what as never, p.materials[what as keyof typeof p.materials]!);
    apply(g, { op: 'deliver', project: id, what: what as never, n: 9999 }, 'a', at);
  }
  const done = at + p.hours * HOUR;
  tick(g, done);
  return done;
}

const g = make();
assert.ok(!hasFarm(g));
assert.throws(() => apply(g, { op: 'feedAnimals', kind: 'hen' }, 'a', t0), /还没有农场/);
let t = build(g, 'farm', t0);
assert.ok(hasFarm(g) && farmHas(g, 'coop') && !farmHas(g, 'pen'));
assert.deepEqual(g.farm.animals.map((a) => a.kind), ['hen', 'hen', 'hen'], 'the farm comes with three hens');
assert.throws(() => apply(g, { op: 'cleanPen' }, 'a', t), /还没有猪圈/);
assert.throws(() => apply(g, { op: 'milk' }, 'a', t), /还没有牛棚/);

// ---- hens: fed hens lay in the grass every morning; the eggs are the same for everyone ----
apply(g, { op: 'feedAnimals', kind: 'hen' }, 'a', t);
assert.throws(() => apply(g, { op: 'feedAnimals', kind: 'hen' }, 'b', t + HOUR), /还饱着/);
assert.equal(g.farm.eggs.length, 0, 'nothing laid on the day they arrive');
const nextMorning = (dayOf(g, t) + 1) * 24 * HOUR + 7 * HOUR;
tick(g, nextMorning);
assert.ok(g.farm.eggs.length >= 3, `fed hens lay at least one egg each (${g.farm.eggs.length})`);
const twin = normalize(JSON.parse(JSON.stringify(g)) as Garden, nextMorning);
assert.deepEqual(twin.farm.eggs, g.farm.eggs, 'the same eggs in the same grass after a round trip');
const egg = g.farm.eggs[0];
apply(g, { op: 'collectEgg', id: egg.id }, 'b', nextMorning);
assert.equal(have(g.warehouse, 'egg'), 1);
assert.throws(() => apply(g, { op: 'collectEgg', id: egg.id }, 'a', nextMorning), /已经被捡走/);
// hungry hens hardly lay; nothing piles up beyond a dozen eggs
for (let d = 2; d < 8; d++) tick(g, (dayOf(g, t) + d) * 24 * HOUR + 7 * HOUR);
assert.ok(g.farm.eggs.length <= 12);
const hen = g.farm.animals[0];
assert.ok(animalState(hen, (dayOf(g, t) + 7) * 24 * HOUR).hungry, 'unfed for days: hungry (and sleepy), never ill');

// ---- night: shoo the hens into the coop ----
const evening = (dayOf(g, t) + 8) * 24 * HOUR + 21 * HOUR;
assert.ok(hensOut(g, evening));
assert.throws(() => apply(g, { op: 'herdHens' }, 'a', evening - 6 * HOUR), /天黑/);
apply(g, { op: 'herdHens' }, 'a', evening);
assert.ok(!hensOut(g, evening + HOUR) && !hensOut(g, evening + 6 * HOUR), 'they stay in until morning (also after midnight)');
assert.throws(() => apply(g, { op: 'herdHens' }, 'b', evening + 4 * HOUR), /已经回窝/);
assert.ok(mood(hen, evening) > 0.5);

// ---- pigs: manure piles up in the pen; cleaning gives fertilizer and a happy roll in the mud ----
t = build(g, 'pigsty', evening + 12 * HOUR);
assert.deepEqual(g.farm.animals.filter((a) => a.kind === 'pig').length, 2);
for (let d = 1; d <= 5; d++) tick(g, (dayOf(g, t) + d) * 24 * HOUR + 8 * HOUR);
assert.equal(g.farm.manure, MAX_MANURE, 'the pen fills up to a limit');
const tc = (dayOf(g, t) + 5) * 24 * HOUR + 9 * HOUR;
const fertBefore = have(g.warehouse, 'fertilizer');
apply(g, { op: 'cleanPen' }, 'b', tc);
assert.equal(have(g.warehouse, 'fertilizer') - fertBefore, MAX_MANURE);
assert.throws(() => apply(g, { op: 'cleanPen' }, 'a', tc), /很干净/);
// fertilizer speeds up a bloom once
apply(g, { op: 'plant', plot: 0, species: 'rose', seed: 1 }, 'a', tc);
apply(g, { op: 'fertilize', plot: 0 }, 'a', tc);
assert.ok(g.plots[0]!.growth >= 10 * 0.25 - 1e-9, 'a quarter of the bloom at once');
assert.throws(() => apply(g, { op: 'fertilize', plot: 0 }, 'b', tc), /施过肥/);

// ---- the cow: milked once a day, more when fed and happy; a glass left for the other one at night ----
t = build(g, 'barn', tc + HOUR);
const cow = g.farm.animals.find((a) => a.kind === 'cow')!;
assert.equal(cow.name, '奶糖');
const tm = (dayOf(g, t) + 1) * 24 * HOUR + 10 * HOUR;
tick(g, tm);
apply(g, { op: 'feedAnimals', kind: 'cow' }, 'a', tm);
for (const who of ['a', 'b', 'a']) apply(g, { op: 'petAnimal', id: cow.id }, who, tm);
assert.ok(mood(cow, tm) >= 0.75 && fullness(cow, tm) > 0.9);
const milk0 = have(g.warehouse, 'milk');
apply(g, { op: 'milk' }, 'b', tm);
assert.equal(have(g.warehouse, 'milk') - milk0, 3, 'a fed, happy cow gives the most milk');
assert.ok(!canMilk(g, tm + HOUR));
assert.throws(() => apply(g, { op: 'milk' }, 'a', tm + HOUR), /今天已经挤过/);
assert.throws(() => apply(g, { op: 'leaveMilk' }, 'a', tm), /晚上/);
const night = tm + 11 * HOUR;
apply(g, { op: 'leaveMilk' }, 'a', night);
assert.equal(g.farm.cup?.by, 'a');
assert.throws(() => apply(g, { op: 'drinkMilk' }, 'a', night), /没有给你留/);
apply(g, { op: 'drinkMilk' }, 'b', night + 2 * HOUR);
assert.equal(g.farm.cup, null);
// produce can be sold for a few petals
const petals = g.petals, eggs = have(g.warehouse, 'egg');
apply(g, { op: 'sell', what: 'egg', n: 99 }, 'a', night);
assert.equal(g.petals - petals, eggs * 2);
assert.throws(() => apply(g, { op: 'sell', what: 'starlight_seed' as never, n: 1 }, 'a', night), /不收/);
assert.ok(g.islands.find((i) => i.id === FARM)!.level === 3);

// free-range hens: by day they wander the whole island (on grass, off the creek, clear of every building) and
// spread out instead of staying in the yard behind the pig pen; after dark the un-herded ones gather at the coop door
{
  const built = ['coop', 'pen', 'barn'] as const;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let x = coopDoor().x, z = coopDoor().z;
  const seen = new Set<string>();
  let crossedAt = -1;
  for (let i = 0; i < 400; i++) {
    const p = henNextSpot(x, z, built, false, rnd);
    assert.ok(henCanStand(p.x, p.z, built) || (p.x === x && p.z === z), `hen stands on open grass (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
    x = p.x; z = p.z; seen.add(`${Math.sign(Math.round(x))},${Math.sign(Math.round(z))}`);
    if (crossedAt < 0 && x < -1.2) crossedAt = i;
  }
  // the coop side is boxed in by the pen and the creek: they still find the lane and the plank bridge soon
  assert.ok(crossedAt >= 0 && crossedAt < 60, `hens cross the creek over the bridge (step ${crossedAt})`);
  assert.ok(seen.size >= 4, `hens reach several parts of the island: ${[...seen].join(' ')}`);
  for (const b of FARM_BUILDINGS) assert.equal(henCanStand(b.x, b.z, built), false, `not inside the ${b.id}`);
  const d = coopDoor();
  // at night every leg is a clear walk (never through the creek or a building) and a few legs reach the coop step
  for (const [sx, sz] of [[-2, 2], [-3, -0.3], [-0.8, -1], [3.7, 0.8]]) {
    let p = { x: sx, z: sz };
    for (let leg = 0; leg < 6 && Math.hypot(p.x - d.x, p.z - d.z) >= 0.8; leg++) {
      const n = henNextSpot(p.x, p.z, built, true, rnd);
      assert.ok(henCanStand(n.x, n.z, built) && henPathClear(p.x, p.z, n.x, n.z, built), `night walk from (${p.x}, ${p.z}) is clear`);
      p = n;
    }
    assert.ok(Math.hypot(p.x - d.x, p.z - d.z) < 0.8, `waits at the coop door at night (from ${sx}, ${sz})`);
  }
  // a hen standing where a building has just been finished steps out instead of freezing
  const out = henNextSpot(-1.2, -2.2, built, false, rnd);
  assert.ok(henCanStand(out.x, out.z, built), 'a hen inside the new barn steps out');
  assert.equal(henCanStand(-2, -0.2, built), false, 'hens keep off the cow');
}

console.log('farm: hens and eggs, night herding, free-range hens, pigs and fertilizer, the cow, milk for the other one and selling passed');
