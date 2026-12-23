// BD-217. One train between the manor and the factory island: two station ledgers and one trip in
// transit. Uses the shared economy (economy-ledger.md): one SP table, keyed inbound reservations in
// the central warehouse, and ledger events with deterministic ids. No renderer/lighthouse dependency.
import type { Garden } from './sim.js';
import { GardenError } from './sim.js';
import { hasIndustry, FACTORIES, ordersFor, type FactoryOrder } from './industry.js';
import { remainingConstruction } from './expansion.js';
import { have, store, take, isMaterial, freeSP, capacity as storageCapacity, stockSP, reserveInbound, releaseInbound, inboundOf, SP,
  type MaterialId, type Stock, type Warehouse } from './materials.js';
import { type Account } from './economy.js';
import { ledgerProduction, ledgerTransfer, recordStorage } from './warehouse.js';

export { stockSP };
export const LEG_MS = 30 * 60_000;
/** Train capacity per trip, in shared SP (BD-217: Lv1–3). Kept as is until resource-island ledger data (BD-295). */
export const TRAIN_SP = [16, 32, 64] as const;
/** Factory station buffer (allocated + in transit + at the factory), in shared SP. */
export const DEPOT_SP = 160;
/** Share of the central warehouse that raw surplus leaves free. */
export const SURPLUS_HEADROOM = 0.15;
export type RailDock = 'home' | 'factory';
export interface RailTrip { id: number; from: RailDock; to: RailDock; departedAt: number; arrivesAt: number; cargo: Stock }
export interface Railway {
  version: 1; enabled: boolean; level: 1 | 2 | 3; at: RailDock; cursor: number; nextTrip: number;
  /** Allocated at the manor station, waiting for the next train to the factory. */
  outgoing: Stock;
  /** Raw materials at the factory station, used by factory orders while the railway is on. */
  depot: Warehouse;
  trip: RailTrip | null;
  /** Total unloaded at the manor by train (display only). */
  delivered: Stock;
  /** Optional factory input targets. Zero by default; orders always take priority. */
  safetyStock?: Stock;
  nextAllocation?: number;
}

const HOME_STATION: Account = 'shared:depot:rail-home', FACTORY_STATION: Account = 'shared:depot:rail-factory';
const tripKey = (trip: RailTrip) => `rail-trip-${trip.id}`;
const tripAccount = (trip: RailTrip): Account => `shared:transit:${tripKey(trip)}`;

export const emptyRailway = (now: number): Railway => ({ version: 1, enabled: false, level: 1, at: 'home', cursor: now,
  nextTrip: 1, outgoing: {}, depot: { level: 1, capacitySP: DEPOT_SP, stock: {} }, trip: null, delivered: {} });
export function normalizeRailway(g: Garden, now: number) {
  g.railway ??= emptyRailway(now);
  g.railway.depot.capacitySP ??= DEPOT_SP;
  const trip = g.railway.trip;
  if (trip?.to === 'factory' && !g.railway.depot.inbound?.[tripKey(trip)])
    reserveInbound(g.railway.depot, tripKey(trip), trip.cargo);
}

/** Units of `id` that still fit in the central warehouse (shared SP, after every reservation). */
const homeRoom = (g: Garden, id: MaterialId) => Math.floor(freeSP(g.warehouse) / SP[id]);
const capacity = (g: Garden) => TRAIN_SP[g.railway.level - 1];
const outputOrders = (g: Garden) => FACTORIES
  .flatMap((f) => (g.industry.queues[f.id] ?? []).filter((o) => !o.awaitingInputs).map((o) => ({ f, o })))
  .sort((a, b) => a.o.readyAt - b.o.readyAt || a.o.id.localeCompare(b.o.id));

/** What the next train from the manor carries: allocated raw materials that fit the train and depot. */
function homeLoad(g: Garden): Stock {
  const r = g.railway, out: Stock = {};
  let room = Math.min(capacity(g), freeSP(r.depot));
  for (const [id, n] of Object.entries(r.outgoing) as [MaterialId, number][]) {
    const k = Math.min(n, Math.floor(room / SP[id]));
    if (k > 0) { out[id] = k; room -= k * SP[id]; }
  }
  return out;
}

