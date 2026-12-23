import { islandPlacementClear, movedTransportBlocks, placementIslandAt } from './island-placement.js';
import { railPlacementBlocked } from './rail-layout.js';
import { AMENITIES, amenityOccupied, amenityPlot, builtAmenities, amenityClear, type Amenity } from './manor-amenities.js';
import { groundCandidates, groundPropDistance, manorGroundProps, type GroundProp } from './manor-grounds.js';
import { have, take } from './materials.js';
import { SECONDARY_COTTAGE, inSecondaryCottage, secondaryCottageVisible, secondaryCottageBlocks } from './secondary-cottage.js';
import { readHomeNews, type HomeMemory } from './home-news.js';
import { normalizeIndustry, queueFactory, collectFactory, factoryOf, type Industry } from './industry.js';
import { normalizeAirport, settleAirport, startAirportTravel, startAirportImport, receiveAirportImport, addAirportDestination, noteAirportPostcard, airportFishReserved, type AirportOperations, type AirportAction } from './airport-operations.js';
import { normalizeTropicalIsland, buyFreighter, buildTropicalFacility, type TropicalIsland } from './tropical-island.js';
import { normalizeWarehouse, settleDeliveries, warehouseAction, recordStockChange, ledgerSnapshot, recordOverflow, ledgerProduction, ledgerTransfer, type WarehouseAction } from './warehouse.js';
import { freeSP, stockSP } from './warehouse-capacity.js';
import { CRAFTS, CRAFT_KINDS, WIDE_CRAFTS, type CraftKind } from './craft-recipes.js';
import { craft } from './crafts.js';
import { settleHarborOrders, fillHarborOrder, swapHarborOrder, type HarborOrders } from './harbor-orders.js';
import { normalizeLighthouse, refuelLighthouse, upgradeLighthouse, recordNavigationWeather, type Lighthouse } from './lighthouse.js';
import { normalizeFreight, type Freight } from './lighthouse-freight.js';
import { advanceFreight } from './freight-scheduler.js';
import { normalizeSnowIsland, buildSnowFacility, type SnowIsland } from './snow-island.js';
import { normalizeVolcanoIsland, buildVolcanoFacility, type VolcanoIsland } from './volcano-island.js';
import { normalizeResourceIsland, buildResourceFacility, type ResourceIsland } from './resource-island.js';
import { emergencyPurchase } from './emergency-purchase.js';
import { normalizeRailway, enableRailway, sendRailway, setRailwaySafetyStock, upgradeRailway, type Railway } from './railway.js';
export * from './industry.js';
import { normalizeStories, type Stories, type GardenFact } from './stories.js';
import { emitExploration, normalizeExploration, setCareIndex, type Exploration, type ExplorationKind } from './exploration.js';
import {
  isStyleKind, normalizeMessageStyles, resolveStyle, type MessageStyleKind, type MessageStyleState, type NoteStyleIds,
} from './message-styles.js';
import { chalkTextError, type ChalkText } from './chalk-text.js';
import { occasionsOn } from './almanac.js';
import { starlightSeedFor, starlightPlanted, starlightBloomed, syncMysteryPlacement, emptyMysteries, MYSTERIES_VERSION, type Mysteries, type QuestVerb, type MysteryPolicy } from './mysteries.js';
import { COTTAGE_AT, COTTAGE_UPGRADE_FOOTPRINT, COTTAGE_WIDE_FOOTPRINT, cottageCanWiden, cottagePoint, cottageShift, lv3Finished, inCottage, overlapsCottageWing, wideDecor, type CottageYard } from './layout.js';
export { COTTAGE_AT, cottagePoint, inCottage } from './layout.js';
import { LANDSCAPE, landscapeItem, landscapePosition, LANDSCAPE_SPOTS, LANDSCAPE_VERSION, type LandscapeItem } from './landscape.js';
import { avatarOk } from './avatars.js';
import {
  HOME, FLOWER_ISLET, GARDEN_ISLET_PROPS, ISLAND_DESIGN, LINKS, ISLET_BEDS, ISLET_BEDS_LV3, isletScale, normalizeIslands, defaultIslands, homeOutline, manorGrassOutline, manorIslandPose, islandAt, insideIsland, islandDisc, toLocal, toWorld,
  alongLink, islandWalkableSpan, linkDeckY, bridgeLanding, BRIDGE_LANDING_LENGTH, BRIDGE_BOARD_HEIGHT, linkPath, linkEnds, linksFor, type Island, type IslandId, type Link,
} from './islands.js';
export * from './islands.js';
import { regrown, regrowReward } from './regrow.js';
export { regrown, regrowReward, treeVariants, REGROW_MAX, REGROW_MAX_GRASS } from './regrow.js';
import { emptyWarehouse, storeAll, store, landscapeMaterials, stockText, isMaterial, type Warehouse, type Stock, type MaterialId } from './materials.js';
import { homeComplete, homeLv3Complete, homeDone, homeTerrainLevel, homePondShape, fishCapacity, inPond, syncHomeProgress } from './home-expansion.js';
export { fishCapacity } from './home-expansion.js';
import { activeSites, emptyExpansion, settleExpansion, shownIslands, layStone, deliver, type Expansion, type ProjectId } from './expansion.js';
export * from './materials.js';
export * from './expansion.js';
import { emptyFarm, settleFarm, feedAnimals, petAnimal, milkCow, collectEgg, cleanPen, herdHens, leaveMilk, drinkMilk, sell, FARM_BUILDINGS, inCreek, type Farm, type AnimalKind } from './farm.js';
export * from './farm.js';
/** World x/z of something stored on an island (older objects without an island are on the main island). */
export const wxz = (p: { island?: IslandId; x: number; z: number }, terrainLevel = 1) =>
  !p.island || p.island === HOME ? { x: p.x, z: p.z } : toWorld(manorIslandPose(p.island, terrainLevel), p.x, p.z);
const terrainOf = (g: Partial<Pick<Garden, 'islands' | 'expansion'>>) =>
  g.islands && g.expansion ? homeTerrainLevel({ islands: g.islands, expansion: g.expansion }) : 1;
/** Which island an old world-space point belongs to, and its local x/z there (exact on the main island). */
export function migratePoint(islands: Island[], x: number, z: number) {
  const island = islandAt(islands, x, z)?.id ?? HOME;
  if (island === HOME) return { island, x, z };
  const l = toLocal(island, x, z);
  return { island, x: l.x, z: l.z };
}
/** A world point the client sent (clients send world x/z) → island + local x/z, rounded like before. */
function onIslandPoint(g: Pick<Garden, 'islands' | 'expansion'>, x: number, z: number) {
  const built = islandsOf(g).filter(i => i.level > 0);
  const island = placementIslandAt(built, x, z) ?? islandAt(built, x, z);
  const l = toLocal(island ?? HOME, x, z);
  return { island: island?.id ?? HOME, x: Math.round(l.x * 100) / 100, z: Math.round(l.z * 100) / 100 };
}
// Duet Garden rules, shared by the browser and the API (so the server applies exactly the same logic).
// Time is wall-clock milliseconds; the server's clock is the one that counts.
//
// Nothing runs on a timer on the server. Anything that "happens by itself" (random events, blooming) is
// computed lazily and deterministically from the clock: `tick` rolls the dice for every 6-hour window that
// has passed, seeded by the garden and the window, so the browser's preview and the server agree.

export const HOUR = 3600_000;
export const ROWS = 4, COLS = 4;
export const MAIN_PLOTS = ROWS * COLS;          // inside the fence
export const ISLET_PLOTS = 4;                   // on the little island across the bridge (unlockable)
export const PLOTS = MAIN_PLOTS + ISLET_PLOTS;
/** One watering (or rain) keeps a plant's soil wet for a third of its bloom time (half that in a heat wave),
 *  and it can only be watered again once the soil is (nearly) dry, so every bloom takes at least 3 waterings. */
export const WATERINGS_PER_BLOOM = 3;
/** A bed plant blooms at most this many times in its life; the last harvest clears the plot so it can be
 *  replanted (wish #91 / BD-331). A bloom left unpicked never withers on its own.
 *  The quest-only starlight story flower is exempt: it is never removed by harvesting. */
export const MAX_BLOOMS = 2;
/** Blooms a plant has left, never below 0 (old saves can have cut above the cap). Infinity for the starlight. */
export const bloomsLeftOf = (p: Plant) => p.species === 'starlight' ? Infinity : Math.max(0, (speciesOf(p.species).cuts ?? MAX_BLOOMS) - (p.cut ?? 0));
export const waterHours = (p: Plant, drought = false) => (speciesOf(p.species).hours / WATERINGS_PER_BLOOM) * (drought ? 0.5 : 1);
/** Can this plant take water now? (dry, or less than a fifth of a watering left) */
export const canWater = (p: Plant, now: number, drought = false) => p.wateredUntil - now <= waterHours(p, drought) * 0.2 * HOUR;
export const FEED_HOURS = 24;
export const START_PETALS = 30;
export const ISLET_PRICE = 80;
const WINDOW = 6 * HOUR;

// ---------- catalogue ----------
/** Vegetables: they share the flower beds, and open with the main island's levels. */
export type CropId = 'lettuce' | 'cabbage' | 'carrot' | 'radish' | 'tomato' | 'eggplant' | 'corn' | 'pumpkin';
export type SpeciesId = CropId | 'daisy' | 'tulip' | 'lavender' | 'lily' | 'hydrangea' | 'rose' | 'sunflower' | 'rainbow' | 'bluerose' | 'sakura' | 'starlight';
export interface Species { id: SpeciesId; name: string; hours: number; colors: string[]; blurb: string; price: number; yield: number; look: SpeciesId;
  /** A vegetable, and the main island level that opens it. */
  level?: 2 | 3;
  /** Harvests in its life, when not MAX_BLOOMS: a pulled root is gone, a tomato keeps bearing. */
  cuts?: number }

/** Hours of wet soil needed to bloom: each bloom takes three waterings.
 * Free seeds pay 2–7 petals for 3–8 wet hours, then 8 for 10h. Short cycles pay sooner,
 * long cycles pay more per visit. Rainbow pays one extra over lily; blue rose tops out
 * at 11 for 12h. Both unlocks out-earn every free seed per wet hour, so they stay worth
 * buying. Unlocks are permanent. Dry time and delayed picking never inflate yield. */
export const SPECIES: Species[] = [
  { id: 'daisy', name: '雏菊', hours: 3, colors: ['#fff3d7', '#ffefdf', '#f7c6cf'], blurb: '一小丛白色小花，最快开', price: 0, yield: 2, look: 'daisy' },
  { id: 'tulip', name: '郁金香', hours: 4, colors: ['#e8475a', '#f48fb1', '#ffd54f', '#9c6ade', '#fafafa'], blurb: '杯子一样的花', price: 0, yield: 3, look: 'tulip' },
  { id: 'lavender', name: '薰衣草', hours: 5, colors: ['#8e7cc3', '#a58ad6', '#7a6bb8'], blurb: '一丛紫色花穗，随风摇', price: 0, yield: 4, look: 'lavender' },
  { id: 'lily', name: '百合', hours: 6, colors: ['#fdfbf5', '#f8c8d4', '#ffd9a8'], blurb: '六瓣星形大花', price: 0, yield: 5, look: 'lily' },
  { id: 'hydrangea', name: '绣球', hours: 8, colors: ['#8fa8e8', '#b39ddb', '#f3a6c8', '#a7c7f2'], blurb: '圆滚滚的一团小花', price: 0, yield: 7, look: 'hydrangea' },
  { id: 'rose', name: '玫瑰', hours: 10, colors: ['#c2185b', '#e53935', '#f8bbd0', '#fff3e0'], blurb: '慢，但值得等', price: 0, yield: 8, look: 'rose' },
  { id: 'sunflower', name: '向日葵', hours: 10, colors: ['#ffc928', '#ffb300'], blurb: '最高的花，朝着太阳', price: 0, yield: 8, look: 'sunflower' },
  { id: 'rainbow', name: '彩虹郁金香', hours: 6, colors: ['#ff6b6b', '#ffd54f', '#6ad48a', '#5fa8ff', '#b18cff'], blurb: '每一瓣颜色都不一样', price: 40, yield: 6, look: 'tulip' },
  { id: 'bluerose', name: '蓝玫瑰', hours: 12, colors: ['#3f6fd8', '#5b8cf0', '#2f55b8'], blurb: '传说中的蓝色玫瑰', price: 60, yield: 11, look: 'rose' },
];
/** Vegetables open for good with the main island's level: no seeds to buy, nothing to lose. Leaf and root crops are
 *  pulled once and pay a petal per wet hour, about what the bought flowers do; fruiting plants bear three times for
 *  a little less each. Like flowers they never wither, dry or unpicked. */
export const CROPS: (Species & { id: CropId; level: 2 | 3 })[] = [
  { id: 'lettuce', name: '生菜', hours: 3, colors: ['#8fc750', '#c4e07a', '#66a83c'], blurb: '一圈圈嫩叶子，最快能收', price: 0, yield: 3, look: 'lettuce', level: 2, cuts: 1 },
  { id: 'radish', name: '白萝卜', hours: 4, colors: ['#fbf8ee', '#a4cb5c', '#5d9f42'], blurb: '白胖的肩膀从土里拱出来', price: 0, yield: 4, look: 'radish', level: 2, cuts: 1 },
  { id: 'carrot', name: '胡萝卜', hours: 5, colors: ['#f0842c', '#ffb066', '#66ac41'], blurb: '拔出来才知道有多大一根', price: 0, yield: 5, look: 'carrot', level: 2, cuts: 1 },
  { id: 'cabbage', name: '大白菜', hours: 6, colors: ['#dfe9a4', '#f6f4e2', '#82bd52'], blurb: '一层一层包得紧紧的', price: 0, yield: 6, look: 'cabbage', level: 2, cuts: 1 },
  { id: 'tomato', name: '番茄', hours: 8, colors: ['#e2412f', '#ee5335', '#ffd84f'], blurb: '顺着竹架往上爬，一棵能摘三茬', price: 0, yield: 7, look: 'tomato', level: 2, cuts: 3 },
  { id: 'eggplant', name: '茄子', hours: 9, colors: ['#6d3f9c', '#8757b5', '#b690dc'], blurb: '紫得发亮，一棵能摘三茬', price: 0, yield: 8, look: 'eggplant', level: 3, cuts: 3 },
  { id: 'corn', name: '玉米', hours: 10, colors: ['#ffd23f', '#f6bd2c', '#92c55e'], blurb: '长得比人高，剥开一排排金黄', price: 0, yield: 10, look: 'corn', level: 3, cuts: 1 },
  { id: 'pumpkin', name: '南瓜', hours: 12, colors: ['#f0842b', '#ffb45e', '#5a9a40'], blurb: '藤蔓爬满一地，抱着圆滚滚的大瓜', price: 0, yield: 12, look: 'pumpkin', level: 3, cuts: 1 },
];
export const cropOf = (id: string) => CROPS.find((c) => c.id === id);
/** Vegetables open as the whole main island reaches a level, not with a single building of it. */
export const homeLevel = (g: { expansion: Expansion }): 1 | 2 | 3 => homeLv3Complete(g) ? 3 : homeComplete(g) ? 2 : 1;
export const cropOpen = (g: { expansion: Expansion }, crop: { level: number }) => homeLevel(g) >= crop.level;
export const LEVEL_NAMES = { 2: '二级', 3: '三级' } as const;
/** Sakura used to be a bed plant; old logs and albums still mention it. It is a tree on the grass now. */
const LEGACY: Species[] = [{ id: 'sakura', name: '樱花树', hours: 144, colors: ['#f9c5d5', '#f6b0c8', '#fde0ea'], blurb: '', price: 0, yield: 0, look: 'sakura' }];
/** Quest-only: the starlight from the 两颗星星 mystery (never in the shop). */
export const STARLIGHT: Species = { id: 'starlight', name: '发光的小花', hours: 4, colors: ['#ffe9a8', '#cfe6ff', '#fff6d6'], blurb: '夜里会发光的星形小花', price: 0, yield: 4, look: 'starlight' };
export const speciesOf = (id: string) => (SPECIES.find((s) => s.id === id) ?? cropOf(id) ?? (id === 'starlight' ? STARLIGHT : undefined) ?? LEGACY.find((s) => s.id === id))!;

export type FishKind = 'kohaku' | 'sanke' | 'ogon' | 'ranchu' | 'ryukin' | 'guppy' | 'betta' | 'angel';
export interface FishInfo { kind: FishKind; name: string; price: number; blurb: string }
export const FISH: FishInfo[] = [
  { kind: 'ryukin', name: '琉金', price: 0, blurb: '圆滚滚的红白金鱼' },
  { kind: 'ranchu', name: '狮子头', price: 30, blurb: '头上顶着一团肉瘤，游得慢吞吞' },
  { kind: 'guppy', name: '孔雀鱼', price: 20, blurb: '小小一条，尾巴像扇子' },
  { kind: 'betta', name: '斗鱼', price: 35, blurb: '蓝紫色的长鳍，像穿了裙子' },
  { kind: 'kohaku', name: '红白锦鲤', price: 40, blurb: '白底红斑，最经典的锦鲤' },
  { kind: 'ogon', name: '黄金锦鲤', price: 50, blurb: '通身金黄，闪闪发光' },
  { kind: 'angel', name: '神仙鱼', price: 45, blurb: '三角形的身体，黑白条纹' },
  { kind: 'sanke', name: '大正三色', price: 60, blurb: '白底上有红斑和黑斑' },
];
export const fishOf = (k: string) => FISH.find((f) => f.kind === k)!;
export const MAX_FISH = 10;
/** #35: a feed fills the fish for 12 h (up to 24 h ahead) and each of you can feed once a local day,
 *  so the two of you together keep them fed all day. */
/** Share of a bloom's growth one spirit herb gives at once (fertilizer gives a quarter). */
export const HERB_BOOST = 0.4;
export const FISH_FEED_HOURS = 12, FISH_FEEDS_PER_DAY = 1;

export type DecorKind = 'bench' | 'swing' | 'lamp' | 'arch' | 'windmill' | 'feeder' | 'scarecrow' | 'pot' | 'mushroom' | 'barrel' | 'can' | 'wheelbarrow' | 'ancient_chest' | 'twin_star_lamp' | 'crystal_tree' | 'old_mailbox' | 'rainbow_arch' | 'golden_tree' | 'glass_bottle' | CraftKind;
/** `questOnly` and `craftOnly` kinds are never sold: they come from a story or the workbench. */
export interface DecorInfo { kind: DecorKind; name: string; price: number; blurb: string; questOnly?: boolean; craftOnly?: boolean }
export const DECOR: DecorInfo[] = [
  { kind: 'ancient_chest', name: '木箱', price: 0, blurb: '花园里的木箱', questOnly: true },
  { kind: 'twin_star_lamp', name: '花灯', price: 0, blurb: '花园里的花灯', questOnly: true },
  { kind: 'crystal_tree', name: '晶体装饰', price: 0, blurb: '花园里的晶体装饰', questOnly: true },
  { kind: 'old_mailbox', name: '邮筒', price: 0, blurb: '花园里的邮筒', questOnly: true },
  { kind: 'rainbow_arch', name: '拱门', price: 0, blurb: '花园里的拱门', questOnly: true },
  { kind: 'golden_tree', name: '小树', price: 0, blurb: '花园里的小树', questOnly: true },
  { kind: 'glass_bottle', name: '玻璃瓶', price: 0, blurb: '花园里的玻璃瓶', questOnly: true },
  { kind: 'pot', name: '花盆', price: 10, blurb: '一盆小花' },
  { kind: 'mushroom', name: '蘑菇', price: 8, blurb: '红顶白点的小蘑菇' },
  { kind: 'lamp', name: '花园灯', price: 15, blurb: '晚上会亮' },
  { kind: 'can', name: '浇水壶', price: 12, blurb: '锡皮浇水壶，摆着也好看' },
  { kind: 'barrel', name: '木桶花盆', price: 18, blurb: '旧木桶里种了一丛花' },
  { kind: 'wheelbarrow', name: '手推车', price: 28, blurb: '装着一盆花的木头手推车' },
  { kind: 'bench', name: '长椅', price: 20, blurb: '两个人坐刚好' },
  { kind: 'feeder', name: '喂鸟器', price: 20, blurb: '会有小鸟来做客' },
  { kind: 'scarecrow', name: '稻草人', price: 25, blurb: '吓跑来偷种子的鸟' },
  { kind: 'arch', name: '花拱门', price: 35, blurb: '爬满小花的拱门' },
  { kind: 'swing', name: '秋千', price: 45, blurb: '挂在木架上的双人秋千' },
  { kind: 'windmill', name: '风车', price: 50, blurb: '一直慢慢转' },
  ...CRAFTS.filter(c => (CRAFT_KINDS as readonly string[]).includes(c.kind)).map((c): DecorInfo => ({ kind: c.kind, name: c.name, price: 0, blurb: c.blurb, craftOnly: true })),
];
/** What the garden shop sells. */
export const SHOP_DECOR = DECOR.filter(d => !d.questOnly && !d.craftOnly);
export const decorOf = (k: string) => DECOR.find((d) => d.kind === k)!;

