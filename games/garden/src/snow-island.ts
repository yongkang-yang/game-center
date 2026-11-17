// DUET-31: one mine, an independent loading station and one cable shuttle on the shared clock.
import { GardenError, type Garden } from './sim.js';
import { isBuilt } from './expansion.js';
import { platformLevel, platformDepot, settleHarbor } from './harbor.js';
import { have, take, store, freeSP, SP } from './materials.js';
import { ledger } from './economy.js';
import { ledgerTransfer } from './warehouse.js';
import { installFreightLine } from './freight-scheduler.js';
import { BUILD_MS, facilityPrice, type Facility } from './resource-island.js';
export { BUILD_MS, facilityPrice };

export const SNOW = 'resource-snow';
export const SNOW_LINE = 'snow-cable';
export const MINE_DEPOT = 'snow-mine';
export const STATION_DEPOT = 'snow-station';
export const PORT_DEPOT = platformDepot('cable');
export const FACILITIES = ['mine', 'station', 'cable'] as const;
export type SnowFacility = typeof FACILITIES[number];
export const RESOURCES = ['cold_ore', 'ice', 'jade'] as const;
export type SnowResource = typeof RESOURCES[number];
export const NAMES = { mine: '冰雪采矿点', station: '冰雪装卸站', cable: '运输缆车' } as const;
export const MINE_SP = [24, 60, 120] as const;
export const STATION_SP = [30, 80, 160] as const;
export const MINE_RATE = [6, 12, 18] as const;
export const HANDLING_RATE = [15, 30, 60] as const;
export const CABLE_SP = [12, 24, 48] as const;
export const LEG_MS = 30 * 60_000;
const HOUR = 3600_000;
export interface SnowIsland {
  version: 1; cursor: number; facilities: Record<SnowFacility, Facility>;
  handling?: { item: SnowResource; readyAt: number };
  handled: number; turn: number;
  produced: Partial<Record<SnowResource, number>>;
}
export const emptySnowIsland = (now: number): SnowIsland => ({ version: 1, cursor: now,
  facilities: Object.fromEntries(FACILITIES.map(id => [id, { level: 0, nextAt: now, produced: 0 }])) as Record<SnowFacility, Facility>,
  handled: 0, turn: 0, produced: {} });
export function normalizeSnowIsland(g: Garden, now: number) { g.snowIsland ??= emptySnowIsland(now); }
export const hasSnow = (g: Pick<Garden, 'expansion'>) => isBuilt(g, SNOW);
const period = (level: number) => HOUR / MINE_RATE[level - 1];
const nextItem = (g: Garden) => RESOURCES[g.snowIsland.facilities.mine.produced % RESOURCES.length];
const canHandle = (g: Garden, item: SnowResource) => have(g.freight.depots[MINE_DEPOT], item) > 0
  && freeSP(g.freight.depots[STATION_DEPOT]) >= SP[item];

