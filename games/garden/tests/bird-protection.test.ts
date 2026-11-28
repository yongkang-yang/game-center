import assert from 'node:assert/strict';
import { apply, applyAll, newGarden, normalize, HOUR, GardenError, birdGuard, settleBirds, BIRD_FEED_HOURS, progress } from '../src/sim';
import { applyStoryRequest } from '../../../lib/garden-stories';

const now = Date.UTC(2026, 9, 17, 12), who = 'a';
const make = () => { const g = newGarden('pets', { id: who, nick: 'A' }, now); g.loc = null; return g; };
const seed = (g: ReturnType<typeof make>, plot = 0) => apply(g, { op: 'plant', plot, species: 'tulip', seed: 42 }, who, now);
const bird = (g: ReturnType<typeof make>, at = now, target = 0) => { g.problems.push({ id: `bird-${target}`, kind: 'bird', target, at }); settleBirds(g, at); };
const old = make();
normalize(old, now);
assert.equal(Object.hasOwn(old, 'companions'), false);
const records = Object.fromEntries(['squirrel', 'rabbit', 'orange-cat'].map(kind =>
  [kind, { adoptedAt: now, by: who, fedUntil: now + 24 * HOUR, petted: { a: now } }]));
const legacy = normalize(JSON.parse(JSON.stringify({ ...old, companions: records })), now);
assert.deepEqual(legacy.companions, records);
assert.equal(legacy.pet, null);
assert.equal(birdGuard(legacy, now), null);
for (const kind of Object.keys(records)) {
  for (const op of ['adoptCompanion', 'feedCompanion', 'petCompanion'] as const) {
    const saved = structuredClone(legacy);
    assert.throws(() => applyStoryRequest(legacy, [{ op, kind }], who, '', now), GardenError);
    assert.deepEqual(legacy, saved, 'a retired operation leaves the stored state unchanged');
  }
}
seed(legacy); bird(legacy);
assert(legacy.problems.some(p => p.kind === 'bird'), 'legacy companions do not protect the seeds');
settleBirds(legacy, now + BIRD_FEED_HOURS * HOUR);
assert.equal(legacy.plots[0], null);
applyStoryRequest(legacy, [{ op: 'adopt', name: 'Golden' }], who, 'legacy-pets-001', now + 7 * HOUR);
assert.deepEqual(legacy.companions, records, 'ordinary saves preserve the archived companion records');
const lost = make(); seed(lost); bird(lost);
assert.equal(progress(lost.plots[0]!, now + 5 * HOUR).stage, 0, 'bird holds the seed stage during the grace period');
settleBirds(lost, now + BIRD_FEED_HOURS * HOUR - 1); assert(lost.plots[0]);
settleBirds(lost, now + BIRD_FEED_HOURS * HOUR); assert.equal(lost.plots[0], null);
assert.equal((lost.seedLosses ?? []).length, 1);
settleBirds(lost, now + 12 * HOUR); assert.equal((lost.seedLosses ?? []).length, 1);
apply(lost, { op: 'plant', plot: 0, species: 'tulip', seed: 7 }, who, now + 12 * HOUR);
settleBirds(lost, now + 13 * HOUR); assert(lost.plots[0], 'replanting is not hit by the old bird');
const fixed = make(); seed(fixed); bird(fixed);
applyAll(fixed, [{ op: 'fix', id: 'bird-0' }], who, now + HOUR);
settleBirds(fixed, now + 12 * HOUR); assert(fixed.plots[0], 'manual chase protects the seed');
const scarecrow = make(); seed(scarecrow); bird(scarecrow);
scarecrow.decor.push({ id: 'sc', kind: 'scarecrow', x: 3, z: 5, rot: 0, at: now, by: who });
settleBirds(scarecrow, now + HOUR); assert(!scarecrow.problems.length); assert(scarecrow.plots[0]);
const safe = make(); seed(safe); safe.plots[0]!.species = 'starlight'; bird(safe);
settleBirds(safe, now + 30 * HOUR); assert(safe.plots[0], 'unique story seeds cannot be lost');
const stale = make(); seed(stale); bird(stale); stale.plots[0]!.plantedAt = now + 1;
settleBirds(stale, now + 8 * HOUR); assert(stale.plots[0]);

const offline = make(); seed(offline); bird(offline);
const stepped = structuredClone(offline);
applyAll(offline, [], who, now + 20 * HOUR);
for (let h = 1; h <= 20; h++) applyAll(stepped, [], who, now + h * HOUR);
assert.deepEqual(offline.seedLosses, stepped.seedLosses, 'offline catch-up matches repeated visits for the original bird');
assert.equal(offline.plots[0], null); assert.equal(stepped.plots[0], null);
const dog = make(); seed(dog); bird(dog); applyAll(dog, [{ op: 'adopt', name: 'Dog' }], who, now + HOUR);
assert.equal(dog.problems.some((p) => p.kind === 'bird'), false, 'feeding/adopting the existing dog protects immediately');
assert.equal(birdGuard(dog, now + HOUR), 'dog');
assert.equal(dog.happenings.find((h) => h.what === 'bird')?.guard, 'dog');
const notices = make(); notices.seedLosses = Array.from({ length: 100 }, (_, i) => ({ id: String(i), plot: 0, at: now }));
normalize(notices, now); assert.equal(notices.seedLosses.length, 20);
normalize(notices, now + 4 * 24 * HOUR); assert.equal(notices.seedLosses.length, 0);
const hungry = make(); seed(hungry);
apply(hungry, { op: 'adopt', name: 'Golden' }, who, now);
hungry.pet!.fedUntil = now - 1;
bird(hungry);
assert.equal(birdGuard(hungry, now), null);
applyAll(hungry, [{ op: 'feedPet' }], who, now + HOUR);
assert(hungry.plots[0]);
assert.equal(hungry.problems.some(p => p.kind === 'bird'), false);
console.log('retired pets and bird protection: legacy saves and requests, fed dog, scarecrow, grace period and replay passed');
