import assert from 'node:assert/strict';
import {
  newGarden, join, apply, applyAll, progress, HOUR, isThirsty, isWet, partnerSummary, GardenError, SPECIES, speciesOf, tick, normalize,
  signVisible, fishFeedsLeft, fishFeedNeed, PLOTS, ISLET_PRICE, Garden, PROBLEMS, petHealth, petSick, petLonely, petWaiting, PLAY_HEALTH, VET_PRICE, giftReady, dailyGift, dayOf, boardToday, upcomingMemos, nextMilestone,
  bloomsLeftOf, wxz, DEFAULT_PET_BED, PET_DOOR, petWalkable, STARTER_DECOR, treeSpotOk,
} from '../src/sim';

const t0 = Date.UTC(2026, 9, 14, 8);
// Compare every catalogue pair, including the unlocked varieties. Harvest both
// cycles in one batch per round, with a duplicate plot and a delayed pick.
{
  const bed = newGarden('Test', { id: 'a', nick: 'A' }, t0, 120);
  const plots = SPECIES.map((s, i) => {
    for (const other of SPECIES) {
      if (s.hours > other.hours) assert.ok(s.yield > other.yield, `${s.id} should pay more than ${other.id}`);
    }
    assert.ok(Number.isInteger(s.yield) && s.yield > 0 && s.yield <= s.hours);
    // An unlock must out-earn every free seed per wet hour, or buying it is a loss.
    if (s.price > 0) for (const free of SPECIES.filter(o => o.price === 0)) {
      assert.ok(s.yield / s.hours > free.yield / free.hours, `${s.id} should out-earn ${free.id} per hour`);
    }
    if (!bed.species.includes(s.id)) bed.species.push(s.id);
    apply(bed, { op: 'plant', plot: i, species: s.id, seed: i + 1 }, 'a', t0);
    return i;
  });
  const expected = SPECIES.reduce((sum, s) => sum + s.yield, 0);
  for (const round of [1, 2]) {
    const before = bed.petals;
    for (const i of plots) bed.plots[i]!.growth = SPECIES[i].hours;
    apply(bed, { op: 'harvest', plots: [...plots, 0] }, 'a', t0 + round * 24 * HOUR);
    assert.equal(bed.petals - before, expected);
    assert.equal(bed.album.harvested, round * plots.length);
  }
  assert.ok(plots.every(i => !bed.plots[i]));
}

const g = newGarden('小岛', { id: 'a', nick: '小松果' }, t0, 120);
join(g, { id: 'b', nick: '小橡树' }, t0 + 1);
assert.equal(g.plots.length, PLOTS);
assert.throws(() => join(g, { id: 'c', nick: 'x' }, t0), GardenError);
assert.throws(() => apply(g, { op: 'seen' }, 'c', t0), GardenError);

apply(g, { op: 'plant', plot: 0, species: 'tulip', seed: 7 }, 'a', t0);
assert.throws(() => apply(g, { op: 'plant', plot: 0, species: 'rose', seed: 1 }, 'b', t0), GardenError);
assert.throws(() => apply(g, { op: 'plant', plot: 1, species: 'bluerose', seed: 1 }, 'b', t0), /解锁/);
assert.throws(() => apply(g, { op: 'plant', plot: 17, species: 'rose', seed: 1 }, 'b', t0), /开垦/);
const p = g.plots[0]!;
assert.equal(progress(p, t0 + 10 * HOUR).t, 0);
assert(isThirsty(p, t0 + 10 * HOUR));
apply(g, { op: 'water', plots: [0] }, 'b', t0 + 10 * HOUR);
assert(isWet(p, t0 + 11 * HOUR));
assert.equal(progress(p, t0 + 11 * HOUR).t, 0.25); // 1 of the tulip's 4 hours
// one watering lasts a third of the bloom time and can't be stacked while the soil is wet
assert.equal(p.wateredUntil, t0 + 10 * HOUR + (4 / 3) * HOUR);
const wu = p.wateredUntil;
apply(g, { op: 'water', plots: [0] }, 'a', t0 + 10.5 * HOUR);
assert.equal(p.wateredUntil, wu, 'still wet: no extra water');
assert(progress(p, t0 + 30 * HOUR).stage < 4, 'one watering is not enough');
apply(g, { op: 'water', plots: [0] }, 'a', t0 + 11.3 * HOUR);
assert(progress(p, t0 + 30 * HOUR).stage < 4, 'two waterings are not enough');
apply(g, { op: 'water', plots: [0] }, 'b', wu + (4 / 3) * HOUR - 0.1 * HOUR);
assert.equal(progress(p, t0 + 14.01 * HOUR).stage, 4, 'three waterings: the tulip blooms within hours');

// Problems stop growth until fixed.
apply(g, { op: 'plant', plot: 3, species: 'lily', seed: 2 }, 'a', t0);
const lily = g.plots[3]!;
g.problems.push({ id: 'x', kind: 'aphids', target: 3, at: t0 });
apply(g, { op: 'water', plots: [3] }, 'a', t0);
lily.rate = 0; // as tick would set
assert.equal(progress(lily, t0 + 10 * HOUR).t, 0);
const petals = g.petals;
apply(g, { op: 'fix', id: 'x' }, 'b', t0 + 10 * HOUR);
assert.equal(g.petals, petals + 3);
apply(g, { op: 'water', plots: [3] }, 'a', t0 + 10 * HOUR);
assert(progress(lily, t0 + 12 * HOUR).t > 0.1, 'grows again after the fix');