/** Trees grow on the grass over real days and stay; once grown each of you can shake one a day for petals. */
export type TreeKind = 'sakura' | 'maple' | 'orange';
export interface TreeInfo { kind: TreeKind; name: string; price: number; days: number; blurb: string; shake: [number, number] }
export const TREES: TreeInfo[] = [
  { kind: 'maple', name: '枫树', price: 90, days: 5, blurb: '秋天会变成一树红叶', shake: [2, 4] },
  { kind: 'orange', name: '小橘子树', price: 100, days: 5, blurb: '春天开白花，夏天挂青果，秋冬满树金橘', shake: [3, 5] },
  { kind: 'sakura', name: '樱花树', price: 120, days: 6, blurb: '春天开满一树粉花，最适合拍照', shake: [3, 6] },
];
export const treeOf = (k: string) => TREES.find((t) => t.kind === k)!;
export const saplingName = (k: string) => treeOf(k).name.replace(/树$/, '') + '树苗';
export const MAX_TREES = 8;
/** `x`/`z` are local to `island` (the main island's local coordinates are world coordinates). */
export interface Tree { id: string; kind: TreeKind; island: IslandId; x: number; z: number; plantedAt: number; by: string; shaken: Record<string, number> }
/** 0 sapling, 1 young, 2 grown; `t` 0..1 for scaling the model. */
export function treeAge(t: Tree, now: number) {
  const f = Math.max(0, (now - t.plantedAt) / (treeOf(t.kind).days * 24 * HOUR));
  return { f: Math.min(1, f), stage: (f >= 1 ? 2 : f >= 0.35 ? 1 : 0) as 0 | 1 | 2 };
}
export const treeShakeReady = (g: Garden, t: Tree, who: string, now: number) => treeAge(t, now).stage === 2 && t.shaken[who] !== dayOf(g, now);
/** Petals from shaking a tree today: deterministic per tree, person and day. */
export function shakePetals(g: Garden, t: Tree, who: string, now: number) {
  let h = 2166136261;
  for (const ch of t.id + who) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = rngFor((h ^ Math.imul(dayOf(g, now), 2654435761)) >>> 0);
  const [lo, hi] = treeOf(t.kind).shake;
  return lo + Math.floor(r() * (hi - lo + 1));
}
/** Trees need more room than a decoration. */
export function treeSpotOk(g: Garden, x: number, z: number, ignore?: string) {
  if (!decorSpotOk(x, z, g, undefined, .48)) return false;
  // only the trunk has to keep clear of the dog's bed, bowl and door spot (the dog keeps 0.75 from a trunk);
  // the canopy may shade them, so the lawn by the front door stays plantable (#34)
  if (!petPropsClear(g, x, z, 0.6)) return false;
  const door = petDoorAt(g);
  if (g.pet && Math.hypot(x - door.x, z - door.z) < 0.8) return false;
  if (g.trees.some((t) => t.id !== ignore && Math.hypot(wxz(t, terrainOf(g)).x - x, wxz(t, terrainOf(g)).z - z) < 1.5)) return false;
  if (g.decor.some((d) => Math.hypot(wxz(d, terrainOf(g)).x - x, wxz(d, terrainOf(g)).z - z) < 0.9)) return false;
  return true;
}
/** Moving a planted tree: the same room as planting (ignoring the tree itself), and somewhere new. */
export function treeMoveOk(g: Garden, id: string, x: number, z: number) {
  const t = g.trees.find((o) => o.id === id);
  if (!t || !Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.hypot(wxz(t, terrainOf(g)).x - x, wxz(t, terrainOf(g)).z - z) < 0.3) return false;
  return treeSpotOk(g, x, z, id);
}
export const MAX_DECOR = 30;

/** Places where a paper note can be hidden. Positions live in the scene; names here. */
export const SPOTS: { id: string; name: string }[] = [
  { id: 'rock', name: '大石头下面' },
  { id: 'tree', name: '大树的树叶里' },
  { id: 'pot', name: '门口的花盆里' },
  { id: 'chimney', name: '烟囱里' },
  { id: 'lantern', name: '灯笼里' },
  { id: 'bush', name: '灌木丛里' },
  { id: 'bridge', name: '吊桥的木板下' },
  { id: 'islet', name: '小岛的树下' },
  { id: 'pondstone', name: '池塘边的石头下' },
  { id: 'fence', name: '篱笆的柱子上' },
  { id: 'lighthouse', name: '远处灯塔的窗台上' },
];

// ---------- state ----------
export interface Plant {
  species: SpeciesId;
  seed: number;
  plantedAt: number;
  plantedBy: string;
  growth: number;        // hours of (weighted) wet soil accumulated up to `updatedAt`
  updatedAt: number;
  wateredUntil: number;
  rate?: number;         // growth multiplier right now (problems slow or stop it); default 1
  bloomed?: boolean;     // counted in the album for the current bloom
  cut?: number;          // times it has been harvested (it regrows from a trimmed clump, not a seed)
  lastWateredBy?: string;
  fertilized?: boolean;  // fed with fertilizer this bloom
  tonic?: boolean;       // given spirit herb this bloom
}
export interface Sign { id: string; plot: number; text: string; by: string; at: number; readBy: string[]; styleId?: string }
/** One glowing circle the finder sees: its centre and the grass level of the island it lies on. */
export interface NoteCircle { x: number; z: number; y: number }
/**
 * Where a note picked at any point lies (issue #100). `x`/`y`/`z` is the exact world point the hider tapped.
 * `cx`/`cz` is the centre of the real hint circle: offset from the exact point so it shows the general
 * area, not the spot. `areas` are all the circles the finder sees (the real one plus decoys), in a shuffled
 * order. The partner's copy carries only `areas` (see visibleNote), so it never learns the exact point,
 * the island or which circle is real; the server keeps the rest.
 */
export interface NotePlace { terrainLevel?: number; island?: IslandId; cx?: number; cz?: number; x?: number; y?: number; z?: number; areas?: NoteCircle[] }
/**
 * `spot` is one of SPOTS for notes hidden in the old fixed hiding places; notes hidden at a picked point
 * have `spot: ''` and a `place`.
 */
export interface Note { id: string; spot: string; text: string; hint: string; by: string; at: number; foundAt?: number; foundBy?: string; styleIds?: NoteStyleIds; place?: NotePlace }
/** Radius of the hint circle: a tap anywhere inside it finds the note. */
export const NOTE_AREA_R = 1.6;
/** How far the circle's centre may sit from the exact point (always well inside the circle). */
const NOTE_AREA_OFFSET = 0.9;
/** A little forgiveness for taps on the circle's rim. */
const NOTE_FIND_SLACK = 0.3;
/** Decoy circles shown next to the real one. */
export const NOTE_DECOYS = 2;
/** Decoys keep this much grass between their rim and every other circle, so the three are spread out. */
const NOTE_DECOY_GAP = 0.6;
/** Unfound notes one member may have hidden at picked points at a time. */
export const MAX_HIDDEN_NOTES = 6;
const noteSeed = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return h >>> 0; };
/** The hint circle's centre for a note at (x, z): a deterministic offset from the note id. */
export function noteAreaCentre(id: string, x: number, z: number) {
  const h = noteSeed(id), a = (h % 3600) / 3600 * Math.PI * 2, d = NOTE_AREA_OFFSET * (0.45 + 0.55 * ((h >>> 12) % 1000) / 1000);
  return { cx: Math.round((x + Math.cos(a) * d) * 100) / 100, cz: Math.round((z + Math.sin(a) * d) * 100) / 100 };
}
const noteRand = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Islands a circle can lie on (the ones with walkable grass), weighted by their size. */
const NOTE_THEMES = new Set(['home', 'flower-islet', 'garden-islet', 'farm']);
/**
 * All the circles the finder sees for a note whose real circle is centred at (cx, cz): the real one and
 * NOTE_DECOYS decoys on open grass of existing islands (not in the pond or the cottage, well inside the
 * rim), never overlapping each other, in an order shuffled by the note id. Deterministic per note id and
 * garden layout; computed once when the note is hidden and stored with it.
 */
export function noteAreas(g: Pick<Garden, 'islands' | 'expansion'>, id: string, island: IslandId, cx: number, cz: number): NoteCircle[] {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const islands = islandsOf(g).filter((i) => NOTE_THEMES.has(i.theme));
  const discs = islands.map((i) => ({ i, d: islandDisc(i) }));
  const total = discs.reduce((s, x) => s + x.d.r ** 2, 0);
  const rand = noteRand(noteSeed(id) ^ 0x2545f491);
  const out: NoteCircle[] = [{ x: cx, z: cz, y: toWorld(island, 0, 0).y }];
  const inside = (i: Island, x: number, z: number) => [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].every(([dx, dz]) => insideIsland(i, x + dx, z + dz));
  // try with generous spacing first, then settle for circles that merely do not overlap
  for (const gap of [NOTE_DECOY_GAP, 0.1]) {
    for (let tries = 0; tries < 400 && out.length < 1 + NOTE_DECOYS; tries++) {
      let pick = rand() * total, at = discs[0];
      for (const x of discs) { pick -= x.d.r ** 2; if (pick <= 0) { at = x; break; } }
      const a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * at.d.r * 0.85;
      const x = at.d.x + Math.cos(a) * rad, z = at.d.z + Math.sin(a) * rad;
      if (!inside(at.i, x, z)) continue;
      if (at.i.theme === 'home' && (inPond(x, z, pondLevelOf(g), 0.4) || inCottage(x, z, 0.4))) continue;
      if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 2 * NOTE_AREA_R + gap)) continue;
      out.push({ x: r2(x), z: r2(z), y: at.d.y });
    }
  }
  for (let k = out.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [out[k], out[j]] = [out[j], out[k]]; }
  return out;
}
/** The island a note may be hidden on at (x, z), or null when that point is off every island. */
export function noteSpotIsland(g: Pick<Garden, 'islands' | 'expansion'>, x: number, z: number): IslandId | null {
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 200 || Math.abs(z) > 200) return null;
  return islandAt(islandsOf(g), x, z)?.id ?? null;
}
/** The partner's unfound picked-point note whose REAL hint circle contains (x, z), nearest centre first (needs the server's full note). */
export function noteInArea(notes: readonly Note[], who: string, x: number, z: number): Note | null {
  let best: Note | null = null, bestD = Infinity;
  for (const n of notes) {
    if (n.foundAt || n.by === who || n.place?.cx === undefined || n.place.cz === undefined) continue;
    const d = Math.hypot(n.place.cx - x, n.place.cz - z);
    if (d <= NOTE_AREA_R + NOTE_FIND_SLACK && d < bestD) { best = n; bestD = d; }
  }
  return best;
}
/** The circles of a note as the viewer has them: `areas`, or the single real circle of a note hidden before decoys. */
export function noteCircles(n: Note): NoteCircle[] {
  if (n.place?.areas?.length) return n.place.areas;
  if (n.place?.cx !== undefined && n.place.cz !== undefined) return [{ x: n.place.cx, z: n.place.cz, y: n.place.island ? toWorld(n.place.island, 0, 0).y : 0 }];
  return [];
}
/** The nearest circle under (x, z). Circles for which `skip` returns true (already searched)
 *  only win when no other circle is under the tap, so an overlapping searched circle never hides a fresh one. */
export function noteCircleAt(notes: readonly Note[], who: string, x: number, z: number,
  skip?: (n: Note, c: NoteCircle) => boolean): { note: Note; index: number } | null {
  let best: { note: Note; index: number } | null = null, bestD = Infinity, bestSkipped = true;
  for (const n of notes) {
    if (n.foundAt || n.by === who || !n.place) continue;
    noteCircles(n).forEach((c, index) => {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > NOTE_AREA_R + NOTE_FIND_SLACK) return;
      const skipped = !!skip?.(n, c);
      if (best && skipped && !bestSkipped) return;
      if (best && skipped === bestSkipped && d >= bestD) return;
      best = { note: n, index }; bestD = d; bestSkipped = skipped;
    });
  }
  return best;
}
export interface Member { id: string; nick: string; joinedAt: number; lastSeen: number; avatar?: string }
export interface Fish { id: string; kind: FishKind; at: number; by: string }
/** `x`/`z` are local to `island`; `rot` is relative to the island. */
export interface Decor { id: string; kind: DecorKind; island: IslandId; x: number; z: number; rot: number; by: string; at: number }

export type ProblemKind = 'aphids' | 'weeds' | 'snail' | 'mildew' | 'bird' | 'rabbit' | 'squirrel' | 'frost' | 'fallen' | 'dirty' | 'algae';
/** Small animals the dog chases off. */
export const CRITTERS: ProblemKind[] = ['bird', 'rabbit', 'squirrel'];
export const POND = -1, ALL = -2;
export interface Problem { id: string; kind: ProblemKind; target: number; at: number }
export const PROBLEMS: Record<ProblemKind, { name: string; icon: string; desc: string; fix: string; rate: number }> = {
  aphids: { name: '蚜虫', icon: '虫', desc: '叶子上爬满了蚜虫，这株停止生长了', fix: '除虫', rate: 0 },
  weeds: { name: '杂草', icon: '草', desc: '杂草在抢养分，长得慢了一半', fix: '拔草', rate: 0.5 },
  snail: { name: '蜗牛', icon: '蜗', desc: '夜里爬来一只蜗牛，正在啃叶子', fix: '把蜗牛请走', rate: 0 },
  mildew: { name: '白粉病', icon: '病', desc: '叶子上长了一层白粉，需要修剪', fix: '修剪病叶', rate: 0 },
  bird: { name: '偷种子的鸟', icon: '鸟', desc: '小鸟正在找种子，六小时内赶走或喂饱小狗可护住种子', fix: '把鸟赶走', rate: 0 },
  rabbit: { name: '偷吃的兔子', icon: '兔', desc: '一只野兔在啃叶子', fix: '把兔子赶走', rate: 0 },
  squirrel: { name: '刨土的松鼠', icon: '鼠', desc: '一只松鼠在这里刨坑藏坚果，把苗刨松了', fix: '把松鼠赶走', rate: 0.3 },
  frost: { name: '霜冻', icon: '霜', desc: '夜里结霜了，所有植物都冻得不长了', fix: '给植物盖上布', rate: 0 },
  fallen: { name: '被风吹倒', icon: '倒', desc: '暴风雨把这株吹倒了', fix: '扶起来', rate: 0 },
  dirty: { name: '水质变差', icon: '浊', desc: '池水变浑了，鱼都不爱动', fix: '换水', rate: 1 },
  algae: { name: '藻类爆发', icon: '藻', desc: '池面长满了绿藻', fix: '捞掉绿藻', rate: 1 },
};

export type HappeningKind = 'bees' | 'rainbow' | 'fireflies' | 'rain' | 'storm' | 'drought' | 'migrants' | 'chase' | 'dig' | 'realrain';
export interface Happening {
  guard?: 'dog' | 'squirrel' | 'rabbit' | 'orange-cat';
  id: string; kind: HappeningKind | 'cat'; at: number; until: number; claimedBy?: string[]; what?: string; plot?: number;
  /** Snapshot of the cat claims that still count as historical encounters. */
  catClaimedBeforeRetirement?: string[];
}
export const LEGACY_CAT_VISIT = { name: '流浪猫来访', reward: 5 };
export const legacyCatVisitActive = (h: Happening, now: number) => h.kind === 'cat' && h.at <= now && now < h.until;
export const HAPPENINGS: Record<HappeningKind, { name: string; desc: string; reward: number }> = {
  bees: { name: '蜜蜂来授粉', desc: '一群蜜蜂来过，几株花苞长得更快了', reward: 0 },
  rainbow: { name: '彩虹', desc: '雨后出了彩虹，点一下彩虹许个愿吧', reward: 10 },
  fireflies: { name: '萤火虫之夜', desc: '今晚有萤火虫在花园里飞', reward: 5 },
  rain: { name: '下了一场雨', desc: '所有植物都喝饱了水', reward: 0 },
  storm: { name: '暴风雨', desc: '刮了一场暴风雨，浇透了花园，也吹倒了东西', reward: 0 },
  drought: { name: '热浪', desc: '接下来两天很热，浇一次水只能撑平时的一半', reward: 0 },
  migrants: { name: '候鸟路过', desc: '一群候鸟在小岛上歇脚', reward: 3 },
  chase: { name: '小狗看家', desc: '小狗把来捣乱的小动物赶跑了', reward: 0 },
  dig: { name: '小狗挖到了宝贝', desc: '小狗在草地里刨出了一个小包裹，点它看看', reward: 8 },
  realrain: { name: '下雨了', desc: '外面真的下雨了，花园里的植物都喝饱了水', reward: 0 },
};

export type LogKind = 'industry' | 'farm' | 'build' | 'landscape' | 'tree' | 'gift' | 'pet' | 'wish' | 'plant' | 'water' | 'clear' | 'sign' | 'join' | 'create' | 'harvest' | 'feed' | 'fix' | 'buy' | 'note' | 'found' | 'decor' | 'claim';
export interface LogEntry { by: string; kind: LogKind; at: number; plot?: number; species?: SpeciesId; what?: string }

export const BIRD_FEED_HOURS = 6;
export function birdGuard(g: Garden, now: number): 'dog' | null {
  return petGuards(g, now) ? 'dog' : null;
}

// ---------- pet ----------
export interface Pet {
  name: string; bornAt: number; fedUntil: number; affection: number; by: string;
  bed?: { island: IslandId; x: number; z: number }; // absent in older saves; x/z local to the island
  petted: Record<string, number>; played: Record<string, number>; // last time, per member
  /** per member: [local day, how many times today] — only the first few a day count */
  pets?: Record<string, [number, number]>; plays?: Record<string, [number, number]>;
  treats?: Record<string, [number, number]>;
  /** per member: [local day, meals given that day] — each of you can give one meal a day */
  meals?: Record<string, [number, number]>;
  /** treats bought in the shop, waiting to be given */
  pantry?: Partial<Record<PetFoodId, number>>;
  /** 0..100 fitness: only ever goes up (every counted game); a fitter dog rarely catches a cold */
  health?: number;
  /** a little cold until then (absent/past = well) */
  sickUntil?: number;
  /** whole local days in a row without a game (only raises the chance of a cold) */
  idleDays?: number;
  /** today's tally across both of you; looked at when the local day ends */
  today?: { day: number; plays: number; pets: number };
  /** per member: when you leave for work and come home */
  commute?: Record<string, Commute>;
  /** the last meal: what, who and when (absent in older saves) */
  meal?: { food: PetFoodId; by: string; at: number };
}
/** Petting and playing are unlimited; only the first few a day raise affection (and the first pat gives petals). */
export const PETS_COUNTED = 3, PLAYS_COUNTED = 2;
const bump = (rec: Record<string, [number, number]>, who: string, day: number) => {
  const n = rec[who]?.[0] === day ? rec[who][1] + 1 : 1;
  rec[who] = [day, n];
  return n;
};
export const PET_STAGES = ['小奶狗', '少年犬', '大狗狗'];
/** 0 puppy (first 5 days), 1 young (until day 14), 2 grown. `t` is 0..1 growth for model scaling. */
export function petAge(p: Pet, now: number) {
  const days = Math.max(0, (now - p.bornAt) / (24 * HOUR));
  const stage = days < 5 ? 0 : days < 14 ? 1 : 2;
  return { days, stage, t: Math.min(1, days / 14) };
}
// ---------- dog health, mood and commute ----------
/** Nothing here punishes: fitness only rises, a cold passes by itself, sulking ends with a pat.
 *  Petals buy a trip to the vet (cures a cold at once) and treats. */
