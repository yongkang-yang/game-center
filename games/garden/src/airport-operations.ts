// DUET-14: shared passenger missions, separate from resource-freighter ownership and scheduling.
import { GardenError, COMPANIONS, FISH, SPECIES, type Garden, type SpeciesId } from './sim.js';
import { airportOpened, isBuilt } from './expansion.js';
import { fishCapacity } from './home-expansion.js';
import { ledger } from './economy.js';
import { passengerRunwayReadyAt } from './airport-runway.js';

const HOUR = 3600_000;
export const TRAVEL_PRICE = 30;
export const MAX_DESTINATIONS = 12;
export interface Destination { id: string; name: string; hours: 24 | 48 }
export interface Postcard { destination: string; name: string; firstAt: number; lastAt: number; visits: number; notes: Record<string, string> }
export type AirportMission = {
  id: number; by: string; departedAt: number; arrivesAt: number; cost: number;
} & ({ kind: 'travel'; destination: Destination; seed?: SpeciesId } | { kind: 'import'; item: string });
export interface AirportOperations {
  version: 1; nextMission: number; nextDestination: number; destinations: Destination[];
  mission?: AirportMission;
  postcards: Postcard[];
  lastArrival?: AirportMission;
  reception?: { id: number; item: string; at: number };
}
export type AirportAction =
  | { op: 'airportTravel'; destination: string; expected: number }
  | { op: 'airportImport'; item: string; expected: number }
  | { op: 'airportReceive'; id: number }
  | { op: 'airportDestination'; name: string; hours: number; expected: number }
  | { op: 'airportPostcard'; destination: string; text: string };
export const emptyAirport = (): AirportOperations => ({ version: 1, nextMission: 1, nextDestination: 1,
  destinations: [{ id: 'rotterdam', name: '鹿特丹', hours: 24 }, { id: 'amsterdam', name: '阿姆斯特丹', hours: 48 }], postcards: [] });
