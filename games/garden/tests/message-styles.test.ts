import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join as pathJoin } from 'node:path';
import { applyAll, HOUR, join, newGarden, signVisible, type Action, type Garden } from '../src/sim';
import { CHANGELOG } from '../src/changelog';
import { PLAIN_STYLE, ownedLooks, paintNote, paintSign, plainLook } from '../src/message-styles';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { memberView } from '../../../lib/garden-mysteries';
import { MESSAGE_STYLE_PRIVATE_MARKER, SPECIAL_STYLE_IDS } from '../../../lib/garden-message-styles';

const now = Date.UTC(2026, 9, 16, 12);
const day = 24 * HOUR;
const make = () => {
  const g = newGarden('花园', { id: 'a', nick: '甲' }, now);
  join(g, { id: 'b', nick: '乙' }, now);
  g.loc = null;
  return g;
};
let sequence = 0;
const rid = () => `style-request-${String(++sequence).padStart(4, '0')}`;
const act = (g: Garden, actions: Action[], who = 'a', at = now, requestId = rid()) => applyStoryRequest(g, actions, who, requestId, at);
const owned = (g: Garden, who: string) => g.messageStyles?.version === 1 ? g.messageStyles.members[who]?.owned ?? [] : [];
const plant = (plot: number): Action => ({ op: 'plant', plot, species: 'daisy', seed: plot + 1 });
const secretLabels = ['青苔木牌', '雨痕木牌', '花瓣信纸', '亚麻信纸', '藤蔓边', '露珠边', '轻折', '花瓣印', '手写落款'];

// Optimistic play never grants a look, and a missing snapshot stays the ordinary board.
const preview = make();
applyAll(preview, [{ op: 'sign', plot: 0, text: '先写一句', id: 'local-sign' }], 'a', now);
assert.equal(preview.messageStyles, undefined);
assert.equal(preview.signs[0].styleId, PLAIN_STYLE.sign);
assert.equal(paintSign(undefined, preview.signs[0].styleId).fill, plainLook('sign').fill);

// A saved book is enough for the optimistic snapshot. Counters on the client still grant nothing.
const local = make();
local.exploration = { version: 1, cohort: true, members: { a: { veteran: false, stats: { cleanup: { operations: 3, units: 3, days: [1], varieties: [] } }, fresh: {}, credentials: [], keys: [], triggers: [] } } };
local.messageStyles = { version: 1, members: { a: { owned: [PLAIN_STYLE.sign, 'sign:moss'], defaults: { sign: 'sign:moss' } } } };
applyAll(local, [{ op: 'sign', plot: 0, text: '本地预览', id: 'local-moss' }], 'a', now);
assert.equal(local.signs[0].styleId, 'sign:moss');
assert.equal(local.messageStyles.members.a.owned.filter((id) => id === 'sign:moss').length, 1);

// An explicit look the member does not own is refused, and the garden is left untouched.
const refused = make();
const beforeRefused = JSON.stringify(refused);
assert.throws(() => act(refused, [{ op: 'sign', plot: 0, text: '不行', id: 'nope', styleId: 'sign:moss' }]), /还没有这种样子/);
assert.equal(JSON.stringify(refused), beforeRefused);
assert.throws(() => act(refused, [{ op: 'sign', plot: 0, text: '不行', id: 'bad', styleId: 'sign:nope' }]), /还没有这种样子/);
assert.throws(() => act(refused, [{ op: 'sign', plot: 0, text: '不行', id: 'kind', styleId: 'paper:petal' }]), /还没有这种样子/);
assert.throws(() => act(refused, [{ op: 'hide', id: 'bad-note', spot: 'fence', text: '不行', hint: '', styleIds: 'nope' as never }]), /还没有这种样子/);
assert.equal(refused.signs.length, 0);
assert.equal(refused.notes.length, 0);

