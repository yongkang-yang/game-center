// SERVER ONLY. Never import this module from games/*/src: prose and future gates must not be bundled.
import { applyAll, GardenError, HOUR, normalize, type Garden, type Action, type WeatherKind } from '../games/garden/src/sim.js';
import { applyRequest, mysteryPolicy } from './garden-mysteries.js';
import { commitExploration, migrateExploration } from './garden-exploration.js';
import { grantMessageStyles } from './garden-message-styles.js';
import { collectCare, type CareDraft } from '../games/garden/src/exploration.js';
import { HOME, FLOWER_ISLET } from '../games/garden/src/islands.js';
import type { GardenFact, Observation, ObservationPlace, StorySource, WitnessMemory } from '../games/garden/src/stories.js';

type Season = 'spring' | 'summer' | 'autumn' | 'winter';
interface Conditions {
  seasons?: Season[]; weather?: WeatherKind[];
  witnessed?: { storyEventId: string; daysAgo: number };
}
interface Trigger extends Conditions { sources: StorySource[]; places: ObservationPlace[] }
export interface StoryDefinition {
  storyEventId: string; version: number;
  triggers: Trigger[]; // alternatives, including permanent region fallbacks
  repeat: { max: number; afterHours: number };
  branches: { id: string; when?: Conditions; text: string }[]; // first matching branch
}
export const STORY_GAP = 6 * HOUR;
// Small, everyday observations only. No identities, correspondence tables or world-truth fields.
// A later story can gate on a PERSONAL witnessed fact; shared logs are never personal knowledge.
export const STORY_EVENTS: readonly StoryDefinition[] = [
  { storyEventId: 's06', version: 1,
    triggers: [{ sources: ['observe', 'plant', 'water', 'cleanup'], places: ['meadow', 'beds'], witnessed: { storyEventId: 's01', daysAgo: 7 } }],
    repeat: { max: 1, afterHours: 0 },
    branches: [{ id: 'return', text: '草地已经换过一茬。你还记得上次蹲下来时，指间也沾着一点泥。' }] },
  { storyEventId: 's01', version: 1,
    triggers: [{ sources: ['plant', 'water', 'cleanup'], places: ['meadow', 'beds'] }, { sources: ['observe'], places: ['meadow'] }],
    repeat: { max: 1, afterHours: 0 },
    branches: [
      { id: 'wet', when: { weather: ['rain', 'drizzle', 'heavy'] }, text: '指间的泥有些潮，草叶低低地贴着地面。' },
      { id: 'plain', text: '蹲下来时，草叶轻轻碰了一下你的手背。' },
    ] },
  { storyEventId: 's02', version: 1,
    triggers: [{ sources: ['feed', 'observe'], places: ['pond'] }], repeat: { max: 3, afterHours: 168 },
    branches: [{ id: 'plain', text: '水纹推着一小片浮叶，转了一圈，又慢慢散开。' }] },
  { storyEventId: 's03', version: 1,
    triggers: [{ sources: ['pet', 'observe'], places: ['door'] }], repeat: { max: 3, afterHours: 168 },
    branches: [{ id: 'plain', text: '门前很安静。风从屋角绕过去，什么也没有催促。' }] },
  { storyEventId: 's04', version: 1,
    triggers: [{ sources: ['observe'], places: ['bridge'] }], repeat: { max: 1, afterHours: 0 },
    branches: [{ id: 'plain', text: '两块桥板之间漏着光，下面的影子轻轻晃动。' }] },
  { storyEventId: 's05', version: 1,
    triggers: [{ sources: ['plant', 'water', 'harvest', 'observe'], places: ['beds', 'meadow'] }], repeat: { max: 3, afterHours: 168 },
    branches: [
      { id: 'autumn', when: { seasons: ['autumn'] }, text: '一片落叶停在脚边，叶柄朝着来时的小路。' },
      { id: 'plain', text: '忙完手里的事，才听见草叶一直在沙沙作响。' },
    ] },
];

function matches(g: Garden, who: string, c: Conditions, now: number) {
  const month = new Date(now + g.tz * 60_000).getUTCMonth() + 1;
  const season: Season = month <= 2 || month === 12 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';
  if (c.seasons && !c.seasons.includes(season)) return false;
  // Old cached weather is not evidence of today's rain, especially after long offline periods.
  if (c.weather && (!g.weather || now < g.weather.at || now - g.weather.at > HOUR || !c.weather.includes(g.weather.kind))) return false;
  if (c.witnessed) {
    const memory = g.stories?.members[who]?.memories.find((m) => m.storyEventId === c.witnessed!.storyEventId);
    if (!memory || now - memory.occurrences[0].at < c.witnessed.daysAgo * 24 * HOUR) return false;
  }
  return true;
}