// Harvest: bloom -> petals, back to a bud.
let now = t0 + 41 * HOUR;
for (let d = 0; d < 3; d++) { apply(g, { op: 'water', plots: [0] }, 'a', now); now += 24 * HOUR; }
assert.equal(progress(p, now).stage, 4, 'tulip in bloom');
const before = g.petals;
apply(g, { op: 'harvest', plots: [0] }, 'b', now);
assert.equal(g.petals, before + speciesOf('tulip').yield);
assert.equal(progress(p, now).stage, 0, 'cut back after the harvest');
assert.equal(p.cut, 1);
assert.throws(() => apply(g, { op: 'harvest', plots: [0] }, 'b', now), GardenError);

// Second bloom is the last one: harvesting it removes the plant and frees the plot (wish #91 / BD-331).
for (let d = 0; d < 3; d++) { apply(g, { op: 'water', plots: [0] }, 'a', now); now += 24 * HOUR; }
assert.equal(progress(g.plots[0]!, now).stage, 4, 'the tulip blooms a second time');
const before2 = g.petals;
apply(g, { op: 'harvest', plots: [0] }, 'b', now);
assert.equal(g.petals, before2 + speciesOf('tulip').yield, 'the last bloom still pays out');
assert.equal(g.plots[0], null, 'the spent plant is cleared for replanting');
assert(!g.problems.some((pr) => pr.target === 0 && pr.kind !== 'weeds'), 'its problems go with it');

// Spent-plant cleanup, old saves, mixed batches, starlight exemption and replanting (fresh garden, plants built ripe).
{
  const h = newGarden('小岛', { id: 'a', nick: '小松果' }, t0, 120);
  join(h, { id: 'b', nick: '小橡树' }, t0 + 1);
  h.species.push('tulip', 'daisy');
  const at = t0 + 100 * HOUR;
  const ripe = (species: 'tulip' | 'daisy' | 'starlight', cut?: number) => ({
    species, seed: 1, plantedAt: t0, plantedBy: 'a', growth: speciesOf(species).hours, updatedAt: at, wateredUntil: at + 24 * HOUR, ...(cut === undefined ? {} : { cut }),
  });
  const ripeLastLog = () => h.log[h.log.length - 1]!;

  // Problems on the plot go with the plant, weeds stay (same as 'clear'); other plots' problems are untouched.
  h.plots[0] = ripe('tulip', 1);
  h.plots[1] = ripe('tulip', 0);
  h.problems.push({ id: 'aphids-t', kind: 'aphids', target: 0, at: at }, { id: 'weeds-t', kind: 'weeds', target: 0, at: at }, { id: 'aphids-o', kind: 'aphids', target: 1, at: at });
  apply(h, { op: 'harvest', plots: [0] }, 'a', at);
  assert.equal(h.plots[0], null, 'last bloom clears the plot');
  assert(!h.problems.some((pr) => pr.id === 'aphids-t'), 'aphids on the removed plant are cleared');
  assert(h.problems.some((pr) => pr.id === 'weeds-t'), 'weeds on the plot are kept');
  assert(h.problems.some((pr) => pr.id === 'aphids-o'), 'problems on other plots are kept');
  assert.equal(ripeLastLog().what, `1:${speciesOf('tulip').yield}:1`, 'log records the spent plant');

  // Mixed batch: one last bloom (cut 1) and one first bloom (cut 0) in the same harvest.
  h.plots[0] = ripe('daisy', 1);
  h.plots[1] = ripe('tulip', 0);
  apply(h, { op: 'harvest', plots: [0, 1] }, 'a', at);
  assert.equal(h.plots[0], null, 'last bloom in the batch is removed');
  assert(h.plots[1] && h.plots[1]!.cut === 1, 'first bloom in the batch is cut back, not removed');
  assert.equal(progress(h.plots[1]!, at).stage, 0, 'and starts over as a clump');
  assert.equal(ripeLastLog().what, `2:${speciesOf('daisy').yield + speciesOf('tulip').yield}:1`);

  // Old saves: plants already harvested 2 or 3 times are removed on their next harvest (no 0 or negative blooms left).
  for (const cut of [2, 3]) {
    h.plots[0] = ripe('tulip', cut);
    apply(h, { op: 'harvest', plots: [0] }, 'a', at);
    assert.equal(h.plots[0], null, `old save with cut=${cut} is removed on the next harvest`);
  }
  assert.equal(bloomsLeftOf(ripe('tulip', 3)), 0, 'blooms left never goes negative');
  assert.equal(bloomsLeftOf(ripe('tulip', 0)), 2);
  assert.equal(bloomsLeftOf(ripe('tulip', 1)), 1);

  // The starlight story flower is exempt from the cap, however often it is harvested.
  for (let k = 0; k < 4; k++) {
    h.plots[0] = h.plots[0] ?? ripe('starlight', 0);
    h.plots[0]!.growth = speciesOf('starlight').hours; h.plots[0]!.wateredUntil = at + 24 * HOUR; h.plots[0]!.updatedAt = at;
    apply(h, { op: 'harvest', plots: [0] }, 'a', at);
    assert(h.plots[0], `starlight survives harvest #${k + 1}`);
  }
  assert.equal(h.plots[0]!.cut, 4);
  assert.equal(bloomsLeftOf(h.plots[0]!), Infinity);
  h.plots[0] = ripe('starlight', 5);
  apply(h, { op: 'harvest', plots: [0] }, 'a', at);
  assert(h.plots[0], 'starlight with a high cut count is still kept');

  // Replant after removal.
  h.plots[2] = ripe('tulip', 1);
  apply(h, { op: 'harvest', plots: [2] }, 'a', at);
  assert.equal(h.plots[2], null);
  apply(h, { op: 'plant', plot: 2, species: 'daisy', seed: 3 }, 'b', at);
  assert.equal(h.plots[2]!.species, 'daisy', 'the freed plot can be replanted');
  assert.equal(h.plots[2]!.cut, undefined, 'a replanted plant starts with a fresh bloom count');
}