// Two members earn different looks from the same counters. Nothing is spent.
const split = make();
act(split, [{ op: 'clearLandscape', id: 'native-rock:small' }], 'a');
act(split, [plant(0), plant(1)], 'b');
act(split, [{ op: 'water', plots: [0, 1] }], 'b');
assert.ok(owned(split, 'a').includes('sign:moss'));
assert.ok(owned(split, 'a').includes('border:vine'));
assert.ok(!owned(split, 'a').includes('sign:rain'));
assert.ok(!owned(split, 'a').includes('border:dew'));
assert.ok(owned(split, 'b').includes('sign:rain'));
assert.ok(owned(split, 'b').includes('border:dew'));
assert.ok(!owned(split, 'b').includes('sign:moss'));
assert.equal(split.messageStyles?.looks, undefined, 'render recipes are not stored on the garden');
const petals = split.petals;
act(split, [{ op: 'setMessageStyle', kind: 'sign', styleId: 'sign:moss' }], 'a');
act(split, [{ op: 'sign', plot: 0, text: '青苔上的一句', id: 'moss-1' }], 'a');
act(split, [{ op: 'sign', plot: 1, text: '同一块牌子再用一次', id: 'moss-2' }], 'a');
assert.equal(split.petals, petals, 'a look is not spent');
assert.equal(owned(split, 'a').filter((id) => id === 'sign:moss').length, 1);
assert.equal(split.signs.filter((s) => s.styleId === 'sign:moss').length, 2);

// Changing the default leaves the messages already sent alone.
act(split, [{ op: 'setMessageStyle', kind: 'sign', styleId: PLAIN_STYLE.sign }], 'a');
act(split, [{ op: 'sign', plot: 2, text: '换回普通', id: 'plain-after' }], 'a');
assert.equal(split.signs.find((s) => s.id === 'moss-1')?.styleId, 'sign:moss');
assert.equal(split.signs.find((s) => s.id === 'plain-after')?.styleId, PLAIN_STYLE.sign);
const again = memberView(split, 'a');
assert.equal(again.messageStyles?.members.a.defaults.sign, PLAIN_STYLE.sign);
assert.deepEqual(again.messageStyles, memberView(split, 'a').messageStyles);

// The partner can see the received board, and does not gain the right to use it.
const viewA = memberView(split, 'a');
const viewB = memberView(split, 'b');
assert.deepEqual(Object.keys(viewA.messageStyles!.members), ['a']);
assert.deepEqual(Object.keys(viewB.messageStyles!.members), ['b']);
assert.equal(viewA.exploration, undefined);
assert.equal(viewB.exploration, undefined);
assert.equal(viewA.messageStyles!.looks!['sign:moss'].label, '青苔木牌');
assert.equal(viewB.messageStyles!.looks!['sign:moss'].label, '');
assert.equal(viewB.messageStyles!.looks!['sign:moss'].fill, viewA.messageStyles!.looks!['sign:moss'].fill);
assert.ok(!viewB.messageStyles!.members.b.owned.includes('sign:moss'));
assert.ok(!viewA.messageStyles!.looks!['sign:rain'], 'an unowned look is not offered as a hint');
assert.equal(ownedLooks(viewA.messageStyles, 'a', 'sign').some((look) => look.id === 'sign:rain'), false);
assert.equal(ownedLooks(viewB.messageStyles, 'b', 'sign').some((look) => look.id === 'sign:moss'), false);
assert.equal(ownedLooks(viewB.messageStyles, 'b', 'sign').some((look) => look.id === 'sign:rain'), true);
assert.throws(() => act(split, [{ op: 'setMessageStyle', kind: 'sign', styleId: 'sign:moss' }], 'b'), /还没有这种样子/);
assert.throws(() => act(split, [{ op: 'sign', plot: 3, text: '借来的', id: 'borrowed', styleId: 'sign:moss' }], 'b'), /还没有这种样子/);
assert.equal(split.signs.some((s) => s.id === 'borrowed'), false);

