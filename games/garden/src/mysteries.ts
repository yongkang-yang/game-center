// Versioned quest catalogue and deterministic rules. The complete state stays on the server;
// only memberView() may cross the API boundary. Stored atomically with the garden row.
import { personalStories } from './stories.js';
import { warehouseMemberView } from './warehouse.js';
import type { Garden, DecorKind, Action } from './sim.js';
import { GardenError } from './sim.js';
import { LANDSCAPE, landscapeItem } from './landscape.js';
import { HOME, pointWorld, type IslandId, type IslandPoint } from './islands.js';

export type QuestId = 'stone_secret' | 'two_stars' | 'lost_map';
export type Scope = 'personal' | 'shared';
/** Quest steps all happen in the garden itself; the quest panel only shows progress and hands out rewards. */
export type QuestVerb = 'open' | 'claim';
export type Difficulty = '简单' | '中等' | '较难';
export interface QuestDefinition {
  id: QuestId; version: number; title: string; scope: Scope; story: string; difficulty: Difficulty; hint: string;
  steps: { id: string; title: string }[]; rewards: string[];
}
/** Where the old chest lies half-buried (under the big old tree) and where the treasure map's X is (between the pond and the path). */
/** Dig spots, as island + local x/z (both on the main island, whose local coordinates are world coordinates). */
export const CHEST_AT = { island: HOME, x: 5.2, z: -5.3 } as const;
export const MAP_X = { island: HOME, x: -2.0, z: 6.0 } as const;
const near = (p: IslandPoint, x: number, z: number) => { const w = pointWorld(p); return Math.hypot(x - w.x, z - w.z); };
export const DIG_RADIUS = 0.75;
export const QUESTS: QuestDefinition[] = [
  { id: 'stone_secret', version: 2, title: '石头下的秘密', scope: 'personal', difficulty: '简单',
    story: '大石头下面压着一把生锈的钥匙，钥匙柄是一片叶子。岛上哪里有叶子形状的锁孔？',
    hint: '去大树下面找找冒着微光的土堆，用「铲除」挖开它。',
    steps: [{ id: 'key', title: '搬开大石头，找到生锈钥匙' }, { id: 'dig', title: '在大树下挖出半埋的旧木箱' }, { id: 'open', title: '点一下木箱，用钥匙打开' }],
    rewards: ['ancient_chest', 'old_key_record'] },
  { id: 'two_stars', version: 2, title: '两颗星星', scope: 'shared', difficulty: '中等',
    story: '夜里浇花时，泥土里闪过一点星光。听说要两个人各自种下、亲手照顾，沉睡的花灯才会亮起。',
    hint: '晚上 8 点以后浇花才可能发现星光种子；种子在「种花」里，种下后只能由主人自己浇水，下雨不算。',
    steps: [{ id: 'seedA', title: '夜里浇花，找到第一颗星光种子' }, { id: 'seedB', title: '另一位也在夜里找到自己的种子' },
      { id: 'plantA', title: '把第一颗星光种进花圃' }, { id: 'plantB', title: '把第二颗星光种进花圃' },
      { id: 'bloomA', title: '亲手浇水，让第一颗星光开花' }, { id: 'bloomB', title: '亲手浇水，让第二颗星光开花' }],
    rewards: ['twin_star_lamp', 'twin_star_badge'] },
  { id: 'lost_map', version: 2, title: '失落的藏宝图', scope: 'personal', difficulty: '较难',
    story: '一片泛黄的旧纸夹在石缝里，像是某张地图的一角。另外两片会在哪里？',
    hint: '第一片要整理环境时碰运气；第二片在收获开好的花时；第三片在喂鱼时。拼好后照着叉号去挖。',
    steps: [{ id: 'map_fragment_1', title: '整理环境时翻出第一片（看运气）' }, { id: 'map_fragment_2', title: '收获开好的花时，发现第二片' },
      { id: 'map_fragment_3', title: '喂鱼时，池塘边漂来第三片' }, { id: 'dig', title: '照着地图，到叉号处挖出宝藏' }],
    rewards: ['crystal_tree', 'restored_map'] },
];
export interface MysteryItem {
  id: string; name: string; english: string; category: 'clue' | 'decor' | 'collection';
  rarity: 'common' | 'rare' | 'legendary'; icon: string; model: string | null;
  description: string; placeable: boolean; repeatable: false;
}
const item = (id: string, name: string, category: MysteryItem['category'], rarity: MysteryItem['rarity'], description: string): MysteryItem =>
  ({ id, name, english: id, category, rarity, icon: `mysteries/${id}.svg`, model: category === 'decor' ? `procedural:${id}` : null, description, placeable: category === 'decor', repeatable: false });