/** Finished orders the next train from the factory takes: fits the train and the manor's free SP. */
function factoryLoad(g: Garden, at: number): { stock: Stock; raw: Stock; orders: { f: (typeof FACTORIES)[number]; o: FactoryOrder }[] } {
  const stock: Stock = {}, raw: Stock = {}, orders: { f: (typeof FACTORIES)[number]; o: FactoryOrder }[] = [];
  let room = capacity(g), home = freeSP(g.warehouse);
  for (const { f, o } of outputOrders(g)) {
    const sp = o.amount * SP[o.output];
    if (o.readyAt > at || sp > room || sp > home) continue;
    stock[o.output] = (stock[o.output] ?? 0) + o.amount;
    room -= sp; home -= sp;
    orders.push({ f, o });
  }
  // Only construction demand comes home as raw cargo. Keep enough at the port for real
  // factory orders and explicit safety targets; donated construction materials are already excluded.
  const demand = remainingConstruction(g.expansion), needed = factoryDemand(g);
  for (const [id, target] of Object.entries(demand) as [MaterialId, number][]) {
    if (!isMaterial(id)) continue;
    const n = Math.min(Math.max(0, target - have(g.warehouse, id) - inboundOf(g.warehouse, id)),
      Math.max(0, have(g.railway.depot, id) - (needed[id] ?? 0)), Math.floor(Math.min(room, home) / SP[id]));
    if (n > 0) { raw[id] = n; stock[id] = (stock[id] ?? 0) + n; room -= n * SP[id]; home -= n * SP[id]; }
  }
  // Surplus never takes the last shelves: finished goods, eggs and milk must still find room at the manor.
  home = Math.max(0, home - Math.ceil(storageCapacity(g.warehouse) * SURPLUS_HEADROOM));
  // Return renewable volcanic mineral surplus on the same
  // automatic train after finished orders, so they cannot permanently crowd out refining.
  for (const id of ['ore', 'obsidian', 'sulfur'] as const) {
    const n = Math.min(Math.max(0, have(g.railway.depot, id) - (needed[id] ?? 0)), Math.floor(Math.min(room, home) / SP[id]));
    if (!n) continue; raw[id] = (raw[id] ?? 0) + n; stock[id] = (stock[id] ?? 0) + n; room -= n * SP[id]; home -= n * SP[id];
  }
  // Industrial-harbor platforms (BD-330) unload raw cargo into this same depot; the surplus
  // rides the return train home. The BD-231 demand/safety-stock guard above replaces the old
  // fixed port reserve, so factory orders and explicit targets are never drained.
  if (g.harbor?.handled) for (const id of Object.keys(g.railway.depot.stock) as MaterialId[]) {
    if (!isMaterial(id)) continue;
    const n = Math.min(Math.max(0, have(g.railway.depot, id) - (raw[id] ?? 0) - (needed[id] ?? 0)), Math.floor(Math.min(room, home) / SP[id]));
    if (!n) continue; raw[id] = (raw[id] ?? 0) + n; stock[id] = (stock[id] ?? 0) + n; room -= n * SP[id]; home -= n * SP[id];
  }
  return { stock, raw, orders };
}
const empty = (s: Stock) => !Object.keys(s).length;

function factoryDemand(g: Garden): Stock {
  const demand: Stock = { ...g.railway.safetyStock };
  for (const f of FACTORIES) for (const o of ordersFor(g, f.id)) {
    for (const [id, n] of Object.entries(o.awaitingInputs ?? {}) as [MaterialId, number][])
      demand[id] = (demand[id] ?? 0) + n;
  }
  return demand;
}

/** Start unpaid requests only when every input has actually arrived. FIFO within each workshop,
 * except that an order waiting for this workshop's own product (steel on metal, asphalt on cement)
 * lets a later order that makes that product go first; otherwise the queue would wait forever. */
function supplyOrders(g: Garden, at: number) {
  let changed = false;
  for (const f of FACTORIES) {
    const queue = ordersFor(g, f.id);
    // One order runs at a time, even when a later order starts before a skipped one.
    let previous = queue.reduce((t, o) => o.awaitingInputs ? t : Math.max(t, o.readyAt), at);
    for (const [index, o] of queue.entries()) {
      if (!o.awaitingInputs) continue;
      const inputs = o.awaitingInputs;
      const missing = Object.entries(inputs).filter(([id, n]) => have(g.railway.depot, id as MaterialId) < n!).map(([id]) => id);
      if (missing.length) {
        if (queue.slice(index + 1).some(later => missing.includes(later.output))) continue;
        break;
      }
      for (const [id, n] of Object.entries(inputs) as [MaterialId, number][]) take(g.railway.depot, id, n);
      ledgerTransfer(inputs, FACTORY_STATION, `shared:factory:${f.id}`, `order:${o.id}:supply`, at, o.by,
        'queueFactory', { order: o.id, factory: f.id });
      o.inputs = { ...inputs }; delete o.awaitingInputs;
      const duration = o.readyAt - o.startedAt;
      o.startedAt = Math.max(at, previous);
      o.readyAt = o.startedAt + duration;
      previous = o.readyAt; changed = true;
    }
  }
  return changed;
}

