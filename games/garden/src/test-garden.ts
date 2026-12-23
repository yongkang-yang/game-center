import { LANDSCAPE } from './landscape.js';
import { AMENITIES, newAmenityLayout, amenityClear, amenityOccupied, type Amenity } from './manor-amenities.js';
// Operator test gardens: ordinary gardens flagged `test`, where an operator can skip the usual limits to try
// features (including expansions players cannot open yet). Cheats only ever run on a test garden, and only
// through the operator endpoint (api/garden/operator.ts); a player's garden is never touched by them.
import { GardenError, applyAll, applyWeather, type Garden } from './sim.js';
import { PROJECTS, projectOf, isBuilt, settleExpansion, recordManorFoundation, type ProjectId } from './expansion.js';
import { MATERIALS, freeSP, SP, store, have, type MaterialId } from './materials.js';
import { HOME, ISLAND_DESIGN, MAX_LEVEL } from './islands.js';
import { TANK_CAPACITY, settleLighthouse } from './lighthouse.js';
import { departFreight, settleFreight, type FreightRoute } from './lighthouse-freight.js';
import { hasIndustry, factoryBuilt, ordersFor } from './industry.js';
import { FACILITIES as SNOW_FACILITIES, SNOW, settleSnow } from './snow-island.js';
import { FACILITIES as TROPICAL_FACILITIES, TROPICAL, settleTropical } from './tropical-island.js';
import { FACILITIES as VOLCANO_FACILITIES, VOLCANO, settleVolcano } from './volcano-island.js';
import { MANOR_LV3_OPTIONAL } from './home-expansion.js';
import { LEG_MS } from './railway.js';

export type TestCheat =
  | { kind: 'tropical'; level: 1 | 2 | 3 }
  | { kind: 'airport'; state: 'ready' }
  | { kind: 'homeStage'; state: 'land' | 'pond' | 'complete' | 'lv3ready' | 'lv3land' | 'lv3complete' | 'lv3amenities' }  | { kind: 'harbor'; state: 'lv1' | 'lv2' | 'lv3' }
  | { kind: 'snow'; level: 1 | 2 | 3 }
  | { kind: 'industry'; level: 1 | 2 | 3 }
  | { kind: 'volcano'; level: 1 | 2 | 3 }
  | { kind: 'petals' }
  | { kind: 'materials' }
  | { kind: 'finishSite' }
  | { kind: 'buildNext' }
  | { kind: 'maxLevels' }
  | { kind: 'lighthouseFuel'; state: 'full' | 'empty' | 'low' }
  | { kind: 'weather'; state: 'clear' | 'thunder' }
  | { kind: 'freight'; state: 'storm' | 'outage' }
  | { kind: 'railway'; state: 'load' | 'produce' | 'advance' }
  | { kind: 'warehouse'; state: 'full' | 'empty' | 'delivery' }
  | { kind: 'advanceMinute' }
  | { kind: 'skip'; hours: number };

export const TEST_PETALS = 99_999;

/** Moves a test garden's clock: the server serves it `skew` ms in the future. */
export const testNow = (g: Pick<Garden, 'testSkew'>, real = Date.now()) => real + (g.testSkew ?? 0);

/** The next project in build order whose prerequisites are done, including ones not yet offered to players. */
export function nextTestProject(g: Garden): ProjectId | null {
  return PROJECTS.find((p) => !isBuilt(g, p.id) && p.requires.every((r) => isBuilt(g, r)))?.id ?? null;
}

/** Completes the current construction site at once: every stone laid, everything delivered, work done. */
function finishSite(g: Garden, now: number) {
  const s = g.expansion.site;
  if (!s) throw new GardenError('现在没有在盖的东西');
  const p = projectOf(s.project)!;
  const liveSite = Object.keys(s.stones).length > 0;
  for (const m of g.members) s.stones[m.id] ??= now;
  if (liveSite) recordManorFoundation(g, now);
  s.delivered = { ...p.materials, petals: p.petals };
  s.startedAt = now - p.hours * 3600_000;
  s.readyAt = now;
  return settleExpansion(g, now, s.project);
}

function clearFixtureAmenityScenery(g: Garden) {
  for (const item of LANDSCAPE) {
    if (item.island === HOME && !amenityClear(g, item.x, item.z, item.radius) && !g.cleared.includes(item.id)) g.cleared.push(item.id);
  }
}

