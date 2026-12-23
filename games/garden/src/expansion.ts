import { activeSites } from './construction-sites.js';
export { activeSites } from './construction-sites.js';
import { LANDSCAPE, sceneryThinned } from './landscape.js';
import { AMENITIES, newAmenityLayout, amenityNeighbour, amenityOccupied, inAmenity, type Amenity } from './manor-amenities.js';
// Building the manor (BD-211): a plan of projects, a building site where both of you lay a foundation stone,
// anyone delivers materials, then half a day to a day of work, and a celebration on the blackboard.
// Shared by the browser and the API. Completion happens in `settleExpansion`, called from `tick`, so the
// browser's preview and the server agree on the moment.
import { homeLv3Complete, homeTerrainLevel, manorLv3Available, manorLv3Project, inPond, syncHomeProgress } from './home-expansion.js';
import { deliveredToHarbor } from './harbor-progress.js';
import { HARBOR_PROJECTS } from './harbor-projects.js';
import type { Garden } from './sim.js';
import { GardenError } from './sim.js';
import { ledger } from './economy.js';
import { FACTORIES, factoryLevel } from './industry.js';
import { EMERGENCY_CATALOG } from './market.js';
import { manorIslandPose, FARM, FLOWER_ISLET, GARDEN_ISLET, FACTORY, HOME, ISLAND_DESIGN, type Island, type IslandId } from './islands.js';
import { have, take, materialOf, isMaterial, type MaterialId, type Stock } from './materials.js';

