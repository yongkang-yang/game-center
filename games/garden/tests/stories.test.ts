import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newGarden, join, normalize, applyAll, HOUR, type Garden, type Action } from '../src/sim';
import { memberView, mysteryPolicy } from '../../../lib/garden-mysteries';
import { applyStoryRequest, STORY_EVENTS, STORY_GAP } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
import { LANDSCAPE } from '../src/landscape';

const now = Date.UTC(2026, 9, 16, 12), day = 24 * HOUR;
const make = () => { const g = newGarden('花园', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); g.loc = null; return g; };
let sequence = 0;
const act = (g: Garden, actions: Action[], who = 'a', at = now, requestId = `story-request-${++sequence}`) => applyStoryRequest(g, actions, who, requestId, at);
const observe = (g: Garden, place: 'meadow' | 'door' | 'pond' | 'bridge' | 'beds', who = 'a', at = now) => act(g, [{ op: 'observe', place }], who, at);
const memories = (g: Garden, who = 'a') => g.stories!.members[who]?.memories ?? [];

// A successful care action is evidence; cosmetic/no-op work and ticks are not.
const g = make();
assert.equal(act(g, [{ op: 'water', plots: [0] }]).length, 0);
assert.equal(memories(g).length, 0);
assert.equal(act(g, [{ op: 'plant', plot: 0, species: 'daisy', seed: 1 }]).length, 1);
assert.equal(memories(g)[0].occurrences[0].source, 'plant');
assert.equal(memories(g)[0].memberId, 'a');
assert.equal(memories(g, 'b').length, 0);
const b = JSON.stringify(memberView(g, 'b').stories);
assert(!b.includes('story-request-') && !b.includes('s01') && !b.includes('plain'));
assert.equal(memberView(g, 'a').stories!.members.a.lastAt, undefined, 'private policy does not cross the wire');
assert.throws(() => memberView(g, 'outsider'), /成员/);
assert.throws(() => act(g, [{ op: 'observe', place: 'door' }], 'outsider'), /成员/);
const changedNick = structuredClone(g); changedNick.members[0].nick = '改名';
assert.deepEqual(memories(changedNick), memories(g), 'identity is a stable memberId, not nickname');

const noops = make();
applyAll(noops, [{ op: 'plant', plot: 0, species: 'daisy', seed: 1 }], 'a', now);
assert.equal(memories(noops).length, 0, 'optimistic simulation cannot fabricate a story');
act(noops, [{ op: 'water', plots: [0, 0] }]);
const count = memories(noops).length;
act(noops, [{ op: 'water', plots: [0] }], 'b');
assert.equal(memories(noops, 'b').length, 0, 'watering wet soil is not participation');
act(noops, [], 'b', now + 100 * day);
assert.equal(memories(noops).length, count, 'long offline settlement grants no witness');

// Atomic rollback: a good first action followed by a bad one produces neither economy nor memory.
const rejected = make(), before = JSON.stringify(rejected);
assert.throws(() => act(rejected, [{ op: 'plant', plot: 0, species: 'daisy', seed: 1 }, { op: 'plant', plot: 0, species: 'daisy', seed: 2 }]));
assert.equal(JSON.stringify(rejected), before);
assert.throws(() => act(rejected, [{ op: 'observe', place: 'future-palace' } as unknown as Action]), /无法观察/);
assert.equal(JSON.stringify(rejected), before);
assert.throws(() => act(rejected, [{ op: 'observe', place: 'door' }], 'a', now, ''), /刷新/);
const bridge = make();
assert.equal(observe(bridge, 'bridge').length, 1, 'the existing bridge does not require the extra beds to be dug');
const position = make();
act(position, [{ op: 'observe', place: 'meadow', x: Infinity, dogPose: 'secret', storyEventId: 's06', text: 'spoiler' } as unknown as Action]);
assert.equal(memories(position)[0].storyEventId, 's01', 'client hints cannot select an event/branch');
assert(!JSON.stringify(position.stories).includes('secret'));

// Request replays, alternate request IDs, two members and a JSON reload.
const retry = make(), actions: Action[] = [{ op: 'observe', place: 'meadow' }];
assert.equal(act(retry, actions, 'a', now, 'stable-request-0001').length, 1);
const after = JSON.stringify(retry);
assert.equal(act(retry, actions, 'a', now, 'stable-request-0001').length, 0);
assert.equal(JSON.stringify(retry), after);
assert.equal(act(retry, actions, 'a', now, 'different-request-01').length, 0);
assert.equal(act(retry, actions, 'b', now, 'stable-request-0001').length, 1);
assert.equal(memories(retry, 'b')[0].memberId, 'b');
const loaded = JSON.parse(JSON.stringify(retry)) as Garden;
assert.equal(observe(loaded, 'meadow', 'a', now + HOUR).length, 0);
assert.equal(memories(loaded).length, 1);
// Permanent memory survives transport receipt expiry and event-catalogue version bumps.
loaded.mysteries!.receipts.a = [];
assert.equal(act(loaded, actions, 'a', now + 10 * day, 'stable-request-0001').length, 0);
const definition = STORY_EVENTS.find((x) => x.storyEventId === 's01')!;
definition.version++;
observe(loaded, 'meadow', 'a', now + STORY_GAP);
definition.version--;
assert.equal(memories(loaded).filter((x) => x.storyEventId === 's01').length, 1);

