// Notes hidden at any picked point, found by tapping inside the partner's hint circle (issue #100).
import assert from 'node:assert/strict';
import { newGarden, join, apply, normalize, NOTE_AREA_R, MAX_HIDDEN_NOTES, noteAreaCentre, noteInArea, type Garden, type Action } from '../src/sim';
import { FLOWER_ISLET, toWorld } from '../src/islands';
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

// The partner sees the circle and the hint, but neither the text nor the exact point.
const seen = memberView(g, 'b').notes.find((x) => x.id === 'p1')!;
assert.equal(seen.text, '');
assert.equal(seen.hint, '会开花的地方');
assert.deepEqual(seen.place, { island: 'home', cx: n.place!.cx, cz: n.place!.cz });
assert.equal(memberView(g, 'a').notes.find((x) => x.id === 'p1')!.place?.x, 1.3, 'the hider still sees where they put it');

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

console.log('note hints ok');