export type ProjectId = import('./harbor-projects.js').HarborProjectId | 'manor_fountain' | 'manor_woodshop' | 'manor_observatory' | 'home_final_land' | 'home_landscape' | 'home_land' | 'home_cottage' | 'home_pond' | 'farm' | 'pigsty' | 'barn' | 'factory' | 'sawmill' | 'brick_kiln' | 'glass_workshop' | 'resource-beach' | 'resource-volcano' | 'resource-snow' | 'refinery' | 'factory_2' | 'volcano_anchor' | 'blacksmith' | 'mixer' | `${import('./industry.js').AdvancedFactory}_${2 | 3}` | 'runway_1' | 'runway_2' | 'runway_3' | 'airport_terminal' | 'airport_tower' | 'airport_hangar' | 'resource-tropical';
export interface ProjectInfo {
  id: ProjectId;
  name: string;
  blurb: string;
  /** The island it is built on (a new island appears when it is done) and the level it brings that island to. */
  island: IslandId;
  level: number;
  petals: number;
  materials: Stock;
  hours: number;
  requires: ProjectId[];
  /** Not offered yet: hidden from the plan board and refused by layStone (a built one keeps working). */
  closed?: true;
  /** First airport segment waits for actual tier-three supply; no fabricated production source. */
  airportStart?: true;
  /** Purchased resource aircraft is separate from the passenger service. */
  freighter?: true;
  harborDelivery?: import('./lighthouse-freight.js').FreightVehicle;
}
/** Each step takes roughly one to two weeks of the two of you playing normally (see tests/expansion.test.ts). */
export const PROJECTS: ProjectInfo[] = [
  // BD-212 first-pass test prices; final balance remains subject to BD-295 evidence.
  { id: 'home_land', name: '主岛地皮外扩', blurb: '沿旧花园外缘长出一圈草地，原来的家与花圃留在原地', island: HOME, level: 1, petals: 120, materials: { wood: 20, stone: 14 }, hours: 18, requires: ['farm'] },
  // Route D requires the user's expanded cottage in the existing Blender source before opening this step.
  // Approved Lv3 bills.
  { id: 'manor_fountain', name: '庭院喷泉', blurb: '独立选建的石砌喷泉，点水盘切换水景', island: HOME, level: 3, petals: 120, materials: { stone: 16, brick: 4 }, hours: 12, requires: ['home_landscape'] },
  { id: 'manor_woodshop', name: '木工作坊', blurb: '在工作台把仓库里的材料做成可以自由摆放的手作', island: HOME, level: 3, petals: 160, materials: { plank: 12, stone: 8 }, hours: 12, requires: ['home_landscape'] },
  { id: 'manor_observatory', name: '小观星台', blurb: '独立选建的小观星台，给两个人留一处看夜空的地方', island: HOME, level: 3, petals: 180, materials: { plank: 8, brick: 8, stone: 10 }, hours: 16, requires: ['home_landscape'] },
  { id: 'home_final_land', name: '最后一圈地皮', blurb: '保留原有布置，为庄园留出最后一圈草坪', island: HOME, level: 2, petals: 400, materials: { plank: 10, brick: 8, stone: 12 }, hours: 24, requires: ['home_land','home_cottage','home_pond','factory','sawmill','brick_kiln'] },
  { id: 'home_landscape', name: '庄园景观整理', blurb: '铺设环岛小径与湖边栈道，保留草坪与三处预留用地', island: HOME, level: 3, petals: 400, materials: { plank: 10, brick: 7, stone: 8 }, hours: 24, requires: ['home_final_land'] },
  { id: 'home_cottage', name: '小屋扩建', blurb: '升级钟楼小屋外观，保留熟悉的入口与室内', island: HOME, level: 1, petals: 160, materials: { wood: 26, stone: 10 }, hours: 24, requires: ['home_land'] },
  { id: 'home_pond', name: '池塘扩建', blurb: '向外圈延展水岸，让鱼儿有更宽的活动空间', island: HOME, level: 1, petals: 110, materials: { wood: 10, stone: 20 }, hours: 12, requires: ['home_land'] },
  ...HARBOR_PROJECTS,
  ...([1, 2, 3] as const).map((n): ProjectInfo => ({
    id: `runway_${n}`, name: `跑道第 ${n} 段`, blurb: n === 3 ? '把最后一段接好，让云间跑道连成一线' : '在远处的云间铺设一段跑道，保留未来航站楼与机库的位置',
    island: `runway-${n}`, level: 1, petals: 300, materials: { cement: 24, asphalt: 18, steel: 12 }, hours: 24,
    requires: n === 1 ? ['factory', 'barn', 'mixer_2', 'blacksmith_2'] : [n === 2 ? 'runway_1' : 'runway_2'], ...(n === 1 ? { airportStart: true } : {}),
  })),
  { id: 'airport_terminal', name: '小航站楼', blurb: '为旅行机准备候机与接机的地方', island: 'runway-2', level: 1,
    petals: 160, materials: { glass: 12, steel: 8, brick: 12 }, hours: 12, requires: ['runway_3', 'glass_workshop'] },
  { id: 'airport_tower', name: '机场塔台', blurb: '管理起降，开放旅行与伙伴进口', island: 'runway-2', level: 1,
    petals: 120, materials: { glass: 8, steel: 6, brick: 12 }, hours: 12, requires: ['airport_terminal'] },
  { id: 'airport_hangar', name: '机库', blurb: '为停靠的飞机准备独立机库', island: 'runway-2', level: 1,
    petals: 200, materials: { glass: 8, steel: 12, brick: 16, cement: 8 }, hours: 24, requires: ['airport_tower'] },
  { id: 'farm', name: '农场岛', blurb: '吊桥那头的一座小岛，先盖一间鸡舍，养三只母鸡', island: 'farm', level: 1, petals: 150, materials: { wood: 24, stone: 18 }, hours: 12, requires: [] },
  { id: 'pigsty', name: '猪圈', blurb: '农场上的猪圈和泥坑，住进两只小猪', island: 'farm', level: 2, petals: 120, materials: { wood: 20, stone: 10, egg: 6 }, hours: 12, requires: ['farm'] },
  { id: 'barn', name: '牛棚', blurb: '一座小红牛棚和一头奶牛，晚上可以喝到新鲜牛奶', island: 'farm', level: 3, petals: 180, materials: { wood: 30, stone: 16, egg: 8, fertilizer: 6 }, hours: 24, requires: ['pigsty'] },
  { id: 'factory', name: '工厂岛', blurb: '云那头的工业小岛，有工厂装卸缓冲，可以自己选先建哪间工厂', island: 'factory', level: 1, petals: 220, materials: { wood: 36, stone: 28, fertilizer: 8 }, hours: 24, requires: ['barn'] },
  { id: 'sawmill', name: '锯木坊', blurb: '木头慢慢锯成木板，五分钟做好一块', island: 'factory', level: 1, petals: 80, materials: { wood: 12, stone: 8 }, hours: 12, requires: ['factory'] },
  { id: 'resource-beach', name: '海滩山林岛', blurb: '远方的山林与沙滩，预留采集点和港口的位置', island: 'resource-beach', level: 1, petals: 200, materials: { wood: 24, stone: 20 }, hours: 12, requires: ['factory', 'sailboat_platform_1'] },
  { id: 'factory_2', name: '工业港二区', blurb: '向外扩建港区，预留炼油工位与飞艇接驳平台', island: 'factory', level: 2, petals: 240, materials: { plank: 16, brick: 16, glass: 8 }, hours: 12, requires: ['resource-beach', 'sawmill', 'brick_kiln', 'glass_workshop'] },
  { id: 'volcano_anchor', name: '工业港飞艇锚台', blurb: '建造接收飞艇货物的独立暂存与装卸平台', island: 'factory', level: 2, petals: 100, materials: { plank: 8, brick: 8 }, hours: 12, requires: ['factory_2'] },
  { id: 'resource-volcano', name: '火山金属岛', blurb: '云上的火山岩岛，独立建设矿场、油井与飞艇设施', island: 'resource-volcano', level: 1, petals: 300, materials: { plank: 12, brick: 12 }, hours: 12, requires: ['resource-beach', 'factory_2', 'volcano_anchor'] },
  { id: 'resource-tropical', name: '热带种子岛', blurb: '采集种子与培育灵植，经货机和机场栈桥供给工业港', island: 'resource-tropical', level: 1, petals: 360, materials: { plank: 16, brick: 16, steel: 8, glass: 8 }, hours: 24, requires: ['resource-snow', 'factory_3', 'runway_3', 'airport_terminal', 'airport_tower', 'airport_platform_1'], freighter: true },
  { id: 'resource-snow', name: '冰雪矿产岛', blurb: '云海之上的雪山，矿石沿缆索运往工业港', island: 'resource-snow', level: 1, petals: 260, materials: { plank: 12, brick: 12, metal: 6 }, hours: 12, requires: ['resource-volcano', 'factory_2', 'cable_platform_1'], harborDelivery: 'lava-airship' },
  { id: 'refinery', name: '炼油设施', blurb: '港内原油炼成燃油后，由火车送回中央仓库', island: 'factory', level: 1, petals: 160, materials: { plank: 8, brick: 8 }, hours: 12, requires: ['resource-volcano', 'factory', 'factory_2', 'brick_kiln'] },
  { id: 'blacksmith', name: '铁匠铺', blurb: '在港内把金属矿锻成金属件，为后续交通备料', island: 'factory', level: 2, petals: 160, materials: { plank: 12, brick: 12 }, hours: 12, requires: ['factory', 'factory_2', 'resource-volcano'] },
  { id: 'mixer', name: '混合站', blurb: '用砖块与石头拌制水泥，升级后可以制作跑道沥青', island: 'factory', level: 2, petals: 160, materials: { plank: 10, brick: 12 }, hours: 12, requires: ['factory', 'factory_2', 'brick_kiln'] },
  ...(['blacksmith', 'mixer', 'refinery'] as const).flatMap(id => ([2, 3] as const).map((n): ProjectInfo => ({
    id: `${id}_${n}`, name: `${{ blacksmith: '铁匠铺', mixer: '混合站', refinery: '炼油设施' }[id]} Lv${n}`,
    blurb: n === 2 ? (id === 'refinery' ? '批量翻倍，提高炼油速度' : '批量翻倍、加工提速，开放进阶配方') : '扩大到三倍批量，进一步提高生产速度',
    island: 'factory', level: 2, petals: n === 2 ? 160 : 360,
    materials: n === 2 ? { plank: 8, brick: 8, metal: 4 } : { brick: 12, glass: 8, metal: 8 },
    hours: n === 2 ? 12 : 24, requires: ['factory', n === 2 ? id : `${id}_2`, 'blacksmith'],
  }))),
  { id: 'brick_kiln', name: '砖窑', blurb: '把石头烧成暖红色的砖块', island: 'factory', level: 1, petals: 80, materials: { wood: 8, stone: 12 }, hours: 12, requires: ['factory'] },
  { id: 'glass_workshop', name: '玻璃坊', blurb: '把仓库里的沙子在炉火里熔成玻璃', island: 'factory', level: 1, petals: 80, materials: { wood: 10, stone: 10 }, hours: 12, requires: ['factory', 'resource-beach'] },
];
export const projectOf = (id: string) => PROJECTS.find((p) => p.id === id);

