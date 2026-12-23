// BD-230 central storage. Industry queues/schedules and their legacy protocol stay intact.
import type { Garden, Action } from './sim.js';
import { GardenError } from './sim.js';
import { have, take, isMaterial, materialOf, type MaterialId, type Stock, type Warehouse } from './materials.js';
import { SP, freeSP, stockSP, isIncoming, type StorageEntry } from './warehouse-capacity.js';
import { ledger, actionEventId, type Account, type LedgerKind } from './economy.js';
import { FACTORIES, factoryOf, factoryBuilt, ordersFor, queueFactory, type FactoryOrder } from './industry.js';
import { SELL_PRICE, EMERGENCY_CATALOG, NOT_ORDERED } from './market.js';
import { CRAFTS } from './craft-recipes.js';
import { PROJECTS } from './expansion.js';

export type WarehouseAction =
  | { op: 'warehouseDonate'; level: number; what: MaterialId | 'petals'; n: number }
  | { op: 'warehouseUpgrade'; level: number }
  | { op: 'dispatchFactory'; factory: string; id: string }
  | { op: 'supplyFactory'; factory: string; recipe: string }
  | { op: 'warehouseDeposit'; item: string; n: number };
export const UPGRADE_COSTS: Record<number, Partial<Record<MaterialId | 'petals', number>>> = {
  // Lv2 uses only what the current chain produces (wood is easier than stone early on).
  // Lv3 needs glass, so it opens together with sand from the resource islands (BD-223), when
  // 400 SP is actually needed. Steel/cement/metal stay reserved for the airport tier.
  2: { plank: 12, brick: 8, wood: 10, petals: 200 },
  3: { plank: 30, brick: 24, glass: 10, petals: 800 },
};
export const FACTORY_TRANSIT_MS = 60_000;
export function normalizeWarehouse(w: Warehouse) {
  // No stock copy or clamp: legacy over-cap saves can spend/donate, never lose materials.
  w.level = Math.min(3, Math.max(1, Math.floor(w.level || 1)));
  w.central ??= { version: 1, location: 'home', upgrade: {}, deliveries: [], history: [], sequence: 0,
    special: {}, items: {}, bags: {}, knowledge: {} };
  return w.central;
}
/** Per-item entries kept for the warehouse panel, and the overall cap. A UI cache, not the ledger. */
export const HISTORY_PER_ITEM = 8, HISTORY_TOTAL = 80;
export function recordStorage(w: Warehouse, entry: Omit<StorageEntry, 'id'>) {
  const c = normalizeWarehouse(w);
  c.history.push({ ...entry, id: ++c.sequence });
  const same = c.history.filter((e) => e.item === entry.item);
  if (same.length > HISTORY_PER_ITEM) {
    const drop = new Set(same.slice(0, same.length - HISTORY_PER_ITEM));
    c.history = c.history.filter((e) => !drop.has(e));
  }
  if (c.history.length > HISTORY_TOTAL) c.history.splice(0, c.history.length - HISTORY_TOTAL);
}
/** Actions whose ledger events are emitted explicitly (transfers/conversions), not by diffing. */
const EXPLICIT_LEDGER_OPS = new Set<string>(['deliver', 'warehouseDonate', 'warehouseUpgrade', 'warehouseDeposit',
  'supplyFactory', 'dispatchFactory', 'queueFactory', 'collectFactory', 'refuelLighthouse', 'sendRailway', 'emergencyPurchase', 'buildResourceFacility', 'buildVolcanoFacility', 'buildSnowFacility', 'airportTravel', 'airportImport', 'airportReceive', 'buyFreighter', 'buildTropicalFacility']);
const DIFF_KIND: Partial<Record<string, LedgerKind>> = { deliver: 'donate' };
/**
 * Ledger fallback for every other action: a balance that went up came from outside the garden
 * (`create` from source:<op>), one that went down left it (`consume` to sink:<op>). Petals,
 * materials and shared special items are all covered, so new features are counted by default.
 */