// An unpicked bloom never withers: a fresh plant stays in bloom indefinitely.
apply(g, { op: 'plant', plot: 0, species: 'daisy', seed: 9 }, 'a', now);
for (let d = 0; d < 3; d++) { apply(g, { op: 'water', plots: [0] }, 'a', now); now += 24 * HOUR; }
assert.equal(progress(g.plots[0]!, now).stage, 4, 'daisy in bloom');
assert.equal(progress(g.plots[0]!, now + 30 * 24 * HOUR).stage, 4, 'still in bloom a month later');

// Shop: unlock, fish, decor, islet.
g.petals = 500;
apply(g, { op: 'unlock', species: 'bluerose' }, 'a', now);
apply(g, { op: 'plant', plot: 1, species: 'bluerose', seed: 3 }, 'a', now);
apply(g, { op: 'buyFish', kind: 'kohaku', id: 'k1' }, 'a', now);
assert.equal(g.fish.length, 3);
apply(g, { op: 'buyDecor', kind: 'bench' }, 'b', now);
assert.throws(() => apply(g, { op: 'place', id: 'd1', kind: 'bench', x: 0, z: 0.7, rot: 0 }, 'b', now), /放不下/);
apply(g, { op: 'place', id: 'd1', kind: 'bench', x: 5.5, z: 1.5, rot: 0.5 }, 'b', now);
assert.equal(g.inventory.bench, 0);
apply(g, { op: 'pickup', id: 'd1' }, 'a', now);
assert.equal(g.inventory.bench, 1);
apply(g, { op: 'expand' }, 'a', now);
assert.equal(g.petals, 500 - 60 - 40 - 20 - ISLET_PRICE);
apply(g, { op: 'plant', plot: 17, species: 'rose', seed: 1 }, 'b', now);

// Feeding.
assert.throws(() => apply(g, { op: 'feed' }, 'a', g.fedUntil - 13 * HOUR + 1 - 0), GardenError);
apply(g, { op: 'feed' }, 'a', g.fedUntil + HOUR);

// Signs disappear from the map once both have read them; notes are found by the other person.
apply(g, { op: 'sign', plot: 3, text: '  早安  ', id: 's1' }, 'b', now);
const sign = g.signs.find((s) => s.id === 's1')!;
assert(signVisible(g, sign));
apply(g, { op: 'read', ids: ['s1'] }, 'a', now);
assert(!signVisible(g, sign));
apply(g, { op: 'hide', id: 'n1', spot: 'tree', text: '找到我啦', hint: '高高的绿色' }, 'a', now);
assert.throws(() => apply(g, { op: 'hide', id: 'n2', spot: 'tree', text: 'x', hint: '' }, 'b', now), /已经藏/);
assert.throws(() => apply(g, { op: 'find', id: 'n1' }, 'a', now), /自己/);
apply(g, { op: 'find', id: 'n1' }, 'b', now);
assert.equal(g.notes[0].foundBy, 'b');

assert.match(partnerSummary(g, 'a', t0)!, /小橡树 来过：加入了花园/);

// Events: deterministic, bounded, and they happen.
const mk = () => { const x = newGarden('e', { id: 'a', nick: 'a' }, t0, 60); join(x, { id: 'b', nick: 'b' }, t0); for (let i = 0; i < 8; i++) apply(x, { op: 'plant', plot: i, species: 'rose', seed: i }, 'a', t0); return x; };
const e1 = mk(), e2 = mk();
for (let d = 1; d <= 20; d++) { const t = t0 + d * 24 * HOUR; applyAll(e1, [{ op: 'water', plots: [0, 1, 2, 3, 4, 5, 6, 7] }], 'a', t); applyAll(e2, [{ op: 'water', plots: [0, 1, 2, 3, 4, 5, 6, 7] }], 'a', t); }
assert.deepEqual(JSON.stringify(e1.problems), JSON.stringify(e2.problems), 'same garden, same events');
assert(e1.problems.length <= 4);
const kinds = new Set([...e1.happenings.map((h) => h.kind)]);
console.log('20 days: open problems', e1.problems.map((x) => PROBLEMS[x.kind].name).join(','), '| recent happenings', [...kinds].join(','), '| bloomed', JSON.stringify(e1.album.bloomed));
// Old saves get the new fields.
const old = { v: 1, name: 'x', createdAt: t0, members: [{ id: 'a', nick: 'a', joinedAt: t0, lastSeen: t0 }], plots: Array(16).fill(null), signs: [], log: [] } as unknown as Garden;
normalize(old, t0 + 5 * 24 * HOUR); tick(old, t0 + 5 * 24 * HOUR);
assert.equal(old.plots.length, PLOTS); assert.equal(old.fish.length, 2);
// Daily surprise: once per person per local day, same gift on client and server.
{
  const d = newGarden('d', { id: 'a', nick: 'a' }, t0, 120); join(d, { id: 'b', nick: 'b' }, t0);
  assert(giftReady(d, 'a', t0));
  const want = dailyGift(d, 'a', dayOf(d, t0));
  const before = d.petals;
  apply(d, { op: 'daily' }, 'a', t0);
  assert.equal(d.petals, before + want.petals);
  assert(!giftReady(d, 'a', t0) && giftReady(d, 'b', t0));
  assert.throws(() => apply(d, { op: 'daily' }, 'a', t0 + HOUR), /拆过/);
  assert(giftReady(d, 'a', t0 + 24 * HOUR));
  assert.deepEqual(dailyGift(d, 'a', 99), dailyGift(d, 'a', 99));
}
console.log('garden sim tests passed');

