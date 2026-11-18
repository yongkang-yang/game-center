import assert from 'node:assert/strict';
import { apply, applyAll, dailyGift, dayOf, newGarden, join, normalize, type Garden, type Action, HOUR } from '../src/sim';
import { capacity, usedSP, freeSP, reservedSP, SP, have, store, take, stockSP, materialOf } from '../src/materials';
import { normalizeWarehouse, UPGRADE_COSTS, FACTORY_TRANSIT_MS, loseCarriedMaterials, materialDetails } from '../src/warehouse';
import { withLedger, type LedgerEvent } from '../src/economy';
import { bindNeeds, renderNeeds } from '../src/needs';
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
// Old saves keep stored decor and special items, including metadata from before capacity was material-only.
{
  const g = make(), c = g.warehouse.central!;
  g.warehouse.stock = { wood: 48 };
  g.inventory = { pot: 7, barrel: 4 };
  c.special = { elixir: 4, keepsake: 2 };
  const elixir = { name: 'Elixir', icon: '✦', kind: 'pill' as const, sp: 5, sources: [], uses: [] };
  c.items.elixir = elixir;
  c.items.keepsake = { name: 'Keepsake', icon: '✦', kind: 'collection', sources: [], uses: [] };
  const saved: Garden = JSON.parse(JSON.stringify(g));
  for (let i = 0; i < 3; i++) normalize(saved, now);
  assert.deepEqual(saved.inventory, g.inventory);
  assert.deepEqual(saved.warehouse.central!.special, c.special);
  assert.deepEqual(saved.warehouse.central!.items, c.items);
  assert.equal(usedSP(saved.warehouse), 96);
  assert.equal(freeSP(saved.warehouse), 4);
  assert.equal(store(saved.warehouse, 'stone', 3), 2);
}
// Weighted capacity is shared by all material categories. Stored decor and all special items are free.
{
  const g = make(), w = g.warehouse; store(w, 'wood', 20); store(w, 'steel', 10); store(w, 'milk', 30);
  assert.equal(usedSP(w), 100); assert.equal(freeSP(w), 0); assert.equal(store(w, 'sand', 1), 0);
  g.inventory.pot = 999;
  w.central!.items.badge = { name: 'Badge', icon: '✦', kind: 'collection', sources: [], uses: [] };
  w.central!.special = { badge: 50, unregisteredFind: 20 };
  assert.equal(usedSP(w), 100);
  assert.equal(SP.ore, 2); assert.equal(SP.seed, 1); assert.equal(SP.ice, 1);
  assert.ok(materialDetails('wood').sources.includes('海滩山林岛·伐木区'));
  assert.ok(materialDetails('wood').uses.includes('锯木坊'));
}
// Picking up a placed decoration returns it to storage even at full material capacity.
{
  const g = make(), w = g.warehouse;
  const placed = g.decor[0];
  const held = g.inventory[placed.kind] ?? 0;
  store(w, 'stone', 50);
  assert.equal(freeSP(w), 0);
  act(g, { op: 'pickup', id: placed.id });
  assert.ok(!g.decor.some((d) => d.id === placed.id));
  assert.equal(g.inventory[placed.kind], held + 1);
  assert.equal(usedSP(w), 100);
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
  c.items.elixir = { name: '丹药', icon: '💊', kind: 'pill', sources: ['某妖物掉落', '已知师门委托'], uses: [{ text: '已知突破', knowledge: 0 }, { text: '金丹秘密用途', knowledge: 2 }] };
  c.items.private = { name: 'TA私有灵物', icon: '✦', kind: 'spirit', sources: [], uses: [] };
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
  store(g.warehouse, 'stone', 45);
  assert.equal(freeSP(g.warehouse), 0);
  const before = structuredClone(c.bags.a);
  const events: LedgerEvent[] = [];
  withLedger((event) => events.push(event), () => {
    assert.throws(() => act(g, { op: 'warehouseDeposit', item: 'wood', n: 1 }), /空间不足/);
    assert.deepEqual(c.bags.a, before);
    act(g, { op: 'warehouseDeposit', item: 'elixir', n: 1 }, 'a', now + 1);
  });
  assert.equal(c.bags.a.special.elixir, 0);
  assert.equal(c.special.elixir, 2);
  assert.equal(usedSP(g.warehouse), 100);
  assert.deepEqual(events, [{ id: `act:${now + 1}:a:warehouseDeposit:elixir`, at: now + 1, kind: 'transfer',
    resource: 'elixir', amount: 1, from: 'personal:a:bag', to: 'shared:warehouse', actor: 'a', reason: 'warehouseDeposit', ref: undefined }]);
}
// Old clients use the API's item metadata in their pre-request capacity check.
{
  const g = make(), c = g.warehouse.central!;
  store(g.warehouse, 'stone', 50);
  const elixir = { name: 'Elixir', icon: '✦', kind: 'pill' as const, sp: 5, sources: [], uses: [] };
  c.items.elixir = elixir;
  c.items.charm = { name: 'Charm', icon: '✧', kind: 'spirit', sources: [], uses: [] };
  c.bags.a = { returned: true, stock: {}, special: { elixir: 1, charm: 1 } };
  const before = structuredClone(g);
  const { items, bags } = JSON.parse(JSON.stringify(memberView(g, 'a'))).warehouse.central;
  assert.equal(freeSP(g.warehouse), 0);
  for (const id of Object.keys(bags.a.special)) {
    assert.equal(items[id].sp ?? 1, 0, `${id} must fit under the old client's capacity check`);
  }
  assert.deepEqual(memberView(g, 'b').warehouse.central!.items, {}, 'the other member cannot see personal bag metadata');
  assert.deepEqual(g, before, 'building the response leaves both legacy and current metadata intact');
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
  const giftTime = Array.from({ length: 30 }, (_, i) => now + i * 24 * HOUR).find((t) => dailyGift(g, 'a', dayOf(g, t)).decor);
  assert.ok(giftTime, 'fixture includes a decoration reward');
  const gift = dailyGift(g, 'a', dayOf(g, giftTime)), decor = gift.decor!;
  const petals = g.petals, held = g.inventory[decor] ?? 0;
  act(g, { op: 'daily' }, 'a', giftTime);
  assert.equal(g.petals, petals + gift.petals);
  assert.equal(g.inventory[decor], held + 1);
  assert.deepEqual(g.warehouse.stock, { stone: 50 });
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
// Special deliveries do not reserve space and settle once even with full material storage.
{
  const g = make(), w = g.warehouse, c = normalizeWarehouse(w);
  c.items.pill = { name: 'Pill', icon: '💊', kind: 'pill', category: 'processed', sources: [], uses: [] };
  c.items.keepsake = { name: 'Keepsake', icon: '✦', kind: 'collection', sources: [], uses: [] };
  const arrival = now + 1000;
  c.deliveries.push({ id: 'trusted-reward', destination: 'home', stock: { pill: 3, keepsake: 2 }, from: 'Expedition', to: 'Warehouse', route: 'Return', departedAt: now, arrivesAt: arrival, by: 'a' });
  assert.equal(reservedSP(w), 0);
  assert.equal(store(w, 'stone', 50), 50);
  assert.equal(freeSP(w), 0);
  const { items } = JSON.parse(JSON.stringify(memberView(g, 'a'))).warehouse.central;
  assert.equal(items.pill.sp, 0);
  assert.equal(items.keepsake.sp, 0);
  const events: LedgerEvent[] = [];
  withLedger((event) => events.push(event), () => { normalize(g, arrival); normalize(g, arrival); });
  assert.equal(c.special.pill, 3); assert.equal(c.special.keepsake, 2);
  assert.equal(usedSP(w), 100); assert.equal(reservedSP(w), 0);
  assert.deepEqual(w.stock, { stone: 50 });
  assert.deepEqual(events.map(({ id, kind, amount, from, to }) => ({ id, kind, amount, from, to })), [
    { id: 'delivery:trusted-reward:arrive:pill', kind: 'transfer', amount: 3, from: 'shared:transit:trusted-reward', to: 'shared:warehouse' },
    { id: 'delivery:trusted-reward:arrive:keepsake', kind: 'transfer', amount: 2, from: 'shared:transit:trusted-reward', to: 'shared:warehouse' },
  ]);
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

// Personal bag deposits are grouped by tab and require room only for materials.
{
  const g = make(), w = g.warehouse, c = w.central!;
  g.inventory = {};
  g.decor = [];
  c.items.keepsake = { name: 'Keepsake', icon: '✦', kind: 'loot', sources: [], uses: [] };
  c.special.keepsake = 40;
  c.bags.a = { returned: true, stock: { wood: 1, plank: 1, milk: 1 }, special: { keepsake: 1 } };
  const modal = Object.assign(new EventTarget(), { hidden: true });
  const body = Object.assign(new EventTarget(), { innerHTML: '', querySelector: () => null });
  const needs = Object.assign(new EventTarget(), { innerHTML: '' });
  const elements = {
    warehouseModal: modal, warehouseBody: body, btnWarehouse: Object.assign(new EventTarget(), { setAttribute() {} }),
    warehouseClose: { addEventListener() {}, focus() {} },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    getElementById: (id: keyof typeof elements) => elements[id] ?? null,
    addEventListener() {},
    createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }),
  } });
  try {
    const { setupWarehouse } = await import('../src/warehouse-ui');
    const noop = () => {};
    const ui = setupWarehouse({ garden: () => g, me: () => 'a', now: () => now, act: async () => true,
      place: noop, openShop: noop, openPlan: noop, openPort: noop, openRefinery: noop, openWorkshops: noop });
    const click = (host: EventTarget, dataset: Record<string, string>) => {
      const event = new Event('click');
      Object.defineProperty(event, 'target', { value: { closest: () => ({ dataset }) } });
      host.dispatchEvent(event);
    };
    const needHost = needs as unknown as HTMLElement;
    bindNeeds(needHost);
    renderNeeds(needHost);
    assert.doesNotMatch(needs.innerHTML, /warehouse-full/);

    store(w, 'stone', 50);
    ui.open();
    assert.match(body.innerHTML, /材料仓储容量 100 \/ 100 SP/);
    assert.match(body.innerHTML, /data-wh-quick-sell/);
    for (const [tab, item] of ['wood', 'plank', 'milk'].entries()) {
      click(body, { whTab: String(tab) });
      assert.deepEqual([...body.innerHTML.matchAll(/data-wh-deposit="([^"]+)"/g)].map((match) => match[1]), [item]);
      assert.match(body.innerHTML, new RegExp(`材料仓库空间不足</small></span><button[^>]+data-wh-deposit="${item}" disabled>材料入库 1 个`));
    }
    for (const tab of ['3', '4']) {
      click(body, { whTab: tab });
      assert.doesNotMatch(body.innerHTML, /\bSP\b|wh-cap|warehouse-notice|data-wh-quick-sell|data-wh-upgrade|材料仓库空间不足|材料入库/);
    }
    assert.match(body.innerHTML, /Keepsake ×40/);
    assert.deepEqual([...body.innerHTML.matchAll(/data-wh-deposit="([^"]+)"/g)].map((match) => match[1]), ['keepsake']);
    assert.match(body.innerHTML, /data-wh-deposit="keepsake"\s*>共享入库 1 个/);

    c.bags.a.returned = false;
    ui.render();
    assert.match(body.innerHTML, /data-wh-deposit="keepsake" disabled>/);
    c.bags.a.returned = true;

    // The reminder redirects from collections, then preserves an existing material selection.
    renderNeeds(needHost);
    assert.match(needs.innerHTML, /材料仓库已满/);
    click(needs, { need: 'warehouse-full' });
    assert.match(body.innerHTML, /data-wh-tab="0" aria-pressed="true"/);
    take(w, 'stone', 1);
    ui.render();
    assert.match(body.innerHTML, /data-wh-deposit="wood"\s*>材料入库 1 个/);

    w.stock = { milk: 100 };
    click(body, { whTab: '2' });
    click(body, { whItem: 'milk' });
    renderNeeds(needHost);
    click(needs, { need: 'warehouse-full' });
    assert.match(body.innerHTML, /data-wh-tab="2" aria-pressed="true"/);
    assert.match(body.innerHTML, /data-wh-item="milk" aria-pressed="true"/);
    assert.match(body.innerHTML, /data-wh-sell="milk"/);

    click(body, { whItem: 'egg' });
    click(needs, { need: 'warehouse-full' });
    assert.match(body.innerHTML, /data-wh-item="egg" aria-pressed="true"/);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
  }
}
