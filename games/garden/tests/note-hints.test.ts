// Notes hidden at any picked point, found by tapping inside the partner's hint circle (issue #100).
import assert from 'node:assert/strict';
import { newGarden, join, apply, normalize, NOTE_AREA_R, NOTE_DECOYS, MAX_HIDDEN_NOTES, noteAreaCentre, noteAreas, noteInArea, noteCircleAt, noteCircles, type Garden, type Action } from '../src/sim';
import { inCottage } from '../src/layout';
import { inPond } from '../src/home-expansion';
import { FLOWER_ISLET, HOME, manorIslandPose, toWorld, islandAt, defaultIslands } from '../src/islands';
import { memberView } from '../../../lib/garden-mysteries';

const now = Date.UTC(2026, 10, 5, 12);
const make = () => { const g = newGarden('纸条', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); g.loc = null; return g; };
const act = (g: Garden, a: Action, who = 'a') => apply(g, a, who, now);
const hideAt = (id: string, x: number, z: number, extra: Partial<Extract<Action, { op: 'hide' }>> = {}): Action =>
  ({ op: 'hide', id, x, y: 0.1, z, text: '想你啦', hint: '会开花的地方', ...extra });

// Hiding at an arbitrary point stores the point, the island and an offset hint circle that still covers it.
const g = make();
act(g, hideAt('p1', 1.3, -2.2));
const n = g.notes.find((x) => x.id === 'p1')!;
assert.equal(n.spot, '', 'a picked-point note has no old hiding spot');
assert.equal(n.place?.island, 'home');
assert.deepEqual([n.place?.x, n.place?.z], [1.3, -2.2]);
const offset = Math.hypot(n.place!.cx - 1.3, n.place!.cz + 2.2);
assert.ok(offset > 0.3 && offset < NOTE_AREA_R * 0.7, `the circle is not centred on the note but still covers it (offset ${offset.toFixed(2)})`);
assert.deepEqual(noteAreaCentre('p1', 1.3, -2.2), { cx: n.place!.cx, cz: n.place!.cz }, 'the circle is deterministic (client preview = server)');
assert.equal(n.hint, '会开花的地方');

// Three circles: the real one plus two decoys on open island grass, spread out, never overlapping.
const areas = n.place!.areas!;
assert.equal(areas.length, 1 + NOTE_DECOYS);
assert.equal(areas.filter((c) => c.x === n.place!.cx && c.z === n.place!.cz).length, 1, 'the real circle is one of them');
for (const [i, c] of areas.entries()) {
  assert.ok(islandAt(defaultIslands(), c.x, c.z), `circle ${i} lies on an island`);
  for (const [j, d] of areas.entries()) if (j > i) assert.ok(Math.hypot(c.x - d.x, c.z - d.z) >= 2 * NOTE_AREA_R + 0.1, `circles ${i} and ${j} do not overlap`);
  if (c.x !== n.place!.cx) assert.ok(!inPond(c.x, c.z, 1, 0.3) && !inCottage(c.x, c.z, 0.3), 'decoys sit on open grass');
}
assert.deepEqual(noteAreas(g, 'p1', HOME, n.place!.cx!, n.place!.cz!), areas, 'decoys are deterministic per note id');
// across many ids: always three valid, non-overlapping circles, and the real one lands in every slot
const slots = new Set<number>();
for (let k = 0; k < 60; k++) {
  const id = `id${k}`, c0 = noteAreaCentre(id, -2 + (k % 7), -3 + (k % 5));
  const list = noteAreas(g, id, HOME, c0.cx, c0.cz);
  assert.equal(list.length, 3, id);
  slots.add(list.findIndex((c) => c.x === c0.cx && c.z === c0.cz));
  for (const c of list) assert.ok(islandAt(defaultIslands(), c.x, c.z), `${id} on island`);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z) >= 2 * NOTE_AREA_R + 0.1, `${id} no overlap`);
}
assert.deepEqual([...slots].sort(), [0, 1, 2], 'the shuffle puts the real circle first, second or third');