// Petting and playing: unlimited, but only the first few a day count.
{
  const d = newGarden('狗', { id: 'a', nick: 'A' }, t0, 0);
  apply(d, { op: 'adopt', name: '豆豆' }, 'a', t0);
  const p0 = d.petals, a0 = d.pet!.affection;
  for (let k = 0; k < 6; k++) apply(d, { op: 'petPet' }, 'a', t0 + k * 1000);
  assert.equal(d.petals, p0 + 2, 'only the first pat of the day gives petals');
  assert.equal(d.pet!.affection, a0 + 9, 'only three pats a day raise affection');
  apply(d, { op: 'petPet' }, 'a', t0 + 24 * HOUR);
  assert.equal(d.petals, p0 + 4, 'a new day counts again');
  for (let k = 0; k < 4; k++) apply(d, { op: 'ball' }, 'a', t0 + k * 1000);
  assert.equal(d.pet!.affection, a0 + 9 + 3 + 10);
}

// Dog food: each member gives one meal a local day; better meals cost petals; treats come from the shop.
{
  const d = newGarden('饭', { id: 'a', nick: 'A' }, t0, 0);
  join(d, { id: 'b', nick: 'B' }, t0);
  apply(d, { op: 'adopt', name: '豆豆' }, 'a', t0);
  d.petals = 20;
  const a0 = d.pet!.affection;
  apply(d, { op: 'feedPet', food: 'salmon' }, 'a', t0);
  assert.equal(d.petals, 15);
  assert.equal(d.pet!.affection, a0 + 5);
  assert.deepEqual(d.pet!.meal, { food: 'salmon', by: 'a', at: t0 });
  assert.throws(() => apply(d, { op: 'feedPet' }, 'a', t0 + HOUR), /今天已经喂过/);
  apply(d, { op: 'feedPet' }, 'b', t0 + HOUR); // the other one can always feed too
  assert.equal(d.pet!.fedUntil, t0 + HOUR + 36 * HOUR, 'never more than 36 h ahead');
  apply(d, { op: 'feedPet' }, 'a', t0 + 24 * HOUR); // a new day
  assert.throws(() => apply(d, { op: 'feedPet', food: 'chocolate' as never }, 'b', t0 + 24 * HOUR), /没有这种/);
  // treats: bought first, then given (two a day each)
  assert.throws(() => apply(d, { op: 'feedPet', food: 'cheese' }, 'a', t0), /去商店买/);
  assert.throws(() => apply(d, { op: 'buyTreat', food: 'kibble' }, 'a', t0), /没有这种零食/);
  for (let k = 0; k < 3; k++) apply(d, { op: 'buyTreat', food: 'biscuit' }, 'a', t0);
  assert.equal(d.petals, 12);
  assert.equal(d.pet!.pantry!.biscuit, 3);
  const a1 = d.pet!.affection;
  apply(d, { op: 'feedPet', food: 'biscuit' }, 'a', t0);
  apply(d, { op: 'feedPet', food: 'biscuit' }, 'a', t0);
  assert.throws(() => apply(d, { op: 'feedPet', food: 'biscuit' }, 'a', t0), /零食够多/);
  apply(d, { op: 'feedPet', food: 'biscuit' }, 'b', t0);
  assert.equal(d.pet!.pantry!.biscuit, 0);
  assert.equal(d.pet!.affection, a1 + 3);
  assert.equal(d.pet!.meal!.food, 'kibble', 'treats are not meals');
  d.petals = 1;
  assert.throws(() => apply(d, { op: 'feedPet', food: 'beef' }, 'b', t0 + 24 * HOUR), /花瓣不够/);
  assert.equal(d.pet!.meals!.b[1], 1, 'a refused meal is not counted');
}

