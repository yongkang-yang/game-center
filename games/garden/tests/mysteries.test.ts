import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Object3D } from 'three';
import { newGarden, join, applyAll, apply, normalize, needsWaterFrom, progress, type Garden, type Action } from '../src/sim';
import { LANDSCAPE } from '../src/landscape';
import { memberView, applyRequest, nextQuestStep, emptyMysteries, MYSTERY_ITEMS, QUESTS, CHEST_AT, MAP_X, type QuestId, type QuestVerb } from '../src/mysteries';
import { decorModel } from '../src/scene/props';

const now = Date.UTC(2026, 9, 15, 12);
const make = () => { const g = newGarden('秘境', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); g.loc = null; return g; };
let time = now;
const act = (g: Garden, actions: Action[], who = 'a') => applyAll(g, actions, who, ++time);
const quest = (g: Garden, id: QuestId, who = 'a') => g.mysteries!.instances.find((q) => q.questId === id && (q.scope === 'shared' || q.ownerMemberId === who))!;
const step = (g: Garden, id: QuestId, verb: QuestVerb, who = 'a') => act(g, [{ op: 'quest', instanceId: quest(g, id, who).id, verb }], who);
const g = make();
// ---------- 石头下的秘密 (easy): key under the big stone → dig the chest under the tree → open it ----------
act(g, [{ op: 'clearLandscape', id: 'native-rock:large' }]);
assert.equal(g.petals, 42, 'BD202 economics unchanged');
assert(quest(g, 'stone_secret'));
const privateId = quest(g, 'stone_secret').id;
assert.equal(memberView(g, 'b').mysteries!.instances.length, 0);
assert(!JSON.stringify(memberView(g, 'b')).includes(privateId));
assert.throws(() => act(g, [{ op: 'quest', instanceId: privateId, verb: 'open' }], 'b'), /无法访问/);
assert.throws(() => memberView(g, 'outsider'), /成员/);
assert.throws(() => step(g, 'stone_secret', 'open'), /挖出来/);
assert.throws(() => act(g, [{ op: 'questDig', x: CHEST_AT.x + 2, z: CHEST_AT.z }]), /挖不到/);
assert.throws(() => act(g, [{ op: 'questDig', x: CHEST_AT.x, z: CHEST_AT.z }], 'b'), /挖不到/, 'the partner has no key');
act(g, [{ op: 'questDig', x: CHEST_AT.x + 0.3, z: CHEST_AT.z - 0.2 }]);
step(g, 'stone_secret', 'open');
assert.equal(quest(g, 'stone_secret').status, 'claimable');
step(g, 'stone_secret', 'claim'); step(g, 'stone_secret', 'claim');
assert.equal(g.inventory.ancient_chest, 1);
assert.equal(memberView(g, 'a').mysteries!.grants.find((x) => x.itemId === 'ancient_chest')!.sourceInstanceId, privateId, 'the owner retains their own reward attribution');
assert.equal(g.mysteries!.grants.filter((x) => x.itemId === 'old_key_record').length, 1);
assert(!memberView(g, 'b').mysteries!.grants.some((x) => x.itemId === 'old_key_record'));
assert(!JSON.stringify(memberView(g, 'b')).includes(privateId), 'shared decor must not leak its personal source instance');

// ---------- 失落的藏宝图 (hard): luck while tidying, then harvest, then feed the fish, then dig at the X ----------
act(g, [{ op: 'plant', plot: 0, species: 'daisy', seed: 2 }, { op: 'water', plots: [0] }]);
assert(!quest(g, 'lost_map'), 'planting and watering no longer hand out map pieces');
const tidy = LANDSCAPE.filter((x) => x.kind === 'flower' || x.kind === 'stone').map((x) => x.id).filter((id) => !g.cleared.includes(id));
let tries = 0;
while (!quest(g, 'lost_map') && tries < 6) act(g, [{ op: 'clearLandscape', id: tidy[tries++] }]);
assert(quest(g, 'lost_map'), 'the first piece turns up by the sixth tidy-up at the latest');
assert.equal(Object.keys(quest(g, 'lost_map').progress).length, 1);
g.plots[0]!.growth = 100; act(g, [{ op: 'harvest', plots: [0] }]);
assert(quest(g, 'lost_map').progress.map_fragment_2, 'harvesting gives the second piece');
g.fedUntil = 0; act(g, [{ op: 'feed' }]);
assert(quest(g, 'lost_map').progress.map_fragment_3, 'feeding the fish gives the third');
assert.throws(() => act(g, [{ op: 'questDig', x: MAP_X.x + 1.5, z: MAP_X.z }]), /挖不到/);
act(g, [{ op: 'questDig', x: MAP_X.x, z: MAP_X.z + 0.4 }]);
step(g, 'lost_map', 'claim'); step(g, 'lost_map', 'claim');
assert.equal(g.inventory.crystal_tree, 1);

