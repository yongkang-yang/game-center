import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newGarden, join, normalize, type Garden, type Action } from '../src/sim';
import { emptyMysteries, nextQuestStep, starlightSeedFor } from '../src/mysteries';
import { memberView, mysteryEvent, CHEST_AT, MAP_X } from '../../../lib/garden-mysteries';
import { applyStoryRequest } from '../../../lib/garden-stories';

const now = Date.UTC(2026, 9, 16, 12);
const make = () => { const g = newGarden('发现', { id: 'a', nick: '一样' }, now); join(g, { id: 'b', nick: '一样' }, now); g.loc = null; return g; };
let seq = 0;
const act = (g: Garden, actions: Action[], who = 'a') => applyStoryRequest(g, actions, who, `discovery-request-${++seq}`, now + seq);
const q = (g: Garden, who = 'a') => memberView(g, who).mysteries!.instances[0];
const help = (g: Garden, level: number, who = 'a', key = q(g, who)?.presentation!.helpKey ?? '') =>
  act(g, [{ op: 'questHelp', instanceId: q(g, who)?.id ?? 'stone_secret:a', level, key }], who);

const g = make();
assert.deepEqual(memberView(g, 'a').mysteries!.catalog, []);
assert.equal(nextQuestStep(memberView(g, 'a'), 'a'), null);
act(g, [{ op: 'clearLandscape', id: 'native-rock:large' }]);
const initial = JSON.stringify(memberView(g, 'a').mysteries);
assert.doesNotMatch(initial, /古老宝箱|old_key_record|大树|挖开|双星花灯|水晶树|map_fragment_2|map_fragment_3/);
(g.mysteries!.instances[0] as unknown as Record<string, unknown>).futureProse = '不得下发的未来文案';
assert(!JSON.stringify(memberView(g, 'a')).includes('不得下发的未来文案'), 'quest projection is an allowlist');
assert.equal(q(g).presentation!.hint, undefined);
assert.equal(q(g).presentation!.digSpot, undefined, 'a clue response cannot disclose the answer coordinates');
assert.equal(nextQuestStep(memberView(g, 'a'), 'a')!.tool, null);
assert.equal(memberView(g, 'b').mysteries!.instances.length, 0);
assert.throws(() => help(g, 1, 'b'), /无法访问/);
assert.throws(() => help(g, 3), /逐层/);
assert.throws(() => help(g, 1, 'a', 'forged'), /逐层/);
const beforeHelp = JSON.stringify(g);
assert.throws(() => act(g, [1, 2, 3].map(level => ({ op: 'questHelp', instanceId: q(g).id, level, key: q(g).presentation!.helpKey }))), /逐次/);
assert.equal(JSON.stringify(g), beforeHelp, 'one request cannot escalate all help levels');
help(g, 1); assert.equal(q(g).presentation!.hintLevel, 1);
assert.doesNotMatch(q(g).presentation!.hint!, /大树|铲除/);
assert.throws(() => help(g, 3), /逐层/);
help(g, 2); assert.equal(q(g).presentation!.hintLevel, 2);
assert.doesNotMatch(q(g).presentation!.hint!, /铲除/);
help(g, 3); assert.match(q(g).presentation!.hint!, /大树.*铲除/);
assert.deepEqual(q(g).presentation!.digSpot, CHEST_AT);
const loaded: Garden = JSON.parse(JSON.stringify(g)); normalize(loaded, now + 100);
assert.equal(q(loaded).presentation!.hintLevel, 3, 'reconnect with same member id preserves personal help');
assert.equal(memberView(loaded, 'b').mysteries!.instances.length, 0);
act(loaded, [{ op: 'nick', nick: '改名' }]);
assert.equal(q(loaded).presentation!.hintLevel, 3, 'nickname never keys knowledge');
act(loaded, [{ op: 'questSearch', x: CHEST_AT.x, z: CHEST_AT.z }]);
assert.equal(q(loaded).presentation!.hintLevel, 0, 'new evidence requires a fresh opt-in, not automatic stronger help');
act(loaded, [{ op: 'quest', instanceId: q(loaded).id, verb: 'open' }]);
assert(!JSON.stringify(memberView(loaded, 'a')).includes('old_key_record'), 'claimable does not preview rewards');
act(loaded, [{ op: 'quest', instanceId: q(loaded).id, verb: 'claim' }]);
assert(memberView(loaded, 'a').mysteries!.grants.some(x => x.itemId === 'old_key_record'));
assert.doesNotMatch(JSON.stringify(memberView(loaded, 'b')), /stone_secret|old_key_record|ancient_chest/);
assert.throws(() => act(loaded, [{ op: 'place', id: 'forged', kind: 'ancient_chest', x: 4.5, z: 2, rot: 0 }], 'b'), /仓库/);
act(loaded, [{ op: 'place', id: 'visible', kind: 'ancient_chest', x: 4.5, z: 2, rot: 0 }]);
const partner = memberView(loaded, 'b');
assert(partner.decor.some(x => x.id === 'visible'));
assert.doesNotMatch(JSON.stringify(partner), /stone_secret|old_key_record|生锈钥匙|叶形/);
assert.equal(partner.mysteries!.instances.length, 0, 'a visible shared decoration does not mark a private story witnessed');