// Dog health: fitness only rises; idle days may bring a cold that passes by itself or at the vet. No penalties.
{
  const mk = () => { const d = newGarden('康', { id: 'a', nick: 'A' }, t0, 0); apply(d, { op: 'adopt', name: '豆豆' }, 'a', t0); return d; };
  const d = mk();
  const h0 = petHealth(d.pet!), love0 = d.pet!.affection;
  apply(d, { op: 'ball' }, 'a', t0);
  apply(d, { op: 'ball' }, 'a', t0);
  apply(d, { op: 'ball' }, 'a', t0);
  assert.equal(petHealth(d.pet!), h0 + 2 * PLAY_HEALTH, 'only counted games build fitness');
  // a month of nobody playing or patting: fitness and affection never drop, colds come and go
  let colds = 0, last = 0;
  for (let day = 1; day <= 30; day++) {
    const t = t0 + day * 24 * HOUR;
    tick(d, t);
    if ((d.pet!.sickUntil ?? 0) !== last) { colds++; last = d.pet!.sickUntil!; assert(last - t <= 48 * HOUR, 'a cold lasts two days'); }
    assert.equal(petHealth(d.pet!), h0 + 2 * PLAY_HEALTH);
    assert(d.pet!.affection >= love0);
  }
  assert(colds >= 1, 'an idle unfit dog catches the odd cold');
  assert(petLonely(d.pet!, t0 + 30 * HOUR * 24) && !petLonely(d.pet!, t0 + HOUR), 'sulks after a day and a half without a pat');
  // the vet cures a cold at once; a cold dog can't play
  const sick = mk();
  sick.pet!.sickUntil = t0 + 10 * HOUR;
  assert.throws(() => apply(sick, { op: 'ball' }, 'a', t0), /感冒/);
  sick.petals = VET_PRICE;
  apply(sick, { op: 'vetPet' }, 'a', t0);
  assert.equal(sick.petals, 0);
  assert(!petSick(sick.pet!, t0));
  assert.throws(() => apply(sick, { op: 'vetPet' }, 'a', t0), /不用看医生/);
  apply(sick, { op: 'ball' }, 'a', t0);
  // a dog that plays every day never catches a cold
  const fit = mk();
  for (let day = 0; day < 60; day++) {
    applyAll(fit, [{ op: 'feedPet' }, { op: 'ball' }], 'a', t0 + day * 24 * HOUR + 2 * HOUR);
    assert(!petSick(fit.pet!, t0 + day * 24 * HOUR + 3 * HOUR));
  }
  assert.equal(petHealth(fit.pet!), 100);
}

// Commute: each member's own times and time zone; the dog waits at the door around them.
{
  const d = newGarden('门', { id: 'a', nick: 'A' }, t0, 0);
  join(d, { id: 'b', nick: 'B' }, t0);
  apply(d, { op: 'adopt', name: '豆豆' }, 'a', t0);
  const m0 = Date.UTC(2026, 9, 12); // a Monday, 00:00 UTC; B lives at UTC+8
  assert.equal(new Date(m0).getUTCDay(), 1);
  apply(d, { op: 'setCommute', leave: 8 * 60 + 30, back: 18 * 60, days: [1, 2, 3, 4, 5], tz: 480 }, 'b', t0);
  const at = (day: number, h: number, m = 0) => m0 + day * 24 * HOUR + (h - 8) * HOUR + m * 60_000; // B's local time
  assert.deepEqual(petWaiting(d, at(0, 8, 20)), { who: 'b', kind: 'leave' });
  assert.equal(petWaiting(d, at(0, 8, 50)), null);
  assert.deepEqual(petWaiting(d, at(0, 18, 30)), { who: 'b', kind: 'back' });
  assert.equal(petWaiting(d, at(0, 19, 0)), null);
  assert.equal(petWaiting(d, at(5, 18, 0)), null, 'not on Saturday');
  // a window across midnight counts for the day it starts on
  apply(d, { op: 'setCommute', leave: null, back: 23 * 60 + 50, days: [5], tz: 480 }, 'b', t0);
  assert.deepEqual(petWaiting(d, at(5, 0, 20)), { who: 'b', kind: 'back' }, 'Friday 23:50 → still waiting just after midnight');
  assert.equal(petWaiting(d, at(6, 0, 20)), null, 'Saturday night is not a workday');
  assert.throws(() => apply(d, { op: 'setCommute', leave: 2000, back: null, days: [1], tz: 0 }, 'a', t0), /时间不对/);
  assert.throws(() => apply(d, { op: 'setCommute', leave: 600, back: null, days: [], tz: 0 }, 'a', t0), /至少选一天/);
  apply(d, { op: 'setCommute', leave: null, back: null, days: [], tz: 0 }, 'b', t0);
  assert.equal(d.pet!.commute!.b, undefined);
}

// Trees: bought as saplings, planted on the grass, grow over days, shaken once a day each.
{
  const d = newGarden('树', { id: 'a', nick: 'A' }, t0, 0);
  join(d, { id: 'b', nick: 'B' }, t0);
  d.petals = 300;
  apply(d, { op: 'buyTree', kind: 'sakura' }, 'a', t0);
  assert.equal(d.saplings.sakura, 1);
  assert.throws(() => apply(d, { op: 'plantTree', id: 't1', kind: 'sakura', x: 0, z: 0.7 }, 'a', t0), /种不下/);
  apply(d, { op: 'plantTree', id: 't1', kind: 'sakura', x: 5.4, z: 1.6 }, 'a', t0);
  assert.equal(d.saplings.sakura, 0);
  assert.throws(() => apply(d, { op: 'shakeTree', id: 't1' }, 'a', t0 + 24 * HOUR), /还小/);
  const grown = t0 + 7 * 24 * HOUR, p0 = d.petals;
  apply(d, { op: 'shakeTree', id: 't1' }, 'a', grown);
  assert(d.petals >= p0 + 3 && d.petals <= p0 + 6);
  assert.throws(() => apply(d, { op: 'shakeTree', id: 't1' }, 'a', grown + HOUR), /摇过/);
  apply(d, { op: 'shakeTree', id: 't1' }, 'b', grown + HOUR);
  apply(d, { op: 'buyDecor', kind: 'bench' }, 'a', grown);
  assert.throws(() => apply(d, { op: 'place', id: 'b1', kind: 'bench', x: 5.6, z: 1.9, rot: 0 }, 'a', grown), /树/);
  apply(d, { op: 'moveTree', id: 't1' }, 'a', grown);
  assert.equal(d.trees.length, 0);
  assert.equal(d.saplings.sakura, 1);
}

