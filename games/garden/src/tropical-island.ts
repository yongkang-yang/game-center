// DUET-40: independent production, loading, owned freighter and real airport-to-port handoff.
import { GardenError, type Garden } from './sim.js';
import { isBuilt } from './expansion.js';
import { airportReady } from './airport-operations.js';
import { platformLevel, platformDepot, settleHarbor } from './harbor.js';
import { PLATFORM_SP, PLATFORM_RATE } from './harbor-projects.js';
import { have, take, store, freeSP, SP, reserveInbound, releaseInbound, type Stock } from './materials.js';
import { ledger } from './economy.js';
import { ledgerTransfer } from './warehouse.js';
import { installFreightLine } from './freight-scheduler.js';
import { BUILD_MS, facilityPrice, type Facility } from './resource-island.js';
import { AIRPORT_CARGO } from './airport-runway.js';
export { AIRPORT_CARGO, BUILD_MS, facilityPrice };

export const TROPICAL = 'resource-tropical';
export const TROPICAL_LINE = 'tropical-air';
export const SEED_DEPOT = 'tropical-seed', HERB_DEPOT = 'tropical-herb', STATION_DEPOT = 'tropical-station';
export const PORT_DEPOT = platformDepot('airport');
export const FACILITIES = ['seed', 'herb', 'depot', 'plane'] as const;
export type TropicalFacility = typeof FACILITIES[number];
export const RESOURCES = ['seed', 'spirit_herb', 'spirit_wood'] as const;
export type TropicalResource = typeof RESOURCES[number];
export const NAMES = { seed: '稀有种子采集区', herb: '灵草培育区', depot: '航空装卸站', plane: '货运飞机' } as const;
export const LOCAL_SP = [24, 60, 120] as const, STATION_SP = [30, 80, 160] as const;
export const PRODUCTION_RATE = [2, 4, 6] as const, HANDLING_RATE = [15, 30, 60] as const, PLANE_SP = [8, 16, 32] as const;
export const LEG_MS = 30 * 60_000, BRIDGE_MS = 60_000;
export const FREIGHTER_PRICE = 360, FREIGHTER_MATERIALS: Stock = { steel: 6, metal: 8, glass: 4 };
const HOUR = 3600_000;
export interface TropicalIsland {
  version: 1; cursor: number; facilities: Record<TropicalFacility, Facility>;
  purchasedAt?: number;
  handling?: { item: TropicalResource; readyAt: number };
  handled: number; turn: number; produced: Partial<Record<TropicalResource, number>>;
  nextBridge: number; bridge?: { id: string; cargo: Stock; departedAt: number; readyAt: number };
}
export const emptyTropicalIsland = (now: number): TropicalIsland => ({ version: 1, cursor: now,
  facilities: Object.fromEntries(FACILITIES.map(id => [id, { level: 0, nextAt: now, produced: 0 }])) as Record<TropicalFacility, Facility>,
  handled: 0, turn: 0, produced: {}, nextBridge: 1 });
export function normalizeTropicalIsland(g: Garden, now: number) { g.tropicalIsland ??= emptyTropicalIsland(now); }
export const hasTropical = (g: Pick<Garden, 'expansion'>) => isBuilt(g, TROPICAL);
export const hasFreighter = (g: Partial<Pick<Garden, 'tropicalIsland'>>) => g.tropicalIsland?.purchasedAt !== undefined && g.tropicalIsland.facilities.plane.level > 0;
export const freighterEligible = (g: Garden) => airportReady(g) && isBuilt(g, 'resource-snow') && isBuilt(g, 'factory_3') && platformLevel(g, 'airport') > 0;
const period = (level: number) => HOUR / PRODUCTION_RATE[level - 1];
const nextItem = (g: Garden, source: 'seed' | 'herb'): TropicalResource => source === 'seed' ? 'seed' : g.tropicalIsland.facilities.herb.produced % 2 ? 'spirit_wood' : 'spirit_herb';
const sourceDepot = (item: TropicalResource) => item === 'seed' ? SEED_DEPOT : HERB_DEPOT;
const canHandle = (g: Garden, item: TropicalResource) => have(g.freight.depots[sourceDepot(item)], item) > 0 && freeSP(g.freight.depots[STATION_DEPOT]) >= SP[item];