export const PET_HEALTH_START = 50, PLAY_HEALTH = 4;
export const VET_PRICE = 8, COLD_HOURS = 48;
export interface Commute {
  leave: number | null; back: number | null; // minutes into the member's own local day
  days: number[];                            // 0 = Sunday
  tz: number;                                // the member's UTC offset in minutes when they set it
}
export const WORKDAYS = [1, 2, 3, 4, 5];
/** The dog goes to the door a little before you leave / come home and waits a while (minutes). */
export const SEE_OFF = [-20, 10], WELCOME = [-15, 45];
export const petHealth = (p: Pet) => p.health ?? PET_HEALTH_START;
export const petSick = (p: Pet, now: number) => now < (p.sickUntil ?? 0);
/** Sulking a little: nobody has patted it for a day and a half. A pat fixes it; nothing is lost. */
export const petLonely = (p: Pet, now: number) => now - Math.max(p.bornAt, ...Object.values(p.petted)) > 36 * HOUR;
/** Chance of a cold at the end of an idle day (from the second idle day in a row): 25% for an unfit dog, 3% for a fit one. */
export const coldChance = (health: number) => 0.03 + 0.22 * (1 - health / 100);
/** Who the dog is waiting for at the door right now (seeing them off or welcoming them home), if anyone. */
export function petWaiting(g: Garden, now: number): { who: string; kind: 'leave' | 'back' } | null {
  const p = g.pet;
  if (!p?.commute) return null;
  for (const kind of ['back', 'leave'] as const) {
    const [from, to] = kind === 'back' ? WELCOME : SEE_OFF;
    for (const [who, c] of Object.entries(p.commute)) {
      const at = c[kind];
      if (at == null || !g.members.some((x) => x.id === who)) continue;
      const local = now + c.tz * 60_000, day = Math.floor(local / (24 * HOUR));
      const minute = (local - day * 24 * HOUR) / 60_000;
      // a window can cross midnight: try yesterday's, today's and tomorrow's occurrence
      for (const shift of [-1, 0, 1]) {
        const d = minute - (at + shift * 1440);
        if (d >= from && d <= to && c.days.includes((((day + shift + 4) % 7) + 7) % 7)) return { who, kind }; // 1970-01-01 was a Thursday
      }
    }
  }
  return null;
}
/** Looks back over finished local days: a game resets the idle streak; from the second idle day in a row
 *  the dog may catch a cold (seeded by garden and day, so browser and server agree). */
export function settlePet(g: Garden, now: number) {
  const p = g.pet;
  if (!p) return;
  const day = dayOf(g, now);
  p.today ??= { day, plays: 1, pets: 1 }; // older saves start with a clean slate
  for (let d = Math.max(p.today.day, day - 7); d < day; d++) {
    const played = d === p.today.day && p.today.plays > 0;
    p.idleDays = played ? 0 : (p.idleDays ?? 0) + 1;
    const end = (d + 1) * 24 * HOUR - g.tz * 60_000;
    if (p.idleDays >= 2 && !petSick(p, end) && rngFor((g.createdAt % 2147483647) ^ (d * 2246822519))() < coldChance(petHealth(p))) {
      p.sickUntil = end + COLD_HOURS * HOUR;
      p.idleDays = 0;
    }
  }
  if (p.today.day < day) p.today = { day, plays: 0, pets: 0 };
}
const tally = (g: Garden, p: Pet, now: number, k: 'plays' | 'pets') => {
  settlePet(g, now);
  p.today![k]++;
};

// ---------- dog food ----------
/** Meals fill the dog for FEED_HOURS (up to 36 h ahead); each of you can give one meal a day, so either of
 *  you can always feed it. Treats are snacks bought in the shop: any time, a couple a day each. */
export const MEALS_PER_DAY = 1, TREATS_PER_DAY = 2;
export type PetFoodId = 'kibble' | 'pumpkin' | 'chicken' | 'salmon' | 'beef' | 'biscuit' | 'apple' | 'cheese' | 'bone';
export interface PetFood { id: PetFoodId; name: string; icon: string; price: number; love: number; treat: boolean; blurb: string }
export const PET_FOODS: PetFood[] = [
  { id: 'kibble', name: '狗粮', icon: '🥣', price: 0, love: 2, treat: false, blurb: '每天的口粮，管饱' },
  { id: 'pumpkin', name: '南瓜蔬菜碗', icon: '🎃', price: 2, love: 3, treat: false, blurb: '南瓜、胡萝卜和一点米饭' },
  { id: 'chicken', name: '鸡肉饭', icon: '🍗', price: 3, love: 4, treat: false, blurb: '撕成小条的鸡胸肉拌饭' },
  { id: 'salmon', name: '三文鱼', icon: '🐟', price: 5, love: 5, treat: false, blurb: '吃了毛会亮亮的' },
  { id: 'beef', name: '牛肉炖菜', icon: '🍲', price: 6, love: 6, treat: false, blurb: '小火慢炖，过节吃' },
  { id: 'biscuit', name: '小骨头饼干', icon: '🍪', price: 1, love: 1, treat: true, blurb: '一口一个的零食' },
  { id: 'apple', name: '苹果块', icon: '🍎', price: 1, love: 1, treat: true, blurb: '去了核，脆脆的' },
  { id: 'cheese', name: '奶酪丁', icon: '🧀', price: 2, love: 2, treat: true, blurb: '闻到就会坐好' },
  { id: 'bone', name: '磨牙棒', icon: '🦴', price: 3, love: 3, treat: true, blurb: '能啃好久' },
];
export const petFood = (id: string) => PET_FOODS.find((f) => f.id === id);
const todayCount = (rec: Record<string, [number, number]> | undefined, who: string, day: number) => rec?.[who]?.[0] === day ? rec[who][1] : 0;
/** Can this member give a meal now? (one each per local day) */
export const petMealsLeft = (g: Garden, p: Pet, who: string, now: number) => MEALS_PER_DAY - todayCount(p.meals, who, dayOf(g, now));
export const petTreatsLeft = (g: Garden, p: Pet, who: string, now: number) => TREATS_PER_DAY - todayCount(p.treats, who, dayOf(g, now));
export const petHungry = (g: Garden, now: number) => !!g.pet && now > g.pet.fedUntil;
/** A fed dog keeps critters away. */
export const petGuards = (g: Garden, now: number) => !!g.pet && now <= g.pet.fedUntil;

// ---------- real weather (written by the server from Buienradar) ----------
// BD-334: 'partly' (多云) and 'cloudy' (阴) are switched off - real weather that would be either plays as 'clear'.
// To bring them back, restore the commented line below (and the other BD-334 comments).
// export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'heavy' | 'thunder' | 'snow' | 'sleet' | 'hail';
export type WeatherKind = 'clear' | 'fog' | 'drizzle' | 'rain' | 'heavy' | 'thunder' | 'snow' | 'sleet' | 'hail';
export interface Weather { kind: WeatherKind; desc: string; temp: number | null; wind: number | null; gust: number | null; rain: number | null; station: string; at: number; measured: string }
export interface Loc { lat: number; lon: number; name: string }
export const DEFAULT_LOC: Loc = { lat: 51.92, lon: 4.48, name: 'Rotterdam' };
export const WET_WEATHER: WeatherKind[] = ['drizzle', 'rain', 'heavy', 'thunder', 'sleet', 'hail', 'snow'];
/** Only these weather types provide an equivalent watering, regardless of precipitation amount. */
export const isWateringRain = (kind: WeatherKind) => kind === 'rain' || kind === 'heavy' || kind === 'thunder';

// ---------- the blackboard: anniversaries, birthdays, days together ----------
export type MemoKind = 'together' | 'birthday' | 'day';
export interface Memo { id: string; title: string; date: string; kind: MemoKind } // date: YYYY-MM-DD
export const MAX_MEMOS = 20;

// ---------- chalk drawings on the blackboard (drawn with the sticks on its tray) ----------
/** Board pixels: strokes are stored as x,y pairs on a 512×384 slate. */
export const CHALK_W = 512, CHALK_H = 384;
export const CHALK_COLORS = ['#f4f1e6', '#f9c5d5', '#ffe08a', '#9fd3f0', '#b9e48a', '#c9b3f2'];
export const CHALK_SIZES = [5, 10];
export const MAX_CHALK_STROKES = 200, MAX_CHALK_POINTS = 5000;
export interface ChalkStroke { c: number; w: number; p: number[] }
export interface Chalk { strokes: ChalkStroke[]; text?: ChalkText | null; by: string; at: number }
const DAY_MS = 24 * HOUR;
const parseDate = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); if (!m) return null; const y = +m[1], mo = +m[2], da = +m[3];
  const t = Date.UTC(y, mo - 1, da); const c = new Date(t); return c.getUTCFullYear() === y && c.getUTCMonth() === mo - 1 && c.getUTCDate() === da ? { y, mo, da, day: t / DAY_MS } : null; };
