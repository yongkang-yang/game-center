// Trusted transport adapter for BD-231/BD-291. No dispatch/cargo/weather action is accepted from a browser.
// Resource-island schedulers call departFreight inside the same garden-row transaction;
// every read/action settles registered in-flight cargo before accepting player actions.
import { GardenError, type Garden } from './sim.js';
import { have, isMaterial, store, take, freeSP, stockSP, reserveInbound, releaseInbound, type MaterialId, type Stock, type Warehouse } from './materials.js';
import { ledger, type Account } from './economy.js';
import { ledgerTransfer, recordStorage } from './warehouse.js';
import { POWER_RANGE, settleLighthouse, type NavigationPeriod } from './lighthouse.js';

export type FreightVehicle = 'flying-sailboat' | 'lava-airship' | 'cargo-plane' | 'train' | 'cable-car';
export interface FreightRoute {
  id: string; vehicle: FreightVehicle; from: string; to: string; milliseconds: number;
  /** Farthest managed segment from the lighthouse, in scene metres. Airport takeoff/landing is separate. */
  distance: number; lighthouseManaged: boolean;
  /** Optional fixed ground handling after this leg; old lines retain immediate turnaround. */
  turnaroundMilliseconds?: number;
}
export interface Voyage {
  id: string; route: FreightRoute; departedAt: number; arrivesAt: number;
  loaded: Stock; cargo: Stock; reserved: Stock;
  accident?: { at: number; evidence: NavigationPeriod; range: number; covered: boolean; lost: Stock };
  /** A durable settlement marker, including safe and empty positioning voyages. */
  settledAt?: number; unloaded: Stock;
  /** V1 port trips reserved the manor account; keep their route and finish that reservation. */
  legacyWarehouse?: boolean;
}
export interface Freight {
  version: 1 | 2; nextVoyage: number;
  /** Compatible with BD-232: durable successful route receipts survive voyage cache pruning. */
  deliveredRoutes?: Record<string, FreightVehicle>;
  /** Resource-island buffers. The industrial port uses the railway's factory buffer. */
  depots: Record<string, Warehouse>;
  voyages: Voyage[];
  /** Installed by trusted island unlocks, never by a browser-supplied route/manifest. */
  lines?: Record<string, FreightLine>;
}
export interface FreightLeg { route: FreightRoute; limits: Stock; capacitySP?: number }
export interface FreightLine {
  legs: [FreightLeg, FreightLeg]; leg: 0 | 1; readyAt: number; voyage?: string;
  paused?: boolean;
  waiting?: 'fuel' | 'storage' | 'cargo' | 'station' | 'runway';
}
export const emptyFreight = (): Freight => ({ version: 2, nextVoyage: 1, depots: {}, voyages: [], lines: {} });
export function normalizeFreight(g: Garden) {
  g.freight ??= emptyFreight(); g.freight.lines ??= {};
  g.freight.deliveredRoutes ??= {};
  // Preserve existing saves' delivery evidence before the scheduler trims old safe voyages.
  for (const v of g.freight.voyages) rememberDelivery(g.freight, v);
  if (g.freight.version === 1) {
    // Departed v1 cargo reserved the central warehouse. Finish at that original account;
    // only future departures use the independent port. Never move balances during migration.
    for (const v of g.freight.voyages) if (v.route.to === PORT_PIER) v.legacyWarehouse = true;
    g.freight.version = 2;
  }
}
export function isHarborDeliveryDestination(location: string) {
  return [PORT_PIER, 'volcano-anchor', 'harbor-sailboat', 'harbor-cable', 'harbor-airport'].includes(location);
}
export function isInboundDelivery(freight: Freight, v: Voyage) {
  return !!freight.lines?.[v.route.id] && (intoWarehouse(v.route.to) || isHarborDeliveryDestination(v.route.to))
    && v.settledAt !== undefined && Object.values(v.unloaded).some((n) => (n ?? 0) > 0);
}
function rememberDelivery(freight: Freight, v: Voyage) {
  if (isInboundDelivery(freight, v)) (freight.deliveredRoutes ??= {})[v.route.id] = v.route.vehicle;
}
export const airFreight = (v: FreightVehicle) => v === 'flying-sailboat' || v === 'lava-airship' || v === 'cargo-plane';
const managed = (r: FreightRoute) => airFreight(r.vehicle) && r.lighthouseManaged;
/**
 * Resource vessels unload into the industrial port buffer (layout D). Only the train
 * can transfer that stock to the manor. Production consumes port stock through real orders.
 */
