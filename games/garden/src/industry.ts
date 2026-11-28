// BD-216: clock-based factory queues shared by the browser and the server. Every order
// carries its immutable recipe and schedule; collection is the only warehouse credit.
import type { Garden } from './sim.js';
import { GardenError } from './sim.js';
import { isBuilt, projectOf, type ProjectId } from './expansion.js';
import { have, store, take, warehouseCap, type MaterialId, type Stock } from './materials.js';
import { ledgerTransfer } from './warehouse.js';

export type AdvancedFactory = 'blacksmith' | 'mixer' | 'refinery';
export type FactoryId = 'sawmill' | 'brick_kiln' | 'glass_workshop' | AdvancedFactory;
export interface FactoryInfo {
  id: FactoryId; name: string; x: number; z: number; height: number;
  /** Operated from the port panel until the dedicated building asset has passed art review. */
  panelOnly?: boolean;
  recipes: Recipe[];
}
export interface Recipe { id: string; name: string; inputs: Stock; output: MaterialId; amount: number; minutes: number; level?: number }
export const FACTORIES: FactoryInfo[] = [
  { id: 'blacksmith', name: '铁匠铺', x: 0, z: 0, height: 0, panelOnly: true,
    recipes: [
      { id: 'metal', name: '锻造金属件', inputs: { ore: 2 }, output: 'metal', amount: 1, minutes: 120 },
      { id: 'steel', name: '锻造钢梁', inputs: { metal: 2 }, output: 'steel', amount: 1, minutes: 720, level: 2 },
    ] },
  { id: 'mixer', name: '混合站', x: 0, z: 0, height: 0, panelOnly: true,
    recipes: [
      { id: 'cement', name: '拌制水泥', inputs: { brick: 2, stone: 2 }, output: 'cement', amount: 2, minutes: 720 },
      { id: 'asphalt', name: '拌制跑道沥青', inputs: { cement: 2, stone: 2 }, output: 'asphalt', amount: 2, minutes: 720, level: 2 },
    ] },
  { id: 'refinery', name: '炼油设施', x: 2, z: -2.5, height: 2.4,
    recipes: [{ id: 'fuel', name: '精炼燃油', inputs: { crude: 2 }, output: 'fuel', amount: 1, minutes: 30 }] },
  { id: 'sawmill', name: '锯木坊', x: -2.6, z: -1.8, height: 2.8,
    recipes: [{ id: 'plank', name: '锯一块木板', inputs: { wood: 2 }, output: 'plank', amount: 1, minutes: 5 }] },
  { id: 'brick_kiln', name: '砖窑', x: 2.0, z: -2.5, height: 3.0,
    recipes: [{ id: 'brick', name: '烧一块砖', inputs: { stone: 2 }, output: 'brick', amount: 1, minutes: 30 }] },
  { id: 'glass_workshop', name: '玻璃坊', x: 2.6, z: 1.5, height: 2.8,
    recipes: [{ id: 'glass', name: '熔一片玻璃', inputs: { sand: 3 }, output: 'glass', amount: 1, minutes: 120 }] },
];
export const QUEUE_CAP = 4;
export const WAREHOUSE_AT = { x: -4.5, z: 1.65 };
export interface FactoryOrder {
  id: string; recipe: string; output: MaterialId; amount: number;
  by: string; orderedAt: number; startedAt: number; readyAt: number;
  /** New transport orders snapshot paid inputs; legacy jobs are already paid. */
  inputs?: Stock; inputsArriveAt?: number;
  /** Unpaid demand. It is not inventory and cannot be consumed or completed. */
  awaitingInputs?: Stock;
}
export interface Industry {
  version: 1;
  nextOrder: number;
  queues: Partial<Record<FactoryId, FactoryOrder[]>>;
}
export const emptyIndustry = (): Industry => ({ version: 1, nextOrder: 1, queues: {} });
export function normalizeIndustry(g: Garden) {
  g.industry ??= emptyIndustry();
  g.industry.queues ??= {};
  // Retire the old factory-beach day stamps without resetting stock or queued jobs.
  delete (g.industry as Industry & { sandDays?: Record<string, number> }).sandDays;
  g.industry.nextOrder ??= 1;
}
export const factoryVisible = (g: Garden, id: FactoryId) => !advancedFactory(id) || isBuilt(g, 'factory_2');
export const factoryOf = (id: string) => FACTORIES.find((f) => f.id === id);
export const ADVANCED_FACTORIES = ['blacksmith', 'mixer', 'refinery'] as const;
export const advancedFactory = (id: FactoryId): id is AdvancedFactory => (ADVANCED_FACTORIES as readonly string[]).includes(id);
export function factoryLevel(g: Pick<Garden, 'expansion'>, id: FactoryId) {
  if (!factoryBuilt(g, id)) return 0;
  return advancedFactory(id) ? [3, 2].find(n => isBuilt(g, `${id}_${n}` as ProjectId)) ?? 1 : 1;
}
/** Snapshot tuning when ordering; upgrades never rewrite paid work or its schedule. */
export function recipeFor(g: Garden, id: FactoryId, recipe: Recipe): Recipe {
  const level = factoryLevel(g, id), batch = advancedFactory(id) ? Math.max(1, level) : 1;
  const inputs = Object.fromEntries(Object.entries(recipe.inputs).map(([item, n]) => [item, n! * batch]));
  return { ...recipe, inputs, amount: recipe.amount * batch,
    minutes: recipe.minutes * (advancedFactory(id) ? [1, .8, .6][Math.max(0, level - 1)] : 1) };
}
export const availableRecipes = (g: Garden, id: FactoryId) => factoryOf(id)!.recipes
  .filter(r => (r.level ?? 1) <= factoryLevel(g, id)).map(r => recipeFor(g, id, r));
