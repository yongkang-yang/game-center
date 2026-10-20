// SERVER ONLY: catalogue, clue sources, solutions and reward rules must never enter a browser bundle.
// Versioned quest catalogue and deterministic rules. The complete state stays on the server;
// only memberView() may cross the API boundary. Stored atomically with the garden row.
import { personalStories } from '../games/garden/src/stories.js';
import { projectMessageStyles, visibleNote } from './garden-message-styles.js';
import { warehouseMemberView } from '../games/garden/src/warehouse.js';
import { emptyMysteries, type QuestId, type QuestVerb, type QuestInstance, type Contribution, type MysteryItem, type QuestDefinition, type QuestPresentation } from '../games/garden/src/mysteries.js';
import type { Garden, DecorKind } from '../games/garden/src/sim.js';
import { GardenError } from '../games/garden/src/sim.js';
import { LANDSCAPE, landscapeItem } from '../games/garden/src/landscape.js';
import { HOME, pointWorld, type IslandId, type IslandPoint } from '../games/garden/src/islands.js';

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
/** Which of my quests waits for a dig here (the buried chest or the map's X)? */
export function digTarget(g: Garden, who: string, x: number, z: number): QuestInstance | null {
  for (const q of g.mysteries?.instances ?? []) {
    if (q.status !== 'active' || !visible(q, who)) continue;
    if (q.questId === 'stone_secret' && q.progress.key && !q.progress.dig && near(CHEST_AT, x, z) < DIG_RADIUS) return q;
    if (q.questId === 'lost_map' && [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`]) && !q.progress.dig && near(MAP_X, x, z) < DIG_RADIUS) return q;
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
export function questAction(g: Garden, instanceId: string, verb: QuestVerb, who: string, now: number) {
  const m = g.mysteries ??= emptyMysteries();
  const q = m.instances.find((x) => x.id === instanceId && discovered(x, who));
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
  throw new GardenError('任务更新了，刷新页面看看新的玩法');
}
export { applyRequest } from '../games/garden/src/mysteries.js';

/** A contribution is evidence of personal discovery; shared existence alone is never evidence.
 * v2 saves already retain these stable member IDs, so no log/nickname inference is needed. */
export const discovered = (q: QuestInstance, who: string) =>
  (q.scope === 'shared' || q.ownerMemberId === who) && Object.values(q.progress).some(c => c.memberId === who);
const visible = discovered;
const starStep = (q: QuestInstance, who: string, what: 'seed' | 'plant' | 'bloom') => `${what}${q.participants.indexOf(who) === 0 ? 'A' : 'B'}`;
export const definition = (q: QuestInstance) => QUESTS.find(d => d.id === q.questId)!;
const helpKey = (q: QuestInstance, who: string) => Object.keys(q.progress).filter(s => q.progress[s].memberId === who).sort().join(',');

// Each row describes ONLY the current clue, followed by opt-in hints of increasing strength.
function presentation(g: Garden, q: QuestInstance, who: string): QuestPresentation {
  const has = (s: string) => !!q.progress[s];
  let title = '', lines: string[] = [], clueItems: string[] = [], hints: string[] = [];
  let digSpot: QuestPresentation['digSpot'], chest: QuestPresentation['chest'], map: QuestPresentation['map'];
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
    ...(digSpot ? { digSpot } : {}), ...(chest ? { chest } : {}), ...(map ? { map } : {}) };
}

/** Sole exploration read boundary. Filter BEFORE computing titles, counts, dots or search pages. */
export function memberView(g: Garden, who: string): Garden {
  if (!g.members.some(m => m.id === who)) throw new GardenError('你还不是这个花园的成员');
  const view = structuredClone(g), m = g.mysteries ?? emptyMysteries();
  const instances = m.instances.filter(q => discovered(q, who)).map(q => {
    const progress = Object.fromEntries(Object.entries(q.progress).filter(([, c]) => c.memberId === who));
    return { id: q.id, questId: q.questId, version: q.version, scope: q.scope, ownerMemberId: q.ownerMemberId,
      status: q.status, progress,
      // Old open pages derive their seed role from indexOf(who). Fixed anonymous slots
      // retain that role without exposing who occupies the other slot or when they discover it.
      participants: q.status === 'completed' ? q.participants : q.scope === 'personal' ? [who]
        : q.progress.seedB?.memberId === who ? ['', who] : [who, ''],
      createdAt: Math.min(...Object.values(progress).map(c => c.at)),
      updatedAt: q.status === 'active' ? Math.max(...Object.values(progress).map(c => c.at)) : q.updatedAt,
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
  const catalog = MYSTERY_ITEMS.filter(it => ids.has(it.id)).map(it => {
    const own = grants.some(x => x.itemId === it.id && (ownSources.has(x.sourceInstanceId) || x.ownerMemberId === who));
    return !own && it.category === 'decor' ? { ...it, description: '摆放在花园里的装饰。' } : it;
  });
  view.mysteries = structuredClone({ ...emptyMysteries(), instances, grants, catalog, seen: { [who]: m.seen[who] ?? 0 } });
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
    if (digTarget(g, who, x, z)) questDig(g, who, x, z, now);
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
