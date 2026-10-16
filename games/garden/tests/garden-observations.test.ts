import assert from 'node:assert/strict';
import { newGarden, PET_DOOR, HOUR } from '../src/sim';
import { LANDSCAPE } from '../src/landscape';
import { linksFor, linkPath } from '../src/islands';
import { ordinaryObservation, ObservationPacing } from '../src/garden-observations';
import { Dog } from '../src/scene/dog';

const now = Date.UTC(2026, 9, 16, 12);
const g = newGarden('日常', { id: 'a', nick: '甲' }, now);
const mushroom = LANDSCAPE.find(x => x.kind === 'mushroom')!;
const before = JSON.stringify(g);
assert(ordinaryObservation(g, { kind: 'landscape', id: mushroom.id }, now));
assert.equal(JSON.stringify(g), before, 'viewing never writes facts, economy or shared state');
assert.equal(g.pet, null);
g.cleared.push(...LANDSCAPE.filter(x => x.kind === 'mushroom').map(x => x.id));
assert.equal(ordinaryObservation(g, { kind: 'landscape', id: mushroom.id }, now), null);
assert(ordinaryObservation(g, { kind: 'ground', x: mushroom.x, z: mushroom.z }, now), 'cleared/dry/no-dog fallback stays available');
assert.equal(ordinaryObservation(g, { kind: 'landscape', id: 'does-not-exist' }, now), null);
g.cleared = []; g.rainAt = now - HOUR;
assert.match(ordinaryObservation(g, { kind: 'landscape', id: mushroom.id }, now)!.line, /雨停/);
g.happenings.push({ id: 'rain', kind: 'rain', at: now, until: now + HOUR, claimedBy: [] });
assert.doesNotMatch(ordinaryObservation(g, { kind: 'landscape', id: mushroom.id }, now)!.line, /雨停/);
const bridge = linksFor(g.islands, 'bridge')[0];
if (bridge) {
  const mid = linkPath(bridge)[5];
  assert.match(ordinaryObservation(g, { kind: 'ground', ...mid }, now)!.line, /木板/);
  assert.equal(ordinaryObservation(g, { kind: 'ground', x: mid.x, z: mid.z + 3 }, now), null);
}
const pacing = new ObservationPacing();
assert(pacing.take(0)); assert(!pacing.take(89_999)); assert(pacing.take(90_000));
const dog = new Dog();
assert.equal(dog.observeNearby('sniff', mushroom), false, 'absent dog performs no action');
dog.visible = true; dog.group.position.set(PET_DOOR.x, 0, PET_DOOR.z);
assert(dog.observeNearby('sniff', PET_DOOR), 'an idle dog nearby joins in with a short sniff');
dog.update(2, 2);
dog.feed();
assert(!dog.observeNearby('sniff', PET_DOOR), 'feeding is never interrupted');
console.log('garden observations: pass');