// #34: the lawn by the front door takes trees even with the dog's bed there; the trunk still keeps clear of the dog's things.
{
  const d = newGarden('门口', { id: 'a', nick: 'A' }, t0, 0);
  join(d, { id: 'b', nick: 'B' }, t0);
  apply(d, { op: 'adopt', name: '豆豆' }, 'a', t0);
  d.saplings = { sakura: 3, maple: 1 };
  apply(d, { op: 'plantTree', id: 'door', kind: 'sakura', x: -5.8, z: 1.8 }, 'a', t0); // in front of the porch
  apply(d, { op: 'plantTree', id: 'side', kind: 'sakura', x: -4.8, z: 0.3 }, 'a', t0); // beside the dog's bed (the wheelbarrow takes the rim side)
  apply(d, { op: 'plantTree', id: 'rim', kind: 'maple', x: 7.4, z: 0.5 }, 'a', t0); // open grass toward the edge
  const bed = wxz(d.pet!.bed ?? DEFAULT_PET_BED);
  assert.throws(() => apply(d, { op: 'plantTree', id: 'bed', kind: 'sakura', x: bed.x + 0.5, z: bed.z }, 'a', t0), /种不下/);
  assert.throws(() => apply(d, { op: 'plantTree', id: 'door2', kind: 'sakura', x: PET_DOOR.x, z: PET_DOOR.z + 0.3 }, 'a', t0), /种不下/);
  assert(petWalkable(d, bed.x, bed.z) && petWalkable(d, PET_DOOR.x, PET_DOOR.z), 'the dog still reaches its bed and the door');
}

// The wheelbarrow, barrel and watering can are ordinary decorations: a new garden has them where they always
// stood, they can be put away, and trees keep the usual distance from them.
{
  const d = newGarden('推车', { id: 'a', nick: 'A' }, t0, 0);
  assert.deepEqual(d.decor.map((x) => x.kind).sort(), STARTER_DECOR.map((x) => x.kind).sort(), 'all three stand on the lawn');
  const cart = d.decor.find((x) => x.kind === 'wheelbarrow')!;
  assert.equal(cart.by, '', 'nobody placed them');
  assert(!treeSpotOk(d, -7.3, 1.3), 'no trunk on the wheelbarrow');
  apply(d, { op: 'pickup', id: cart.id }, 'a', t0);
  assert.equal(d.inventory.wheelbarrow, 1, 'it goes to the decoration storage');
  assert(treeSpotOk(d, -7.3, 1.3), 'and the spot is free again');
  normalize(d, t0 + HOUR);
  assert(!d.decor.some((x) => x.kind === 'wheelbarrow') && d.inventory.wheelbarrow === 1, 'placed only once: a put-away piece stays put away');
}
// An older save: a tree already stands where the wheelbarrow was, so the wheelbarrow goes to storage instead.
{
  const old = newGarden('旧', { id: 'a', nick: 'A' }, t0, 0) as Garden & { starterDecor?: number };
  old.decor = []; old.inventory = { pot: 1 }; delete old.starterDecor;
  old.trees.push({ id: 'cart-sakura', kind: 'sakura', island: 'home', x: -7.3, z: 1.3, plantedAt: t0, by: 'a', waterings: 0, shaken: {} } as never);
  normalize(old, t0);
  assert(!old.decor.some((x) => x.kind === 'wheelbarrow'), 'no wheelbarrow inside the tree');
  assert.equal(old.inventory.wheelbarrow, 1);
  assert(old.decor.some((x) => x.kind === 'barrel') && old.decor.some((x) => x.kind === 'can'), 'the free ones are placed');
}

// Old saves: sakura in a bed (or just unlocked) becomes a sapling.
{
  const d = newGarden('旧', { id: 'a', nick: 'A' }, t0, 0) as Garden;
  (d.species as string[]).push('sakura');
  d.plots[2] = { species: 'sakura', seed: 1, plantedAt: t0, plantedBy: 'a', growth: 10, updatedAt: t0, wateredUntil: t0 };
  normalize(d, t0);
  assert.equal(d.plots[2], null);
  assert.equal(d.saplings.sakura, 1);
  assert(!d.species.includes('sakura'));
  normalize(d, t0);
  assert.equal(d.saplings.sakura, 1, 'migrates only once');
}
console.log('pacing, pets and trees tests passed');

// Garden settings: rename, nickname, avatar — members only, validated.
{
  const d = newGarden('旧名', { id: 'a', nick: 'A' }, t0, 0);
  apply(d, { op: 'rename', name: '  鱼和康的岛  ' }, 'a', t0);
  assert.equal(d.name, '鱼和康的岛');
  assert.throws(() => apply(d, { op: 'rename', name: '   ' }, 'a', t0), /不能是空/);
  assert.throws(() => apply(d, { op: 'rename', name: '一'.repeat(21) }, 'a', t0), /20/);
  assert.throws(() => apply(d, { op: 'rename', name: 'x' }, 'z', t0), /主人/);
  apply(d, { op: 'nick', nick: '康宝' }, 'a', t0);
  assert.equal(d.members[0].nick, '康宝');
  assert.throws(() => apply(d, { op: 'nick', nick: '' }, 'a', t0), /不能是空/);
  apply(d, { op: 'avatar', avatar: 'g3' }, 'a', t0);
  assert.equal(d.members[0].avatar, 'g3');
  assert.throws(() => apply(d, { op: 'avatar', avatar: 'zz' }, 'a', t0), /头像/);
}
console.log('settings tests passed');