// ---------- 两颗星星 (medium, shared): seeds found watering at night, planted and hand-watered by each ----------
const night = Date.UTC(2026, 9, 15, 21) - now; // the garden is on UTC here
time += night;
act(g, [{ op: 'plant', plot: 2, species: 'tulip', seed: 1 }]);
time -= night - 1_000; act(g, [{ op: 'water', plots: [2] }]); time += night;
assert(!g.mysteries!.instances.some((q) => q.questId === 'two_stars'), 'daytime watering finds nothing');
g.plots[2]!.wateredUntil = 0;
act(g, [{ op: 'water', plots: [2] }]);
assert(quest(g, 'two_stars').progress.seedA, 'a seed at night');
assert.equal(memberView(g, 'b').mysteries!.instances.find((q) => q.questId === 'two_stars')!.id, quest(g, 'two_stars').id, 'shared with the partner');
assert.throws(() => act(g, [{ op: 'plant', plot: 3, species: 'starlight', seed: 1 }], 'b'), /星光种子/);
act(g, [{ op: 'plant', plot: 3, species: 'starlight', seed: 1 }]);
assert.throws(() => act(g, [{ op: 'plant', plot: 4, species: 'starlight', seed: 1 }]), /星光种子/, 'one seed each');
act(g, [{ op: 'plant', plot: 5, species: 'daisy', seed: 1 }], 'b'); g.plots[5]!.wateredUntil = 0;
act(g, [{ op: 'water', plots: [5] }], 'b');
assert(quest(g, 'two_stars').progress.seedB, 'the partner finds theirs');
act(g, [{ op: 'plant', plot: 6, species: 'starlight', seed: 2 }], 'b');
assert.throws(() => act(g, [{ op: 'water', plots: [3] }], 'b'), /亲手/, 'only its gardener waters a starlight');
assert(needsWaterFrom(g.plots[3]!, 'a', time) && !needsWaterFrom(g.plots[3]!, 'b', time), 'a dry starlight asks only its gardener for water');
for (const [plot, who] of [[3, 'a'], [6, 'b']] as const) for (let k = 0; k < 3; k++) {
  g.plots[plot]!.wateredUntil = Math.min(g.plots[plot]!.wateredUntil, time); act(g, [{ op: 'water', plots: [plot] }], who); time += 1.5 * 3600_000;
}
act(g, [{ op: 'nick', nick: '乙的新昵称' }], 'b');
assert.equal(quest(g, 'two_stars').status, 'claimable', 'both starlights bloomed');
assert(progress(g.plots[3]!, time).stage === 4 && !needsWaterFrom(g.plots[3]!, 'a', time), 'a bloomed starlight wants picking, not water');
step(g, 'two_stars', 'claim', 'b'); step(g, 'two_stars', 'claim');
assert.equal(g.inventory.twin_star_lamp, 1);
const badge = g.mysteries!.grants.find((x) => x.itemId === 'twin_star_badge')!;
assert.deepEqual(badge.nicknameSnapshot, ['甲', '乙的新昵称']);
act(g, [{ op: 'nick', nick: '再改名' }], 'b');
assert.deepEqual(badge.nicknameSnapshot, ['甲', '乙的新昵称']);
act(g, [{ op: 'place', id: 'prize', kind: 'ancient_chest', x: 4.5, z: 2, rot: .5 }]);
assert.equal(g.mysteries!.grants.find((x) => x.itemId === 'ancient_chest')!.placement!.decorId, 'prize');
assert(memberView(g, 'b').decor.some((d) => d.id === 'prize'));
act(g, [{ op: 'pickup', id: 'prize' }], 'b');
assert.equal(g.inventory.ancient_chest, 1); assert.equal(g.mysteries!.grants.find((x) => x.itemId === 'ancient_chest')!.placedAt, null);
for (const kind of ['ancient_chest', 'twin_star_lamp', 'crystal_tree'] as const) {
  assert.throws(() => act(g, [{ op: 'buyDecor', kind }]), /探索/);
  const model: Object3D = decorModel(kind);
  assert(model.children.length, `${kind} procedural fallback exists without network or DOM`);
}
const reloaded = JSON.parse(JSON.stringify(g)) as Garden;
assert.equal(memberView(reloaded, 'a').mysteries!.instances.filter((q) => q.status === 'completed').length, 3);
assert(!JSON.stringify(memberView(reloaded, 'b').mysteries).includes('lost_map'));
assert.deepEqual(memberView(reloaded, 'b').mysteries!.fragments, {});
assert.deepEqual(memberView(reloaded, 'b').mysteries!.receipts, {});
// version 1 progress starts over
const v1 = make(); (v1 as unknown as { mysteries: unknown }).mysteries = { version: 1, sequence: 3, instances: [{ id: 'x' }], grants: [], fragments: {}, receipts: {}, seen: {} };
normalize(v1, now);
assert.equal(v1.mysteries!.version, 2); assert.equal(v1.mysteries!.instances.length, 0);
const retry = make(), actions: Action[] = [{ op: 'clearLandscape', id: 'native-rock:large' }];
applyRequest(retry, actions, 'a', 'same-request-123', ++time, applyAll);
const snapshot = JSON.stringify(retry);
applyRequest(retry, actions, 'a', 'same-request-123', ++time, applyAll);
assert.equal(JSON.stringify(retry), snapshot, 'transport retry changes no game state');
assert.throws(() => applyRequest(retry, [], 'outsider', 'same-request-123', time, applyAll), /成员/);
// an older page without request ids still works (just without retry de-duplication)
assert.doesNotThrow(() => applyRequest(retry, [], 'a', '', time, applyAll));
assert.throws(() => apply(retry, { op: 'clearLandscape', id: 'native-rock:large' }, 'a', time), /已经/);
// ---------- the one big stone is shared: once it's gone, the other member's key is under any stone ----------
{
  const r = make(), q = (who: string) => r.mysteries?.instances.find((x) => x.questId === 'stone_secret' && x.ownerMemberId === who);
  act(r, [{ op: 'clearLandscape', id: 'rim-stone:0' }], 'b');
  assert(!q('b'), 'small stones hide nothing while the big stone is still there');
  act(r, [{ op: 'clearLandscape', id: 'native-rock:large' }], 'a');
  assert(q('a')?.progress.key && !q('b'), 'the big stone gives its mover the key');
  act(r, [{ op: 'clearLandscape', id: 'bed-tuft:0' }], 'b');
  assert(!q('b'), 'weeds are not stones');
  act(r, [{ op: 'clearLandscape', id: 'rim-stone:1' }], 'b');
  assert(q('b')?.progress.key, 'with the big stone gone, the partner finds the key under another stone');
  assert.notEqual(q('a')!.id, q('b')!.id, 'each keeps a personal quest');
}