export interface Site {
  project: ProjectId;
  amenityLayout?: 2;
  openedAt: number;
  /** New landscaping sites use shared stones. Existing sites keep their original opener rule. */
  pairedFoundation?: true;
  /** Who laid a foundation stone, and when. */
  stones: Record<string, number>;
  /** Materials (and petals) delivered so far; anyone can deliver, a little at a time. */
  delivered: Stock & { petals?: number };
  /** Set once every member laid a stone and everything is delivered. */
  startedAt: number | null;
  readyAt: number | null;
}
export interface Built { amenityLayout?: 2; project: ProjectId; at: number; by: string[]; names: string[] }
export interface ManorFoundation { at: number; by: string[]; names: string[] }
export interface Expansion {
  site: Site | null;
  /** The second job is present only while the manor and factory are both occupied. */
  parallelSite?: Site;
  built: Built[];
  lv3Foundation?: ManorFoundation;
}
export const emptyExpansion = (): Expansion => ({ site: null, built: [] });

export const isBuilt = (g: Pick<Garden, 'expansion'>, id: ProjectId) => g.expansion.built.some((b) => b.project === id);
const FARM_PRODUCERS: Partial<Record<MaterialId, ProjectId>> = { egg: 'farm', fertilizer: 'pigsty', milk: 'barn' };
type ProjectGarden = Pick<Garden, 'expansion'> & Partial<Pick<Garden, 'islands' | 'warehouse' | 'freight' | 'tropicalIsland' | 'test'>>;
const RUNWAY_SAMPLES = ['cement', 'steel', 'asphalt'] as const;
const airportSupplyIslands = (g: ProjectGarden['islands']) => (g?.filter(i => ['farm', 'factory', 'mine'].includes(i.theme)).length ?? 0) >= 2;
const missingRunwaySamples = (w: ProjectGarden['warehouse']) => RUNWAY_SAMPLES.filter(id => !w || have(w, id) <= 0);
const freightVehicleName: Record<NonNullable<ProjectInfo['harborDelivery']>, string> = {
  'flying-sailboat': '帆船', 'lava-airship': '飞艇', 'cargo-plane': '货机', train: '火车', 'cable-car': '缆车',
};

