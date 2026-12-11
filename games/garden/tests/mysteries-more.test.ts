// The second set of exploration quests: the dog's letter, the rainbow after rain, the golden fruit and the
// message bottle. Server rules, privacy of the member view, old saves and the procedural rewards.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Mesh, Object3D } from 'three';
import { newGarden, join, applyAll as coreApplyAll, normalize, DECOR, petDecorRadius, ballSpotOk, type Garden, type Action, type DecorKind } from '../src/sim';
import { memberView, mysteryPolicy, MYSTERY_ITEMS, QUESTS, LETTER_AT, SHORE_BOTTLE_AT, RAINBOW_AT, rainyDay } from '../../../lib/garden-mysteries';
import { visibleMarks, BOTTLE_TEXT_MAX, type QuestId, type QuestVerb } from '../src/mysteries';
import { pointWorld } from '../src/islands';
import { AMENITIES } from '../src/manor-amenities';
import { decorModel } from '../src/scene/props';
import { questObjectModel } from '../src/scene/decor-quest';

const HOUR = 3600_000, DAY = 24 * HOUR;
const start = Date.UTC(2026, 9, 15, 10);
let time = start;
const applyAll = (g: Garden, actions: Action[], who: string, now: number) => coreApplyAll(g, actions, who, now, undefined, mysteryPolicy);
const act = (g: Garden, actions: Action[], who = 'a') => applyAll(g, actions, who, ++time);
const make = () => { time = start; const g = newGarden('秘境二', { id: 'a', nick: '甲' }, time); join(g, { id: 'b', nick: '乙' }, time); g.loc = null; return g; };
const quest = (g: Garden, id: QuestId, who = 'a') => g.mysteries?.instances.find((q) => q.questId === id && (q.scope === 'shared' || q.ownerMemberId === who));
const verb = (g: Garden, id: QuestId, v: QuestVerb, who = 'a', text?: string) => act(g, [{ op: 'quest', instanceId: quest(g, id, who)!.id, verb: v, ...(text ? { text } : {}) }], who);
const marks = (g: Garden, who: string, at = time) => visibleMarks(memberView(g, who, at), at);
/** Quest objects apart from the shore bottle (which waits in every two-member garden). */
const own = (g: Garden, who: string) => marks(g, who).filter((k) => k.kind !== 'bottle');
const nextDay = (hour = 10) => { time = Math.floor(time / DAY) * DAY + DAY + hour * HOUR; };

// ---------- 小狗叼来的信 (easy, personal): ball → envelope by the bed → read → dig under the lighthouse ----------
{
  const g = make();
  act(g, [{ op: 'adopt', name: '豆豆' }]);
  for (let day = 0; day < 3 && !quest(g, 'dog_letter'); day++) {
    act(g, [{ op: 'ball' }]); if (!quest(g, 'dog_letter')) act(g, [{ op: 'ball' }]);
    if (!quest(g, 'dog_letter')) { nextDay(); g.pet!.fedUntil = time + DAY; }
  }
  const q = quest(g, 'dog_letter')!;
  assert(q?.progress.envelope, 'the dog fetches the envelope by the third counted game at the latest');
  assert(!quest(g, 'dog_letter', 'b'), 'personal: the partner has no letter');
  assert(!JSON.stringify(memberView(g, 'b').mysteries).includes('dog_letter'), 'nothing about the letter reaches the partner');
  const [envelope] = own(g, 'a');
  assert.equal(envelope.kind, 'envelope'); assert.equal(envelope.verb, 'read');
  assert(!memberView(g, 'a').mysteries!.instances[0].spot, 'quest object positions travel only as marks');
  assert.throws(() => act(g, [{ op: 'questDig', ...pointWorld(LETTER_AT) }]), /挖不到/, 'the heap under the lighthouse needs the letter read');
  verb(g, 'dog_letter', 'read');
  assert(memberView(g, 'a').mysteries!.instances[0].presentation!.letter!.some((l) => l.includes('灯塔')), 'the letter points at the lighthouse');
  assert.deepEqual(own(g, 'a').map((k) => k.kind), ['letter_mound']);
  const w = pointWorld(LETTER_AT);
  assert.throws(() => act(g, [{ op: 'questDig', x: w.x + 2, z: w.z }]), /挖不到/);
  assert.throws(() => act(g, [{ op: 'questDig', x: w.x, z: w.z }], 'b'), /挖不到/);
  act(g, [{ op: 'questDig', x: w.x + 0.2, z: w.z - 0.2 }]);
  assert.equal(q.status, 'claimable');
  verb(g, 'dog_letter', 'claim'); verb(g, 'dog_letter', 'claim');
  assert.equal(g.inventory.old_mailbox, 1);
  assert(g.mysteries!.grants.some((x) => x.itemId === 'old_letter' && x.ownerMemberId === 'a'));
  assert.equal(own(g, 'a').length, 0);
  act(g, [{ op: 'place', id: 'mb', kind: 'old_mailbox', x: 4.5, z: 2, rot: 0 }]);
  assert.equal(g.mysteries!.grants.find((x) => x.itemId === 'old_mailbox')!.placement!.decorId, 'mb');
}

