// Trusted automatic shuttle scheduling. Region modules install lines after unlocking real depots.
// No region/production is fabricated here, and there is deliberately no client dispatch action.
import { rememberHarborDeliveries } from './harbor-progress.js';
import { AIRPORT_CARGO, cargoRunwayReadyAt } from './airport-runway.js';
import { settleHarbor, nextHarborEvent } from './harbor.js';
import { GardenError, type Garden } from './sim.js';
import { have, isMaterial, freeSP, SP, type MaterialId, type Stock } from './materials.js';
import { nextRailwayEvent, settleRailwayAt } from './railway.js';
import { nextSnowEvent, settleSnow } from './snow-island.js';
import { nextTropicalEvent, settleTropical } from './tropical-island.js';
import { nextVolcanoEvent, settleVolcano } from './volcano-island.js';
import { nextResourceEvent, settleResourceIsland } from './resource-island.js';
import { airFreight, departFreight, freightStorage, normalizeFreight, settleFreight,
  type FreightLeg, type FreightLine } from './lighthouse-freight.js';

/** Register once from a server-owned unlock, in the same CAS as creating the island buffers. */
export function installFreightLine(g: Garden, legs: [FreightLeg, FreightLeg], now: number) {
  normalizeFreight(g);
  const [a, b] = legs;
  if (!a.route.id || a.route.id !== b.route.id || a.route.from !== b.route.to || a.route.to !== b.route.from
    || a.route.from === a.route.to || a.route.vehicle !== b.route.vehicle) throw new GardenError('往返航线配置无效');
  for (const { route, limits } of legs) {
    if (!['flying-sailboat', 'lava-airship', 'cargo-plane', 'train', 'cable-car'].includes(route.vehicle)
      || !Number.isSafeInteger(route.milliseconds) || route.milliseconds <= 0
      || route.turnaroundMilliseconds !== undefined && (!Number.isSafeInteger(route.turnaroundMilliseconds) || route.turnaroundMilliseconds < 0)
      || !Number.isFinite(route.distance) || route.distance < 0) throw new GardenError('航线配置无效');
    for (const [id, n] of Object.entries(limits)) if (!isMaterial(id) || !Number.isSafeInteger(n) || n! < 0) throw new GardenError('航次货物无效');
    freightStorage(g, route.from); freightStorage(g, route.to);
  }
  for (const leg of legs) if (leg.capacitySP !== undefined && (!Number.isSafeInteger(leg.capacitySP) || leg.capacitySP <= 0)) throw new GardenError('载货容量无效');
  const old = g.freight.lines![a.route.id];
  if (old) {
    if (JSON.stringify(old.legs) !== JSON.stringify(legs)) throw new GardenError('这条航线已经启用');
    return;
  }
  if (g.freight.voyages.some((v) => v.route.id === a.route.id && (v.settledAt === undefined || Object.values(v.cargo).some((n) => n! > 0))))
    throw new GardenError('这条航线的载具还在途中');
  g.freight.lines![a.route.id] = { legs: structuredClone(legs), leg: 0, readyAt: Math.max(now, g.lighthouse.settledAt) };
}