/** A project must have a source for every material before it takes the shared site. */
function missingMaterialSource(g: Pick<Garden, 'expansion'>, p: ProjectInfo) {
  return (Object.entries(p.materials) as [MaterialId, number][]).find(([id, n]) => {
    if (n <= 0 || Object.hasOwn(EMERGENCY_CATALOG, id)) return false;
    const farm = FARM_PRODUCERS[id];
    if (farm && isBuilt(g, farm)) return false;
    return !FACTORIES.some(f => f.recipes.some(r => r.output === id && (r.level ?? 1) <= factoryLevel(g, f.id)));
  })?.[0];
}

export const projectClosed = (g: Partial<Pick<Garden, 'test'>>, p: ProjectInfo) =>
  p.closed === true || (manorLv3Project(p.id) && !manorLv3Available(g));

function projectStartError(g: ProjectGarden, p: ProjectInfo) {
  if (isBuilt(g, p.id)) return '这一项已经盖好啦';
  if (projectClosed(g, p)) return '这一项暂时还不能开工';
  const waiting = p.requires.filter(r => !isBuilt(g, r));
  // Name the missing buildings only when they sit on islands the garden already shows (no spoilers for unseen islands).
  if (waiting.length) return waiting.every(r => g.islands?.some(i => i.id === projectOf(r)!.island))
    ? `还要先建成${waiting.map(r => projectOf(r)!.name).join('、')}` : '还要先完成前面的扩建';
  if (manorLv3Project(p.id) && p.id !== 'home_final_land' && !isBuilt(g, 'home_final_land')) {
    return '请先完成最后一圈地皮';
  }
  if (p.airportStart) {
    if (!airportSupplyIslands(g.islands)) return '请先建成两座提供材料的外围岛屿';
    const samples = missingRunwaySamples(g.warehouse);
    if (samples.length) return `中央仓库还需各备至少 1 份：${samples.map(id => materialOf(id)!.name).join('、')}`;
  }
  if (p.harborDelivery && !deliveredToHarbor(g, p.harborDelivery)) {
    return `请先让${freightVehicleName[p.harborDelivery]}运货到工业港，并完成至少一次卸货`;
  }
  if (p.freighter && (g.tropicalIsland?.purchasedAt === undefined || g.tropicalIsland.facilities.plane.level <= 0)) {
    return '请先在机场的航空货运面板购买货机';
  }
  const missing = missingMaterialSource(g, p);
  if (missing) return `请先解锁${materialOf(missing)!.name}的来源再开工`;
}