// ---------- 雨后的彩虹 (medium, shared): rainy-day watering and feeding by both → rainbow after the rain → both tap ----------
{
  const g = make();
  g.fish.push({ id: 'f1', kind: 'ryukin', at: time, by: 'a' });
  act(g, [{ op: 'plant', plot: 0, species: 'daisy', seed: 1 }, { op: 'plant', plot: 1, species: 'daisy', seed: 2 }]);
  g.plots[0]!.wateredUntil = 0; g.plots[1]!.wateredUntil = 0;
  act(g, [{ op: 'water', plots: [0] }]); g.fedUntil = 0; act(g, [{ op: 'feed' }]);
  assert(!quest(g, 'after_rain'), 'a dry day finds nothing');
  nextDay(9);
  g.happenings.push({ id: 'rain-test', kind: 'rain', at: time, until: time + 3 * HOUR, claimedBy: [] });
  time += 4 * HOUR; // the rain has stopped, but it is still the rainy day
  g.plots[0]!.wateredUntil = 0; g.fedUntil = 0;
  act(g, [{ op: 'water', plots: [0] }]);
  assert(quest(g, 'after_rain')!.progress.waterA, 'watering on a rainy day counts');
  assert(!memberView(g, 'b').mysteries!.instances.length, 'shared progress stays private until the partner joins in');
  act(g, [{ op: 'feed' }]);
  // Member A opens all 3 hint levels while waiting for B, then marks the quest read.
  const aBeforeRainbow = memberView(g, 'a', time).mysteries!.instances[0];
  for (const level of [1, 2, 3]) act(g, [{ op: 'questHelp', instanceId: aBeforeRainbow.id, level, key: aBeforeRainbow.presentation!.helpKey }]);
  act(g, [{ op: 'questRead', at: time }]);
  g.plots[1]!.wateredUntil = 0;
  act(g, [{ op: 'water', plots: [1] }], 'b');
  assert(!own(g, 'a').length, 'no rainbow before both have done their part');
  assert.throws(() => verb(g, 'after_rain', 'tap'), /不能/);
  act(g, [{ op: 'feed' }], 'b');
  const q = quest(g, 'after_rain')!;
  assert.deepEqual(q.participants, ['a', 'b']);
  const aAtRainbow = memberView(g, 'a', time).mysteries!.instances[0];
  assert.equal(aAtRainbow.presentation!.hintLevel, 0, 'hints reset when the rainbow stage opens instead of revealing level 3');
  assert(aAtRainbow.updatedAt > memberView(g, 'a', time).mysteries!.seen.a, 'partner finishing lights up an unread dot for the rainbow');
  assert.deepEqual(own(g, 'a').map((k) => [k.kind, k.at]), [['rainbow', RAINBOW_AT]]);
  assert(Math.hypot(RAINBOW_AT.x - AMENITIES.woodshop.x, RAINBOW_AT.z - AMENITIES.woodshop.z) > AMENITIES.woodshop.radius + 0.6, 'rainbow stays clear of the woodshop');
  // overnight rain ending early today still counts as a rainy day after it stops
  nextDay(6);
  g.happenings.push({ id: 'overnight-rain', kind: 'storm', at: time - 7 * HOUR, until: time - HOUR, claimedBy: [] });
  assert(rainyDay(g, time), 'overnight rain ending today counts as a rainy day');
  g.happenings.pop();
  // a new shower hides the rainbow until it stops
  g.happenings.push({ id: 'rain-2', kind: 'rain', at: time, until: time + HOUR, claimedBy: [] });
  assert.equal(own(g, 'a').length, 0, 'no rainbow while it rains');
  assert.throws(() => verb(g, 'after_rain', 'tap'), /雨还没停/);
  time += HOUR;
  verb(g, 'after_rain', 'tap');
  assert.equal(own(g, 'a').length, 0); assert.equal(own(g, 'b').length, 1);
  assert.equal(q.status, 'active');
  verb(g, 'after_rain', 'tap', 'b');
  assert.equal(q.status, 'claimable');
  verb(g, 'after_rain', 'claim', 'b');
  assert.equal(g.inventory.rainbow_arch, 1);
}

