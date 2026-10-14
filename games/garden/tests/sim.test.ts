import assert from 'node:assert/strict';
import {
  newGarden, join, apply, applyAll, progress, HOUR, isThirsty, isWet, partnerSummary, GardenError, speciesOf, tick, normalize,
  signVisible, PLOTS, ISLET_PRICE, Garden, PROBLEMS, giftReady, dailyGift, dayOf,
} from '../src/sim';

const t0 = Date.UTC(2026, 9, 14, 8);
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
assert.equal(Math.round(progress(p, t0 + 40 * HOUR).t * 60), 24);
apply(g, { op: 'water', plots: [0] }, 'a', t0 + 11 * HOUR);
assert.equal(p.wateredUntil, t0 + 41 * HOUR);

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
assert(progress(lily, t0 + 20 * HOUR).t > 0.1, 'grows again after the fix');

// Harvest: bloom -> petals, back to a bud.
let now = t0 + 41 * HOUR;
for (let d = 0; d < 3; d++) { apply(g, { op: 'water', plots: [0] }, 'a', now); now += 24 * HOUR; }
assert.equal(progress(p, now).stage, 4, 'tulip blooms after ~2.5 days of watering');
const before = g.petals;
apply(g, { op: 'harvest', plots: [0] }, 'b', now);
assert.equal(g.petals, before + speciesOf('tulip').yield);
assert.equal(progress(p, now).stage, 3);
assert.throws(() => apply(g, { op: 'harvest', plots: [0] }, 'b', now), GardenError);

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