export const hasIndustry = (g: Pick<Garden, 'expansion'>) => isBuilt(g, 'factory');
export const factoryBuilt = (g: Pick<Garden, 'expansion'>, id: FactoryId) => hasIndustry(g) && isBuilt(g, id);
/** A workshop that can't be started yet (see `closed` in expansion.ts). */
export const factoryClosed = (id: FactoryId) => !!projectOf(id)?.closed;
export const ordersFor = (g: Garden, id: FactoryId) => g.industry.queues[id] ?? [];
export const readyOrders = (g: Garden, id: FactoryId, now: number) => ordersFor(g, id).filter((o) => !o.awaitingInputs && o.readyAt <= now);
export const orderProgress = (o: FactoryOrder, now: number) => o.awaitingInputs ? 0 : Math.max(0, Math.min(1, (now - o.startedAt) / (o.readyAt - o.startedAt)));
export const orderFits = (g: Garden, o: FactoryOrder) => warehouseCap(g.warehouse, o.output) - have(g.warehouse, o.output) >= o.amount;

export function queueFactory(g: Garden, factory: string, recipe: string, who: string, now: number) {
  const f = factoryOf(factory);
  if (!f) throw new GardenError('没有这间工厂');
  if (!factoryBuilt(g, f.id)) throw new GardenError('先在小黑板的「建设」栏建好这间工厂');
  if (f.id === 'refinery' && !g.railway.enabled) throw new GardenError('先启用火车，精炼燃油需要列车返仓');
  const r = availableRecipes(g, f.id).find((x) => x.id === recipe);
  if (!r) throw new GardenError('这间工厂不能做这个订单');
  const queue = ordersFor(g, f.id);
  if (queue.length >= QUEUE_CAP) throw new GardenError('队列满了，先收取做好的材料吧');
  const source = g.railway?.enabled ? g.railway.depot : g.warehouse;
  const waiting = g.railway?.enabled && (queue.some((o) => o.awaitingInputs)
    || Object.entries(r.inputs).some(([id, n]) => have(source, id as MaterialId) < n!));
  for (const [id, n] of Object.entries(r.inputs) as [MaterialId, number][]) {
    if (!waiting && have(source, id) < n) throw new GardenError('原料不够了，先去仓库看看');
  }
  if (!waiting) for (const [id, n] of Object.entries(r.inputs) as [MaterialId, number][]) take(source, id, n);
  // A skipped waiting order can finish after the queue tail; never overlap any scheduled order.
  const start = queue.reduce((t, o) => Math.max(t, o.readyAt), now);
  const order: FactoryOrder = { id: `order-${g.industry.nextOrder++}`, recipe: r.id, output: r.output,
    amount: r.amount, by: who, orderedAt: now, startedAt: start, readyAt: start + r.minutes * 60_000,
    inputs: { ...r.inputs }, ...(waiting ? { awaitingInputs: { ...r.inputs } } : {}) };
  if (!waiting && g.railway?.enabled) ledgerTransfer(r.inputs, 'shared:depot:rail-factory', `shared:factory:${f.id}`,
    `order:${order.id}:supply`, now, who, 'queueFactory', { order: order.id, factory: f.id });
  (g.industry.queues[f.id] ??= []).push(order);
  return order;
}
export function collectFactory(g: Garden, factory: string, id: string, now: number) {
  if (g.railway?.enabled) throw new GardenError('成品会由小火车送回仓库，不需要重复收取');
  const f = factoryOf(factory);
  if (!f || !factoryBuilt(g, f.id)) throw new GardenError('没有这间工厂');
  const queue = ordersFor(g, f.id), order = queue.find((o) => o.id === id);
  if (!order) throw new GardenError('这个订单已经收取了');
  if (order.awaitingInputs || order.readyAt > now) throw new GardenError('还在慢慢制作，做好了会等你来收');
  if (!orderFits(g, order)) throw new GardenError('仓库里这种材料放满了，先用掉一些；成品会一直留在工厂');
  store(g.warehouse, order.output, order.amount);
  g.industry.queues[f.id] = queue.filter((o) => o !== order);
  return order;
}