export const PORT_PIER = 'industrial-port';
/** Locations whose storage is the central warehouse (BD-230). */
export const intoWarehouse = (location: string) => location === 'home';
/** The port and factory input share one buffer/account, separate from the manor warehouse. */
export function freightStorage(g: Garden, location: string): Warehouse {
  const w = intoWarehouse(location) ? g.warehouse : location === PORT_PIER ? g.railway?.depot : g.freight.depots[location];
  if (!w) throw new GardenError('航线仓储尚未启用');
  return w;
}
/** Ledger account for a freight location. */
export const freightAccount = (location: string): Account => intoWarehouse(location) ? 'shared:warehouse'
  : location === PORT_PIER ? 'shared:depot:rail-factory' : `shared:depot:${location}`;
const transitAccount = (v: Voyage): Account => `shared:transit:${v.id}`;
const arrivalLocation = (v: Voyage) => v.legacyWarehouse ? 'home' : v.route.to;
/** Guard ALL new managed departures, even empty repositioning; in-flight voyages are never turned back. */
export function mayDepartFreight(g: Garden, route: FreightRoute, now: number) {
  settleLighthouse(g, now);
  return !managed(route) || g.lighthouse.fuel > 0;
}
/** Internal server scheduler API. Transfers only ordinary catalogue materials out of an actual source. */
export function departFreight(g: Garden, route: FreightRoute, manifest: Stock, now: number): Voyage | null {
  normalizeFreight(g);
  settleFreight(g, now);
  if (!mayDepartFreight(g, route, now)) return null;
  if (!['flying-sailboat', 'lava-airship', 'cargo-plane', 'train', 'cable-car'].includes(route.vehicle)
    || !route.id || route.from === route.to || !Number.isFinite(route.milliseconds) || route.milliseconds <= 0
    || route.turnaroundMilliseconds !== undefined && (!Number.isSafeInteger(route.turnaroundMilliseconds) || route.turnaroundMilliseconds < 0)
    || !Number.isFinite(route.distance) || route.distance < 0) throw new GardenError('航线配置无效');
  if (g.freight.voyages.some((v) => v.route.id === route.id && (v.settledAt === undefined || Object.values(v.cargo).some((n) => n! > 0)))) return null;
  const src = freightStorage(g, route.from), dst = freightStorage(g, route.to);
  for (const [id, n] of Object.entries(manifest)) {
    if (!isMaterial(id) || !Number.isSafeInteger(n) || n! < 0 || have(src, id) < n!) throw new GardenError('航次货物无效');
  }
  // Full storage pauses departure (shared SP capacity incl. every reservation), no loss record.
  if (stockSP(manifest) > freeSP(dst)) return null;
  const cargo: Stock = {};
  for (const [id, n] of Object.entries(manifest) as [MaterialId, number][]) if (n) { take(src, id, n); cargo[id] = n; }
  const v: Voyage = { id: `freight-${g.freight.nextVoyage++}`, route: { ...route }, departedAt: now, arrivesAt: now + route.milliseconds,
    loaded: { ...cargo }, cargo, reserved: { ...cargo }, unloaded: {} };
  reserveInbound(dst, v.id, cargo);
  ledgerTransfer(cargo, freightAccount(route.from), transitAccount(v), `voyage:${v.id}:depart`, now, null, 'freight-depart', { route: route.id, trip: v.id });
  g.freight.voyages.push(v);
  return v;
}
const severity = (p: NavigationPeriod) => p.weather === 'thunder' ? 1 : p.weather === 'heavy' || p.weather === 'hail' ? .8
  : p.weather === 'fog' || p.weather === 'rain' || p.weather === 'sleet' ? .55 : p.weather === 'drizzle' ? .3 : 0;