export const PARALLEL_SITE_CAPABILITY = 'parallel-construction';

export const constructionSiteOn = (expansion: Expansion, island: IslandId) =>
  activeSites(expansion).find(site => siteIsland(site) === island);

function blockingSite(expansion: Expansion, island: IslandId) {
  return activeSites(expansion).find(site => {
    const other = siteIsland(site);
    return !(other === HOME && island === FACTORY || other === FACTORY && island === HOME);
  });
}

/** Projects that can be started now given the prerequisites, material sources and shared site. */
export function availableProjects(g: ProjectGarden) {
  return PROJECTS.filter(p => !blockingSite(g.expansion, p.island) && !projectStartError(g, p));
}
/** Projects whose listed prerequisites are built but which still wait on a logistics gate, with the reason. */
export function constructionWaiting(g: ProjectGarden): { project: ProjectInfo; reason: string }[] {
  const out: { project: ProjectInfo; reason: string }[] = [];
  for (const p of PROJECTS) {
    if (blockingSite(g.expansion, p.island) || isBuilt(g, p.id) || projectClosed(g, p) || !p.requires.every(id => isBuilt(g, id))) continue;
    const reason = projectStartError(g, p);
    if (reason) out.push({ project: p, reason });
  }
  return out;
}
/** Surface actionable logistics gates only once the visible construction prerequisites are met. */
export function constructionBlockers(g: ProjectGarden): string[] {
  return [...new Set(constructionWaiting(g).map(w => w.reason))];
}
/** Two working satellites and a real first delivery from the tier-three economy. */
export function airportSupplyReady(g: Partial<Pick<Garden, 'islands' | 'warehouse' | 'freight' | 'tropicalIsland'>>) {
  return airportSupplyIslands(g.islands) && !missingRunwaySamples(g.warehouse).length;
}
/** Completion is the only authority for the inaugural flight and its durable date. */
export function airportOpened(g: Pick<Garden, 'expansion'>): Built | undefined {
  if (!(['runway_1', 'runway_2', 'runway_3'] as const).every(id => isBuilt(g, id))) return;
  return g.expansion.built.find(b => b.project === 'runway_3');
}
/** What a site still needs: petals and materials, by kind. */
export function remaining(site: Site) {
  const p = projectOf(site.project)!;
  const out: Stock & { petals?: number } = {};
  const left = (need: number, got = 0) => Math.max(0, need - got);
  if (left(p.petals, site.delivered.petals)) out.petals = left(p.petals, site.delivered.petals);
  for (const [id, n] of Object.entries(p.materials) as [MaterialId, number][]) if (left(n, site.delivered[id])) out[id] = left(n, site.delivered[id]);
  return out;
}
export const fullyDelivered = (site: Site) => Object.keys(remaining(site)).length === 0;
/** 0..1 of everything delivered, counting each petal and each material as one. */
export function deliveredShare(site: Site) {
  const p = projectOf(site.project)!;
  const need = p.petals + Object.values(p.materials).reduce((a, b) => a + (b ?? 0), 0);
  const left = Object.values(remaining(site)).reduce((a, b) => a + (b ?? 0), 0);
  return need ? 1 - left / need : 1;
}
export function remainingConstruction(expansion: Expansion) {
  const total: ReturnType<typeof remaining> = {};
  for (const site of activeSites(expansion)) {
    for (const [id, amount] of Object.entries(remaining(site)) as [MaterialId | 'petals', number][]) {
      total[id] = (total[id] ?? 0) + amount;
    }
  }
  return total;
}
/** Who still has to lay a stone (every member of the garden lays one). */
export const stonesMissing = (g: Pick<Garden, 'members' | 'expansion'>, site = g.expansion.site) =>
  site && siteUsesSharedFoundation(site) ? g.members.filter(m => !Object.hasOwn(site.stones, m.id)).map(m => m.id) : [];
