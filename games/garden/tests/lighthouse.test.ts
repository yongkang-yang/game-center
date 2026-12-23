import { ownRefinery } from './fixtures';
import { inboundOf, reservedSP, SP } from '../src/materials';
import assert from 'node:assert/strict';
import { withLedger, type LedgerEvent } from '../src/economy';
import { newGarden, normalize, applyAll, applyWeather, type Garden, type Weather } from '../src/sim';
import { emergencyFuelCost, lighthouseStatus, POWER_BURN, POWER_RANGE, TANK_CAPACITY, settleLighthouse, refuelLighthouse, upgradeLighthouse } from '../src/lighthouse';
import { departFreight, mayDepartFreight, settleFreight, freightRisk, type FreightRoute } from '../src/lighthouse-freight';
import { store, have } from '../src/materials';
import { applyStoryRequest } from '../../../lib/garden-stories';
const DAY = 86_400_000, MIN = 60_000, t0 = Date.UTC(2026, 9, 17, 12);
// Level-3 central warehouse (400 SP): these cases are about fuel and voyages, not storage limits.
const make = (at = t0) => { const g = newGarden('灯塔', { id: 'a', nick: '甲' }, at); g.warehouse.level = 3; return ownRefinery(g); };
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, `${a} ≈ ${b}`);
const weather = (kind: Weather['kind'], at: number): Weather => ({ kind, at, measured: new Date(at).toISOString(), station: '测试站', desc: '', temp: 10, wind: 8, gust: 8, rain: 2 });
const route: FreightRoute = { id: 'test-flying-line', vehicle: 'flying-sailboat', lighthouseManaged: true,
  from: 'test-source', to: 'home', distance: 40, milliseconds: 5 * MIN };