function manifest(g: Garden, leg: FreightLeg): Stock {
  const src = freightStorage(g, leg.route.from), cargo: Stock = {};
  let room = Math.min(leg.capacitySP ?? Infinity, freeSP(freightStorage(g, leg.route.to)));
  for (const [id, limit] of Object.entries(leg.limits) as [MaterialId, number][]) {
    const n = Math.min(limit, have(src, id), Math.floor(room / SP[id]));
    if (n) { cargo[id] = n; room -= n * SP[id]; }
  }
  return cargo;
}
function attempt(g: Garden, line: FreightLine, now: number) {
  if (line.paused) { line.waiting = 'station'; return; }
  const leg = line.legs[line.leg], route = leg.route;
  if (route.vehicle === 'cargo-plane' && (route.from === AIRPORT_CARGO || route.to === AIRPORT_CARGO)) {
    const ready = cargoRunwayReadyAt(g, now, route.to === AIRPORT_CARGO ? route.milliseconds : 0);
    if (ready > now) { line.readyAt = ready; line.waiting = 'runway'; return; }
  }
  const cargo = manifest(g, leg);
  if (!Object.keys(cargo).length && Object.entries(leg.limits).some(([id, limit]) => limit! > 0 && have(freightStorage(g, route.from), id as MaterialId) > 0)) {
    line.waiting = 'storage'; return;
  }
  // A return leg may reposition empty. An idle shuttle needn't fly empty circles when neither
  // terminal has cargo: wait at its current terminal until actual stock appears.
  if (!Object.keys(cargo).length && !Object.keys(manifest(g, line.legs[line.leg === 0 ? 1 : 0])).length) {
    line.waiting = 'cargo'; return;
  }
  const voyage = departFreight(g, route, cargo, now);
  if (!voyage) {
    line.waiting = airFreight(route.vehicle) && route.lighthouseManaged && g.lighthouse.fuel <= 0 ? 'fuel' : 'storage';
    return;
  }
  line.voyage = voyage.id; delete line.waiting;
}

/** Replay actual departures/arrivals chronologically, before advancing fuel to the request's now.
 * Polling frequency, offline batching and two CAS writers must produce the same voyage decisions. */
export function advanceFreight(g: Garden, now: number) {
  normalizeFreight(g);
  if (now < g.lighthouse.settledAt) return;
  let at = g.lighthouse.settledAt;
  while (true) {
    let changed: boolean;
    do {
      changed = false;
      settleFreight(g, at);
      rememberHarborDeliveries(g);
      settleResourceIsland(g, at);
      settleHarbor(g, at);
      settleVolcano(g, at);
      settleSnow(g, at);
      if (settleTropical(g, at)) changed = true;
      // Stable tie order: arrivals/production, railway, then installed freight lines.
      // A train departure can reserve home space or unblock a waiting freight line.
      if (settleRailwayAt(g, at)) changed = true;
      const lines = Object.values(g.freight.lines!);
      for (const line of lines) {
        if (line.voyage) {
          const voyage = g.freight.voyages.find((v) => v.id === line.voyage)!;
          if (voyage.settledAt === undefined || Object.values(voyage.cargo).some((n) => n! > 0)) continue;
          delete line.voyage;
          line.leg = line.leg === 0 ? 1 : 0;
          line.readyAt = Math.max(at, voyage.arrivesAt) + (voyage.route.turnaroundMilliseconds ?? 0);
          changed = true;
        }
        if (line.readyAt <= at) {
          attempt(g, line, at);
          if (line.voyage) changed = true;
        }
      }
      // A departure can free storage for another line at this same instant. Reach the same
      // stable state regardless of how often either member polls the garden.
    } while (changed);
    let next = Math.min(nextTropicalEvent(g, at, now), nextSnowEvent(g, at, now), nextResourceEvent(g, at, now), nextVolcanoEvent(g, at, now), nextRailwayEvent(g, at, now), nextHarborEvent(g, at, now));
    for (const line of Object.values(g.freight.lines!)) {
      const arrival = line.voyage && g.freight.voyages.find((v) => v.id === line.voyage)?.arrivesAt;
      if (arrival && arrival > at) next = Math.min(next, arrival);
      if (!line.voyage && line.readyAt > at) next = Math.min(next, line.readyAt);
    }
    if (at === now) {
      // Continuous production must not grow a safe-voyage journal in JSONB. Retain active cargo,
      // accident evidence and a short visual cache; nextVoyage is the durable sequence authority.
      const recent = new Set(g.freight.voyages.slice(-32).map((v) => v.id));
      const active = new Set(Object.values(g.freight.lines!).map((l) => l.voyage));
      g.freight.voyages = g.freight.voyages.filter((v) => recent.has(v.id) || active.has(v.id) || v.accident
        || v.settledAt === undefined || Object.values(v.cargo).some((n) => n! > 0));
      return;
    }
    at = next;
  }
}