export function applyTestCheat(g: Garden, cheat: TestCheat, now: number) {
  if (g.test !== true) throw new GardenError('只有测试花园可以这样做');
  validateTestCheat(cheat);
  switch (cheat.kind) {
    case 'tropical': {
      const ids: ProjectId[] = ['factory', 'factory_2', 'factory_3', 'resource-beach', 'resource-volcano', 'resource-snow', 'cable_platform_1', 'runway_1', 'runway_2', 'runway_3', 'airport_terminal', 'airport_tower', 'airport_platform_1', TROPICAL];
      for (const project of ids) if (!isBuilt(g, project)) g.expansion.built.push({ project, at: now, by: [g.members[0].id], names: [g.members[0].nick] });
      for (const id of ['factory', 'resource-snow', TROPICAL, 'runway-1', 'runway-2', 'runway-3']) if (!g.islands.some(i => i.id === id)) g.islands.push({ ...ISLAND_DESIGN[id], at: { ...ISLAND_DESIGN[id].at }, level: id === 'factory' ? 3 : 1 });
      g.islands.find(i => i.id === 'factory')!.level = 3; g.railway.enabled = true;
      g.tropicalIsland.purchasedAt ??= now;
      for (const id of TROPICAL_FACILITIES) {
        const f = g.tropicalIsland.facilities[id];
        if (f.level < cheat.level) f.construction = { target: cheat.level, startedAt: now, readyAt: now, by: g.members[0].id };
      }
      settleTropical(g, now);
      return `热带采集、装卸与独立货机至少 Lv${cheat.level}；库存、生产序号、在途、桥面交接与旅行机任务保留`;
    }
    case 'airport': {
      const ids: ProjectId[] = ['factory', 'glass_workshop', 'runway_1', 'runway_2', 'runway_3', 'airport_terminal', 'airport_tower'];
      for (const project of ids) if (!isBuilt(g, project)) g.expansion.built.push({ project, at: now, by: [g.members[0].id], names: [g.members[0].nick] });
      for (const id of ['runway-1', 'runway-2', 'runway-3'] as const) if (!g.islands.some(i => i.id === id)) g.islands.push({ ...ISLAND_DESIGN[id], at: { ...ISLAND_DESIGN[id].at }, level: 1 });
      return '机场航站楼与塔台已准备好；旅行、进口、明信片与其他在途货物保留';
    }
    case 'homeStage': {
      if (g.expansion.site) throw new GardenError('请先完成当前工地');
      const lv3 = cheat.state.startsWith('lv3');
      const ids: ProjectId[] = ['farm', 'home_land'];
      if (cheat.state !== 'land') ids.push('home_pond');
      if (cheat.state === 'complete' || lv3) ids.push('home_cottage');
      if (lv3) ids.push('pigsty', 'barn', 'factory', 'sawmill', 'brick_kiln');
      if (lv3 && cheat.state !== 'lv3ready') ids.push('home_final_land');
      if (cheat.state === 'lv3complete' || cheat.state === 'lv3amenities') ids.push('home_landscape');
      if (cheat.state === 'lv3amenities') {
        if ((Object.keys(AMENITIES) as Amenity[]).some(kind => !isBuilt(g, AMENITIES[kind].project) && amenityOccupied(g, kind))) {
          throw new GardenError('规划用地上还有摆放物，请先移开再预览');
        }
        ids.push(...MANOR_LV3_OPTIONAL);
      }
      for (const id of ids) if (!isBuilt(g, id)) {
        g.expansion.site = { project: id, ...newAmenityLayout(id), openedAt: now, stones: {}, delivered: {}, startedAt: null, readyAt: null };
        finishSite(g, now);
      }
      if (cheat.state === 'lv3amenities') clearFixtureAmenityScenery(g);
      return lv3 ? '主岛三级测试状态已准备好，可在「建设」查看当前计划' : cheat.state === 'complete' ? '主岛二级全部完工，已启用新小屋外壳' : '主岛子工程测试状态已准备好';
    }
    case 'harbor': {
      const level = Number(cheat.state.slice(-1));
      const ids: ProjectId[] = ['factory', 'sawmill', 'brick_kiln', 'glass_workshop', 'sailboat_platform_1'];
      if (level >= 2) ids.push('factory_2', 'cable_platform_1', 'sailboat_platform_2', 'cable_platform_2');
      if (level >= 3) ids.push('factory_3', 'runway_1', 'runway_2', 'runway_3', 'sailboat_platform_3', 'cable_platform_3', 'airport_platform_1', 'airport_platform_2', 'airport_platform_3');
      for (const project of ids) if (!isBuilt(g, project)) g.expansion.built.push({ project, at: now, by: [g.members[0].id], names: [g.members[0].nick] });
      const island = g.islands.find(i => i.id === 'factory');
      if (island) island.level = Math.max(island.level, level); else g.islands.push({ ...ISLAND_DESIGN.factory, level });
      return '工业港测试场景已准备好，未修改库存或正在运输的货物';
    }
    case 'volcano': {
      for (const id of ['factory', 'brick_kiln', 'factory_2', 'volcano_anchor', 'resource-beach', VOLCANO, 'refinery'] as const) {
        if (!isBuilt(g, id)) g.expansion.built.push({ project: id, at: now, by: [g.members[0].id], names: [g.members[0].nick] });
      }
      for (const id of ['factory', VOLCANO]) if (!g.islands.some(i => i.id === id)) g.islands.push({ ...ISLAND_DESIGN[id], at: { ...ISLAND_DESIGN[id].at }, level: id === 'factory' ? 2 : 1 });
      g.islands.find(i => i.id === 'factory')!.level = 2;
      g.railway.depot.capacitySP ??= 160;
      for (const id of VOLCANO_FACILITIES) {
        const f = g.volcanoIsland.facilities[id];
        if (f.level >= cheat.level) continue;
        f.construction = { target: cheat.level, startedAt: now, readyAt: now, by: g.members[0].id };
      }
      settleVolcano(g, now);
      g.petals = TEST_PETALS; g.lighthouse.tank = 3; g.lighthouse.fuel = TANK_CAPACITY[3];
      return `火山岛设施至少 V${cheat.level}；本地库存、在途及生产序号保留，可推进时间查看物流`;
    }
    case 'snow': {
      for (const project of ['factory', 'factory_2', 'resource-beach', 'resource-volcano', 'cable_platform_1', SNOW] as const) {
        if (!isBuilt(g, project)) g.expansion.built.push({ project, at: now, by: [g.members[0].id], names: [g.members[0].nick] });
      }
      for (const id of ['factory', SNOW]) if (!g.islands.some(i => i.id === id)) g.islands.push({ ...ISLAND_DESIGN[id], at: { ...ISLAND_DESIGN[id].at }, level: id === 'factory' ? 2 : 1 });
      g.islands.find(i => i.id === 'factory')!.level = Math.max(2, g.islands.find(i => i.id === 'factory')!.level);
      g.railway.enabled = true;
      for (const id of SNOW_FACILITIES) {
        const f = g.snowIsland.facilities[id];
        if (f.level < cheat.level) f.construction = { target: cheat.level, startedAt: now, readyAt: now, by: g.members[0].id };
      }
      settleSnow(g, now);
      return `冰雪设施至少 Lv${cheat.level}；已有库存、生产序号、订单与在途货物保留，可推进时间观察缆车`;
    }
    case 'industry': {
      const ids: ProjectId[] = ['factory', 'factory_2', 'resource-beach', 'resource-volcano', 'brick_kiln', 'blacksmith', 'mixer', 'refinery'];
      for (const id of ['blacksmith', 'mixer', 'refinery'] as const) {
        for (let level = 2; level <= cheat.level; level++) ids.push(`${id}_${level}` as ProjectId);
      }
      for (const project of ids) if (!isBuilt(g, project)) g.expansion.built.push({ project, at: now, by: [g.members[0].id], names: [g.members[0].nick] });
      if (!g.islands.some(i => i.id === 'factory')) g.islands.push({ ...ISLAND_DESIGN.factory, at: { ...ISLAND_DESIGN.factory.at }, level: 2 });
      g.islands.find(i => i.id === 'factory')!.level = Math.max(2, g.islands.find(i => i.id === 'factory')!.level);
      g.railway.enabled = true;
      g.railway.depot.capacitySP ??= 160;
      for (const [id, amount] of Object.entries({ ore: 12, brick: 9, stone: 12, crude: 6 })) store(g.railway.depot, id as MaterialId, Math.max(0, amount - have(g.railway.depot, id as MaterialId)));
      return `港内工坊至少 Lv${cheat.level}，列车已开启；现有订单、库存与在途货物保留`;
    }
    case 'petals':
      g.petals = TEST_PETALS;
      return '花瓣已补满';
    case 'materials': {
      const w = g.warehouse;
      w.level = 3;
      // fill every material evenly while the warehouse has room
      const ids = MATERIALS.map((m) => m.id as MaterialId);
      for (let round = 0; round < 200; round++) {
        let added = false;
        for (const id of ids) {
          const sp = SP[id] ?? 1;
          if (freeSP(w) >= sp * 5) { w.stock[id] = (w.stock[id] ?? 0) + 5; added = true; }
        }
        if (!added) break;
      }
      return '仓库已升到 3 级并装满各种材料';
    }
    case 'finishSite':
      finishSite(g, now);
      return '工地已完工';
    case 'buildNext': {
      if (!g.expansion.site) {
        const id = nextTestProject(g);
        if (!id) throw new GardenError('所有扩建都已经完成了');
        const amenity = (Object.keys(AMENITIES) as Amenity[]).find(kind => AMENITIES[kind].project === id);
        if (amenity && amenityOccupied(g, amenity)) throw new GardenError('规划用地上还有摆放物，请先移开再预览');
        g.expansion.site = { project: id, ...newAmenityLayout(id), openedAt: now, stones: {}, delivered: {}, startedAt: null, readyAt: null };
      }
      const built = finishSite(g, now);
      if (built && MANOR_LV3_OPTIONAL.some(id => id === built.project)) clearFixtureAmenityScenery(g);
      return `已建成：${projectOf(built!.project)!.name}`;
    }
    case 'maxLevels':
      for (const i of g.islands.filter(i => i.id !== HOME)) i.level = Math.max(i.level, MAX_LEVEL[i.theme] ?? i.level);
      if (g.lighthouse) { g.lighthouse.tank = 3; g.lighthouse.power = 3; }
      if (g.railway) g.railway.level = 3;
      g.warehouse.level = 3;
      return '外围岛屿、仓库、铁路和灯塔都已升到最高级';
    case 'lighthouseFuel':
      settleLighthouse(g, now); g.testOwnFuel = true;
      g.lighthouse.fuel = cheat.state === 'full' ? TANK_CAPACITY[g.lighthouse.tank] : cheat.state === 'low' ? 1 : 0;
      return `灯塔燃油：${g.lighthouse.fuel}；可在灯塔面板测试补油与升级`;
    case 'weather':
      testWeather(g, cheat.state === 'thunder' ? 'thunder' : 'clear', now);
      return '测试天气已设置，导航证据有效 10 分钟；可重复设置';
    case 'freight':
      return testFreight(g, cheat.state, now);
    case 'railway': {
      if (!hasIndustry(g) || !factoryBuilt(g, 'sawmill')) throw new GardenError('请先直接建成工厂岛和锯木坊');
      const who = g.members[0].id;
      if (cheat.state === 'advance') {
        advance(g, now, LEG_MS);
        return `已前进 30 分钟；车次 ${g.railway.trip?.id ?? '无'}，工厂原木 ${have(g.railway.depot, 'wood')}，累计到家木板 ${g.railway.delivered.plank ?? 0}`;
      }
      if (cheat.state === 'load') {
        if (g.railway.trip || Object.values(g.railway.outgoing).some((n) => n! > 0)) throw new GardenError('已有车次或待运材料，请先推进车次');
        if (freeSP(g.warehouse) < 16) throw new GardenError('请先腾空仓库，至少需要 16 SP');
        store(g.warehouse, 'wood', 8);
        applyAll(g, [{ op: 'enableRailway' }, { op: 'sendRailway', material: 'wood', amount: 8 }], who, now);
        return `原木已装车；车次 ${g.railway.nextTrip - 1}，点击推进车次查看卸货`;
      }
      if (!g.railway.enabled || have(g.railway.depot, 'wood') < 2) throw new GardenError('请先装车并推进车次，把原木送到工厂');
      if (ordersFor(g, 'sawmill').length) throw new GardenError('已有订单，请先推进车次');
      applyAll(g, [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }], who, now);
      return '锯木订单已创建；推进车次可观察制作、装车、预留及卸货';
    }
    case 'warehouse': {
      if (cheat.state === 'full') {
        store(g.warehouse, 'sand', freeSP(g.warehouse));
        return '仓库剩余空间已填满；在途预留保持不变，可测试满仓拒绝';
      }
      if (cheat.state === 'empty') {
        g.warehouse.stock = {};
        return '普通材料已腾空；在途货物、预留、个人行囊和收藏保留';
      }
      const route = testRoute('storage', 'home');
      const src = testDepot(g, route.from);
      if (freeSP(g.warehouse) < 16) throw new GardenError('仓库至少需要 16 SP，可先腾空');
      src.stock = { wood: 8 };
      const v = departFreight(g, { ...route, lighthouseManaged: false }, { wood: 8 }, now);
      if (!v) throw new GardenError('测试货物仍在途中，请先推进时间');
      return `${v.id} 已装载 8 原木并预留 16 SP；时间 +1 分钟后卸货入库`;
    }
    case 'advanceMinute':
      advance(g, now, 60_000);
      return '测试时间已前进 1 分钟并结算运输';
    case 'skip': {
      const hours = Math.round(Number(cheat.hours));
      if (!Number.isFinite(hours) || hours < 1 || hours > 24 * 30) throw new GardenError('跳过的时间要在 1 小时到 30 天之间');
      g.testSkew = (g.testSkew ?? 0) + hours * 3600_000;
      return `时间已前进 ${hours} 小时`;
    }
  }
}

