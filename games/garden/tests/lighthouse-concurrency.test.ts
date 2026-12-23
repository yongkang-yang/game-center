import { ownRefinery } from './fixtures';
import { inboundOf } from '../src/materials';
import assert from 'node:assert/strict';
import { update, type Sql } from '../../../lib/garden-store';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { newGarden, join, applyAll, applyWeather, type Garden, type Action } from '../src/sim';
import { departFreight, settleFreight, type FreightRoute } from '../src/lighthouse-freight';
import { installFreightLine } from '../src/freight-scheduler';
import { commitGardenWeather, type PendingWeather } from '../../../lib/garden-weather';

/** Same-row stale reads exercise the actual CAS implementation, rather than serially calling the rule. */
function database(initial: Garden) {
  let state = structuredClone(initial), version = 1, reads = 0, release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) {
      const row = { state: structuredClone(state), version };
      if (++reads === 1) await gate; else release();
      return [row];
    }
    assert(strings[0].startsWith('UPDATE'));
    if (values[2] !== version) return [];
    state = JSON.parse(values[0] as string); version++;
    return [{ version }];
  }) as unknown as Sql;
  return { sql, read: () => state };
}
const make = (now: number) => { const g = newGarden('并发灯塔', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); g.warehouse.level = 3; return ownRefinery(g); };
{
  const now = Date.now(), g = make(now); g.petals = 900; g.lighthouse.fuel = 0;
  const db = database(g);
  const outcomes = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => {
    applyStoryRequest(x, [{ op: 'refuelLighthouse', source: 'emergency', n: 10, id: `emergency-race-${who}-01` }], who, `emergency-request-${who}-01`, at);
  })));
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().petals, 300); assert.equal(db.read().lighthouse.receipts.length, 1);
}
{
  const now = Date.now(), g = make(now); g.petals = 200; g.warehouse.stock.fuel = 199; // 398 of 400 SP: room for exactly one unit
  const db = database(g);
  const outcomes = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => {
    applyStoryRequest(x, [{ op: 'refuelLighthouse', source: 'purchase', n: 1, id: `purchase-race-${who}-001` }], who, `purchase-request-${who}-001`, at);
  })));
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().petals, 140); assert.equal(db.read().warehouse.stock.fuel, 200);
  assert.equal(db.read().lighthouse.receipts.length, 1);
}
{
  const now = Date.now(), g = make(now);
  g.lighthouse.fuel = 50; g.warehouse.stock.fuel = 3;
  const db = database(g);
  const results = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => {
    applyStoryRequest(x, [{ op: 'refuelLighthouse', source: 'warehouse', n: 2, id: `concurrent-fuel-${who}-01` }], who, `concurrent-request-${who}-01`, at);
  })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().warehouse.stock.fuel, 1);
  assert.equal(db.read().lighthouse.receipts.length, 1);
  assert(db.read().lighthouse.fuel > 51.99 && db.read().lighthouse.fuel <= 52);
}
{
  const now = Date.now(), g = make(now - 86_400_000); g.petals = 10000;
  const db = database(g);
  await Promise.all(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => applyAll(x, [], who, at))));
  assert(db.read().lighthouse.fuel > 49.99 && db.read().lighthouse.fuel <= 50, 'two readers burn one day, not two');
}
{
  const now = Date.now(), g = make(now); g.petals = 300;
  const db = database(g);
  const results = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => {
    const actions: Action[] = [{ op: 'upgradeLighthouse', part: 'tank', expected: 1, id: `concurrent-upgrade-${who}-01` }];
    applyStoryRequest(x, actions, who, `concurrent-request-${who}-02`, at);
  })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().lighthouse.tank, 2); assert.equal(db.read().petals, 0);
  assert.equal(db.read().lighthouse.upgrades.length, 1);
}
{
  const r: FreightRoute = { id: 'test-line', from: 'test-source', to: 'home', vehicle: 'flying-sailboat', lighthouseManaged: true, distance: 40, milliseconds: 1000 };
  let candidate: Garden | undefined;
  for (let i = 0; i < 100; i++) {
    const at = Date.now() - 60_000 - i, g = make(at);
    g.freight.depots['test-source'] = { level: 1, stock: { wood: 80 } };
    applyWeather(g, { kind: 'thunder', at, measured: new Date(at).toISOString(), station: '测试站', desc: '', temp: 10, wind: 5, gust: 8, rain: 2 }, at);
    departFreight(g, r, { wood: 40 }, at);
    const copy = structuredClone(g); settleFreight(copy, Date.now());
    if (copy.freight.voyages[0].accident) { candidate = g; break; }
  }
  assert(candidate, 'fixture includes an actual deterministic accident');
  const db = database(candidate);
  await Promise.all(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => applyAll(x, [], who, at))));
  const settled = db.read(), v = settled.freight.voyages[0];
  assert(v.accident); assert.equal(v.unloaded.wood! + v.accident.lost.wood!, 40);
  assert.equal(settled.warehouse.stock.wood, v.unloaded.wood);
  assert.equal(inboundOf(settled.warehouse, 'wood'), 0);
  // Old request ids can expire; the permanent voyage marker still prevents replayed loss.
  await update(db.sql, 'LIGHT1', (x, at) => applyAll(x, [], 'a', at));
  assert.deepEqual(db.read().freight, settled.freight);
}
{
  const now = Date.now(), g = make(now); g.petals = 10000; g.lighthouse.fuel = 0;
  g.freight.depots.island = { level: 1, stock: { wood: 40 } };
  const route = { id: 'automatic-line', vehicle: 'lava-airship' as const, lighthouseManaged: true, distance: 60, milliseconds: 60_000 };
  installFreightLine(g, [
    { route: { ...route, from: 'island', to: 'home' }, limits: { wood: 20 } },
    { route: { ...route, from: 'home', to: 'island' }, limits: {} },
  ], now);
  const db = database(g);
  await Promise.all(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x, at) => {
    applyStoryRequest(x, [{ op: 'refuelLighthouse', source: 'emergency', n: 1, id: `restart-line-${who}-0001` }], who, `restart-request-${who}-0001`, at);
  })));
  const state = db.read();
  assert.equal(state.lighthouse.receipts.length, 2, 'both intentional refills succeed');
  assert.equal(state.freight.voyages.length, 1, 'CAS retries resume one vessel, never two');
  assert.equal(state.freight.depots.island.stock.wood, 20);
  assert.equal(inboundOf(state.warehouse, 'wood'), 20);
  assert.equal(state.petals, 10000 - 120);
  await Promise.all(['a', 'b'].map((who) => update(db.sql, 'LIGHT1', (x) => applyAll(x, [], who, now + 10 * 60_000))));
  assert.equal(db.read().freight.voyages.length, 3, 'two loaded legs and one empty return are settled once');
  assert.equal(db.read().warehouse.stock.wood, 40);
  assert.equal(inboundOf(db.read().warehouse, 'wood'), 0);
}
{
  const now = Date.now(), g = make(now);
  g.loc = { lat: 52, lon: 4, name: '旧地点' }; g.weather = null;
  const pending: PendingWeather = { location: { lat: 52, lon: 4 }, weather: {
    kind: 'thunder', at: now, measured: new Date(now).toISOString(), station: '旧站', desc: '', temp: 10, wind: 8, rain: 2 } };
  const db = database(g);
  await Promise.all([
    update(db.sql, 'LIGHT1', (x, at) => { applyAll(x, [], 'a', at); commitGardenWeather(x, pending, at); }),
    update(db.sql, 'LIGHT1', (x, at) => applyAll(x, [{ op: 'setLoc', loc: { lat: 50, lon: 5, name: '新地点' } }], 'b', at)),
  ]);
  assert.equal(db.read().loc?.lat, 50);
  assert.equal(db.read().weather, null);
  assert.equal(db.read().lighthouse.weather, null, 'a CAS retry cannot attach an old-place storm to a new-place request');
}
console.log('lighthouse concurrency: real CAS retries preserve fuel, refill/upgrade debits, automatic shuttles and exactly-once permanent loss');
