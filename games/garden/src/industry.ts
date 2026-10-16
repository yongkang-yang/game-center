// BD-216: clock-based factory queues shared by the browser and the server. Every order
// carries its immutable recipe and schedule; collection is the only warehouse credit.
import type { Garden } from './sim.js';
import { GardenError, dayOf } from './sim.js';
import { isBuilt, type ProjectId } from './expansion.js';
import { have, store, take, warehouseCap, type MaterialId, type Stock } from './materials.js';

export type FactoryId = 'sawmill' | 'brick_kiln' | 'glass_workshop';
export interface FactoryInfo {
  id: FactoryId; name: string; x: number; z: number; height: number;
  recipes: Recipe[];
}
export interface Recipe { id: string; name: string; inputs: Stock; output: MaterialId; amount: number; minutes: number }
export const FACTORIES: FactoryInfo[] = [
  { id: 'sawmill', name: '锯木坊', x: -2.6, z: -1.8, height: 2.8,
    recipes: [{ id: 'plank', name: '锯一块木板', inputs: { wood: 2 }, output: 'plank', amount: 1, minutes: 5 }] },
  { id: 'brick_kiln', name: '砖窑', x: 2.0, z: -2.5, height: 3.0,
    recipes: [{ id: 'brick', name: '烧一块砖', inputs: { stone: 2 }, output: 'brick', amount: 1, minutes: 30 }] },
  { id: 'glass_workshop', name: '玻璃坊', x: 2.6, z: 1.5, height: 2.8,
    recipes: [{ id: 'glass', name: '熔一片玻璃', inputs: { sand: 3 }, output: 'glass', amount: 1, minutes: 120 }] },
];
export const QUEUE_CAP = 4;
export const SAND_PER_DAY = 6;
export const SAND_AT = { x: -2.4, z: 4.2 };
export const WAREHOUSE_AT = { x: -4.5, z: 1.65 };
export interface FactoryOrder {
  id: string; recipe: string; output: MaterialId; amount: number;
  by: string; orderedAt: number; startedAt: number; readyAt: number;
}
export interface Industry {
  version: 1;
  nextOrder: number;
  queues: Partial<Record<FactoryId, FactoryOrder[]>>;
  /** At most one beach visit per member and garden-local day; no timer pressure. */
  sandDays: Record<string, number>;
}
export const emptyIndustry = (): Industry => ({ version: 1, nextOrder: 1, queues: {}, sandDays: {} });
export function normalizeIndustry(g: Garden) {
  g.industry ??= emptyIndustry();
  g.industry.queues ??= {};
  g.industry.sandDays ??= {};
  g.industry.nextOrder ??= 1;
}
export const factoryOf = (id: string) => FACTORIES.find((f) => f.id === id);
export const hasIndustry = (g: Garden) => isBuilt(g, 'factory');
export const factoryBuilt = (g: Garden, id: FactoryId) => hasIndustry(g) && isBuilt(g, id as ProjectId);
export const ordersFor = (g: Garden, id: FactoryId) => g.industry.queues[id] ?? [];
export const readyOrders = (g: Garden, id: FactoryId, now: number) => ordersFor(g, id).filter((o) => o.readyAt <= now);
export const sandReady = (g: Garden, who: string, now: number) => hasIndustry(g) && g.industry.sandDays[who] !== dayOf(g, now);
export const orderProgress = (o: FactoryOrder, now: number) => Math.max(0, Math.min(1, (now - o.startedAt) / (o.readyAt - o.startedAt)));
export const orderFits = (g: Garden, o: FactoryOrder) => warehouseCap(g.warehouse, o.output) - have(g.warehouse, o.output) >= o.amount;

export function queueFactory(g: Garden, factory: string, recipe: string, who: string, now: number) {
  const f = factoryOf(factory);
  if (!f) throw new GardenError('没有这间工厂');
  if (!factoryBuilt(g, f.id)) throw new GardenError('先在扩建计划板上建好这间工厂');
  const r = f.recipes.find((x) => x.id === recipe);
  if (!r) throw new GardenError('这间工厂不能做这个订单');
  const queue = ordersFor(g, f.id);
  if (queue.length >= QUEUE_CAP) throw new GardenError('队列满了，先收取做好的材料吧');
  for (const [id, n] of Object.entries(r.inputs) as [MaterialId, number][]) {
    if (have(g.warehouse, id) < n) throw new GardenError('原料不够了，先去仓库看看');
  }
  for (const [id, n] of Object.entries(r.inputs) as [MaterialId, number][]) take(g.warehouse, id, n);
  const start = Math.max(now, queue.at(-1)?.readyAt ?? now);
  const order: FactoryOrder = { id: `order-${g.industry.nextOrder++}`, recipe: r.id, output: r.output,
    amount: r.amount, by: who, orderedAt: now, startedAt: start, readyAt: start + r.minutes * 60_000 };
  (g.industry.queues[f.id] ??= []).push(order);
  return order;
}
export function collectFactory(g: Garden, factory: string, id: string, now: number) {
  const f = factoryOf(factory);
  if (!f || !factoryBuilt(g, f.id)) throw new GardenError('没有这间工厂');
  const queue = ordersFor(g, f.id), order = queue.find((o) => o.id === id);
  if (!order) throw new GardenError('这个订单已经收取了');
  if (order.readyAt > now) throw new GardenError('还在慢慢制作，做好了会等你来收');
  if (!orderFits(g, order)) throw new GardenError('仓库里这种材料放满了，先用掉一些；成品会一直留在工厂');
  store(g.warehouse, order.output, order.amount);
  g.industry.queues[f.id] = queue.filter((o) => o !== order);
  return order;
}
export function gatherSand(g: Garden, who: string, now: number) {
  if (!sandReady(g, who, now)) throw new GardenError(hasIndustry(g) ? '今天已经捡过沙子了，明天再来走走' : '先建好工厂岛再来沙滩');
  const n = store(g.warehouse, 'sand', SAND_PER_DAY);
  if (!n) throw new GardenError('沙子的仓库格放满了，先做些玻璃吧');
  g.industry.sandDays[who] = dayOf(g, now);
  return n;
}
