// SERVER ONLY: catalogue, clue sources, solutions and reward rules must never enter a browser bundle.
// Versioned quest catalogue and deterministic rules. The complete state stays on the server;
// only memberView() may cross the API boundary. Stored atomically with the garden row.
import { personalStories } from '../games/garden/src/stories.js';
import { projectMessageStyles, visibleNote } from './garden-message-styles.js';
import { warehouseMemberView } from '../games/garden/src/warehouse.js';
import { emptyMysteries, rainingNow, BOTTLE_TEXT_MAX, type QuestId, type QuestVerb, type QuestInstance, type Contribution, type MysteryItem, type QuestDefinition, type QuestPresentation, type QuestMark } from '../games/garden/src/mysteries.js';
import type { Garden, DecorKind } from '../games/garden/src/sim.js';
import { GardenError, dayOf, defaultPetBed, ballSpotOk, wxz } from '../games/garden/src/sim.js';
import { homePondShape, homeTerrainLevel, pondCenter, pondPoint } from '../games/garden/src/home-expansion.js';
import { islandPlacementClear, placementIslands } from '../games/garden/src/island-placement.js';
import { LANDSCAPE, landscapeItem, landscapePosition } from '../games/garden/src/landscape.js';
import { HOME, pointWorld, type IslandId, type IslandPoint } from '../games/garden/src/islands.js';

/** Where the old chest lies half-buried (under the big old tree) and where the treasure map's X is (between the pond and the path). */
/** Dig spots, as island + local x/z (both on the main island, whose local coordinates are world coordinates). */
export const CHEST_AT = { island: HOME, x: 5.2, z: -5.3 } as const;
export const MAP_X = { island: HOME, x: -2.0, z: 6.0 } as const;
const near = (p: IslandPoint, x: number, z: number) => { const w = pointWorld(p); return Math.hypot(x - w.x, z - w.z); };
export const DIG_RADIUS = 0.75;
/** The dog's old letter points under the lighthouse: a loose heap of earth at the tower's foot (lighthouse island). */
export const LETTER_AT = { island: 'lighthouse', x: 1.3, z: 0.95 } as const;
/** The empty bottle lies on the lighthouse island's shore, by the port. */
export const SHORE_BOTTLE_AT = { island: 'lighthouse', x: 2.6, z: 1.9 } as const;
/** After the rain, the little rainbow stands on the main island's eastern edge, clear of the woodshop. */
export const RAINBOW_AT = { island: HOME, x: 6.4, z: 0.9 } as const;
export const MARK_RADIUS = 0.9;
const DAY = 24 * 3600_000;
/** The start of the local day after `at`: a drifting bottle takes a night to arrive. */
const nextDay = (g: Garden, at: number) => (dayOf(g, at) + 1) * DAY - g.tz * 60_000;
const RAIN_KINDS = ['rain', 'storm', 'realrain'];
/** A rainy local day: it is raining now, or rain fell earlier today (including an overnight shower). */
export const rainyDay = (g: Garden, now: number) => rainingNow(g, now)
  || g.happenings.some((h) => RAIN_KINDS.includes(h.kind) && h.at <= now && (dayOf(g, h.at) === dayOf(g, now) || (h.until > h.at && dayOf(g, Math.min(now, h.until) - 1) === dayOf(g, now))))
  || (g.rainAt > 0 && g.rainAt <= now && dayOf(g, g.rainAt) === dayOf(g, now));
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
  { id: 'dog_letter', version: 1, title: '小狗叼来的信', scope: 'personal', difficulty: '简单',
    story: '陪小狗玩球时，它叼回来一只泛黄的旧信封。信里说，有一件旧东西埋在灯塔下面。',
    hint: '多陪小狗玩球；拿到信封后打开读一读，再去灯塔脚下挖开那堆松土。',
    steps: [{ id: 'envelope', title: '陪小狗玩球，它叼回一只旧信封' }, { id: 'read', title: '打开信封，读那封旧信' }, { id: 'dig', title: '到灯塔脚下，挖出埋着的东西' }],
    rewards: ['old_mailbox', 'old_letter'] },
  { id: 'after_rain', version: 1, title: '雨后的彩虹', scope: 'shared', difficulty: '中等',
    story: '下雨的那天，花园好像在等两个人一起照顾它。雨停以后，会有什么出现在岛边？',
    hint: '下雨那天，两位成员各自浇一次花、喂一次鱼；雨停后去岛边点一下彩虹。',
    steps: [{ id: 'waterA', title: '下雨那天，你浇了花' }, { id: 'feedA', title: '下雨那天，你喂了鱼' },
      { id: 'waterB', title: '下雨那天，另一位浇了花' }, { id: 'feedB', title: '下雨那天，另一位喂了鱼' },
      { id: 'tapA', title: '雨停后，碰一碰岛边的彩虹' }, { id: 'tapB', title: '另一位也碰一碰彩虹' }],
    rewards: ['rainbow_arch'] },
  { id: 'golden_fruit', version: 1, title: '摇树的果子', scope: 'personal', difficulty: '简单',
    story: '摇树的时候，树梢上闪过一点金光。听说要连着三天去摇同一棵树，它才肯掉下来。',
    hint: '连续三天每天摇同一棵树；第三天落下的金果种在树旁，第二天再来看它。',
    steps: [{ id: 'shake1', title: '摇树时，看见树梢的金光' }, { id: 'shake2', title: '第二天，再摇同一棵树' }, { id: 'shake3', title: '第三天，金果落下来了' },
      { id: 'plant', title: '把金果种在树旁' }, { id: 'grow', title: '隔天再来，看它长成小金树' }],
    rewards: ['golden_tree'] },
  { id: 'message_bottle', version: 1, title: '两个人的漂流瓶', scope: 'shared', difficulty: '较难',
    story: '灯塔岛的岸边搁着一只空玻璃瓶。写一句话放进去，它会漂到谁的身边？',
    hint: '一人在灯塔岛岸边写下一句话扔进海里；第二天另一人在池塘边捡到瓶子并回信；再过一天，瓶子漂回第一个人身边。',
    steps: [{ id: 'bottle', title: '在灯塔岛岸边捡到空瓶子' }, { id: 'throwA', title: '写一句话，把瓶子扔进海里' },
      { id: 'findB', title: '另一位在池塘边捡到瓶子' }, { id: 'replyB', title: '写好回信，把瓶子扔回去' }, { id: 'findA', title: '回信漂回了池塘边' }],
    rewards: ['glass_bottle'] },
];
const item = (id: string, name: string, category: MysteryItem['category'], rarity: MysteryItem['rarity'], description: string): MysteryItem =>
  ({ id, name, english: id, category, rarity, icon: `mysteries/${id}.svg`, model: category === 'decor' ? `procedural:${id}` : null, description, placeable: category === 'decor', repeatable: false });