export const memoDateOk = (d: string) => !!parseDate(d);
/** The garden's local calendar date at `t` (both of you see the same day: it follows the garden's time zone). */
export function localDate(g: Garden, t: number) {
  const d = new Date(dayOf(g, t) * DAY_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, da: d.getUTCDate(), day: dayOf(g, t) };
}
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Does this memo fall on the given calendar day? (Feb 29 is celebrated on Feb 28 in other years.) */
function onDay(m: { mo: number; da: number }, y: number, mo: number, da: number) {
  if (m.mo === 2 && m.da === 29 && !isLeap(y)) return mo === 2 && da === 28;
  return m.mo === mo && m.da === da;
}
export type BoardTheme = 'plain' | 'hundred' | 'romance' | 'birthday' | 'anniversary';
export interface BoardToday {
  small: string; big: string; sub: string; theme: BoardTheme; fireworks: boolean; together: number | null;
  events: { title: string; line: string; kind: MemoKind }[];
}
/** Romantic day counts get their own little message (and fireworks). */
export const SWEET_DAYS: Record<number, string> = { 520: '我爱你', 521: '我愿意', 999: '长长久久', 1111: '一心一意', 1314: '一生一世', 5200: '我爱你', 1314520: '一生一世我爱你' };
/** The day count's own milestone, if any: round hundreds, or a sweet number. */
export function dayMilestone(n: number | null): { label: string; theme: BoardTheme } | null {
  if (!n) return null;
  if (SWEET_DAYS[n]) return { label: SWEET_DAYS[n], theme: 'romance' };
  if (n % 100 === 0) return { label: `满 ${n} 天啦`, theme: 'hundred' };
  return null;
}
/** Keep the relationship day count as the headline, with today's celebrations underneath. */
export function boardToday(g: Garden, now: number): BoardToday {
  const today = localDate(g, now);
  const tog = g.memos.find((m) => m.kind === 'together');
  const tp = tog ? parseDate(tog.date) : null;
  const together = tp && today.day >= tp.day ? today.day - tp.day + 1 : null;
  const events: BoardToday['events'] = [];
  for (const m of g.memos) {
    const p = parseDate(m.date);
    if (!p || !onDay(p, today.y, today.mo, today.da) || today.y < p.y) continue;
    const n = today.y - p.y;
    const line = m.kind === 'birthday' ? (/生日$/.test(m.title) ? `${m.title}快乐` : `${m.title} 生日快乐`)
      : m.kind === 'together' ? (n > 0 ? `在一起 ${n} 周年` : '在一起的第一天')
      : n > 0 ? `${m.title} ${n} 周年` : m.title;
    events.push({ title: m.title, line, kind: m.kind });
  }
  const ms = dayMilestone(together);
  // a festival or solar term is chalked up under the couple's own days, or takes the board when there are none
  const names = occasionsOn(now, (t) => dayOf(g, t)).map((o) => o.name), season = names.length ? `今天${names.join(' · ')}` : '';
  const also = (s: string) => [s, season].filter(Boolean).join(' · ');
  if (events.length) {
    const e = events[0];
    const theme = e.kind === 'birthday' ? 'birthday' : 'anniversary';
    if (together) return { small: ms?.label ?? '在一起', big: `第 ${together} 天`, sub: also(events.map(x => x.line).join(' · ')),
      theme, fireworks: true, together, events };
    return { small: events.length > 1 ? events.slice(1).map(x => x.line).join(' · ') : '今天是', big: e.line, sub: season,
      theme, fireworks: true, together, events };
  }
  if (ms && together) return { small: ms.label, big: `第 ${together} 天`, sub: also('在一起'), theme: ms.theme, fireworks: true, together, events };
  if (together) return { small: '在一起', big: `第 ${together} 天`, sub: season, theme: 'plain', fireworks: false, together, events };
  if (season) return { small: '今天是', big: names[0], sub: names.slice(1).join(' · '), theme: 'plain', fireworks: false, together, events };
  return { small: '', big: '今天也要开心', sub: '', theme: 'plain', fireworks: false, together, events };
}
/** The next round / sweet day count still to come. */
export function nextMilestone(together: number | null) {
  if (!together) return null;
  for (let n = together + 1; n < together + 2000; n++) { const m = dayMilestone(n); if (m) return { day: n, label: m.label, inDays: n - together }; }
  return null;
}
/** Coming dates, soonest first (for the info card). */
export function upcomingMemos(g: Garden, now: number, count = 4) {
  const today = localDate(g, now);
  return g.memos.map((m) => {
    const p = parseDate(m.date);
    if (!p) return null;
    let y = today.y;
    let next = Date.UTC(y, p.mo - 1, p.mo === 2 && p.da === 29 && !isLeap(y) ? 28 : p.da) / DAY_MS;
    if (next < today.day) { y++; next = Date.UTC(y, p.mo - 1, p.mo === 2 && p.da === 29 && !isLeap(y) ? 28 : p.da) / DAY_MS; }
    return { title: m.title, kind: m.kind, inDays: next - today.day, years: y - p.y, mo: p.mo, da: p.da };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => a.inDays - b.inDays).slice(0, count);
}

// ---------- wishes (GitHub issues) ----------
export interface Wish {
  id: string; title: string; body: string; by: string; at: number; issueId: string; identifier: string; url: string; state: string; stateType: string; checkedAt: number;
  /** 'github': a GitHub issue (current); missing = a legacy wish whose last saved state is kept */
  source?: 'github';
  /** 'bug': a bug report from the 反馈问题 tab; missing = a wish */
  kind?: 'bug';
  /** legacy sync note field retained on older saved wishes ('planned' | 'done') */
  pushed?: string;
}

export interface Album { bloomed: Partial<Record<SpeciesId, number>>; harvested: number; fixed: number; claimed: number; notesFound: number; fishKinds: FishKind[] }

/** Public cleanup facts, retained after the activity log is trimmed. IDs are unique within a garden. */
export interface LandscapeClearEvent {
  id: string;
  itemId: string;
  catalogVersion: number;
  by: string;
  at: number;
}
const landscapeClearEvent = (itemId: string, by: string, at: number): LandscapeClearEvent => ({
  id: `clearLandscape:${itemId}`, itemId, catalogVersion: LANDSCAPE_VERSION, by, at,
});

/**
 * A record that a game operator opened this garden read-only (for support or bug checks). It is stored in
 * the garden itself so both members are told about it; members acknowledge it with 'ackOperatorViews'.
 */
export interface OperatorView { id: string; at: number; reason: string; seenBy: string[] }
/** How many operator views a garden keeps (oldest dropped first). */
export const OPERATOR_VIEWS_KEPT = 30;
export function recordOperatorView(g: Garden, id: string, at: number, reason: string) {
  g.operatorViews ??= [];
  g.operatorViews.push({ id, at, reason: reason.slice(0, 80), seenBy: [] });
  if (g.operatorViews.length > OPERATOR_VIEWS_KEPT) g.operatorViews.splice(0, g.operatorViews.length - OPERATOR_VIEWS_KEPT);
}

export interface Garden {
  v: 1;
  name: string;
  createdAt: number;
  tz: number;                 // creator's UTC offset in minutes (for "night")
  operatorViews?: OperatorView[]; // read-only operator visits, shown to both members
  /** An operator's test garden (test-garden.ts): limits can be skipped there, never in a player's garden. */
  test?: boolean;
  /** Test gardens only: burn lighthouse fuel although the garden cannot make any yet. */
  testOwnFuel?: true;
  /** Test gardens only: ms the garden's clock runs ahead of real time ("skip time"). */
  testSkew?: number;
  members: Member[];
  plots: (Plant | null)[];
  signs: Sign[];
  notes: Note[];
  log: LogEntry[];
  petals: number;
  species: SpeciesId[];       // unlocked
  isletOpen: boolean;          // the flower islet's four beds are dug (the islet itself is always there)
  /** Islands that exist in this garden (see islands.ts); older saves get the main island and the flower islet. */
  islands: Island[];
  fish: Fish[];
  fedUntil: number;
  /** per member: [local day, fish feeds given that day] — each of you can feed once a day */
  fishFed?: Record<string, [number, number]>;
  decor: Decor[];
  inventory: Partial<Record<DecorKind, number>>;
  /** 1 once the starter wheelbarrow, barrel and watering can have been placed (or stored). */
  starterDecor?: number;
  trees: Tree[];
  cleared: string[];           // permanent landscape catalogue IDs; each rewards the garden once
  landscapeEvents: LandscapeClearEvent[]; // durable public facts; discoveries live in member-filtered mysteries
  /** Cleared scenery grows back (regrow.ts): when a piece that had grown back was last tidied again. */
  regrow: Record<string, number>;
  saplings: Partial<Record<TreeKind, number>>;
  problems: Problem[];
  happenings: Happening[];
  droughtUntil: number;
  lastTick: number;
  album: Album;
  daily: Record<string, number>; // member id -> local day number of the last opened daily surprise
  pet: Pet | null;
  /** Legacy companion records pass through save reads and writes unchanged. */
  companions?: unknown;
  /** Bounded ordinary-care notices; older clients safely ignore this field. No story or ledger data. */
  seedLosses?: { id: string; plot: number; at: number }[];
  loc: Loc | null;              // where the weather comes from (null = weather off)
  weather: Weather | null;
  rainAt: number;               // last time real rain watered the garden
  wishes: Wish[];
  memos: Memo[];               // dates on the little blackboard by the door
  mysteries?: Mysteries;
  stories?: Stories; // personal witnessed facts; filtered at every API boundary
  exploration?: Exploration; // personal effective-action tallies; never returned to a client
  /** Personal message looks. The API view keeps one member's book and the looks they may render. */
  messageStyles?: MessageStyleState;
  newsRead?: Record<string, string[]>; // exact visible IDs, independent for each member
  homeMemories?: HomeMemory[]; // dates actually celebrated during a visit; never backfilled
  chalkRevision?: number;     // survives clearing; guards whole-work edits
  chalk: Chalk | null;          // what you drew on it in chalk
  /** The shared warehouse of building materials (BD-211). */
  warehouse: Warehouse;
  industry: Industry;
  lighthouse: Lighthouse;
  harborOrders?: HarborOrders;
  freight: Freight;
  railway: Railway;
  resourceIsland: ResourceIsland;
  harbor?: import('./harbor.js').Harbor;
  volcanoIsland: VolcanoIsland;
  snowIsland: SnowIsland;
  airport: AirportOperations;
  tropicalIsland: TropicalIsland;
  /** The manor's building plan: the current site and everything built so far. */
  expansion: Expansion;
  /** The farm island's animals and what they leave around (BD-201). */
  farm: Farm;
}

export type Action =
  | { op: 'buyFreighter' }
  | { op: 'buildTropicalFacility'; facility: string; expected: number }
  | AirportAction
  | { op: 'readHomeNews'; ids: string[] }
  | WarehouseAction
  | { op: 'refuelLighthouse'; source: 'warehouse' | 'emergency' | 'purchase'; n: number; id: string }
  | { op: 'upgradeLighthouse'; part: 'tank' | 'power'; expected: number; id: string }
  | { op: 'enableRailway' }
  | { op: 'sendRailway'; material: string; amount: number }
  | { op: 'setRailwaySafetyStock'; material: string; amount: number }
  | { op: 'upgradeRailway' }
  | { op: 'buildSnowFacility'; facility: string; expected: number }
  | { op: 'buildVolcanoFacility'; facility: string; expected: number }
  | { op: 'buildResourceFacility'; facility: string; expected: number }
  | { op: 'emergencyPurchase'; item: string; n: number }
  | { op: 'queueFactory'; factory: string; recipe: string }
  | { op: 'collectFactory'; factory: string; id: string }
  /** Legacy wire action: explicitly rejected so an older client cannot mint sand. */
  | { op: 'gatherSand' }
  | { op: 'observe'; place: import('./stories.js').ObservationPlace }
  /** `text` is the line written into the message bottle (verbs throw/reply). */
  | { op: 'quest'; instanceId: string; verb: QuestVerb; text?: string }
  | { op: 'questHelp'; instanceId: string; level: number; key: string }
  | { op: 'questRead'; at: number }
  | { op: 'questDig'; x: number; z: number }
  | { op: 'questSearch'; x: number; z: number }
  | { op: 'plant'; plot: number; species: SpeciesId; seed: number }
  | { op: 'water'; plots: number[] }
  | { op: 'clear'; plot: number }
  | { op: 'harvest'; plots: number[] }
  | { op: 'sign'; plot: number; text: string; id: string; styleId?: string }
  | { op: 'setMessageStyle'; kind: MessageStyleKind; styleId: string }
  | { op: 'read'; ids: string[] }
  /** Old clients send `spot` (one of SPOTS); newer ones send the picked world point `x`/`z` (and `y` for the marker). */
  | { op: 'hide'; id: string; spot?: string; x?: number; y?: number; z?: number; text: string; hint: string; styleIds?: NoteStyleIds }
  /** A picked-point note is found by tapping inside its hint circle: `x`/`z` is where the finder tapped. */
  | { op: 'find'; id: string; x?: number; z?: number }
  | { op: 'feed' }
  | { op: 'fix'; id: string }
  | { op: 'claim'; id: string }
  | { op: 'unlock'; species: SpeciesId }
  | { op: 'buyFish'; kind: FishKind; id: string }
  | { op: 'buyDecor'; kind: DecorKind }
  | { op: 'craftPlanter' }
  | { op: 'place'; id: string; kind: DecorKind; x: number; z: number; rot: number }
  | { op: 'pickup'; id: string }
  | { op: 'buyTree'; kind: TreeKind }
  | { op: 'plantTree'; id: string; kind: TreeKind; x: number; z: number }
  /** Old clients' name for digging a tree back up into a sapling (growth starts over). */
  | { op: 'moveTree'; id: string }
  /** Move a planted tree to another spot on the grass, keeping its kind, growth and shakes. */
  | { op: 'relocateTree'; id: string; x: number; z: number }
  | { op: 'clearLandscape'; id: string }
  | { op: 'shakeTree'; id: string }
  | { op: 'expand' }
  | { op: 'daily' }
  | { op: 'adoptCompanion' | 'feedCompanion' | 'petCompanion'; kind: string } // Older clients may still send these.
  | { op: 'adopt'; name: string }
  | { op: 'feedPet'; food?: PetFoodId }
  | { op: 'petPet' }
  | { op: 'movePetBed'; x: number; z: number }
  | { op: 'ball'; x?: number; z?: number }
  | { op: 'setCommute'; leave: number | null; back: number | null; days: number[]; tz: number }
  | { op: 'buyTreat'; food: PetFoodId }
  | { op: 'vetPet' }
  | { op: 'renamePet'; name: string }
  | { op: 'setLoc'; loc: Loc | null }
  | { op: 'seen' }
  | { op: 'ackOperatorViews' }
  | { op: 'nick'; nick: string }
  | { op: 'avatar'; avatar: string }
  | { op: 'rename'; name: string }
  | { op: 'setMemos'; memos: Memo[] }
  | { op: 'chalk'; strokes: ChalkStroke[]; text?: ChalkText | null; expectedRevision?: number }
  | { op: 'layStone'; project: ProjectId }
  | { op: 'deliver'; what: MaterialId | 'petals'; n: number; project?: ProjectId }
  | { op: 'feedAnimals'; kind: AnimalKind }
  | { op: 'petAnimal'; id: string }
  | { op: 'milk' }
  | { op: 'collectEgg'; id: string }
  | { op: 'cleanPen' }
  | { op: 'herdHens' }
  | { op: 'leaveMilk' }
  | { op: 'drinkMilk' }
  | { op: 'sell'; what: MaterialId; n: number }
  | { op: 'fertilize'; plot: number; with?: 'spirit_herb' }
  | { op: 'craft'; kind: string }
  | { op: 'fillHarborOrder'; id: string }
  | { op: 'swapHarborOrder'; id: string };

export class GardenError extends Error {}

const STARTERS: SpeciesId[] = ['daisy', 'tulip', 'lavender', 'lily', 'hydrangea', 'rose', 'sunflower'];
const emptyAlbum = (): Album => ({ bloomed: {}, harvested: 0, fixed: 0, claimed: 0, notesFound: 0, fishKinds: [] });

export function newGarden(name: string, owner: { id: string; nick: string }, now: number, tz = 0): Garden {
  return normalize({
    v: 1, name: name.slice(0, 20) || '我们的花园', createdAt: now, tz,
    members: [{ id: owner.id, nick: owner.nick.slice(0, 12) || '我', joinedAt: now, lastSeen: now }],
    plots: [], signs: [], log: [{ by: owner.id, kind: 'create', at: now }],
  } as unknown as Garden, now);
}

/** Fills in fields added after a garden was created (older saves) so every garden has the full shape. */
export function normalize(g: Garden, now = g.createdAt): Garden {
  g.tz ??= 0;
  while (g.plots.length < PLOTS) g.plots.push(null);
  g.signs ??= [];
  g.operatorViews ??= [];
  g.notes ??= [];
  g.log ??= [];
  g.petals ??= START_PETALS;
  g.species ??= [...STARTERS];
  for (const s of STARTERS) if (!g.species.includes(s)) g.species.push(s); // new free flowers reach old gardens too
  g.isletOpen ??= false;
  g.islands = normalizeIslands(g.islands);
  g.expansion ??= emptyExpansion();
  syncHomeProgress(g);
  g.fish ??= [{ id: 'f0', kind: 'ryukin', at: now, by: g.members[0]?.id ?? '' }, { id: 'f1', kind: 'ryukin', at: now, by: g.members[0]?.id ?? '' }];
  g.fedUntil ??= now + FEED_HOURS * HOUR;
  g.decor ??= [];
  g.inventory ??= { pot: 1 };
  g.trees ??= [];
  g.cleared ??= [];
  // Recover only facts still known in older saves; never invent a discoverer or replay rewards.
  g.landscapeEvents ??= g.cleared.flatMap((id) => {
    const entry = g.log.find((e) => e.kind === 'landscape' && e.what === id);
    return entry ? [landscapeClearEvent(id, entry.by, entry.at)] : [];
  });
  g.regrow ??= {};
  g.saplings ??= {};
  // sakura moved out of the beds: planted ones (and an unlocked-but-unplanted one) become saplings
  if (g.species.includes('sakura' as SpeciesId) || g.plots.some((p) => p?.species === 'sakura')) {
    let n = 0;
    g.plots.forEach((p, i) => { if (p?.species === 'sakura') { g.plots[i] = null; n++; } });
    g.saplings.sakura = (g.saplings.sakura ?? 0) + Math.max(1, n);
    g.species = g.species.filter((s) => s !== 'sakura');
  }
  g.problems ??= [];
  g.happenings ??= [];
  g.droughtUntil ??= 0;
  g.lastTick ??= Math.max(g.createdAt, now - 2 * WINDOW);
  g.album ??= emptyAlbum();
  g.daily ??= {};
  g.seedLosses = (g.seedLosses ?? []).filter((x) => x.at > now - 3 * 24 * HOUR).slice(-20);
  if (g.pet === undefined) g.pet = null;
  if (g.pet) g.pet.bed ??= { ...DEFAULT_PET_BED };
  // Older saves stored world x/z without an island: every object goes to the island it stands on. The main
  // island's local coordinates are world coordinates, so nothing there changes (not even rounding).
  for (const o of [...g.decor, ...g.trees, ...(g.pet?.bed ? [g.pet.bed] : [])]) if (!o.island) Object.assign(o, migratePoint(g.islands, o.x, o.z));
  if (g.loc === undefined) g.loc = { ...DEFAULT_LOC };
  g.weather ??= null;
  g.rainAt ??= 0;
  g.wishes ??= [];
  g.memos ??= [];
  g.newsRead ??= {};
  g.homeMemories ??= [];
  // the mysteries were redesigned (in-garden steps): older progress starts over
  if (g.mysteries && g.mysteries.version !== MYSTERIES_VERSION) g.mysteries = emptyMysteries();
  g.stories = normalizeStories(g.stories);
  g.exploration = normalizeExploration(g.exploration);
  g.messageStyles = normalizeMessageStyles(g.messageStyles);
  g.chalk ??= null;
  g.chalkRevision ??= 0;
  g.warehouse ??= emptyWarehouse();
  g.warehouse.stock ??= {};
  g.farm ??= emptyFarm();
  normalizeIndustry(g);
  normalizeWarehouse(g.warehouse);
  settleDeliveries(g.warehouse, now);
  normalizeLighthouse(g, now);
  normalizeFreight(g);
  normalizeRailway(g, now);
  normalizeResourceIsland(g, now);
  normalizeVolcanoIsland(g, now);
  normalizeSnowIsland(g, now);
  normalizeAirport(g);
  normalizeTropicalIsland(g, now);
  repairMovedTransportPlacements(g);
  repairIsletPlacements(g);
  for (const f of g.fish) if (!g.album.fishKinds.includes(f.kind)) g.album.fishKinds.push(f.kind);
  for (const kind of builtAmenities(g)) {
    const record = g.expansion.built.find(b => b.project === AMENITIES[kind].project)!;
    if (!record.amenityLayout && !amenityOccupied(g, kind)) record.amenityLayout = 2;
  }
  placeStarterDecor(g); // after decor, trees, pet and landscape are in shape
  return g;
}

export function join(g: Garden, who: { id: string; nick: string }, now: number) {
  if (g.members.some((m) => m.id === who.id)) return;
  if (g.members.length >= 2) throw new GardenError('这个花园已经有两个人了');
  g.members.push({ id: who.id, nick: who.nick.slice(0, 12) || 'TA', joinedAt: now, lastSeen: now });
  pushLog(g, { by: who.id, kind: 'join', at: now });
}

// ---------- growth ----------
/** Growth accrues only while the soil is wet, at the plant's current rate. */
export function advance(p: Plant, now: number) {
  if (now <= p.updatedAt) return;
  const wetEnd = Math.min(now, p.wateredUntil);
  if (wetEnd > p.updatedAt) p.growth += ((wetEnd - p.updatedAt) / HOUR) * (p.rate ?? 1);
  p.updatedAt = now;
}
export function growthAt(p: Plant, now: number) {
  const wetEnd = Math.min(now, p.wateredUntil);
  return p.growth + (Math.max(0, wetEnd - p.updatedAt) / HOUR) * (p.rate ?? 1);
}

export type Stage = 0 | 1 | 2 | 3 | 4; // seed, sprout, leafy, bud, bloom
export const STAGE_NAMES = ['种子', '发芽', '长叶', '花苞', '开花'];
const CROP_STAGE_NAMES = ['种子', '发芽', '长叶', '快熟了', '成熟'];
export const stageName = (species: string, stage: number) => (cropOf(species) ? CROP_STAGE_NAMES : STAGE_NAMES)[stage];
/** Where each stage starts (fraction of the bloom time). A bloom takes 3 waterings and each one moves the plant
 *  into the next look: 1st sprouts it, 2nd grows the leafy stem, 3rd brings the bud and then the flower. */
export const STAGE_AT = [0, 0.05, 0.3, 0.62, 1] as const;
export function progress(p: Plant, now: number) {
  const t = Math.min(1, growthAt(p, now) / speciesOf(p.species).hours);
  const stage: Stage = t >= 1 ? 4 : t >= STAGE_AT[3] ? 3 : t >= STAGE_AT[2] ? 2 : t >= STAGE_AT[1] ? 1 : 0;
  return { t, stage };
}
export const isWet = (p: Plant, now: number) => p.wateredUntil > now;
export const isThirsty = (p: Plant, now: number) => now - p.wateredUntil > 2 * HOUR;
/** Is watering rain falling on the garden now? Weather older than an hour no longer counts. */
export const raining = (g: Pick<Garden, 'weather'>, now: number) =>
  !!g.weather && isWateringRain(g.weather.kind) && now - g.weather.at < HOUR;
/** Should `who` be nudged to water this plant? Still growing and dry, and not out in the rain (#68);
 *  a starlight only asks its own gardener (rain and the partner can't water it). */
export const needsWaterFrom = (p: Plant, who: string, now: number, rain = false) =>
  progress(p, now).stage < 4 && !isWet(p, now) && (p.species === 'starlight' ? p.plantedBy === who : !rain);
export const fishHungry = (g: Garden, now: number) => now > g.fedUntil;
/** Fish feeds left for this member today (one each per local day). */
export const fishFeedsLeft = (g: Garden, who: string, now: number) => FISH_FEEDS_PER_DAY - todayCount(g.fishFed, who, dayOf(g, now));
/** Should this member be nudged to feed? Only once the fish are hungry, and never once you have fed today. */
export const fishFeedNeed = (g: Garden, who: string, now: number) =>
  g.fish.length > 0 && fishHungry(g, now) && fishFeedsLeft(g, who, now) > 0;
export const plotOpen = (g: Garden, i: number) => i < MAIN_PLOTS || g.isletOpen;
export const problemsAt = (g: Garden, plot: number) => g.problems.filter((p) => p.target === plot || (p.target === ALL && plot >= 0));

/** Recomputes a plant's growth rate from the problems on it (settling growth up to `now` first). */
function rerate(g: Garden, i: number, now: number) {
  const p = g.plots[i];
  if (!p) return;
  advance(p, now);
  let r = 1;
  for (const pr of problemsAt(g, i)) r = Math.min(r, PROBLEMS[pr.kind].rate);
  p.rate = r;
}
const rerateAll = (g: Garden, now: number) => g.plots.forEach((_, i) => rerate(g, i, now));

/** Marks newly bloomed plants and counts them in the album. */
export function settle(g: Garden, now: number) {
  g.plots.forEach((p) => {
    if (!p || p.bloomed) return;
    if (growthAt(p, now) >= speciesOf(p.species).hours) {
      p.bloomed = true;
      g.album.bloomed[p.species] = (g.album.bloomed[p.species] ?? 0) + 1;
      if (p.species === 'starlight') starlightBloomed(g, p.plantedBy, now);
    }
  });
}

// ---------- random events ----------
function rngFor(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const localHour = (g: Garden, t: number) => ((((t + g.tz * 60_000) / HOUR) % 24) + 24) % 24;
export const dayOf = (g: Garden, t: number) => Math.floor((t + g.tz * 60_000) / (24 * HOUR));
const localMonth = (g: Garden, t: number) => new Date(t + g.tz * 60_000).getUTCMonth() + 1;

/** Rolls the events for every 6-hour window that has passed. Deterministic per garden and window. */
export function tick(g: Garden, now: number) {
  advanceFreight(g, now);
  let n = 0;
  // Long absence: only the last few days of windows are rolled (no avalanche of problems).
  if (now - g.lastTick > 12 * WINDOW) g.lastTick = now - 12 * WINDOW - ((now - g.lastTick) % WINDOW);
  while (g.lastTick + WINDOW <= now && n < 16) {
    const t = g.lastTick + WINDOW;
    settleBirds(g, t);
    settle(g, t);
    roll(g, t);
    g.lastTick = t;
    n++;
  }
  settleBirds(g, now);
  g.happenings = g.happenings.filter((h) => h.until > now - 3 * 24 * HOUR).slice(-30);
  settle(g, now);
  settlePet(g, now);
  for (let built = settleExpansion(g, now); built; built = settleExpansion(g, now)) pushLog(g, { by: built.by[0] ?? '', kind: 'build', at: built.at, what: built.project });
  settleFarm(g, now);
  advanceFreight(g, now);
  settleAirport(g, now);
  settleHarborOrders(g, now);
}

/** One deadline per bird. No client position/animation can remove a plant or grant a story fact. */
export function settleBirds(g: Garden, now: number) {
  const remove = new Set<string>();
  for (const bird of g.problems.filter((p) => p.kind === 'bird')) {
    const plant = g.plots[bird.target];
    const guarded = birdGuard(g, now), scarecrow = g.decor.some((d) => d.kind === 'scarecrow');
    const stale = !plant || plant.plantedAt > bird.at || plant.cut || plant.species === 'starlight' || progress(plant, now).stage > 1;
    if (guarded || scarecrow || stale) {
      remove.add(bird.id);
      if (guarded) g.happenings.push({ id: `chase:${bird.id}`, kind: 'chase', at: now, until: now + 4 * HOUR, claimedBy: [], what: 'bird', plot: bird.target, guard: guarded });
    } else if (now >= bird.at + BIRD_FEED_HOURS * HOUR) {
      g.plots[bird.target] = null;
      remove.add(bird.id);
      (g.seedLosses ??= []).push({ id: `eaten:${bird.id}`, at: bird.at + BIRD_FEED_HOURS * HOUR, plot: bird.target });
      g.seedLosses = g.seedLosses.slice(-20);
    }
  }
  g.problems = g.problems.filter((p) => !remove.has(p.id));
  for (const p of g.problems.filter((p) => p.target >= 0)) if (!g.plots[p.target] && p.kind !== 'weeds') remove.add(p.id);
  g.problems = g.problems.filter((p) => !remove.has(p.id));
  rerateAll(g, now);
}

function roll(g: Garden, t: number) {
  const r = rngFor((g.createdAt % 2147483647) ^ Math.floor(t / WINDOW) * 2654435761);
  const hour = localHour(g, t), night = hour >= 20 || hour < 6, month = localMonth(g, t);
  const cold = [11, 12, 1, 2, 3].includes(month) || (month === 10 && r() < 0.5);
  const planted = g.plots.map((p, i) => ({ p, i })).filter((x) => x.p) as { p: Plant; i: number }[];
  const free = (i: number) => !g.problems.some((pr) => pr.target === i);
  const stage = (p: Plant) => progress(p, t).stage;
  const id = `${t.toString(36)}`;
  const addProblem = (kind: ProblemKind, target: number) => {
    if (g.problems.length >= 4) return;
    g.problems.push({ id: `${kind}-${id}`, kind, target, at: t });
    if (target === ALL) rerateAll(g, t); else if (target >= 0) rerate(g, target, t);
  };
  const addHappening = (kind: HappeningKind, hours: number, what?: string, plot?: number) => g.happenings.push({ id: `${kind}-${id}`, kind, at: t, until: t + hours * HOUR, claimedBy: [], ...(what ? { what } : {}), ...(plot !== undefined && plot >= 0 ? { plot } : {}) });
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const roll1 = r();
  const real = !!g.loc; // with real weather on, rain/storms/heat come from Buienradar instead of the dice

  // the dog (when fed) chases off any critter that got in while it was hungry
  if (petGuards(g, t)) {
    const caught = g.problems.filter((p) => CRITTERS.includes(p.kind));
    if (caught.length) {
      g.problems = g.problems.filter((p) => !caught.includes(p));
      for (const c of caught) if (c.target >= 0) rerate(g, c.target, t);
      // the dog runs to where they were (over the bridge for the islet beds)
      const far = caught.find((c) => c.target >= MAIN_PLOTS) ?? caught[0];
      addHappening('chase', 4, far.kind, far.target);
    }
  }

  if (roll1 < 0.22) {
    // something to take care of
    const opts: [number, () => void][] = [];
    // flowers grow in hours, so pests go for anything with leaves, blooms included
    const growing = planted.filter((x) => stage(x.p) >= 1 && free(x.i));
    const leafy = planted.filter((x) => stage(x.p) >= 2 && free(x.i));
    if (growing.length) opts.push([3, () => addProblem('aphids', pick(growing).i)]);
    const weedable = g.plots.map((_, i) => i).filter((i) => plotOpen(g, i) && free(i));
    if (weedable.length) opts.push([2, () => addProblem('weeds', pick(weedable))]);
    if (night && growing.length) opts.push([2, () => addProblem('snail', pick(growing).i)]);
    if (leafy.length) opts.push([1, () => addProblem('mildew', pick(leafy).i)]);
    const seeds = planted.filter((x) => x.p.species !== 'starlight' && !x.p.cut && stage(x.p) <= 1 && free(x.i));
    const guard = birdGuard(g, t);
    const critter = (kind: ProblemKind, i: number) => {
      // a fed dog chases the animal off before it does any harm
      if (guard) { addHappening('chase', 4, kind, i); g.happenings[g.happenings.length - 1].guard = guard; } else addProblem(kind, i);
    };
    if (seeds.length && !g.decor.some((d) => d.kind === 'scarecrow')) opts.push([3, () => critter('bird', pick(seeds).i)]);
    if (leafy.length || growing.length) opts.push([2, () => critter('rabbit', pick(leafy.length ? leafy : growing).i)]);
    if (seeds.length) opts.push([1, () => critter('squirrel', pick(seeds).i)]);
    const freezing = g.weather && g.weather.at > t - 12 * HOUR ? (g.weather.temp ?? 5) <= 1 : cold;
    if (night && freezing && growing.length && !g.problems.some((p) => p.kind === 'frost')) opts.push([1, () => addProblem('frost', ALL)]);
    if (g.fish.length && !g.problems.some((p) => p.target === POND)) {
      opts.push([2, () => addProblem('dirty', POND)]);
      if (!night) opts.push([1, () => addProblem('algae', POND)]);
    }
    if (!real && !night && g.droughtUntil < t) opts.push([1, () => { g.droughtUntil = t + 48 * HOUR; addHappening('drought', 48); }]);
    if (!real) opts.push([1, () => {
      addHappening('storm', 6);
      waterAll(g, t);
      const tall = planted.filter((x) => stage(x.p) >= 2 && free(x.i));
      if (tall.length) addProblem('fallen', pick(tall).i);
    }]);
    pickWeighted(r, opts)?.();
  } else if (roll1 < 0.46) {
    // something nice
    const opts: [number, () => void][] = [];
    const budding = planted.filter((x) => stage(x.p) >= 2 && stage(x.p) < 4);
    if (!night && budding.length) opts.push([2, () => {
      addHappening('bees', 4);
      for (const x of budding.slice(0, 3)) { advance(x.p, t); x.p.growth += 12; }
    }]);
    if (!night) opts.push([1, () => { addHappening('rainbow', 3); }]);
    if (night) opts.push([3, () => addHappening('fireflies', 6)]);
    if (!real) opts.push([2, () => { addHappening('rain', 3); waterAll(g, t); }]);
    if (g.pet && g.pet.affection >= 40 && !night) opts.push([1, () => addHappening('dig', 12)]);
    if (!night && [3, 4, 9, 10, 11].includes(month)) opts.push([1, () => addHappening('migrants', 6)]);
    pickWeighted(r, opts)?.();
  }
}

function pickWeighted(r: () => number, opts: [number, () => void][]) {
  const total = opts.reduce((s, o) => s + o[0], 0);
  let x = r() * total;
  for (const [w, f] of opts) { if ((x -= w) < 0) return f; }
  return null;
}

/** Rain resets every eligible plant to one watering from now, even while its soil is wet. */
function waterAll(g: Garden, now: number) {
  for (const p of g.plots) {
    if (!p || p.species === 'starlight') continue; // starlight only drinks from its gardener's can
    advance(p, now);
    p.wateredUntil = now + waterHours(p) * HOUR;
  }
}

// ---------- daily surprise ----------
export interface Gift { petals: number; decor?: DecorKind; text: string; materials?: Stock }
const GIFT_LINES = ['花园里捡到一个小布袋', '门口放着一个系着丝带的小盒子', '信箱里多了一个信封', '树下有一个小包裹', '风吹来一个小纸包'];
/** Today's surprise for `who`: deterministic per person and day, so the preview matches the server. */
export function dailyGift(g: Garden, who: string, day: number): Gift {
  let h = 2166136261;
  for (const ch of who) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = rngFor((h ^ Math.imul(day, 2654435761) ^ (g.createdAt % 2147483647)) >>> 0);
  const line = GIFT_LINES[Math.floor(r() * GIFT_LINES.length)];
  const x = r();
  // a little wood or stone for building, from its own dice so the petals and decorations stay as they were
  const rm = rngFor((h ^ Math.imul(day, 2246822519) ^ 0x5bd1e995) >>> 0);
  const materials: Stock = { wood: 1, stone: 1 };
  if (rm() < 0.5) { const k = rm() < 0.55 ? 'wood' : 'stone'; materials[k] = materials[k]! + 1; }
  const extra = `，还有 ${stockText(materials)}`;
  if (x < 0.2) {
    const cheap = SHOP_DECOR.filter((d) => d.price <= 25);
    const d = cheap[Math.floor(r() * cheap.length)];
    return { petals: 3, decor: d.kind, materials, text: `${line}，里面是一个${d.name}和 3 片花瓣${extra}` };
  }
  const petals = x > 0.95 ? 30 : 5 + Math.floor(r() * 11);
  return { petals, materials, text: `${line}，里面有 ${petals} 片花瓣${petals >= 30 ? '，大丰收！' : ''}${extra}` };
}
export const giftReady = (g: Garden, who: string, now: number) => g.daily[who] !== dayOf(g, now);

// ---------- actions ----------
function pushLog(g: Garden, e: LogEntry) {
  g.log.push(e);
  if (g.log.length > 100) g.log.splice(0, g.log.length - 100);
}
const checkPlot = (g: Garden, i: number) => {
  if (!Number.isInteger(i) || i < 0 || i >= PLOTS) throw new GardenError('没有这块地');
  if (!plotOpen(g, i)) throw new GardenError('这块地还没开垦');
};
const spend = (g: Garden, n: number) => {
  if (g.petals < n) throw new GardenError(`花瓣不够（还差 ${n - g.petals}）`);
  g.petals -= n;
};

/** The chalkboard stands on the porch, left of the door (same deck as the coffee table). */
export const BOARD_AT: [number, number] = cottagePoint(-0.72, 1.98);
const bedPoint = cottagePoint(-1.4, 3.55), bowlPoint = cottagePoint(-2.15, 3.0);
export const DEFAULT_PET_BED = { island: HOME, x: bedPoint[0], z: bedPoint[1] };
export const PET_BOWL = { x: bowlPoint[0], z: bowlPoint[1] };
/** Where the dog waits for you at commute times: the grass right in front of the door, looking out. */
const doorPoint = cottagePoint(-0.35, 3.45), doorOut = cottagePoint(-0.35, 6); // beside the stepping stone, not on it
export const PET_DOOR = { x: doorPoint[0], z: doorPoint[1], outX: doorOut[0], outZ: doorOut[1] };
// The same things where they stand now: they keep to the porch when the finished Lv3 cottage moves.
type Yard = CottageYard;
export const boardAt = (g: Yard): [number, number] => { const s = cottageShift(g); return [BOARD_AT[0] + s.x, BOARD_AT[1] + s.z]; };
export const petBowlAt = (g: Yard) => { const s = cottageShift(g); return { x: PET_BOWL.x + s.x, z: PET_BOWL.z + s.z }; };
export const defaultPetBed = (g: Yard) => { const s = cottageShift(g); return { island: HOME, x: DEFAULT_PET_BED.x + s.x, z: DEFAULT_PET_BED.z + s.z }; };
export const petDoorAt = (g: Yard) => {
  const s = cottageShift(g);
  return { x: PET_DOOR.x + s.x, z: PET_DOOR.z + s.z, outX: PET_DOOR.outX + s.x, outZ: PET_DOOR.outZ + s.z };
};

// A relocated building covers native scenery without marking it harvested in the save.
const manorPlotScenery = Object.fromEntries((Object.keys(AMENITIES) as Amenity[]).map(kind => {
  const plot = AMENITIES[kind];
  return [kind, LANDSCAPE.filter(o => o.island === HOME && Math.hypot(o.x - plot.x, o.z - plot.z) < plot.radius + o.radius).map(o => o.id)];
})) as Record<Amenity, string[]>;
export function hiddenManorScenery(g: Pick<Garden, 'expansion'>) {
  return builtAmenities(g).flatMap(kind => amenityPlot(g, kind) === AMENITIES[kind] ? manorPlotScenery[kind] : []);
}

export interface LandscapeState { cleared?: readonly string[] }
export const originalPresent = (g: LandscapeState, id: string) => !g.cleared?.includes(id);
export function spotAvailable(g: LandscapeState, spot: string) {
  const id = LANDSCAPE_SPOTS.get(spot as NonNullable<LandscapeItem['spot']>);
  return !id || originalPresent(g, id);
}
/** What the cleanup card shows: the original piece, or one that grew back (with its current size), or nothing. */
export function landscapeCleanup(g: Garden, item: LandscapeItem, now: number) {
  if (originalPresent(g, item.id)) return { regrown: 0, petals: item.reward, materials: landscapeMaterials(item), reason: landscapeClearReason(g, item) };
  const scale = regrown(g, now).get(item.id) ?? 0;
  const r = scale ? regrowReward(item, scale) : { petals: 0, materials: {} };
  return { regrown: scale, ...r, reason: scale ? null : '这里已经整理过了' };
}
/** Native trees block the lawn while they are really standing there. */
const treeStanding = (g: LandscapeState & Partial<Pick<Garden, 'expansion'>>, id: string) =>
  originalPresent(g, id) && !(g.expansion && hiddenManorScenery({ expansion: g.expansion }).includes(id));
export function landscapeClearReason(g: Garden, item: LandscapeItem): string | null {
  if (!originalPresent(g, item.id) || hiddenManorScenery(g).includes(item.id)) return '这里已经整理过了';
  if (item.minHomeLevel && !homeDone(g, 'home_land')) return '这片地皮还没有扩建';
  // scenery on a satellite island can be tidied once that island exists
  if (item.island !== HOME && item.island !== FLOWER_ISLET && !(g.islands ?? []).some((i) => i.id === item.island)) return '这座岛还没有建好';
  if (item.spot && g.notes.some((n) => n.spot === item.spot && !n.foundAt)) return '这里还有没找到的纸条，找到以后再来整理吧';
  return null;
}

// ---------- islands, bridges and where the dog can go (see islands.ts) ----------
type NavState = Pick<Garden, 'decor' | 'trees'> & Partial<Pick<Garden, 'islands' | 'expansion' | 'pet'>> & LandscapeState;
const islandsOf = (g: Partial<Pick<Garden, 'islands' | 'expansion'>>) => g.islands && g.expansion ? shownIslands(g as Garden) : g.islands ?? DEFAULT_ISLANDS;
const pondLevelOf = (g: Partial<Pick<Garden, 'islands' | 'expansion' | 'decor' | 'trees' | 'pet'>>) => g.islands && g.expansion ? homePondShape({ ...g, islands: g.islands, expansion: g.expansion }) : 1;
const pondPlacementLevelOf = (g: Partial<Pick<Garden, 'expansion'>>) => activeSites(g.expansion).some(site => site.project === 'home_pond') ? 2
  : g.expansion && (homeDone({ expansion: g.expansion }, 'home_landscape') || activeSites(g.expansion).some(site => site.project === 'home_landscape')) ? 3
  : g.expansion && homeDone({ expansion: g.expansion }, 'home_pond') ? 2 : 1;
const DEFAULT_ISLANDS = defaultIslands();
const BRIDGE = LINKS.find((l) => l.id === 'home-islet')!;
/** The first rope bridge's ends in world space (x, deck y, z) and its sag; kept for older callers. */
export const BRIDGE_A = [linkEnds(BRIDGE).a.x, linkEnds(BRIDGE).a.y, linkEnds(BRIDGE).a.z] as const;
export const BRIDGE_B = [linkEnds(BRIDGE).b.x, linkEnds(BRIDGE).b.y, linkEnds(BRIDGE).b.z] as const;
export const BRIDGE_SAG = BRIDGE.sag;
export const ISLET_AT = ISLAND_DESIGN[FLOWER_ISLET].at;
/** On a link's deck: runs a little past the far end so the deck meets the island's grass. */
const DECK_END = 1.1, DECK_HALF_WIDTH = 0.2;
function deckStart(link: Link) {
  // The farm bridge meets a grass shoulder outside the regular home ellipse.
  if (link.raisedLanding) return -BRIDGE_LANDING_LENGTH / bridgeLanding(link).length;
  if (link.id !== 'home-farm') return -.02;
  const { a, b } = linkEnds(link);
  return -.70 / Math.hypot(b.x - a.x, b.z - a.z);
}
const onDeck = (l: Link, x: number, z: number) => {
  const b = alongLink(l, x, z);
  return b.t >= deckStart(l) && b.t <= DECK_END && b.d < DECK_HALF_WIDTH;
};
const onAnyBridge = (islands: Island[], x: number, z: number) => linksFor(islands, 'bridge').some((l) => onDeck(l, x, z));
/** Grass the dog can stand on, in island terms: inside the walkable outline minus fixed structures on it. */
function onGrass(island: Island, x: number, z: number, beds: { hx: number; hz: number } = ISLET_BEDS) {
  if (!insideIsland(island, x, z)) return false;
  if (island.theme === 'flower-islet') { const l = toLocal(island, x, z); return !(Math.abs(l.x) < beds.hx && Math.abs(l.z) < beds.hz); }
  if (island.theme === 'garden-islet') { const l = toLocal(island, x, z); return !GARDEN_PROPS.some(p => Math.hypot(l.x - p.x, l.z - p.z) < p.r); }
  if (island.theme === 'farm') { // around the coop, pen and barn that are built so far
    const l = toLocal(island, x, z);
    if (island.level >= 1 && inCreek(l.x, l.z)) return false; // the dog crosses the creek on the plank bridge
    return !FARM_BUILDINGS.some((b) => island.level >= b.level && Math.abs(l.x - b.x) < b.hx + 0.15 && Math.abs(l.z - b.z) < b.hz + 0.15);
  }
  return true;
}
const GARDEN_PROPS = Object.values(GARDEN_ISLET_PROPS);
const isletBeds = (g: CottageYard) => lv3Finished(g) ? ISLET_BEDS_LV3 : ISLET_BEDS;
const satellites = (islands: Island[]) => islands.filter((i) => i.id !== HOME);
/** The flower islet's grass (outside its beds). */
export const onIslet = (x: number, z: number) => onGrass(DEFAULT_ISLANDS.find((i) => i.id === FLOWER_ISLET)!, x, z);
/** Ground height where the dog (or a ball) stands: an island's grass or a bridge deck (main island = 0). */
export function petGround(x: number, z: number, islands: Island[] = DEFAULT_ISLANDS) {
  for (const i of satellites(islands)) if (onGrass(i, x, z)) return i.at.y;
  for (const l of linksFor(islands, 'bridge')) {
    const b = alongLink(l, x, z), far = linkEnds(l).b.y - l.b.y;
    if (b.t > 1 && b.t <= 1.1 && b.d < 0.3) return far;
    if (b.d < .3 && l.raisedLanding && b.t <= .02) {
      const distance = b.t * bridgeLanding(l).length;
      if (distance > -BRIDGE_LANDING_LENGTH) {
        const progress = Math.min(1, 1 + distance / BRIDGE_LANDING_LENGTH);
        return (linkDeckY(l, 0) + BRIDGE_BOARD_HEIGHT) * progress;
      }
    }
    if (b.t > .02 && b.t <= 1 && b.d < .3) return linkDeckY(l, b.t) + BRIDGE_BOARD_HEIGHT;
  }
  return 0;
}
/** Bridge waypoints, so routes to another island can find the narrow deck. */
export const bridgePaths = (islands: Island[] = DEFAULT_ISLANDS) => linksFor(islands, 'bridge').flatMap((l) => linkPath(l));
export const BRIDGE_PATH = bridgePaths();
/** Points on a satellite island's grass ring (for roaming there and chasing critters off its beds). */
export function islandRing(island: IslandId | Island, n = 10, r?: number) {
  // On the widened islet the beds reach further out, so the ring runs between them and the rim.
  r ??= typeof island !== 'string' && island.theme === 'flower-islet' && isletScale(island.terrainLevel) > 1 ? ISLET_WIDE_RING : 1.3;
  const radius = r;
  const at = typeof island === 'string' ? manorIslandPose(island).at : island.at;
  return Array.from({ length: n }, (_, i) => ({ x: at.x + Math.cos(i * 2 * Math.PI / n) * radius, z: at.z + Math.sin(i * 2 * Math.PI / n) * radius }));
}
export const ISLET_WIDE_RING = 2.91;
export const ISLET_RING = islandRing(FLOWER_ISLET);

function cottageFootprint(g: CottageYard & Partial<Pick<Garden, 'expansion'>>): typeof COTTAGE_AT & { left?: number } {
  if (!g.expansion || !homeDone({ expansion: g.expansion }, 'home_cottage')) return COTTAGE_AT;
  return cottageCanWiden(g) ? COTTAGE_WIDE_FOOTPRINT : COTTAGE_UPGRADE_FOOTPRINT;
}

/**
 * Everything the walking rules derive from one unchanging state. A route search asks thousands of questions about
 * the same garden, so it works these out once. Never keep one across changes to the garden.
 */
function petContext(g: NavState) {
  const lazy = <T>(make: () => T) => { let value: T | undefined; return () => value ??= make(); };
  const islands = islandsOf(g), shift = cottageShift(g), finished = lv3Finished(g);
  return {
    g, islands, shift, finished, terrain: terrainOf(g), beds: isletBeds(g), bridges: linksFor(islands, 'bridge'),
    board: [BOARD_AT[0] + shift.x, BOARD_AT[1] + shift.z] as const,
    footprint: lazy(() => cottageFootprint(g)), pond: lazy(() => pondLevelOf(g)),
    candidates: groundCandidates(g), props: lazy(() => manorGroundProps(g)),
    guest: lazy(() => secondaryCottageVisible(g)), covered: lazy(() => new Set(g.expansion ? hiddenManorScenery({ expansion: g.expansion }) : [])),
  };
}
type PetContext = ReturnType<typeof petContext>;
/** The walking rules for a garden that stays the same while they are used (one route search). */
export function petRules(g: NavState) {
  const c = petContext(g);
  return { walkable: (x: number, z: number) => walkableIn(c, x, z), pathClear: (a: PathPoint, b: PathPoint) => pathClearIn(c, a, b) };
}

/** Shared by placement validation and the dog's navigation. */
export const petWalkable = (g: NavState, x: number, z: number) => Number.isFinite(x) && Number.isFinite(z) && walkableIn(petContext(g), x, z);
function walkableIn(c: PetContext, x: number, z: number) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const { g, islands, shift, board } = c;
  if (c.bridges.some(l => onDeck(l, x, z)) || satellites(islands).some((i) => onGrass(i, x, z, c.beds))) {
    const tree = isletTree(g);
    if (originalPresent(g, 'native-tree:islet') && Math.hypot(x - tree.x, z - tree.z) < 0.4) return false;
    return !g.decor.some((d) => Math.hypot(x - wxz(d, c.terrain).x, z - wxz(d, c.terrain).z) < petDecorRadius(d.kind));
  }
  if (!insideIsland(HOME_ISLAND(islands), x, z)) return false;
  if (!c.finished && Math.abs(x) < 3.12 && Math.abs(z - 0.7) < 3.12) return false;
  if (!amenityClear(g, x, z, .1)) return false;
  const onProp = (p: GroundProp) => groundPropDistance(p, x, z) < p.radius;
  if (c.candidates.some(onProp) && c.props().some(onProp)) return false;
  if (inCottage(x - shift.x, z - shift.z, 0.05, c.footprint()) || (inSecondaryCottage(x, z, .05) && c.guest())) return false;
  if (Math.hypot(x - board[0], z - board[1]) < 0.75) return false;
  if (Math.hypot(x - 5.2, z + 3.5) < 0.8 && nativeStands(c, 'native-tree:large')) return false;
  if (Math.hypot(x - 6.6, z + 1.2) < 0.6 && nativeStands(c, 'native-tree:small')) return false;
  if (inPond(x, z, c.pond(), .3)) return false;
  if (g.decor.some((d) => Math.hypot(x - wxz(d, c.terrain).x, z - wxz(d, c.terrain).z) < petDecorRadius(d.kind))) return false;
  if (g.trees.some((t) => Math.hypot(x - wxz(t, c.terrain).x, z - wxz(t, c.terrain).z) < 0.75)) return false;
  return true;
}
const HOME_ISLAND = (islands: Island[]) => islands.find((i) => i.id === HOME)!;
const isletTree = (g: NavState) => landscapePosition(landscapeItem('native-tree:islet')!, 1, terrainOf(g));

function rectangleSpan(ax: number, az: number, bx: number, bz: number, xmin: number, xmax: number, zmin: number, zmax: number): [number, number] | null {
  let lo = 0, hi = 1;
  for (const [start, delta, min, max] of [[ax, bx - ax, xmin, xmax], [az, bz - az, zmin, zmax]]) {
    if (Math.abs(delta) < 1e-10) {
      if (start <= min || start >= max) return null;
      continue;
    }
    const u = (min - start) / delta, v = (max - start) / delta;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  return lo < hi ? [lo, hi] : null;
}

type PathPoint = { x: number; z: number };
function petTerrainClear(islands: Island[], a: PathPoint, b: PathPoint) {
  if (islands.some(i => insideIsland(i, a.x, a.z) && insideIsland(i, b.x, b.z))) return true;
  const spans = islands.map(i => islandWalkableSpan(i, a, b));
  for (const link of linksFor(islands, 'bridge')) {
    const start = alongLink(link, a.x, a.z), end = alongLink(link, b.x, b.z);
    spans.push(rectangleSpan(start.t, start.side, end.t, end.side, deckStart(link), DECK_END, -DECK_HALF_WIDTH, DECK_HALF_WIDTH));
  }
  // An island and deck must cover the segment continuously. Sampling can miss a
  // small gap at a bridgehead and send a slow-moving dog right up to the edge.
  let covered = 0;
  for (const [start, end] of spans.filter(span => span !== null).sort((a, b) => a[0] - b[0])) {
    if (start > covered + 1e-9) return false;
    covered = Math.max(covered, end);
    if (covered >= 1 - 1e-9) return true;
  }
  return false;
}

const nativeStands = (c: PetContext, id: string) => originalPresent(c.g, id) && !c.covered().has(id);
/** Check the whole segment, so a short corner crossing cannot slip between samples. */
export const petPathClear = (g: NavState, a: PathPoint, b: PathPoint): boolean => pathClearIn(petContext(g), a, b);
function pathClearIn(c: PetContext, a: PathPoint, b: PathPoint): boolean {
  if (!walkableIn(c, a.x, a.z) || !walkableIn(c, b.x, b.z)) return false;
  const { g, islands, shift, board, beds } = c;
  if (!petTerrainClear(islands, a, b)) return false;
  const circle = (cx:number,cz:number,rx:number,rz=rx) => {
    const x=(a.x-cx)/rx,z=(a.z-cz)/rz,dx=(b.x-a.x)/rx,dz=(b.z-a.z)/rz;
    const t=Math.max(0,Math.min(1,-(x*dx+z*dz)/(dx*dx+dz*dz || 1)));
    return (x+t*dx)**2+(z+t*dz)**2<1;
  };
  const rectangle = (ax: number, az: number, bx: number, bz: number, xmin: number, xmax: number, zmin: number, zmax: number) =>
    rectangleSpan(ax, az, bx, bz, xmin + 1e-8, xmax - 1e-8, zmin + 1e-8, zmax - 1e-8) !== null;
  const guest = SECONDARY_COTTAGE;
  if(c.guest() && rectangle(a.x,a.z,b.x,b.z,guest.x-guest.halfW-.05,guest.x+guest.halfW+.05,guest.z-guest.halfD-.05,guest.z+guest.halfD+.05))return false;
  if(!c.finished && rectangle(a.x,a.z,b.x,b.z,-3.12,3.12,.7-3.12,.7+3.12))return false;
  // Two segments touch where an end of one is nearest the other, unless they cross.
  const segmentNear = (x: number, z: number, x2: number, z2: number, r: number) => {
    const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
    return circle(x, z, r) || circle(x2, z2, r)
      || (side(a.x, a.z, b.x, b.z, x, z) !== side(a.x, a.z, b.x, b.z, x2, z2) && side(x, z, x2, z2, a.x, a.z) !== side(x, z, x2, z2, b.x, b.z));
  };
  const crosses = (p: GroundProp) => p.kind === 'fence' ? segmentNear(p.x, p.z, p.x2, p.z2, p.radius) : circle(p.x, p.z, p.radius);
  if (c.candidates.some(crosses) && c.props().some(crosses)) return false;
  for (const i of islands) if (i.theme === 'farm') {
    const la = toLocal(i, a.x, a.z), lb = toLocal(i, b.x, b.z);
    if (FARM_BUILDINGS.some(f => i.level >= f.level
      && rectangle(la.x, la.z, lb.x, lb.z, f.x - f.hx - .15, f.x + f.hx + .15, f.z - f.hz - .15, f.z + f.hz + .15))) return false;
  }
  for (const i of islands) if (i.theme === 'garden-islet') for (const p of GARDEN_PROPS) {
    const at = toWorld(i, p.x, p.z);
    if (circle(at.x, at.z, p.r)) return false;
  }
  // each flower islet's beds and the old islet tree, exactly (sampling alone can clip a corner and strand the dog there)
  for (const i of islands) if (i.theme === 'flower-islet') {
    const la = toLocal(i, a.x, a.z), lb = toLocal(i, b.x, b.z);
    if(rectangle(la.x,la.z,lb.x,lb.z,-beds.hx,beds.hx,-beds.hz,beds.hz))return false;
  }
  const tree = isletTree(g);
  if (originalPresent(g, 'native-tree:islet') && circle(tree.x, tree.z, .4)) return false;
  const cottage = c.footprint();
  const cos = Math.cos(cottage.rot), sin = Math.sin(cottage.rot);
  const local = (p: PathPoint) => [(p.x - shift.x - cottage.x) * cos - (p.z - shift.z - cottage.z) * sin, (p.x - shift.x - cottage.x) * sin + (p.z - shift.z - cottage.z) * cos];
  const aa = local(a), bb = local(b);
  if (rectangle(aa[0], aa[1], bb[0], bb[1], -(cottage.left ?? cottage.halfW) - .05, cottage.halfW + .05, cottage.back - .05, cottage.front + .05)) return false;
  if (builtAmenities(g).some(kind => {
    const plot = amenityPlot(g, kind);
    return circle(plot.x, plot.z, plot.radius + .1);
  })) return false;
  if(circle(board[0],board[1],.75))return false;
  const pondShape = c.pond();
  const pondSamples = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.06);
  for(let k=0;k<=pondSamples;k++) if(inPond(a.x+(b.x-a.x)*k/(pondSamples||1),a.z+(b.z-a.z)*k/(pondSamples||1),pondShape,.3))return false;
  if(circle(5.2,-3.5,.8) && nativeStands(c, 'native-tree:large'))return false;
  if(circle(6.6,-1.2,.6) && nativeStands(c, 'native-tree:small'))return false;
  if(g.decor.some(d=>circle(wxz(d, c.terrain).x,wxz(d, c.terrain).z,petDecorRadius(d.kind))) || g.trees.some(t=>circle(wxz(t, c.terrain).x,wxz(t, c.terrain).z,.75)))return false;
  return true;
}
/** Smallest distance between two decorations. Crafted pieces with a real footprint keep theirs clear. */
export const decorGap = (a: string, b: string) => WIDE_CRAFTS.has(a) || WIDE_CRAFTS.has(b) ? (WIDE_CRAFTS.has(a) && WIDE_CRAFTS.has(b) ? 1.6 : 1.2) : 0.7;
export const petDecorRadius = (kind: DecorKind) => wideDecor(kind) ? 0.85 : 0.55;

/**
 * The Lv3 beds are wider than they once were: anything left on or against them moves to the nearest spot the
 * placement rules allow. With no such spot free it steps straight outward onto the grass, and stays there.
 */
function repairIsletPlacements(g: Garden) {
  if (!lv3Finished(g)) return;
  const terrain = terrainOf(g), at = (p: { x: number; z: number }) => wxz({ island: FLOWER_ISLET, x: p.x, z: p.z }, terrain);
  for (const item of [...g.trees, ...g.decor]) {
    if (item.island !== FLOWER_ISLET || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue;
    const tree = 'plantedAt' in item, radius = tree ? .6 : petDecorRadius(item.kind);
    const reach = Math.max(Math.abs(item.x), Math.abs(item.z)), from = at(item);
    const island = shownIslands(g).find(i => i.id === FLOWER_ISLET);
    if (!island || islandPlacementClear(island, from.x, from.z, tree ? .48 : radius + .16 > .9 ? .55 : .4)) continue;
    const best = nearbyTransportSpot(item, 4, (x, z) => {
      const p = at({ x, z });
      if (placementIslandAt(islandsOf(g), p.x, p.z)?.id !== FLOWER_ISLET) return false;
      if (tree) return treeSpotOk(g, p.x, p.z, item.id);
      return decorSpotOk(p.x, p.z, g, radius + .16) && petPropsClear(g, p.x, p.z, radius)
        && !g.decor.some(d => { const o = wxz(d, terrain); return d !== item && Math.hypot(o.x - p.x, o.z - p.z) < decorGap(d.kind, item.kind); })
        && !g.trees.some(t => { const o = wxz(t, terrain); return Math.hypot(o.x - p.x, o.z - p.z) < .9; });
    });
    if (best) { Object.assign(item, best); continue; }
    if (reach >= ISLET_BEDS_LV3.hx + .1) continue;
    const clear = ISLET_BEDS_LV3.hx + .3, k = reach > .01 ? clear / reach : 0;
    item.x = Math.round((k ? item.x * k : clear) * 100) / 100;
    item.z = Math.round(item.z * k * 100) / 100;
  }
}
/** Shift only objects inside the relocated transport footprints, keeping every other saved field. */
function repairMovedTransportPlacements(g: Garden) {
  const items = [...g.trees, ...g.decor].filter(item => item.island === 'resource-snow' || item.island?.startsWith('runway-'));
  if (!items.length) return;
  const islands = islandsOf(g);
  const terrain = terrainOf(g);
  for (const item of items) {
    const island = islands.find(i => i.id === item.island && i.level > 0);
    if (!island || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue;
    const tree = 'plantedAt' in item, radius = tree ? .6 : petDecorRadius(item.kind);
    const clearance = radius + .16, margin = tree ? .48 : clearance > .9 ? .55 : .4;
    const old = wxz(item);
    if (!movedTransportBlocks(island, old.x, old.z, margin)) continue;
    const clear = (target: Island, x: number, z: number) => {
      if (target.id === HOME
        ? placementIslandAt(islands, x, z) || !insideIsland(target, x, z)
        : !islandPlacementClear(target, x, z, margin) || placementIslandAt(islands, x, z)?.id !== target.id) return false;
      if (tree) return treeSpotOk(g, x, z, item.id);
      return decorSpotOk(x, z, g, clearance) && petPropsClear(g, x, z, radius)
        && !g.decor.some(d => { const p = wxz(d, terrain); return d !== item && Math.hypot(p.x - x, p.z - z) < .7; })
        && !g.trees.some(t => { const p = wxz(t, terrain); return Math.hypot(p.x - x, p.z - z) < .9; });
    };
    const runways = island.theme === 'runway' ? islands.filter(i => i.theme === 'runway' && i.id !== island.id && i.level > 0) : [];
    // Runway 1 has no turf left beside the apron, so skip straight to the other segments.
    const own = island.id === 'runway-1' ? [] : [island];
    for (const target of [...own, ...runways, ...islands.filter(i => i.id === HOME)]) {
      const local = target.id === island.id ? item : toLocal(target, old.x, old.z);
      const extent = target.theme === 'runway' ? 8 : target.id === HOME ? 14 : 12;
      const best = nearbyTransportSpot(local, extent, (x, z) => {
        const world = toWorld(target, x, z);
        return clear(target, world.x, world.z);
      });
      if (!best) continue;
      Object.assign(item, best, { island: target.id });
      break;
    }
  }
}

/**
 * Search a 25 cm grid within the target island's bounds, retaining the closest valid point. The coarse grid
 * keeps normalize() cheap when an item has nowhere to go and is searched again on every load.
 */
function nearbyTransportSpot(origin: { x: number; z: number }, extent: number, clear: (x: number, z: number) => boolean) {
  const clamp = (n: number) => Math.max(-extent, Math.min(extent, n));
  const ox = clamp(origin.x), oz = clamp(origin.z);
  let best: { x: number; z: number } | undefined, distanceSq = Infinity;
  for (let ring = 0; ring <= extent * 8 && ring ** 2 <= distanceSq; ring++) {
    for (let dz = -ring; dz <= ring; dz++) {
      const step = Math.abs(dz) === ring ? 1 : 2 * ring;
      for (let dx = -ring; dx <= ring; dx += step) {
        const x = ox + dx / 4, z = oz + dz / 4, d = dx ** 2 + dz ** 2;
        if (d >= distanceSq || Math.abs(x) > extent || Math.abs(z) > extent || !clear(x, z)) continue;
        best = { x, z }; distanceSq = d;
      }
    }
  }
  return best;
}

const PET_SCENERY: [number, number, number][] = [
  [-6.9, 1.7, 0.65],
  [4.4, 2.9, 0.4], [1.15, 4.55, 0.2],
];
/** Porch scenery, which moves with the cottage. */
const PET_PORCH_SCENERY: [number, number, number][] = [
  [...cottagePoint(-2.35, 0.8), 0.4], [...cottagePoint(2.25, -0.4), 0.4],
  [...cottagePoint(1.25, 3.4), 0.4], // daily gift
];
function petSpaceOk(g: Garden, x: number, z: number, radius: number) {
  if (!petWalkable(g, x, z)) return false;
  if (['native-rock:large', 'native-rock:small', 'native-bush'].some((id) => {
    const item = landscapeItem(id)!;
    const at = landscapePosition(item, pondLevelOf(g));
    return originalPresent(g, id) && Math.hypot(x - at.x, z - at.z) < item.radius + radius;
  })) return false;
  const shift = cottageShift(g), bowl = petBowlAt(g);
  if (PET_SCENERY.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r + radius)) return false;
  if (PET_PORCH_SCENERY.some(([sx, sz, r]) => Math.hypot(x - shift.x - sx, z - shift.z - sz) < r + radius)) return false;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    if (!petWalkable(g, x + Math.cos(a) * radius, z + Math.sin(a) * radius)) return false;
  }
  return Math.hypot(x - bowl.x, z - bowl.z) >= radius + 0.2;
}
export const petBedSpotOk = (g: Garden, x: number, z: number) => !inPond(x, z, pondPlacementLevelOf(g), .66) && insideIsland(HOME_ISLAND(islandsOf(g)), x, z) && !onAnyBridge(islandsOf(g), x, z) && petSpaceOk(g, x, z, 0.5);
export function ballSpotOk(g: Garden, x: number, z: number) {
  const bed = wxz(g.pet?.bed ?? defaultPetBed(g));
  return petSpaceOk(g, x, z, 0.25) && Math.hypot(x - bed.x, z - bed.z) >= 0.65;
}
/** Keep later decoration/tree placements clear of the dog's things too. */
export function petPropsClear(g: Garden, x: number, z: number, radius: number) {
  if (!g.pet) return true;
  const bed = wxz(g.pet.bed ?? defaultPetBed(g)), bowl = petBowlAt(g);
  return Math.hypot(x - bed.x, z - bed.z) >= radius + 0.5
    && Math.hypot(x - bowl.x, z - bowl.z) >= radius + 0.2;
}
/** Where decorations may stand: on the grass, clear of the garden, house, tree and pond. */
/** The wheelbarrow, barrel and watering can that used to be fixed scenery on the home island's lawn. They are
 *  ordinary decorations now (move them, put them away): placed once per garden by `placeStarterDecor`. */
export const STARTER_DECOR: readonly { kind: DecorKind; x: number; z: number }[] = [
  { kind: 'wheelbarrow', x: -6.9, z: 1.7 },
  { kind: 'barrel', x: 4.4, z: 2.9 },
  { kind: 'can', x: 1.15, z: 4.55 },
];
/** Once per garden: each starter piece stands where it always did if that spot is still free by the usual
 *  placement rules, otherwise (an older save planted a tree there, say) it goes to the decoration storage. */
function placeStarterDecor(g: Garden) {
  if (g.starterDecor) return;
  g.starterDecor = 1;
  for (const s of STARTER_DECOR) {
    const free = g.decor.length < MAX_DECOR && decorSpotOk(s.x, s.z, g) && petPropsClear(g, s.x, s.z, petDecorRadius(s.kind))
      && !g.decor.some((d) => Math.hypot(wxz(d, terrainOf(g)).x - s.x, wxz(d, terrainOf(g)).z - s.z) < 0.7)
      && !g.trees.some((t) => Math.hypot(wxz(t, terrainOf(g)).x - s.x, wxz(t, terrainOf(g)).z - s.z) < 0.9);
    if (free) g.decor.push({ id: `starter-${s.kind}`, kind: s.kind, ...onIslandPoint(g, s.x, s.z), rot: 0, by: '', at: g.createdAt });
    else g.inventory[s.kind] = (g.inventory[s.kind] ?? 0) + 1;
  }
}
export function decorSpotOk(x: number, z: number, g: LandscapeState & CottageYard & Partial<Pick<Garden, 'islands' | 'expansion'>> = {}, pondClearance = .91, margin = pondClearance > .9 ? .55 : .4) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const islands = islandsOf(g), terrain = terrainOf(g);
  const island = placementIslandAt(islands, x, z);
  if (onAnyBridge(islands, x, z) || railPlacementBlocked(x, z, .6 + margin)) return false;
  if (island) {
    return islandPlacementClear(island, x, z, margin)
      && !LANDSCAPE.some(item => {
        if (item.island !== island.id || item.kind !== 'tree' || !originalPresent(g, item.id)) return false;
        const at = landscapePosition(item, 1, terrain);
        return Math.hypot(at.x - x, at.z - z) < item.radius + margin;
      });
  }
  const angle = Math.atan2(z, x);
  const boundary = (terrain === 3 ? manorGrassOutline : homeOutline(terrain))(angle);
  if (Math.hypot(x, z) + margin > boundary * .96) return false;
  if (!lv3Finished(g) && Math.abs(x) < 3.4 && Math.abs(z - 0.7) < 3.4) return false;
  if (!amenityClear(g, x, z, .7)) return false;
  const cottage = cottageFootprint(g);
  const shift = cottageShift(g), hx = x - shift.x, hz = z - shift.z, board = boardAt(g);
  if (inCottage(hx, hz, .3, shift.x ? COTTAGE_UPGRADE_FOOTPRINT : COTTAGE_AT) || secondaryCottageBlocks(g,x,z,.9)) return false;
  if (cottage.left && overlapsCottageWing(hx, hz, .85)) return false;
  if (Math.hypot(x - board[0], z - board[1]) < 0.9) return false; // the blackboard
  if (Math.hypot(x - 5.2, z + 3.5) < 1.1 && treeStanding(g, 'native-tree:large')) return false;
  if (Math.hypot(x - 6.6, z + 1.2) < 0.8 && treeStanding(g, 'native-tree:small')) return false;
  const pondShape = pondPlacementLevelOf(g);
  if (inPond(x, z, pondShape, pondShape === 1 ? .4 : pondClearance)) return false;
  // A garden still on a smaller contour keeps that water clear as well as the ground reserved for the full one.
  if (pondShape === 3) {
    const current = pondLevelOf({ ...g, decor: g.decor as Garden['decor'] | undefined, trees: g.trees as Garden['trees'] | undefined, pet: g.pet as Garden['pet'] | undefined });
    if (current !== 3 && inPond(x, z, current, current === 1 ? .4 : pondClearance)) return false;
  }
  return true;
}