/** Validate untrusted operator JSON before normalizing or otherwise changing a loaded row. */
export function validateTestCheat(value: unknown): asserts value is TestCheat {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new GardenError('请选择测试操作');
  const c = value as Record<string, unknown>;
  const states: Record<string, readonly string[]> = {
    airport: ['ready'],
    harbor: ['lv1', 'lv2', 'lv3'],
    lighthouseFuel: ['full', 'empty', 'low'], weather: ['clear', 'thunder'], freight: ['storm', 'outage'],
    railway: ['load', 'produce', 'advance'], warehouse: ['full', 'empty', 'delivery'], homeStage: ['land', 'pond', 'complete', 'lv3ready', 'lv3land', 'lv3complete', 'lv3amenities'],
  };
  if (typeof c.kind !== 'string') throw new GardenError('未知测试操作');
  if (Object.hasOwn(states, c.kind)) {
    if (!states[c.kind].includes(c.state as string)) throw new GardenError('未知测试状态');
  } else if (c.kind === 'volcano' || c.kind === 'industry' || c.kind === 'snow' || c.kind === 'tropical') {
    if (![1, 2, 3].includes(c.level as number)) throw new GardenError('请选择 V1–V3');
  } else if (c.kind === 'skip') {
    if (typeof c.hours !== 'number' || !Number.isInteger(c.hours) || c.hours < 1 || c.hours > 720) throw new GardenError('跳过的时间要在 1 小时到 30 天之间');
  } else if (!['petals', 'materials', 'finishSite', 'buildNext', 'maxLevels', 'advanceMinute'].includes(c.kind)) throw new GardenError('未知测试操作');
}

