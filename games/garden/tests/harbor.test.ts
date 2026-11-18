import assert from 'node:assert/strict';
import { deliveredToHarbor } from '../src/harbor-progress';
import { advanceFreight } from '../src/freight-scheduler';
import { applyTestCheat, validateTestCheat } from '../src/test-garden';
import { newGarden, normalize, HOUR } from '../src/sim';
import { layStone, deliver, settleExpansion, availableProjects, type ProjectId } from '../src/expansion';
import { settleHarbor, nextHarborEvent, harborInputRoom, platformDepot, platformLevel } from '../src/harbor';
import { PLATFORM_SP, PLATFORM_RATE } from '../src/harbor-projects';
import { HARBOR_ROUTES, distanceToSegment } from '../src/harbor-routes';
import { withLedger, type LedgerEvent } from '../src/economy';
import { BOAT_SP } from '../src/resource-island';
import { ISLAND_DESIGN, normalizeIslands, factoryRadius } from '../src/islands';
const now = Date.UTC(2026, 9, 20, 12);
function fixture() {
  const g = newGarden('Harbor', { id: 'a', nick: 'A' }, now);
  g.petals = 1000; g.warehouse.capacitySP = 1000; g.warehouse.stock = { plank: 100, brick: 100, glass: 100, metal: 100, ice: 100 };
  g.expansion.built.push({ project: 'factory', at: now, by: ['a'], names: ['A'] });
  g.islands.push({ ...ISLAND_DESIGN.factory, level: 1 });
  return g;
}
{
  const g = fixture();
  for (const project of ['sawmill', 'brick_kiln'] as const) g.expansion.built.push({ project, at: now, by: ['a'], names: ['A'] });
  assert.ok(availableProjects(g).some(p => p.id === 'sailboat_platform_1'));
  assert.ok(!availableProjects(g).some(p => p.id === 'cable_platform_1'));
  assert.throws(() => layStone(g, 'a', 'airport_platform_1', now));
  layStone(g, 'a', 'sailboat_platform_1', now);
  for (const id of ['plank', 'brick', 'petals'] as const) deliver(g, id, 100, now, 'a', 'sailboat_platform_1');
  assert.equal(platformLevel(g, 'sailboat'), 0);
  assert.equal(settleExpansion(g, now + HOUR), null);
  settleExpansion(g, now + 12 * HOUR); assert.equal(platformLevel(g, 'sailboat'), 1);
  assert.equal(g.islands.find(i => i.id === 'factory')!.level, 1);
  settleExpansion(g, now + 24 * HOUR); assert.equal(g.expansion.built.filter(b => b.project === 'sailboat_platform_1').length, 1);
}
{
  const a = fixture();
  a.expansion.built.push({ project: 'sailboat_platform_1', at: now, by: ['a'], names: ['A'] });
  settleHarbor(a, now); const w = a.freight.depots[platformDepot('sailboat')]; w.stock = { wood: 4 };
  const b = structuredClone(a), events: LedgerEvent[] = [];
  const run = (g: typeof a, step: number) => { for (let at = now; at <= now + HOUR; at += step) { settleHarbor(g, at); } };
  // Event-boundary offline replay is the same as frequent reads.
  withLedger(e => events.push(e), () => { settleHarbor(a, now); while (nextHarborEvent(a, now, now + HOUR) < now + HOUR) settleHarbor(a, nextHarborEvent(a, now, now + HOUR)); settleHarbor(a, now + HOUR); });
  run(b, 60_000); assert.deepEqual(a, b); assert.equal(a.railway.depot.stock.wood, 4);
  assert.ok(events.length > 0); assert.ok(events.every(e => e.kind === 'transfer'));
  const count = events.length; withLedger(e => events.push(e), () => settleHarbor(a, now + HOUR)); assert.equal(events.length, count);
  a.railway.depot.capacitySP = 4; w.stock = { wood: 2 };
  settleHarbor(a, now + 2 * HOUR); settleHarbor(a, now + 3 * HOUR); assert.equal(w.stock.wood, 2);
  a.railway.depot.stock = {}; settleHarbor(a, now + 4 * HOUR); settleHarbor(a, now + 5 * HOUR); assert.equal(w.stock.wood, 1);
  for (const level of [2, 3]) {
    a.expansion.built.push({ project: `sailboat_platform_${level}` as ProjectId, at: now, by: ['a'], names: ['A'] });
    settleHarbor(a, now + 6 * HOUR); assert.equal(w.capacitySP, PLATFORM_SP[level - 1]);
  }
  assert.deepEqual(BOAT_SP, [20, 40, 80]); assert.deepEqual(PLATFORM_RATE, [15, 30, 60]);
  normalize(a, now); assert.equal(platformLevel(a, 'sailboat'), 3);
}
{
  const islands = normalizeIslands([{ ...ISLAND_DESIGN.factory, level: 3 }]);
  assert.equal(islands.find(i => i.id === 'factory')!.level, 3); assert.equal(factoryRadius(3) + .4, 8);
  const lanes = Object.entries(HARBOR_ROUTES);
  const cross = (a: {x:number;z:number}, b: {x:number;z:number}, c: {x:number;z:number}) => (b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  for (const [name, points] of lanes) for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i];
    assert.ok(distanceToSegment({ x: 0, z: 0 }, a, b) > 15, `${name}: manor clearance`);
    assert.ok(distanceToSegment({ x: -34, z: -30 }, a, b) > 4, `${name}: lighthouse clearance`);
    assert.ok(Math.max(Math.hypot(a.x + 34, a.z + 30), Math.hypot(b.x + 34, b.z + 30)) <= 45, `${name}: Lv1 beacon coverage`);
    for (const [other, ps] of lanes) if (other !== name) for (let j=1;j<ps.length;j++) {
      const c=ps[j-1],d=ps[j];
      assert.ok(!(cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0), `${name} crosses ${other}`);
    }
  }
}
{
  const g = fixture();
  assert.throws(() => applyTestCheat(g, { kind: 'harbor', state: 'lv3' }, now));
  assert.throws(() => validateTestCheat({ kind: 'harbor', state: 'lv9' }));
  g.test = true; applyTestCheat(g, { kind: 'harbor', state: 'lv3' }, now);
  const snapshot = structuredClone(g); applyTestCheat(g, { kind: 'harbor', state: 'lv3' }, now); assert.deepEqual(g, snapshot);
  assert.equal(platformLevel(g, 'airport'), 3);
}
{
  const g = fixture(); g.railway.enabled = true;
  g.expansion.built.push({ project: 'sailboat_platform_1', at: now, by: ['a'], names: ['A'] });
  settleHarbor(g, now); g.freight.depots[platformDepot('sailboat')].stock = { wood: 20 };
  const frequent = structuredClone(g);
  advanceFreight(g, now + 8 * HOUR);
  for (let at=now;at<=now+8*HOUR;at+=60_000) advanceFreight(frequent, at);
  for (const key of ['harbor', 'freight', 'railway', 'warehouse'] as const) assert.deepEqual(g[key], frequent[key], `offline/frequent ${key}`);
  assert.ok(Math.abs(g.lighthouse.fuel - frequent.lighthouse.fuel) < 1e-9);
  assert.equal((g.warehouse.stock.wood ?? 0) + (g.railway.depot.stock.wood ?? 0) + (g.freight.depots[platformDepot('sailboat')].stock.wood ?? 0), 20);
  assert.ok((g.warehouse.stock.wood ?? 0) > 0, 'raw cargo reaches the main warehouse through the existing train');
  assert.equal(deliveredToHarbor(g, 'cable-car'), false);
  g.freight.deliveredRoutes = { ice: 'cable-car' }; assert.equal(deliveredToHarbor(g, 'cable-car'), true);
}
{
  const g = fixture(); g.railway.depot.capacitySP = 100; g.railway.depot.stock = { sand: 90 };
  g.railway.trip = { id: 1, from: 'home', to: 'factory', departedAt: now, arrivesAt: now + HOUR, cargo: { sand: 16 } };
  assert.equal(harborInputRoom(g), 0, 'unreserved legacy train cargo keeps destination space');
  g.railway.depot.stock = { sand: 70 }; assert.equal(harborInputRoom(g), 14);
  g.railway.depot.inbound = { 'rail-trip-1': { sand: 16 } }; assert.equal(harborInputRoom(g), 14, 'V2 reservation is not counted twice');
}
console.log('Harbor construction, buffers, conservation, replay, upgrades and route clearance passed');