// ---------- 摇树的果子 (easy, personal): shake one tree three days running → golden fruit → plant → grows next day ----------
{
  const g = make();
  g.trees.push({ id: 't1', kind: 'orange', island: 'home', x: 4.6, z: -2.2, plantedAt: time - 10 * DAY, by: 'a', shaken: {} },
    { id: 't2', kind: 'maple', island: 'home', x: -5.8, z: -1.4, plantedAt: time - 10 * DAY, by: 'a', shaken: {} });
  const shake = (id: string, who = 'a') => act(g, [{ op: 'shakeTree', id }], who);
  shake('t1');
  assert.deepEqual(Object.keys(quest(g, 'golden_fruit')!.progress), ['shake1'], 'the first shake shows the glint');
  shake('t2'); // another tree the same day does not break t1's run
  nextDay(); shake('t1');
  assert(quest(g, 'golden_fruit')!.progress.shake2);
  nextDay(); nextDay(); shake('t1'); // a missed day starts over
  assert(!quest(g, 'golden_fruit')!.progress.shake2 && !quest(g, 'golden_fruit')!.progress.shake3, 'a gap restarts the count');
  nextDay(); shake('t1'); nextDay(); shake('t1');
  const q = quest(g, 'golden_fruit')!;
  assert(q.progress.shake3, 'the third day in a row drops the fruit');
  assert(!quest(g, 'golden_fruit', 'b'), 'personal quest');
  const [fruit] = own(g, 'a');
  assert.equal(fruit.kind, 'golden_fruit');
  assert(Math.hypot(fruit.at.x - 4.6, fruit.at.z + 2.2) < 1, 'the fruit lies by its tree');
  assert.throws(() => verb(g, 'golden_fruit', 'grow'), /不能/);
  verb(g, 'golden_fruit', 'plant');
  assert.equal(own(g, 'a')[0].kind, 'golden_sprout');
  assert.throws(() => verb(g, 'golden_fruit', 'grow'), /明天/, 'the sprout needs a night');
  nextDay(8); verb(g, 'golden_fruit', 'grow');
  verb(g, 'golden_fruit', 'claim');
  assert.equal(g.inventory.golden_tree, 1);
  nextDay(); shake('t1'); nextDay(); shake('t1'); nextDay(); shake('t1');
  assert.equal(g.mysteries!.instances.filter((x) => x.questId === 'golden_fruit').length, 1, 'once only');
  // a tree near the south-east rim still drops the fruit on valid walkable grass rather than off the island
  const edge = make();
  edge.trees.push({ id: 'edge-t', kind: 'orange', island: 'home', x: 7.4, z: 2.3, plantedAt: time - 10 * DAY, by: 'a', shaken: {} });
  for (let d = 0; d < 3; d++) { if (d) nextDay(); act(edge, [{ op: 'shakeTree', id: 'edge-t' }]); }
  const edgeSpot = quest(edge, 'golden_fruit')!.spot!;
  assert(ballSpotOk({ ...edge, trees: [] }, edgeSpot.x, edgeSpot.z), 'golden fruit avoids falling off the island edge');
}