// A hidden note keeps its look for the author only. Finding it shows the look and still does not transfer it.
act(split, [{ op: 'hide', id: 'soft-note', spot: 'fence', text: '篱笆后面', hint: '木桩' }], 'a');
assert.ok(owned(split, 'a').includes('fold:soft'), 'hiding once unlocks the fold for later notes');
act(split, [{ op: 'setMessageStyle', kind: 'fold', styleId: 'fold:soft' }], 'a');
act(split, [{ op: 'hide', id: 'soft-note-2', spot: 'lantern', text: '灯笼里的第二张', hint: '会发光' }], 'a');
assert.equal(split.notes.find((n) => n.id === 'soft-note')?.styleIds?.fold, PLAIN_STYLE.fold);
assert.equal(split.notes.find((n) => n.id === 'soft-note-2')?.styleIds?.fold, 'fold:soft');
const hiddenB = memberView(split, 'b');
const hiddenNote = hiddenB.notes.find((n) => n.id === 'soft-note-2')!;
assert.equal(hiddenNote.text, '');
assert.equal(hiddenNote.styleIds, undefined);
assert.equal(hiddenB.messageStyles!.looks!['fold:soft'], undefined);
assert.equal(JSON.stringify(hiddenB).includes('手写落款'), false);
const foundPetals = split.petals;
act(split, [{ op: 'find', id: 'soft-note-2' }], 'b');
assert.equal(split.petals, foundPetals + 5);
const foundB = memberView(split, 'b');
const opened = foundB.notes.find((n) => n.id === 'soft-note-2')!;
assert.equal(opened.text, '灯笼里的第二张');
assert.equal(opened.styleIds?.fold, 'fold:soft');
assert.equal(foundB.messageStyles!.looks!['fold:soft'].label, '');
assert.ok(!foundB.messageStyles!.members.b.owned.includes('fold:soft'));
assert.ok(owned(split, 'b').includes('stamp:petal'));
assert.ok(!owned(split, 'a').includes('stamp:petal'));
const painted = paintNote(foundB.messageStyles, opened.styleIds);
assert.equal(painted.fold, 'soft');
assert.equal(paintNote(foundB.messageStyles, undefined).fold, 'flat');

// Both people reading a board puts it away and keeps the snapshot.
act(split, [{ op: 'read', ids: ['moss-1'] }], 'b');
const kept = split.signs.find((s) => s.id === 'moss-1')!;
assert.equal(signVisible(split, kept), false);
assert.equal(kept.styleId, 'sign:moss');

// Old letters with no look, and a look id this version does not know, render as the ordinary ones.
const legacy = make();
legacy.signs.push({ id: 'old-sign', plot: 0, text: '以前的木牌', by: 'a', at: now - day, readBy: ['a'] });
legacy.notes.push({ id: 'old-note', spot: 'pot', text: '以前的纸条', hint: '门口', by: 'a', at: now - day });
act(legacy, [{ op: 'sign', plot: 1, text: '新的', id: 'new-sign' }]);
assert.equal(legacy.signs.find((s) => s.id === 'old-sign')?.styleId, undefined);
assert.equal(paintSign(memberView(legacy, 'b').messageStyles, undefined).fill, plainLook('sign').fill);
legacy.signs[0].styleId = 'sign:retired';
const retired = memberView(legacy, 'b');
assert.equal(retired.messageStyles!.looks!['sign:retired'], undefined);
assert.equal(paintSign(retired.messageStyles, 'sign:retired').fill, plainLook('sign').fill);
assert.equal(paintSign(retired.messageStyles, 'sign:retired').trim, '#a8743f');