export function buyFreighter(g: Garden, who: string, now: number) {
  if (hasFreighter(g)) return;
  if (!freighterEligible(g)) throw new GardenError('先完成冰雪阶段、三段跑道、航站楼、塔台与机场栈桥');
  if (g.petals < FREIGHTER_PRICE || Object.entries(FREIGHTER_MATERIALS).some(([id, n]) => have(g.warehouse, id as keyof Stock) < n!)) throw new GardenError('购买货机所需的花瓣或材料还不够');
  g.petals -= FREIGHTER_PRICE;
  ledger({ id: 'tropical:freighter:purchase:petals', at: now, kind: 'consume', resource: 'petals', amount: FREIGHTER_PRICE,
    from: 'shared:petals', to: 'sink:aircraft-purchase', actor: who, reason: 'freighter-purchase' });
  for (const [id, n] of Object.entries(FREIGHTER_MATERIALS)) {
    take(g.warehouse, id as keyof Stock, n!);
    ledger({ id: `tropical:freighter:purchase:${id}`, at: now, kind: 'consume', resource: id, amount: n!, from: 'shared:warehouse', to: 'sink:aircraft-purchase', actor: who, reason: 'freighter-purchase' });
  }
  g.tropicalIsland.purchasedAt = now; g.tropicalIsland.facilities.plane.level = 1;
}
function settleAirportBridge(g: Garden, at: number) {
  const r = g.tropicalIsland, level = platformLevel(g, 'airport'); if (!hasFreighter(g) || !level) return false;
  let changed = false;
  const w = g.freight.depots[AIRPORT_CARGO] ??= { level: 1, stock: {} }; w.capacitySP = PLATFORM_SP[level - 1];
  const port = g.freight.depots[PORT_DEPOT]; if (!port) return false;
  const job = r.bridge;
  if (job && job.readyAt <= at) {
    releaseInbound(port, job.id);
    const item = Object.keys(job.cargo)[0] as TropicalResource;
    if (store(port, item, 1) === 1) {
      ledgerTransfer(job.cargo, `shared:transit:${job.id}`, `shared:depot:${PORT_DEPOT}`, `${job.id}:arrive`, at, null, 'airport-bridge-arrive');
      (g.freight.deliveredRoutes ??= {})[TROPICAL_LINE] = 'cargo-plane'; delete r.bridge;
      changed = true;
    } else reserveInbound(port, job.id, job.cargo);
  }
  if (!r.bridge) {
    const item = RESOURCES.find(item => have(w, item) > 0 && freeSP(port) >= SP[item]);
    if (item) {
      const id = `airport-bridge-${r.nextBridge++}`, cargo = { [item]: 1 };
      take(w, item, 1); reserveInbound(port, id, cargo);
      r.bridge = { id, cargo, departedAt: at, readyAt: at + BRIDGE_MS + Math.ceil(SP[item] * HOUR / PLATFORM_RATE[level - 1]) };
      ledgerTransfer(cargo, `shared:depot:${AIRPORT_CARGO}`, `shared:transit:${id}`, `${id}:depart`, at, null, 'airport-bridge-depart');
      changed = true;
    }
  }
  return changed;
}
export function settleTropical(g: Garden, at: number) {
  const r = g.tropicalIsland; if (!r || at < r.cursor) return false;
  let changed = false;
  settleHarbor(g, at);
  if (!hasTropical(g)) { changed = settleAirportBridge(g, at); settleHarbor(g, at); r.cursor = at; return changed; }
  for (const id of FACILITIES) {
    const f = r.facilities[id], c = f.construction;
    if (!c || c.readyAt > at) continue;
    f.level = c.target; delete f.construction; f.nextAt = c.readyAt + (id === 'seed' || id === 'herb' ? period(f.level) : 0);
    changed = true;
    if (id !== 'plane') {
      const key = id === 'seed' ? SEED_DEPOT : id === 'herb' ? HERB_DEPOT : STATION_DEPOT;
      const w = g.freight.depots[key] ??= { level: 1, stock: {} }; w.capacitySP = (id === 'depot' ? STATION_SP : LOCAL_SP)[f.level - 1];
    }
  }
  if (settleAirportBridge(g, at)) changed = true;
  settleHarbor(g, at);
  for (const source of ['seed', 'herb'] as const) {
    const f = r.facilities[source]; if (!f.level || f.nextAt > at) continue;
    const w = g.freight.depots[source === 'seed' ? SEED_DEPOT : HERB_DEPOT], step = period(f.level), ticks = Math.floor((at - f.nextAt) / step) + 1;
    let used = 0;
    while (used < ticks && freeSP(w) >= SP[nextItem(g, source)]) {
      const item = nextItem(g, source), when = f.nextAt + used * step;
      store(w, item, 1); f.produced++; r.produced[item] = (r.produced[item] ?? 0) + 1; used++;
      ledger({ id: `tropical:${source}:produce:${f.produced}`, at: when, kind: 'create', resource: item, amount: 1,
        from: 'source:tropical-island', to: `shared:depot:${source === 'seed' ? SEED_DEPOT : HERB_DEPOT}`, actor: null, reason: 'resource-production' });
    }
    f.nextAt += ticks * step;
    if (used) changed = true;
  }
  if (r.handling && r.handling.readyAt <= at && canHandle(g, r.handling.item)) {
    const item = r.handling.item;
    take(g.freight.depots[sourceDepot(item)], item, 1); store(g.freight.depots[STATION_DEPOT], item, 1);
    ledgerTransfer({ [item]: 1 }, `shared:depot:${sourceDepot(item)}`, `shared:depot:${STATION_DEPOT}`, `tropical:handle:${++r.handled}`, at, null, 'tropical-handling');
    r.turn = (RESOURCES.indexOf(item) + 1) % RESOURCES.length; delete r.handling;
    changed = true;
  }
  if (r.facilities.depot.level && !r.handling) {
    for (let k = 0; k < RESOURCES.length; k++) {
      const item = RESOURCES[(r.turn + k) % RESOURCES.length];
      if (!r.facilities[item === 'seed' ? 'seed' : 'herb'].level || !canHandle(g, item)) continue;
      r.handling = { item, readyAt: at + Math.ceil(SP[item] * HOUR / HANDLING_RATE[r.facilities.depot.level - 1]) }; break;
    }
  }
  if (hasFreighter(g) && r.facilities.depot.level && platformLevel(g, 'airport') && airportReady(g)) {
    if (!g.freight.lines?.[TROPICAL_LINE]) {
      const route = { id: TROPICAL_LINE, vehicle: 'cargo-plane' as const, lighthouseManaged: true, distance: 45, milliseconds: LEG_MS, turnaroundMilliseconds: 60_000 };
      installFreightLine(g, [
        { route: { ...route, from: STATION_DEPOT, to: AIRPORT_CARGO }, limits: { seed: 32, spirit_herb: 32, spirit_wood: 32 }, capacitySP: PLANE_SP[r.facilities.plane.level - 1] },
        { route: { ...route, from: AIRPORT_CARGO, to: STATION_DEPOT }, limits: {} },
      ], at);
      // A newly purchased plane is at the airport and must physically reposition before loading.
      g.freight.lines![TROPICAL_LINE].leg = 1;
      changed = true;
    }
    const line = g.freight.lines![TROPICAL_LINE]; line.legs[0].capacitySP = PLANE_SP[r.facilities.plane.level - 1];
  }
  r.cursor = at;
  return changed;
}
export function nextTropicalEvent(g: Garden, after: number, until: number) {
  const r = g.tropicalIsland; if (!r) return until;
  let next = until; const consider = (t: number) => { if (t > after) next = Math.min(next, t); };
  if (r.bridge) consider(r.bridge.readyAt);
  if (hasTropical(g)) {
    for (const id of FACILITIES) if (r.facilities[id].construction) consider(r.facilities[id].construction!.readyAt);
    for (const id of ['seed', 'herb'] as const) {
      const f = r.facilities[id]; if (f.level && freeSP(g.freight.depots[id === 'seed' ? SEED_DEPOT : HERB_DEPOT]) >= SP[nextItem(g, id)]) consider(f.nextAt);
    }
    if (r.handling && canHandle(g, r.handling.item)) consider(r.handling.readyAt);
  }
  return next;
}
export function buildTropicalFacility(g: Garden, id: string, expected: number, who: string, now: number) {
  if (!hasTropical(g)) throw new GardenError('先完成热带种子岛的建设');
  if (!(FACILITIES as readonly string[]).includes(id)) throw new GardenError('没有这个设施');
  const f = g.tropicalIsland.facilities[id as TropicalFacility];
  if (f.level !== expected || f.level >= 3 || f.construction) throw new GardenError('设施状态变了，请刷新后再试');
  if (id === 'plane' && !hasFreighter(g)) throw new GardenError('先在机场购买可用货机');
  const target = f.level + 1, price = facilityPrice(target); if (g.petals < price) throw new GardenError('花瓣还不够');
  g.petals -= price;
  ledger({ id: `tropical:build:${id}:${target}`, at: now, kind: 'consume', resource: 'petals', amount: price, from: 'shared:petals', to: 'sink:resource-construction', actor: who, reason: 'resource-construction' });
  f.construction = { target, startedAt: now, readyAt: now + BUILD_MS[target - 1], by: who };
}
