import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { DogFindSession, ORDINARY_FINDS } from '../src/dog-finds';
import { Dog } from '../src/scene/dog';
import { FETCH_RETURN } from '../src/scene/ball-flight';
import { newGarden, petGround, petWalkable } from '../src/sim';

const session = new DogFindSession();
session.setScope('HOME', 'a');
const play = (seconds: number) => { for (let i = 0; i < seconds * 10 + 1; i++) session.advance(0.1); };
assert.equal(session.ordinary(() => 0), null);
session.advance(3600); // background stalls cannot skip the foreground pacing
assert.equal(session.ordinary(() => 0), null);
play(90);
assert.equal(session.ordinary(() => 0), ORDINARY_FINDS[0]);
assert.equal(session.ordinary(() => 0), null, 'no per-frame drops');
play(481); assert.equal(session.ordinary(() => 0), ORDINARY_FINDS[0]);
play(481); assert.equal(session.ordinary(() => 0), ORDINARY_FINDS[0]);
play(481); assert.equal(session.ordinary(() => 0), null, 'bounded ordinary session');
const delivery = { receiptId: 'r1', memberId: 'a', gardenCode: 'HOME', text: '服务端已授权的观察' };
assert.equal(session.accept({ ...delivery, memberId: 'b' }), null);
assert.equal(session.accept({ ...delivery, gardenCode: 'OTHER' }), null);
assert.equal(session.accept(delivery), delivery.text);
assert.equal(session.accept(delivery), null, 'same delivery is not replayed');
assert.equal(session.accept({ ...delivery, receiptId: 'later' }), delivery.text, 'server can authorize a later reunion');
session.setScope('HOME', 'b');
assert.equal(session.accept(delivery), null, 'no personal text across identity switch');
session.setScope('', ''); assert.equal(session.ordinary(() => 0), null);

// Real navigation, interruption, and no saved state mutation, without WebGL.
const g = newGarden('拾回', { id: 'a', nick: '甲' }, Date.now());
const before = JSON.stringify(g);
const dog = new Dog(); dog.addTo(new Scene());
const state = dog as unknown as { mode: string; timer: number; modelRequested: boolean };
state.modelRequested = true;
dog.setGarden(g);
dog.setState({ visible: true, age: 1, hungry: false, night: false, waiting: false, mopey: false });
dog.position.copy(FETCH_RETURN).add(new Vector3(0.2, 0, 0));
let found = 0;
dog.returnFind(() => found++);
assert.equal(state.mode, 'find_return');
for (let t = 0; t < 5; t += 0.1) dog.update(0.1, t);
assert.equal(found, 1);
state.mode = 'sniff'; dog.returnFind(() => found++); dog.pet();
for (let t = 5; t < 10; t += 0.1) dog.update(0.1, t);
assert.equal(found, 1, 'petting interrupts the ordinary delivery');
state.mode = 'sniff'; dog.returnFind(() => found++); dog.cancelFind();
for (let t = 10; t < 15; t += 0.1) dog.update(0.1, t);
assert.equal(found, 1, 'scope reset cancels in-flight delivery');
state.mode = 'fetch'; dog.returnFind(() => found++);
assert.equal(state.mode, 'fetch', 'never interrupts ball fetching');

const puppy = new Dog();
(puppy as unknown as { modelRequested: boolean }).modelRequested = true;
puppy.setGarden(g);
puppy.setState({ visible: true, age: 0, hungry: false, night: false, waiting: false, mopey: false });
puppy.position.set(13, petGround(13, 7.2, g.islands), 7.2);
let puppyDelivery: Vector3 | undefined;
let deliveries = 0;
puppy.returnFind(() => { puppyDelivery = puppy.position.clone(); deliveries++; });
for (let frame = 1; frame <= 40 * 60 && !puppyDelivery; frame++) {
  puppy.update(1 / 60, frame / 60);
  assert(petWalkable(g, puppy.position.x, puppy.position.z), 'the puppy stays on the bridge or grass');
}
assert(puppyDelivery, 'the puppy returns its find across the default flower-islet bridge');
assert(puppyDelivery.distanceTo(FETCH_RETURN) < .12, 'the puppy shows the find at the player');
puppy.update(1 / 60, 40 + 1 / 60);
assert.equal(deliveries, 1, 'the find is shown once');
assert.equal(JSON.stringify(g), before, 'no reward, Note, quest, or permanent discovery mutation');
console.log('dog finds: pacing, personal delivery, navigation and interruption passed');
