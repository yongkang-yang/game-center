import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { newGarden, join, applyAll, HOUR, speciesOf, PETS_COUNTED, PLAYS_COUNTED, regrown, regrowReward, type Garden, type Action } from '../src/sim';
import { HOME } from '../src/islands';
import { LANDSCAPE, LANDSCAPE_VERSION, landscapeItem } from '../src/landscape';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { memberView } from '../../../lib/garden-mysteries';
import { EXPLORATION_PRIVATE_MARKER, GATES, memberExploration } from '../../../lib/garden-exploration';
import type { ExplorationKind } from '../src/exploration';
import { update, type Sql } from '../../../lib/garden-store';

const now = Date.UTC(2026, 9, 16, 12), day = 24 * HOUR;
const make = () => { const g = newGarden('花园', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); g.loc = null; return g; };
let sequence = 0;
const rid = (prefix = 'explore-request') => `${prefix}-${String(++sequence).padStart(4, '0')}`;
const act = (g: Garden, actions: Action[], who = 'a', at = now, requestId = rid()) => applyStoryRequest(g, actions, who, requestId, at);
const row = (g: Garden, who = 'a') => memberExploration(g, who);
const stat = (g: Garden, kind: ExplorationKind, who = 'a') => row(g, who)?.stats[kind];
const trigger = (g: Garden, id: string, who = 'a') => row(g, who)?.triggers.find((t) => t.id === id);
const plant = (plot: number, species: 'daisy' | 'tulip' = 'daisy', seed = plot + 1): Action => ({ op: 'plant', plot, species, seed });

// Optimistic rules and offline settlement do not invent a personal tally.
const preview = make();
applyAll(preview, [plant(0)], 'a', now);
assert.equal(preview.exploration, undefined, 'client preview cannot record participation');
const settled = make();
act(settled, [plant(0)]);
const beforeOffline = JSON.stringify(row(settled));
act(settled, [], 'a', now + 40 * day);
assert.equal(JSON.stringify(row(settled)), beforeOffline, 'time passing records no new care');

// A and B keep separate counts. The first member to reach a threshold is the first trigger.
const batch = make();
act(batch, [plant(0), plant(1)]);
act(batch, [{ op: 'water', plots: [0, 1] }], 'a', now, 'explore-batch-water1');
assert.equal(stat(batch, 'plant')?.operations, 2);
assert.equal(stat(batch, 'plant', 'b'), undefined);
assert.equal(stat(batch, 'water')?.operations, 1, 'one click is one operation');
assert.equal(stat(batch, 'water')?.units, 2, 'each successfully watered plant counts');
assert.deepEqual(stat(batch, 'water')?.varieties, ['daisy']);
assert.equal(stat(batch, 'water')?.days.length, 1);
assert.equal(trigger(batch, 'water-plants')?.at, now);
assert.equal(trigger(batch, 'water-plants', 'b'), undefined);
assert.equal(act(batch, [{ op: 'water', plots: [0, 1] }], 'a', now, 'explore-batch-wet001').length, 0);
assert.equal(stat(batch, 'water')?.units, 2, 'wet soil is not another watering');
act(batch, [plant(2)], 'b', now);
assert.equal(stat(batch, 'plant')?.operations, 2);
assert.equal(stat(batch, 'plant', 'b')?.operations, 1);
act(batch, [{ op: 'water', plots: [0, 1] }], 'b', now + 2 * day, 'explore-batch-water2');
assert.equal(stat(batch, 'water', 'b')?.operations, 1);
assert.equal(stat(batch, 'water', 'b')?.units, 2);
assert.ok(trigger(batch, 'water-plants', 'b')!.at > trigger(batch, 'water-plants')!.at);