// ---------- 「花园需要你」: the next step of a quest under way ----------
{
  const n = make(), who = 'a';
  assert.equal(nextQuestStep(n, who), null, 'nothing to nudge before any quest starts');
  act(n, [{ op: 'clearLandscape', id: 'native-rock:large' }]);
  assert.equal(nextQuestStep(n, who)?.tool, 'dig');
  assert.equal(nextQuestStep(n, 'b'), null, "a personal quest never nudges the partner");
  act(n, [{ op: 'questDig', x: CHEST_AT.x, z: CHEST_AT.z }]);
  assert.match(nextQuestStep(n, who)!.text, /木箱/);
  step(n, 'stone_secret', 'open');
  assert.equal(nextQuestStep(n, who), null, 'claimable quests are covered by the reward chip');
  const m = make();
  (m.mysteries ??= emptyMysteries()).fragments.a = { map_fragment_1: { memberId: 'a', eventId: 'x', at: now } };
  act(m, [{ op: 'clearLandscape', id: 'rim-stone:2' }]);
  assert.equal(nextQuestStep(m, who)?.tool, 'harvest');
  quest(m, 'lost_map').progress.map_fragment_2 = { memberId: 'a', eventId: 'y', at: now };
  assert.match(nextQuestStep(m, who)!.text, /喂/);
  assert.equal(nextQuestStep(m, who)!.tool, 'feed');
  quest(m, 'lost_map').progress.map_fragment_3 = { memberId: 'a', eventId: 'z', at: now };
  assert.match(nextQuestStep(m, who)!.text, /叉号/);
  assert.equal(nextQuestStep(memberView(m, 'b'), 'b'), null, 'the member view only nudges your own quests');
  assert.equal(nextQuestStep(memberView(m, 'a'), 'a')?.tool, 'dig', 'works on the view the client actually has');
}

for (const it of MYSTERY_ITEMS) assert(existsSync(new URL(`../public/${it.icon}`, import.meta.url)), `${it.id} has a real icon`);
assert.equal(new Set(MYSTERY_ITEMS.map((x) => x.id)).size, MYSTERY_ITEMS.length);
for (const d of QUESTS) assert(d.rewards.every((id) => MYSTERY_ITEMS.some((it) => it.id === id)));
console.log('Mysteries v2: chest dig/open, map pieces + X dig, night starlight seeds planted and hand-watered; privacy, distinct members, fallback, valid events, idempotent grants, placement, reload and assets passed.');