// ---------- 两个人的漂流瓶 (hard, shared): shore bottle → A writes → B finds it next day by the pond and replies → back to A ----------
{
  const g = make();
  const solo = newGarden('一个人', { id: 'a', nick: '甲' }, time);
  assert(!visibleMarks(memberView(solo, 'a'), time).some((k) => k.kind === 'bottle'), 'it takes two');
  const [shore] = marks(g, 'a');
  assert.deepEqual([shore.kind, shore.verb, shore.instanceId], ['bottle', 'search', '']);
  assert.equal(marks(g, 'b')[0].kind, 'bottle', 'either of you can find it');
  const s = pointWorld(SHORE_BOTTLE_AT);
  act(g, [{ op: 'questSearch', x: s.x + 3, z: s.z }]);
  assert(!quest(g, 'message_bottle'), 'searching elsewhere finds nothing');
  act(g, [{ op: 'questSearch', x: s.x, z: s.z }]);
  const q = quest(g, 'message_bottle')!;
  assert.equal(q.participants[0], 'a');
  assert.equal(marks(g, 'b').length, 0, 'the shore is empty once picked up');
  assert.equal(memberView(g, 'a').mysteries!.instances[0].presentation!.write, 'throw');
  assert.throws(() => verb(g, 'message_bottle', 'throw', 'a', '   '), /写一句/);
  assert.throws(() => act(g, [{ op: 'quest', instanceId: q.id, verb: 'throw', text: '嗨' }], 'b'), /无法访问/);
  verb(g, 'message_bottle', 'throw', 'a', `今天的云像棉花糖\u0007${'。'.repeat(80)}`);
  assert.equal([...q.texts!.throwA].length, BOTTLE_TEXT_MAX, 'one plain line, cut to the bottle size');
  assert(!q.texts!.throwA.includes('\u0007'));
  assert(!JSON.stringify(memberView(g, 'b', time)).includes('棉花糖'), 'the line stays in the bottle until it is found');
  assert(!(memberView(g, 'b', time).mysteries!.marks ?? []).length, 'raw memberView withholds the drifting bottle mark until arrival day');
  assert.equal(marks(g, 'b').length, 0, 'the bottle takes a night to drift');
  assert.throws(() => act(g, [{ op: 'quest', instanceId: q.id, verb: 'find' }], 'b'), /无法访问/);
  nextDay(7);
  const [drift] = marks(g, 'b');
  assert.deepEqual([drift.kind, drift.verb, drift.instanceId], ['drift_bottle', 'find', q.id]);
  assert.equal(drift.at.island, 'home');
  assert(!JSON.stringify(drift).includes('棉花糖'));
  assert.equal(marks(g, 'a').length, 0, 'the writer does not find their own bottle');
  assert.throws(() => act(g, [{ op: 'quest', instanceId: q.id, verb: 'find' }]), /不能/);
  act(g, [{ op: 'quest', instanceId: q.id, verb: 'find' }], 'b');
  const bView = memberView(g, 'b', time).mysteries!.instances[0].presentation!;
  assert.deepEqual(bView.messages, [{ mine: false, text: q.texts!.throwA }]);
  assert.equal(bView.write, 'reply');
  verb(g, 'message_bottle', 'reply', 'b', '那我们明天一起看云');
  assert(!JSON.stringify(memberView(g, 'a', time)).includes('一起看云'), 'the reply is a surprise until it drifts back');
  assert(!(memberView(g, 'a', time).mysteries!.marks ?? []).length, 'raw memberView withholds the reply mark until arrival day');
  assert.equal(marks(g, 'a').length, 0);
  nextDay(7);
  assert.equal(marks(g, 'a')[0].kind, 'drift_bottle');
  verb(g, 'message_bottle', 'find');
  assert.equal(q.status, 'claimable');
  assert.deepEqual(memberView(g, 'a', time).mysteries!.instances[0].presentation!.messages!.map((m) => m.mine), [true, false]);
  assert(memberView(g, 'b', time).mysteries!.instances[0].presentation!.lines.some((l) => l.includes('看到')), 'partner view updates once the reply is found');
  verb(g, 'message_bottle', 'claim');
  assert.equal(g.inventory.glass_bottle, 1);
  assert(!marks(g, 'a').length && !marks(g, 'b').length, 'no second bottle on the shore');
}

