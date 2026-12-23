import { ownRefinery } from './fixtures';
import { inboundOf } from '../src/materials';
import assert from 'node:assert/strict';
import { applyAll, applyWeather, newGarden, normalize, type Garden } from '../src/sim';
import { advanceFreight, installFreightLine } from '../src/freight-scheduler';
import { type FreightLeg, type FreightVehicle } from '../src/lighthouse-freight';
import { commitGardenWeather, type PendingWeather } from '../../../lib/garden-weather';
import { applyStoryRequest } from '../../../lib/garden-stories';

const MIN = 60_000, DAY = 86_400_000, t0 = Date.UTC(2026, 9, 17, 12);
function legs(vehicle: FreightVehicle = 'lava-airship'): [FreightLeg, FreightLeg] {
  const route = { id: 'installed-line', vehicle, lighthouseManaged: true, distance: 60, milliseconds: 5 * MIN };
  return [
    { route: { ...route, from: 'island', to: 'home' }, limits: { wood: 20 } },
    { route: { ...route, from: 'home', to: 'island' }, limits: {} },
  ];
}
function make(vehicle: FreightVehicle = 'lava-airship') {
  const g = newGarden('自动航线', { id: 'a', nick: '甲' }, t0); g.warehouse.level = 3; ownRefinery(g); // 400 SP
  g.freight.depots.island = { level: 1, stock: { wood: 80 } };
  installFreightLine(g, legs(vehicle), t0);
  return g;
}
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, `${a} ≈ ${b}`);
{
  const offline = make(), online = structuredClone(offline);
  applyWeather(offline, { kind: 'thunder', at: t0, measured: new Date(t0).toISOString(), station: '测试站', desc: '', temp: 10, wind: 8, rain: 2 }, t0);
  Object.assign(online, structuredClone(offline));
  for (let t = t0; t <= t0 + 2 * DAY; t += MIN) applyAll(online, [], 'a', t);
  applyAll(offline, [], 'a', t0 + 2 * DAY);
  assert.deepEqual(offline.freight, online.freight, 'offline chronological dispatch matches minute-by-minute polling, including storm loss');
  close(offline.lighthouse.fuel, online.lighthouse.fuel);
  assert.equal(offline.freight.voyages.length, 7, 'one vessel makes loaded legs and empty returns, then waits for real cargo');
  assert.equal(offline.freight.lines!['installed-line'].waiting, 'cargo');
  const total = offline.freight.voyages.reduce((n, v) => n + (v.cargo.wood ?? 0) + (v.accident?.lost.wood ?? 0), offline.warehouse.stock.wood ?? 0);
  assert.equal(total, 80);
  const snapshot = structuredClone(offline.freight);
  normalize(offline, t0 + 5 * DAY); applyAll(offline, [], 'a', t0 + 5 * DAY);
  assert.deepEqual(offline.freight, snapshot, 'reload does not restart completed deliveries or restore losses');
}
{
  const g = make(); g.lighthouse.fuel = .001; g.petals = 10000;
  applyAll(g, [], 'a', t0);
  const flight = structuredClone(g.freight.voyages[0]);
  applyAll(g, [], 'a', t0 + DAY);
  assert.equal(g.freight.voyages.length, 1, 'outage stops the empty return too');
  assert.deepEqual(g.freight.voyages[0].route, flight.route);
  assert.equal(g.freight.voyages[0].unloaded.wood, 20, 'flight arrives on its original route after the tank empties');
  assert.equal(g.freight.lines!['installed-line'].waiting, 'fuel');
  g.warehouse.stock.fuel = 3;
  applyAll(g, [], 'a', t0 + DAY + MIN);
  assert.equal(g.freight.voyages.length, 1, 'warehouse fuel never refills automatically');
  applyStoryRequest(g, [{ op: 'refuelLighthouse', source: 'warehouse', n: 1, id: 'automatic-restore-01' }], 'a', 'restore-request-0001', t0 + DAY + MIN);
  assert.equal(g.freight.voyages.length, 2, 'successful refill automatically dispatches the waiting empty return');
  assert.deepEqual(g.freight.voyages[1].loaded, {});
  assert.equal(g.freight.voyages[1].departedAt, t0 + DAY + MIN, 'no retroactive flight during the outage');
  const copy = structuredClone(g.freight);
  applyStoryRequest(g, [{ op: 'refuelLighthouse', source: 'warehouse', n: 1, id: 'automatic-restore-01' }], 'a', 'restore-request-0001', t0 + DAY + MIN);
  assert.deepEqual(g.freight, copy);
  applyStoryRequest(g, [{ op: 'refuelLighthouse', source: 'warehouse', n: 1, id: 'automatic-restore-01' }], 'a', 'restore-request-0001', t0 + DAY + 60 * MIN);
  assert.equal(g.warehouse.stock.wood, 80);
  assert.equal(g.lighthouse.receipts.length, 1, 'a later replay advances arrivals without repeating the refill');
  assert.equal(g.warehouse.stock.fuel, 2);
}
{
  for (const vehicle of ['flying-sailboat', 'lava-airship', 'cargo-plane'] as const) {
    const g = make(vehicle); g.lighthouse.fuel = 0;
    advanceFreight(g, t0 + DAY);
    assert.equal(g.freight.voyages.length, 0, `${vehicle} cannot create a new flight during outage`);
  }
  for (const vehicle of ['train', 'cable-car'] as const) {
    const g = make(vehicle); g.lighthouse.fuel = 0;
    advanceFreight(g, t0 + DAY);
    assert.equal(g.warehouse.stock.wood, 80, `${vehicle} operates without lighthouse fuel`);
  }
  const g = make(); g.lighthouse.fuel = 0; g.warehouse.stock.wood = 200; g.petals = 1000; // 400 SP: full
  applyAll(g, [], 'a', t0 + DAY);
  assert.equal(g.freight.voyages.length, 0);
  assert.equal(g.freight.depots.island.stock.wood, 80);
  applyAll(g, [{ op: 'refuelLighthouse', source: 'emergency', n: 1, id: 'full-warehouse-restore' }], 'a', t0 + DAY);
  assert.equal(g.freight.lines!['installed-line'].waiting, 'storage');
  assert.equal(g.freight.voyages.length, 0, 'full destination is a pause, not an accident');
  applyAll(g, [], 'a', t0 + DAY + MIN);
  // Like a warehouse-consuming action, this trusted write happens only AFTER advancing the clock.
  g.warehouse.stock.wood = 180; // frees 40 SP = 20 wood
  applyAll(g, [], 'a', t0 + DAY + MIN);
  assert.equal(g.freight.voyages.length, 1);
  assert.equal(g.freight.voyages[0].departedAt, t0 + DAY + MIN);
}
{
  const g = make(), old = structuredClone(g.freight.lines);
  installFreightLine(g, legs(), t0 + MIN);
  assert.deepEqual(g.freight.lines, old, 'unlock retries never replace a live line');
  const invalid = legs(); invalid[1].route.to = 'other';
  assert.throws(() => installFreightLine(g, invalid, t0));
  const unknown = legs(); unknown[0].limits = { souvenir: 1 } as never;
  assert.throws(() => installFreightLine(g, unknown, t0));
  const clone = structuredClone(g); delete clone.freight.lines;
  normalize(clone, t0 + DAY);
  assert.deepEqual(clone.freight.lines, {}, 'old saves gain no fabricated region, route, cargo or industrial source');
}
{
  const g = make(); g.warehouse.stock.wood = 200; // full at 400 SP
  g.freight.depots.factory = { level: 1, stock: {} };
  const route = { id: 'factory-train', vehicle: 'train' as const, lighthouseManaged: false, distance: 20, milliseconds: 5 * MIN };
  installFreightLine(g, [
    { route: { ...route, from: 'home', to: 'factory' }, limits: { wood: 20 } },
    { route: { ...route, from: 'factory', to: 'home' }, limits: {} },
  ], t0);
  applyAll(g, [], 'a', t0);
  assert.equal(g.freight.voyages.length, 2, 'train departure frees room for the other line at the same instant');
  assert.equal(g.freight.voyages.find((v) => v.route.vehicle === 'lava-airship')!.departedAt, t0);
  assert.equal(g.warehouse.stock.wood, 180);
  assert.equal(inboundOf(g.warehouse, 'wood'), 20);
}
{
  let affected: Garden | undefined;
  for (let seed = 0; seed < 100 && !affected; seed++) {
    const g = make(); g.createdAt += seed;
    applyWeather(g, { kind: 'thunder', at: t0, measured: new Date(t0).toISOString(), station: '测试站', desc: '', temp: 10, wind: 8, rain: 2 }, t0);
    applyAll(g, [], 'a', t0 + DAY);
    if (g.freight.voyages.some((v) => v.accident)) affected = g;
  }
  assert(affected, 'automatically dispatched flights experience real deterministic loss');
  const g = affected, voyage = g.freight.voyages.find((v) => v.accident)!;
  assert.equal(voyage.loaded.wood, (voyage.unloaded.wood ?? 0) + (voyage.accident!.lost.wood ?? 0));
  const lost = g.freight.voyages.reduce((sum, v) => sum + (v.accident?.lost.wood ?? 0), 0);
  assert.equal((g.warehouse.stock.wood ?? 0) + lost, 80);
  const snapshot = structuredClone(g.freight);
  const reloaded = JSON.parse(JSON.stringify(g)) as Garden;
  applyAll(reloaded, [], 'a', t0 + 10 * DAY);
  assert.deepEqual(reloaded.freight, snapshot, 'automatic loss and dispatch markers survive long offline/reload');
}
// A slow query and a concurrent location edit must not invent storm evidence in the new place.
{
  const g = make(); g.loc = { lat: 52.37, lon: 4.9, name: '旧地点' }; g.weather = null;
  const pending: PendingWeather = { location: { lat: 52.37, lon: 4.9 }, weather: {
    kind: 'thunder', at: t0, measured: new Date(t0).toISOString(), station: '旧站', desc: '', temp: 10, wind: 8, rain: 2 } };
  applyAll(g, [{ op: 'setLoc', loc: { lat: 50, lon: 5, name: '新地点' } }], 'a', t0);
  commitGardenWeather(g, pending, t0 + MIN);
  assert.equal(g.weather, null); assert.equal(g.lighthouse.weather, null);
  applyAll(g, [{ op: 'setLoc', loc: null }], 'a', t0 + MIN);
  commitGardenWeather(g, pending, t0 + MIN);
  assert.equal(g.lighthouse.weather, null, 'disabling weather during the fetch also rejects it');
  g.loc = { ...pending.location, name: '旧地点' };
  commitGardenWeather(g, pending, t0 + MIN);
  assert.equal(g.lighthouse.weather?.station, '旧站');
  const observed = structuredClone(g.lighthouse.weather);
  commitGardenWeather(g, { ...pending, weather: { ...pending.weather, kind: 'clear' } }, t0 + 2 * MIN);
  assert.deepEqual(g.lighthouse.weather, observed, 'a concurrent fresh observation wins');
}
console.log('freight scheduler: chronological shuttles, offline equivalence, automatic restart, empty positioning, storage pauses and location-bound weather');

