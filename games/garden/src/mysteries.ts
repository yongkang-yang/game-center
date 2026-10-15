// Versioned quest catalogue and deterministic rules. The complete state stays on the server;
// only memberView() may cross the API boundary. Stored atomically with the garden row.
import type { Garden, DecorKind, Action } from './sim.js';
import { GardenError } from './sim.js';
import { LANDSCAPE, landscapeItem } from './landscape.js';

export type QuestId = 'stone_secret' | 'two_stars' | 'lost_map';
export type Scope = 'personal' | 'shared';
export type QuestVerb = 'clue' | 'open' | 'seed' | 'water' | 'dig' | 'claim';
export interface QuestDefinition {
  id: QuestId; version: number; title: string; scope: Scope; story: string;
  unlock: 'large_stone' | 'plant' | 'cleanup'; steps: { id: string; title: string }[]; rewards: string[];
}
export const QUESTS: QuestDefinition[] = [
  { id: 'stone_secret', version: 1, title: '石头下的秘密', scope: 'personal', unlock: 'large_stone',
    story: '石头下面竟然藏着一把旧钥匙。它究竟能打开什么？',
    steps: [{ id: 'key', title: '找到生锈钥匙' }, { id: 'clue', title: '查看钥匙的线索' }, { id: 'open', title: '开启旧宝箱' }], rewards: ['ancient_chest', 'old_key_record'] },
  { id: 'two_stars', version: 1, title: '两颗星星', scope: 'shared', unlock: 'plant',
    story: '只有两颗星星都醒来，沉睡的花灯才会亮起。',
    steps: [{ id: 'seedA', title: '第一位成员领取星光种子' }, { id: 'seedB', title: '另一位成员领取星光种子' }, { id: 'waterA', title: '第一位成员浇灌自己的星光植物' }, { id: 'waterB', title: '另一位成员浇灌自己的星光植物' }], rewards: ['twin_star_lamp', 'twin_star_badge'] },
  { id: 'lost_map', version: 1, title: '失落的藏宝图', scope: 'personal', unlock: 'cleanup',
    story: '三块旧纸拼成了一张地图。地图上的叉号，似乎就在这座岛上。',
    steps: [{ id: 'map_fragment_1', title: '整理环境，发现第一片地图' }, { id: 'map_fragment_2', title: '有效种植，发现第二片地图' }, { id: 'map_fragment_3', title: '有效浇水，发现第三片地图' }, { id: 'dig', title: '拼合地图，挖掘宝藏' }], rewards: ['crystal_tree', 'restored_map'] },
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
  item('starlight_seed', '星光种子', 'clue', 'rare', '种下两颗星光，分别为自己的小苗浇一次水。'),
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
  placedAt: number | null; placement: { decorId: string; x: number; z: number; rot: number } | null;
  nicknameSnapshot?: string[];
}
export interface Mysteries {
  version: 1; sequence: number; instances: QuestInstance[]; grants: MysteryGrant[];
  // Server-only: never expose another member's pre-unlock fragments or request receipts.
  fragments: Record<string, Record<string, Contribution>>; receipts: Record<string, string[]>; seen: Record<string, number>;
}
export const emptyMysteries = (): Mysteries => ({ version: 1, sequence: 0, instances: [], grants: [], fragments: {}, receipts: {}, seen: {} });
export const definition = (q: QuestInstance) => QUESTS.find((d) => d.id === q.questId)!;
const visible = (x: { scope: Scope; ownerMemberId: string | null }, who: string) => x.scope === 'shared' || x.ownerMemberId === who;
export function memberView(g: Garden, who: string): Garden {
  if (!g.members.some((m) => m.id === who)) throw new GardenError('你还不是这个花园的成员');
  const view = structuredClone(g), m = g.mysteries ?? emptyMysteries();
  view.mysteries = { ...emptyMysteries(), instances: m.instances.filter((q) => visible(q, who)),
    grants: m.grants.filter((x) => visible(x, who)).map((x, index) => x.scope === 'shared' && x.sourceQuest && m.instances.some((q) => q.id === x.sourceInstanceId && q.scope === 'personal' && q.ownerMemberId !== who)
      ? { ...x, grantId: `shared-decor:${index}`, sourceInstanceId: 'personal-reward', sourceQuest: null } : x), seen: { [who]: m.seen[who] ?? 0 } };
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
export function mysteryEvent(g: Garden, kind: 'cleanup' | 'plant' | 'water', who: string, now: number, objectId?: string) {
  const m = g.mysteries ??= emptyMysteries();
  const c = { memberId: who, eventId: `garden-event:${++m.sequence}`, at: now };
  const f = m.fragments[who] ??= {};
  const exhausted = !LANDSCAPE.some((i) => !g.cleared.includes(i.id));
  if (kind === 'cleanup' || exhausted) f.map_fragment_1 ??= c;
  if (kind === 'plant') f.map_fragment_2 ??= c;
  if (kind === 'water') f.map_fragment_3 ??= c;
  // A previously cleared big rock must not strand new members / old saves.
  const bigGone = g.cleared.includes('native-rock:large');
  if (kind === 'cleanup' && landscapeItem(objectId ?? '')?.kind === 'stone' && (landscapeItem(objectId!)!.size >= .8)
      || kind !== 'cleanup' && bigGone) {
    const q = unlock(g, 'stone_secret', who, now); mark(q, 'key', c);
  }
  if (kind === 'plant' || kind === 'water') unlock(g, 'two_stars', who, now);
  if (f.map_fragment_1) {
    const q = unlock(g, 'lost_map', who, now);
    for (const [step, contribution] of Object.entries(f)) mark(q, step, contribution);
  }
  // Optional drops cannot change petals and each keepsake is unique per member.
  for (const drop of MYSTERY_DROPS) {
    let h = 2166136261;
    for (const ch of `${g.createdAt}:${who}:${c.eventId}:${drop.item}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    if ((h >>> 0) / 4294967296 < drop.chance && !m.grants.some((x) => x.itemId === drop.item && x.ownerMemberId === who))
      m.grants.push({ grantId: `drop:${who}:${drop.item}`, itemId: drop.item, scope: 'personal', ownerMemberId: who,
        sourceInstanceId: c.eventId, sourceQuest: null, claimedAt: now, placedAt: null, placement: null });
  }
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
  if (q.questId === 'stone_secret') {
    if (verb === 'clue') mark(q, 'clue', c);
    else if (verb === 'open' && q.progress.clue) mark(q, 'open', c);
    else throw new GardenError('先查看钥匙的线索');
    if (!q.participants.includes(who)) q.participants.push(who);
  } else if (q.questId === 'two_stars') {
    if (verb === 'seed') {
      if (!q.participants.includes(who)) {
        if (q.participants.length >= 2) throw new GardenError('两颗种子已经有主人了');
        q.participants.push(who);
      }
      mark(q, q.participants.indexOf(who) === 0 ? 'seedA' : 'seedB', c);
    } else if (verb === 'water' && q.participants.includes(who)) {
      mark(q, q.participants.indexOf(who) === 0 ? 'waterA' : 'waterB', c);
    } else throw new GardenError('请先领取你自己的星光种子');
  } else if (q.questId === 'lost_map' && verb === 'dig' && [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`])) {
    mark(q, 'dig', c); if (!q.participants.includes(who)) q.participants.push(who);
  } else throw new GardenError('先集齐三片藏宝图');
  ready(q);
}
export function syncMysteryPlacement(g: Garden) {
  for (const kind of ['ancient_chest', 'twin_star_lamp', 'crystal_tree']) {
    const placed = g.decor.filter((d) => d.kind === kind);
    for (const [i, grant] of (g.mysteries?.grants.filter((x) => x.itemId === kind) ?? []).entries()) {
      const d = placed[i]; grant.placedAt = d?.at ?? null;
      grant.placement = d ? { decorId: d.id, x: d.x, z: d.z, rot: d.rot } : null;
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