// Separate clicks are separate operations, and a later day is a different natural day.
const clicks = make();
act(clicks, [plant(0)]);
act(clicks, [{ op: 'water', plots: [0] }]);
assert.equal(trigger(clicks, 'water-plants'), undefined);
act(clicks, [{ op: 'water', plots: [0] }], 'a', now + HOUR);
assert.equal(stat(clicks, 'water')?.operations, 2);
assert.equal(stat(clicks, 'water')?.units, 2);
assert.equal(stat(clicks, 'water')?.days.length, 1);
assert.ok(trigger(clicks, 'water-plants'));
assert.equal(trigger(clicks, 'care-days'), undefined);
act(clicks, [{ op: 'observe', place: 'meadow' }]);
act(clicks, [{ op: 'observe', place: 'meadow' }], 'a', now + 2 * HOUR, 'explore-observe-same1');
assert.equal(stat(clicks, 'observe')?.operations, 1, 'the same place on the same day is one observation');
act(clicks, [{ op: 'observe', place: 'door' }], 'b', now);
assert.equal(stat(clicks, 'observe')?.days.length, 1);
assert.equal(stat(clicks, 'observe', 'b')?.operations, 1);
act(clicks, [{ op: 'observe', place: 'meadow' }], 'a', now + 2 * day);
assert.equal(stat(clicks, 'observe')?.days.length, 2);
assert.equal(trigger(clicks, 'care-days')?.at, now + 2 * day);
assert.equal(trigger(clicks, 'care-days', 'b'), undefined);

// Harvest stores one operation, every cut plant, and each variety.
const harvest = make();
act(harvest, [plant(0, 'daisy'), plant(1, 'tulip')]);
for (const plot of [0, 1]) {
  const growing = harvest.plots[plot]!;
  growing.growth = speciesOf(growing.species).hours;
  growing.updatedAt = now;
}
act(harvest, [{ op: 'harvest', plots: [0, 1, 2] }]);
assert.equal(stat(harvest, 'harvest')?.operations, 1);
assert.equal(stat(harvest, 'harvest')?.units, 2);
assert.deepEqual(stat(harvest, 'harvest')?.varieties, ['daisy', 'tulip']);
assert.throws(() => act(harvest, [{ op: 'harvest', plots: [0] }]), /没有可以收的/);
assert.equal(stat(harvest, 'harvest')?.operations, 1);

// Bloom cap (main): the second cut clears the plot and still counts as one effective harvest per cut.
const ripen = (plot: number) => { const p = harvest.plots[plot]!; p.growth = speciesOf(p.species).hours; p.updatedAt = now; };
ripen(0); ripen(1);
act(harvest, [{ op: 'harvest', plots: [0, 1] }]);
assert.equal(harvest.plots[0], null, 'second bloom clears the plot');
assert.equal(harvest.plots[1], null);
assert.equal(stat(harvest, 'harvest')?.operations, 2, 'each harvest click counts once, including the clearing cut');
assert.equal(stat(harvest, 'harvest')?.units, 4);

// Replay, a cleared receipt, and two racing requests cannot double-count.
const retry = make();
const watering: Action[] = [plant(0), plant(1)];
act(retry, watering, 'a', now, 'explore-plant-retry1');
const planted = stat(retry, 'plant')?.operations;
act(retry, watering, 'a', now, 'explore-plant-retry1');
assert.equal(stat(retry, 'plant')?.operations, planted);
act(retry, [{ op: 'water', plots: [0, 1] }], 'a', now, 'explore-water-retry01');
retry.mysteries!.receipts.a = [];
retry.plots[0]!.wateredUntil = now - HOUR;
retry.plots[1]!.wateredUntil = now - HOUR;
act(retry, [{ op: 'water', plots: [0, 1] }], 'a', now + 2 * HOUR, 'explore-water-retry01');
assert.equal(stat(retry, 'water')?.units, 2, 'the same request does not count again after the receipt cache drops it');
act(retry, [{ op: 'water', plots: [0, 1] }], 'a', now + day, 'explore-water-fresh01');
assert.equal(stat(retry, 'water')?.units, 4, 'a new request on a later watering does count');

const rejected = make(), beforeReject = JSON.stringify(rejected);
assert.throws(() => act(rejected, [plant(0), plant(0)]));
assert.equal(JSON.stringify(rejected), beforeReject);
assert.throws(() => act(rejected, [{ op: 'observe', place: 'future-palace' } as unknown as Action]), /无法观察/);
assert.equal(rejected.exploration, undefined);