// The partner sees the three circles and the hint, but not the text, the exact point, the island or which circle is real.
const seen = memberView(g, 'b').notes.find((x) => x.id === 'p1')!;
assert.equal(seen.text, '');
assert.equal(seen.hint, '会开花的地方');
assert.deepEqual(Object.keys(seen.place!), ['areas']);
assert.deepEqual(seen.place!.areas, areas, 'the same shuffled order the server stored');
assert.equal(memberView(g, 'a').notes.find((x) => x.id === 'p1')!.place?.x, 1.3, 'the hider still sees where they put it');

// The partner's client cannot tell circles apart: a tap in any of them is sent to the server, and the
// optimistic step on the redacted copy changes nothing.
const view = memberView(g, 'b');
for (const c of areas) assert.equal(noteCircleAt(view.notes, 'b', c.x, c.z)?.note.id, 'p1');
assert.deepEqual(noteCircles(seen), areas);
const viewNote = view.notes.find((x) => x.id === 'p1')!;
apply(view, { op: 'find', id: 'p1', x: n.place!.cx!, z: n.place!.cz! }, 'b', now);
assert.equal(viewNote.foundAt, undefined, 'the redacted copy leaves the decision to the server');

// A tap in a decoy finds nothing (and is not an error); the note stays hidden.
for (const c of areas.filter((c) => c.x !== n.place!.cx)) {
  const before = g.petals;
  act(g, { op: 'find', id: 'p1', x: c.x + 0.4, z: c.z - 0.3 }, 'b');
  assert.equal(n.foundAt, undefined, 'a decoy does not find the note');
  assert.equal(g.petals, before);
}

// The hider cannot find their own note, even inside the circle.
assert.equal(noteInArea(g.notes, 'a', n.place!.cx, n.place!.cz), null);
assert.throws(() => act(g, { op: 'find', id: 'p1', x: n.place!.cx, z: n.place!.cz }, 'a'), /自己藏的/);

// Far taps (or none) fail; a tap anywhere inside the circle, not only on the point, finds it.
const far = { x: n.place!.cx + NOTE_AREA_R + 1, z: n.place!.cz };
assert.equal(noteInArea(g.notes, 'b', far.x, far.z), null);
assert.throws(() => act(g, { op: 'find', id: 'p1', ...far }, 'b'), /不在这里/);
assert.throws(() => act(g, { op: 'find', id: 'p1' }, 'b'), /不在这里/, 'an old client cannot find a picked-point note without a tap');
assert.throws(() => act(g, { op: 'find', id: 'p1', x: Number.NaN, z: 0 }, 'b'), /不在这里/);
const edge = { x: n.place!.cx - NOTE_AREA_R * 0.95, z: n.place!.cz };
assert.equal(noteInArea(g.notes, 'b', edge.x, edge.z)?.id, 'p1');
const petals = g.petals;
act(g, { op: 'find', id: 'p1', ...edge }, 'b');
assert.equal(n.foundBy, 'b');
assert.equal(g.petals, petals + 5);
assert.equal(g.album.notesFound, 1);
assert.equal(memberView(g, 'b').notes.find((x) => x.id === 'p1')!.text, '想你啦', 'found notes are readable');
act(g, { op: 'find', id: 'p1', ...edge }, 'b'); // finding twice is a no-op
assert.equal(g.petals, petals + 5);

// Validation: on an island only, finite numbers, text and hint lengths, no stacking, a cap per hider.
const v = make();
assert.throws(() => act(v, hideAt('off', 30, 30)), /岛上/);
assert.throws(() => act(v, hideAt('nan', Number.NaN, 0)), /岛上/);
assert.throws(() => act(v, hideAt('inf', Infinity, 0)), /岛上/);
assert.throws(() => act(v, hideAt('str', 'x' as never, 0)), /岛上/);
assert.throws(() => act(v, hideAt('empty', 0, 0, { text: '   ' })), /空的/);
const islet = toWorld(FLOWER_ISLET, 0.3, 0.2);
act(v, hideAt('islet', islet.x, islet.z));
assert.equal(v.notes.at(-1)!.place?.island, FLOWER_ISLET, 'any island that exists works, not only the main one');
act(v, hideAt('long', -1, 2, { text: '长'.repeat(500), hint: '提'.repeat(200), y: 9999 }));
const long = v.notes.at(-1)!;
assert.equal(long.text.length, 120);
assert.equal(long.hint.length, 40);
assert.equal(long.place?.y, 12, 'the marker height is clamped');
assert.throws(() => act(v, hideAt('stack', -1.2, 2.1), 'b'), /已经藏了/, 'two notes cannot sit on the same point');
assert.throws(() => act(v, hideAt('long', 3, 3)), /已经藏好/, 'ids are unique');
for (let i = 0; v.notes.filter((x) => x.by === 'a' && !x.foundAt).length < MAX_HIDDEN_NOTES; i++) act(v, hideAt(`cap${i}`, -6 + i * 1.5, -0.5));
assert.throws(() => act(v, hideAt('over', 4, 4)), /等 TA 找到/);
act(v, hideAt('partner', 4, 4), 'b'); // the cap is per member

