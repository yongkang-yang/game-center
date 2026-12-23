// BD-291. Clock/maintenance only; freight owns its own in-transit ledger.
import { GardenError, type Garden, type Weather, type WeatherKind } from './sim.js';
import { have, store, take, warehouseCap } from './materials.js';
import { ledger } from './economy.js';
import { EMERGENCY_CATALOG } from './market.js';

const DAY = 86_400_000;
export type LighthouseLevel = 1 | 2 | 3;
export const TANK_CAPACITY = [0, 60, 80, 100] as const;
export const POWER_RANGE = [0, 45, 70, 100] as const;
export const POWER_BURN = [0, 10, 11, 12] as const; // units / ordinary-weather day: all nine combinations last 5–10 days
export const LIGHTHOUSE_UPGRADE = { tank: [0, 0, 300, 800], power: [0, 0, 400, 900] } as const;
// BD-292 shares one emergency fuel price across warehouse and direct tank purchases.
export const EMERGENCY_FUEL_PRICE = EMERGENCY_CATALOG.fuel;
export const FUEL_BATCH_MAX = 100;
export const WEATHER_EVIDENCE_TTL = 10 * 60_000;
export interface NavigationPeriod {
  from: number; to: number; lit: boolean; power: LighthouseLevel;
  weather: WeatherKind | null; station?: string; measured?: string;
}
export interface FuelReceipt { id: string; by: string; at: number; amount: number; source: 'warehouse' | 'emergency' | 'purchase'; cost: number }
export interface Lighthouse {
  version: 1; tank: LighthouseLevel; power: LighthouseLevel; fuel: number; settledAt: number;
  /** Cumulative fuel burned since installation; whole units are reported to the ledger (BD-295). */
  burned?: number;
  /** The harbour has handed the lamp over, with a full tank. Happens once. */
  handed?: true;
  weather: { from: number; to: number; kind: WeatherKind; station: string; measured: string } | null;
  navigation: NavigationPeriod[];
  /** Permanent business-operation receipts; request-cache eviction must never allow a second debit. */
  receipts: FuelReceipt[];
  upgrades: { id: string; by: string; at: number; part: 'tank' | 'power'; level: LighthouseLevel }[];
}
export const emptyLighthouse = (now: number): Lighthouse => ({ version: 1, tank: 1, power: 1, fuel: 60,
  settledAt: now, weather: null, navigation: [], receipts: [], upgrades: [] });
export function normalizeLighthouse(g: Garden, now: number) {
  // Installation is today, never a retroactive bill for an old garden.
  g.lighthouse ??= emptyLighthouse(now);
}
/**
 * The harbour keeps the lamp burning until the garden can make its own fuel, which takes both the refinery and the
 * oil well: before that the tank must not run dry and stop every ship, the one that brings the crude included.
 * It then hands the lamp over with a full tank, so the first batches have days to arrive. Gardens that already had
 * both when this rule came in get the same tank once.
 */
type FuelGarden = Pick<Garden, 'expansion'> & Partial<Pick<Garden, 'testOwnFuel' | 'volcanoIsland'>>;
/** Since when the garden burns its own fuel; undefined while the harbour still keeps the lamp. */
function ownFuelSince(g: FuelGarden) {
  if (g.testOwnFuel) return 0;
  const refinery = g.expansion.built.find(b => b.project === 'refinery'), island = g.volcanoIsland;
  return refinery && island?.facilities.oil?.level ? Math.max(refinery.at, island.oilSince ?? 0) : undefined;
}
export const fuelManaged = (g: FuelGarden) => ownFuelSince(g) !== undefined;
export const lampLit = (g: FuelGarden & Pick<Garden, 'lighthouse'>) => !fuelManaged(g) || g.lighthouse.fuel > 0 || !g.testOwnFuel && !g.lighthouse.handed;
export const weatherBurn = (kind: WeatherKind | null) => kind === 'thunder' ? 2.5 : kind === 'heavy' || kind === 'hail' ? 2.2
  : kind === 'rain' || kind === 'fog' || kind === 'sleet' ? 1.8 : kind === 'drizzle' ? 1.4 : 1;
