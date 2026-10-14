import assert from 'node:assert/strict';
import { Object3D, Raycaster, Scene, Vector3 } from 'three';
import { apply, applyAll, newGarden, normalize, join, Garden, petWalkable, petBedSpotOk, treeSpotOk, spotAvailable, partnerSummary } from '../src/sim';
import { LANDSCAPE, landscapeItem, landscapeBlocked, grassPatchId } from '../src/landscape';
import { islandRadius } from '../src/layout';
import { Landscape } from '../src/scene/landscape';
import { grassField, setGrassCleared } from '../src/scene/grass';

const now = Date.UTC(2026, 9, 15, 12);
const make = () => { const g = newGarden('整理', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); return g; };
assert.equal(new Set(LANDSCAPE.map((x) => x.id)).size, LANDSCAPE.length);
assert(LANDSCAPE.every((x) => Number.isFinite(x.x) && Number.isFinite(x.z) && x.reward > 0));
const g = make(), flower = LANDSCAPE.find((x) => x.kind === 'flower')!, grass = LANDSCAPE.find((x) => x.kind === 'grass')!;
const bigRock = landscapeItem('native-rock:large')!, smallRock = landscapeItem('native-rock:small')!;
assert(bigRock.reward > smallRock.reward && smallRock.reward > flower.reward);
assert.throws(() => apply(g, { op: 'clearLandscape', id: flower.id }, 'outsider', now), /主人/);
assert.throws(() => apply(g, { op: 'clearLandscape', id: 'invented' }, 'a', now), /没有/);
const before = g.petals;
applyAll(g, [{ op: 'clearLandscape', id: flower.id }, { op: 'clearLandscape', id: grass.id }], 'a', now);
assert.equal(g.petals, before + flower.reward + grass.reward);
const once = g.petals;
for (const who of ['a', 'b']) assert.throws(() => apply(g, { op: 'clearLandscape', id: flower.id }, who, now), /已经整理/);
assert.equal(g.petals, once, 'both players share each one-time reward');
const reopened = normalize(JSON.parse(JSON.stringify(g)) as Garden);
assert.deepEqual(reopened.cleared, [flower.id, grass.id]);
assert.equal(reopened.petals, once);
delete (reopened as Partial<Garden>).cleared;
normalize(reopened); assert.deepEqual(reopened.cleared, [], 'old saves gain the removal list');
assert.match(partnerSummary(g, 'b', now - 1)!, /整理了 2 处花园/);

// The server controls the reward, including malformed clients adding their own amount.
apply(g, { op: 'clearLandscape', id: smallRock.id, reward: 999999 } as never, 'b', now);
assert.equal(g.petals, once + smallRock.reward);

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
setGrassCleared(blades, [patch], true); assert.equal(blades.count, Math.floor(remaining * 0.35));
setGrassCleared(blades, [patch], false); assert.equal(blades.count, remaining);
setGrassCleared(blades, allCleared, false); assert.equal(blades.count, 0);
console.log(`landscape: ${LANDSCAPE.length} stable objects; shared rewards, replacement, notes, picking, grass and quality persistence passed`);