// Fish, dog caps, a missing pet, and retired cat encounters.
const animals = make();
assert.throws(() => act(animals, [{ op: 'feed' }]), /饱着/);
assert.equal(animals.exploration, undefined);
animals.fish = [];
assert.throws(() => act(animals, [{ op: 'feed' }]), /没有鱼/);
assert.equal(animals.exploration, undefined);
animals.fish = [{ id: 'f0', kind: 'ryukin', at: now, by: 'a' }];
animals.fedUntil = now - 1;
act(animals, [{ op: 'feed' }]);
assert.equal(stat(animals, 'feedFish')?.operations, 1);
assert.deepEqual(stat(animals, 'feedFish')?.varieties, ['ryukin']);
assert.throws(() => act(animals, [{ op: 'feed' }]), /今天已经喂过/);
assert.equal(stat(animals, 'feedFish')?.operations, 1);
assert.throws(() => act(animals, [{ op: 'ball' }]), /没有小狗/);
assert.equal(stat(animals, 'ball'), undefined);
act(animals, [{ op: 'adopt', name: '豆' }]);
act(animals, [{ op: 'feedPet' }]);
assert.throws(() => act(animals, [{ op: 'feedPet' }]), /喂过/);
assert.equal(stat(animals, 'feedPet')?.operations, 1);
for (const food of ['biscuit', 'apple', 'cheese'] as const) {
  act(animals, [{ op: 'buyTreat', food }]);
  if (food === 'cheese') assert.throws(() => act(animals, [{ op: 'feedPet', food }]), /够多/);
  else act(animals, [{ op: 'feedPet', food }]);
}
assert.equal(stat(animals, 'feedPet')?.operations, 3);
assert.deepEqual(stat(animals, 'feedPet')?.varieties, ['apple', 'biscuit', 'kibble']);
for (let n = 0; n < PETS_COUNTED + 1; n++) act(animals, [{ op: 'petPet' }]);
assert.equal(stat(animals, 'pet')?.operations, PETS_COUNTED);
act(animals, [{ op: 'petPet' }], 'b');
assert.equal(stat(animals, 'pet', 'b')?.operations, 1);
animals.pet!.fedUntil = now - 1;
assert.throws(() => act(animals, [{ op: 'ball' }]), /饿/);
assert.equal(stat(animals, 'ball'), undefined);
animals.pet!.fedUntil = now + day;
for (let n = 0; n < PLAYS_COUNTED + 1; n++) act(animals, [{ op: 'ball' }]);
assert.equal(stat(animals, 'ball')?.operations, PLAYS_COUNTED);
assert.throws(() => act(animals, [{ op: 'claim', id: 'no-such-cat' }]), /结束/);
assert.equal(stat(animals, 'cat'), undefined);
animals.happenings.push({ id: 'rainbow-1', kind: 'rainbow', at: now, until: now + day, claimedBy: [] });
act(animals, [{ op: 'claim', id: 'rainbow-1' }]);
assert.equal(stat(animals, 'cat'), undefined);

// Legacy visits can still pay the original reward, including for old pages without request IDs.
const oldVisit = make();
oldVisit.happenings.push({ id: 'old-cat', kind: 'cat', at: now - HOUR, until: now + HOUR });
const restoredVisit = JSON.parse(JSON.stringify(oldVisit)) as Garden;
const oldClaim = { op: 'claim', id: 'old-cat' } as const;
const startPetals = restoredVisit.petals;
act(restoredVisit, [oldClaim], 'a', now, '');
assert.equal(restoredVisit.petals, startPetals + 5);
assert.equal(restoredVisit.album.claimed, 1);
assert.deepEqual(restoredVisit.happenings[0].claimedBy, ['a']);
act(restoredVisit, [oldClaim], 'a', now, '');
assert.equal(restoredVisit.petals, startPetals + 5, 'a repeated claim cannot pay out again');
act(restoredVisit, [oldClaim], 'b', now);
assert.equal(restoredVisit.petals, startPetals + 10, 'both members keep their original reward');
assert.equal(restoredVisit.album.claimed, 2);
act(restoredVisit, [], 'b', now);
assert.equal(stat(restoredVisit, 'cat'), undefined);
assert.equal(stat(restoredVisit, 'cat', 'b'), undefined);
assert.throws(() => act(oldVisit, [oldClaim], 'b', now + HOUR), /结束/);
assert.equal(oldVisit.petals, startPetals, 'an expired visit pays no reward');