// Old spot-based notes still work exactly as before, side by side with the new ones.
const old = make();
act(old, { op: 'hide', id: 'legacy', spot: 'fence', text: '篱笆后面', hint: '木桩' });
assert.equal(old.notes[0].spot, 'fence');
assert.equal(old.notes[0].place, undefined);
assert.throws(() => act(old, { op: 'hide', id: 'legacy2', spot: 'fence', text: 'x', hint: '' }, 'b'), /已经藏/);
assert.throws(() => act(old, { op: 'hide', id: 'bad', spot: 'nowhere', text: 'x', hint: '' }), /整理掉/);
act(old, hideAt('mixed', 2, 1));
assert.equal(noteInArea(old.notes, 'b', 2, 1)?.id, 'mixed', 'spot notes never match a circle');
act(old, { op: 'find', id: 'legacy' }, 'b');
assert.equal(old.notes[0].foundBy, 'b');

// An old save (notes without `place`) normalizes and is still found the old way.
const saved = JSON.parse(JSON.stringify(make())) as Garden;
saved.notes = [{ id: 'save', spot: 'rock', text: '石头下', hint: '', by: 'a', at: now }];
normalize(saved, now);
apply(saved, { op: 'find', id: 'save' }, 'b', now);
assert.equal(saved.notes[0].foundBy, 'b');

// Overlapping circles: one already searched never hides a fresh one under the same tap.
{
  const circle = (x: number) => ({ x, z: 0, y: 0 });
  const two = [
    { id: 'o1', by: 'a', place: { areas: [circle(0)] } },
    { id: 'o2', by: 'a', place: { areas: [circle(0.2)] } },
  ] as unknown as Garden['notes'];
  assert.equal(noteCircleAt(two, 'b', 0, 0)?.note.id, 'o1', 'without guesses the nearest circle wins');
  const searched = (n: { id: string }) => n.id === 'o1';
  assert.equal(noteCircleAt(two, 'b', 0, 0, searched)?.note.id, 'o2', 'a searched circle yields to a fresh one');
  assert.equal(noteCircleAt(two, 'b', 0, 0, () => true)?.note.id, 'o1', 'all searched: still the nearest, so the tap can say so');
}

console.log('note hints ok');

// A pre-expansion note and its hidden real circle follow the islet on old saves.
{
  const garden = make();
  const original = manorIslandPose(FLOWER_ISLET, 1).at;
  act(garden, hideAt('shore-note', original.x, original.z));
  const place = garden.notes[0].place!;
  delete place.terrainLevel;
  const oldAreas = structuredClone(place.areas!);
  garden.islands.find(i => i.id === HOME)!.terrainLevel = 3;
  normalize(garden, now);
  const moved = manorIslandPose(FLOWER_ISLET, 3).at;
  assert.ok(Math.abs(place.x! - moved.x) < .001 && Math.abs(place.z! - moved.z) < .001);
  for (const [i, circle] of place.areas!.entries()) {
    const shift = oldAreas[i].y === original.y ? moved.x - original.x : 0;
    assert.ok(Math.abs(circle.x - oldAreas[i].x - shift) < .001);
  }
  const once = structuredClone(place);
  normalize(garden, now);
  assert.deepEqual(place, once);
  act(garden, { op: 'find', id: 'shore-note', x: place.cx!, z: place.cz! }, 'b');
  assert.ok(garden.notes[0].foundAt);
}
