// BD-226. Discrete production and port handling share the freight scheduler's trusted clock.
// Buffers are freight depots, so BD-295 observes the same accounts without a second balance model.
import { platformLevel, platformDepot, settleHarbor } from './harbor.js';
import { GardenError, type Garden } from './sim.js';
import { isBuilt } from './expansion.js';
import { have, take, store, freeSP, SP, stockSP, type Stock } from './materials.js';
import { ledger } from './economy.js';
import { ledgerTransfer } from './warehouse.js';
import { installFreightLine } from './freight-scheduler.js';
import { PORT_PIER, type FreightRoute } from './lighthouse-freight.js';

export const RESOURCE_ISLAND = 'resource-beach';
export const RESOURCE_LINE = 'beach-sailboat';
export const PORT_DEPOT = 'beach-port';
export const LEG_MS = 45 * 60_000;
/**
 * Farthest point of the beach berth → port sailboat pier leg from the lighthouse (-34, -30): the beach berth
 * at about 43 m (the pier is about 23 m away), rounded upward for the managed arc.
 */
export const ROUTE_DISTANCE = 44;
export const LOCAL_SP = [16, 40, 80] as const;
export const PORT_SP = [30, 80, 160] as const;
export const PORT_RATE = [15, 30, 55] as const;
export const BOAT_SP = [20, 40, 80] as const;
export const POINTS = ['logging', 'quarry', 'sand'] as const;
export type PointId = typeof POINTS[number];
export type FacilityId = PointId | 'port' | 'sailboat';
export const FACILITIES = [...POINTS, 'port', 'sailboat'] as const;
export const POINT_INFO = {
  logging: { name: '伐木区', material: 'wood', rates: [2, 4, 6] },
  quarry: { name: '采石场', material: 'stone', rates: [2, 4, 6] },
  sand: { name: '采沙点', material: 'sand', rates: [4, 8, 12] },
} as const;
export const facilityName = (id: FacilityId) => id === 'port' ? '海滩港口' : id === 'sailboat' ? '飞行帆船' : POINT_INFO[id].name;
export const pointDepot = (id: PointId) => `beach-${id}`;
export interface Facility {
  level: number;
  construction?: { target: number; startedAt: number; readyAt: number; by: string };
  nextAt: number;
  produced: number;
}
export interface ResourceIsland {
  version: 1; cursor: number; facilities: Record<FacilityId, Facility>;
  handling?: { point: PointId; readyAt: number };
  turn: number; handled: number;
}
const HOUR = 3600_000;
/** Provisional construction tuning, separate from the issue's production/transport baseline. */
export const BUILD_MS = [30 * 60_000, 2 * HOUR, 4 * HOUR] as const;
export const facilityPrice = (target: number) => [60, 160, 360][target - 1];
export const emptyResourceIsland = (now: number): ResourceIsland => ({ version: 1, cursor: now,
  facilities: Object.fromEntries(FACILITIES.map((id) => [id, { level: 0, nextAt: now, produced: 0 }])) as Record<FacilityId, Facility>, turn: 0, handled: 0 });
export function normalizeResourceIsland(g: Garden, now: number) {
  g.resourceIsland ??= emptyResourceIsland(now);
  moveLineToPort(g);
}
/**
 * Older saves ran the sailboat to the manor's Nantianmen air berth (`home`). Its legs and voyages now end at the
 * port's sailboat pier; both locations are the central warehouse, so reservations and ledger accounts stay put.
 */
function moveLineToPort(g: Garden) {
  const line = g.freight?.lines?.[RESOURCE_LINE];
  if (!line) return;
  const move = (r: FreightRoute) => {
    if (r.from === 'home') r.from = PORT_PIER;
    if (r.to === 'home') r.to = PORT_PIER;
  };
  // Future legs use the new lane's lighthouse distance; a voyage keeps the risk it departed with.
  for (const leg of line.legs) { move(leg.route); leg.route.distance = ROUTE_DISTANCE; }
  for (const v of g.freight.voyages) if (v.route.id === RESOURCE_LINE) move(v.route);
}
export const hasResourceIsland = (g: Garden) => isBuilt(g, RESOURCE_ISLAND);
const period = (id: PointId, level: number) => HOUR / POINT_INFO[id].rates[level - 1];
const canHandle = (g: Garden, id: PointId) => {
  const item = POINT_INFO[id].material;
  return have(g.freight.depots[pointDepot(id)], item) > 0 && freeSP(g.freight.depots[PORT_DEPOT]) >= SP[item];
};