export const MYSTERY_ITEMS: MysteryItem[] = [
  item('rusty_key', '生锈钥匙', 'clue', 'common', '铜棕色的旧钥匙，叶形齿上系着旧绳结。'),
  ...[1, 2, 3].map((n) => item(`map_fragment_${n}`, `藏宝图碎片 ${n}`, 'clue', 'rare', '泛黄的羊皮纸，断口恰好能和另一片拼合。')),
  item('starlight_seed', '星光种子', 'clue', 'rare', '一颗轻轻发光的小种子。'),
  item('ancient_chest', '古老宝箱', 'decor', 'rare', '深棕木箱与青铜包边，锁孔像一片叶子。'),
  item('old_key_record', '旧钥匙发现记录', 'collection', 'common', '收好那把钥匙，也记住第一次发现它的日子。'),
  item('twin_star_lamp', '双星花灯', 'decor', 'rare', '暖金与蓝白的星形花苞，夜里温柔发亮。'),
  item('twin_star_badge', '双星徽章', 'collection', 'rare', '两颗交织的星星，记着当时的你们。'),
  item('crystal_tree', '发光水晶树', 'decor', 'legendary', '浅紫和青绿的晶体树冠，闪光静静停在枝头。'),
  item('restored_map', '完整藏宝图', 'collection', 'legendary', '草地、旧树与红色叉号：宝藏原来就在这座岛上。'),
  item('old_envelope', '泛黄的信封', 'clue', 'common', '封口的火漆早就裂开了，边角被小狗叼得有点皱。'),
  item('old_mailbox', '旧邮筒', 'decor', 'rare', '漆色斑驳的绿色邮筒，投信口里好像还藏着一封没寄出的信。'),
  item('old_letter', '灯塔下的旧信', 'collection', 'common', '一封写给陌生人的信，告诉你灯塔脚下埋着东西。'),
  item('rain_pearl', '一颗雨珠', 'clue', 'common', '落在花瓣上久久不化的雨珠，映着灰蓝的天。'),
  item('rainbow_arch', '彩虹小拱门', 'decor', 'rare', '两朵小云托着一道彩虹，雨后的颜色被留了下来。'),
  item('golden_glint', '树梢的金光', 'clue', 'common', '摇树时树梢上闪了一下，好像有什么在等你。'),
  item('golden_fruit', '金色果子', 'clue', 'rare', '沉甸甸的一颗，表皮像涂了一层蜂蜜。'),
  item('golden_tree', '金果小树', 'decor', 'rare', '金色叶子的小树，枝头挂着几颗小金果，风一吹就轻轻摇。'),
  item('drift_bottle', '漂流瓶', 'clue', 'rare', '透明的玻璃瓶，木塞塞得紧紧的，装得下一张纸条。'),
  item('glass_bottle', '玻璃瓶摆件', 'decor', 'legendary', '立在漂流木上的玻璃瓶，里面卷着你们一来一回的两张纸条。'),
  item('pressed_leaf', '风中的叶笺', 'collection', 'common', '整理花园时留住的一片叶子。'),
  item('moon_pebble', '月光小石', 'collection', 'rare', '种花与浇水时偶然发现的蓝白色小石头。'),
  item('aurora_shard', '极光晶片', 'collection', 'legendary', '一枚映着淡紫晨光的晶片。'),
];
export const mysteryItem = (id: string) => MYSTERY_ITEMS.find((x) => x.id === id)!;
// Independent optional rolls; essential clues always have deterministic unlocks.
export const MYSTERY_DROPS = [{ item: 'pressed_leaf', chance: .08 }, { item: 'moon_pebble', chance: .02 }, { item: 'aurora_shard', chance: .005 }];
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
export type MysteryEventKind = 'cleanup' | 'plant' | 'water' | 'harvest' | 'feed' | 'ball' | 'shake';
/** Joins a two-person shared quest: the first member is slot A, the second slot B, nobody else. */
function joinShared(g: Garden, id: QuestId, who: string, now: number) {
  const existing = (g.mysteries ??= emptyMysteries()).instances.find((q) => q.questId === id);
  if (existing && (existing.status !== 'active' || (!existing.participants.includes(who) && existing.participants.length >= 2))) return null;
  const q = unlock(g, id, who, now);
  if (!q.participants.includes(who)) q.participants.push(who);
  return q;
}
/** A clear patch of lawn beside the dog's bed for the envelope: where a ball could land, and out from under
 *  the decorations and trees around it (the starter wheelbarrow stands right next to the default bed). */
