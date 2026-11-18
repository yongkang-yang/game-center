import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { DogLife } from '../src/scene/dog-life';
import { Dog, DOOR_WAIT } from '../src/scene/dog';
import { newGarden } from '../src/sim';
const entries = new Map<string, string>();
const store = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } };
const now = Date.UTC(2026, 9, 16, 12), day = 86400000;
const habits = new DogLife('a', store, () => .5);
assert(!habits.ready(now));
assert(!new DogLife('a', store).ready(now + 1000), 'reload must not replay a greeting/interest immediately');
assert(habits.ready(now + 120000));
habits.visit('door', now);
assert(!habits.available('door', now + 1000));
assert(habits.available('door', now + 600001));
habits.bed({ x: 1, z: 2 }, now);
habits.bed({ x: 3, z: 4 }, now + 1000);
assert.deepEqual(habits.oldBed(now + 1000), { x: 1, z: 2, at: now + 1000 });
assert(!habits.oldBed(now + 2 * day), 'old place gradually loses its attraction');
assert(!habits.oldBed(now + 4 * day));
assert(!new DogLife('b', store, () => 0).oldBed(now), 'another player or garden never inherits habits');
entries.set('bad', '{broken');
assert.doesNotThrow(() => new DogLife('bad', store).bed({ x: 1, z: 1 }, now));

const g = newGarden('life', { id: 'a', nick: 'a' }, now), dog = new Dog();
const internal = dog as unknown as { modelRequested: boolean; mode: string; target: Vector3; timer: number; lifeAction: unknown; life: DogLife; tryInterest(): boolean; interests: { id: string; point: Vector3 }[] };
internal.modelRequested = true;
dog.addTo(new Scene());
dog.setLifeContext('test:a', now, store); dog.setGarden(g);
const normal = { visible: true, age: 1, hungry: false, night: false, waiting: false, mopey: false };
dog.setState(normal);
dog.position.copy(DOOR_WAIT);
const snapshot = JSON.stringify(g);
assert(dog.playStoryCue({ token: 'verified', point: { x: DOOR_WAIT.x, z: DOOR_WAIT.z } }));
for (let i = 0; i < 500; i++) dog.update(.02, i * .02);
assert(!internal.lifeAction, 'a sniff/retreat/look sequence finishes within a bounded time');
assert(!dog.playStoryCue({ token: 'verified', point: DOOR_WAIT }), 'same authorized cue cannot replay in this session');
assert(!dog.playStoryCue({ token: 'water', point: { x: -4.7, z: 3.7 } }), 'water is not an interest destination');
assert(!dog.playStoryCue({ token: 'nan', point: { x: NaN, z: 1 } }));
assert.equal(JSON.stringify(g), snapshot, 'visual actions do not mutate any shared state, rewards or story facts');

for (const override of [{ hungry: true }, { night: true }, { mopey: true }]) {
 dog.setState(normal); dog.position.copy(DOOR_WAIT);
 dog.playStoryCue({ token: JSON.stringify(override), point: DOOR_WAIT });
 dog.setState({ ...normal, waiting: true, ...override });
 assert(!internal.lifeAction, 'care needs interrupt local interest');
 assert.equal(dog.observe(), null);
 assert(!internal.tryInterest());
 assert(internal.target.distanceTo(DOOR_WAIT) < 1e-6, 'seeing off / welcoming home keeps its priority over hunger, night and moping');
}
dog.setState({ ...normal, waiting: true }); dog.position.copy(DOOR_WAIT); internal.mode = 'wait';
assert(dog.observe()?.includes('门'));
assert(internal.lifeAction);
dog.pet(); assert(!internal.lifeAction, 'active petting interrupts the greeting');
dog.setState(normal);
for (let i = 0; i < 150; i++) dog.update(.02, 20 + i * .02);
for (let i = 0; i < 200 && internal.mode === 'roll_over'; i++) dog.update(.02, 23 + i * .02);
assert(dog.playStoryCue({ token: 'interrupt', point: DOOR_WAIT }));
dog.feed(); assert(!internal.lifeAction, 'feeding interrupts an interest');
dog.setLifeContext('test:b', now, store);
assert(!internal.lifeAction); assert.equal(dog.observe(), null);

// Current scenery only; a cleared mushroom cannot remain an attraction.
g.cleared.push('mushroom:0');
dog.setGarden(g);
assert(!internal.interests.some(p => p.id === 'mushroom:0'));
assert(internal.interests.some(p => p.id === 'mushroom:1'));

// Retreats retain the sniffing orientation instead of turning around to walk away.
const retreatDog = new Dog();
const retreatState = retreatDog as unknown as { modelRequested: boolean; heading: number; lifeAction: { stage: string } | null };
retreatState.modelRequested = true; retreatDog.addTo(new Scene());
retreatDog.setLifeContext('retreat', now); retreatDog.setGarden(g); retreatDog.setState(normal);
retreatDog.position.set(4.5, 0, 2);
assert(retreatDog.playStoryCue({ token: 'retreat', point: { x: 4.5, z: 2 } }));
for (let i = 0; i < 151; i++) retreatDog.update(.02, i * .02);
assert.equal(retreatState.lifeAction?.stage, 'back');
assert.equal(retreatState.heading, 0);
assert(retreatDog.position.z < 2);

// Ordinary stops need no story cue and still return to normal roaming.
const ordinaryDog = new Dog();
const ordinaryState = ordinaryDog as unknown as { modelRequested: boolean; life: DogLife; lifeAction: unknown; tryInterest(): boolean };
ordinaryState.modelRequested = true; ordinaryDog.addTo(new Scene());
ordinaryDog.setLifeContext('ordinary', now); ordinaryDog.setGarden(g); ordinaryDog.setState(normal);
ordinaryState.life = new DogLife('ordinary', store, () => 0);
assert(!ordinaryState.life.ready(now));
ordinaryDog.setLifeContext('ordinary', now + 50000);
ordinaryDog.position.set(6.5, 0, -2.9);
assert(ordinaryState.tryInterest(), 'an existing mushroom is interesting without any story progress');
for (let i = 0; i < 500; i++) ordinaryDog.update(.02, i * .02);
assert(!ordinaryState.lifeAction, 'ordinary sniff does not leave the dog frozen');
// render() calls bed() every minute: an unchanged bed must not rewrite localStorage
{
  let writes = 0;
  const counting = { getItem: () => null, setItem: () => { writes++; } };
  const life = new DogLife('writes', counting);
  life.bed({ x: 1, z: 1 }, 0);
  const first = writes;
  for (let i = 1; i <= 10; i++) life.bed({ x: 1, z: 1 }, i * 60_000);
  assert.equal(writes, first, 'unchanged bed does not write');
  life.bed({ x: 3, z: 1 }, 11 * 60_000);
  assert.equal(writes, first + 1, 'moving the bed writes once');
}
console.log('dog life: cooldown, reload, decay, isolation, bounded actions, care priority, retreat and current landmarks passed');
