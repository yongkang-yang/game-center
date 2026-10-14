import assert from 'node:assert/strict';
import { newGarden, join, apply, progress, HOUR, isThirsty, isWet, partnerSummary, GardenError, speciesOf } from '../src/sim';

const t0 = Date.UTC(2026, 9, 14, 8);
const g = newGarden('小岛', { id: 'a', nick: '小松果' }, t0);
join(g, { id: 'b', nick: '小橡树' }, t0 + 1);
assert.throws(() => join(g, { id: 'c', nick: 'x' }, t0), GardenError);
assert.throws(() => apply(g, { op: 'seen' }, 'c', t0), GardenError);

apply(g, { op: 'plant', plot: 0, species: 'tulip', seed: 7 }, 'a', t0);
assert.throws(() => apply(g, { op: 'plant', plot: 0, species: 'rose', seed: 1 }, 'b', t0), GardenError);
const p = g.plots[0]!;
// Not watered: no growth.
assert.equal(progress(p, t0 + 10 * HOUR).t, 0);
assert(isThirsty(p, t0 + 10 * HOUR));
// Water: 24h of growth.
apply(g, { op: 'water', plots: [0] }, 'b', t0 + 10 * HOUR);
assert(isWet(p, t0 + 11 * HOUR));
assert.equal(Math.round(progress(p, t0 + 40 * HOUR).t * 60), 24);
// Watering twice in a row is capped at 30h ahead.
apply(g, { op: 'water', plots: [0] }, 'a', t0 + 11 * HOUR);
assert.equal(p.wateredUntil, t0 + 41 * HOUR);
// Water daily until bloom: tulip needs 60h.
let now = t0 + 41 * HOUR;
for (let d = 0; d < 3; d++) { apply(g, { op: 'water', plots: [0] }, 'a', now); now += 24 * HOUR; }
assert.equal(progress(p, now).stage, 4, 'tulip blooms after ~2.5 days of watering');
assert.equal(speciesOf('sunflower').hours, 96);

apply(g, { op: 'sign', plot: 3, text: '  早安  ', id: 's1' }, 'b', now);
assert.equal(g.signs[0].text, '早安');
assert.match(partnerSummary(g, 'a', t0)!, /小橡树 来过：加入了花园，浇了 1 次水，留了 1 条言/);
apply(g, { op: 'read', ids: ['s1'] }, 'a', now);
assert.deepEqual(g.signs[0].readBy, ['b', 'a']);
apply(g, { op: 'clear', plot: 0 }, 'a', now);
assert.equal(g.plots[0], null);
console.log('garden sim tests passed');