/** Full depots pause production and handling; they never create loss or a hidden production backlog. */
export function settleSnow(g: Garden, at: number) {
  const r = g.snowIsland;
  if (!r || !hasSnow(g) || at < r.cursor) return;
  for (const id of FACILITIES) {
    const f = r.facilities[id], c = f.construction;
    if (!c || c.readyAt > at) continue;
    f.level = c.target; delete f.construction;
    f.nextAt = c.readyAt + (id === 'mine' ? period(f.level) : 0);
    if (id !== 'cable') {
      const w = g.freight.depots[id === 'mine' ? MINE_DEPOT : STATION_DEPOT] ??= { level: 1, stock: {} };
      w.capacitySP = (id === 'mine' ? MINE_SP : STATION_SP)[f.level - 1];
    }
  }
  const mine = r.facilities.mine;
  if (mine.level && mine.nextAt <= at) {
    const w = g.freight.depots[MINE_DEPOT], step = period(mine.level);
    const ticks = Math.floor((at - mine.nextAt) / step) + 1;
    let used = 0;
    while (used < ticks && freeSP(w) >= SP[nextItem(g)]) {
      const item = nextItem(g), when = mine.nextAt + used * step;
      store(w, item, 1); mine.produced++; r.produced[item] = (r.produced[item] ?? 0) + 1; used++;
      ledger({ id: `snow:mine:produce:${mine.produced}`, at: when, kind: 'create', resource: item, amount: 1,
        from: 'source:snow-island', to: `shared:depot:${MINE_DEPOT}`, actor: null, reason: 'resource-production', ref: { factory: MINE_DEPOT } });
    }
    mine.nextAt += ticks * step;
  }
  if (r.handling && r.handling.readyAt <= at && canHandle(g, r.handling.item)) {
    const item = r.handling.item;
    take(g.freight.depots[MINE_DEPOT], item, 1); store(g.freight.depots[STATION_DEPOT], item, 1);
    ledgerTransfer({ [item]: 1 }, `shared:depot:${MINE_DEPOT}`, `shared:depot:${STATION_DEPOT}`,
      `snow:handle:${++r.handled}`, at, null, 'snow-handling');
    r.turn = (RESOURCES.indexOf(item) + 1) % RESOURCES.length; delete r.handling;
  }
  if (r.facilities.station.level && !r.handling) {
    for (let k = 0; k < RESOURCES.length; k++) {
      const item = RESOURCES[(r.turn + k) % RESOURCES.length];
      if (!mine.level || !canHandle(g, item)) continue;
      r.handling = { item, readyAt: at + Math.ceil(SP[item] * HOUR / HANDLING_RATE[r.facilities.station.level - 1]) }; break;
    }
  }
  settleHarbor(g, at);
  const cable = r.facilities.cable.level;
  if (cable && r.facilities.station.level && platformLevel(g, 'cable')) {
    if (!g.freight.lines?.[SNOW_LINE]) {
      const route = { id: SNOW_LINE, vehicle: 'cable-car' as const, lighthouseManaged: false, distance: 0, milliseconds: LEG_MS };
      installFreightLine(g, [
        { route: { ...route, from: STATION_DEPOT, to: PORT_DEPOT }, limits: { cold_ore: 48, ice: 48, jade: 48 }, capacitySP: CABLE_SP[cable - 1] },
        { route: { ...route, from: PORT_DEPOT, to: STATION_DEPOT }, limits: {} },
      ], at);
    } else g.freight.lines[SNOW_LINE].legs[0].capacitySP = CABLE_SP[cable - 1];
  }
  r.cursor = at;
}
export function nextSnowEvent(g: Garden, after: number, until: number) {
  const r = g.snowIsland;
  if (!r || !hasSnow(g)) return until;
  let next = until;
  const consider = (at: number) => { if (at > after) next = Math.min(next, at); };
  for (const id of FACILITIES) if (r.facilities[id].construction) consider(r.facilities[id].construction!.readyAt);
  const mine = r.facilities.mine;
  if (mine.level && freeSP(g.freight.depots[MINE_DEPOT]) >= SP[nextItem(g)]) consider(mine.nextAt);
  if (r.handling && canHandle(g, r.handling.item)) consider(r.handling.readyAt);
  return next;
}
export function buildSnowFacility(g: Garden, id: string, expected: number, who: string, now: number) {
  if (!hasSnow(g)) throw new GardenError('先完成冰雪矿产岛的建设');
  if (!(FACILITIES as readonly string[]).includes(id)) throw new GardenError('没有这个设施');
  const f = g.snowIsland.facilities[id as SnowFacility];
  if (f.level !== expected || f.level >= 3 || f.construction) throw new GardenError('设施状态变了，请刷新后再试');
  if (id === 'cable' && (!g.snowIsland.facilities.station.level || !platformLevel(g, 'cable'))) throw new GardenError('先建好冰雪装卸站与工业港缆车站');
  const target = f.level + 1, price = facilityPrice(target);
  if (g.petals < price) throw new GardenError('花瓣还不够');
  g.petals -= price;
  ledger({ id: `snow:build:${id}:${target}`, at: now, kind: 'consume', resource: 'petals', amount: price,
    from: 'shared:petals', to: 'sink:resource-construction', actor: who, reason: 'resource-construction', ref: { factory: `snow-${id}` } });
  f.construction = { target, startedAt: now, readyAt: now + BUILD_MS[target - 1], by: who };
}