function takenStyle(g: Garden, who: string, kind: MessageStyleKind, requested: unknown, omitted: boolean): string {
  const id = resolveStyle(g.messageStyles, who, kind, requested, omitted);
  if (!id) throw new GardenError('还没有这种样子');
  return id;
}

/** Applies one action by `who` at `now`. Server mutations inject the exploration policy via applyStoryRequest.
 * Without that policy this is only an optimistic preview; it cannot discover clues or reveal hints. */
export function apply(g: Garden, a: Action, who: string, now: number, fact?: (f: GardenFact) => void, mysteries?: MysteryPolicy): void {
  if (!g.members.some((m) => m.id === who)) throw new GardenError('你不是这个花园的主人');
  normalizeWarehouse(g.warehouse);
  const before = ledgerSnapshot(g);
  applyCore(g, a, who, now, fact, mysteries);
  recordStockChange(g, before, a, who, now);
}
function requireStorage(g: Garden, stock: Stock) {
  if (stockSP(stock) > freeSP(g.warehouse)) throw new GardenError('仓库空间不足，先使用材料或预交升级材料吧');
}
function applyCore(g: Garden, a: Action, who: string, now: number, fact?: (f: GardenFact) => void, mysteries?: MysteryPolicy): void {
  const me = g.members.find((m) => m.id === who);
  if (!me) throw new GardenError('你不是这个花园的主人');
  const care = (kind: ExplorationKind, effectKey: string, units = 1, varieties: string[] = [], objectIds: string[] = []) =>
    emitExploration({ kind, effectKey, units, varieties, objectIds });
  switch (a.op) {
    case 'buyFreighter': buyFreighter(g, who, now); break;
    case 'buildTropicalFacility': buildTropicalFacility(g, a.facility, a.expected, who, now); break;
    case 'airportTravel': startAirportTravel(g, a.destination, a.expected, who, now); break;
    case 'airportImport': startAirportImport(g, a.item, a.expected, who, now); break;
    case 'airportReceive': receiveAirportImport(g, a.id, who, now); break;
    case 'airportDestination': addAirportDestination(g, a.name, a.hours, a.expected); break;
    case 'airportPostcard': noteAirportPostcard(g, a.destination, a.text, who); break;
    case 'readHomeNews':
      if (!readHomeNews(g, who, a.ids)) throw new GardenError('这条消息暂时无法阅读');
      break;
    case 'warehouseDonate': case 'warehouseUpgrade': case 'warehouseDeposit':
      warehouseAction(g, a, who, now); break;
    case 'supplyFactory':
      warehouseAction(g, a, who, now);
      pushLog(g, { by: who, kind: 'industry', at: now, what: `queue:${a.factory}:${a.recipe}:1` }); break;
    case 'dispatchFactory': {
      const o = g.industry.queues[a.factory as keyof typeof g.industry.queues]?.find((o) => o.id === a.id);
      warehouseAction(g, a, who, now);
      pushLog(g, { by: who, kind: 'industry', at: now, what: `dispatch:${a.factory}:${o!.output}:${o!.amount}` }); break;
    }
    // Server-only observation policy is applied by applyStoryRequest; optimistic UI has no effect.
    case 'observe':
      fact?.({ source: 'observe', place: a.place });
      care('observe', `observe:${a.place}:${dayOf(g, now)}`, 1, [a.place], [a.place]);
      break;
    case 'questHelp': mysteries?.help(g, a.instanceId, a.level, a.key, who, now); break;
    case 'quest': mysteries?.action(g, a.instanceId, a.verb, who, now, typeof a.text === 'string' ? a.text : undefined); break;
    case 'questSearch': {
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z)) throw new GardenError('这里无法探索');
      mysteries?.search(g, who, a.x, a.z, now);
      break;
    }
    case 'questDig': {
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z)) throw new GardenError('这里挖不到东西');
      mysteries?.dig(g, who, a.x, a.z, now);
      pushLog(g, { by: who, kind: 'landscape', at: now, what: 'quest-dig' });
      break;
    }
    case 'questRead': {
      const m = g.mysteries ??= emptyMysteries();
      if (!Number.isFinite(a.at)) throw new GardenError('无效的阅读时间');
      m.seen[who] = Math.max(m.seen[who] ?? 0, Math.min(now, a.at)); break;
    }
    case 'plant': {
      checkPlot(g, a.plot);
      if (g.plots[a.plot]) throw new GardenError('这里已经种了东西');
      const crop = cropOf(a.species);
      if (a.species === 'starlight') starlightPlanted(g, who, now);
      else if (crop) { if (!cropOpen(g, crop)) throw new GardenError(`主岛升到${LEVEL_NAMES[crop.level]}以后才能种${crop.name}`); }
      else if (!g.species.includes(a.species)) throw new GardenError('这种花还没解锁');
      g.plots[a.plot] = { species: a.species, seed: a.seed >>> 0, plantedAt: now, plantedBy: who, growth: 0, updatedAt: now, wateredUntil: now };
      rerate(g, a.plot, now);
      pushLog(g, { by: who, kind: 'plant', at: now, plot: a.plot, species: a.species });
      fact?.({ source: 'plant', place: 'beds', objectId: String(a.plot) });
      care('plant', `plant:${a.plot}:${now}`, 1, [a.species], [String(a.plot)]);
      break;
    }
    case 'water': {
      const done: { plot: number; until: number; species: SpeciesId }[] = [];
      const drought = g.droughtUntil > now;
      let notMine = 0;
      for (const i of a.plots.slice(0, PLOTS)) {
        checkPlot(g, i);
        const p = g.plots[i];
        if (!p) continue;
        if (p.species === 'starlight' && p.plantedBy !== who) { notMine++; continue; } // each starlight wants its own gardener
        advance(p, now);
        if (!canWater(p, now, drought)) continue; // still wet: no stacking, so a bloom always takes several waterings
        done.push({ plot: i, until: p.wateredUntil, species: p.species });
        p.wateredUntil = Math.max(p.wateredUntil, now) + waterHours(p, drought) * HOUR;
        p.lastWateredBy = who;
      }
      if (!done.length && notMine) throw new GardenError('这株花要由种下它的人来浇');
      if (done.length) { const h = localHour(g, now); mysteries?.event(g, 'water', who, now, { night: h >= 20 || h < 6 }); }
      if (done.length) {
        pushLog(g, { by: who, kind: 'water', at: now, plot: done.length === 1 ? done[0].plot : undefined });
        fact?.({ source: 'water', place: 'beds' });
        const parts = done.map((d) => `${d.plot}:${d.until}`).sort();
        care('water', `water:${parts.join(',')}`, done.length, [...new Set(done.map((d) => d.species))], done.map((d) => String(d.plot)));
      }
      break;
    }
    case 'clear': {
      checkPlot(g, a.plot);
      const p = g.plots[a.plot];
      if (!p) return;
      g.plots[a.plot] = null;
      g.problems = g.problems.filter((pr) => pr.target !== a.plot || pr.kind === 'weeds');
      pushLog(g, { by: who, kind: 'clear', at: now, plot: a.plot, species: p.species });
      break;
    }
    case 'harvest': {
      let got = 0, spent = 0;
      const done: { plot: number; cut: number; species: SpeciesId }[] = [];
      for (const i of a.plots.slice(0, PLOTS)) {
        checkPlot(g, i);
        const p = g.plots[i];
        if (!p || progress(p, now).stage !== 4) continue;
        const sp = speciesOf(p.species);
        advance(p, now);
        done.push({ plot: i, cut: p.cut ?? 0, species: p.species });
        p.cut = (p.cut ?? 0) + 1;
        if (bloomsLeftOf(p) <= 0) {
          // last bloom picked: the plant is spent, clear the plot for replanting (same cleanup as 'clear')
          g.plots[i] = null;
          g.problems = g.problems.filter((pr) => pr.target !== i || pr.kind === 'weeds');
          spent++;
        } else {
          p.growth = 0; // cut back to a short leafy clump; the next bloom takes another 3 waterings
          p.bloomed = false;
          p.fertilized = false;
          delete p.tonic;
        }
        got += sp.yield;
      }
      const n = done.length;
      if (!n) throw new GardenError('还没有可以收的');
      g.petals += got;
      g.album.harvested += n;
      mysteries?.event(g, 'harvest', who, now);
      fact?.({ source: 'harvest', place: 'beds' });
      const parts = done.map((d) => `${d.plot}:${d.cut}`).sort();
      care('harvest', `harvest:${parts.join(',')}`, n, [...new Set(done.map((d) => d.species))], done.map((d) => String(d.plot)));
      pushLog(g, { by: who, kind: 'harvest', at: now, what: `${n}:${got}${spent ? `:${spent}` : ''}` });
      break;
    }
    case 'sign': {
      checkPlot(g, a.plot);
      const text = a.text.trim().slice(0, 80);
      if (!text) throw new GardenError('留言是空的');
      const styleId = takenStyle(g, who, 'sign', a.styleId, a.styleId === undefined);
      const signId = String(a.id).slice(0, 24);
      g.signs.push({ id: signId, plot: a.plot, text, by: who, at: now, readBy: [who], styleId });
      care('sign', `sign:${signId}`, 1, ['sign'], [signId]);
      if (g.signs.length > 120) g.signs.splice(0, g.signs.length - 120);
      pushLog(g, { by: who, kind: 'sign', at: now, plot: a.plot });
      break;
    }
    case 'setMessageStyle': {
      if (!isStyleKind(a.kind)) throw new GardenError('还没有这种样子');
      const styleId = takenStyle(g, who, a.kind, a.styleId, false);
      if (g.messageStyles?.version !== 1) break;
      const row = g.messageStyles.members[who] ??= { owned: [], defaults: {} };
      row.defaults[a.kind] = styleId;
      break;
    }
    case 'read':
      for (const s of g.signs) if (a.ids.includes(s.id) && !s.readBy.includes(who)) s.readBy.push(who);
      break;
    case 'hide': {
      const noteId = String(a.id).slice(0, 24);
      if (!noteId || g.notes.some((n) => n.id === noteId)) throw new GardenError('这张纸条已经藏好了');
      let spot = '', place: NotePlace | undefined;
      if (a.x !== undefined || a.z !== undefined) {
        const x = Number(a.x), z = Number(a.z);
        const island = noteSpotIsland(g, x, z);
        if (!island) throw new GardenError('纸条要藏在岛上');
        const mine = g.notes.filter((n) => n.place && !n.foundAt);
        if (mine.filter((n) => n.by === who).length >= MAX_HIDDEN_NOTES) throw new GardenError(`你已经藏了 ${MAX_HIDDEN_NOTES} 张纸条，等 TA 找到几张再藏吧`);
        if (mine.some((n) => Math.hypot(n.place!.x! - x, n.place!.z! - z) < 0.8)) throw new GardenError('这里已经藏了一张纸条');
        const y = Number.isFinite(Number(a.y)) ? Math.round(Math.max(-5, Math.min(12, Number(a.y))) * 100) / 100 : undefined;
        const r2 = (v: number) => Math.round(v * 100) / 100;
        const { cx, cz } = noteAreaCentre(noteId, x, z);
        place = { island, terrainLevel: homeTerrainLevel(g), cx, cz, x: r2(x), z: r2(z), ...(y === undefined ? {} : { y }), areas: noteAreas(g, noteId, island, cx, cz) };
      } else {
        spot = String(a.spot ?? '');
        if (!SPOTS.some((s) => s.id === spot) || !spotAvailable(g, spot)) throw new GardenError('这个藏纸条的地方已经整理掉了');
        if (g.notes.some((n) => n.spot === spot && !n.foundAt)) throw new GardenError('这里已经藏了一张纸条');
      }
      const text = String(a.text ?? '').trim().slice(0, 120);
      if (!text) throw new GardenError('纸条是空的');
      const requested = a.styleIds;
      if (requested !== undefined && (typeof requested !== 'object' || requested === null || Array.isArray(requested))) throw new GardenError('还没有这种样子');
      const styleIds: NoteStyleIds = {
        paper: takenStyle(g, who, 'paper', requested?.paper, requested?.paper === undefined),
        border: takenStyle(g, who, 'border', requested?.border, requested?.border === undefined),
        fold: takenStyle(g, who, 'fold', requested?.fold, requested?.fold === undefined),
        stamp: takenStyle(g, who, 'stamp', requested?.stamp, requested?.stamp === undefined),
        signature: takenStyle(g, who, 'signature', requested?.signature, requested?.signature === undefined),
      };
      g.notes.push({ id: noteId, spot, text, hint: String(a.hint ?? '').trim().slice(0, 40), by: who, at: now, styleIds, ...(place ? { place } : {}) });
      care('hideNote', `hide:${noteId}`, 1, ['note'], [noteId]);
      if (g.notes.length > 60) g.notes.splice(0, g.notes.length - 60);
      pushLog(g, { by: who, kind: 'note', at: now });
      break;
    }
    case 'find': {
      const n = g.notes.find((x) => x.id === a.id);
      if (!n || n.foundAt) return;
      if (n.by === who) throw new GardenError('这是你自己藏的');
      if (n.place) {
        // A member's own copy of the partner's note has only the circles, not which one is real, so the
        // optimistic client step leaves the decision to the server (whose reply then shows the result).
        if (n.place.cx === undefined) return;
        const x = Number(a.x), z = Number(a.z);
        if (!Number.isFinite(x) || !Number.isFinite(z)) throw new GardenError('纸条不在这里，再到发光的圈里找找');
        if (noteInArea([n], who, x, z) !== n) {
          // a guess in a decoy circle is not an error: nothing is found, and the client says so gently
          if (noteCircleAt([n], who, x, z)) return;
          throw new GardenError('纸条不在这里，再到发光的圈里找找');
        }
      }
      n.foundAt = now; n.foundBy = who;
      g.petals += 5;
      g.album.notesFound++;
      care('findNote', `find:${n.id}`, 1, ['note'], [n.id]);
      pushLog(g, { by: who, kind: 'found', at: now });
      break;
    }
    case 'feed': {
      if (!g.fish.length) throw new GardenError('池塘里还没有鱼');
      if (g.fedUntil > now + 12 * HOUR) throw new GardenError('鱼还饱着，晚点再喂');
      if (fishFeedsLeft(g, who, now) <= 0) throw new GardenError('你今天已经喂过鱼了，明天再来');
      const fedUntil = g.fedUntil;
      bump(g.fishFed ??= {}, who, dayOf(g, now));
      g.fedUntil = Math.min(now + 24 * HOUR, Math.max(g.fedUntil, now) + FISH_FEED_HOURS * HOUR);
      care('feedFish', `feed:${fedUntil}`, 1, [...new Set(g.fish.map((f) => f.kind))]);
      pushLog(g, { by: who, kind: 'feed', at: now });
      mysteries?.event(g, 'feed', who, now);
      fact?.({ source: 'feed', place: 'pond' });
      break;
    }
    case 'fix': {
      const pr = g.problems.find((x) => x.id === a.id);
      if (!pr) return;
      g.problems = g.problems.filter((x) => x !== pr);
      if (pr.target === ALL) rerateAll(g, now); else if (pr.target >= 0) rerate(g, pr.target, now);
      g.petals += 3;
      g.album.fixed++;
      pushLog(g, { by: who, kind: 'fix', at: now, what: pr.kind });
      break;
    }
    case 'claim': {
      const h = g.happenings.find((x) => x.id === a.id);
      if (!h || (h.kind === 'cat' ? !legacyCatVisitActive(h, now) : h.until < now)) throw new GardenError('已经结束了');
      h.claimedBy ??= [];
      if (h.claimedBy.includes(who)) return;
      if (h.kind === 'cat') h.catClaimedBeforeRetirement ??= [...h.claimedBy];
      h.claimedBy.push(who);
      g.petals += (h.kind === 'cat' ? LEGACY_CAT_VISIT : HAPPENINGS[h.kind]).reward;
      g.album.claimed++;
      pushLog(g, { by: who, kind: 'claim', at: now, what: h.kind });
      break;
    }
    case 'unlock': {
      const sp = SPECIES.find((s) => s.id === a.species);
      if (!sp) throw new GardenError('没有这种花');
      if (g.species.includes(sp.id)) return;
      spend(g, sp.price);
      g.species.push(sp.id);
      pushLog(g, { by: who, kind: 'buy', at: now, what: sp.name });
      break;
    }
    case 'buyFish': {
      const f = FISH.find((x) => x.kind === a.kind);
      if (!f) throw new GardenError('没有这种鱼');
      if (g.fish.length + airportFishReserved(g) >= fishCapacity(g)) throw new GardenError(`池塘最多养 ${fishCapacity(g)} 条；进口中的鱼儿也留了位置`);
      spend(g, f.price);
      g.fish.push({ id: String(a.id).slice(0, 24), kind: f.kind, at: now, by: who });
      if (!g.album.fishKinds.includes(f.kind)) g.album.fishKinds.push(f.kind);
      pushLog(g, { by: who, kind: 'buy', at: now, what: f.name });
      break;
    }
    case 'craftPlanter': {
      if(!g.expansion.built.some(b=>b.project==='manor_woodshop')) throw new GardenError('木工作坊还没建好');
      if(have(g.warehouse,'wood')<2)throw new GardenError('需要2份木头');
      take(g.warehouse,'wood',2);g.inventory.pot=(g.inventory.pot??0)+1;
      pushLog(g, { by: who, kind: 'decor', at: now, what: '木工花盆' });
      break;
    }
    case 'craft': {
      const made = craft(g, a.kind);
      pushLog(g, { by: who, kind: 'decor', at: now, what: `手作${made.name}` });
      break;
    }
    case 'fillHarborOrder': {
      const order = fillHarborOrder(g, a.id, now);
      pushLog(g, { by: who, kind: 'industry', at: now, what: `order:harbor:${order.item}:${order.n}` });
      break;
    }
    case 'swapHarborOrder': swapHarborOrder(g, a.id, now); break;
    case 'buyDecor': {
      const d = DECOR.find((x) => x.kind === a.kind);
      if (!d || d.questOnly || d.craftOnly) throw new GardenError('没有这种装饰');
      spend(g, d.price);
      g.inventory[d.kind] = (g.inventory[d.kind] ?? 0) + 1;
      pushLog(g, { by: who, kind: 'buy', at: now, what: d.name });
      break;
    }
    case 'place': {
      mysteries?.place(g, a.kind, who);
      if (!DECOR.some((x) => x.kind === a.kind)) throw new GardenError('没有这种装饰');
      if (!(g.inventory[a.kind] ?? 0)) throw new GardenError('仓库里没有这个了');
      if (g.decor.length >= MAX_DECOR) throw new GardenError('装饰太多啦');
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !decorSpotOk(a.x, a.z, g, petDecorRadius(a.kind) + .16) || !petPropsClear(g, a.x, a.z, petDecorRadius(a.kind))) throw new GardenError('这里放不下');
      if (g.decor.some((d) => Math.hypot(wxz(d, terrainOf(g)).x - a.x, wxz(d, terrainOf(g)).z - a.z) < decorGap(d.kind, a.kind))) throw new GardenError('离别的装饰太近了');
      if (g.trees.some((t) => Math.hypot(wxz(t, terrainOf(g)).x - a.x, wxz(t, terrainOf(g)).z - a.z) < 0.9)) throw new GardenError('离树太近了');
      g.inventory[a.kind] = (g.inventory[a.kind] ?? 0) - 1;
      g.decor.push({ id: String(a.id).slice(0, 24), kind: a.kind, ...onIslandPoint(g, a.x, a.z), rot: Math.round((a.rot || 0) * 100) / 100, by: who, at: now });
      syncMysteryPlacement(g);
      pushLog(g, { by: who, kind: 'decor', at: now, what: decorOf(a.kind).name });
      break;
    }
    case 'pickup': {
      const d = g.decor.find((x) => x.id === a.id);
      if (!d) return;
      mysteries?.pickup(g, d.id, who);
      g.decor = g.decor.filter((x) => x !== d);
      g.inventory[d.kind] = (g.inventory[d.kind] ?? 0) + 1;
      syncMysteryPlacement(g);
      break;
    }
    case 'buyTree': {
      const t = TREES.find((x) => x.kind === a.kind);
      if (!t) throw new GardenError('没有这种树');
      spend(g, t.price);
      g.saplings[t.kind] = (g.saplings[t.kind] ?? 0) + 1;
      pushLog(g, { by: who, kind: 'buy', at: now, what: saplingName(t.kind) });
      break;
    }
    case 'plantTree': {
      const t = TREES.find((x) => x.kind === a.kind);
      if (!t) throw new GardenError('没有这种树');
      if (!(g.saplings[t.kind] ?? 0)) throw new GardenError('仓库里没有这种树苗了');
      if (g.trees.length >= MAX_TREES) throw new GardenError('岛上种不下更多树了');
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !treeSpotOk(g, a.x, a.z)) throw new GardenError('这里种不下，树要离别的树和装饰远一点');
      g.saplings[t.kind] = (g.saplings[t.kind] ?? 0) - 1;
      g.trees.push({ id: String(a.id).slice(0, 24), kind: t.kind, ...onIslandPoint(g, a.x, a.z), plantedAt: now, by: who, shaken: {} });
      pushLog(g, { by: who, kind: 'tree', at: now, what: t.name });
      break;
    }
    case 'clearLandscape': {
      const item = landscapeItem(a.id);
      if (!item) throw new GardenError('没有这个环境对象');
      if (!originalPresent(g, item.id)) {
        // a piece that grew back: tidy it again (it will come back once more in a few days)
        const scale = regrown(g, now).get(item.id);
        if (!scale) throw new GardenError('这里已经整理过了，过些日子才会再长出来');
        const r = regrowReward(item, scale);
        // Renewable: a full warehouse never blocks the petals; materials that don't fit aren't created.
        const cycle = g.regrow[item.id] ?? 0;
        g.regrow[item.id] = now;
        care('regrow', `regrow:${item.id}:${cycle}`, 1, [item.kind], [item.id]);
        fact?.({ source: 'cleanup', place: 'meadow', objectId: item.id });
        g.petals += r.petals;
        recordOverflow(r.materials, storeAll(g.warehouse, r.materials), a.op, who, now);
        pushLog(g, { by: who, kind: 'landscape', at: now, what: item.id });
        break;
      }
      const reason = landscapeClearReason(g, item);
      if (reason) throw new GardenError(reason);
      requireStorage(g, landscapeMaterials(item));
      g.cleared.push(item.id);
      g.landscapeEvents.push(landscapeClearEvent(item.id, who, now));
      g.petals += item.reward;
      storeAll(g.warehouse, landscapeMaterials(item));
      mysteries?.event(g, 'cleanup', who, now, { objectId: item.id });
      fact?.({ source: 'cleanup', place: 'meadow', objectId: item.id });
      care('cleanup', `cleanup:${item.id}`, 1, [item.kind], [item.id]);
      pushLog(g, { by: who, kind: 'landscape', at: now, what: item.id });
      break;
    }
    case 'moveTree': {
      // digging a tree up puts a fresh sapling back in the shed (it starts growing again)
      const t = g.trees.find((x) => x.id === a.id);
      if (!t) return;
      g.trees = g.trees.filter((x) => x !== t);
      g.saplings[t.kind] = (g.saplings[t.kind] ?? 0) + 1;
      break;
    }
    case 'relocateTree': {
      // a direct move: the tree keeps its id, kind, planting time (growth) and today's shakes; free, like the dog's bed
      const t = g.trees.find((x) => x.id === a.id);
      if (!t) throw new GardenError('这棵树不见了');
      if (!treeMoveOk(g, t.id, a.x, a.z)) throw new GardenError('这里种不下，树要离别的树、装饰和岛边远一点');
      Object.assign(t, onIslandPoint(g, a.x, a.z));
      break;
    }
    case 'shakeTree': {
      const t = g.trees.find((x) => x.id === a.id);
      if (!t) throw new GardenError('这棵树不见了');
      if (treeAge(t, now).stage < 2) throw new GardenError(`${treeOf(t.kind).name}还小，等它长大再摇`);
      if (t.shaken[who] === dayOf(g, now)) throw new GardenError('今天已经摇过这棵树了，明天再来');
      const got = shakePetals(g, t, who, now);
      const shakenDay = dayOf(g, now);
      t.shaken[who] = shakenDay;
      care('shake', `shake:${t.id}:${shakenDay}`, 1, [t.kind], [t.id]);
      g.petals += got;
      mysteries?.event(g, 'shake', who, now, { objectId: t.id });
      // a twig or two falls with the petals; a full warehouse never blocks the petals
      recordOverflow({ wood: 1 }, { wood: store(g.warehouse, 'wood', 1) }, a.op, who, now);
      pushLog(g, { by: who, kind: 'tree', at: now, what: `shake:${got}` });
      break;
    }
    case 'enableRailway': enableRailway(g, now); break;
    case 'sendRailway': sendRailway(g, a.material, a.amount, now, who); break;
    case 'setRailwaySafetyStock': setRailwaySafetyStock(g, a.material, a.amount); break;
    case 'upgradeRailway': upgradeRailway(g, now); break;
    case 'buildSnowFacility': buildSnowFacility(g, a.facility, a.expected, who, now); break;
    case 'buildVolcanoFacility': buildVolcanoFacility(g, a.facility, a.expected, who, now); break;
    case 'buildResourceFacility':
      buildResourceFacility(g, a.facility, a.expected, who, now);
      pushLog(g, { by: who, kind: 'industry', at: now, what: `resource-build:${a.facility}:${a.expected + 1}` });
      break;
    case 'emergencyPurchase': emergencyPurchase(g, a.item, a.n, who, now); break;
    case 'queueFactory': {
      const o = queueFactory(g, a.factory, a.recipe, who, now);
      // Legacy direct supply (older clients): no transit leg, inputs go straight to the factory.
      if (!g.railway?.enabled) ledgerTransfer(o.inputs!, 'shared:warehouse', `shared:factory:${a.factory}`, `order:${o.id}:supply`, now, who, 'queueFactory', { order: o.id, factory: a.factory });
      pushLog(g, { by: who, kind: 'industry', at: now, what: `queue:${a.factory}:${o.output}:${o.amount}` }); break;
    }
    case 'refuelLighthouse':
      refuelLighthouse(g, a.source, a.n, a.id, who, now); break;
    case 'upgradeLighthouse':
      upgradeLighthouse(g, a.part, a.expected, a.id, who, now); break;
    case 'collectFactory': {
      const o = collectFactory(g, a.factory, a.id, now);
      ledgerProduction(o, a.factory, o.inputs ?? factoryOf(a.factory)!.recipes.find((r) => r.id === o.recipe)?.inputs ?? {});
      ledgerTransfer({ [o.output]: o.amount }, `shared:factory:${a.factory}`, 'shared:warehouse', `order:${o.id}:collect`, now, who, 'collectFactory', { order: o.id, factory: a.factory });
      pushLog(g, { by: who, kind: 'industry', at: now, what: `collect:${a.factory}:${o.output}:${o.amount}` }); break;
    }
    case 'gatherSand':
      throw new GardenError('工厂岛已不再提供沙子采集，请刷新花园');
    case 'layStone':
      layStone(g, who, a.project, now);
      pushLog(g, { by: who, kind: 'build', at: now, what: `stone:${a.project}` });
      break;
    case 'deliver':
      if (a.what !== 'petals' && !isMaterial(a.what)) throw new GardenError('没有这种材料');
      deliver(g, a.what, a.n, now, who, a.project);
      break;
    case 'feedAnimals': feedAnimals(g, a.kind, now); pushLog(g, { by: who, kind: 'farm', at: now, what: `feed:${a.kind}` }); break;
    case 'petAnimal': petAnimal(g, a.id, now); break;
    case 'milk': pushLog(g, { by: who, kind: 'farm', at: now, what: `milk:${milkCow(g, now)}` }); break;
    case 'collectEgg': collectEgg(g, a.id); break;
    case 'cleanPen': pushLog(g, { by: who, kind: 'farm', at: now, what: `clean:${cleanPen(g, now)}` }); break;
    case 'herdHens': herdHens(g, now); break;
    case 'leaveMilk': leaveMilk(g, who, now); pushLog(g, { by: who, kind: 'farm', at: now, what: 'cup' }); break;
    case 'drinkMilk': drinkMilk(g, who); pushLog(g, { by: who, kind: 'farm', at: now, what: 'drink' }); break;
    case 'sell': sell(g, a.what, a.n); break;
    case 'fertilize': {
      // a scoop of the pigs' fertilizer: this bloom grows a quarter of its time at once (once per bloom)
      checkPlot(g, a.plot);
      const p = g.plots[a.plot];
      if (!p) throw new GardenError('这块地还空着');
      if (progress(p, now).stage === 4) throw new GardenError(cropOf(p.species) ? '已经熟了' : '已经开花了');
      const herb = a.with === 'spirit_herb', feed = herb ? 'spirit_herb' as const : 'fertilizer' as const;
      if (herb ? p.tonic : p.fertilized) throw new GardenError(herb ? '这一株已经用过灵草了' : '这一株已经施过肥了');
      if (!have(g.warehouse, feed)) throw new GardenError(herb ? '仓库里没有灵草' : '仓库里没有肥料');
      advance(p, now);
      p.growth = Math.min(speciesOf(p.species).hours, p.growth + speciesOf(p.species).hours * (herb ? HERB_BOOST : 0.25));
      if (herb) p.tonic = true; else p.fertilized = true;
      take(g.warehouse, feed, 1);
      break;
    }
    case 'expand':
      if (g.isletOpen) return;
      spend(g, ISLET_PRICE);
      g.isletOpen = true;
      pushLog(g, { by: who, kind: 'buy', at: now, what: '小岛花圃' });
      break;
    case 'daily': {
      const day = dayOf(g, now);
      if (g.daily[who] === day) throw new GardenError('今天的惊喜已经拆过啦，明天再来');
      const gift = dailyGift(g, who, day);
      g.daily[who] = day;
      g.petals += gift.petals;
      if (gift.decor) g.inventory[gift.decor] = (g.inventory[gift.decor] ?? 0) + 1;
      // A full warehouse never blocks the gift: petals and decor always arrive.
      if (gift.materials) recordOverflow(gift.materials, storeAll(g.warehouse, gift.materials), a.op, who, now);
      pushLog(g, { by: who, kind: 'gift', at: now });
      break;
    }
    case 'adoptCompanion':
    case 'feedCompanion':
    case 'petCompanion': throw new GardenError('这项宠物照料已结束，请刷新花园');
    case 'adopt': {
      if (g.pet) throw new GardenError('已经有一只小狗了');
      const name = a.name.trim().slice(0, 10);
      if (!name) throw new GardenError('给小狗起个名字吧');
      g.pet = { name, bornAt: now, fedUntil: now + 24 * HOUR, affection: 10, petted: {}, played: {}, by: who };
      pushLog(g, { by: who, kind: 'pet', at: now, what: 'adopt' });
      break;
    }
    case 'feedPet': {
      const p = needPet(g);
      const f = petFood(a.food ?? 'kibble'); // older clients send no food: plain kibble
      if (!f) throw new GardenError('没有这种吃的');
      const day = dayOf(g, now);
      if (f.treat) {
        if (!p.pantry?.[f.id]) throw new GardenError(`没有${f.name}了，去商店买一点`);
        if (petTreatsLeft(g, p, who, now) <= 0) throw new GardenError(`今天给${p.name}的零食够多啦，明天再给`);
        p.pantry[f.id]!--;
        const treats = bump(p.treats ??= {}, who, day);
        p.affection = Math.min(100, p.affection + f.love);
        care('feedPet', `feedPet:treat:${day}:${treats}`, 1, [f.id]);
        pushLog(g, { by: who, kind: 'pet', at: now, what: 'treat' });
        fact?.({ source: 'pet', place: 'door' });
        break;
      }
      if (petMealsLeft(g, p, who, now) <= 0) throw new GardenError(`你今天已经喂过${p.name}了，明天再来`);
      spend(g, f.price);
      const meals = bump(p.meals ??= {}, who, day);
      p.fedUntil = Math.min(now + 36 * HOUR, Math.max(p.fedUntil, now) + FEED_HOURS * HOUR);
      p.affection = Math.min(100, p.affection + f.love);
      p.meal = { food: f.id, by: who, at: now };
      care('feedPet', `feedPet:meal:${day}:${meals}`, 1, [f.id]);
      pushLog(g, { by: who, kind: 'pet', at: now, what: 'feed' });
      fact?.({ source: 'pet', place: 'door' });
      break;
    }
    case 'buyTreat': {
      const p = needPet(g);
      const f = petFood(a.food);
      if (!f?.treat) throw new GardenError('没有这种零食');
      spend(g, f.price);
      (p.pantry ??= {})[f.id] = (p.pantry[f.id] ?? 0) + 1;
      break;
    }
    case 'vetPet': {
      const p = needPet(g);
      if (!petSick(p, now)) throw new GardenError(`${p.name}好好的，不用看医生`);
      spend(g, VET_PRICE);
      p.sickUntil = now;
      pushLog(g, { by: who, kind: 'pet', at: now, what: 'vet' });
      break;
    }
    case 'petPet': {
      const p = needPet(g);
      p.pets ??= {};
      const n = bump(p.pets, who, dayOf(g, now));
      p.petted[who] = now;
      tally(g, p, now, 'pets');
      if (n <= PETS_COUNTED) {
        p.affection = Math.min(100, p.affection + 3);
        if (n === 1) g.petals += 2;
        care('pet', `pet:${dayOf(g, now)}:${n}`);
        pushLog(g, { by: who, kind: 'pet', at: now, what: 'pet' });
        fact?.({ source: 'pet', place: 'door' });
      }
      break;
    }
    case 'ball': {
      const p = needPet(g);
      if (petHungry(g, now)) throw new GardenError(`${p.name}饿得没力气玩了，先喂点吃的`);
      if (petSick(p, now)) throw new GardenError(`${p.name}有点感冒，先歇歇，或者带它看医生`);
      // Older clients may still send a ball action without coordinates.
      if ((a.x !== undefined || a.z !== undefined) && !ballSpotOk(g, a.x!, a.z!)) throw new GardenError('球要落在空旷的草地上');
      p.plays ??= {};
      const n = bump(p.plays, who, dayOf(g, now));
      p.played[who] = now;
      tally(g, p, now, 'plays');
      if (n <= PLAYS_COUNTED) {
        p.affection = Math.min(100, p.affection + 5);
        p.health = Math.min(100, petHealth(p) + PLAY_HEALTH);
        care('ball', `ball:${dayOf(g, now)}:${n}`);
        mysteries?.event(g, 'ball', who, now);
        pushLog(g, { by: who, kind: 'pet', at: now, what: 'ball' });
        fact?.({ source: 'pet', place: 'door' });
      }
      break;
    }
    case 'movePetBed': {
      const p = needPet(g);
      if (!petBedSpotOk(g, a.x, a.z)) throw new GardenError('这里放不下狗窝，换个空旷的草地位置');
      const l = toLocal(HOME, a.x, a.z); // the bed only goes on the main island (petBedSpotOk)
      p.bed = { island: HOME, x: l.x, z: l.z };
      break;
    }
    case 'setCommute': {
      const p = needPet(g);
      const time = (x: unknown) => {
        if (x == null) return null;
        if (!Number.isInteger(x) || (x as number) < 0 || (x as number) >= 1440) throw new GardenError('时间不对');
        return x as number;
      };
      const leave = time(a.leave), back = time(a.back);
      const tz = Number(a.tz);
      if (!Number.isInteger(tz) || Math.abs(tz) > 14 * 60) throw new GardenError('时区不对');
      const days = [...new Set(Array.isArray(a.days) ? a.days : [])].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
      p.commute ??= {};
      if (leave == null && back == null) delete p.commute[who];
      else {
        if (!days.length) throw new GardenError('至少选一天');
        p.commute[who] = { leave, back, days, tz };
      }
      break;
    }
    case 'renamePet': {
      const p = needPet(g);
      p.name = a.name.trim().slice(0, 10) || p.name;
      break;
    }
    case 'setLoc':
      if (a.loc) {
        const lat = Number(a.loc.lat), lon = Number(a.loc.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new GardenError('位置不对');
        g.loc = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, name: String(a.loc.name ?? '').slice(0, 30) };
      } else g.loc = null;
      g.weather = null;
      if (g.lighthouse) g.lighthouse.weather = null;
      break;
    case 'seen':
      me.lastSeen = now;
      break;
    case 'ackOperatorViews':
      for (const v of g.operatorViews ?? []) if (!v.seenBy.includes(who)) v.seenBy.push(who);
      break;
    case 'nick': {
      const nick = String(a.nick ?? '').trim();
      if (!nick) throw new GardenError('昵称不能是空的');
      if ([...nick].length > 12) throw new GardenError('昵称最多 12 个字');
      me.nick = nick;
      break;
    }
    case 'avatar':
      if (!avatarOk(String(a.avatar))) throw new GardenError('没有这个头像');
      me.avatar = a.avatar;
      break;
    case 'setMemos': {
      const list = Array.isArray(a.memos) ? a.memos.slice(0, MAX_MEMOS + 1) : [];
      if (list.length > MAX_MEMOS) throw new GardenError(`最多记 ${MAX_MEMOS} 个日子`);
      const out: Memo[] = [];
      for (const m of list) {
        const title = String(m.title ?? '').trim();
        if (!title) throw new GardenError('每个日子都要写个名字');
        if ([...title].length > 16) throw new GardenError('名字最多 16 个字');
        if (!memoDateOk(String(m.date))) throw new GardenError(`「${title}」的日期不对`);
        const kind: MemoKind = m.kind === 'together' || m.kind === 'birthday' ? m.kind : 'day';
        out.push({ id: String(m.id || out.length).slice(0, 16), title, date: String(m.date), kind });
      }
      if (out.filter((m) => m.kind === 'together').length > 1) throw new GardenError('「在一起」的日子只能有一个');
      g.memos = out;
      break;
    }
    case 'chalk': {
      if (a.expectedRevision !== undefined && a.expectedRevision !== (g.chalkRevision ?? 0)) throw new GardenError('另一位成员修改了黑板，草稿还在。请先复制文字，再重新打开黑板查看新作品');
      // Legacy drawing-only clients must not erase keyboard text.
      let text = g.chalk?.text ?? null;
      if (a.text !== undefined) {
        text = a.text;
        if (text !== null) {
          const error = chalkTextError(text, boardToday(g, now));
          if (error) throw new GardenError(error);
          text = { text: text.text.replace(/\r\n?/g, '\n'), x: text.x, y: text.y, size: text.size, columns: text.columns, c: text.c };
        }
      }
      const list = Array.isArray(a.strokes) ? a.strokes : [];
      if (list.length > MAX_CHALK_STROKES) throw new GardenError('画得太满啦，擦掉一些再画');
      const out: ChalkStroke[] = [];
      let total = 0;
      for (const st of list) {
        const p = Array.isArray(st?.p) ? st.p : [];
        if (p.length < 2 || p.length % 2) continue;
        total += p.length / 2;
        if (total > MAX_CHALK_POINTS) throw new GardenError('画得太满啦，擦掉一些再画');
        const pts: number[] = [];
        for (let k = 0; k < p.length; k += 2) {
          const x = Math.round(Number(p[k])), y = Math.round(Number(p[k + 1]));
          if (!Number.isFinite(x) || !Number.isFinite(y)) throw new GardenError('这笔画不对');
          pts.push(Math.max(0, Math.min(CHALK_W, x)), Math.max(0, Math.min(CHALK_H, y)));
        }
        const c = Math.floor(Number(st.c)), w = Math.floor(Number(st.w));
        out.push({ c: c >= 0 && c < CHALK_COLORS.length ? c : 0, w: w >= 0 && w < CHALK_SIZES.length ? w : 0, p: pts });
      }
      g.chalk = out.length || text ? { strokes: out, text, by: who, at: now } : null;
      g.chalkRevision = (g.chalkRevision ?? 0) + 1;
      break;
    }
    case 'rename': {
      const name = String(a.name ?? '').trim();
      if (!name) throw new GardenError('花园名字不能是空的');
      if ([...name].length > 20) throw new GardenError('花园名字最多 20 个字');
      g.name = name;
      break;
    }
  }
}

