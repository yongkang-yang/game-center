// Storage/wire contract and helpers operating ONLY on the server-filtered member view.
import type { Garden, Action } from './sim.js';
import { GardenError } from './sim.js';
import { pointWorld, type IslandId, type IslandPoint } from './islands.js';
export type QuestId = 'stone_secret' | 'two_stars' | 'lost_map';
export type Scope = 'personal' | 'shared';
/** Quest steps all happen in the garden itself; the quest panel only shows progress and hands out rewards. */
export type QuestVerb = 'open' | 'claim';
export type Difficulty = '简单' | '中等' | '较难';
export interface QuestDefinition {
  id: QuestId; version: number; title: string; scope: Scope; story: string; difficulty: Difficulty; hint: string;
  steps: { id: string; title: string }[]; rewards: string[];
}
export interface MysteryItem {
  id: string; name: string; english: string; category: 'clue' | 'decor' | 'collection';
  rarity: 'common' | 'rare' | 'legendary'; icon: string; model: string | null;
  description: string; placeable: boolean; repeatable: false;
}
export interface Contribution { memberId: string; eventId: string; at: number }
export interface QuestInstance {
  id: string; questId: QuestId; version: number; scope: Scope; ownerMemberId: string | null;
  status: 'active' | 'claimable' | 'completed'; progress: Record<string, Contribution>;
  // Active shared member views use an empty anonymous slot to preserve legacy A/B indices.
  participants: string[]; createdAt: number; updatedAt: number; completedAt?: number;
  nicknameSnapshot?: string[];
  presentation?: QuestPresentation;
}
export interface MysteryGrant {
  grantId: string; itemId: string; scope: Scope; ownerMemberId: string | null;
  sourceInstanceId: string; sourceQuest: QuestId | null; claimedAt: number;
  placedAt: number | null; placement: { decorId: string; island?: IslandId; x: number; z: number; rot: number } | null;
  nicknameSnapshot?: string[];
}
export interface Mysteries {
  version: 2;
  knowledge?: Record<string, Record<string, { level: number; key: string }>>;
  catalog?: MysteryItem[];
  knownGrants?: Record<string, string[]>;
  sequence: number; instances: QuestInstance[]; grants: MysteryGrant[];
  // Server-only: never expose another member's pre-unlock fragments or request receipts.
  fragments: Record<string, Record<string, Contribution>>; receipts: Record<string, string[]>; seen: Record<string, number>;
}
export const MYSTERIES_VERSION = 2;
export const emptyMysteries = (): Mysteries => ({ version: 2, sequence: 0, instances: [], grants: [], fragments: {}, receipts: {}, seen: {} });
/** Two stars: A is whoever found the first seed, B the other one. */
const starStep = (q: QuestInstance, who: string, what: 'seed' | 'plant' | 'bloom') => `${what}${q.progress.seedB?.memberId === who ? 'B' : 'A'}`;
/** Do I hold a starlight seed that isn't planted yet? */
export function starlightSeedFor(g: Garden, who: string) {
  const q = g.mysteries?.instances.find((x) => x.questId === 'two_stars');
  return !!q && q.status === 'active' && q.participants.includes(who) && !!q.progress[starStep(q, who, 'seed')] && !q.progress[starStep(q, who, 'plant')];
}
export function starlightPlanted(g: Garden, who: string, now: number) {
  const q = g.mysteries?.instances.find((x) => x.questId === 'two_stars');
  if (!q || !starlightSeedFor(g, who)) throw new GardenError('没有这种种子');
  mark(q, starStep(q, who, 'plant'), { memberId: who, eventId: `garden-event:${++g.mysteries!.sequence}`, at: now });
}
/** A starlight plant opened (seen while settling growth). */
export function starlightBloomed(g: Garden, owner: string, at: number) {
  const q = g.mysteries?.instances.find((x) => x.questId === 'two_stars');
  if (!q || q.status !== 'active' || !q.participants.includes(owner) || !q.progress[starStep(q, owner, 'plant')]) return;
  mark(q, starStep(q, owner, 'bloom'), { memberId: owner, eventId: `bloom:${owner}`, at });
  if (['seedA', 'seedB', 'plantA', 'plantB', 'bloomA', 'bloomB'].every((s) => q.progress[s])) q.status = 'claimable';
}
export function syncMysteryPlacement(g: Garden) {
  for (const kind of ['ancient_chest', 'twin_star_lamp', 'crystal_tree']) {
    const placed = g.decor.filter((d) => d.kind === kind);
    for (const [i, grant] of (g.mysteries?.grants.filter((x) => x.itemId === kind) ?? []).entries()) {
      const d = placed[i]; grant.placedAt = d?.at ?? null;
      grant.placement = d ? { decorId: d.id, island: d.island, x: d.x, z: d.z, rot: d.rot } : null;
    }
  }
}
/** Whole action batches are deduplicated inside the same optimistic write as their effects. */
export function applyRequest(g: Garden, actions: Action[], who: string, requestId: string, now: number, apply: (g: Garden, a: Action[], who: string, now: number) => void) {
  if (!g.members.some((x) => x.id === who)) throw new GardenError('你还不是这个花园的成员');
  // a page from before request ids existed (still open in some tab): just apply, without retry de-duplication
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(requestId)) { apply(g, actions, who, now); return; }
  const m = g.mysteries ??= emptyMysteries(), receipts = m.receipts[who] ??= [];
  if (receipts.includes(requestId)) return;
  apply(g, actions, who, now);
  receipts.push(requestId);
  // This is only a retry cache; fuel receipts and quest grants retain permanent business identities.
  if (receipts.length > 512) receipts.splice(0, receipts.length - 512);
}