oldVisit.happenings[0].claimedBy = ['a'];
act(oldVisit, [oldClaim], 'b', now);
act(oldVisit, [], 'b', now);
assert.equal(stat(oldVisit, 'cat')?.operations, 1, 'pre-retirement cat encounters still count');
assert.equal(stat(oldVisit, 'cat', 'b'), undefined, 'a late petal claim adds no encounter');
assert.ok(memberView(oldVisit, 'a').messageStyles?.members.a?.owned.includes('paper:cat'));
assert.ok(!memberView(oldVisit, 'b').messageStyles?.members.b?.owned.includes('paper:cat'));

// Notes, signs, shaking a grown tree, and a same-request pet replay.
const notes = make();
act(notes, [{ op: 'hide', id: 'note-1', spot: 'fence', text: '左边第三块', hint: '篱笆' }]);
act(notes, [{ op: 'sign', id: 'sign-1', plot: 0, text: '今天浇过了' }]);
assert.throws(() => act(notes, [{ op: 'find', id: 'note-1' }]), /自己藏的/);
act(notes, [{ op: 'find', id: 'note-1' }], 'b');
assert.equal(stat(notes, 'hideNote')?.operations, 1);
assert.equal(stat(notes, 'sign')?.operations, 1);
assert.equal(stat(notes, 'findNote'), undefined);
assert.equal(stat(notes, 'findNote', 'b')?.operations, 1);
assert.equal(stat(notes, 'hideNote', 'b'), undefined);
notes.trees.push({ id: 'maple-1', kind: 'maple', island: HOME, x: 3, z: -4, plantedAt: now - 30 * day, by: 'a', shaken: {} });
act(notes, [{ op: 'shakeTree', id: 'maple-1' }]);
assert.throws(() => act(notes, [{ op: 'shakeTree', id: 'maple-1' }]), /摇过/);
act(notes, [{ op: 'shakeTree', id: 'maple-1' }], 'a', now + day);
assert.equal(stat(notes, 'shake')?.operations, 2);
assert.equal(stat(notes, 'shake')?.days.length, 2);
assert.deepEqual(stat(notes, 'shake')?.varieties, ['maple']);
const pats = make();
act(pats, [{ op: 'adopt', name: '豆' }]);
act(pats, [{ op: 'petPet' }], 'a', now, 'explore-pet-replay01');
pats.mysteries!.receipts.a = [];
act(pats, [{ op: 'petPet' }], 'a', now, 'explore-pet-replay01');
assert.equal(stat(pats, 'pet')?.operations, 1, 'replaying one pat does not consume another counted pat');