/** 0..1 through the building work (0 before it starts). */
export function buildProgress(site: Site, now: number) {
  if (!site.startedAt || !site.readyAt) return 0;
  return Math.max(0, Math.min(1, (now - site.startedAt) / (site.readyAt - site.startedAt)));
}

export const homeSubproject = (id: string) => id === 'home_cottage' || id === 'home_pond';
export const siteUsesSharedFoundation = (site: Site) =>
  !homeSubproject(site.project) && (site.project !== 'home_landscape' || site.pairedFoundation === true);

/** Record the opening ceremony once, independently of donations and the construction clock. */
export function recordManorFoundation(g: Pick<Garden, 'expansion' | 'members'>, now: number) {
  const s = activeSites(g.expansion).find(site => site.project === 'home_final_land');
  if (!s || g.expansion.lv3Foundation || stonesMissing(g, s).length) return;
  const members = g.members.filter(m => Object.hasOwn(s.stones, m.id));
  if (members.length) g.expansion.lv3Foundation = { at: now, by: members.map(m => m.id), names: members.map(m => m.nick) };
}

/** Work starts the moment the last stone is laid and the last delivery is in. */
function maybeStart(g: Garden, s: Site, now: number) {
  if (s.startedAt || stonesMissing(g, s).length || !fullyDelivered(s)) return;
  s.startedAt = now;
  s.readyAt = now + projectOf(s.project)!.hours * 3600_000;
}

/** Finishes a site whose work is over: the island appears (or grows) and both names go in the album. */
export function settleExpansion(g: Garden, now: number, project?: ProjectId) {
  const s = activeSites(g.expansion)
    .filter(site => site.readyAt && site.readyAt <= now && (project === undefined || site.project === project))
    .sort((a, b) => a.readyAt! - b.readyAt!)[0];
  if (!s?.readyAt || s.readyAt > now) return null;
  const p = projectOf(s.project)!;
  const by = Object.keys(s.stones);
  const built: Built = { project: p.id, ...(s.amenityLayout ? { amenityLayout: s.amenityLayout } : {}), at: s.readyAt, by, names: by.map((id) => g.members.find((m) => m.id === id)?.nick ?? '') };
  g.expansion.built.push(built);
  if (s === g.expansion.site) g.expansion.site = g.expansion.parallelSite ?? null;
  delete g.expansion.parallelSite;
  const island = g.islands.find((i) => i.id === p.island);
  if (p.island === HOME) syncHomeProgress(g);
  else if (island) island.level = Math.max(island.level, p.level);
  else if (ISLAND_DESIGN[p.island]) g.islands.push({ ...ISLAND_DESIGN[p.island], at: { ...ISLAND_DESIGN[p.island].at }, level: p.level });
  return built;
}

/** Lay my foundation stone (the first stone opens the site for a project). */
export function layStone(g: Garden, who: string, project: ProjectId, now: number) {
  const p = projectOf(project);
  if (!p) throw new GardenError('没有这个扩建项目');
  let site = activeSites(g.expansion).find(site => site.project === project);
  if (!site) {
    const occupied = blockingSite(g.expansion, p.island);
    if (occupied) throw new GardenError(`工地上正在盖${projectOf(occupied.project)!.name}，盖好了再开始下一项`);
    const blocked = projectStartError(g, p);
    if (blocked) throw new GardenError(blocked);
    const amenity = (Object.keys(AMENITIES) as Amenity[]).find(k=>AMENITIES[k].project===project);
    if(amenity && LANDSCAPE.some(o => o.island===HOME && o.kind!=='grass' && !g.cleared.includes(o.id) && !sceneryThinned(o, homeTerrainLevel(g), true) && inAmenity(o.x,o.z,amenity,o.radius))) throw new GardenError('规划用地上还有环境物件，请先整理再建造');
    const neighbour = amenity && amenityNeighbour(g, amenity);
    if (neighbour) {
      const name = projectOf(AMENITIES[neighbour].project)!.name;
      throw new GardenError(`${name}还在原来的位置，占着这块规划用地。先移开${name}新用地上的摆放物，它就会搬过去`);
    }
    if(amenity && amenityOccupied(g, amenity)) throw new GardenError('规划用地上还有摆放物，请先移开再建造');
    if (project === 'home_pond' && [...g.decor, ...g.trees, ...(g.pet?.bed ? [g.pet.bed] : [])].some(o => (o.island ?? HOME) === HOME && inPond(o.x, o.z, 2, .45) && !inPond(o.x, o.z, 1, .45))) throw new GardenError('新水岸上还有摆放的物品，请先移到草地上再扩建池塘');
    site = { project, ...newAmenityLayout(project), ...(project === 'home_landscape' ? { pairedFoundation: true as const } : {}), openedAt: now, stones: {}, delivered: {}, startedAt: null, readyAt: null };
    if (g.expansion.site) g.expansion.parallelSite = site;
    else g.expansion.site = site;
  }
  if (Object.hasOwn(site.stones, who)) throw new GardenError('你已经放过奠基石了');
  site.stones[who] = now;
  recordManorFoundation(g, now);
  maybeStart(g, site, now);
}