export function normalizeAirport(g: Garden) { g.airport ??= emptyAirport(); }
export const airportReady = (g: Garden) => !!airportOpened(g) && isBuilt(g, 'airport_terminal') && isBuilt(g, 'airport_tower');
export function airportImports() {
  return [
    ...COMPANIONS.map(p => ({ id: `pet:${p.kind}`, name: p.name, price: 0, hours: 24 })),
    ...FISH.map(f => ({ id: `fish:${f.kind}`, name: f.name, price: f.price, hours: 24 })),
    ...SPECIES.filter(s => s.price > 0).map(s => ({ id: `flower:${s.id}`, name: `${s.name}种子`, price: s.price, hours: 48 })),
  ];
}
export function importOwned(g: Garden, item: string) {
  const [type, kind] = item.split(':');
  return type === 'pet' ? !!g.companions?.[kind as keyof NonNullable<Garden['companions']>] : type === 'flower' ? g.species.includes(kind as SpeciesId) : false;
}
/** Fish reserve a living pond slot, independently of material-storage SP. */
export const airportFishReserved = (g: Pick<Garden, 'airport'>) => g.airport?.mission?.kind === 'import' && g.airport.mission.item.startsWith('fish:') ? 1 : 0;
function requireReady(g: Garden) { if (!airportReady(g)) throw new GardenError('先建好三段跑道、航站楼与塔台'); }
function freshMission(g: Garden, expected: number, who: string, now: number) {
  if (!Number.isSafeInteger(expected) || expected < 1 || expected > g.airport.nextMission) throw new GardenError('航班状态变了，请刷新');
  if (expected < g.airport.nextMission) {
    // A retry is a no-op. Only a slot just taken by the other member (still current or last) is reported.
    const placed = [g.airport.mission, g.airport.lastArrival].find(m => m?.id === expected);
    if (placed && placed.by !== who) throw new GardenError('另一位刚刚安排了航班，请刷新后再看');
    return false;
  }
  requireReady(g);
  if (g.airport.mission) throw new GardenError('旅行机正在执行任务，回来并接机后再出发');
  if (passengerRunwayReadyAt(g, now) > now) throw new GardenError('货机正在起降，请稍等一会儿再安排旅行机');
  return true;
}
function dispatch(g: Garden, mission: AirportMission) {
  if (g.petals < mission.cost) throw new GardenError('花瓣还不够');
  g.petals -= mission.cost; g.airport.mission = mission; g.airport.nextMission++;
  ledger({ id: `airport:mission:${mission.id}:pay`, at: mission.departedAt, kind: 'consume', resource: 'petals', amount: mission.cost,
    from: 'shared:petals', to: 'sink:airport', actor: mission.by, reason: 'airport-dispatch' });
}
export function startAirportTravel(g: Garden, destination: string, expected: number, who: string, now: number) {
  if (!freshMission(g, expected, who, now)) return;
  const d = g.airport.destinations.find(d => d.id === destination);
  if (!d) throw new GardenError('没有这个旅行目的地');
  const seed = (['rainbow', 'bluerose'] as const).find(id => !g.species.includes(id));
  dispatch(g, { id: expected, kind: 'travel', destination: { ...d }, seed, cost: TRAVEL_PRICE, by: who, departedAt: now, arrivesAt: now + d.hours * HOUR });
}
export function startAirportImport(g: Garden, item: string, expected: number, who: string, now: number) {
  if (!freshMission(g, expected, who, now)) return;
  const def = airportImports().find(d => d.id === item);
  if (!def) throw new GardenError('暂时不能进口这个伙伴或种子');
  if (importOwned(g, item)) throw new GardenError('已经在花园里了');
  if (item.startsWith('fish:') && g.fish.length >= fishCapacity(g)) throw new GardenError('池塘没有空位，先扩建池塘');
  dispatch(g, { id: expected, kind: 'import', item, cost: def.price, by: who, departedAt: now, arrivesAt: now + def.hours * HOUR });
}
/** Travel keepsakes survive any absence; passenger missions never enter ordinary freight loss rules. */
export function settleAirport(g: Garden, now: number) {
  const m = g.airport?.mission;
  if (!m || m.arrivesAt > now) return;
  g.airport.lastArrival = structuredClone(m);
  if (m.kind !== 'travel') return;
  let card = g.airport.postcards.find(p => p.destination === m.destination.id);
  if (!card) {
    card = { destination: m.destination.id, name: m.destination.name, firstAt: m.arrivesAt, lastAt: m.arrivesAt, visits: 0, notes: {} };
    g.airport.postcards.push(card);
  }
  card.visits++; card.lastAt = m.arrivesAt;
  // A cultivar unlock is shared gardening progress, distinct from tropical material `seed`.
  if (m.seed && !g.species.includes(m.seed)) g.species.push(m.seed);
  delete g.airport.mission;
}
export function receiveAirportImport(g: Garden, id: number, who: string, now: number) {
  const m = g.airport.mission;
  if (!Number.isSafeInteger(id) || id < 1) throw new GardenError('请选择抵达的航班');
  if (!m || m.id !== id) return;
  if (m.kind !== 'import' || m.arrivesAt > now) throw new GardenError('进口航班还没到');
  const [type, kind] = m.item.split(':');
  if (importOwned(g, m.item)) {
    // An older shop client may have unlocked the same variety while this plane was away.
    g.petals += m.cost;
    ledger({ id: `airport:mission:${m.id}:refund`, at: now, kind: 'create', resource: 'petals', amount: m.cost,
      from: 'source:airport-refund', to: 'shared:petals', actor: who, reason: 'airport-duplicate-refund' });
  } else if (type === 'pet') {
    const def = COMPANIONS.find(p => p.kind === kind);
    if (!def) throw new GardenError('这个伙伴暂时不能接机');
    (g.companions ??= {})[def.kind] = { adoptedAt: now, by: who, fedUntil: now + 24 * HOUR, petted: {} };
  } else if (type === 'fish') {
    const def = FISH.find(f => f.kind === kind);
    if (!def || g.fish.length >= fishCapacity(g)) throw new GardenError('池塘暂时没有空位，航班会安全等候');
    g.fish.push({ id: `airport-fish-${m.id}`, kind: def.kind, at: now, by: who });
    if (!g.album.fishKinds.includes(def.kind)) g.album.fishKinds.push(def.kind);
  } else if (type === 'flower') {
    const def = SPECIES.find(s => s.id === kind && s.price > 0);
    if (!def) throw new GardenError('这个种子暂时不能接机');
    g.species.push(def.id);
  } else throw new GardenError('没有这个进口物品');
  g.airport.lastArrival = structuredClone(m); g.airport.reception = { id: m.id, item: m.item, at: now }; delete g.airport.mission;
}
export function addAirportDestination(g: Garden, name: string, hours: number, expected: number) {
  requireReady(g);
  if (!Number.isSafeInteger(expected) || expected < 1 || expected > g.airport.nextDestination) throw new GardenError('目的地列表变了，请刷新');
  if (expected < g.airport.nextDestination) {
    // A retry of the same city is a no-op; a different city sent at the same time must not be dropped silently.
    if (typeof name === 'string' && g.airport.destinations.find(d => d.id === `place-${expected}`)?.name === name.trim()) return;
    throw new GardenError('目的地列表刚刚更新了，请刷新后再添加');
  }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 24 || ![24, 48].includes(hours)) throw new GardenError('目的地需要 1–24 个字，旅行时长为一天或两天');
  if (g.airport.destinations.length >= MAX_DESTINATIONS) throw new GardenError('已经记下十二个目的地了');
  if (g.airport.destinations.some(d => d.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase())) throw new GardenError('已经有这个目的地了');
  g.airport.destinations.push({ id: `place-${expected}`, name: name.trim(), hours: hours as 24 | 48 }); g.airport.nextDestination++;
}
export function noteAirportPostcard(g: Garden, destination: string, text: string, who: string) {
  const card = g.airport.postcards.find(c => c.destination === destination);
  if (!card) throw new GardenError('这张明信片还没到');
  if (typeof text !== 'string' || text.length > 120) throw new GardenError('明信片留言最多 120 个字');
  card.notes[who] = text.trim();
}
