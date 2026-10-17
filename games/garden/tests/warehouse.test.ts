import assert from 'node:assert/strict';
import { apply, applyAll, newGarden, join, normalize, type Garden, type Action, HOUR } from '../src/sim';
import { capacity, usedSP, freeSP, reservedSP, SP, have, store, take, stockSP, materialOf } from '../src/materials';
import { normalizeWarehouse, UPGRADE_COSTS, FACTORY_TRANSIT_MS, loseCarriedMaterials, materialDetails } from '../src/warehouse';
import { memberView } from '../../../lib/garden-mysteries';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
const now = Date.UTC(2026, 9, 16, 12);
function make() { const g = newGarden('仓库', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); return g; }
const act = (g: Garden, a: Action, who = 'a', t = now) => apply(g, a, who, t);
function factory(g: Garden) { g.expansion.built = ['factory', 'sawmill'].map((project) => ({ project: project as never, at: now, by: ['a'], names: ['甲'] })); }
// Migrate in place exactly once, preserve over-cap stock, all decorations and paid jobs.
{
  const g = make(); factory(g);
  delete g.warehouse.central;
  g.warehouse.stock = { wood: 80, stone: 80, plank: 7 }; g.inventory.pot = 99;
  g.industry.queues.sawmill = [{ id: 'paid', by: 'a', recipe: 'plank', output: 'plank', amount: 1, orderedAt: now, startedAt: now, readyAt: now + 5 * 60_000 }];
  const stock = structuredClone(g.warehouse.stock), inventory = structuredClone(g.inventory), queue = structuredClone(g.industry);
  for (let i = 0; i < 3; i++) normalize(g, now + 100 * HOUR);
  assert.deepEqual(g.warehouse.stock, stock); assert.deepEqual(g.inventory, inventory); assert.deepEqual(g.industry, queue);
  assert.equal(g.warehouse.central!.location, 'home'); assert.equal(capacity(g.warehouse), 100); assert.equal(freeSP(g.warehouse), 0);
  assert.equal(store(g.warehouse, 'glass', 1), 0); take(g.warehouse, 'wood', 1); assert.equal(have(g.warehouse, 'wood'), 79);
}
// Weighted capacity is shared by all material categories, collections and decorations are free.
{
  const g = make(), w = g.warehouse; store(w, 'wood', 20); store(w, 'steel', 10); store(w, 'milk', 30);
  assert.equal(usedSP(w), 100); assert.equal(freeSP(w), 0); assert.equal(store(w, 'sand', 1), 0);
  g.inventory.pot = 999; w.central!.items.badge = { name: '纪念章', icon: '✦', kind: 'collection', sp: 0, sources: [], uses: [] }; w.central!.special.badge = 50;
  assert.equal(usedSP(w), 100);
  assert.equal(SP.ore, 2); assert.equal(SP.seed, 1); assert.equal(SP.ice, 1);
  assert.ok(materialDetails('wood').sources.includes('海滩山林岛·伐木区（待开放）'));
  assert.ok(materialDetails('wood').uses.includes('锯木坊'));
}
// Lv2 must be reachable with today's chain (no sand/glass yet); Lv3 waits for glass (BD-223).
{
  for (const id of Object.keys(UPGRADE_COSTS[2])) if (id !== 'petals') assert.ok(!materialOf(id)!.soon && id !== 'glass', `Lv2 needs ${id}`);
  assert.ok(UPGRADE_COSTS[3].glass);
  for (const id of ['steel', 'cement', 'metal']) assert.equal(UPGRADE_COSTS[3][id as never], undefined);
}
// Gradual donation removes SP immediately, keeps prepaid materials separate, upgrades exactly once.
{
  const g = make(), w = g.warehouse; g.petals = 2000;
  for (const level of [2, 3]) {
    for (const [what, required] of Object.entries(UPGRADE_COSTS[level])) {
      if (what !== 'petals') { const n = store(w, what as never, required!); assert.equal(n, required); }
      const before = usedSP(w);
      act(g, { op: 'warehouseDonate', level, what: what as never, n: 1 });
      if (what !== 'petals') assert.equal(usedSP(w), before - SP[what as keyof typeof SP]);
      const copy = normalize(JSON.parse(JSON.stringify(g)), now);
      assert.equal(copy.warehouse.central!.upgrade[what as never], 1);
      act(g, { op: 'warehouseDonate', level, what: what as never, n: required! - 1 }, 'b');
    }
    act(g, { op: 'warehouseUpgrade', level }); assert.equal(capacity(w), level === 2 ? 200 : 400);
    assert.deepEqual(w.central!.upgrade, {}); assert.throws(() => act(g, { op: 'warehouseUpgrade', level }), /等级/);
  }
  for (const n of [NaN, Infinity, -1, 0, 1.1]) assert.throws(() => act(make(), { op: 'warehouseDonate', level: 2, what: 'plank', n }), /有效数量/);
  assert.throws(() => act(make(), { op: 'warehouseDonate', level: 2, what: 'stone', n: 1 }), /不需要/);
  assert.throws(() => act(make(), { op: 'warehouseUpgrade', level: 2 }), /没交齐/);
}
// Paid factory output stays buffered until dispatched; transit reserves room, never counts as held.
{
  const g = make(); factory(g); store(g.warehouse, 'wood', 2);
  act(g, { op: 'queueFactory', factory: 'sawmill', recipe: 'plank' });
  const order = g.industry.queues.sawmill![0], dispatch: Action = { op: 'dispatchFactory', factory: 'sawmill', id: order.id };
  assert.throws(() => act(g, dispatch), /慢慢制作/);
  store(g.warehouse, 'stone', 50); assert.throws(() => act(g, dispatch, 'a', order.readyAt), /空间不足/);
  assert.equal(g.industry.queues.sawmill!.length, 1); take(g.warehouse, 'stone', 1);
  applyStoryRequest(g, [dispatch], 'b', 'warehouse-shipment-0001', order.readyAt);
  applyStoryRequest(g, [dispatch], 'b', 'warehouse-shipment-0001', order.readyAt + 1);
  assert.equal(have(g.warehouse, 'plank'), 0); assert.equal(reservedSP(g.warehouse), 2); assert.equal(freeSP(g.warehouse), 0);
  assert.equal(store(g.warehouse, 'egg', 1), 0); assert.equal(g.industry.queues.sawmill!.length, 0);
  assert.throws(() => act(g, dispatch, 'a', order.readyAt), /已经/);
  const arrival = order.readyAt + FACTORY_TRANSIT_MS;
  normalize(g, arrival - 1); assert.equal(have(g.warehouse, 'plank'), 0);
  for (let i = 0; i < 3; i++) normalize(g, arrival + 100 * HOUR);
  assert.equal(have(g.warehouse, 'plank'), 1); assert.equal(reservedSP(g.warehouse), 0); assert.equal(usedSP(g.warehouse), 100);
  assert.equal(g.warehouse.central!.history.filter((e) => e.reason.includes('卸货')).length, 1);
}
// Personal loot needs a trusted return, explicit owner choice; adventure losses never touch central stock.
{
  const g = make(), c = g.warehouse.central!;
  store(g.warehouse, 'wood', 4);
  c.bags.a = { returned: false, stock: { wood: 3 }, special: { elixir: 2 } };
  c.bags.b = { returned: true, stock: { stone: 7 }, special: { private: 1 } };
  c.items.elixir = { name: '丹药', icon: '💊', kind: 'pill', sp: 1, sources: ['某妖物掉落', '已知师门委托'], uses: [{ text: '已知突破', knowledge: 0 }, { text: '金丹秘密用途', knowledge: 2 }] };
  c.items.private = { name: 'TA私有灵物', icon: '✦', kind: 'spirit', sp: 1, sources: [], uses: [] };
  assert.throws(() => act(g, { op: 'warehouseDeposit', item: 'wood', n: 1 }), /返乡/);
  loseCarriedMaterials(g, 'a', { wood: 1 }, now); assert.equal(c.bags.a.stock.wood, 2); assert.equal(have(g.warehouse, 'wood'), 4);
  c.bags.a.returned = true;
  act(g, { op: 'warehouseDeposit', item: 'wood', n: 1 }); assert.equal(have(g.warehouse, 'wood'), 5);
  act(g, { op: 'warehouseDeposit', item: 'elixir', n: 1 }); assert.equal(c.special.elixir, 1);
  const view = memberView(g, 'a'), encoded = JSON.stringify(view.warehouse);
  assert.ok(!encoded.includes('金丹秘密用途')); assert.ok(encoded.includes('用途尚未明晰'));
  assert.ok(!encoded.includes('TA私有灵物')); assert.deepEqual(Object.keys(view.warehouse.central!.bags), ['a']);
  assert.ok(c.items.elixir.uses.some((u) => u.text === '金丹秘密用途'), 'filtering must never mutate the save');
  c.knowledge.a = 2; assert.ok(JSON.stringify(memberView(g, 'a').warehouse).includes('金丹秘密用途'));
  assert.throws(() => act(g, { op: 'warehouseDeposit', item: 'stone', n: 1 }), /数量不够/);
  assert.throws(() => act(g, { op: 'warehouseDeposit', item: 'wood', n: 1 }, 'outsider'), /不是这个花园/);
  g.warehouse.stock.stone = 50;
  const before = structuredClone(c.bags.a);
  assert.throws(() => act(g, { op: 'warehouseDeposit', item: 'elixir', n: 1 }), /空间不足/); assert.deepEqual(c.bags.a, before);
}
// Entire request rolls back when a later action fails; receipts make donations idempotent.
{
  const g = make(); store(g.warehouse, 'plank', 3);
  const donate: Action = { op: 'warehouseDonate', level: 2, what: 'plank', n: 2 };
  const before = structuredClone(g);
  assert.throws(() => applyStoryRequest(g, [donate, { op: 'warehouseUpgrade', level: 2 }], 'a', 'warehouse-rollback-0001', now), /没交齐/);
  assert.deepEqual(g, before);
  for (let i = 0; i < 3; i++) applyStoryRequest(g, [donate], 'a', 'warehouse-replay-0001', now);
  assert.equal(have(g.warehouse, 'plank'), 1); assert.equal(g.warehouse.central!.upgrade.plank, 2);
}
// Real CAS retries: two members racing for the same last materials cannot overspend.
{
  const initial = make(); store(initial.warehouse, 'plank', 2);
  let state = structuredClone(initial), version = 1, reads = 0, release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) {
      const row = { state: structuredClone(state), version };
      if (++reads === 1) await gate; else release(); return [row];
    }
    if (values[2] !== version) return [];
    state = JSON.parse(values[0] as string); version++; return [{ version }];
  }) as unknown as Sql;
  const outcomes = await Promise.allSettled(['a', 'b'].map((who) => update(sql, 'TEST12', (g, t) => applyStoryRequest(g, [{ op: 'warehouseDonate', level: 2, what: 'plank', n: 2 }], who, `warehouse-race-${who}-0001`, t))));
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(have(state.warehouse, 'plank'), 0); assert.equal(state.warehouse.central!.upgrade.plank, 2);
}
console.log('warehouse: migration, SP, staged upgrades, reserved transport/offline unload, owner permissions, knowledge filtering, request replay/rollback and real CAS race passed');
// New input transport is paid once; arrival fills only the factory's queue/input buffer.
{
  const g = make(); factory(g); store(g.warehouse, 'wood', 4);
  const request: Action[] = [{ op: 'supplyFactory', factory: 'sawmill', recipe: 'plank' }];
  assert.throws(() => applyStoryRequest(g, request, 'a', '', now), /刷新/);
  for (let i = 0; i < 2; i++) applyStoryRequest(g, request, 'a', 'warehouse-input-0001', now);
  const order = g.industry.queues.sawmill![0];
  assert.equal(have(g.warehouse, 'wood'), 2); assert.equal(reservedSP(g.warehouse), 0);
  assert.equal(g.warehouse.central!.deliveries.length, 1);
  assert.equal(order.startedAt, now + FACTORY_TRANSIT_MS); assert.equal(order.readyAt, now + FACTORY_TRANSIT_MS + 5 * 60_000);
  assert.deepEqual(order.inputs, { wood: 2 });
  normalize(g, order.startedAt); normalize(g, order.startedAt);
  assert.equal(have(g.warehouse, 'wood'), 2, 'factory unloading must never credit central stock');
  assert.equal(g.warehouse.central!.deliveries.length, 0);
  assert.equal(g.warehouse.central!.history.filter((e) => e.reason.includes('输入缓冲')).length, 1);
  act(g, { op: 'dispatchFactory', factory: 'sawmill', id: order.id }, 'b', order.readyAt);
  normalize(g, order.readyAt + FACTORY_TRANSIT_MS);
  assert.equal(have(g.warehouse, 'plank'), 1); assert.equal(have(g.warehouse, 'wood'), 2);
  assert.deepEqual(g.industry.queues.sawmill, []);
}
// A full warehouse never blocks renewable rewards: petals and decor arrive, stock stays as it was.
// (One-time landscape clearing and milk still refuse rather than lose materials.)
{
  const g = make(); g.warehouse.stock = { stone: 50 };
  const petals = g.petals;
  act(g, { op: 'daily' });
  assert.ok(g.petals > petals); assert.deepEqual(g.warehouse.stock, { stone: 50 });
}
// Both clients attempt to reserve the last two SP for different finished orders. Exactly one may depart.
{
  const initial = make(); factory(initial); store(initial.warehouse, 'wood', 4);
  act(initial, { op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }, 'a', Date.now() - HOUR);
  act(initial, { op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }, 'b', Date.now() - HOUR);
  initial.warehouse.stock = { stone: 49 };
  let state = structuredClone(initial), version = 1, reads = 0, release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) { const row = { state: structuredClone(state), version }; if (++reads === 1) await gate; else release(); return [row]; }
    if (values[2] !== version) return [];
    state = JSON.parse(values[0] as string); version++; return [{ version }];
  }) as unknown as Sql;
  const outcomes = await Promise.allSettled(['a', 'b'].map((who, i) => update(sql, 'TEST12', (g, t) => applyStoryRequest(g, [{ op: 'dispatchFactory', factory: 'sawmill', id: initial.industry.queues.sawmill![i].id }], who, `warehouse-reserve-${who}-0001`, t))));
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(state.industry.queues.sawmill!.length, 1); assert.equal(reservedSP(state.warehouse), 2);
  assert.equal(have(state.warehouse, 'plank'), 0);
  normalize(state, Date.now() + 10 * HOUR); normalize(state, Date.now() + 10 * HOUR);
  assert.equal(have(state.warehouse, 'plank'), 1); assert.equal(usedSP(state.warehouse), 100);
}
console.log('warehouse transport: input/output buffer conservation, request identity, full inflow preservation and concurrent reservations passed');
// Special cargo uses the same reservation/settlement accounting; collections are always free.
{
  const g = make(), c = normalizeWarehouse(g.warehouse);
  c.items.pill = { name: '丹药', icon: '💊', kind: 'pill', category: 'processed', sp: 2, sources: ['已知委托'], uses: [] };
  c.items.keepsake = { name: '纪念品', icon: '✦', kind: 'collection', sp: 99, sources: ['已知委托'], uses: [] };
  c.deliveries.push({ id: 'trusted-reward', destination: 'home', stock: { pill: 3, keepsake: 2 }, from: '已知来源', to: '主岛中央仓库', route: '返乡交运', departedAt: now, arrivesAt: now + 1000, by: 'a' });
  assert.equal(reservedSP(g.warehouse), 6); assert.equal(usedSP(g.warehouse), 0);
  assert.ok(memberView(g, 'a').warehouse.central!.items.pill);
  normalize(g, now + 1000); normalize(g, now + 1000);
  assert.equal(c.special.pill, 3); assert.equal(c.special.keepsake, 2);
  assert.equal(usedSP(g.warehouse), 6); assert.equal(reservedSP(g.warehouse), 0);
  assert.ok(!('pill' in g.warehouse.stock), 'special cargo has exactly one authoritative inventory');
}
// An old client's direct collection and a new client's transport cannot both spend the same output.
{
  const initial = make(); factory(initial); store(initial.warehouse, 'wood', 2);
  act(initial, { op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }, 'a', Date.now() - HOUR);
  const id = initial.industry.queues.sawmill![0].id;
  let state = structuredClone(initial), version = 1, reads = 0, release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) { const row = { state: structuredClone(state), version }; if (++reads === 1) await gate; else release(); return [row]; }
    if (values[2] !== version) return [];
    state = JSON.parse(values[0] as string); version++; return [{ version }];
  }) as unknown as Sql;
  const actions: Action[] = [{ op: 'collectFactory', factory: 'sawmill', id }, { op: 'dispatchFactory', factory: 'sawmill', id }];
  const outcomes = await Promise.allSettled(['a', 'b'].map((who, i) => update(sql, 'TEST12', (g, t) => applyStoryRequest(g, [actions[i]], who, `warehouse-mixed-${who}-0001`, t))));
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(have(state.warehouse, 'plank') + state.warehouse.central!.deliveries.reduce((n, d) => n + (d.stock.plank ?? 0), 0), 1);
  assert.equal(state.industry.queues.sawmill!.length, 0);
  normalize(state, Date.now() + HOUR); assert.equal(have(state.warehouse, 'plank'), 1);
}