// Blackboard: days together, birthdays and anniversaries (in the garden's time zone).
{
  const d = newGarden('板', { id: 'a', nick: 'A' }, t0, 120); // UTC+2
  apply(d, { op: 'setMemos', memos: [
    { id: '1', title: '在一起', date: '2025-08-11', kind: 'together' },
    { id: '2', title: '初见', date: '2024-11-16', kind: 'day' },
    { id: '3', title: '康宝生日', date: '1996-08-23', kind: 'birthday' },
    { id: '4', title: '鱼宝生日', date: '1989-12-07', kind: 'birthday' },
  ] }, 'a', t0);
  const at = (iso: string) => Date.parse(iso);
  // 2026-10-14 10:00 local -> day 430 together (Aug 11 2025 is day 1)
  let b = boardToday(d, at('2026-10-14T08:00:00Z'));
  assert.equal(b.together, 430); assert.equal(b.big, '第 430 天'); assert.equal(b.small, '在一起'); assert(!b.fireworks); assert.equal(b.theme, 'plain');
  b = boardToday(d, at('2025-08-11T10:00:00Z'));
  assert.equal(b.together, 1); assert(b.fireworks); assert.equal(b.big, '第 1 天'); assert.equal(b.sub, '在一起的第一天');
  b = boardToday(d, at('2026-08-11T10:00:00Z')); assert.equal(b.big, '第 366 天'); assert.equal(b.sub, '在一起 1 周年'); assert.equal(b.theme, 'anniversary');
  b = boardToday(d, at('2026-11-16T10:00:00Z')); assert.equal(b.big, `第 ${b.together} 天`); assert.equal(b.sub, '初见 2 周年');
  b = boardToday(d, at('2026-08-23T10:00:00Z')); assert.equal(b.big, `第 ${b.together} 天`); assert.equal(b.sub, '康宝生日快乐 · 今天处暑'); assert(!/岁/.test(b.big + b.sub + b.small), 'no ages'); assert(b.fireworks); assert.equal(b.theme, 'birthday');
  b = boardToday(d, at('2026-12-07T10:00:00Z')); assert.equal(b.big, '第 484 天'); assert.equal(b.sub, '鱼宝生日快乐 · 今天大雪');
  // Construction on the same day does not mask day-count milestones.
  d.expansion.built.push(
    { project: 'farm', at: at('2025-11-18T09:00:00Z'), by: ['a'], names: ['A'] },
    { project: 'runway_3', at: at('2027-01-12T09:00:00Z'), by: ['a'], names: ['A'] },
  );
  // round and sweet day counts: day 100 = 2025-11-18, day 520 = 2027-01-12, 521, 1314 = 2029-03-16
  b = boardToday(d, at('2025-11-18T10:00:00Z')); assert.equal(b.big, '第 100 天'); assert.equal(b.theme, 'hundred'); assert(b.fireworks);
  b = boardToday(d, at('2027-01-12T10:00:00Z')); assert.equal(b.big, '第 520 天'); assert.equal(b.small, '我爱你'); assert.equal(b.theme, 'romance');
  assert.equal(boardToday(d, at('2027-01-13T10:00:00Z')).small, '我愿意');
  assert.equal(boardToday(d, at('2029-03-16T10:00:00Z')).small, '一生一世');
  assert.deepEqual(nextMilestone(430), { day: 500, label: '满 500 天啦', inDays: 70 });
  // local midnight: 23:30 UTC on Dec 6 is already Dec 7 in UTC+2
  assert(boardToday(d, at('2026-12-06T23:30:00Z')).fireworks);
  assert(!boardToday(d, at('2026-12-06T21:30:00Z')).fireworks);
  // across the year end
  assert.equal(boardToday(d, at('2026-12-31T12:00:00Z')).together! + 1, boardToday(d, at('2027-01-01T12:00:00Z')).together);
  // leap-day birthdays show on Feb 28 in other years
  apply(d, { op: 'setMemos', memos: [{ id: 'x', title: '闰年宝宝', date: '2000-02-29', kind: 'birthday' }] }, 'a', t0);
  assert(boardToday(d, at('2027-02-28T12:00:00Z')).fireworks);
  assert.throws(() => apply(d, { op: 'setMemos', memos: [{ id: 'y', title: 'x', date: '2026-02-30', kind: 'day' }] }, 'a', t0), /日期/);
  assert.throws(() => apply(d, { op: 'setMemos', memos: [{ id: 'y', title: 'x', date: '2026-02-03', kind: 'together' }, { id: 'z', title: 'y', date: '2026-02-04', kind: 'together' }] }, 'a', t0), /只能有一个/);
  assert.equal(upcomingMemos(d, at('2026-10-14T08:00:00Z'))[0].title, '闰年宝宝');
}
console.log('blackboard tests passed');

