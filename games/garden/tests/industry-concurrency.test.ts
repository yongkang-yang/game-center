import {enableRailway,LEG_MS} from '../src/railway';
import {inboundOf} from '../src/materials';
// Exercise the real optimistic update/retry loop with a tagged SQL test double.
// Both callers read the SAME version first, so conservation depends on the retry.
import assert from 'node:assert/strict';
import { update, type Sql } from '../../../lib/garden-store';
import { HttpError } from '../../../lib/game-db';
import { applyAll, newGarden, join, type Garden, type Action } from '../src/sim';
import { applyRequest } from '../src/mysteries';
import { have, store } from '../src/materials';
import { ordersFor } from '../src/industry';
const now = Date.now();
function make() {
  const g = newGarden('race', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now);
  g.expansion.built = ['factory', 'sawmill'].map((project) => ({ project: project as never, at: now, by: ['a', 'b'], names: ['甲', '乙'] }));
  return g;
}
function database(initial: Garden) {
  let state = structuredClone(initial), version = 1, firstReads = 0, unlock!: () => void;
  const gate = new Promise<void>((resolve) => { unlock = resolve; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) {
      const row = { state: structuredClone(state), version };
      if (++firstReads === 1) await gate; else unlock();
      return [row];
    }
    assert.ok(strings[0].startsWith('UPDATE'));
    if (values[2] !== version) return [];
    state = JSON.parse(values[0] as string); version++;
    return [{ version }];
  }) as unknown as Sql;
  return { sql, read: () => state };
}
async function race(g: Garden, actions: Action[]) {
  const db = database(g);
  const outcomes = await Promise.allSettled(['a', 'b'].map((who) => update(db.sql, 'TEST12', (copy, t) => applyRequest(copy, actions, who, `industry-race-${who}-0001`, t, applyAll))));
  return { outcomes, state: db.read() };
}
// Surplus trading and emergency fuel share the same optimistic transaction as all other actions.
{
  const g = make(); g.warehouse.stock = { ore: 1 }; g.petals = 0;
  const { state, outcomes } = await race(g, [{ op: 'sell', what: 'ore', n: 1 }]);
  assert.equal(outcomes.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(state.petals, 2); assert.equal(have(state.warehouse, 'ore'), 0);
}
{
  const g = make(); g.warehouse.stock = {}; g.petals = 60;
  const { state, outcomes } = await race(g, [{ op: 'emergencyPurchase', item: 'fuel', n: 1 }]);
  assert.equal(outcomes.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(state.petals, 0); assert.equal(have(state.warehouse, 'fuel'), 1);
}
{
  const g = make(); store(g.warehouse, 'wood', 4);
  const { state, outcomes } = await race(g, [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }]);
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 2);
  assert.equal(have(state.warehouse, 'wood'), 0); assert.equal(ordersFor(state, 'sawmill').length, 2);
  const [a, b] = ordersFor(state, 'sawmill'); assert.notEqual(a.id, b.id); assert.equal(b.startedAt, a.readyAt);
  assert.deepEqual(new Set(state.log.filter((x) => x.kind === 'industry').map((x) => x.by)), new Set(['a', 'b']));
}
{
  const g = make(); store(g.warehouse, 'wood', 2);
  const { state, outcomes } = await race(g, [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }]);
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(have(state.warehouse, 'wood'), 0); assert.equal(ordersFor(state, 'sawmill').length, 1);
}
{
  const g = make(); store(g.warehouse, 'wood', 2);
  applyAll(g, [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }], 'a', now - 3600_000);
  const o = ordersFor(g, 'sawmill')[0];
  const { state, outcomes } = await race(g, [{ op: 'collectFactory', factory: 'sawmill', id: o.id }]);
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1);
  const failed = outcomes.find((x) => x.status === 'rejected') as PromiseRejectedResult;
  assert.ok(failed.reason instanceof HttpError); assert.equal(failed.reason.status, 400);
  assert.equal(have(state.warehouse, 'plank'), 1); assert.equal(ordersFor(state, 'sawmill').length, 0);
  assert.equal(state.log.filter((x) => x.kind === 'industry' && x.what?.startsWith('collect:')).length, 1);
}
console.log('industry concurrency: real CAS retry preserves both orders, rejects overspending and double collection');

{
 const g=make();enableRailway(g,now);store(g.warehouse,'wood',8);
 const {state,outcomes}=await race(g,[{op:'sendRailway',material:'wood',amount:8}]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(have(state.warehouse,'wood'),0);assert.equal(state.railway.trip?.cargo.wood,8);
}
{
 const g=make();enableRailway(g,now-LEG_MS*2);g.railway.trip={id:1,from:'factory',to:'home',departedAt:now-LEG_MS-1000,arrivesAt:now-1000,cargo:{plank:4}};g.railway.nextTrip=2;g.warehouse.inbound={'rail-trip-1':{plank:4}};
 const {state,outcomes}=await race(g,[]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,2);
 assert.equal(have(state.warehouse,'plank'),4);assert.equal(inboundOf(state.warehouse,'plank'),0);assert.equal(state.railway.delivered.plank,4);assert.equal(state.railway.trip,null);
}
console.log('railway concurrency: one shared allocation and exactly one arrival credit under CAS retry');

// BD-231: two devices replaying the same missing-input order create one demand and one shipment.
{
  const g = make(); enableRailway(g, now); g.warehouse.stock.wood = 2;
  const db = database(g);
  const { applyStoryRequest } = await import('../../../lib/garden-stories');
  await Promise.all(['a', 'b'].map(() => update(db.sql, 'TEST12', (copy, at) =>
    applyStoryRequest(copy, [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }], 'a', 'auto-order-replay-0001', at))));
  const state = db.read();
  assert.equal(ordersFor(state, 'sawmill').length, 1);
  assert(ordersFor(state, 'sawmill')[0].awaitingInputs);
  assert.equal(state.railway.nextTrip, 2); assert.equal(state.railway.trip?.cargo.wood, 2);
  assert.equal(state.warehouse.stock.wood, undefined);
  const { accountBalances } = await import('../../../lib/garden-ledger');
  assert(!accountBalances(state).some((x) => x.account === 'shared:factory:sawmill'), 'unpaid demand is never phantom input stock');
}