function needPet(g: Garden) {
  if (!g.pet) throw new GardenError('还没有小狗');
  return g.pet;
}

/** Server only: every watering-rain report resets watering timers; rain happenings retain their 3-hour throttle. */
export function applyWeather(g: Garden, w: Weather, now: number) {
  recordNavigationWeather(g, w, now);
  g.weather = w;
  if (isWateringRain(w.kind)) {
    waterAll(g, now);
    if (now - g.rainAt > 3 * HOUR) {
      g.rainAt = now;
      g.happenings.push({ id: `realrain-${now.toString(36)}`, kind: 'realrain', at: now, until: now + 2 * HOUR, claimedBy: [] });
    }
  }
  if (w.kind === 'thunder' && (w.gust ?? 0) >= 17 && !g.problems.some((p) => p.kind === 'fallen') && g.problems.length < 4) {
    const tall = g.plots.map((p, i) => ({ p, i })).filter((x) => x.p && progress(x.p, now).stage >= 2 && !g.problems.some((pr) => pr.target === x.i));
    if (tall.length) { const x = tall[now % tall.length]; g.problems.push({ id: `fallen-${now.toString(36)}`, kind: 'fallen', target: x.i, at: now }); rerate(g, x.i, now); }
  }
}

/** Brings the garden up to `now` (events, blooms), then applies the actions. Used by server and client alike. */
export function applyAll(g: Garden, actions: Action[], who: string, now: number, fact?: (f: GardenFact, index: number) => void, mysteries?: MysteryPolicy) {
  normalize(g, now);
  tick(g, now);
  actions.forEach((a, index) => {
    setCareIndex(index);
    apply(g, a, who, now, fact ? (f) => fact(f, index) : undefined, mysteries);
  });
  settleBirds(g, now);
  // Refuelling, consuming warehouse stock or collecting production can unblock an installed line.
  advanceFreight(g, now);
  settle(g, now);
  // A visit/action witnesses today's celebration, not every missed date since the last session.
  const member = g.members.find((m) => m.id === who);
  if (member) {
    const today = boardToday(g, now), day = localDate(g, now).day;
    const titles = today.events.map((e) => e.line);
    if (!titles.length && today.fireworks) titles.push(`${today.small} · ${today.big}`);
    for (const title of titles) {
      const id = `home:date:${day}:${title}`;
      let memory = g.homeMemories!.find((e) => e.id === id);
      if (!memory) { memory = { id, at: now, title, by: [], names: [] }; g.homeMemories!.push(memory); }
      if (!memory.by.includes(who)) { memory.by.push(who); memory.names.push(member.nick); }
    }
  }
  advanceFreight(g, now);
}