function shipping(at = t0) {
  const g = make(at); g.freight.depots['test-source'] = { level: 1, stock: { wood: 80, stone: 80 } }; return g;
}
{
  const g = make(); delete (g as Partial<Garden>).lighthouse; delete (g as Partial<Garden>).freight;
  normalize(g, t0 + 90 * DAY); close(g.lighthouse.fuel, 60);
  settleLighthouse(g, t0 + 91 * DAY); close(g.lighthouse.fuel, 50);
  settleLighthouse(g, t0 + 91 * DAY); close(g.lighthouse.fuel, 50);
  settleLighthouse(g, t0); close(g.lighthouse.fuel, 50);
  for (const tank of [1, 2, 3] as const) for (const power of [1, 2, 3] as const) {
    const days = TANK_CAPACITY[tank] / POWER_BURN[power]; assert(days >= 5 && days <= 10);
  }
}
{
  const one = make(), many = make();
  applyWeather(one, weather('thunder', t0), t0); applyWeather(many, weather('thunder', t0), t0);
  for (let t = t0 + MIN; t <= t0 + DAY; t += MIN) settleLighthouse(many, t);
  settleLighthouse(one, t0 + DAY);
  close(one.lighthouse.fuel, many.lighthouse.fuel);
  close(one.lighthouse.fuel, 60 - 10 - 10 * 1.5 / 144); // only ten documented minutes of storm
  close(lighthouseStatus(make().lighthouse, t0 + DAY).fuel, 50);
  assert(one.lighthouse.navigation.some((p) => p.weather === null));
  const stale = make(); applyWeather(stale, { ...weather('thunder', t0), measured: new Date(t0 - DAY).toISOString() }, t0);
  settleLighthouse(stale, t0 + DAY); close(stale.lighthouse.fuel, 50);
}
{
  const g = make(); g.lighthouse.fuel = 0; g.petals = 100000;
  g.warehouse.stock.fuel = 80;
  refuelLighthouse(g, 'emergency', 10, 'direct-refill-0001', 'a', t0);
  assert.equal(g.warehouse.stock.fuel, 80); assert.equal(g.petals, 100000 - emergencyFuelCost(10));
  refuelLighthouse(g, 'emergency', 10, 'direct-refill-0001', 'a', t0); assert.equal(g.lighthouse.fuel, 10);
  assert.throws(() => refuelLighthouse(g, 'emergency', 10, 'direct-refill-0001', 'b', t0));
  refuelLighthouse(g, 'warehouse', 20, 'storage-refill-01', 'a', t0); assert.equal(g.lighthouse.fuel, 30); assert.equal(have(g.warehouse, 'fuel'), 60);
  assert.throws(() => refuelLighthouse(g, 'warehouse', 31, 'storage-refill-02', 'a', t0));
  for (const n of [0, -1, NaN, Infinity, 1.2]) assert.throws(() => refuelLighthouse(g, 'emergency', n, 'invalid-refill-01', 'a', t0));
  refuelLighthouse(g, 'purchase', 10, 'purchase-refill01', 'a', t0); assert.equal(g.lighthouse.fuel, 30); assert.equal(have(g.warehouse, 'fuel'), 70);
  for (const part of ['tank', 'power'] as const) for (const level of [1, 2]) upgradeLighthouse(g, part, level, `upgrade-${part}-${level}-0001`, 'a', t0);
  assert.equal(g.lighthouse.tank, 3); assert.equal(g.lighthouse.power, 3); assert.equal(g.lighthouse.fuel, 30);
  assert.throws(() => upgradeLighthouse(g, 'tank', 3, 'upgrade-tank-3-0001', 'a', t0));
  const before = structuredClone(g);
  assert.throws(() => applyStoryRequest(g, [{ op: 'refuelLighthouse', source: 'emergency', n: 1, id: 'atomic-refill-001' },
    { op: 'refuelLighthouse', source: 'emergency', n: 1000, id: 'atomic-refill-002' }], 'a', 'atomic-request-0001', t0));
  assert.deepEqual(g, before, 'a rejected batch does not leave a debit or receipt');
}
// BD-297: fuel operations outlive both the old 50-receipt window and request-cache eviction.
for (const source of ['purchase', 'emergency', 'warehouse'] as const) {
  let g = make(); g.petals = 100000; g.lighthouse.fuel = 0;
  if (source === 'warehouse') store(g.warehouse, 'fuel', 60);
  const action = { op: 'refuelLighthouse' as const, source, n: 1, id: 'long-lived-fuel-0001' };
  applyStoryRequest(g, [action], 'a', 'long-lived-request-0001', t0);
  for (let i = 0; i < 50; i++) applyStoryRequest(g,
    [{ ...action, id: `later-fuel-operation-${i}` }], 'a', `later-fuel-request-${i}`, t0);
  for (let i = 0; i < 513; i++) applyStoryRequest(g, [], 'a', `cache-churn-request-${i}`, t0);
  assert(!g.mysteries!.receipts.a.includes('long-lived-request-0001'), 'the transport cache has expired');
  // Persistence must preserve business deduplication, including receipts from legacy saves.
  g = JSON.parse(JSON.stringify(g)); normalize(g, t0);
  const before = structuredClone(g), events: LedgerEvent[] = [];
  withLedger((e) => events.push(e), () => {
    applyStoryRequest(g, [action], 'a', 'long-lived-request-0001', t0);
    applyStoryRequest(g, [action], 'a', 'fresh-retry-request-0001', t0);
    refuelLighthouse(g, source, 1, action.id, 'a', t0);
  });
  assert.equal(g.petals, before.petals, `${source}: no second debit`);
  assert.deepEqual(g.warehouse, before.warehouse, `${source}: no second warehouse transfer`);
  assert.deepEqual(g.lighthouse, before.lighthouse, `${source}: no second tank credit or receipt`);
  assert.deepEqual(events, [], 'replays emit no duplicate ledger events');
  assert.throws(() => refuelLighthouse(g, source, 2, action.id, 'a', t0));
  assert.throws(() => refuelLighthouse(g, source, 1, action.id, 'b', t0));
  assert.throws(() => refuelLighthouse(g, source === 'purchase' ? 'emergency' : 'purchase', 1, action.id, 'a', t0));
}

