import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join as pathJoin } from 'node:path';
import { applyAll, HOUR, join, newGarden, signVisible, type Action, type Garden } from '../src/sim';
import { CHANGELOG } from '../src/changelog';
import { LETTER_RATIO, PLAIN_STYLE, ownedLooks, styleOptions, paintNote, paintSign, paperMarkSvg, paperPieces, paperSafeArea, plainLook } from '../src/message-styles';
import { emptyMysteries } from '../src/mysteries';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { memberView } from '../../../lib/garden-mysteries';
import { MESSAGE_STYLE_PRIVATE_MARKER, SPECIAL_STYLE_IDS, styleFrame } from '../../../lib/garden-message-styles';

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
const secretLabels = ['青苔木牌', '雨痕木牌', '花瓣信纸', '亚麻信纸', '花语信纸', '爪印信纸', '水纹信纸', '猫爪信纸', '花边信纸', '星光信纸', '雨滴信纸', '晶露信纸', '压花信纸', '藤蔓边', '露珠边', '轻折', '花瓣印', '手写落款'];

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
assert.ok(hiddenB.messageStyles?.catalog?.some((option) => option.look.label === '手写落款'), 'catalog is public without revealing the hidden note');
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
assert.equal(memberView(days, 'a').messageStyles!.looks!['paper:petal'].frame, 'petal');
assert.equal(paintNote(undefined, undefined).frame, 'plain');
const dropped = memberView(days, 'a');
delete (dropped.messageStyles!.looks!['paper:petal'] as { frame?: string }).frame;
assert.equal(paintNote(dropped.messageStyles, { paper: 'paper:petal' }).frame, 'plain');

// Reward papers stay personal. Seeing one does not add it to the other member's choices.
const rewardStat = { operations: 1, units: 1, days: [1], varieties: ['daisy'] as string[] };
const papers = make();
papers.exploration = { version: 1, cohort: true, members: {
  a: { veteran: false, stats: {
    harvest: { operations: 2, units: 2, days: [1], varieties: ['daisy', 'rose'] },
    feedPet: rewardStat, feedFish: { ...rewardStat, varieties: ['ryukin'] }, cat: { ...rewardStat, varieties: ['cat'] },
    hideNote: { ...rewardStat, varieties: ['note'] },
  }, fresh: {}, credentials: [], keys: [], triggers: [] },
  b: { veteran: false, stats: {}, fresh: {}, credentials: [], keys: [], triggers: [] },
} };
act(papers, [{ op: 'observe', place: 'meadow' }], 'a');
for (const id of ['paper:flower-language', 'paper:paw', 'paper:water', 'paper:cat', 'paper:folded-flower']) {
  assert.ok(owned(papers, 'a').includes(id), id);
  assert.equal(owned(papers, 'b').includes(id), false, id);
}
act(papers, [{ op: 'adopt', name: 'Golden' }], 'b');
act(papers, [{ op: 'petPet' }, { op: 'petPet' }], 'b');
assert.equal(owned(papers, 'b').includes('paper:cat'), false);
act(papers, [{ op: 'petPet' }], 'b');
assert.ok(owned(papers, 'b').includes('paper:cat'));
assert.equal(owned(papers, 'a').includes('paper:pressed'), false);
assert.equal(owned(papers, 'a').includes('paper:starlight'), false);
assert.equal(styleFrame('paper:petal'), 'petal');
assert.equal(styleFrame('paper:pressed'), 'pressed');
assert.notEqual(styleFrame('paper:petal'), styleFrame('paper:pressed'));
assert.equal(SPECIAL_STYLE_IDS.includes('paper:pressed'), false);
act(papers, [{ op: 'setMessageStyle', kind: 'paper', styleId: 'paper:paw' }], 'a');
act(papers, [{ op: 'hide', id: 'paw-note', spot: 'fence', text: '爪印旁边的一句\n第二行还在', hint: '篱笆' }], 'a');
assert.equal(papers.notes.find((n) => n.id === 'paw-note')?.styleIds?.paper, 'paper:paw');
act(papers, [{ op: 'setMessageStyle', kind: 'paper', styleId: PLAIN_STYLE.paper }], 'a');
act(papers, [{ op: 'hide', id: 'plain-note', spot: 'lantern', text: '换回普通纸', hint: '' }], 'a');
assert.equal(papers.notes.find((n) => n.id === 'paw-note')?.styleIds?.paper, 'paper:paw');
assert.equal(papers.notes.find((n) => n.id === 'plain-note')?.styleIds?.paper, PLAIN_STYLE.paper);
act(papers, [{ op: 'find', id: 'paw-note' }], 'b');
const pawView = memberView(papers, 'b');
assert.equal(pawView.notes.find((n) => n.id === 'paw-note')?.styleIds?.paper, 'paper:paw');
assert.equal(pawView.messageStyles!.looks!['paper:paw'].label, '');
assert.equal(pawView.messageStyles!.looks!['paper:paw'].frame, 'paw');
assert.equal(pawView.messageStyles!.members.b.owned.includes('paper:paw'), false);
assert.equal(ownedLooks(pawView.messageStyles, 'b', 'paper').some((look) => look.id === 'paper:paw'), false);
assert.equal(paintNote(pawView.messageStyles, pawView.notes.find((n) => n.id === 'paw-note')?.styleIds).frame, 'paw');
assert.throws(() => act(papers, [{ op: 'setMessageStyle', kind: 'paper', styleId: 'paper:paw' }], 'b'), /还没有这种样子/);
assert.throws(() => act(papers, [{ op: 'hide', id: 'borrowed-paper', spot: 'pot', text: '借来的纸', hint: '', styleIds: { paper: 'paper:paw' } }], 'b'), /还没有这种样子/);