/** Stable server-derived draw: retries, reloads, offline batching and CAS conflicts cannot reroll a voyage. */
function draw(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function freightRisk(route: FreightRoute, p: NavigationPeriod) {
  const covered = p.lit && route.distance <= POWER_RANGE[p.power];
  const protection = covered ? [0, .7, .5, .3][p.power] : 1;
  const vehicle = route.vehicle === 'flying-sailboat' ? 1 : route.vehicle === 'lava-airship' ? .85 : .65;
  return { covered, chance: severity(p) * .4 * vehicle * protection,
    fraction: severity(p) * (covered ? [0, .45, .32, .2][p.power] : .6) };
}
function assess(g: Garden, v: Voyage) {
  if (!managed(v.route)) return;
  // One exposure draw per voyage: choose its strongest documented risk. Sampling more frequently never
  // multiplies the number of dice rolls. Unknown time is omitted; current weather never fills old gaps.
  const candidates = g.lighthouse.navigation.filter((p) => p.to > v.departedAt && p.from < v.arrivesAt && p.measured && p.station && severity(p) > 0);
  let chosen: NavigationPeriod | undefined, risk = { covered: false, chance: 0, fraction: 0 };
  for (const p of candidates) { const r = freightRisk(v.route, p); if (r.chance > risk.chance) { chosen = p; risk = r; } }
  if (!chosen || draw(`${g.createdAt}:${v.id}:${v.departedAt}`) >= risk.chance) return;
  const lost: Stock = {}, dst = freightStorage(g, arrivalLocation(v));
  for (const [id, n] of Object.entries(v.cargo) as [MaterialId, number][]) {
    const count = Math.min(n, Math.max(1, Math.floor(n * risk.fraction)));
    if (!count) continue;
    lost[id] = count; v.cargo[id] = n - count;
    releaseInbound(dst, v.id, { [id]: count }); v.reserved[id] = (v.reserved[id] ?? 0) - count;
    ledger({ id: `voyage:${v.id}:loss:${id}`, at: v.arrivesAt, kind: 'loss', resource: id, amount: count, from: transitAccount(v),
      to: 'sink:freight-accident', actor: null, reason: 'freight-accident', ref: { route: v.route.id, trip: v.id } });
  }
  if (Object.keys(lost).length) v.accident = { at: v.arrivesAt, evidence: { ...chosen,
    from: Math.max(chosen.from, v.departedAt), to: Math.min(chosen.to, v.arrivesAt) }, range: POWER_RANGE[chosen.power], covered: risk.covered, lost };
}
export function settleFreight(g: Garden, now: number) {
  normalizeFreight(g); settleLighthouse(g, now);
  for (const v of g.freight.voyages) {
    if (v.arrivesAt > now) continue;
    if (v.settledAt === undefined) { assess(g, v); v.settledAt = v.arrivesAt; }
    const dst = freightStorage(g, arrivalLocation(v));
    // Release just this voyage's reservation. Any cargo that cannot fit stays in transit and is not lost.
    releaseInbound(dst, v.id);
    for (const [id, n] of Object.entries(v.cargo) as [MaterialId, number][]) if (n) {
      const fit = store(dst, id, n);
      v.cargo[id] = n - fit; v.unloaded[id] = (v.unloaded[id] ?? 0) + fit;
      v.reserved[id] = 0;
      // Key by the cumulative unloaded amount: a later partial unload of the same voyage is a new event.
      if (fit) ledger({ id: `voyage:${v.id}:arrive:${id}:${v.unloaded[id]}`, at: now, kind: 'transfer', resource: id, amount: fit,
        from: transitAccount(v), to: freightAccount(arrivalLocation(v)), actor: null, reason: 'freight-arrive', ref: { route: v.route.id, trip: v.id } });
      if (fit && intoWarehouse(arrivalLocation(v))) recordStorage(g.warehouse, { at: now, by: '', item: id, amount: fit,
        reason: '货运抵达入库', route: v.route.id });
    }
    // A reduced destination capacity cannot let another producer take the waiting cargo's space.
    reserveInbound(dst, v.id, v.cargo);
    v.reserved = { ...v.cargo };
    rememberDelivery(g.freight, v);
  }
  // Completed voyage evidence is copied into the durable accident receipt. Retain live history for any
  // in-flight voyage, and a day for visuals/debugging; offline gaps do not create per-minute allocations.
  const active = g.freight.voyages.filter((v) => v.settledAt === undefined).map((v) => v.departedAt);
  const keepFrom = Math.min(now - 86_400_000, ...active);
  g.lighthouse.navigation = g.lighthouse.navigation.filter((p) => p.to > keepFrom);
}