/** A sign stays on the map until everyone it was written for has read it. */
export const signVisible = (g: Garden, s: Sign) => !(g.members.length >= 2 && g.members.every((m) => s.readBy.includes(m.id)));

/** What the other person did since `since`, as a short sentence (or null). */
export function partnerSummary(g: Garden, me: string, since: number): string | null {
  const other = g.members.find((m) => m.id !== me);
  if (!other) return null;
  const mine = g.log.filter((e) => e.by === other.id && e.at > since);
  if (!mine.length) return null;
  const n = (k: LogKind) => mine.filter((e) => e.kind === k).length;
  const parts: string[] = [];
  if (n('join')) parts.push('加入了花园');
  if (n('water')) parts.push(`浇了 ${n('water')} 次水`);
  const planted = mine.filter((e) => e.kind === 'plant').map((e) => speciesOf(e.species!).name);
  if (planted.length) parts.push(`种下了${[...new Set(planted)].join('、')}`);
  if (n('harvest')) parts.push(`收获了 ${n('harvest')} 次`);
  if (n('feed')) parts.push('喂了鱼');
  if (n('fix')) parts.push(`处理了 ${n('fix')} 个小麻烦`);
  if (n('sign')) parts.push(`留了 ${n('sign')} 条言`);
  if (n('note')) parts.push('偷偷藏了纸条');
  if (n('found')) parts.push('找到了你藏的纸条');
  if (n('decor')) parts.push('摆了新装饰');
  if (n('landscape')) parts.push(`整理了 ${n('landscape')} 处花园`);
  const petLog = mine.filter((e) => e.kind === 'pet').map((e) => e.what);
  if (petLog.includes('adopt')) parts.push('领养了一只小金毛');
  else if (petLog.includes('feed') || petLog.includes('treat')) parts.push(`喂了${g.pet?.name ?? '小狗'}`);
  else if (petLog.length) parts.push(`陪${g.pet?.name ?? '小狗'}玩了`);
  const industry = mine.filter((e) => e.kind === 'industry');
  if (industry.some((e) => e.what?.startsWith('queue:'))) parts.push('给工厂下了订单');
  if (industry.some((e) => e.what?.startsWith('collect:'))) parts.push('把做好的材料收进了仓库');
  if (n('wish')) parts.push('在许愿板上许了愿');
  if (n('clear')) parts.push(`铲掉了 ${n('clear')} 株`);
  return parts.length ? `${other.nick} 来过：${parts.join('，')}` : null;
}

export function validGarden(x: unknown): x is Garden {
  const g = x as Garden;
  return !!g && g.v === 1 && Array.isArray(g.plots) && Array.isArray(g.members);
}
