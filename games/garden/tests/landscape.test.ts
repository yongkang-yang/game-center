import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Object3D, Raycaster, Scene, Vector3 } from 'three';
import { apply, applyAll, newGarden, normalize, join, Garden, petWalkable, petBedSpotOk, treeSpotOk, spotAvailable, partnerSummary } from '../src/sim';
import { LANDSCAPE, LANDSCAPE_VERSION, landscapeItem, landscapeBlocked, grassPatchId } from '../src/landscape';
import { islandRadius } from '../src/layout';
import { Landscape } from '../src/scene/landscape';
import { grassField, setGrassCleared } from '../src/scene/grass';

const now = Date.UTC(2026, 9, 15, 12);
const make = () => { const g = newGarden('整理', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); return g; };
assert.equal(new Set(LANDSCAPE.map((x) => x.id)).size, LANDSCAPE.length);
assert(LANDSCAPE.every((x) => Number.isFinite(x.x) && Number.isFinite(x.z) && x.reward > 0));
// Persistent IDs must not silently move or change meaning when the catalogue grows.
const v1 = LANDSCAPE.slice(0, 345).map(({ id, kind, x, y, z, size, radius, reward, seed, spot }) => ({ id, kind, x, y, z, size, radius, reward, seed, spot }));
assert.equal(LANDSCAPE_VERSION, 1);
assert.equal(createHash('sha256').update(JSON.stringify(v1)).digest('hex'), 'ea6b6b0bfb04c67e14aa4b0df0abb699140c0d683bb2a1538efe1ea7eb7b87e4', 'preserve the v1 catalogue; append new objects separately');
const g = make(), flower = LANDSCAPE.find((x) => x.kind === 'flower')!, grass = LANDSCAPE.find((x) => x.kind === 'grass')!;
const bigRock = landscapeItem('native-rock:large')!, smallRock = landscapeItem('native-rock:small')!;
assert(bigRock.reward > smallRock.reward && smallRock.reward > flower.reward);
assert.throws(() => apply(g, { op: 'clearLandscape', id: flower.id }, 'outsider', now), /主人/);
assert.throws(() => apply(g, { op: 'clearLandscape', id: 'invented' }, 'a', now), /没有/);
assert.deepEqual(g.landscapeEvents, [], 'failed actions produce no durable events');
const before = g.petals;
applyAll(g, [{ op: 'clearLandscape', id: flower.id }, { op: 'clearLandscape', id: grass.id }], 'a', now);
assert.equal(g.petals, before + flower.reward + grass.reward);
assert.deepEqual(g.landscapeEvents, [flower, grass].map((item) => ({
  id: `clearLandscape:${item.id}`, itemId: item.id, catalogVersion: 1, by: 'a', at: now,
})));
const once = g.petals;
for (const who of ['a', 'b']) assert.throws(() => apply(g, { op: 'clearLandscape', id: flower.id }, who, now), /已经整理/);
assert.equal(g.petals, once, 'both players share each one-time reward');
assert.equal(g.landscapeEvents.length, 2, 'duplicate actions never emit another event');
const reopened = normalize(JSON.parse(JSON.stringify(g)) as Garden);
assert.deepEqual(reopened.cleared, [flower.id, grass.id]);
assert.equal(reopened.petals, once);
assert.deepEqual(reopened.landscapeEvents, g.landscapeEvents);
delete (reopened as Partial<Garden>).cleared;
delete (reopened as Partial<Garden>).landscapeEvents;
normalize(reopened); assert.deepEqual(reopened.cleared, [], 'old saves gain the removal list');
assert.deepEqual(reopened.landscapeEvents, []);
assert.match(partnerSummary(g, 'b', now - 1)!, /整理了 2 处花园/);

// The server controls the reward, including malformed clients adding their own amount.
apply(g, { op: 'clearLandscape', id: smallRock.id, reward: 999999, by: 'a', at: 0, eventId: 'forged' } as never, 'b', now);
assert.equal(g.petals, once + smallRock.reward);
assert.deepEqual(g.landscapeEvents.at(-1), { id: `clearLandscape:${smallRock.id}`, itemId: smallRock.id, catalogVersion: 1, by: 'b', at: now });

// Historical cleanup remains attributable even after other activity trims the public log.
const history = make();
apply(history, { op: 'clearLandscape', id: bigRock.id }, 'a', now);
const receipt = structuredClone(history.landscapeEvents);
apply(history, { op: 'nick', nick: '新昵称' }, 'a', now + 1);
for (let i = 0; i < 51; i++) {
  apply(history, { op: 'plant', plot: 0, species: 'daisy', seed: i }, 'b', now + i + 2);
  apply(history, { op: 'clear', plot: 0 }, 'b', now + i + 2);
}
assert.equal(history.log.length, 100);
assert(!history.log.some((e) => e.kind === 'landscape'));
assert.deepEqual(normalize(JSON.parse(JSON.stringify(history))).landscapeEvents, receipt, 'stable member ID survives rename, log trimming and reload');

// Earlier BD-202 saves can recover known attribution without reopening objects or paying again.
const legacy = JSON.parse(JSON.stringify(g)) as Garden, legacyPetals = legacy.petals;
delete (legacy as Partial<Garden>).landscapeEvents;
normalize(legacy);
assert.deepEqual(legacy.landscapeEvents, g.landscapeEvents);
assert.equal(legacy.petals, legacyPetals);
normalize(legacy); assert.equal(legacy.landscapeEvents.length, 3, 'normalization does not duplicate events');
delete (legacy as Partial<Garden>).landscapeEvents;
legacy.log = [];
normalize(legacy);
assert.deepEqual(legacy.landscapeEvents, [], 'missing historical attribution is never assigned to another member');
assert.deepEqual(legacy.cleared, g.cleared);
assert.throws(() => apply(legacy, { op: 'clearLandscape', id: smallRock.id }, 'a', now), /已经整理/);

