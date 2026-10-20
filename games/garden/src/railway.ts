// BD-217. One train between the manor and the factory island: two station ledgers and one trip in
// transit. Uses the shared economy (economy-ledger.md): one SP table, keyed inbound reservations in
// the central warehouse, and ledger events with deterministic ids. No renderer/lighthouse dependency.
import type { Garden } from './sim.js';
import { GardenError } from './sim.js';
import { hasIndustry, FACTORIES, type FactoryOrder } from './industry.js';
import { remaining } from './expansion.js';
import { have, store, take, isMaterial, freeSP, stockSP, reserveInbound, releaseInbound, SP,
  type MaterialId, type Stock, type Warehouse } from './materials.js';
import { type Account } from './economy.js';
import { ledgerProduction, ledgerTransfer, recordStorage } from './warehouse.js';

export { stockSP };
export const LEG_MS = 30 * 60_000;
/** Train capacity per trip, in shared SP (BD-217: Lv1–3). Kept as is until resource-island ledger data (BD-295). */
export const TRAIN_SP = [16, 32, 64] as const;
/** Factory station buffer (allocated + in transit + at the factory), in shared SP. */
export const DEPOT_SP = 160;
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
}

const HOME_STATION: Account = 'shared:depot:rail-home', FACTORY_STATION: Account = 'shared:depot:rail-factory';
const tripKey = (trip: RailTrip) => `rail-trip-${trip.id}`;
const tripAccount = (trip: RailTrip): Account => `shared:transit:${tripKey(trip)}`;

export const emptyRailway = (now: number): Railway => ({ version: 1, enabled: false, level: 1, at: 'home', cursor: now,
  nextTrip: 1, outgoing: {}, depot: { level: 1, stock: {} }, trip: null, delivered: {} });
export function normalizeRailway(g: Garden, now: number) { g.railway ??= emptyRailway(now); }

/** Units of `id` that still fit in the central warehouse (shared SP, after every reservation). */
const homeRoom = (g: Garden, id: MaterialId) => Math.floor(freeSP(g.warehouse) / SP[id]);
const capacity = (g: Garden) => TRAIN_SP[g.railway.level - 1];
const outputOrders = (g: Garden) => FACTORIES
  .flatMap((f) => (g.industry.queues[f.id] ?? []).map((o) => ({ f, o })))
  .sort((a, b) => a.o.readyAt - b.o.readyAt || a.o.id.localeCompare(b.o.id));

/** What the next train from the manor carries: allocated raw materials that fit the train and depot. */
function homeLoad(g: Garden): Stock {
  const r = g.railway, out: Stock = {};
  let room = Math.min(capacity(g), DEPOT_SP - stockSP(r.depot.stock));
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
  // Renewable volcanic minerals have no consuming recipe yet. Return surplus on the same
  // automatic train after finished orders, so they cannot permanently crowd out refining.
  for (const id of ['ore', 'obsidian', 'sulfur'] as const) {
    const n = Math.min(have(g.railway.depot, id), Math.floor(Math.min(room, home) / SP[id]));
    if (!n) continue; raw[id] = n; stock[id] = (stock[id] ?? 0) + n; room -= n * SP[id]; home -= n * SP[id];
  }
  return { stock, raw, orders };
}
const empty = (s: Stock) => !Object.keys(s).length;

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
  } else {
    const load = factoryLoad(g, at);
    trip.cargo = load.stock;
    for (const [id, n] of Object.entries(load.raw) as [MaterialId, number][]) take(r.depot, id, n);
    ledgerTransfer(load.raw, FACTORY_STATION, tripAccount(trip), `${tripKey(trip)}:raw`, at, null, 'rail-load-raw', { trip: tripKey(trip) });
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
  if (trip.to === 'home') {
    releaseInbound(g.warehouse, tripKey(trip));
    for (const [id, n] of Object.entries(trip.cargo) as [MaterialId, number][]) {
      const fit = store(g.warehouse, id, n);
      r.delivered[id] = (r.delivered[id] ?? 0) + fit;
      if (fit && ['ore', 'obsidian', 'sulfur', 'fuel'].includes(id)) recordStorage(g.warehouse, { at: trip.arrivesAt, by: '', item: id, amount: fit, reason: '工业港火车卸货', route: '工业港 → 主岛南天门' });
      if (fit) ledgerTransfer({ [id]: fit }, tripAccount(trip), 'shared:warehouse', `${tripKey(trip)}:arrive:${id}:${r.delivered[id]}`, trip.arrivesAt, null, 'rail-arrive', { trip: tripKey(trip) });
      if (fit < n) {
        // External capacity change mid-trip: keep the rest on the train, reserved, and retry. Not a loss.
        trip.cargo[id] = n - fit;
        reserveInbound(g.warehouse, tripKey(trip), { [id]: n - fit });
        return false;
      }
      delete trip.cargo[id];
    }
  } else {
    for (const [id, n] of Object.entries(trip.cargo) as [MaterialId, number][]) r.depot.stock[id] = have(r.depot, id) + n;
    ledgerTransfer(trip.cargo, tripAccount(trip), FACTORY_STATION, `${tripKey(trip)}:arrive`, trip.arrivesAt, null, 'rail-arrive', { trip: tripKey(trip) });
    trip.cargo = {};
  }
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
  let changed = false;
  if (r.trip) {
    if (r.trip.arrivesAt > at) return false;
    if (!arrive(g, at)) return false;
    changed = true;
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
  const protectedCount = g.expansion.site ? (remaining(g.expansion.site)[id] ?? 0) : 0;
  if (have(g.warehouse, id) - protectedCount < amount) throw new GardenError('先留够当前扩建所需的材料');
  const inbound = r.trip?.to === 'factory' ? stockSP(r.trip.cargo) : 0;
  if (stockSP(r.outgoing) + stockSP(r.depot.stock) + inbound + amount * SP[id] > DEPOT_SP) throw new GardenError('工厂待运区满了，先用掉一些原料');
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