{
  const g = shipping(); g.lighthouse.fuel = 0;
  assert.equal(departFreight(g, route, { wood: 20 }, t0), null);
  assert.equal(departFreight(g, route, {}, t0), null, 'empty repositioning also stops');
  assert.equal(have(g.freight.depots['test-source'], 'wood'), 80);
  for (const vehicle of ['train', 'cable-car'] as const) assert(mayDepartFreight(g, { ...route, vehicle }, t0));
  g.petals = 1000;
  refuelLighthouse(g, 'emergency', 1, 'restart-refill-01', 'a', t0);
  assert(departFreight(g, route, { wood: 20 }, t0));
}
// Permanent loss is tested across many deterministic voyages; no RNG injection and no hand-written loss.
{
  let losses = 0;
  for (let seed = 0; seed < 100; seed++) {
    const at = t0 + seed, g = shipping(at);
    applyWeather(g, weather('thunder', at), at);
    const v = departFreight(g, route, { wood: 40, stone: 20 }, at)!;
    assert(v); assert.equal(inboundOf(g.warehouse, 'wood'), 40);
    // Store respects all in-flight reservations (shared SP); unrelated arrivals cannot consume reserved room.
    assert.equal(reservedSP(g.warehouse), 40 * SP.wood + 20 * SP.stone);
    const stored = store(g.warehouse, 'wood', 80);
    assert.equal(stored, Math.min(80, Math.floor((400 - reservedSP(g.warehouse)) / SP.wood)));
    g.lighthouse.fuel = 0;
    applyAll(g, [], 'a', at + 2 * DAY); // offline, still arrives; today's weather cannot reroll it
    const lost = v.accident?.lost.wood ?? 0;
    losses += !!v.accident ? 1 : 0;
    assert.equal(have(g.warehouse, 'wood') + (v.cargo.wood ?? 0) + lost + have(g.freight.depots['test-source'], 'wood'), 80 + stored);
    assert.equal(inboundOf(g.warehouse, 'wood'), 0);
    assert.equal(v.settledAt, v.arrivesAt);
    const snapshot = JSON.stringify(g.freight);
    settleFreight(g, at + 3 * DAY); assert.equal(JSON.stringify(g.freight), snapshot);
    const reload = JSON.parse(JSON.stringify(g)) as Garden;
    normalize(reload, at + 4 * DAY); settleFreight(reload, at + 4 * DAY);
    assert.equal(JSON.stringify(reload.freight), snapshot);
  }
  assert(losses > 0 && losses < 100, 'storms have actual permanent loss and actual safe voyages');
}
{
  const g = shipping(); g.warehouse.stock.wood = 200; // 400 SP: full
  assert.equal(departFreight(g, route, { wood: 1 }, t0), null);
  assert.equal(g.freight.voyages.length, 0); assert.equal(have(g.freight.depots['test-source'], 'wood'), 80);
  g.warehouse.stock.wood = 0;
  const v = departFreight(g, route, { wood: 20 }, t0)!;
  // Simulate a destination capacity change/legacy write. Unload a part; keep the rest on the vessel.
  g.warehouse.stock.wood = 195; // room for 5 wood
  settleFreight(g, t0 + 5 * MIN); assert.equal(v.unloaded.wood, 5); assert.equal(v.cargo.wood, 15); assert(!v.accident);
  assert.equal(departFreight(g, route, {}, t0 + 6 * MIN), null, 'same vessel waits for unloading');
  g.warehouse.stock.wood = 170;
  settleFreight(g, t0 + 7 * MIN); assert.equal(v.unloaded.wood, 20); assert.equal(v.cargo.wood, 0);
  assert.equal(inboundOf(g.warehouse, 'wood'), 0);
}
{
  const g = shipping(); g.lighthouse.fuel = .001;
  const v = departFreight(g, route, { wood: 20 }, t0)!;
  g.weather = weather('thunder', t0 + 5 * DAY); // current value is NOT historical evidence
  settleFreight(g, t0 + 5 * DAY); assert(!v.accident); assert.equal(v.unloaded.wood, 20);
  assert.equal(departFreight(g, route, {}, t0 + 5 * DAY), null);
  g.petals = 10000; refuelLighthouse(g, 'emergency', 10, 'restore-line-0001', 'a', t0 + 5 * DAY);
  assert(departFreight(g, route, {}, t0 + 5 * DAY));
  assert.throws(() => departFreight(shipping(), route, { souvenir: 1 } as never, t0));
}
{
  for (const vehicle of ['flying-sailboat', 'lava-airship', 'cargo-plane'] as const) {
    const risks = ([1, 2, 3] as const).map((power) => freightRisk({ ...route, vehicle }, { from: t0, to: t0 + MIN, lit: true, power, weather: 'thunder' }));
    assert(risks[0].chance > risks[1].chance && risks[1].chance > risks[2].chance && risks[2].chance > 0);
    assert(risks[2].fraction > 0);
    assert.equal(freightRisk({ ...route, vehicle, distance: POWER_RANGE[3] + 1 }, { from: t0, to: t0 + MIN, lit: true, power: 3, weather: 'thunder' }).covered, false);
  }
}
console.log('lighthouse: shared fuel, nine upgrade combinations, reliable weather, outage/empty dispatch, reservations, partial unloading, durable exactly-once loss');
// Ledger (BD-295): purchases, whole-unit fuel burn and voyages are conserved and idempotent.
{
  const record = (fn: () => void) => { const e: LedgerEvent[] = []; withLedger((x) => e.push(x), fn); return e; };
  const g = make(); g.petals = 10000; g.lighthouse.fuel = 50;
  const buy = record(() => refuelLighthouse(g, 'emergency', 5, 'ledger-refill-0001', 'a', t0));
  assert.deepEqual(buy.map((e) => [e.kind, e.resource, e.amount, e.to]).sort(),
    [['purchase', 'fuel', 5, 'shared:lighthouse'], ['purchase', 'petals', emergencyFuelCost(5), 'sink:fuel-purchase']].sort());
  // One day at power V1 burns 10 units: the same unit IDs whether settled once or every minute.
  const once = structuredClone(g), often = structuredClone(g);
  const a = record(() => settleLighthouse(once, t0 + DAY));
  const b = record(() => { for (let t = t0 + MIN; t <= t0 + DAY; t += MIN) settleLighthouse(often, t); });
  assert.equal(a.length, 10); assert.deepEqual(a.map((e) => e.id), b.map((e) => e.id));
  for (let i = 0; i < 10; i++) assert(Math.abs(a[i].at - b[i].at) < 2, 'burn is dated when the unit actually ran out');
  // A voyage: depart and arrive are transfers; any storm loss is a separate loss event.
  const s = shipping(); applyWeather(s, weather('thunder', t0), t0);
  const events = record(() => { departFreight(s, route, { wood: 40 }, t0); settleFreight(s, t0 + DAY); });
  const sum = (kind: string, to?: string) => events.filter((e) => e.kind === kind && (!to || e.to === to)).reduce((n, e) => n + e.amount, 0);
  const v = s.freight.voyages[0];
  assert.equal(sum('transfer', 'shared:transit:' + v.id), 40);
  assert.equal(sum('transfer', 'shared:warehouse') + sum('loss'), 40);
  assert.equal(sum('loss'), v.accident?.lost.wood ?? 0);
  assert.equal(record(() => settleFreight(s, t0 + 2 * DAY)).filter((e) => e.id.startsWith('voyage:')).length, 0, 'settling again emits no voyage events');
}