function allocateDemand(g: Garden, at: number) {
  const r = g.railway, cargo: Stock = {}, demand = factoryDemand(g);
  const protectedStock = remainingConstruction(g.expansion);
  let room = Math.max(0, freeSP(r.depot) - stockSP(r.outgoing));
  for (const [id, target] of Object.entries(demand) as [MaterialId, number][]) {
    const deficit = target - have(r.depot, id) - (r.outgoing[id] ?? 0) - inboundOf(r.depot, id);
    const n = Math.min(deficit, Math.max(0, have(g.warehouse, id) - (protectedStock[id] ?? 0)), Math.floor(room / SP[id]));
    if (n <= 0) continue;
    take(g.warehouse, id, n); cargo[id] = n; r.outgoing[id] = (r.outgoing[id] ?? 0) + n; room -= n * SP[id];
  }
  if (empty(cargo)) return false;
  const sequence = r.nextAllocation ??= 1;
  r.nextAllocation++;
  ledgerTransfer(cargo, 'shared:warehouse', HOME_STATION, `rail-allocation:${sequence}`, at, null, 'rail-auto-supply');
  return true;
}

export function setRailwaySafetyStock(g: Garden, id: string, amount: number) {
  if (!g.railway.enabled || !isMaterial(id) || !FACTORIES.some((f) => f.recipes.some((r) => id in r.inputs))
    || !Number.isSafeInteger(amount) || amount < 0) throw new GardenError('请选择有效的安全库存数量');
  const targets = { ...g.railway.safetyStock, [id]: amount };
  if (stockSP(targets) > DEPOT_SP) throw new GardenError('安全库存目标超过工厂货场容量');
  g.railway.safetyStock = targets;
}

function depart(g: Garden, at: number) {
  const r = g.railway, to: RailDock = r.at === 'home' ? 'factory' : 'home';
  const trip: RailTrip = { id: r.nextTrip++, from: r.at, to, departedAt: at, arrivesAt: at + LEG_MS, cargo: {} };
  if (r.at === 'home') {
    trip.cargo = homeLoad(g);
    for (const [id, n] of Object.entries(trip.cargo) as [MaterialId, number][]) {
      r.outgoing[id] = (r.outgoing[id] ?? 0) - n;
      if (!r.outgoing[id]) delete r.outgoing[id];
    }
    ledgerTransfer(trip.cargo, HOME_STATION, tripAccount(trip), `${tripKey(trip)}:depart`, at, null, 'rail-depart', { trip: tripKey(trip) });
    reserveInbound(r.depot, tripKey(trip), trip.cargo);
  } else {
    const load = factoryLoad(g, at);
    trip.cargo = load.stock;
    for (const [id, n] of Object.entries(load.raw) as [MaterialId, number][]) take(r.depot, id, n);
    ledgerTransfer(load.raw, FACTORY_STATION, tripAccount(trip), `${tripKey(trip)}:raw`, at, null, 'rail-load', { trip: tripKey(trip) });
    for (const { f, o } of load.orders) {
      // The order is finished at the factory: record production, then hand the product to the train.
      ledgerProduction(o, f.id, o.inputs ?? f.recipes.find((x) => x.id === o.recipe)?.inputs ?? {});
      ledgerTransfer({ [o.output]: o.amount }, `shared:factory:${f.id}`, tripAccount(trip), `${tripKey(trip)}:load:${o.id}`, at, null, 'rail-load', { trip: tripKey(trip), order: o.id });
      g.industry.queues[f.id] = (g.industry.queues[f.id] ?? []).filter((x) => x.id !== o.id);
    }
    reserveInbound(g.warehouse, tripKey(trip), trip.cargo);
  }
  r.trip = trip; r.cursor = at;
}

/** Returns false if cargo is still waiting (destination full after a capacity change). */
function arrive(g: Garden, now: number) {
  const r = g.railway, trip = r.trip!;
  const destination = trip.to === 'home' ? g.warehouse : r.depot;
  releaseInbound(destination, tripKey(trip));
  for (const [id, n] of Object.entries(trip.cargo) as [MaterialId, number][]) {
    const fit = store(destination, id, n);
    if (fit) {
      if (trip.to === 'home') r.delivered[id] = (r.delivered[id] ?? 0) + fit;
      if (trip.to === 'home') recordStorage(g.warehouse, { at: now, by: '', item: id, amount: fit,
        reason: '火车从工业港卸货入库', route: tripKey(trip) });
      // Remaining cargo is a durable partial-unload marker, independent of later trips.
      ledgerTransfer({ [id]: fit }, tripAccount(trip), trip.to === 'home' ? 'shared:warehouse' : FACTORY_STATION,
        `${tripKey(trip)}:arrive:${id}:${n - fit}`, trip.arrivesAt, null, 'rail-arrive', { trip: tripKey(trip) });
    }
    if (fit < n) trip.cargo[id] = n - fit;
    else delete trip.cargo[id];
  }
  reserveInbound(destination, tripKey(trip), trip.cargo);
  if (Object.keys(trip.cargo).length) return false;
  r.at = trip.to; r.cursor = trip.arrivesAt; r.trip = null;
  return true;
}

