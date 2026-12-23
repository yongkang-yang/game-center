// BD-227: discrete, server-owned production and handling. Scene lifetime never drives balances.
import { GardenError, type Garden } from './sim.js';
import { isBuilt } from './expansion.js';
import { have, take, store, freeSP, SP, type Stock, type Warehouse } from './materials.js';
import { ledger } from './economy.js';
import { ledgerTransfer } from './warehouse.js';
import { installFreightLine } from './freight-scheduler.js';
import { stockSP } from './materials.js';
import { DEPOT_SP } from './railway.js';
import { BUILD_MS, facilityPrice, type Facility } from './resource-island.js';
export { BUILD_MS, facilityPrice };

export const VOLCANO = 'resource-volcano';
export const VOLCANO_LINE = 'volcano-airship';
export const MOORING = 'volcano-mooring';
export const FACILITIES = ['mine', 'oil', 'mooring', 'airship', 'anchor'] as const;
export type VolcanoFacility = typeof FACILITIES[number];
export const RESOURCES = ['ore', 'obsidian', 'sulfur', 'crude'] as const;
export type VolcanoResource = typeof RESOURCES[number];
export const PRODUCERS = ['mine', 'oil'] as const;
export const LOCAL_SP = { mine: [24, 60, 120], oil: [16, 40, 80] } as const;
export const MOORING_SP = [36, 90, 180] as const;
export const HANDLING_RATE = [18, 36, 72] as const;
export const AIRSHIP_SP = [18, 36, 72] as const;
export const LEG_MS = 30 * 60_000;
export const ROUTE_DISTANCE = 18;
export const PORT_ANCHOR = 'volcano-anchor';
export const MAIN_BERTH = PORT_ANCHOR;
export const NAMES = { mine: '金属矿场', oil: '石油开采装置', mooring: '熔岩飞艇系泊站', airship: '熔岩动力飞艇', anchor: '工业港飞艇锚台' } as const;
const HOUR = 3600_000;
export const rates = { mine: [6, 12, 18], oil: [2, 4, 6] } as const;
export const producerDepot = (id: 'mine' | 'oil') => `volcano-${id}`;
const owner = (id: VolcanoResource) => id === 'crude' ? 'oil' : 'mine';
const period = (id: 'mine' | 'oil', level: number) => HOUR / rates[id][level - 1];
export interface VolcanoIsland {
  version: 1; cursor: number; facilities: Record<VolcanoFacility, Facility>;
  handling?: { item: VolcanoResource; readyAt: number };
  receiving?: { item: VolcanoResource; readyAt: number };
  received: number; receivingTurn: number;
  turn: number; handled: number; produced: Partial<Record<VolcanoResource, number>>;
  /** When the oil well first opened (0 or absent: before this was recorded). */
  oilSince?: number;
}
export const emptyVolcanoIsland = (now: number): VolcanoIsland => ({ version: 1, cursor: now,
  facilities: Object.fromEntries(FACILITIES.map(id => [id, { level: 0, nextAt: now, produced: 0 }])) as Record<VolcanoFacility, Facility>,
  turn: 0, handled: 0, received: 0, receivingTurn: 0, produced: {} });
export function normalizeVolcanoIsland(g: Garden, now: number) {
  g.volcanoIsland ??= emptyVolcanoIsland(now);
  const r = g.volcanoIsland;
  r.facilities.anchor ??= { level: 0, nextAt: now, produced: 0 };
  r.received ??= 0; r.receivingTurn ??= 0;
  if (isBuilt(g, 'volcano_anchor') && !r.facilities.anchor.level) {
    r.facilities.anchor.level = 1;
    g.railway.depot.capacitySP ??= DEPOT_SP;
    g.freight.depots[PORT_ANCHOR] ??= { level: 1, capacitySP: MOORING_SP[0], stock: {} };
  }
}
export const hasPortAccess = (g: Garden) => isBuilt(g, 'factory_2') || hasVolcano(g);
export const hasVolcano = (g: Garden) => isBuilt(g, VOLCANO);
/**
 * Every yard on the way to the refinery keeps some shelves for crude. Minerals pile up as soon as the manor is full,
 * and without this they would fill the whole line and stop the fuel (and with it the airship that could clear them).
 */