// Provable personal history counts. Logs, nicknames and old regrowth do not, and nothing is paid again.
const rock = landscapeItem('native-rock:small')!, large = landscapeItem('native-rock:large')!;
const history = make();
const earlier = now - 5 * day, later = now - 2 * day;
history.cleared = [rock.id, large.id];
history.landscapeEvents = [
  { id: `clearLandscape:${rock.id}`, itemId: rock.id, catalogVersion: LANDSCAPE_VERSION, by: 'a', at: earlier },
  { id: `clearLandscape:${large.id}`, itemId: large.id, catalogVersion: LANDSCAPE_VERSION, by: 'b', at: later },
];
history.regrow[rock.id] = now - day;
history.signs.push({ id: 'old-sign', plot: 0, text: '早安', by: 'a', at: earlier, readBy: ['a'] });
history.notes.push({ id: 'old-note', spot: 'fence', text: '只有找到的人能看', hint: '篱笆', by: 'a', at: earlier, foundAt: later, foundBy: 'b' });
history.happenings.push({ id: 'cat-old', kind: 'cat', at: earlier, until: now + day, claimedBy: ['a'] });
history.log.push({ by: '甲', kind: 'note', at: now }, { by: 'a', kind: 'water', at: now }, { by: 'a', kind: 'landscape', at: now, what: 'not-a-real-object' });
const historicalPetals = history.petals;
act(history, []);
assert.equal(history.petals, historicalPetals, 'imported history does not pay the old reward again');
assert.equal(stat(history, 'cleanup')?.operations, 1);
assert.equal(stat(history, 'cleanup', 'b')?.operations, 1);
assert.equal(row(history)?.credentials.find((c) => c.kind === 'cleanup')?.objectIds[0], rock.id);
assert.equal(trigger(history, 'cleanup-known')?.at, earlier);
assert.equal(trigger(history, 'cleanup-known', 'b')?.at, later);
assert.ok(trigger(history, 'cleanup-known')!.at < trigger(history, 'cleanup-known', 'b')!.at);
assert.equal(stat(history, 'regrow'), undefined, 'a regrowth row has no author and cannot be backfilled');
assert.equal(stat(history, 'water'), undefined, 'the shared log is not a personal counter');
assert.equal(stat(history, 'sign')?.operations, 1);
assert.equal(stat(history, 'hideNote')?.operations, 1);
assert.equal(stat(history, 'findNote', 'b')?.operations, 1);
assert.equal(stat(history, 'cat')?.operations, 1);
assert.equal(stat(history, 'cat', 'b'), undefined);
assert.equal(row(history)?.veteran, true);
assert.equal(trigger(history, 'veteran-care'), undefined, 'old evidence is not a new visit');
history.members[0].nick = '改名';
assert.equal(stat(history, 'cleanup')?.operations, 1, 'a nickname change does not move the tally');

const nick = make();
nick.cleared = [rock.id];
nick.landscapeEvents = [{ id: `clearLandscape:${rock.id}`, itemId: rock.id, catalogVersion: LANDSCAPE_VERSION, by: '甲', at: earlier }];
nick.album.harvested = 12;
act(nick, []);
assert.equal(stat(nick, 'cleanup'), undefined, 'a nickname is not a member id');
assert.equal(stat(nick, 'harvest'), undefined, 'a shared album total has no author');
assert.equal(row(nick)?.veteran, true);
act(nick, [plant(0)]);
assert.equal(trigger(nick, 'veteran-care')?.actionEventId.startsWith('plant:'), true);
assert.equal(stat(nick, 'harvest'), undefined);

// A fully cleared courtyard still has a forward path, and tidying regrowth joins the new tally only.
const tidy = make();
tidy.cleared = LANDSCAPE.map((item) => item.id);
tidy.landscapeEvents = [];
tidy.log = Array.from({ length: 100 }, (_, at) => ({ by: 'a', kind: 'landscape' as const, at, what: `forgotten-${at}` }));
const tidyPetals = tidy.petals;
assert.throws(() => act(tidy, [{ op: 'clearLandscape', id: rock.id }]), /整理过|再长出来/);
assert.equal(tidy.exploration, undefined);
act(tidy, [plant(0)]);
assert.equal(tidy.petals, tidyPetals);
assert.equal(stat(tidy, 'cleanup'), undefined);
assert.equal(stat(tidy, 'cat'), undefined);
assert.equal(row(tidy)?.veteran, true);
assert.ok(trigger(tidy, 'veteran-care'));
assert.throws(() => act(tidy, [{ op: 'ball' }]), /没有小狗/);
assert.equal(stat(tidy, 'ball'), undefined);
assert.equal(trigger(tidy, 'veteran-care')?.actionEventId.startsWith('plant:'), true);