/** Next train arrival or fitting order completion on the shared business clock. */
export function nextRailwayEvent(g: Garden, at: number, until: number): number {
  const r = g.railway;
  if (!r?.enabled || !hasIndustry(g)) return until;
  if (r.cursor > at) return Math.min(until, r.cursor);
  if (r.trip) return r.trip.arrivesAt > at ? Math.min(until, r.trip.arrivesAt) : until;
  const next = outputOrders(g).find(({ o }) => o.readyAt > at
    && o.amount * SP[o.output] <= Math.min(capacity(g), freeSP(g.warehouse)));
  return next ? Math.min(until, next.o.readyAt) : until;
}

/** Settle only this instant. Never backdate a departure after another line frees capacity.
 * Returns whether balances or transport changed, so the scheduler can reach a fixed point. */
export function settleRailwayAt(g: Garden, at: number): boolean {
  const r = g.railway;
  if (!r?.enabled || !hasIndustry(g) || at < r.cursor) return false;
  let changed = supplyOrders(g, at);
  if (allocateDemand(g, at)) changed = true;
  if (r.trip) {
    if (r.trip.arrivesAt > at) return changed;
    if (!arrive(g, at)) return changed;
    changed = true;
    supplyOrders(g, at);
    allocateDemand(g, at);
  }
  r.cursor = at;
  const here = r.at === 'home' ? homeLoad(g) : factoryLoad(g, at).stock;
  const there = r.at === 'home' ? factoryLoad(g, at).stock : homeLoad(g);
  if (!empty(here) || !empty(there)) { depart(g, at); changed = true; }
  return changed;
}

/** Event jumps, never per-frame settlement. Idle docks don't invent round trips during an absence. */
export function settleRailway(g: Garden, now: number) {
  const r = g.railway;
  if (!r?.enabled || !hasIndustry(g) || now < r.cursor) return;
  // Standalone callers retain chronological catch-up; the freight scheduler uses the
  // single-boundary operation above so neither transport can jump ahead of the other.
  let at = r.cursor;
  for (;;) {
    settleRailwayAt(g, at);
    if (at === now) return;
    at = nextRailwayEvent(g, at, now);
  }
}

export function enableRailway(g: Garden, now: number) {
  if (!hasIndustry(g)) throw new GardenError('先完成眼前的扩建');
  if (!g.railway.enabled) { g.railway.enabled = true; g.railway.cursor = now; }
  settleRailway(g, now);
}

/** Explicit allocation protects construction needs. Shared raw stock is never swept automatically. */
export function sendRailway(g: Garden, id: string, amount: number, now: number, who: string | null = null) {
  const r = g.railway;
  if (!r.enabled || !hasIndustry(g)) throw new GardenError('先在车站开启运输');
  if (!isMaterial(id) || !['wood', 'stone', 'sand', 'fuel', 'crude', 'ore', 'obsidian', 'sulfur'].includes(id) || !Number.isSafeInteger(amount) || amount <= 0)
    throw new GardenError('请选择有效的原料数量');
  const protectedCount = remainingConstruction(g.expansion)[id] ?? 0;
  if (have(g.warehouse, id) - protectedCount < amount) throw new GardenError('先留够当前扩建所需的材料');
  if (stockSP(r.outgoing) + amount * SP[id] > freeSP(r.depot)) throw new GardenError('工厂待运区满了，先用掉一些原料');
  take(g.warehouse, id, amount);
  r.outgoing[id] = (r.outgoing[id] ?? 0) + amount;
  ledgerTransfer({ [id]: amount }, 'shared:warehouse', HOME_STATION, `act:${now}:${who ?? 'server'}:sendRailway:${id}`, now, who, 'sendRailway');
  settleRailway(g, now);
}

export function upgradeRailway(g: Garden, now: number) {
  const r = g.railway;
  if (!r.enabled || r.level >= 3) throw new GardenError('车厢已经准备好了');
  const price = r.level * 80;
  if (g.petals < price) throw new GardenError('花瓣还不够');
  g.petals -= price; r.level = (r.level + 1) as 2 | 3;
  settleRailway(g, now);
}
