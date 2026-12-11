// Storage/wire contract and helpers operating ONLY on the server-filtered member view.
import type { Garden, Action } from './sim.js';
import { GardenError, raining } from './sim.js';
import { pointWorld, type IslandId, type IslandPoint } from './islands.js';
export type QuestId = 'stone_secret' | 'two_stars' | 'lost_map' | 'dog_letter' | 'after_rain' | 'golden_fruit' | 'message_bottle';
export type Scope = 'personal' | 'shared';
/** Quest steps happen in the garden itself (tapping a quest object there); the quest panel shows progress,
 *  hands out rewards and, for the message bottle, takes the line written into it. */
export type QuestVerb = 'open' | 'claim' | 'read' | 'tap' | 'plant' | 'grow' | 'throw' | 'find' | 'reply';
/** A quest object standing in the garden for one member: tapping it sends `verb` for `instanceId`
 *  ('dig' digs at its spot, 'search' looks at it before any quest exists). */
export type QuestMarkKind = 'envelope' | 'letter_mound' | 'rainbow' | 'golden_fruit' | 'golden_sprout' | 'bottle' | 'drift_bottle';
export interface QuestMark { id: string; kind: QuestMarkKind; at: IslandPoint; instanceId: string; verb: QuestVerb | 'dig' | 'search'; from?: number }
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
  /** Server-only: where this quest's object lies (the dog's envelope, the golden fruit). */
  spot?: IslandPoint;
  /** Server-only: lines written into the message bottle, by step. */
  texts?: Record<string, string>;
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
  /** Server-only: each member's run of daily shakes of one tree (local days). */
  streaks?: Record<string, Record<string, { day: number; n: number }>>;
  /** Member view only: the quest objects this member can see and tap in the garden. */
  marks?: QuestMark[];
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
  for (const kind of ['ancient_chest', 'twin_star_lamp', 'crystal_tree', 'old_mailbox', 'rainbow_arch', 'golden_tree', 'glass_bottle']) {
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
  /** An old letter to read in the card (the dog's envelope). */
  letter?: string[];
  /** Lines in the message bottle so far, oldest first. */
  messages?: { mine: boolean; text: string }[];
  /** The card offers a line to write and this verb to send it with. */
  write?: 'throw' | 'reply';
}
export interface MysteryPolicy {
  event(g: Garden, kind: 'cleanup' | 'plant' | 'water' | 'harvest' | 'feed' | 'ball' | 'shake', who: string, now: number, opts?: { objectId?: string; night?: boolean }): void;
  action(g: Garden, instanceId: string, verb: QuestVerb, who: string, now: number, text?: string): void;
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
/** The longest line that fits in the message bottle. */
export const BOTTLE_TEXT_MAX = 60;
const RAIN_HAPPENINGS = ['rain', 'storm', 'realrain'];
/** Is it raining on the garden right now (real weather, or a rain/storm happening)? */
export const rainingNow = (g: Pick<Garden, 'weather' | 'happenings'>, now: number) =>
  raining(g, now) || g.happenings.some((h) => RAIN_HAPPENINGS.includes(h.kind) && h.at <= now && now < h.until);
/** The quest objects to draw now: a rainbow waits for the rain to stop, a drifting bottle for its day. */
export const visibleMarks = (g: Garden, now: number) =>
  (g.mysteries?.marks ?? []).filter((k) => (k.from ?? 0) <= now && !(k.kind === 'rainbow' && rainingNow(g, now)));