/** Called at an event boundary before any departures at this instant. Full storage only pauses. */
export function settleResourceIsland(g: Garden, at: number) {
  const r = g.resourceIsland;
  if (!r || !hasResourceIsland(g) || at < r.cursor) return;
  for (const id of FACILITIES) {
    const f = r.facilities[id], c = f.construction;
    if (!c || c.readyAt > at) continue;
    f.level = c.target; delete f.construction;
    f.nextAt = c.readyAt + (POINTS.includes(id as PointId) ? period(id as PointId, f.level) : 0);
    if (id !== 'sailboat') {
      const key = id === 'port' ? PORT_DEPOT : pointDepot(id);
      const w = g.freight.depots[key] ??= { level: 1, stock: {} };
      w.capacitySP = id === 'port' ? PORT_SP[f.level - 1] : LOCAL_SP[f.level - 1];
    }
  }
  for (const id of POINTS) {
    const f = r.facilities[id];
    if (!f.level || f.nextAt > at) continue;
    const item = POINT_INFO[id].material, w = g.freight.depots[pointDepot(id)], step = period(id, f.level);
    // Skip blocked production ticks. No backlog is minted when space becomes available again.
    const ticks = Math.floor((at - f.nextAt) / step) + 1;
    const n = Math.min(ticks, Math.floor(freeSP(w) / SP[item]));
    if (n) {
      store(w, item, n); f.produced += n;
      ledger({ id: `beach:${id}:produce:${f.produced}`, at: f.nextAt, kind: 'create', resource: item, amount: n,
        from: 'source:resource-island', to: `shared:depot:${pointDepot(id)}`, actor: null, reason: 'resource-production', ref: { factory: pointDepot(id) } });
    }
    f.nextAt += ticks * step;
  }
  if (r.handling && r.handling.readyAt <= at && canHandle(g, r.handling.point)) {
    const id = r.handling.point, item = POINT_INFO[id].material;
    take(g.freight.depots[pointDepot(id)], item, 1); store(g.freight.depots[PORT_DEPOT], item, 1);
    ledgerTransfer({ [item]: 1 }, `shared:depot:${pointDepot(id)}`, `shared:depot:${PORT_DEPOT}`,
      `beach:handle:${++r.handled}`, at, null, 'resource-port-handling', { factory: pointDepot(id) });
    delete r.handling;
    r.turn = (POINTS.indexOf(id) + 1) % POINTS.length;
  }
  if (r.facilities.port.level && !r.handling) {
    for (let k = 0; k < POINTS.length; k++) {
      const id = POINTS[(r.turn + k) % POINTS.length];
      if (!r.facilities[id].level || !canHandle(g, id)) continue;
      r.handling = { point: id, readyAt: at + Math.ceil(SP[POINT_INFO[id].material] * HOUR / PORT_RATE[r.facilities.port.level - 1]) };
      break;
    }
  }
  const boat = r.facilities.sailboat.level;
  settleHarbor(g, at);
  const destination = platformLevel(g, 'sailboat') ? platformDepot('sailboat') : PORT_PIER;
  if (boat && r.facilities.port.level) {
    if (!g.freight.lines?.[RESOURCE_LINE]) {
      const route = { id: RESOURCE_LINE, vehicle: 'flying-sailboat' as const, lighthouseManaged: true, distance: ROUTE_DISTANCE, milliseconds: LEG_MS };
      installFreightLine(g, [
        { route: { ...route, from: PORT_DEPOT, to: destination }, limits: { wood: 40, stone: 40, sand: 80 }, capacitySP: BOAT_SP[boat - 1] },
        { route: { ...route, from: destination, to: PORT_DEPOT }, limits: {} },
      ], at);
    } else {
      const legs = g.freight.lines[RESOURCE_LINE].legs;
      legs[0].capacitySP = BOAT_SP[boat - 1];
      // Only future voyages migrate. Existing cargo retains its original reservation/account.
      legs[0].route.to = destination; legs[1].route.from = destination;
    }
  }
  r.cursor = at;
}

/** Only productive events wake the scheduler. Full buffers allow arbitrary offline jumps. */
export function nextResourceEvent(g: Garden, after: number, until: number) {
  const r = g.resourceIsland;
  if (!r || !hasResourceIsland(g)) return until;
  let next = until;
  const consider = (at: number) => { if (at > after) next = Math.min(next, at); };
  for (const id of FACILITIES) if (r.facilities[id].construction) consider(r.facilities[id].construction!.readyAt);
  for (const id of POINTS) {
    const f = r.facilities[id], w = g.freight.depots[pointDepot(id)];
    if (f.level && freeSP(w) >= SP[POINT_INFO[id].material]) consider(f.nextAt);
  }
  if (r.handling && canHandle(g, r.handling.point)) consider(r.handling.readyAt);
  return next;
}

export function buildResourceFacility(g: Garden, id: string, expected: number, who: string, now: number) {
  if (!hasResourceIsland(g)) throw new GardenError('先完成海滩山林岛的建设');
  if (!(FACILITIES as readonly string[]).includes(id)) throw new GardenError('没有这个设施');
  const f = g.resourceIsland.facilities[id as FacilityId];
  if (f.level !== expected || f.level >= 3 || f.construction) throw new GardenError('设施状态变了，请刷新后再试');
  if (id === 'sailboat' && !g.resourceIsland.facilities.port.level) throw new GardenError('先建好海滩港口');
  const target = f.level + 1, price = facilityPrice(target);
  if (g.petals < price) throw new GardenError('花瓣还不够');
  g.petals -= price;
  ledger({ id: `beach:build:${id}:${target}`, at: now, kind: 'consume', resource: 'petals', amount: price,
    from: 'shared:petals', to: 'sink:resource-construction', actor: who, reason: 'resource-construction', ref: { factory: `beach-${id}` } });
  f.construction = { target, startedAt: now, readyAt: now + BUILD_MS[target - 1], by: who };
}

export const resourceStock = (g: Garden): Stock => Object.assign({}, ...POINTS.map((id) => g.freight.depots[pointDepot(id)]?.stock ?? {}));
export const portUsed = (g: Garden) => stockSP(g.freight.depots[PORT_DEPOT]?.stock ?? {});
