// BD-230 central storage. Industry queues/schedules and their legacy protocol stay intact.
import type { Garden, Action } from './sim.js';
import { GardenError } from './sim.js';
import { have, take, isMaterial, materialOf, type MaterialId, type Stock, type Warehouse } from './materials.js';
import { SP, freeSP, stockSP, isIncoming, specialSP, type StorageEntry } from './warehouse-capacity.js';
import { FACTORIES, factoryOf, factoryBuilt, ordersFor, queueFactory } from './industry.js';
import { PROJECTS } from './expansion.js';

export type WarehouseAction =
  | { op: 'warehouseDonate'; level: number; what: MaterialId | 'petals'; n: number }
  | { op: 'warehouseUpgrade'; level: number }
  | { op: 'dispatchFactory'; factory: string; id: string }
  | { op: 'supplyFactory'; factory: string; recipe: string }
  | { op: 'warehouseDeposit'; item: string; n: number };
export const UPGRADE_COSTS: Record<number, Partial<Record<MaterialId | 'petals', number>>> = {
  2: { plank: 12, brick: 8, glass: 4, petals: 200 },
  3: { steel: 12, cement: 20, glass: 20, metal: 15, petals: 800 },
};
export const FACTORY_TRANSIT_MS = 60_000;
export function normalizeWarehouse(w: Warehouse) {
  // No stock copy or clamp: legacy over-cap saves can spend/donate, never lose materials.
  w.level = Math.min(3, Math.max(1, Math.floor(w.level || 1)));
  w.central ??= { version: 1, location: 'home', upgrade: {}, deliveries: [], history: [], sequence: 0,
    special: {}, items: {}, bags: {}, knowledge: {} };
  return w.central;
}
export function recordStorage(w: Warehouse, entry: Omit<StorageEntry, 'id'>) {
  const c = normalizeWarehouse(w);
  c.history.push({ ...entry, id: ++c.sequence });
  if (c.history.length > 160) c.history.splice(0, c.history.length - 160);
}
export function recordStockChange(g: Garden, before: Stock, a: Action, who: string, now: number) {
  const reason: Partial<Record<Action['op'], string>> = {
    clearLandscape: '整理环境入库', shakeTree: '摇树入库', daily: '每日小惊喜入库', fix: '整理入库',
    milk: '农场挤奶入库', collectEgg: '农场鸡蛋入库', cleanPen: '清理猪圈入库',
    queueFactory: '分配工厂原料', supplyFactory: '原料装车前往工厂', collectFactory: '旧版工厂收取入库', sell: '出售',
    deliver: '扩建捐献', leaveMilk: '留一杯牛奶', fertilize: '花圃施肥',
    warehouseDonate: '仓库升级预交', warehouseDeposit: '本人选择共享入库',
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
    if (!isIncoming(d)) {
      recordStorage(w, { at: d.arrivesAt, by: d.by, item: id, amount: 0, reason: `原料 ×${n} 抵达工厂输入缓冲`, route: d.route });
      continue;
    }
    // Its capacity was paid for at dispatch; never cap/clamp it again at arrival.
    if (isMaterial(id)) w.stock[id] = have(w, id) + n;
    else c.special[id] = (c.special[id] ?? 0) + n;
    recordStorage(w, { at: d.arrivesAt, by: d.by, item: id, amount: n, reason: `${d.from}卸货入库`, route: d.route });
  }
}
function count(n: number) { if (!Number.isSafeInteger(n) || n <= 0) throw new GardenError('请输入有效数量'); }
export function warehouseAction(g: Garden, a: WarehouseAction, who: string, now: number) {
  const w = g.warehouse, c = normalizeWarehouse(w);
  if (a.op === 'warehouseDonate' || a.op === 'warehouseUpgrade') {
    if (a.level !== w.level + 1 || !UPGRADE_COSTS[a.level]) throw new GardenError('仓库等级已变化，请重新查看');
    const cost = UPGRADE_COSTS[a.level];
    if (a.op === 'warehouseUpgrade') {
      if (Object.entries(cost).some(([id, n]) => (c.upgrade[id as MaterialId] ?? 0) < n!)) throw new GardenError('升级材料还没交齐');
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
  } else if (a.op === 'supplyFactory') {
    // A queue slot, its paid inputs and its departure are one transaction. Legacy orders
    // already paid at enqueue time and must never be debited/imported again on migration.
    const order = queueFactory(g, a.factory, a.recipe, who, now);
    const f = factoryOf(a.factory)!, recipe = f.recipes.find((r) => r.id === a.recipe)!;
    order.inputs = { ...recipe.inputs };
    order.inputsArriveAt = now + FACTORY_TRANSIT_MS;
    const duration = order.readyAt - order.startedAt;
    order.startedAt = Math.max(order.startedAt, order.inputsArriveAt);
    order.readyAt = order.startedAt + duration;
    c.deliveries.push({ id: `input:${f.id}:${order.id}`, destination: 'factory', stock: { ...recipe.inputs }, from: '主岛中央仓库',
      to: `工厂岛·${f.name}`, route: `主岛中央仓库 → 工厂岛·${f.name}`, departedAt: now, arrivesAt: order.inputsArriveAt, by: who });
  } else if (a.op === 'dispatchFactory') {
    const f = factoryOf(a.factory);
    if (!f || !factoryBuilt(g, f.id)) throw new GardenError('没有这间工厂');
    const order = ordersFor(g, f.id).find((o) => o.id === a.id);
    if (!order) throw new GardenError('这个订单已经收取或装车了');
    if (order.readyAt > now) throw new GardenError('还在慢慢制作');
    const stock = { [order.output]: order.amount };
    if (stockSP(stock) > freeSP(w)) throw new GardenError('仓库空间不足，成品会留在工厂');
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
    if (a.n * (material ? SP[material] : specialSP(info)) > freeSP(w)) throw new GardenError('仓库空间不足，物品仍在个人行囊');
    stock[a.item as MaterialId]! -= a.n;
    if (material) w.stock[material] = have(w, material) + a.n;
    else {
      c.special[a.item] = (c.special[a.item] ?? 0) + a.n;
      recordStorage(w, { at: now, by: who, item: a.item, amount: a.n, reason: '本人选择共享入库' });
    }
  }
}
/** Server-side expedition settlement hook: only the current adventure's personal bag can be lost. */
export function loseCarriedMaterials(g: Garden, who: string, lost: Stock) {
  const bag = normalizeWarehouse(g.warehouse).bags[who];
  if (!bag || bag.returned) return;
  for (const [id, n] of Object.entries(lost) as [MaterialId, number][]) {
    count(n); bag.stock[id] = Math.max(0, (bag.stock[id] ?? 0) - n);
  }
}
/** Apply at the API boundary, not just in HTML: no other member's bag or upper-stage uses. */
export function warehouseMemberView(w: Warehouse, who: string) {
  const c = w.central; if (!c) return;
  c.bags = c.bags[who] ? { [who]: c.bags[who] } : {};
  const known = c.knowledge[who] ?? 0;
  c.knowledge = { [who]: known };
  const visibleItems = new Set([...Object.keys(c.special), ...Object.keys(c.bags[who]?.special ?? {}), ...c.deliveries.flatMap((d) => Object.keys(d.stock))]);
  c.items = Object.fromEntries(Object.entries(c.items).filter(([id]) => visibleItems.has(id)));
  for (const it of Object.values(c.items)) {
    if (it.uses.some((u) => u.knowledge > known)) it.uses = [...it.uses.filter((u) => u.knowledge <= known), { text: '用途尚未明晰', knowledge: 0 }];
  }
}
export function materialDetails(id: MaterialId) {
  const m = materialOf(id)!;
  const sources = [m.from];
  if (id === 'wood') sources.unshift('海滩山林岛·伐木区（待开放）');
  if (id === 'stone') sources.unshift('资源岛·采石区（待开放）');
  if (id === 'sand') sources.splice(0, 1, '资源岛·沙滩采集区（待开放）');
  const producers = FACTORIES.filter((f) => f.recipes.some((r) => r.output === id));
  for (const f of producers) sources.push(`工厂岛·${f.name}`);
  const uses = FACTORIES.filter((f) => f.recipes.some((r) => (r.inputs[id] ?? 0) > 0)).map((f) => f.name);
  if (PROJECTS.some((p) => (p.materials[id] ?? 0) > 0)) uses.push('庄园扩建');
  if (Object.values(UPGRADE_COSTS).some((cost) => cost[id])) uses.push('仓库升级');
  if (id === 'fertilizer') uses.push('花圃施肥');
  if (id === 'milk') uses.push('留一杯热牛奶', '农场出售');
  if (id === 'egg') uses.push('农场出售');
  return { sources: [...new Set(sources)], uses: uses.length ? uses : ['用途尚未明晰'],
    production: producers.map((f) => `工厂岛·${f.name}`).join('、') || sources[0] };
}
export function factoryAllocation(g: Garden, id: MaterialId, now: number) {
  return FACTORIES.reduce((n, f) => n + ordersFor(g, f.id).filter((o) => o.readyAt > now).reduce((sum, o) => sum + ((o.inputs ?? f.recipes.find((r) => r.id === o.recipe)?.inputs)?.[id] ?? 0), 0), 0);
}