export const ordinaryDays = (l: Lighthouse) => l.fuel / POWER_BURN[l.power];
export function lighthouseStatus(l: Lighthouse, now: number, managed = true) {
  if (!managed) return { fuel: l.fuel, lit: true, range: POWER_RANGE[l.power], days: Infinity };
  const known = l.weather && l.weather.from <= now && now < l.weather.to ? l.weather.kind : null;
  const elapsed = Math.max(0, now - l.settledAt);
  const extraWeatherTime = l.weather ? Math.max(0, Math.min(now, l.weather.to) - Math.max(l.settledAt, l.weather.from)) : 0;
  const fuel = Math.max(0, l.fuel - (elapsed + extraWeatherTime * (weatherBurn(l.weather?.kind ?? null) - 1)) / DAY * POWER_BURN[l.power]);
  return { fuel, lit: fuel > 1e-8, range: POWER_RANGE[l.power], days: fuel / POWER_BURN[l.power] / weatherBurn(known) };
}
function append(l: Lighthouse, p: NavigationPeriod) {
  if (p.to <= p.from) return;
  const last = l.navigation.at(-1);
  if (last && last.to === p.from && last.lit === p.lit && last.power === p.power && last.weather === p.weather
    && last.measured === p.measured && last.station === p.station) last.to = p.to;
  else l.navigation.push(p);
}
/** Call inside the garden-row CAS transaction. No client-supplied elapsed time or weather. */
export function settleLighthouse(g: Garden, now: number) {
  normalizeLighthouse(g, now);
  const l = g.lighthouse;
  if (now <= l.settledAt) return;
  let from = l.settledAt;
  const since = ownFuelSince(g), free = Math.min(now, since ?? now); // the harbour's own oil, up to the handover
  const w = l.weather;
  while (from < now) {
    const known = w && from >= w.from && from < w.to;
    const kept = from < free;
    if (!kept && since !== undefined && !g.testOwnFuel && !l.handed) { l.handed = true; l.fuel = Math.max(l.fuel, TANK_CAPACITY[l.tank]); }
    const to = Math.min(kept ? free : now, w && from < w.from ? w.from : known ? w.to : now);
    const rate = POWER_BURN[l.power] * weatherBurn(known ? w.kind : null) / DAY;
    const until = kept ? to : Math.min(to, from + l.fuel / rate);
    const evidence = { weather: known ? w.kind : null, ...(known ? { station: w.station, measured: w.measured } : {}) };
    if (until > from) append(l, { from, to: until, lit: true, power: l.power, ...evidence });
    if (until < to) append(l, { from: until, to, lit: false, power: l.power, ...evidence });
    if (kept) { from = to; continue; }
    const used = Math.min(l.fuel, (to - from) * rate);
    l.fuel = Math.max(0, l.fuel - (to - from) * rate);
    if (l.fuel < 1e-8) l.fuel = 0;
    ledgerBurn(l, from, rate, used);
    from = to;
  }
  l.settledAt = now;
}
/** One ledger event per whole unit burned, at the moment it ran out (deterministic id = unit number). */
function ledgerBurn(l: Lighthouse, from: number, rate: number, used: number) {
  const before = l.burned ?? 0, after = before + used;
  l.burned = after;
  for (let unit = Math.floor(before + 1e-9) + 1; unit <= Math.floor(after + 1e-9); unit++)
    ledger({ id: `lighthouse:burn:${unit}`, at: Math.round(from + (unit - before) / rate), kind: 'consume', resource: 'fuel', amount: 1,
      from: 'shared:lighthouse', to: 'sink:lighthouse-burn', actor: null, reason: 'lighthouse-burn' });
}
/** An observation establishes only the next short interval; never paints an offline gap with today's storm. */
export function recordNavigationWeather(g: Garden, w: Weather, now: number) {
  settleLighthouse(g, now);
  const measured = Date.parse(w.measured);
  const reliable = w.station && Number.isFinite(measured) && measured <= now + 60_000 && now - measured <= 20 * 60_000;
  g.lighthouse.weather = reliable ? { from: now, to: Math.min(now + WEATHER_EVIDENCE_TTL, measured + 20 * 60_000),
    kind: w.kind, station: w.station, measured: w.measured } : null;
}
function quantity(n: number) {
  if (!Number.isSafeInteger(n) || n <= 0 || n > FUEL_BATCH_MAX) throw new GardenError(`请选择 1–${FUEL_BATCH_MAX} 单位燃油`);
}
function operationId(id: string) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{12,80}$/.test(id)) throw new GardenError('请刷新页面后重试');
}
export function emergencyFuelCost(n: number) { quantity(n); return n * EMERGENCY_FUEL_PRICE; }
/** Explicit transfer; having fuel in storage never fills the lighthouse automatically. */
export function refuelLighthouse(g: Garden, source: 'warehouse' | 'emergency' | 'purchase', n: number, id: string, who: string, now: number) {
  operationId(id);
  settleLighthouse(g, now);
  const l = g.lighthouse;
  const prior = l.receipts.find((r) => r.id === id);
  if (prior) {
    if (prior.by !== who || prior.source !== source || prior.amount !== n) throw new GardenError('这次补油记录已被使用');
    return;
  }
  quantity(n);
  if (!['warehouse', 'emergency', 'purchase'].includes(source)) throw new GardenError('请选择补油来源');
  const cost = source === 'warehouse' ? 0 : emergencyFuelCost(n);
  if (source !== 'purchase' && n > TANK_CAPACITY[l.tank] - l.fuel + 1e-8) throw new GardenError('油罐放不下这么多燃油');
  if (source === 'warehouse' && have(g.warehouse, 'fuel') < n) throw new GardenError('仓库燃油不够，可以高价应急加注');
  if (source === 'purchase' && warehouseCap(g.warehouse, 'fuel') - have(g.warehouse, 'fuel') < n)
    throw new GardenError('仓库放不下，可以选择直接应急加注油罐');
  if (g.petals < cost) throw new GardenError('花瓣还不够');
  // All checks precede either debit. Direct injection never touches warehouse capacity.
  g.petals -= cost;
  if (source === 'warehouse') take(g.warehouse, 'fuel', n);
  if (source === 'purchase') store(g.warehouse, 'fuel', n); else l.fuel += n;
  l.receipts.push({ id, by: who, at: now, amount: n, source, cost });
  const ref = { delivery: id };
  if (cost) ledger({ id: `fuel:${id}:petals`, at: now, kind: 'purchase', resource: 'petals', amount: cost, from: 'shared:petals', to: 'sink:fuel-purchase', actor: who, reason: `fuel-${source}`, ref });
  ledger({ id: `fuel:${id}:fuel`, at: now, kind: source === 'warehouse' ? 'transfer' : 'purchase', resource: 'fuel', amount: n,
    from: source === 'warehouse' ? 'shared:warehouse' : 'source:fuel-purchase', to: source === 'purchase' ? 'shared:warehouse' : 'shared:lighthouse', actor: who, reason: `fuel-${source}`, ref });
}
export function upgradeLighthouse(g: Garden, part: 'tank' | 'power', expected: number, id: string, who: string, now: number) {
  operationId(id);
  settleLighthouse(g, now);
  const l = g.lighthouse;
  const prior = l.upgrades.find((r) => r.id === id);
  if (prior) {
    if (prior.by !== who || prior.part !== part || prior.level !== expected + 1) throw new GardenError('这次升级记录已被使用');
    return;
  }
  if (part !== 'tank' && part !== 'power') throw new GardenError('请选择储油罐或灯泡');
  if (l[part] !== expected) throw new GardenError('等级已经变化，请刷新后再升级');
  if (l[part] >= 3) throw new GardenError('已经是 V3 了');
  const level = (l[part] + 1) as LighthouseLevel, cost = LIGHTHOUSE_UPGRADE[part][level];
  if (g.petals < cost) throw new GardenError('花瓣还不够');
  g.petals -= cost; l[part] = level;
  l.upgrades.push({ id, by: who, at: now, part, level });
}