export interface QuestPresentation {
  title: string; lines: string[]; clueItems: string[];
  hintLevel: number; hint?: string; helpKey: string;
  digSpot?: IslandPoint; chest?: IslandPoint; map?: IslandPoint;
}
export interface MysteryPolicy {
  event(g: Garden, kind: 'cleanup' | 'plant' | 'water' | 'harvest' | 'feed', who: string, now: number, opts?: { objectId?: string; night?: boolean }): void;
  action(g: Garden, instanceId: string, verb: QuestVerb, who: string, now: number): void;
  dig(g: Garden, who: string, x: number, z: number, now: number): unknown;
  search(g: Garden, who: string, x: number, z: number, now: number): void;
  help(g: Garden, instanceId: string, level: number, key: string, who: string, now: number): void;
  place(g: Garden, kind: string, who: string): void;
  pickup(g: Garden, decorId: string, who: string): void;
}
const mark = (q: QuestInstance, step: string, c: Contribution) => { if (!q.progress[step]) { q.progress[step] = c; q.updatedAt = c.at; } };
export interface QuestNudge { questId: QuestId; text: string; detail: string; tool: null }
export function nextQuestStep(g: Garden, who: string): QuestNudge | null {
  const q = g.mysteries?.instances.find((q) => q.status === 'active' && q.presentation && (q.ownerMemberId === who || q.participants.includes(who)));
  return q ? { questId: q.questId, text: `🏴 ${q.presentation!.title} · 查看线索`, detail: q.presentation!.lines.join(' '), tool: null } : null;
}
export function digTarget(g: Garden, who: string, x: number, z: number) {
  return g.mysteries?.instances.find((q) => {
    const p = q.presentation?.digSpot;
    if (!p || (q.ownerMemberId !== who && !q.participants.includes(who))) return false;
    const w = pointWorld(p); return Math.hypot(x - w.x, z - w.z) < .75;
  }) ?? null;
}
export function digNear(g: Garden, who: string, x: number, z: number) {
  return Math.min(Infinity, ...(g.mysteries?.instances.filter(q => q.ownerMemberId === who || q.participants.includes(who)).flatMap(q => {
    const p = q.presentation?.digSpot; if (!p) return [];
    const w = pointWorld(p); return [Math.hypot(x - w.x, z - w.z)];
  }) ?? []));
}