// ---------- old saves, wire shape, assets ----------
{
  const old = make();
  // a v2 save from before these quests: no streaks, marks or quest object fields
  old.mysteries = { version: 2, sequence: 4, instances: [], grants: [], fragments: {}, receipts: {}, seen: {} };
  normalize(old, time);
  assert.equal(old.mysteries!.version, 2);
  assert.doesNotThrow(() => memberView(old, 'a'));
  assert.equal(memberView(JSON.parse(JSON.stringify(old)) as Garden, 'a').mysteries!.marks!.length, 1, 'the shore bottle shows in an old two-member garden');
  assert.throws(() => act(old, [{ op: 'quest', instanceId: 'x', verb: 'tap' }]), /无法访问/);
}
for (const kind of ['old_mailbox', 'rainbow_arch', 'golden_tree', 'glass_bottle'] as DecorKind[]) {
  assert(DECOR.find((d) => d.kind === kind)!.questOnly, `${kind} is never sold`);
  assert(!MYSTERY_ITEMS.some((it) => it.name === DECOR.find((d) => d.kind === kind)!.name), 'the public decor name does not give the reward away');
  const model: Object3D = decorModel(kind);
  assert(model.children.length, `${kind} builds without network or DOM`);
}
assert.equal(petDecorRadius('rainbow_arch'), petDecorRadius('arch'), 'the rainbow arch keeps the same clearance as the rose arch');
// Shared geometries reused across instances must carry userData.shared so World.clearGroup never disposes them.
{
  const seen = new Map<unknown, Mesh>();
  const models: Object3D[] = [
    decorModel('golden_tree'), decorModel('golden_tree'),
    decorModel('glass_bottle'), decorModel('glass_bottle'),
    questObjectModel('golden_fruit'), questObjectModel('golden_sprout'),
    questObjectModel('bottle'), questObjectModel('drift_bottle'),
  ];
  for (const root of models) {
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const prior = seen.get(o.geometry);
      if (prior) {
        assert.equal(prior.userData.shared, true, 'first mesh using a shared geometry must set userData.shared');
        assert.equal(o.userData.shared, true, 'every mesh reusing a shared geometry must set userData.shared');
      } else seen.set(o.geometry, o);
    });
  }
}
for (const kind of ['envelope', 'letter_mound', 'rainbow', 'golden_fruit', 'golden_sprout', 'bottle', 'drift_bottle'] as const) assert(questObjectModel(kind).children.length, kind);
for (const it of MYSTERY_ITEMS) assert(existsSync(new URL(`../public/${it.icon}`, import.meta.url)), `${it.id} has a real icon`);
for (const d of QUESTS) assert(d.rewards.every((id) => MYSTERY_ITEMS.some((it) => it.id === id)));
console.log('Mysteries, second set: dog letter, rainbow after rain, golden fruit run, message bottle round trip; privacy, old saves and procedural rewards passed.');