const regrownGarden = make();
act(regrownGarden, [{ op: 'clearLandscape', id: rock.id }]);
const cleanups = regrownGarden.mysteries!.fragments.a.cleanups!.at;
assert.equal(stat(regrownGarden, 'cleanup')?.operations, 1);
assert.equal(regrownGarden.landscapeEvents.length, 1);
const again = now + 60 * day;
const scale = regrown(regrownGarden, again).get(rock.id)!;
const reward = regrowReward(rock, scale);
const petals = regrownGarden.petals;
act(regrownGarden, [{ op: 'clearLandscape', id: rock.id }], 'b', again);
assert.equal(regrownGarden.petals - petals, reward.petals);
assert.equal(regrownGarden.landscapeEvents.length, 1);
assert.equal(regrownGarden.mysteries!.fragments.a.cleanups!.at, cleanups, 'regrowth does not replay the old discovery');
assert.equal(regrownGarden.mysteries!.fragments.b?.cleanups, undefined);
assert.equal(stat(regrownGarden, 'cleanup')?.operations, 1);
assert.equal(stat(regrownGarden, 'regrow', 'b')?.operations, 1);
assert.equal(stat(regrownGarden, 'regrow'), undefined);

// Someone who joins after the tally starts is not treated as a veteran of the old garden.
const late = newGarden('花园', { id: 'a', nick: '甲' }, now);
late.loc = null;
late.album.harvested = 4;
act(late, []);
assert.equal(row(late)?.veteran, true);
join(late, { id: 'b', nick: '乙' }, now + day);
act(late, [plant(0)], 'b', now + day);
assert.equal(row(late, 'b')?.veteran, false);
assert.equal(trigger(late, 'veteran-care', 'b'), undefined);
assert.equal(stat(late, 'plant', 'b')?.operations, 1);
assert.equal(stat(late, 'plant')?.operations, undefined);

// Nothing private is visible before or after a personal threshold is reached.
for (const who of ['a', 'b'] as const) {
  const view = memberView(batch, who);
  assert.equal(view.exploration, undefined);
  const text = JSON.stringify(view);
  assert.equal(text.includes(EXPLORATION_PRIVATE_MARKER), false);
  for (const gate of GATES) assert.equal(text.includes(gate.id), false, gate.id);
  assert.equal(text.includes('req:'), false);
  assert.equal(text.includes('veteran'), false);
}
assert.equal(JSON.stringify(memberView(history, 'a')).includes('只有找到的人能看'), true);
assert.equal(JSON.stringify(memberView(history, 'b')).includes('只有找到的人能看'), true);
const hidden = make();
hidden.exploration = { version: 2, hidden: '未公开门槛' } as unknown as Garden['exploration'];
act(hidden, [plant(0)]);
assert.equal((hidden.exploration as { hidden?: string }).hidden, '未公开门槛');
assert.equal(JSON.stringify(memberView(hidden, 'a')).includes('未公开门槛'), false);
assert.equal(memberView(hidden, 'a').exploration, undefined);

// Two tabs racing one request, then two requests for one same-day observation.
let stored = make(), version = 1, conflicts = 0;
const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
  if (strings[0].includes('SELECT')) return [{ state: structuredClone(stored), version }];
  if (values[2] !== version) { conflicts++; return []; }
  stored = JSON.parse(String(values[0])); version++;
  return [{ version }];
}) as unknown as Sql;
const observed: Action[] = [{ op: 'observe', place: 'pond' }];
await Promise.all([0, 1].map(() => update(sql, 'TEST00', (garden, at) => {
  applyStoryRequest(garden, observed, 'a', 'explore-race-request1', at);
})));
assert.ok(conflicts > 0);
assert.equal(stat(stored, 'observe')?.operations, 1);
await Promise.all([0, 1].map((n) => update(sql, 'TEST00', (garden, at) => {
  applyStoryRequest(garden, observed, 'a', `explore-race-request${n + 2}`, at);
})));
assert.equal(stat(stored, 'observe')?.operations, 1, 'a second request the same day is the same observation');

const src = new URL('../src/', import.meta.url);
for (const entry of readdirSync(src, { recursive: true })) {
  if (!String(entry).endsWith('.ts')) continue;
  const text = readFileSync(new URL(String(entry), src), 'utf8');
  assert.equal(/from ['"][^'"]*garden-exploration/.test(text), false, `${entry} imports the server tally`);
  assert.equal(text.includes(EXPLORATION_PRIVATE_MARKER), false, entry);
  for (const gate of GATES) assert.equal(text.includes(gate.id), false, `${entry} names ${gate.id}`);
}
console.log('exploration tallies: personal counts, deduped triggers, history and privacy passed');