function diffLedger(g: Garden, before: { stock: Stock; petals: number; special: Record<string, number> }, op: string, who: string, now: number) {
  let seq = 0;
  const emit = (resource: string, delta: number, account: Account) => {
    if (!delta) return;
    const kind = DIFF_KIND[op] ?? (delta > 0 ? 'create' : 'consume');
    ledger({ id: actionEventId(now, who, op, seq++), at: now, kind, resource, amount: Math.abs(delta),
      from: delta > 0 ? `source:${op}` : account, to: delta > 0 ? account : `sink:${op}`, actor: who, reason: op });
  };
  emit('petals', g.petals - before.petals, 'shared:petals');
  for (const id of new Set([...Object.keys(before.stock), ...Object.keys(g.warehouse.stock)]))
    emit(id, have(g.warehouse, id as MaterialId) - (before.stock[id as MaterialId] ?? 0), 'shared:warehouse');
  const special = g.warehouse.central?.special ?? {};
  for (const id of new Set([...Object.keys(before.special), ...Object.keys(special)]))
    emit(id, (special[id] ?? 0) - (before.special[id] ?? 0), 'shared:warehouse');
}
export const ledgerSnapshot = (g: Garden) => ({ stock: { ...g.warehouse.stock }, petals: g.petals, special: { ...(g.warehouse.central?.special ?? {}) } });
/** Records what was offered to a full warehouse and not created (balance analysis, BD-295). */
export function recordOverflow(offered: Stock, stored: Stock, op: string, who: string, now: number) {
  let seq = 900;
  for (const [id, n] of Object.entries(offered) as [MaterialId, number][]) {
    const missed = n - (stored[id] ?? 0);
    if (missed > 0) ledger({ id: actionEventId(now, who, op, seq++), at: now, kind: 'overflow', resource: id, amount: missed,
      from: `source:${op}`, to: null, actor: who, reason: `${op}:warehouse-full` });
  }
}
export function recordStockChange(g: Garden, snapshot: ReturnType<typeof ledgerSnapshot>, a: Action, who: string, now: number) {
  if (!EXPLICIT_LEDGER_OPS.has(a.op)) diffLedger(g, snapshot, a.op, who, now);
  const before = snapshot.stock;
  const reason: Partial<Record<Action['op'], string>> = {
    clearLandscape: '整理环境入库', shakeTree: '摇树入库', daily: '每日小惊喜入库', fix: '整理入库',
    milk: '农场挤奶入库', collectEgg: '农场鸡蛋入库', cleanPen: '清理猪圈入库',
    queueFactory: '分配工厂原料', supplyFactory: '原料装车前往工厂', collectFactory: '旧版工厂收取入库', sell: '出售',
    deliver: '扩建捐献', leaveMilk: '留一杯牛奶', fertilize: '花圃施肥',
    warehouseDonate: '仓库升级预交', warehouseDeposit: '本人选择共享入库',
    emergencyPurchase: '高价应急采购', craft: '木工台手作', craftPlanter: '木工台手作', fillHarborOrder: '港口订单交货',
  };
  for (const id of new Set([...Object.keys(before), ...Object.keys(g.warehouse.stock)])) {
    const amount = have(g.warehouse, id as MaterialId) - (before[id as MaterialId] ?? 0);
    if (amount) recordStorage(g.warehouse, { at: now, by: who, item: id, amount, reason: reason[a.op] ?? '材料变动' });
  }
}
/** Reserved cargo becomes current stock only at unloading. Repeated reads/ticks are harmless. */
export function settleDeliveries(w: Warehouse, now: number) {
  const c = normalizeWarehouse(w);
  const arrived = c.deliveries.filter((d) => d.arrivesAt <= now);
  c.deliveries = c.deliveries.filter((d) => d.arrivesAt > now);
  for (const d of arrived) for (const [id, n] of Object.entries(d.stock) as [string, number][]) {
    const factory = d.id.split(':')[1];
    ledger({ id: `delivery:${d.id}:arrive:${id}`, at: d.arrivesAt, kind: 'transfer', resource: id, amount: n,
      from: `shared:transit:${d.id}`, to: isIncoming(d) ? 'shared:warehouse' : `shared:factory:${factory}`,
      actor: null, reason: 'delivery-arrive', ref: { delivery: d.id, route: d.route } });
    if (!isIncoming(d)) {
      recordStorage(w, { at: d.arrivesAt, by: d.by, item: id, amount: 0, reason: `原料 ×${n} 抵达工厂输入缓冲`, route: d.route });
      continue;
    }
    // Material space was reserved at dispatch. Special items need no space.
    if (isMaterial(id)) w.stock[id] = have(w, id) + n;
    else c.special[id] = (c.special[id] ?? 0) + n;
    recordStorage(w, { at: d.arrivesAt, by: d.by, item: id, amount: n, reason: `${d.from}卸货入库`, route: d.route });
  }
}
/** Ledger for one finished factory order: inputs used and product made, at the factory. */
export function ledgerProduction(order: FactoryOrder, factory: string, inputs: Stock) {
  const at = order.readyAt, account: Account = `shared:factory:${factory}`, ref = { order: order.id, factory };
  for (const [id, n] of Object.entries(inputs) as [MaterialId, number][])
    ledger({ id: `order:${order.id}:in:${id}`, at, kind: 'convert-in', resource: id, amount: n, from: account, to: `sink:production`, actor: order.by, reason: 'production', ref });
  ledger({ id: `order:${order.id}:out`, at, kind: 'convert-out', resource: order.output, amount: order.amount, from: `source:production`, to: account, actor: order.by, reason: 'production', ref });
}
/** Ledger for a move between two accounts (same resource, same amount: never a new creation). */
export function ledgerTransfer(stock: Stock | Record<string, number>, from: Account, to: Account, key: string, at: number, actor: string | null, reason: string, ref?: Record<string, string>) {
  for (const [id, n] of Object.entries(stock) as [string, number][])
    ledger({ id: `${key}:${id}`, at, kind: 'transfer', resource: id, amount: n, from, to, actor, reason, ref });
}
function count(n: number) { if (!Number.isSafeInteger(n) || n <= 0) throw new GardenError('请输入有效数量'); }
export function warehouseAction(g: Garden, a: WarehouseAction, who: string, now: number) {
  const w = g.warehouse, c = normalizeWarehouse(w);
  if (a.op === 'warehouseDonate' || a.op === 'warehouseUpgrade') {
    if (a.level !== w.level + 1 || !UPGRADE_COSTS[a.level]) throw new GardenError('仓库等级已变化，请重新查看');
    const cost = UPGRADE_COSTS[a.level];
    if (a.op === 'warehouseUpgrade') {
      if (Object.entries(cost).some(([id, n]) => (c.upgrade[id as MaterialId] ?? 0) < n!)) throw new GardenError('升级材料还没交齐');
      for (const [id, n] of Object.entries(c.upgrade) as [string, number][])
        ledger({ id: `warehouse:upgrade:${a.level}:${id}`, at: now, kind: 'consume', resource: id, amount: n,
          from: 'shared:warehouse-upgrade', to: 'sink:warehouse-upgrade', actor: who, reason: 'warehouseUpgrade' });
      w.level = a.level; c.upgrade = {};
      return;
    }
    count(a.n);
    if (!Object.hasOwn(cost, a.what)) throw new GardenError('这次升级不需要这种材料');
    const amount = Math.min(a.n, cost[a.what]! - (c.upgrade[a.what] ?? 0));
    if (amount <= 0) throw new GardenError('这项材料已经交齐了');
    if ((a.what === 'petals' ? g.petals : have(w, a.what)) < amount) throw new GardenError('现有材料不够');
    if (a.what === 'petals') {
      g.petals -= amount;
      recordStorage(w, { at: now, by: who, item: 'petals', amount: -amount, reason: '仓库升级预交' });
    } else take(w, a.what, amount);
    c.upgrade[a.what] = (c.upgrade[a.what] ?? 0) + amount;
    ledger({ id: actionEventId(now, who, a.op, 0), at: now, kind: 'transfer', resource: a.what, amount,
      from: a.what === 'petals' ? 'shared:petals' : 'shared:warehouse', to: 'shared:warehouse-upgrade', actor: who, reason: a.op });
  } else if ((a.op === 'supplyFactory' || a.op === 'dispatchFactory') && g.railway?.enabled) {
    // With the railway on, the train is the only link to the factory (BD-217): no 1-minute shortcut.
    throw new GardenError('已开启铁路运输：原料和成品都由小火车运送');
  } else if (a.op === 'supplyFactory') {
    // A queue slot, its paid inputs and its departure are one transaction. Legacy orders
    // already paid at enqueue time and must never be debited/imported again on migration.
    const order = queueFactory(g, a.factory, a.recipe, who, now);
    const f = factoryOf(a.factory)!, inputs = order.inputs!;
    order.inputsArriveAt = now + FACTORY_TRANSIT_MS;
    const duration = order.readyAt - order.startedAt;
    order.startedAt = Math.max(order.startedAt, order.inputsArriveAt);
    order.readyAt = order.startedAt + duration;
    ledgerTransfer(inputs, 'shared:warehouse', `shared:transit:input:${f.id}:${order.id}`, `delivery:input:${f.id}:${order.id}:depart`, now, who, 'supplyFactory', { order: order.id, factory: f.id });
    c.deliveries.push({ id: `input:${f.id}:${order.id}`, destination: 'factory', stock: { ...inputs }, from: '主岛中央仓库',
      to: `工厂岛·${f.name}`, route: `主岛中央仓库 → 工厂岛·${f.name}`, departedAt: now, arrivesAt: order.inputsArriveAt, by: who });
  } else if (a.op === 'dispatchFactory') {
    const f = factoryOf(a.factory);
    if (!f || !factoryBuilt(g, f.id)) throw new GardenError('没有这间工厂');
    const order = ordersFor(g, f.id).find((o) => o.id === a.id);
    if (!order) throw new GardenError('这个订单已经收取或装车了');
    if (order.readyAt > now) throw new GardenError('还在慢慢制作');
    const stock = { [order.output]: order.amount };
    if (stockSP(stock) > freeSP(w)) throw new GardenError('仓库空间不足，成品会留在工厂');
    ledgerProduction(order, f.id, order.inputs ?? f.recipes.find((r) => r.id === order.recipe)?.inputs ?? {});
    ledgerTransfer(stock, `shared:factory:${f.id}`, `shared:transit:factory:${f.id}:${order.id}`, `delivery:factory:${f.id}:${order.id}:depart`, now, who, 'dispatchFactory', { order: order.id, factory: f.id });
    c.deliveries.push({ id: `factory:${f.id}:${order.id}`, destination: 'home', stock, from: `工厂岛·${f.name}`, to: '主岛中央仓库',
      route: '工厂岛 → 主岛中央仓库', departedAt: now, arrivesAt: now + FACTORY_TRANSIT_MS, by: who });
    g.industry.queues[f.id] = ordersFor(g, f.id).filter((o) => o.id !== a.id);
    recordStorage(w, { at: now, by: who, item: order.output, amount: 0, reason: `装车 ×${order.amount}，已预留接收空间`, route: '工厂岛 → 主岛中央仓库' });
  } else if (a.op === 'warehouseDeposit') {
    count(a.n);
    const bag = c.bags[who];
    if (!bag?.returned) throw new GardenError('安全返乡后才能选择入库');
    const material = isMaterial(a.item) ? a.item : null, info = Object.hasOwn(c.items, a.item) ? c.items[a.item] : undefined;
    if (!material && !info) throw new GardenError('没有这种物品');
    const stock = material ? bag.stock : bag.special;
    if (!Object.hasOwn(stock, a.item) || (stock[a.item as MaterialId] ?? 0) < a.n) throw new GardenError('行囊中数量不够');
    if (material && a.n * SP[material] > freeSP(w)) throw new GardenError('材料仓库空间不足，材料仍在个人行囊');
    stock[a.item as MaterialId]! -= a.n;
    ledgerTransfer({ [a.item]: a.n }, `personal:${who}:bag`, 'shared:warehouse', `act:${now}:${who}:warehouseDeposit`, now, who, 'warehouseDeposit');
    if (material) w.stock[material] = have(w, material) + a.n;
    else {
      c.special[a.item] = (c.special[a.item] ?? 0) + a.n;
      recordStorage(w, { at: now, by: who, item: a.item, amount: a.n, reason: '本人选择共享入库' });
    }
  }
}
/** Server-side expedition settlement hook: only the current adventure's personal bag can be lost. */
export function loseCarriedMaterials(g: Garden, who: string, lost: Stock, now: number) {
  const bag = normalizeWarehouse(g.warehouse).bags[who];
  if (!bag || bag.returned) return;
  for (const [id, n] of Object.entries(lost) as [MaterialId, number][]) {
    count(n);
    const lost = Math.min(n, bag.stock[id] ?? 0);
    bag.stock[id] = (bag.stock[id] ?? 0) - lost;
    ledger({ id: `bag:${who}:loss:${now}:${id}`, at: now, kind: 'loss', resource: id, amount: lost, from: `personal:${who}:bag`, to: 'sink:expedition-loss', actor: who, reason: 'expedition-loss' });
  }
}
/** Apply at the API boundary, not just in HTML: no other member's bag or upper-stage uses. */
export function warehouseMemberView(w: Warehouse, who: string) {
  const c = w.central; if (!c) return;
  c.bags = c.bags[who] ? { [who]: c.bags[who] } : {};
  const known = c.knowledge[who] ?? 0;
  c.knowledge = { [who]: known };
  const visibleItems = new Set([...Object.keys(c.special), ...Object.keys(c.bags[who]?.special ?? {}), ...c.deliveries.flatMap((d) => Object.keys(d.stock))]);
  // Older clients treat missing SP as 1 when validating a deposit locally.
  c.items = Object.fromEntries(Object.entries(c.items).filter(([id]) => visibleItems.has(id)).map(([id, item]) => [id, { ...item, sp: 0 }]));
  for (const it of Object.values(c.items)) {
    if (it.uses.some((u) => u.knowledge > known)) it.uses = [...it.uses.filter((u) => u.knowledge <= known), { text: '用途尚未明晰', knowledge: 0 }];
  }
}
export function materialDetails(id: MaterialId) {
  const m = materialOf(id)!;
  const sources = [m.from];
  if (id === 'wood') sources.unshift('海滩山林岛·伐木区');
  if (id === 'stone') sources.unshift('海滩山林岛·采石场');
  if (id === 'sand') sources.splice(0, 1, '海滩山林岛·采沙点');
  if (Object.hasOwn(EMERGENCY_CATALOG, id)) sources.push('主岛仓库·高价应急采购');
  const producers = FACTORIES.filter((f) => f.recipes.some((r) => r.output === id));
  for (const f of producers) sources.push(`工厂岛·${f.name}`);
  const uses = FACTORIES.filter((f) => f.recipes.some((r) => (r.inputs[id] ?? 0) > 0)).map((f) => f.name);
  if (PROJECTS.some((p) => (p.materials[id] ?? 0) > 0)) uses.push('建设工程');
  if (Object.values(UPGRADE_COSTS).some((cost) => cost[id])) uses.push('仓库升级');
  const crafts = CRAFTS.filter(c => c.inputs[id]);
  if (crafts.length) uses.push(`木工作坊手作：${crafts.map(c => c.name).join('、')}`);
  if (id === 'fertilizer') uses.push('花圃施肥');
  if (id === 'spirit_herb') uses.push('催花：让一株花或菜马上长一大截');
  if (id === 'milk') uses.push('留一杯热牛奶', '农场出售');
  if (SELL_PRICE[id]) uses.push(`仓库出售（每件 ✿${SELL_PRICE[id]}）`);
  if (id === 'fuel') uses.unshift('灯塔补油');
  if (SELL_PRICE[id] && !NOT_ORDERED.includes(id)) uses.push('港口订单');
  return { sources: [...new Set(sources)], uses: uses.length ? uses : ['用途尚未明晰'],
    production: producers.map((f) => `工厂岛·${f.name}`).join('、') || sources[0] };
}
export function factoryAllocation(g: Garden, id: MaterialId, now: number) {
  return FACTORIES.reduce((n, f) => n + ordersFor(g, f.id).filter((o) => !o.awaitingInputs && o.readyAt > now).reduce((sum, o) => sum + ((o.inputs ?? f.recipes.find((r) => r.id === o.recipe)?.inputs)?.[id] ?? 0), 0), 0);
}
