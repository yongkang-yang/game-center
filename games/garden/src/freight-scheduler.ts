// Trusted automatic shuttle scheduling. Region modules install lines after unlocking real depots.
// No region/production is fabricated here, and there is deliberately no client dispatch action.
import { GardenError, type Garden } from './sim.js';
import { have, isMaterial, type MaterialId, type Stock } from './materials.js';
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
      || !Number.isFinite(route.distance) || route.distance < 0) throw new GardenError('航线配置无效');
    for (const [id, n] of Object.entries(limits)) if (!isMaterial(id) || !Number.isSafeInteger(n) || n! < 0) throw new GardenError('航次货物无效');
    freightStorage(g, route.from); freightStorage(g, route.to);
  }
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
  for (const [id, limit] of Object.entries(leg.limits) as [MaterialId, number][]) {
    const n = Math.min(limit, have(src, id));
    if (n) cargo[id] = n;
  }
  return cargo;
}
function attempt(g: Garden, line: FreightLine, now: number) {
  const leg = line.legs[line.leg], route = leg.route, cargo = manifest(g, leg);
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
  const lines = Object.values(g.freight.lines!);
  let at = g.lighthouse.settledAt;
  while (true) {
    let changed: boolean;
    do {
      changed = false;
      settleFreight(g, at);
      for (const line of lines) {
        if (line.voyage) {
          const voyage = g.freight.voyages.find((v) => v.id === line.voyage)!;
          if (voyage.settledAt === undefined || Object.values(voyage.cargo).some((n) => n! > 0)) continue;
          delete line.voyage;
          line.leg = line.leg === 0 ? 1 : 0;
          line.readyAt = Math.max(at, voyage.arrivesAt);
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
    let next = now;
    for (const line of lines) {
      const arrival = line.voyage && g.freight.voyages.find((v) => v.id === line.voyage)?.arrivesAt;
      if (arrival && arrival > at) next = Math.min(next, arrival);
      if (!line.voyage && line.readyAt > at) next = Math.min(next, line.readyAt);
    }
    if (at === now) return;
    at = next;
  }
}