function checkPlace(g: Garden, f: GardenFact) {
  // This attests an explicit observation of an existing accessible region, not avatar proximity.
  // Specific dog poses/positions and client-provided scene coordinates cannot satisfy this contract.
  const home = g.islands.some((i) => i.id === HOME);
  if (!home || !['beds', 'pond', 'meadow', 'door', 'bridge'].includes(f.place)
    || (f.place === 'bridge' && !g.islands.some((i) => i.id === FLOWER_ISLET))) throw new GardenError('这里暂时无法观察');
}

// Places of rule-generated facts (plant, water…) come from the rules themselves; only an explicit
// 'observe' is checked (in applyStoryRequest), so ordinary care can never be blocked here.
function witness(g: Garden, who: string, fact: GardenFact, sourceId: string, now: number): Observation | null {
  if (g.stories?.version !== 1) return null;
  const personal = g.stories.members[who] ??= { memories: [] };
  if (personal.memories.some((m) => m.occurrences.some((x) => x.sourceId === sourceId))) return null;
  if (personal.lastAt !== undefined && now - personal.lastAt < STORY_GAP) return null;
  for (const d of STORY_EVENTS) {
    const old = personal.memories.find((m) => m.storyEventId === d.storyEventId);
    if (old && (old.occurrences.length >= d.repeat.max || old.occurrences.some((x) => x.sourceId === sourceId)
      || now - old.occurrences.at(-1)!.at < d.repeat.afterHours * HOUR)) continue;
    if (!d.triggers.some((t) => t.sources.includes(fact.source) && t.places.includes(fact.place) && matches(g, who, t, now))) continue;
    const branch = d.branches.find((b) => matches(g, who, b.when ?? {}, now));
    if (!branch) continue;
    const memory: WitnessMemory = old ?? { storyEventId: d.storyEventId, version: d.version, memberId: who, occurrences: [] };
    if (!old) personal.memories.push(memory);
    memory.occurrences.push({ ...fact, sourceId, at: now, branch: branch.id });
    personal.lastAt = now;
    return { id: `${d.storyEventId}:${memory.occurrences.length}`, text: branch.text };
  }
  return null;
}

/** Commit accepted actions, request receipts and personal facts in the same garden-row CAS write.
 * Work on a copy so a rejected later action/observation cannot leave partial facts or economics behind.
 * Replay returns no new delivery. Old clients without request IDs still work, without creating stories.
 */
export function applyStoryRequest(g: Garden, actions: Action[], who: string, requestId: string, now: number): Observation[] {
  const copy = structuredClone(g), observations: Observation[] = [];
  let applied = false;
  const validId = /^[a-zA-Z0-9-]{12,80}$/.test(requestId);
  const help = actions.filter(a => a.op === 'questHelp');
  if (help.length > 1 || (help.length && !validId)) throw new GardenError('请逐次选择提示');
  if (actions.some((a) => ['warehouseDonate', 'warehouseUpgrade', 'warehouseDeposit', 'dispatchFactory', 'supplyFactory', 'emergencyPurchase', 'buildResourceFacility', 'buildVolcanoFacility'].includes(a.op)) && !validId) throw new GardenError('请刷新页面后再使用仓库');
  if (actions.some((a) => a.op === 'observe') && !validId) throw new GardenError('请刷新页面后再观察');
  // Normalize first so migration reads the same fields the rules will. A thrown action discards this copy.
  normalize(copy, now);
  migrateExploration(copy, now);
  grantMessageStyles(copy);
  let drafts: CareDraft[] = [];
  applyRequest(copy, actions, who, requestId, now, (garden, batch, member, at) => {
    applied = true;
    drafts = collectCare(() => applyAll(garden, batch, member, at, (fact, index) => {
      if (fact.source === 'observe') checkPlace(garden, fact);
      if (!validId) return;
      const observation = witness(garden, member, fact, `${requestId}:${index}`, at);
      if (observation) observations.push(observation);
    }, mysteryPolicy)).drafts;
  });
  // A retry skips the original actions and observations, but remains a trusted clock read.
  // Arriving freight/fuel must settle even if this is the first request after days offline.
  if (!applied) applyAll(copy, [], who, now);
  if (applied) commitExploration(copy, who, requestId, drafts, now);
  grantMessageStyles(copy);
  Object.assign(g, copy);
  return observations;
}
