import assert from 'node:assert/strict';
import { chalkTextError, chalkTextKeep, chalkTextLines, chalkTextRect, overlaps, sameChalkText, type ChalkText } from '../src/chalk-text';
import { newGarden, join, applyAll, normalize, boardToday, type Action } from '../src/sim';
const now = Date.UTC(2026, 9, 16, 8);
const g = newGarden('花园', { id: 'a', nick: '甲' }, now, 0);
join(g, { id: 'b', nick: '乙' }, now);
const text: ChalkText = { text: '你好，世界！', x: 16, y: 8, size: 18, columns: 20, c: 0 };
assert.equal(chalkTextError(text, boardToday(g, now)), '');
assert.deepEqual(chalkTextLines({ ...text, text: '全角，。\r\n你好😀！', columns: 3 }), [['全', '角', '，'], ['。'], ['你', '好', '😀'], ['！']]);
assert.deepEqual(chalkTextLines({ ...text, text: 'e\u0301🇨🇳👍🏽👨‍👩‍👧‍👦', columns: 2 }), [['e\u0301', '🇨🇳'], ['👍🏽', '👨‍👩‍👧‍👦']]);
assert.equal(chalkTextRect(text).w, 108);
const save = (t: ChalkText | null, rev: number, who = 'a') => applyAll(g, [{ op: 'chalk', strokes: [], text: t, expectedRevision: rev }], who, now);
save(text, 0);
assert.deepEqual(g.chalk?.text, text);
assert.equal(g.chalkRevision, 1);
assert.throws(() => save({ ...text, text: '过时草稿' }, 0, 'b'), /另一位成员/);
assert.equal(g.chalk?.text?.text, text.text);
// Old drawing clients keep new text, while invalidating any newer whole-board draft.
applyAll(g, [{ op: 'chalk', strokes: [{ c: 1, w: 0, p: [1, 1, 20, 20] }] }], 'b', now);
assert.deepEqual(g.chalk?.text, text);
assert.equal(g.chalkRevision, 2);
assert.throws(() => save(text, 1), /另一位成员/);
save({ ...text, text: '<img src=x> & "中文"' }, 2);
assert.equal(g.chalk?.text?.text, '<img src=x> & "中文"'); // only canvas fillText renders this
save(null, 3);
assert.equal(g.chalk, null);
assert.equal(g.chalkRevision, 4);
assert.throws(() => save(text, 0), /另一位成员/, 'clear does not reset the revision (ABA)');
for (const bad of [{ text: '字'.repeat(81) }, { text: '\u0000' }, { size: 999 }, { columns: 0 }, { columns: NaN }, { x: -1 }, { y: 380 }, { x: 180, y: 160 }, { c: 10 }, { text: 'a\n'.repeat(8) }]) {
  const before = structuredClone(g.chalk);
  assert.throws(() => save({ ...text, ...bad }, 4));
  assert.deepEqual(g.chalk, before);
}
for (const theme of ['birthday', 'anniversary', 'romance', 'hundred']) {
  assert.ok(chalkTextError(text, { ...boardToday(g, now), theme }), `${theme} reserves decoration`);
  assert.equal(chalkTextError({ ...text, text: '生日快乐', columns: 2, x: 8, y: 120, size: 14 }, { ...boardToday(g, now), theme }), '');
}
// Old saves (including drawings) normalize without losing any points.
const old = structuredClone(g); delete old.chalkRevision;
old.chalk = { strokes: [{ c: 1, w: 0, p: [8, 9] }], by: 'a', at: now };
normalize(old, now);
assert.equal(old.chalkRevision, 0);
assert.deepEqual(old.chalk.strokes[0].p, [8, 9]);
// Untrusted API text must be rejected rather than coerced to executable markup/objects.
assert.throws(() => applyAll(g, [{ op: 'chalk', strokes: [], text: { ...text, text: {} } } as unknown as Action], 'a', now));
console.log('chalk text: Unicode, layout, edits, legacy saves and concurrent writes passed');

// A calendar change may reserve the old note's area. Drawing-only edits keep it intact.
const dated = newGarden('日历', { id: 'a', nick: '甲' }, now, 0);
applyAll(dated, [{ op: 'chalk', strokes: [], text, expectedRevision: 0 }], 'a', now);
applyAll(dated, [{ op: 'setMemos', memos: [{ id: 'birthday', title: '生日', date: '2020-10-16', kind: 'birthday' }] }], 'a', now);
assert.ok(chalkTextError(text, boardToday(dated, now)));
applyAll(dated, [{ op: 'chalk', strokes: [{ c: 0, w: 0, p: [20, 140] }], expectedRevision: 1 }], 'a', now);
assert.deepEqual(dated.chalk?.text, text);
assert.equal(dated.chalkRevision, 2);
assert.throws(() => applyAll(dated, [{ op: 'chalk', strokes: [], text: { ...text, text: '修改了' }, expectedRevision: 2 }], 'a', now));
assert.equal(sameChalkText(text, { c: 0, columns: 20, size: 18, y: 8, x: 16, text: text.text }), true);
assert.equal(sameChalkText(text, { ...text, c: 1 }), false);
assert.equal(sameChalkText(text, null), false);
assert.equal(sameChalkText(null, null), true);
assert.throws(() => applyAll(dated, [{ op: 'chalk', strokes: [], expectedRevision: 1 }], 'a', now), /另一位成员/);
applyAll(dated, [{ op: 'chalk', strokes: [], text: null, expectedRevision: 2 }], 'a', now);
assert.equal(dated.chalk, null);
assert.equal(dated.chalkRevision, 3);
console.log('chalk text: calendar changes preserve unchanged text while drawing');

// A client still showing the construction layout can save text in its top-right margin.
const construction = newGarden('Review', { id: 'a', nick: 'A' }, now, 0);
construction.memos = [{ id: 'together', title: '在一起', date: '2026-09-30', kind: 'together' }];
construction.expansion.built.push({ project: 'home_pond', at: now, by: ['a'], names: ['A'] });
const corner = { text: '爱', x: 462, y: 50, size: 14, columns: 2, c: 0 };
assert.equal(chalkTextError(corner, { small: '二级扩建中', big: '池塘扩建', sub: 'A', theme: 'build' }), '');
const face = boardToday(construction, now);
assert.equal(face.theme, 'plain');
assert.equal(face.big, '第 17 天');
applyAll(construction, [{ op: 'chalk', strokes: [], text: corner, expectedRevision: 0 }], 'a', now);
const reloaded = normalize(structuredClone(construction), now);
assert.deepEqual(reloaded.chalk?.text, corner);
assert.ok(!chalkTextKeep(face).some(r => overlaps(chalkTextRect(corner), r)), 'saved text clears the shared canvas clip');
assert.ok(chalkTextError({ ...corner, x: 420 }, face), 'the heart still reserves space');