// Notes stay discoverable. Removed hiding spots cannot accept new notes.
for (const item of LANDSCAPE.filter((x) => x.spot)) {
  const n = make(); n.saplings.maple = 1;
  apply(n, { op: 'plantTree', id: 'replacement', kind: 'maple', x: 4.5, z: 2 }, 'a', now);
  apply(n, { op: 'hide', id: 'note', spot: item.spot!, text: '找到我', hint: '' }, 'a', now);
  assert.throws(() => apply(n, { op: 'clearLandscape', id: item.id }, 'b', now), /纸条/);
  apply(n, { op: 'find', id: 'note' }, 'b', now);
  apply(n, { op: 'clearLandscape', id: item.id }, 'b', now);
  assert(!spotAvailable(n, item.spot!));
  assert.throws(() => apply(n, { op: 'hide', id: 'new', spot: item.spot!, text: '再藏', hint: '' }, 'a', now), /整理掉/);
}

const native = make();
assert.throws(() => apply(native, { op: 'clearLandscape', id: 'native-tree:large' }, 'a', now), /自己的树/);
native.saplings.maple = 1; // owning an unplanted sapling is not enough
assert.throws(() => apply(native, { op: 'clearLandscape', id: 'native-tree:large' }, 'a', now), /自己的树/);
apply(native, { op: 'plantTree', id: 'replacement', kind: 'maple', x: 4.5, z: 2 }, 'a', now);
assert(!treeSpotOk(native, 5.2, -3.5));
assert(!petWalkable(native, 5.2, -3.5));
apply(native, { op: 'clearLandscape', id: 'native-tree:large' }, 'b', now);
assert(treeSpotOk(native, 5.2, -3.5), 'the removed original tree no longer blocks a new planting');
assert(petWalkable(native, 5.2, -3.5));
assert(!petBedSpotOk(native, bigRock.x, bigRock.z));
apply(native, { op: 'clearLandscape', id: bigRock.id }, 'a', now);
apply(native, { op: 'clearLandscape', id: smallRock.id }, 'a', now);
assert(petBedSpotOk(native, bigRock.x, bigRock.z), 'removed rocks no longer block the dog bed');
native.saplings.maple = 1;
apply(native, { op: 'plantTree', id: 'new', kind: 'maple', x: 5.2, z: -3.5 }, 'a', now);

// Instanced rendering preserves IDs when an earlier instance is compacted out of its batch.
const autumn = new Landscape('autumn', ['#e8a33a', '#d9822b']), winter = new Landscape('winter', ['#4c7a52']);
const scene = new Scene(); scene.add(autumn.group);
function hitIds(item: { x: number; z: number }) {
  scene.updateMatrixWorld(true);
  return new Raycaster(new Vector3(item.x, 5, item.z), new Vector3(0, -1, 0)).intersectObjects(autumn.pickables, true)
    .map((h) => {
      let obj: Object3D | null = h.object;
      while (obj) {
        const id = autumn.idForHit(obj, h.instanceId);
        if (id) return id;
        obj = obj.parent;
      }
      return undefined;
    });
}
assert(hitIds(flower).includes(flower.id), 'a rendered wildflower can be picked by its catalogue ID');
const neighbor = LANDSCAPE.find((x) => x.kind === 'flower' && x.id !== flower.id && x.seed % 4 === flower.seed % 4)!;
autumn.setCleared([flower.id]);
assert(!hitIds(flower).includes(flower.id));
assert(hitIds(neighbor).includes(neighbor.id), 'remaining instances keep their correct IDs');
autumn.setCleared(['native-tree:large']);
assert(!hitIds(landscapeItem('native-tree:large')!).includes('native-tree:large'));
const allCleared = LANDSCAPE.map((x) => x.id);
autumn.setCleared(allCleared); winter.setCleared(allCleared);
assert.equal(autumn.pickables.length, 0); assert.equal(winter.pickables.length, 0, 'season changes do not restore cleared objects');
autumn.setCleared([]);
assert(hitIds(flower).includes(flower.id), 'a rejected optimistic update can restore the object');

const blades = grassField(islandRadius, landscapeBlocked, 5000, ['#86a657']);
const source = blades.userData.grassSource as { matrices: Float32Array; patches: string[] };
const unknown = [...new Set(source.patches)].filter((id) => !landscapeItem(id));
assert.deepEqual(unknown, [], 'every grass blade belongs to a removable, server-known patch');
const patch = source.patches[0], total = blades.count;
const remaining = source.patches.filter((id) => id !== patch).length;
assert.equal(setGrassCleared(blades, [patch], false), remaining);
assert.equal(blades.count, remaining); assert(remaining < total);
let index = 0;
source.patches.forEach((id, i) => {
  if (id === patch) return;
  assert.deepEqual(Array.from(blades.instanceMatrix.array.slice(index * 16, index * 16 + 16)), Array.from(source.matrices.slice(i * 16, i * 16 + 16)));
  const x = source.matrices[i * 16 + 12], z = source.matrices[i * 16 + 14];
  assert.equal(grassPatchId(x, z), id);
  index++;
});
setGrassCleared(blades, [patch], true); assert.equal(blades.count, Math.floor(remaining * 0.6)); // low quality draws 60% of the (already thinned) blades
setGrassCleared(blades, [patch], false); assert.equal(blades.count, remaining);
setGrassCleared(blades, allCleared, false); assert.equal(blades.count, 0);
console.log(`landscape: ${LANDSCAPE.length} stable objects; shared rewards, replacement, notes, picking, grass and quality persistence passed`);