function envelopeSpot(g: Garden): IslandPoint {
  const bed = g.pet?.bed ?? defaultPetBed(g), terrain = homeTerrainLevel(g), pond = homePondShape(g);
  const clear = (w: { x: number; z: number }, list: { island?: IslandId; x: number; z: number }[], r: number) =>
    list.every((o) => { const p = wxz(o, terrain); return Math.hypot(p.x - w.x, p.z - w.z) >= r; });
  for (const [dx, dz] of [[1.05, 1.05], [1.4, 1.05], [0.7, 1.4], [-1.05, 0], [-1.05, -1.2], [0.7, -0.35], [-0.75, 0.55], [0.45, 0.8]]) {
    const at = { island: bed.island, x: round2(bed.x + dx), z: round2(bed.z + dz) }, w = wxz(at, terrain);
    const scenery = LANDSCAPE.filter((i) => i.kind !== 'grass' && i.kind !== 'flower' && !g.cleared.includes(i.id))
      .every((i) => { const p = landscapePosition(i, pond, terrain); return Math.hypot(p.x - w.x, p.z - w.z) >= i.radius + 0.3; });
    if (ballSpotOk(g, w.x, w.z) && scenery && clear(w, g.decor, 0.65) && clear(w, g.trees, 0.85)) return at;
  }
  return { island: bed.island, x: round2(bed.x + 1.05), z: round2(bed.z + 1.05) };
}
/** A clear patch of ground beside the shaken tree for the fallen golden fruit and its sprout,
 *  staying on the tree's island and out from under nearby decor, scenery and other trees. */