// ---------- chalk drawings ----------
{
  const { newGarden: ng, applyAll: aa, MAX_CHALK_STROKES: MS } = await import('../src/sim');
  const g = ng('t', { id: 'a', nick: 'A' }, 1_000, 0);
  if (g.chalk !== null) throw new Error('fresh garden has no chalk');
  aa(g, [{ op: 'chalk', strokes: [{ c: 2, w: 1, p: [10, 10, 600, -5, 30.6, 40] }, { c: 99, w: -3, p: [5] }] }], 'a', 2_000);
  const st = g.chalk!.strokes;
  if (st.length !== 1 || st[0].c !== 2 || st[0].w !== 1 || st[0].p.join() !== '10,10,512,0,31,40') throw new Error('chalk strokes clamped and cleaned: ' + JSON.stringify(st));
  if (g.chalk!.by !== 'a' || g.chalk!.at !== 2_000) throw new Error('chalk records who and when');
  let threw = false;
  try { aa(g, [{ op: 'chalk', strokes: Array.from({ length: MS + 1 }, () => ({ c: 0, w: 0, p: [1, 1] })) }], 'a', 3_000); } catch { threw = true; }
  if (!threw) throw new Error('too many strokes rejected');
  aa(g, [{ op: 'chalk', strokes: [] }], 'a', 4_000);
  if (g.chalk !== null) throw new Error('clearing the board');
  console.log('chalk tests passed');
}

// ---------- the dog can cross the bridge to the islet ----------
{
  const s = await import('../src/sim');
  const g = s.newGarden('t', { id: 'a', nick: 'A' }, 1_000, 0);
  const mid = s.BRIDGE_PATH[5];
  assert(s.petWalkable(g, mid.x, mid.z), 'bridge deck is walkable');
  assert(!s.petWalkable(g, mid.x + 0.6, mid.z - 0.6), 'beside the bridge is the sea');
  const ring = s.ISLET_RING[0];
  assert(s.petWalkable(g, ring.x, ring.z), 'islet grass ring is walkable');
  assert(!s.petWalkable(g, s.ISLET_AT.x, s.ISLET_AT.z), 'not over the islet beds');
  assert(!s.petPathClear(g, { x: 5, z: 4 }, ring), 'no straight line over the sea');
  const bridgeEdge = { x: 6.886, z: 3.821 }, homeGrass = { x: 1.4, z: 5.3 };
  assert(s.petWalkable(g, bridgeEdge.x, bridgeEdge.z) && s.petWalkable(g, homeGrass.x, homeGrass.z));
  assert(!s.petPathClear(g, bridgeEdge, homeGrass), 'reject a shortcut across the narrow gap beside the main-island bridgehead');
  for (let i = 0; i < s.BRIDGE_PATH.length - 1; i++) assert(s.petPathClear(g, s.BRIDGE_PATH[i], s.BRIDGE_PATH[i + 1]), `bridge step ${i}`);
  assert(s.ballSpotOk(g, ring.x, ring.z), 'a ball can land on the islet');
  assert(!s.petBedSpotOk(g, ring.x, ring.z), 'the bed stays on the main island');
  assert(s.petGround(ring.x, ring.z) < -0.5 && Math.abs(s.petGround(0, -5)) < 1e-9, 'ground heights');
  console.log('islet dog tests passed');
}

// #35: a fish feed lasts 12 h and each of you can feed once a local day.
{
  const d = newGarden('池塘', { id: 'a', nick: '小松果' }, t0, 120); // local time is t0 + 2 h, i.e. 10:00
  join(d, { id: 'b', nick: '小橡树' }, t0 + 1);
  d.fedUntil = t0 - 1;
  assert.equal(fishFeedNeed(d, 'a', t0), true);
  apply(d, { op: 'feed' }, 'a', t0);
  assert.equal(fishFeedNeed(d, 'a', t0 + 12 * HOUR + 1), false, 'no nudge once you have fed today');
  assert.equal(fishFeedNeed(d, 'b', t0 + 12 * HOUR), false, 'no nudge until the fish are hungry');
  assert.equal(fishFeedNeed(d, 'b', t0 + 12 * HOUR + 1), true);
  assert.equal(d.fedUntil, t0 + 12 * HOUR, 'one feed fills the fish for 12 h');
  assert.equal(fishFeedsLeft(d, 'a', t0), 0);
  assert.equal(fishFeedsLeft(d, 'b', t0), 1);
  assert.throws(() => apply(d, { op: 'feed' }, 'a', t0 + HOUR), /今天已经喂过/);
  apply(d, { op: 'feed' }, 'b', t0 + HOUR);
  assert.equal(d.fedUntil, t0 + 24 * HOUR, 'both feeds together cover the whole day');
  assert.equal(fishFeedNeed(d, 'a', t0 + 10 * HOUR), false, 'both have fed today');
  assert.throws(() => apply(d, { op: 'feed' }, 'b', t0 + 2 * HOUR), GardenError);
  // Local midnight is t0 + 14 h: a new day, so each of you can feed again.
  assert.throws(() => apply(d, { op: 'feed' }, 'a', t0 + 13 * HOUR), /今天已经喂过/);
  assert.equal(fishFeedsLeft(d, 'a', t0 + 15 * HOUR), 1);
  assert.equal(fishFeedNeed(d, 'a', t0 + 24 * HOUR + 1), true, 'the next day, the nudge comes back');
  apply(d, { op: 'feed' }, 'a', t0 + 15 * HOUR);
  assert.equal(d.fedUntil, t0 + 36 * HOUR);
  assert.throws(() => apply(d, { op: 'feed' }, 'b', t0 + 16 * HOUR), /饱着/, 'never more than 24 h ahead');
  console.log('fish feeding tests passed');
}