// Length, hiding place and unread history rules stay the same when a look is attached.
const rules = make();
act(rules, [{ op: 'clearLandscape', id: 'native-rock:small' }]);
const longSign = '字'.repeat(100);
act(rules, [{ op: 'sign', plot: 0, text: longSign, id: 'long-sign', styleId: 'sign:moss' }]);
assert.equal(rules.signs.at(-1)?.text.length, 80);
assert.equal(rules.signs.at(-1)?.styleId, 'sign:moss');
act(rules, [{ op: 'hide', id: 'long-note', spot: 'bush', text: '纸'.repeat(150), hint: '提'.repeat(50), styleIds: { border: 'border:vine' } }]);
const longNote = rules.notes.at(-1)!;
assert.equal(longNote.text.length, 120);
assert.equal(longNote.hint.length, 40);
assert.equal(longNote.styleIds?.border, 'border:vine');
assert.throws(() => act(rules, [{ op: 'hide', id: 'again', spot: 'bush', text: '占位', hint: '' }]), /已经藏/);
assert.throws(() => act(rules, [{ op: 'hide', id: 'nowhere', spot: 'moon', text: '占位', hint: '' }]), /整理掉|藏纸条/);

// A nickname is not the owner. A future counter schema does not invent looks, and a future book is not returned.
const renamed = make();
act(renamed, [{ op: 'clearLandscape', id: 'native-rock:small' }]);
renamed.members[0].nick = '改名';
act(renamed, [plant(0)]);
assert.ok(owned(renamed, 'a').includes('sign:moss'));
assert.equal(owned(renamed, '改名').length, 0);

const futureCounters = make();
futureCounters.exploration = { version: 2, members: {} } as unknown as Garden['exploration'];
act(futureCounters, [plant(0)]);
assert.equal(futureCounters.messageStyles, undefined);
assert.equal(futureCounters.signs.length, 0);

const futureBook = make();
futureBook.messageStyles = { version: 2, secret: '未公开样式' } as unknown as Garden['messageStyles'];
act(futureBook, [plant(0)]);
assert.equal((futureBook.messageStyles as { secret?: string }).secret, '未公开样式');
assert.equal(memberView(futureBook, 'a').messageStyles, undefined);
act(futureBook, [{ op: 'sign', plot: 0, text: '普通回退', id: 'fallback' }]);
assert.equal(futureBook.signs.at(-1)?.styleId, PLAIN_STYLE.sign);

// Veteran care and a second fresh day open different papers for the two members.
const days = make();
days.album.harvested = 4;
act(days, [{ op: 'observe', place: 'meadow' }], 'a', now);
act(days, [{ op: 'observe', place: 'meadow' }], 'a', now + 2 * day);
assert.ok(owned(days, 'a').includes('paper:petal'));
assert.ok(owned(days, 'a').includes('paper:linen'));
assert.ok(!owned(days, 'b').includes('paper:petal'));
assert.ok(!owned(days, 'b').includes('paper:linen'));
assert.equal(memberView(days, 'b').messageStyles!.looks!['paper:petal'], undefined);

// The ordinary client never receives grant names, and the public note does not list them.
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true }).flatMap((entry) => {
    const path = pathJoin(dir, String(entry));
    return path.endsWith('.ts') || path.endsWith('.css') || path.endsWith('.html') ? [path] : [];
  });
}
const clientFiles = [...filesUnder(pathJoin(import.meta.dirname, '../src')), pathJoin(import.meta.dirname, '../index.html')];
for (const file of clientFiles) {
  const source = readFileSync(file, 'utf8');
  assert.equal(source.includes('garden-message-styles'), false, file);
  assert.equal(source.includes(MESSAGE_STYLE_PRIVATE_MARKER), false, file);
  for (const id of SPECIAL_STYLE_IDS) assert.equal(source.includes(id), false, `${id} in ${file}`);
  for (const label of secretLabels) assert.equal(source.includes(label), false, `${label} in ${file}`);
}
for (const entry of CHANGELOG) {
  const text = [entry.title, ...entry.items].join(' ');
  for (const label of secretLabels) assert.equal(text.includes(label), false, entry.id);
  assert.equal(/cleanup|water-plants|veteran/.test(text), false);
}

console.log('message styles: personal looks, snapshots, privacy and plain fallback passed');