export const CRUDE_YARD_SP = 40;
const crudeRoom = (w: Warehouse, reserve: number) => Math.max(0, reserve - have(w, 'crude') * SP.crude);
const stopRoom = (w: Warehouse) => crudeRoom(w, Math.floor((w.capacitySP ?? 0) / 3));
/** Shelves at the industrial port that nothing but crude may take. */
export const crudeYardRoom = (g: Garden) => g.volcanoIsland?.facilities.anchor.level ? crudeRoom(g.railway.depot, CRUDE_YARD_SP) : 0;
const canHandle = (g: Garden, id: VolcanoResource) => have(g.freight.depots[producerDepot(owner(id))], id) > 0
  && freeSP(g.freight.depots[MOORING]) - (id === 'crude' ? 0 : stopRoom(g.freight.depots[MOORING])) >= SP[id];
const canReceive = (g: Garden, id: VolcanoResource) => have(g.freight.depots[PORT_ANCHOR], id) > 0
  && portInputRoom(g) - (id === 'crude' ? 0 : crudeYardRoom(g)) >= SP[id];
/** What the airship may load now: crude first, then minerals up to the shelves they may use at the port. */
function airshipLimits(g: Garden, capacitySP: number): Stock {
  const from = g.freight.depots[MOORING], to = g.freight.depots[PORT_ANCHOR], limits: Stock = { crude: 36 };
  let room = Math.min(capacitySP, Math.max(0, freeSP(to) - stopRoom(to)));
  for (const id of ['ore', 'obsidian', 'sulfur'] as const) { const n = Math.min(have(from, id), Math.floor(room / SP[id])); limits[id] = n; room -= n * SP[id]; }
  return limits;
}
function nextItem(g: Garden, id: 'mine' | 'oil'): VolcanoResource {
  return id === 'oil' ? 'crude' : RESOURCES[g.volcanoIsland.facilities.mine.produced % 3];
}
export const portInputRoom = (g: Garden) => Math.max(0, Math.min(freeSP(g.railway.depot), DEPOT_SP - stockSP(g.railway.depot.stock) - stockSP(g.railway.outgoing) - (g.railway.trip?.to === 'factory' ? stockSP(g.railway.trip.cargo) : 0)));
export function settleVolcano(g: Garden, at: number) {
  const r = g.volcanoIsland;
  if (!r || !hasPortAccess(g) || at < r.cursor) return;
  for (const id of FACILITIES) {
    const f = r.facilities[id], c = f.construction;
    if (!c || c.readyAt > at) continue;
    f.level = c.target; delete f.construction;
    if (id === 'oil') r.oilSince ??= c.target === 1 ? c.readyAt : 0;
    const producer = id === 'mine' || id === 'oil';
    f.nextAt = c.readyAt + (producer ? period(id, f.level) : 0);
    if (id === 'anchor') g.railway.depot.capacitySP ??= DEPOT_SP;
    if (id !== 'airship') {
      const w = g.freight.depots[id === 'anchor' ? PORT_ANCHOR : id === 'mooring' ? MOORING : producerDepot(id)] ??= { level: 1, stock: {} };
      w.capacitySP = id === 'mooring' || id === 'anchor' ? MOORING_SP[f.level - 1] : LOCAL_SP[id][f.level - 1];
    }
  }
  for (const id of PRODUCERS) {
    const f = r.facilities[id];
    if (!f.level || f.nextAt > at) continue;
    const w = g.freight.depots[producerDepot(id)], step = period(id, f.level);
    const ticks = Math.floor((at - f.nextAt) / step) + 1;
    // The scheduler wakes each productive tick. Blocked ticks are skipped without hidden backlog.
    let used = 0;
    while (used < ticks && freeSP(w) >= SP[nextItem(g, id)]) {
      const item = nextItem(g, id), when = f.nextAt + used * step;
      store(w, item, 1); f.produced++; r.produced[item] = (r.produced[item] ?? 0) + 1; used++;
      ledger({ id: `volcano:${id}:produce:${f.produced}`, at: when, kind: 'create', resource: item, amount: 1,
        from: 'source:volcano-island', to: `shared:depot:${producerDepot(id)}`, actor: null, reason: 'resource-production', ref: { factory: producerDepot(id) } });
    }
    f.nextAt += ticks * step;
  }
  if (r.handling && r.handling.readyAt <= at && canHandle(g, r.handling.item)) {
    const item = r.handling.item, source = producerDepot(owner(item));
    take(g.freight.depots[source], item, 1); store(g.freight.depots[MOORING], item, 1);
    ledgerTransfer({ [item]: 1 }, `shared:depot:${source}`, `shared:depot:${MOORING}`, `volcano:handle:${++r.handled}`, at, null, 'volcano-handling');
    r.turn = (RESOURCES.indexOf(item) + 1) % RESOURCES.length; delete r.handling;
  }
  if (r.facilities.mooring.level && !r.handling) {
    for (let k = 0; k < RESOURCES.length; k++) {
      const item = RESOURCES[(r.turn + k) % RESOURCES.length];
      if (!r.facilities[owner(item)].level || !canHandle(g, item)) continue;
      r.handling = { item, readyAt: at + Math.ceil(SP[item] * HOUR / HANDLING_RATE[r.facilities.mooring.level - 1]) }; break;
    }
  }
  // The receiving anchor and the factory input are distinct buffers. Their handling clock is
  // independent of the island station and vessel capacity. Train reservations share freeSP.
  const anchor = r.facilities.anchor.level;
  if (anchor) {
    const source = g.freight.depots[PORT_ANCHOR], target = g.railway.depot;
    if (r.receiving && r.receiving.readyAt <= at && canReceive(g, r.receiving.item)) {
      const item = r.receiving.item;
      take(source, item, 1); store(target, item, 1);
      ledgerTransfer({ [item]: 1 }, `shared:depot:${PORT_ANCHOR}`, 'shared:depot:rail-factory', `volcano:receive:${++r.received}`, at, null, 'volcano-port-handling');
      r.receivingTurn = (RESOURCES.indexOf(item) + 1) % RESOURCES.length; delete r.receiving;
    }
    if (!r.receiving) for (let k = 0; k < RESOURCES.length; k++) {
      const item = RESOURCES[(r.receivingTurn + k) % RESOURCES.length];
      if (!canReceive(g, item)) continue;
      r.receiving = { item, readyAt: at + Math.ceil(SP[item] * HOUR / HANDLING_RATE[anchor - 1]) }; break;
    }
  }
  const level = r.facilities.airship.level;
  if (level && anchor && r.facilities.mooring.level) {
    if (!g.freight.lines?.[VOLCANO_LINE]) {
      const route = { id: VOLCANO_LINE, vehicle: 'lava-airship' as const, lighthouseManaged: true, distance: ROUTE_DISTANCE, milliseconds: LEG_MS };
      installFreightLine(g, [
        { route: { ...route, from: MOORING, to: MAIN_BERTH }, limits: airshipLimits(g, AIRSHIP_SP[level - 1]), capacitySP: AIRSHIP_SP[level - 1] },
        { route: { ...route, from: MAIN_BERTH, to: MOORING }, limits: {} },
      ], at);
    } else Object.assign(g.freight.lines[VOLCANO_LINE].legs[0], { capacitySP: AIRSHIP_SP[level - 1], limits: airshipLimits(g, AIRSHIP_SP[level - 1]) });
  }
  r.cursor = at;
}
export function nextVolcanoEvent(g: Garden, after: number, until: number) {
  const r = g.volcanoIsland;
  if (!r || !hasPortAccess(g)) return until;
  let next = until;
  const consider = (at: number) => { if (at > after) next = Math.min(next, at); };
  for (const id of FACILITIES) if (r.facilities[id].construction) consider(r.facilities[id].construction!.readyAt);
  for (const id of PRODUCERS) {
    const f = r.facilities[id];
    if (f.level && freeSP(g.freight.depots[producerDepot(id)]) >= SP[nextItem(g, id)]) consider(f.nextAt);
  }
  if (r.handling && canHandle(g, r.handling.item)) consider(r.handling.readyAt);
  if (r.receiving && canReceive(g, r.receiving.item)) consider(r.receiving.readyAt);
  return next;
}
export function buildVolcanoFacility(g: Garden, id: string, expected: number, who: string, now: number) {
  if (id === 'anchor' ? !isBuilt(g, 'volcano_anchor') : !hasVolcano(g)) throw new GardenError('先完成对应岛屿与工业港锚台的建设');
  if (!(FACILITIES as readonly string[]).includes(id)) throw new GardenError('没有这个设施');
  const f = g.volcanoIsland.facilities[id as VolcanoFacility];
  if (f.level !== expected || f.level >= 3 || f.construction) throw new GardenError('设施状态变了，请刷新后再试');
  if (id === 'airship' && !g.volcanoIsland.facilities.mooring.level) throw new GardenError('先建好系泊站');
  const target = f.level + 1, price = facilityPrice(target);
  if (g.petals < price) throw new GardenError('花瓣还不够');
  g.petals -= price;
  ledger({ id: `volcano:build:${id}:${target}`, at: now, kind: 'consume', resource: 'petals', amount: price,
    from: 'shared:petals', to: 'sink:resource-construction', actor: who, reason: 'resource-construction', ref: { factory: `volcano-${id}` } });
  f.construction = { target, startedAt: now, readyAt: now + BUILD_MS[target - 1], by: who };
}