// Browsing a locked catalog entry never grants it or reveals another member's defaults.
assert.equal(memberView(papers, 'b').messageStyles?.catalog?.some((option) => option.look.kind === 'border'), false);
const catalogB = styleOptions(memberView(papers, 'b').messageStyles, 'b', 'paper');
assert.equal(catalogB.length, 12, 'ordinary, linen and ten illustrated sheets');
assert.equal(catalogB.find((option) => option.look.id === 'paper:water')?.requirement, '喂一次鱼就能解锁');
assert.equal(catalogB.find((option) => option.look.id === 'paper:water')?.owned, false);
assert.ok(catalogB.find((option) => option.look.id === 'paper:pressed')?.requirement.startsWith('暂未开放'));
assert.equal(catalogB.find((option) => option.look.id === 'paper:pressed')?.owned, false);
assert.equal(catalogB.find((option) => option.look.id === 'paper:usual')?.owned, true);
assert.equal(memberView(papers, 'b').messageStyles?.members.a, undefined);
for (const kind of ['fold', 'stamp', 'signature'] as const) {
  assert.ok(styleOptions(memberView(make(), 'b').messageStyles, 'b', kind).some((option) => !option.owned && option.requirement));
}
assert.equal(styleOptions(undefined, 'b', 'paper').length, 1, 'old servers remain compatible');