export const MYSTERY_ITEMS: MysteryItem[] = [
  item('rusty_key', '生锈钥匙', 'clue', 'common', '铜棕色的旧钥匙，叶形齿上系着旧绳结。'),
  ...[1, 2, 3].map((n) => item(`map_fragment_${n}`, `藏宝图碎片 ${n}`, 'clue', 'rare', '泛黄的羊皮纸，断口恰好能和另一片拼合。')),
  item('starlight_seed', '星光种子', 'clue', 'rare', '夜里才会发光的种子。种进花圃，由你亲手浇水。'),
  item('ancient_chest', '古老宝箱', 'decor', 'rare', '深棕木箱与青铜包边，锁孔像一片叶子。'),
  item('old_key_record', '旧钥匙发现记录', 'collection', 'common', '收好那把钥匙，也记住第一次发现它的日子。'),
  item('twin_star_lamp', '双星花灯', 'decor', 'rare', '暖金与蓝白的星形花苞，夜里温柔发亮。'),
  item('twin_star_badge', '双星徽章', 'collection', 'rare', '两颗交织的星星，记着当时的你们。'),
  item('crystal_tree', '发光水晶树', 'decor', 'legendary', '浅紫和青绿的晶体树冠，闪光静静停在枝头。'),
  item('restored_map', '完整藏宝图', 'collection', 'legendary', '草地、旧树与红色叉号：宝藏原来就在这座岛上。'),
  item('pressed_leaf', '风中的叶笺', 'collection', 'common', '整理花园时留住的一片叶子。'),
  item('moon_pebble', '月光小石', 'collection', 'rare', '种花与浇水时偶然发现的蓝白色小石头。'),
  item('aurora_shard', '极光晶片', 'collection', 'legendary', '一枚映着淡紫晨光的晶片。'),
];
export const mysteryItem = (id: string) => MYSTERY_ITEMS.find((x) => x.id === id)!;
// Independent optional rolls; essential clues always have deterministic unlocks.
export const MYSTERY_DROPS = [{ item: 'pressed_leaf', chance: .08 }, { item: 'moon_pebble', chance: .02 }, { item: 'aurora_shard', chance: .005 }];
export interface Contribution { memberId: string; eventId: string; at: number }
export interface QuestInstance {
  id: string; questId: QuestId; version: number; scope: Scope; ownerMemberId: string | null;
  status: 'active' | 'claimable' | 'completed'; progress: Record<string, Contribution>;
  participants: string[]; createdAt: number; updatedAt: number; completedAt?: number;
  nicknameSnapshot?: string[];
}
export interface MysteryGrant {
  grantId: string; itemId: string; scope: Scope; ownerMemberId: string | null;
  sourceInstanceId: string; sourceQuest: QuestId | null; claimedAt: number;
  placedAt: number | null; placement: { decorId: string; island?: IslandId; x: number; z: number; rot: number } | null;
  nicknameSnapshot?: string[];
}
export interface Mysteries {
  version: 2; sequence: number; instances: QuestInstance[]; grants: MysteryGrant[];
  // Server-only: never expose another member's pre-unlock fragments or request receipts.
  fragments: Record<string, Record<string, Contribution>>; receipts: Record<string, string[]>; seen: Record<string, number>;
}
export const MYSTERIES_VERSION = 2;
export const emptyMysteries = (): Mysteries => ({ version: 2, sequence: 0, instances: [], grants: [], fragments: {}, receipts: {}, seen: {} });
export const definition = (q: QuestInstance) => QUESTS.find((d) => d.id === q.questId)!;
const visible = (x: { scope: Scope; ownerMemberId: string | null }, who: string) => x.scope === 'shared' || x.ownerMemberId === who;
export function memberView(g: Garden, who: string): Garden {
  if (!g.members.some((m) => m.id === who)) throw new GardenError('你还不是这个花园的成员');
  const view = structuredClone(g), m = g.mysteries ?? emptyMysteries();
  view.mysteries = { ...emptyMysteries(), instances: m.instances.filter((q) => visible(q, who)),
    grants: m.grants.filter((x) => visible(x, who)).map((x, index) => x.scope === 'shared' && x.sourceQuest && m.instances.some((q) => q.id === x.sourceInstanceId && q.scope === 'personal' && q.ownerMemberId !== who)
      ? { ...x, grantId: `shared-decor:${index}`, sourceInstanceId: 'personal-reward', sourceQuest: null } : x), seen: { [who]: m.seen[who] ?? 0 } };
  view.stories = personalStories(g.stories, who);
  view.newsRead = { [who]: [...(g.newsRead?.[who] ?? [])] };
  warehouseMemberView(view.warehouse, who);
  return view;
}
function unlock(g: Garden, id: QuestId, who: string, now: number) {
  const m = g.mysteries!, d = QUESTS.find((q) => q.id === id)!;
  let q = m.instances.find((q) => q.questId === id && (q.scope === 'shared' || q.ownerMemberId === who));
  if (!q) {
    q = { id: `${id}:${d.scope === 'shared' ? 'garden' : who}`, questId: id, version: d.version, scope: d.scope,
      ownerMemberId: d.scope === 'personal' ? who : null, status: 'active', progress: {}, participants: d.scope === 'personal' ? [who] : [], createdAt: now, updatedAt: now };
    m.instances.push(q);
  }
  return q;
}
const mark = (q: QuestInstance, step: string, c: Contribution) => { if (!q.progress[step]) { q.progress[step] = c; q.updatedAt = c.at; } };
function ready(q: QuestInstance) { if (q.status !== 'completed' && definition(q).steps.every((s) => q.progress[s.id])) q.status = 'claimable'; }
export type MysteryEventKind = 'cleanup' | 'plant' | 'water' | 'harvest' | 'feed';
const hash01 = (text: string) => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
/** Something happened in the garden: maybe a clue turns up. `night` is the garden's local night (watering). */
export function mysteryEvent(g: Garden, kind: MysteryEventKind, who: string, now: number, opts: { objectId?: string; night?: boolean } = {}) {
  const m = g.mysteries ??= emptyMysteries();
  const c = { memberId: who, eventId: `garden-event:${++m.sequence}`, at: now };
  const f = m.fragments[who] ??= {};
  // stone secret (easy): the big stone hides a key
  const item = landscapeItem(opts.objectId ?? '');
  // There is only one big stone but the quest is personal: once it's gone, any stone the other member moves will do.
  const bigStoneGone = LANDSCAPE.every((i) => i.kind !== 'stone' || i.size < .8 || g.cleared.includes(i.id));
  if (kind === 'cleanup' && item?.kind === 'stone' && (item.size >= .8 || bigStoneGone)) mark(unlock(g, 'stone_secret', who, now), 'key', c);
  // two stars (medium, shared): watering at night turns up a starlight seed for each of you
  if (kind === 'water' && opts.night) {
    const existing = m.instances.find((q) => q.questId === 'two_stars');
    if (!existing || (existing.status === 'active' && existing.participants.length < 2 && !existing.participants.includes(who))) {
      const q = unlock(g, 'two_stars', who, now);
      if (!q.participants.includes(who)) q.participants.push(who);
      mark(q, starStep(q, who, 'seed'), c);
    }
  }
  // lost map (hard): one piece is luck while tidying up, the others come from harvesting and feeding the fish
  const exhausted = !LANDSCAPE.some((i) => !g.cleared.includes(i.id));
  if (kind === 'cleanup') {
    const n = Number(f.cleanups?.at ?? 0) + 1;
    f.cleanups = { memberId: who, eventId: 'count', at: n };
    if (!f.map_fragment_1 && (hash01(`${g.createdAt}:${who}:${n}:map`) < 0.25 || n >= 6)) f.map_fragment_1 = c;
  }
  if (kind === 'harvest') { if (exhausted) f.map_fragment_1 ??= c; if (f.map_fragment_1 && f.map_fragment_1 !== c) f.map_fragment_2 ??= c; }
  if (kind === 'feed' && f.map_fragment_1) f.map_fragment_3 ??= c;
  if (f.map_fragment_1) {
    const q = unlock(g, 'lost_map', who, now);
    for (const n of [1, 2, 3]) if (f[`map_fragment_${n}`]) mark(q, `map_fragment_${n}`, f[`map_fragment_${n}`]);
    ready(q);
  }
  // Optional drops cannot change petals and each keepsake is unique per member.
  for (const drop of MYSTERY_DROPS) {
    if (hash01(`${g.createdAt}:${who}:${c.eventId}:${drop.item}`) < drop.chance && !m.grants.some((x) => x.itemId === drop.item && x.ownerMemberId === who))
      m.grants.push({ grantId: `drop:${who}:${drop.item}`, itemId: drop.item, scope: 'personal', ownerMemberId: who,
        sourceInstanceId: c.eventId, sourceQuest: null, claimedAt: now, placedAt: null, placement: null });
  }
}
/** Two stars: A is whoever found the first seed, B the other one. */
const starStep = (q: QuestInstance, who: string, what: 'seed' | 'plant' | 'bloom') => `${what}${q.participants.indexOf(who) === 0 ? 'A' : 'B'}`;
/** Do I hold a starlight seed that isn't planted yet? */
export function starlightSeedFor(g: Garden, who: string) {
  const q = g.mysteries?.instances.find((x) => x.questId === 'two_stars');
  return !!q && q.status === 'active' && q.participants.includes(who) && !!q.progress[starStep(q, who, 'seed')] && !q.progress[starStep(q, who, 'plant')];
}
export function starlightPlanted(g: Garden, who: string, now: number) {
  const q = g.mysteries?.instances.find((x) => x.questId === 'two_stars');
  if (!q || !starlightSeedFor(g, who)) throw new GardenError('你还没有星光种子');
  mark(q, starStep(q, who, 'plant'), { memberId: who, eventId: `garden-event:${++g.mysteries!.sequence}`, at: now });
}
/** A starlight plant opened (seen while settling growth). */
export function starlightBloomed(g: Garden, owner: string, at: number) {
  const q = g.mysteries?.instances.find((x) => x.questId === 'two_stars');
  if (!q || q.status !== 'active' || !q.participants.includes(owner) || !q.progress[starStep(q, owner, 'plant')]) return;
  mark(q, starStep(q, owner, 'bloom'), { memberId: owner, eventId: `bloom:${owner}`, at });
  ready(q);
}
/** What to do next in a quest that is under way, for the 「花园需要你」 bar. `tool` is the garden tool that does it. */
export interface QuestNudge { questId: QuestId; text: string; detail: string; tool: 'feed' | 'harvest' | 'water' | 'plant' | 'dig' | null }
export function nextQuestStep(g: Garden, who: string): QuestNudge | null {
  for (const q of g.mysteries?.instances ?? []) {
    if (q.status !== 'active' || !visible(q, who)) continue;
    const has = (s: string) => !!q.progress[s];
    if (q.questId === 'stone_secret') {
      if (has('key') && !has('dig')) return { questId: q.questId, text: '🏴 旧钥匙：去大树下挖开发光的土堆', detail: '大树下面有一堆冒着微光的土，选「铲除」挖开它', tool: 'dig' };
      if (has('dig') && !has('open')) return { questId: q.questId, text: '🏴 旧木箱：点一下，用钥匙打开', detail: '旧木箱就在大树下，点它用叶子钥匙打开', tool: null };
    }
    if (q.questId === 'lost_map') {
      if (!has('map_fragment_2')) return { questId: q.questId, text: '🏴 藏宝图还差两片：收获开好的花', detail: '收获开好的花时，会发现第二片地图', tool: 'harvest' };
      if (!has('map_fragment_3')) return { questId: q.questId, text: '🏴 藏宝图还差一片：去喂喂鱼', detail: g.fish.length ? '喂鱼时，池塘边会漂来第三片地图（鱼吃饱的时候要等一会儿）' : '先在池塘里放几条鱼，喂鱼时会漂来第三片地图', tool: 'feed' };
      if (!has('dig')) return { questId: q.questId, text: '🏴 藏宝图拼好了：照着叉号去挖', detail: '叉号在池塘和小路之间，选「铲除」在那里挖', tool: 'dig' };
    }
    if (q.questId === 'two_stars' && q.participants.includes(who)) {
      const s = (what: 'seed' | 'plant' | 'bloom') => starStep(q, who, what);
      if (has(s('seed')) && !has(s('plant'))) return { questId: q.questId, text: '🏴 星光种子：种进花圃', detail: '在「种花」里选星光种子，种进一个空花圃', tool: 'plant' };
      if (has(s('plant')) && !has(s('bloom'))) return { questId: q.questId, text: '🏴 你的星光：亲手浇水让它开花', detail: '星光只认主人亲手浇的水，下雨不算', tool: 'water' };
    }
  }
  return null;
}
/** Which of my quests waits for a dig here (the buried chest or the map's X)? */
export function digTarget(g: Garden, who: string, x: number, z: number): QuestInstance | null {
  for (const q of g.mysteries?.instances ?? []) {
    if (q.status !== 'active' || !visible(q, who)) continue;
    if (q.questId === 'stone_secret' && q.progress.key && !q.progress.dig && near(CHEST_AT, x, z) < DIG_RADIUS) return q;
    if (q.questId === 'lost_map' && [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`]) && !q.progress.dig && near(MAP_X, x, z) < DIG_RADIUS) return q;
  }
  return null;
}
/** How close a dig was to something you're looking for (for a "warmer / colder" nudge). */
export function digNear(g: Garden, who: string, x: number, z: number) {
  let best = Infinity;
  for (const q of g.mysteries?.instances ?? []) {
    if (q.status !== 'active' || !visible(q, who) || q.progress.dig) continue;
    if (q.questId === 'stone_secret' && q.progress.key) best = Math.min(best, near(CHEST_AT, x, z));
    if (q.questId === 'lost_map' && [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`])) best = Math.min(best, near(MAP_X, x, z));
  }
  return best;
}
export function questDig(g: Garden, who: string, x: number, z: number, now: number) {
  const q = digTarget(g, who, x, z);
  if (!q) throw new GardenError('这里挖不到东西');
  mark(q, 'dig', { memberId: who, eventId: `quest-event:${++g.mysteries!.sequence}`, at: now });
  ready(q);
  return q;
}
export function questAction(g: Garden, instanceId: string, verb: QuestVerb, who: string, now: number) {
  const m = g.mysteries ??= emptyMysteries();
  const q = m.instances.find((x) => x.id === instanceId && visible(x, who));
  if (!q) throw new GardenError('无法访问这个探索任务');
  if (q.status === 'completed') { if (verb === 'claim') return; throw new GardenError('这个任务已经完成了'); }
  const c = { memberId: who, eventId: `quest-event:${++m.sequence}`, at: now };
  if (verb === 'claim') {
    if (q.status !== 'claimable') throw new GardenError('先完成任务步骤');
    const names = q.participants.map((id) => g.members.find((x) => x.id === id)?.nick ?? '花园成员');
    for (const id of definition(q).rewards) {
      const it = mysteryItem(id), grantId = `${q.id}:${id}`;
      if (m.grants.some((x) => x.grantId === grantId)) continue;
      m.grants.push({ grantId, itemId: id, scope: it.placeable ? 'shared' : q.scope,
        ownerMemberId: it.placeable || q.scope === 'shared' ? null : who, sourceInstanceId: q.id,
        sourceQuest: q.questId, claimedAt: now, placedAt: null, placement: null, ...(q.scope === 'shared' ? { nicknameSnapshot: names } : {}) });
      if (it.placeable) g.inventory[id as DecorKind] = (g.inventory[id as DecorKind] ?? 0) + 1;
    }
    q.status = 'completed'; q.completedAt = now; q.updatedAt = now; q.nicknameSnapshot = names;
    return;
  }
  if (verb === 'open' && q.questId === 'stone_secret') {
    if (!q.progress.dig) throw new GardenError('先把木箱挖出来');
    mark(q, 'open', c);
    ready(q);
    return;
  }
  throw new GardenError('任务更新了，刷新页面看看新的玩法');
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
  // Quest progress/grants remain permanently unique even after old transport receipts expire.
  if (receipts.length > 512) receipts.splice(0, receipts.length - 512);
}