act(loaded, [{ op: 'pickup', id: 'visible' }], 'b');
assert.equal(memberView(loaded, 'b').inventory.ancient_chest, 1, 'explicit pickup retains knowledge of a shared object');
act(loaded, [{ op: 'place', id: 'replaced', kind: 'ancient_chest', x: 4.5, z: 2, rot: 0 }], 'b');
assert.equal(memberView(loaded, 'b').mysteries!.instances.length, 0);
act(loaded, [{ op: 'hide', id: 'private-paper', spot: 'pot', text: '仅找到后可见', hint: '一张纸' }]);
assert(!JSON.stringify(memberView(loaded, 'b')).includes('仅找到后可见'));
act(loaded, [{ op: 'find', id: 'private-paper' }], 'b');
assert(memberView(loaded, 'b').notes.some(n => n.text === '仅找到后可见'));

// One shared world, separate contributions and hint choices, even with identical nicknames.
const stars = make();
mysteryEvent(stars, 'water', 'a', now, { night: true });
assert.equal(memberView(stars, 'b').mysteries!.instances.length, 0);
const sid = q(stars).id;
assert.throws(() => act(stars, [{ op: 'quest', instanceId: sid, verb: 'claim' }], 'b'), /无法访问/);
assert.throws(() => act(stars, [{ op: 'questHelp', instanceId: sid, level: 1, key: 'seedA' }], 'b'), /无法访问/);
const beforePartnerFinds = JSON.stringify(memberView(stars, 'a'));
mysteryEvent(stars, 'water', 'b', now + 1, { night: true });
assert.equal(JSON.stringify(memberView(stars, 'a')), beforePartnerFinds, 'partner discovery does not change anonymous slot metadata');
const legacyB = q(stars, 'b');
const legacySlot = legacyB.participants.indexOf('b') === 0 ? 'A' : 'B';
assert(legacyB.progress[`seed${legacySlot}`] && !legacyB.progress[`plant${legacySlot}`], 'old open pages still offer the second participant their seed');
assert(!legacyB.participants.includes('a'), 'legacy role compatibility must not expose the partner identity');
assert(starlightSeedFor(memberView(stars, 'b'), 'b'), 'second participant can plant using a filtered response');
assert.deepEqual(Object.keys(q(stars, 'b').progress), ['seedB']);
help(stars, 1, 'a');
assert.equal(q(stars, 'b').presentation!.hintLevel, 0);
act(stars, [{ op: 'plant', plot: 0, species: 'starlight', seed: 1 }], 'b');
assert(q(stars, 'b').progress.plantB);
assert(!q(stars, 'a').progress.plantB);

// Partial map: no missing-item placeholders, locations, drop sources or future rewards.
const map = make(); map.mysteries = emptyMysteries();
map.mysteries.fragments.a = { map_fragment_1: { memberId: 'a', eventId: 'old-evidence', at: now } };
mysteryEvent(map, 'feed', 'a', now);
const partial = memberView(map, 'a');
assert(!partial.mysteries!.catalog!.some(x => x.id === 'map_fragment_2'));
assert.doesNotMatch(JSON.stringify(partial), /收获开好的花|MAP_X|crystal_tree|restored_map|失落的藏宝图/);
assert.equal(q(map).presentation!.map, undefined);
assert.throws(() => act(map, [{ op: 'questDig', x: MAP_X.x, z: MAP_X.z }]), /挖不到/);

// Migration never derives personal discovery from shared logs or unowned legacy instances.
const old = make(); old.mysteries = structuredClone(stars.mysteries); delete old.mysteries!.knowledge;
old.mysteries!.instances[0].progress = {}; old.mysteries!.instances[0].participants = ['a', 'b'];
normalize(old, now);
assert.equal(memberView(old, 'a').mysteries!.instances.length, 0);
assert.equal(memberView(old, 'b').mysteries!.instances.length, 0);
const missing = make(); delete missing.mysteries; normalize(missing, now);
assert.equal(memberView(missing, 'a').mysteries!.instances.length, 0);
assert.throws(() => memberView(missing, 'outsider'), /成员/);
missing.inventory.ancient_chest = 1;
assert.equal(memberView(missing, 'b').inventory.ancient_chest, 1, 'legacy earned common objects remain usable');
assert.equal(memberView(missing, 'b').mysteries!.instances.length, 0, 'legacy inventory is not evidence of a personal quest');

// Every production response uses the same permission projection; the browser cannot import policy.
const api = readFileSync(new URL('../../../api/garden/index.ts', import.meta.url), 'utf8');
assert(!/garden:\s*g\b/.test(api));
for (const file of ['sim.ts', 'mysteries.ts', 'mysteries-ui.ts', 'main.ts']) {
  const src = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  assert(!src.includes('lib/garden-mysteries'));
}
console.log('Discovery: staged help, personal/shared isolation, partial map, completion, forged access, placement, stable IDs and conservative migration passed.');