const frames = ['petal', 'language', 'paw', 'ripple', 'cat', 'lace', 'star', 'rain', 'crystal', 'pressed'];
const marks = frames.map((frame) => paperMarkSvg(frame));
assert.equal(new Set(marks).size, frames.length);
assert.equal(paperMarkSvg('plain'), '');
assert.equal(paperMarkSvg('missing'), '');
assert.ok(paperMarkSvg('petal').includes('data-mark="sakura"'));
assert.ok(paperMarkSvg('petal').includes('data-mark="bird"'));
assert.equal(paperMarkSvg('petal').includes('pressed-bloom'), false);
assert.equal(paperMarkSvg('petal').includes('data-mark="vein"'), false);
assert.ok(paperMarkSvg('pressed').includes('data-mark="pressed-bloom"'));
assert.ok(paperMarkSvg('pressed').includes('data-mark="vein"'));
assert.equal(paperMarkSvg('pressed').includes('sakura'), false);
assert.equal(paperMarkSvg('pressed').includes('data-mark="bird"'), false);
for (const mark of marks) assert.equal(mark.includes('paper:'), false);
assert.equal(marks.some((mark) => /https?:|<image|href=/.test(mark)), false);
// Every render gets its own filter ids, so a hidden copy of the same sheet never owns the defs.
const ids = (mark: string) => [...mark.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
assert.equal(ids(paperMarkSvg('petal')).some((id) => ids(paperMarkSvg('petal')).includes(id)), false);

// Whole-sheet layout: pieces sit in edges and corners, never over the writing area, under 15% of the sheet.
for (const frame of ['plain', ...frames]) {
  const safe = paperSafeArea(frame);
  for (const height of [LETTER_RATIO * 100, 180]) {
    const write = { x0: safe.left, x1: 100 - safe.right, y0: safe.top, y1: height - safe.bottom };
    assert.ok(write.x1 - write.x0 >= 80, `${frame} keeps a full writing line`);
    assert.ok(write.y1 - write.y0 >= height * 0.5, `${frame} keeps most of the sheet for writing`);
    let area = 0;
    for (const piece of paperPieces(frame)) {
      const h = (piece.w * piece.box[1]) / piece.box[0];
      area += piece.w * h;
      const left = piece.at === 'tl' || piece.at === 'bl' || piece.at === 'l';
      const x0 = left ? piece.x : 100 - piece.x - piece.w;
      const y0 = piece.at === 'l' || piece.at === 'r' ? (piece.y / 100) * height : piece.at[0] === 't' ? piece.y : height - piece.y - h;
      const box = { x0, x1: x0 + piece.w, y0, y1: y0 + h };
      assert.ok(box.x0 >= 0 && box.x1 <= 100 && box.y0 >= 0 && box.y1 <= height, `${frame} ${piece.at} stays on the sheet`);
      const overlaps = box.x0 < write.x1 && box.x1 > write.x0 && box.y0 < write.y1 && box.y1 > write.y0;
      assert.equal(overlaps, false, `${frame} ${piece.at} piece covers the writing area`);
    }
    assert.ok(area <= 0.15 * 100 * height, `${frame} decorations ${(area / height).toFixed(1)}% of the sheet`);
  }
}
assert.deepEqual(paperPieces('missing'), []);
assert.deepEqual(paperSafeArea('missing'), paperSafeArea('plain'));

const stars = make();
stars.mysteries = emptyMysteries();
stars.mysteries.instances.push({
  id: 'two_stars:garden', questId: 'two_stars', version: 2, scope: 'shared', ownerMemberId: null, status: 'active',
  progress: { bloomA: { memberId: 'a', eventId: 'bloom-a', at: now } }, participants: ['a', 'b'], createdAt: now, updatedAt: now,
});
act(stars, [{ op: 'observe', place: 'meadow' }], 'a');
assert.ok(owned(stars, 'a').includes('paper:starlight'));
assert.equal(owned(stars, 'b').includes('paper:starlight'), false);
assert.equal(owned(stars, 'a').includes('paper:raindrop'), false);
assert.equal(memberView(stars, 'b').messageStyles!.looks!['paper:starlight'], undefined);
stars.mysteries!.grants.push({
  grantId: 'lamp', itemId: 'twin_star_lamp', scope: 'shared', ownerMemberId: null, sourceInstanceId: 'two_stars:garden',
  sourceQuest: 'two_stars', claimedAt: now, placedAt: null, placement: null,
});
act(stars, [plant(0)], 'a');
assert.ok(owned(stars, 'a').includes('paper:raindrop'));
assert.equal(owned(stars, 'b').includes('paper:raindrop'), false);

const crystal = make();
crystal.mysteries = emptyMysteries();
crystal.mysteries.instances.push({
  id: 'lost_map:a', questId: 'lost_map', version: 2, scope: 'personal', ownerMemberId: 'a', status: 'active',
  progress: { map_fragment_1: { memberId: 'a', eventId: 'map-1', at: now } }, participants: ['a'], createdAt: now, updatedAt: now,
});
crystal.mysteries.grants.push(
  { grantId: 'tree', itemId: 'crystal_tree', scope: 'shared', ownerMemberId: null, sourceInstanceId: 'lost_map:a', sourceQuest: 'lost_map', claimedAt: now, placedAt: null, placement: null },
  { grantId: 'chest', itemId: 'ancient_chest', scope: 'shared', ownerMemberId: null, sourceInstanceId: 'stone_secret:a', sourceQuest: 'stone_secret', claimedAt: now, placedAt: null, placement: null },
);
act(crystal, [{ op: 'observe', place: 'meadow' }], 'a');
assert.ok(owned(crystal, 'a').includes('paper:crystal'));
assert.equal(owned(crystal, 'b').includes('paper:crystal'), false);
assert.equal(owned(crystal, 'a').includes('paper:pressed'), false);
assert.equal(memberView(crystal, 'b').messageStyles!.looks!['paper:crystal'], undefined);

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
  assert.equal(source.includes('paper:pressed'), false, file);
  for (const label of secretLabels) assert.equal(source.includes(label), false, `${label} in ${file}`);
}
for (const entry of CHANGELOG) {
  const text = [entry.title, ...entry.items].join(' ');
  for (const label of secretLabels) assert.equal(text.includes(label), false, entry.id);
  assert.equal(/cleanup|water-plants|veteran/.test(text), false);
}

console.log('message styles: personal looks, snapshots, privacy and plain fallback passed');