function advance(g: Garden, now: number, milliseconds: number) {
  g.testSkew = (g.testSkew ?? 0) + milliseconds;
  applyAll(g, [], g.members[0].id, now + milliseconds);
}
function testWeather(g: Garden, kind: 'clear' | 'thunder', now: number) {
  applyWeather(g, { kind, at: now, measured: new Date(now).toISOString(), station: 'operator-test',
    desc: kind === 'clear' ? '测试晴天' : '测试雷雨', temp: 15, wind: 8, gust: 8, rain: kind === 'clear' ? 0 : 2 }, now);
}
function testRoute(id: string, to = `operator-test-${id}-destination`): FreightRoute {
  return { id: `operator-test-${id}`, vehicle: 'flying-sailboat', from: `operator-test-${id}-source`, to,
    milliseconds: 60_000, distance: 40, lighthouseManaged: true };
}
function testDepot(g: Garden, id: string) {
  return g.freight.depots[id] ??= { level: 3, stock: {} };
}
function testFreight(g: Garden, state: 'storm' | 'outage', now: number) {
  const route = testRoute(state), src = testDepot(g, route.from), dst = testDepot(g, route.to);
  settleFreight(g, now); g.testOwnFuel = true;
  if (g.freight.voyages.some((v) => v.route.id === route.id && (v.settledAt === undefined || Object.values(v.cargo).some((n) => n! > 0))))
    throw new GardenError('测试航次尚未卸货，请先推进时间');
  // Only these named fixture depots are reset. Monotonic voyage IDs and burn counters are never reset.
  const attempts = state === 'storm' ? 64 : 1;
  for (let i = 0; i < attempts; i++) {
    src.stock = { wood: 40 }; dst.stock = {};
    g.lighthouse.fuel = TANK_CAPACITY[g.lighthouse.tank];
    testWeather(g, state === 'storm' ? 'thunder' : 'clear', now);
    const v = departFreight(g, route, { wood: 40 }, now)!;
    if (state === 'outage') {
      g.lighthouse.fuel = 0;
      if (departFreight(g, { ...route, id: route.id + '-blocked' }, {}, now)) throw new GardenError('断油停航校验失败');
    }
    advance(g, now, route.milliseconds); now += route.milliseconds;
    if (state === 'outage') return `${v.id} 已在断油后到站，40 原木卸货；新航次被拒绝。补满燃油后可重复测试`;
    if (v.accident) return `${v.id} 雷雨永久货损 ${v.accident.lost.wood} 原木，已卸货 ${v.unloaded.wood}；重复结算不会再扣货`;
  }
  return '已结算 64 次真实雷雨航次，本轮均安全到站；可再次执行（不修改货损概率）';
}
