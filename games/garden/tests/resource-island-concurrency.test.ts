import assert from 'node:assert/strict';
import { newGarden, join, applyAll, type Garden } from '../src/sim';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
import { reservedSP } from '../src/materials';
import { PORT_DEPOT, RESOURCE_ISLAND } from '../src/resource-island';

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
    state = JSON.parse(values[0] as string); version++; return [{ version }];
  }) as unknown as Sql;
  return { sql, read: () => state };
}
const make = (now: number) => { const g = newGarden('并发资源岛', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); return g; };
{
  const now = Date.now(), g = make(now); g.petals = 50;
  const db = database(g);
  const results = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'BEACH1', (x, at) =>
    applyStoryRequest(x, [{ op: 'emergencyPurchase', item: 'wood', n: 1 }], who, `beach-purchase-race-${who}`, at))));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().petals, 0); assert.equal(db.read().warehouse.stock.wood, 1);
}
{
  const now = Date.now(), g = make(now); g.petals = 1000; g.warehouse.stock.sand = 99;
  const db = database(g);
  const results = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'BEACH1', (x, at) =>
    applyStoryRequest(x, [{ op: 'emergencyPurchase', item: 'sand', n: 1 }], who, `beach-capacity-race-${who}`, at))));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().petals, 965); assert.equal(db.read().warehouse.stock.sand, 100);
}
{
  const now = Date.now(), g = make(now); g.petals = 1000;
  g.expansion.built.push({ project: RESOURCE_ISLAND, at: now, by: ['a'], names: ['甲'] });
  const db = database(g);
  const results = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'BEACH1', (x, at) =>
    applyStoryRequest(x, [{ op: 'buildResourceFacility', facility: 'logging', expected: 0 }], who, `beach-build-race-${who}`, at))));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.read().petals, 940); assert.equal(db.read().resourceIsland.facilities.logging.construction!.target, 1);
}
{
  const now = Date.now(), g = make(now - 60 * 60_000); g.petals = 1000;
  g.expansion.built.push({ project: RESOURCE_ISLAND, at: g.createdAt, by: ['a'], names: ['甲'] });
  g.resourceIsland.facilities.port.level = 1; g.resourceIsland.facilities.sailboat.level = 1;
  g.resourceIsland.facilities.logging.level = 1; g.resourceIsland.facilities.logging.nextAt = g.createdAt + 30 * 60_000;
  g.freight.depots['beach-logging'] = { level: 1, capacitySP: 16, stock: {} };
  g.freight.depots[PORT_DEPOT] = { level: 1, capacitySP: 30, stock: {} };
  const db = database(g);
  await Promise.all(['a', 'b'].map((who) => update(db.sql, 'BEACH1', (x) => applyAll(x, [], who, now))));
  const state = db.read();
  assert.equal(state.resourceIsland.facilities.logging.produced, 2, 'concurrent catch-up creates one hour of production');
  assert.equal(state.freight.voyages.length, 1, 'one route, one vessel');
  assert.equal(state.freight.voyages[0].cargo.wood, 1); assert.equal(reservedSP(state.railway.depot), 2);
  await Promise.all(['a', 'b'].map((who) => update(db.sql, 'BEACH1', (x) => applyAll(x, [], who, now + 25 * 60_000))));
  assert.equal(db.read().railway.depot.stock.wood, 1, 'same arrival is unloaded once after CAS retry');
}
console.log('resource island CAS: last petals/space, construction race, production, single vessel and exactly-once arrival');