// Station shutdown stops new work, including empty repositioning, but completes an existing voyage.
{
  const g = make('cable-car'); applyAll(g, [], 'a', t0);
  const line = g.freight.lines!['installed-line']; line.paused = true;
  applyAll(g, [], 'a', t0 + DAY);
  assert.equal(g.warehouse.stock.wood, 20); assert.equal(g.freight.voyages.length, 1);
  assert.equal(line.waiting, 'station');
  line.paused = false; applyAll(g, [], 'a', t0 + DAY);
  assert.equal(g.freight.voyages.length, 2); assert.equal(g.freight.voyages[1].departedAt, t0 + DAY);
}
// Destination reservations arbitrate competing lines even without an explicit capacity setting.
{
  const g = make('cable-car'); g.warehouse.capacitySP = 6;
  const other = legs('train');
  for (const l of other) l.route.id = 'second-line';
  installFreightLine(g, other, t0);
  applyAll(g, [], 'a', t0);
  assert.equal(g.freight.voyages.length, 1); assert.equal(g.freight.voyages[0].cargo.wood, 3);
  assert.equal(inboundOf(g.warehouse, 'wood'), 3);
  assert.equal(g.freight.lines!['second-line'].waiting, 'storage');
  assert.equal(g.freight.depots.island.stock.wood, 77);
  applyAll(g, [], 'a', t0 + DAY);
  assert.equal(g.warehouse.stock.wood, 3); assert.equal(g.freight.depots.island.stock.wood, 77);
  assert(!g.freight.voyages.some((v) => v.accident));
}