/** Bring petals or materials from the warehouse to the site (as much as is still needed and you have). */
export function deliver(g: Garden, what: MaterialId | 'petals', n: number, now: number, who: string | null = null, project?: ProjectId) {
  const sites = activeSites(g.expansion);
  if (!sites.length) throw new GardenError('现在没有在盖的东西');
  // An older client can identify the destination implicitly only before the first site completes.
  if (project === undefined && (sites.length !== 1 || g.expansion.built.length)) throw new GardenError('无法确认要捐给哪个工地，请刷新页面后再送材料或花瓣');
  const s = project === undefined ? sites[0] : sites.find(site => site.project === project);
  if (!s) throw new GardenError('工地已经换了，请查看当前工程再送材料');
  if (s.startedAt) throw new GardenError('材料都送齐了，正在施工');
  const need = remaining(s)[what] ?? 0;
  if (!need) throw new GardenError('这样已经够了');
  if (!Number.isInteger(n) || n <= 0) throw new GardenError('要送多少？');
  const previous = s.delivered[what] ?? 0;
  if (what === 'petals') {
    const k = Math.min(n, need, g.petals);
    if (!k) throw new GardenError('花瓣不够了');
    g.petals -= k;
    s.delivered.petals = (s.delivered.petals ?? 0) + k;
  } else {
    if (!isMaterial(what)) throw new GardenError('没有这种材料');
    const k = Math.min(n, need, have(g.warehouse, what));
    if (!k) throw new GardenError(`仓库里没有${materialOf(what)!.name}了`);
    take(g.warehouse, what, k);
    s.delivered[what] = (s.delivered[what] ?? 0) + k;
  }
  const total = s.delivered[what] ?? 0;
  const amount = total - previous;
  ledger({ id: `construction:${s.project}:deliver:${what}:${total}`, at: now, kind: 'donate', resource: what,
    amount, from: what === 'petals' ? 'shared:petals' : 'shared:warehouse', to: `sink:construction:${s.project}`,
    actor: who, reason: 'deliver', ref: { project: s.project } });
  maybeStart(g, s, now);
}

/** The construction site's spot: on the island being built (or grown), near its dock. */
export const siteIsland = (site: Pick<Site, 'project'>) => projectOf(site.project)?.island ?? HOME;

/**
 * The islands to show, frame and fly to: the built ones, plus a new island whose building site is open (its ground
 * and the site already stand there, level 0, before it joins `g.islands` on completion).
 */
export function shownIslands(g: Pick<Garden, 'islands' | 'expansion'>): Island[] {
  const terrainLevel = homeTerrainLevel(g);
  const withPose = (i: Island): Island => i.id === HOME
    ? { ...i, terrainLevel }
    : { ...i, ...manorIslandPose(i.id, terrainLevel), ...(i.id === FLOWER_ISLET ? { terrainLevel } : {}) };
  const islands = g.islands.map(withPose);
  if (terrainLevel >= 3 && homeLv3Complete(g) && islands.some(i => i.id === FARM)
    && !islands.some(i => i.id === GARDEN_ISLET)) islands.push({ ...ISLAND_DESIGN[GARDEN_ISLET], level: 1 });
  for (const site of activeSites(g.expansion)) {
    const id = siteIsland(site);
    if (ISLAND_DESIGN[id] && !islands.some(i => i.id === id)) islands.push(withPose({ ...ISLAND_DESIGN[id], level: 0 }));
  }
  return islands;
}