// Ordinary events dominate; cooldowns, bounded repeats and personal experience gates.
const frequency = make();
assert.equal(observe(frequency, 'pond').length, 1);
assert.equal(observe(frequency, 'door', 'a', now + STORY_GAP - 1).length, 0);
assert.equal(observe(frequency, 'door', 'a', now + STORY_GAP).length, 1);
assert.equal(observe(frequency, 'pond', 'a', now + day).length, 0);
for (const n of [7, 14, 21]) observe(frequency, 'pond', 'a', now + n * day);
assert.equal(memories(frequency).find((m) => m.storyEventId === 's02')!.occurrences.length, 3);
assert.equal(observe(frequency, 'pond', 'a', now + 28 * day).length, 0);
const personal = make();
observe(personal, 'meadow');
observe(personal, 'meadow', 'b', now + 8 * day);
assert.equal(memories(personal, 'b')[0].storyEventId, 's01', 'partner experience cannot unlock a return');
observe(personal, 'meadow', 'a', now + 8 * day);
assert(memories(personal).some((m) => m.storyEventId === 's06'));
assert(!memories(personal, 'b').some((m) => m.storyEventId === 's06'));

// All existing landscape cleared, no dog, arbitrary season and a long offline period still work.
const tidy = make(); tidy.cleared = LANDSCAPE.map((x) => x.id); tidy.pet = null;
assert.equal(observe(tidy, 'meadow', 'a', now + 400 * day).length, 1);
assert.equal(observe(tidy, 'meadow', 'a', now + 408 * day).length, 1);
assert(memories(tidy).some((m) => m.storyEventId === 's06'));
const regrown = make();
const weed = LANDSCAPE.find((x) => x.kind === 'mushroom')!;
regrown.cleared = [weed.id]; regrown.landscapeEvents = [];
assert.equal(act(regrown, [{ op: 'clearLandscape', id: weed.id }], 'a', now + 30 * day).length, 1);
assert.equal(regrown.landscapeEvents.length, 0, 'regrowth is not a new original-clear fact');

// Weather branches require fresh server weather; optional seasons always have a fallback.
const wet = make(); wet.weather = { kind: 'rain', at: now } as Garden['weather'];
assert(observe(wet, 'meadow')[0].text.includes('潮'));
const stale = make(); stale.weather = { kind: 'rain', at: now - 2 * HOUR } as Garden['weather'];
assert(!observe(stale, 'meadow')[0].text.includes('潮'));

// No retroactive witness from shared history; normalization is idempotent and preserves future data.
const old = make(); delete old.stories;
old.cleared = ['native-tree:large'];
old.log.push({ kind: 'landscape', what: 'native-tree:large', by: 'a', at: now });
normalize(old, now); const normalized = JSON.stringify(old);
normalize(old, now); assert.equal(JSON.stringify(old), normalized);
assert.deepEqual(old.stories, { version: 1, members: {} });
const future = make(); (future as unknown as { stories: unknown }).stories = { version: 2, hidden: 'future-prose' };
normalize(future); assert.equal(observe(future, 'door').length, 0);
assert(!JSON.stringify(memberView(future, 'a')).includes('future-prose'));
const legacy = make();
act(legacy, [{ op: 'plant', plot: 0, species: 'daisy', seed: 1 }], 'a', now, '');
assert(legacy.plots[0]); assert.equal(memories(legacy).length, 0);

// Economics, public landscape facts and existing mysteries are identical with/without stories.
const plain = make(), withStories = make();
const batch: Action[] = [{ op: 'clearLandscape', id: 'native-rock:large' }, { op: 'plant', plot: 0, species: 'daisy', seed: 1 }, { op: 'water', plots: [0] }];
applyAll(plain, batch, 'a', now, undefined, mysteryPolicy);
act(withStories, batch);
for (const key of ['petals', 'landscapeEvents', 'inventory', 'warehouse', 'plots'] as const) assert.deepEqual(withStories[key], plain[key]);
const { receipts: _ignored, ...storyMysteries } = withStories.mysteries!;
const { receipts: _ignored2, ...plainMysteries } = plain.mysteries!;
assert.deepEqual(storyMysteries, plainMysteries);

// Real optimistic-store retry loop: both tabs read version 1, only one can commit first.
let stored = make(), version = 1, conflicts = 0;
const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
  if (strings[0].includes('SELECT')) return [{ state: structuredClone(stored), version }];
  if (values[2] !== version) { conflicts++; return []; }
  stored = JSON.parse(String(values[0])); version++;
  return [{ version }];
}) as unknown as Sql;
await Promise.all([0, 1].map(() => update(sql, 'TEST00', (garden, at) => {
  applyStoryRequest(garden, actions, 'a', 'concurrent-request-01', at);
})));
assert(conflicts > 0);
assert.equal(memories(stored).length, 1);
assert.equal(memories(stored)[0].occurrences.length, 1);

// The browser import graph is checked against the real build separately. Guard obvious regressions.
for (const file of ['sim.ts', 'mysteries.ts', 'main.ts', 'net.ts', 'stories.ts']) {
  assert(!readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').includes("from '../../../lib/garden-stories"));
}
console.log('silent stories: effective actions, privacy, replay, CAS concurrency, fallbacks and migration passed');