function fruitSpot(g: Garden, t: Garden['trees'][number]): IslandPoint {
  const islandId = t.island ?? HOME, terrain = homeTerrainLevel(g), pond = homePondShape(g);
  const others = g.trees.filter((x) => x.id !== t.id);
  // Exclude the shaken tree itself when testing home-island walkability so the fruit can rest right beside its trunk.
  const withoutSelf: Garden = { ...g, trees: others };
  const clear = (w: { x: number; z: number }, list: { island?: IslandId; x: number; z: number }[], r: number) =>
    list.every((o) => { const p = wxz(o, terrain); return Math.hypot(p.x - w.x, p.z - w.z) >= r; });
  const satellite = islandId === HOME ? null : placementIslands(g.islands).find((i) => i.id === islandId) ?? null;
  for (const [dx, dz] of [[0.55, 0.6], [-0.55, 0.6], [0.65, -0.45], [-0.65, -0.45], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) {
    const at = { island: islandId, x: round2(t.x + dx), z: round2(t.z + dz) }, w = wxz(at, terrain);
    const groundOk = islandId === HOME
      ? ballSpotOk(withoutSelf, w.x, w.z) && LANDSCAPE.filter((i) => i.kind !== 'grass' && i.kind !== 'flower' && !g.cleared.includes(i.id))
        .every((i) => { const p = landscapePosition(i, pond, terrain); return Math.hypot(p.x - w.x, p.z - w.z) >= i.radius + 0.25; })
      : !!satellite && islandPlacementClear(satellite, w.x, w.z, 0.25);
    if (groundOk && clear(w, g.decor, 0.55) && clear(w, others, 0.75)) return at;
  }
  const len = Math.hypot(t.x, t.z);
  return len > 0.8
    ? { island: islandId, x: round2(t.x - (t.x / len) * 0.65), z: round2(t.z - (t.z / len) * 0.65) }
    : { island: islandId, x: round2(t.x + 0.55), z: round2(t.z + 0.6) };
}
const slot = (q: QuestInstance, who: string) => (q.participants.indexOf(who) === 0 ? 'A' : 'B');
const round2 = (v: number) => Math.round(v * 100) / 100;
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
  // dog letter (easy): playing ball, the dog fetches an old envelope back to its bed
  if (kind === 'ball' && g.pet && !m.instances.some((q) => q.questId === 'dog_letter' && q.ownerMemberId === who)) {
    const n = Number(f.plays?.at ?? 0) + 1;
    f.plays = { memberId: who, eventId: 'count', at: n };
    if (hash01(`${g.createdAt}:${who}:${n}:letter`) < 0.3 || n >= 3) {
      const q = unlock(g, 'dog_letter', who, now);
      q.spot = envelopeSpot(g);
      mark(q, 'envelope', c);
    }
  }
  // after the rain (medium, shared): on a rainy day each of you waters the flowers and feeds the fish
  if ((kind === 'water' || kind === 'feed') && rainyDay(g, now)) {
    const q = joinShared(g, 'after_rain', who, now);
    if (q) mark(q, `${kind}${slot(q, who)}`, c);
  }
  // golden fruit (easy): shake the same tree three local days in a row
  if (kind === 'shake' && opts.objectId) {
    const t = g.trees.find((x) => x.id === opts.objectId), day = dayOf(g, now);
    const runs = ((m.streaks ??= {})[who] ??= {});
    const prev = runs[opts.objectId];
    runs[opts.objectId] = { day, n: prev?.day === day ? prev.n : prev?.day === day - 1 ? prev.n + 1 : 1 };
    for (const [id, r] of Object.entries(runs)) if (r.day < day - 1) delete runs[id];
    const existing = m.instances.find((q) => q.questId === 'golden_fruit' && q.ownerMemberId === who);
    if (t && (!existing || (existing.status === 'active' && !existing.progress.shake3))) {
      const q = unlock(g, 'golden_fruit', who, now), best = Math.max(...Object.values(runs).map((r) => r.n));
      mark(q, 'shake1', c);
      // a missed day starts the run over (the first glint stays found)
      if (best < 2) delete q.progress.shake2; else mark(q, 'shake2', c);
      if (runs[t.id].n >= 3) {
        mark(q, 'shake3', c);
        q.spot = fruitSpot(g, t);
      }
    }
  }
  // Optional drops cannot change petals and each keepsake is unique per member.
  for (const drop of MYSTERY_DROPS) {
    if (hash01(`${g.createdAt}:${who}:${c.eventId}:${drop.item}`) < drop.chance && !m.grants.some((x) => x.itemId === drop.item && x.ownerMemberId === who))
      m.grants.push({ grantId: `drop:${who}:${drop.item}`, itemId: drop.item, scope: 'personal', ownerMemberId: who,
        sourceInstanceId: c.eventId, sourceQuest: null, claimedAt: now, placedAt: null, placement: null });
  }
}
/** Which of my quests waits for a dig here (the buried chest or the map's X)? */
export function digTarget(g: Garden, who: string, x: number, z: number): QuestInstance | null {
  for (const q of g.mysteries?.instances ?? []) {
    if (q.status !== 'active' || !visible(q, who)) continue;
    if (q.questId === 'stone_secret' && q.progress.key && !q.progress.dig && near(CHEST_AT, x, z) < DIG_RADIUS) return q;
    if (q.questId === 'lost_map' && [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`]) && !q.progress.dig && near(MAP_X, x, z) < DIG_RADIUS) return q;
    if (q.questId === 'dog_letter' && q.progress.read && !q.progress.dig && near(LETTER_AT, x, z) < DIG_RADIUS) return q;
  }
  return null;
}
export function questDig(g: Garden, who: string, x: number, z: number, now: number) {
  const q = digTarget(g, who, x, z);
  if (!q) throw new GardenError('这里挖不到东西');
  mark(q, 'dig', { memberId: who, eventId: `quest-event:${++g.mysteries!.sequence}`, at: now });
  ready(q);
  return q;
}
/** The bottle drifted ashore by the pond for `who` (it takes a night): the partner's first find, or the reply. */
function bottleWaiting(g: Garden, q: QuestInstance, who: string, now: number) {
  if (q.questId !== 'message_bottle' || q.status !== 'active' || !g.members.some((x) => x.id === who)) return false;
  const [writer] = q.participants, p = q.progress;
  if (who === writer) return !!p.replyB && !p.findA && now >= nextDay(g, p.replyB.at);
  return !!p.throwA && !p.findB && q.participants.length < 2 && now >= nextDay(g, p.throwA.at);
}
function bottleText(text: unknown) {
  // one plain line: no control characters, collapsed spaces
  const line = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!line) throw new GardenError('先写一句话再放进瓶子');
  return [...line].slice(0, BOTTLE_TEXT_MAX).join('');
}
export function questAction(g: Garden, instanceId: string, verb: QuestVerb, who: string, now: number, text?: string) {
  const m = g.mysteries ??= emptyMysteries();
  const q = m.instances.find((x) => x.id === instanceId && (discovered(x, who) || (verb === 'find' && bottleWaiting(g, x, who, now))));
  if (!q) throw new GardenError('无法访问这个探索任务');
  if (q.status === 'completed') { if (verb === 'claim') return; throw new GardenError('这个任务已经完成了'); }
  const c = { memberId: who, eventId: `quest-event:${++m.sequence}`, at: now };
  if (verb === 'claim') {
    if (q.status !== 'claimable') throw new GardenError('现在还不能这样做');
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
    if (!q.progress.dig) throw new GardenError('现在还不能这样做');
    mark(q, 'open', c);
    ready(q);
    return;
  }
  const p = q.progress, step = (id: string) => { mark(q, id, c); ready(q); };
  if (verb === 'read' && q.questId === 'dog_letter') {
    if (!p.envelope || p.read) throw new GardenError('现在还不能这样做');
    return step('read');
  }
  if (verb === 'tap' && q.questId === 'after_rain') {
    const s = slot(q, who);
    if (!q.participants.includes(who) || !['waterA', 'feedA', 'waterB', 'feedB'].every((id) => p[id]) || p[`tap${s}`]) throw new GardenError('现在还不能这样做');
    if (rainingNow(g, now)) throw new GardenError('雨还没停，等雨停了再来看看');
    return step(`tap${s}`);
  }
  if (verb === 'plant' && q.questId === 'golden_fruit') {
    if (!p.shake3 || p.plant) throw new GardenError('现在还不能这样做');
    return step('plant');
  }
  if (verb === 'grow' && q.questId === 'golden_fruit') {
    if (!p.plant || p.grow) throw new GardenError('现在还不能这样做');
    if (now < nextDay(g, p.plant.at)) throw new GardenError('小芽还在慢慢长，明天再来看看吧');
    return step('grow');
  }
  if (q.questId === 'message_bottle') {
    const writer = q.participants[0];
    if (verb === 'throw' && who === writer && p.bottle && !p.throwA) {
      (q.texts ??= {}).throwA = bottleText(text);
      return step('throwA');
    }
    if (verb === 'find' && bottleWaiting(g, q, who, now)) {
      if (who === writer) return step('findA');
      q.participants.push(who);
      return step('findB');
    }
    if (verb === 'reply' && who === q.participants[1] && p.findB && !p.replyB) {
      (q.texts ??= {}).replyB = bottleText(text);
      return step('replyB');
    }
    throw new GardenError('现在还不能这样做');
  }
  throw new GardenError('任务更新了，刷新页面看看新的玩法');
}
export { applyRequest } from '../games/garden/src/mysteries.js';

/** A contribution is evidence of personal discovery; shared existence alone is never evidence.
 * v2 saves already retain these stable member IDs, so no log/nickname inference is needed. */
export const discovered = (q: QuestInstance, who: string) =>
  (q.scope === 'shared' || q.ownerMemberId === who) && Object.values(q.progress).some(c => c.memberId === who);
const visible = discovered;
/** The empty bottle waits on the shore until one of a pair picks it up. */
const shoreBottle = (g: Garden) => g.members.length >= 2 && !(g.mysteries?.instances ?? []).some((q) => q.questId === 'message_bottle');
const starStep = (q: QuestInstance, who: string, what: 'seed' | 'plant' | 'bloom') => `${what}${q.participants.indexOf(who) === 0 ? 'A' : 'B'}`;
export const definition = (q: QuestInstance) => QUESTS.find(d => d.id === q.questId)!;
const afterRainReady = (q: QuestInstance) =>
  q.questId === 'after_rain' && ['waterA', 'feedA', 'waterB', 'feedB'].every((s) => !!q.progress[s]);
const helpKey = (q: QuestInstance, who: string) => {
  const own = Object.keys(q.progress).filter(s => q.progress[s].memberId === who).sort().join(',');
  return afterRainReady(q) ? `${own}|rainbow` : own;
};

// Each row describes ONLY the current clue, followed by opt-in hints of increasing strength.
function presentation(g: Garden, q: QuestInstance, who: string): QuestPresentation {
  const has = (s: string) => !!q.progress[s];
  let title = '', lines: string[] = [], clueItems: string[] = [], hints: string[] = [];
  let digSpot: QuestPresentation['digSpot'], chest: QuestPresentation['chest'], map: QuestPresentation['map'];
  let letter: string[] | undefined, messages: QuestPresentation['messages'], write: QuestPresentation['write'];
  if (q.questId === 'stone_secret') {
    title = has('dig') ? '挖出的旧木箱' : '捡到的旧钥匙';
    clueItems = ['rusty_key'];
    lines = ['钥匙柄像一片叶子。'];
    if (has('dig')) {
      lines.push(has('open') ? '你用钥匙打开了木箱。' : '你挖出了一只带着叶形锁孔的木箱。');
      if (!has('open')) chest = CHEST_AT;
      hints = ['看看木箱上留下的痕迹。', '锁孔的轮廓有些眼熟。', '点一下木箱，用你找到的钥匙打开它。'];
    } else {
      // The position is withheld until a direct answer is explicitly requested.
      digSpot = undefined;
      hints = ['留意地面上不太一样的地方。', '可以看看树木周围的泥土。', '大树下面有一堆微光的土，用「铲除」挖开它。'];
    }
  } else if (q.questId === 'lost_map') {
    title = '捡到的旧纸片';
    clueItems = [1, 2, 3].filter(n => has(`map_fragment_${n}`)).map(n => `map_fragment_${n}`);
    lines = [`你收好了 ${clueItems.length} 片带着图案的旧纸。`];
    if (clueItems.length === 3) {
      title = '拼合的旧地图'; map = MAP_X;
      lines.push(has('dig') ? '你在图上标记的地方挖到了东西。' : '纸片拼合了，图上有一个叉号。');
      if (!has('dig')) digSpot = MAP_X;
      hints = ['对照图上与眼前的景物。', '留意池塘旁边的道路。', '叉号在池塘和小路之间，用「铲除」挖开那里。'];
    } else {
      hints = ['照常打理花园，留意身边的小变化。', !has('map_fragment_2') ? '花开时，可以多留意花圃。' : '可以多留意水边的动静。',
        !has('map_fragment_2') ? '收获开好的花时，会发现另一片旧纸。' : '喂鱼时，池塘边会漂来另一片旧纸。'];
    }
  } else if (q.questId === 'dog_letter') {
    clueItems = ['old_envelope'];
    if (!has('read')) {
      title = '小狗叼来的旧信封';
      lines = ['陪小狗玩球的时候，它叼回来一只旧信封，放在了狗窝旁边。'];
      hints = ['信封还在小狗的窝旁边。', '走过去看看那只信封。', '点一下狗窝旁边的信封，把它打开。'];
    } else {
      title = '泛黄的旧信';
      letter = ['给拾到这封信的人：', '我把一件旧东西埋在了灯塔下面，', '那里夜里能看见整座花园的灯火。', '如果你找到了，就把它留在花园里吧。'];
      lines = [has('dig') ? '你在灯塔脚下挖出了一只旧邮筒，投信口里还卡着半张信纸。' : '信纸已经发黄，字迹却还清楚。'];
      hints = ['信里提到一个夜里会发光的地方。', '岛外那座灯塔的脚下，有一小堆松动的土。', '点一下灯塔飞过去，再点灯塔脚下那堆松土，把它挖开。'];
    }
  } else if (q.questId === 'after_rain') {
    const s = slot(q, who), all = ['waterA', 'feedA', 'waterB', 'feedB'].every(has);
    title = all ? '岛边的小彩虹' : '雨天里的花园'; clueItems = ['rain_pearl'];
    lines = [has(`water${s}`) && has(`feed${s}`) ? '下雨那天，你浇了花，也喂了鱼。' : has(`water${s}`) ? '下雨那天，你给花浇了水。' : '下雨那天，你喂了池塘里的鱼。'];
    if (all) lines.push(has(`tap${s}`) ? '你轻轻碰了碰那道彩虹，它好像更亮了一点。' : '雨停以后，岛边会挂起一道小小的彩虹。');
    hints = all ? ['雨停以后，看看岛的边上。', '彩虹落在岛边的草地上。', '雨停后点一下岛边的彩虹，两位都点过才算完成。']
      : has(`water${s}`) && has(`feed${s}`) ? ['花园在等另一个人。', '可以和另一位聊聊下雨天各自做了什么。', '另一位也要在下雨的那天浇一次花、喂一次鱼。']
      : ['下雨天，花园里也有平常的事可以做。', '下雨的那天，浇浇花，也喂喂鱼。', '在下雨的那天，再' + (has(`water${s}`) ? '喂一次鱼' : '浇一次花') + '；雨停后不久浇花也算。'];
  } else if (q.questId === 'golden_fruit') {
    if (!has('shake3')) {
      title = '树梢上的金光'; clueItems = ['golden_glint'];
      lines = [has('shake2') ? '你连着两天摇了同一棵树，树梢的金光越来越亮了。' : '你摇树的时候，树梢上闪过一点金光。'];
      hints = ['金光好像还挂得很牢。', '明天再来摇一摇同一棵树。', '连续三天、每天摇同一棵树，第三天它就会掉下来；中间隔了一天要重新数。'];
    } else {
      title = has('grow') ? '长大的小金树' : has('plant') ? '土里的金色小芽' : '掉下来的金果'; clueItems = ['golden_fruit'];
      lines = [has('grow') ? '一夜之间，小芽长成了一棵挂着金果的小树。' : has('plant') ? '你把金果埋进了树旁的土里，冒出了一点金色的小芽。' : '第三天，一颗金色的果子落在了树下。'];
      hints = has('plant') ? ['小芽需要一点时间。', '明天再来看看它。', '种下后的第二天起，点一下树旁的金色小芽。']
        : ['果子还躺在树下。', '果子要埋进土里才会发芽。', '点一下树下的金果，把它种下。'];
    }
  } else if (q.questId === 'message_bottle') {
    const writer = q.participants[0] === who, t = q.texts ?? {};
    clueItems = ['drift_bottle'];
    if (writer) {
      messages = [...(t.throwA ? [{ mine: true, text: t.throwA }] : []), ...(has('findA') && t.replyB ? [{ mine: false, text: t.replyB }] : [])];
      if (!has('throwA')) {
        title = '岸边的空瓶子'; write = 'throw';
        lines = ['灯塔岛的岸边搁着一只空玻璃瓶，瓶塞还在。'];
        hints = ['瓶子里刚好能装下一句话。', '写一句想说的话，放进瓶子里。', '在下面写一句话，点「扔进海里」。'];
      } else if (!has('findA')) {
        title = '漂走的瓶子';
        lines = ['你把写好的话装进瓶子，扔进了海里。', '瓶子漂得很慢，会漂到谁身边呢？'];
        hints = ['瓶子要漂上一夜。', '也许另一位会在水边看到它。', '第二天起另一位会在池塘边捡到瓶子；等 TA 回信漂回来，也会出现在池塘边。'];
      } else {
        title = '漂回来的瓶子';
        lines = ['瓶子又漂回了池塘边，里面多了一张纸条。'];
      }
    } else {
      messages = [...(t.throwA ? [{ mine: false, text: t.throwA }] : []), ...(t.replyB ? [{ mine: true, text: t.replyB }] : [])];
      if (!has('replyB')) {
        title = '池塘边的漂流瓶'; write = 'reply';
        lines = ['池塘边漂来一只玻璃瓶，里面卷着一张纸条。'];
        hints = ['纸条的背面还空着。', '可以写一句话回给 TA。', '在下面写一句回信，点「扔回海里」。'];
      } else if (has('findA')) {
        title = '漂回去的瓶子';
        lines = ['瓶子漂回了对方身边，TA 已经看到你的回信了。'];
      } else {
        title = '扔回去的瓶子';
        lines = ['你写好回信，把瓶子扔回了海里。'];
        hints = ['瓶子会慢慢漂回去。', '等 TA 也看到你的回信。', '瓶子第二天起会漂回另一位那边，TA 捡到就完成了。'];
      }
    }
  } else {
    title = '泥土里的星光'; clueItems = ['starlight_seed'];
    const planted = has(starStep(q, who, 'plant')), bloomed = has(starStep(q, who, 'bloom'));
    lines = [bloomed ? '你亲手照顾的星光开花了。' : planted ? '你把发光的小种子种进了花圃。' : '你在泥土里找到了一颗发光的小种子。'];
    hints = bloomed ? ['让花园继续过平常的日子。', '也许可以和另一位聊聊各自看到的东西。', '两位成员各自在夜里浇花发现种子，再种下并亲手浇水让它开花。']
      : planted ? ['看看你种下的小花。', '试着亲手照顾它。', '用自己的水壶浇它，下雨和另一位浇水都不算。']
      : ['想想小种子平常待在哪里。', '可以看看种花工具里收好的种子。', '在「种花」里选这颗种子，种进一块空花圃。'];
  }
  const key = helpKey(q, who), saved = g.mysteries?.knowledge?.[who]?.[q.id];
  const level = q.status === 'active' && saved?.key === key ? saved.level : 0;
  if (level === 3 && q.questId === 'stone_secret' && !has('dig')) digSpot = CHEST_AT;
  if (q.status === 'completed') title = definition(q).title;
  return { title, lines, clueItems, helpKey: key, hintLevel: level, ...(level ? { hint: hints[level - 1] } : {}),
    ...(digSpot ? { digSpot } : {}), ...(chest ? { chest } : {}), ...(map ? { map } : {}),
    ...(letter ? { letter } : {}), ...(messages?.length ? { messages } : {}), ...(write && q.status === 'active' ? { write } : {}) };
}

/** The quest objects `who` can see and tap in the garden at `now`. A drifting bottle may reach a member
 *  before they know its quest, but never crosses the wire before its arrival day; its mark carries no text,
 *  owner or progress. */
function questMarks(g: Garden, who: string, now: number): QuestMark[] {
  const marks: QuestMark[] = [], m = g.mysteries ?? emptyMysteries();
  const add = (q: QuestInstance | null, kind: QuestMark['kind'], at: QuestMark['at'], verb: QuestMark['verb'], from?: number) =>
    marks.push({ id: `${q?.id ?? kind}:${kind}`, kind, at, instanceId: q?.id ?? '', verb, ...(from ? { from } : {}) });
  const shape = homePondShape(g), c = pondCenter(shape), w = pondPoint(shape, 1.75, -0.4);
  const pond = { island: HOME, x: round2(c.x + w.x), z: round2(c.z + w.z) };
  if (shoreBottle(g)) add(null, 'bottle', SHORE_BOTTLE_AT, 'search');
  for (const q of m.instances) {
    if (q.status !== 'active') continue;
    const p = q.progress;
    if (q.questId === 'dog_letter' && q.ownerMemberId === who && q.spot) {
      if (!p.read) add(q, 'envelope', q.spot, 'read');
      else if (!p.dig) add(q, 'letter_mound', LETTER_AT, 'dig');
    }
    if (q.questId === 'golden_fruit' && q.ownerMemberId === who && q.spot && p.shake3) {
      if (!p.plant) add(q, 'golden_fruit', q.spot, 'plant');
      else if (!p.grow) add(q, 'golden_sprout', q.spot, 'grow');
    }
    if (afterRainReady(q) && q.participants.includes(who) && !p[`tap${slot(q, who)}`])
      add(q, 'rainbow', RAINBOW_AT, 'tap');
    if (q.questId === 'message_bottle') {
      const writer = q.participants[0] === who;
      if (writer && p.replyB && !p.findA) {
        const at = nextDay(g, p.replyB.at);
        if (now >= at) add(q, 'drift_bottle', pond, 'find', at);
      }
      if (!writer && g.members.some((x) => x.id === who) && p.throwA && !p.findB && q.participants.length < 2) {
        const at = nextDay(g, p.throwA.at);
        if (now >= at) add(q, 'drift_bottle', pond, 'find', at);
      }
    }
  }
  return marks;
}

/** Sole exploration read boundary. Filter BEFORE computing titles, counts, dots or search pages. */
export function memberView(g: Garden, who: string, now = Date.now()): Garden {
  if (!g.members.some(m => m.id === who)) throw new GardenError('你还不是这个花园的成员');
  const view = structuredClone(g), m = g.mysteries ?? emptyMysteries();
  const instances = m.instances.filter(q => discovered(q, who)).map(q => {
    const progress = Object.fromEntries(Object.entries(q.progress).filter(([, c]) => c.memberId === who));
    const ownUpdatedAt = Math.max(...Object.values(progress).map(c => c.at));
    // Once both members finish the rainy-day care, the rainbow appears for both and merits an unread dot.
    const rainbowAt = afterRainReady(q) ? Math.max(...['waterA', 'feedA', 'waterB', 'feedB'].map(s => q.progress[s].at)) : 0;
    return { id: q.id, questId: q.questId, version: q.version, scope: q.scope, ownerMemberId: q.ownerMemberId,
      status: q.status, progress,
      // Old open pages derive their seed role from indexOf(who). Fixed anonymous slots
      // retain that role without exposing who occupies the other slot or when they discover it.
      participants: q.status === 'completed' ? q.participants : q.scope === 'personal' ? [who]
        : q.progress.seedB?.memberId === who ? ['', who] : [who, ''],
      createdAt: Math.min(...Object.values(progress).map(c => c.at)),
      updatedAt: q.status === 'active' ? Math.max(ownUpdatedAt, rainbowAt) : q.updatedAt,
      presentation: presentation(g, q, who), ...(q.status === 'completed' ? { completedAt: q.completedAt, nicknameSnapshot: q.nicknameSnapshot } : {}) };
  });
  const ownSources = new Set(instances.map(q => q.id));
  const grants = m.grants.filter(x => x.scope === 'personal' ? x.ownerMemberId === who
    : ownSources.has(x.sourceInstanceId) || !!x.placement || !!m.knownGrants?.[who]?.includes(x.grantId)).map(x => {
      const own = ownSources.has(x.sourceInstanceId);
      const grant = { grantId: x.grantId, itemId: x.itemId, scope: x.scope, ownerMemberId: x.ownerMemberId, sourceInstanceId: x.sourceInstanceId, sourceQuest: x.sourceQuest, claimedAt: x.claimedAt, placedAt: x.placedAt, placement: x.placement, nicknameSnapshot: x.nicknameSnapshot };
      return own || x.scope === 'personal' ? grant : { ...grant, grantId: x.placement ? `placed:${x.placement.decorId}` : `shared:${x.itemId}`, sourceInstanceId: '', sourceQuest: null, nicknameSnapshot: undefined };
    });
  const ids = new Set([...instances.flatMap(q => q.presentation.clueItems), ...grants.map(x => x.itemId)]);
  const marks = questMarks(g, who, now);
  const catalog = MYSTERY_ITEMS.filter(it => ids.has(it.id)).map(it => {
    const own = grants.some(x => x.itemId === it.id && (ownSources.has(x.sourceInstanceId) || x.ownerMemberId === who));
    return !own && it.category === 'decor' ? { ...it, description: '摆放在花园里的装饰。' } : it;
  });
  view.mysteries = structuredClone({ ...emptyMysteries(), instances, grants, catalog, seen: { [who]: m.seen[who] ?? 0 }, ...(marks.length ? { marks } : {}) });
  // An unplaced personal reward is not a shared discovery. Keep common visible world objects.
  for (const it of MYSTERY_ITEMS.filter(it => it.placeable)) {
    // Legacy inventories may predate grants: retain the common object under its generic decor name,
    // without inventing an owner, collection record, or personal discovery.
    if (m.grants.some(x => x.itemId === it.id) && !grants.some(x => x.itemId === it.id)) delete view.inventory[it.id as DecorKind];
  }
  view.log = view.log.filter(e => e.what !== 'quest-dig');
  view.notes = view.notes.map((n) => visibleNote(n, who));
  view.stories = personalStories(g.stories, who);
  // BD-281: tallies, credentials, unmet gates and the other member's progress stay on the server.
  delete view.exploration;
  const messageStyles = projectMessageStyles(g, who);
  if (messageStyles) view.messageStyles = messageStyles;
  else delete view.messageStyles;
  // BD-279: each member sees only their own read notices. BD-230: only their own personal bag,
  // and no item uses beyond their own knowledge stage.
  view.newsRead = { [who]: [...(g.newsRead?.[who] ?? [])] };
  warehouseMemberView(view.warehouse, who);
  return view;
}
export function questHelp(g: Garden, id: string, level: number, key: string, who: string, now: number) {
  const q = g.mysteries?.instances.find(q => q.id === id && discovered(q, who));
  if (!q || q.status !== 'active') throw new GardenError('无法访问这个探索任务');
  const current = presentation(g, q, who);
  if (key !== current.helpKey || !Number.isInteger(level) || level !== current.hintLevel + 1 || level > 3)
    throw new GardenError('请逐层选择提示');
  const knowledge = g.mysteries!.knowledge ??= {};
  (knowledge[who] ??= {})[q.id] = { level, key };
}
export const mysteryPolicy = {
  event: mysteryEvent, action: questAction, dig: questDig, help: questHelp,
  search(g: Garden, who: string, x: number, z: number, now: number) {
    if (digTarget(g, who, x, z)) { questDig(g, who, x, z, now); return; }
    // the empty bottle on the lighthouse island's shore: whoever picks it up writes first
    if (shoreBottle(g) && near(SHORE_BOTTLE_AT, x, z) < MARK_RADIUS) {
      const q = joinShared(g, 'message_bottle', who, now)!;
      mark(q, 'bottle', { memberId: who, eventId: `quest-event:${++g.mysteries!.sequence}`, at: now });
    }
  },
  pickup(g: Garden, decorId: string, who: string) {
    const m = g.mysteries; if (!m) return;
    const grants = m.grants.filter(x => x.placement?.decorId === decorId);
    if (!grants.length) return;
    const known = (m.knownGrants ??= {})[who] ??= [];
    for (const grant of grants) if (!known.includes(grant.grantId)) known.push(grant.grantId);
  },
  place(g: Garden, kind: string, who: string) {
    if (!MYSTERY_ITEMS.some(it => it.id === kind && it.placeable)) return;
    const view = memberView(g, who);
    if (!(view.inventory[kind as DecorKind] ?? 0)) throw new GardenError('仓库里没有这个了');
  },
};
