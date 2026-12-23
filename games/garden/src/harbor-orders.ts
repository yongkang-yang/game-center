// Harbour orders: neighbouring towns ask for goods this garden can already make and pay a little more than the
// warehouse buyback. They never expire, only two are open at a time, and a filled slot rests before the next one,
// so they give every product a lasting use without becoming an unlimited petal source.
import { isBuilt } from './expansion.js';
import { have, take, type MaterialId } from './materials.js';
import { producible, type FlowGarden } from './material-flow.js';
import { SELL_PRICE, NOT_ORDERED } from './market.js';
import { GardenError, type Garden } from './sim.js';

const HOUR = 3_600_000;
export const ORDER_SLOTS = 2, ORDER_REST_MS = 20 * HOUR, ORDER_SWAP_MS = 4 * HOUR;
export const ORDER_PREMIUM = 1.6;
export interface HarborOrder { id: string; town: number; item: MaterialId; n: number; reward: number }
export interface HarborOrderSlot { order?: HarborOrder; readyAt: number }
export interface HarborOrders { version: 1; seq: number; done: number; slots: HarborOrderSlot[] }
export const TOWNS = ['风车镇', '灯笼湾', '雨燕村', '石桥渡', '晚钟镇', '蜜柚坡'] as const;

export const harborOrdersOpen = (g: Pick<Garden, 'expansion'>) => isBuilt(g as Garden, 'factory_2');
/** Farm goods have their own stall, and raw logs and stone would be a chore; orders ask for the rest. */
export const orderable = (g: FlowGarden) => [...producible(g)].filter(id => SELL_PRICE[id] && !NOT_ORDERED.includes(id)).sort();
export const orderSize = (id: MaterialId) => Math.max(4, Math.min(16, Math.round(36 / SELL_PRICE[id]!)));
export const orderReward = (id: MaterialId, n: number) => Math.ceil(SELL_PRICE[id]! * n * ORDER_PREMIUM);

/** Small deterministic mix, so the server and an optimistic page draw the same order. */
function draw(seed: number, n: number) {
  let t = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d);
  t = Math.imul(t ^ (t >>> 12), 0x297a2d39);
  return ((t ^ (t >>> 15)) >>> 0) % n;
}

export function settleHarborOrders(g: Garden, now: number) {
  if (!harborOrdersOpen(g)) return;
  const o = g.harborOrders ??= { version: 1, seq: 0, done: 0, slots: Array.from({ length: ORDER_SLOTS }, (): HarborOrderSlot => ({ readyAt: now })) };
  for (const slot of o.slots) {
    if (slot.order || slot.readyAt > now) continue;
    const open = new Set(o.slots.flatMap(s => s.order ? [s.order.item] : []));
    const goods = orderable(g).filter(id => !open.has(id));
    if (!goods.length) return;
    const seq = ++o.seq, seed = Math.imul((g.createdAt % 0x7fffffff) + 1, 31) + Math.imul(seq, 0x9e3779b1);
    // Walk the list instead of drawing freely: every product gets its turn.
    const item = goods[(draw(seed, goods.length) + seq) % goods.length], n = orderSize(item);
    slot.order = { id: `port-${seq}`, town: draw(seed + 7, TOWNS.length), item, n, reward: orderReward(item, n) };
  }
}
const slotOf = (g: Garden, id: string) => {
  const slot = g.harborOrders?.slots.find(s => s.order?.id === id);
  if (!slot) throw new GardenError('这张订单已经处理过了');
  return slot as HarborOrderSlot & { order: HarborOrder };
};
export const canFill = (g: Pick<Garden, 'warehouse'>, o: HarborOrder) => have(g.warehouse, o.item) >= o.n;
export function fillHarborOrder(g: Garden, id: string, now: number) {
  const slot = slotOf(g, id), order = slot.order;
  if (!canFill(g, order)) throw new GardenError('仓库里的货还不够');
  take(g.warehouse, order.item, order.n);
  g.petals += order.reward;
  delete (slot as HarborOrderSlot).order;
  slot.readyAt = now + ORDER_REST_MS;
  g.harborOrders!.done++;
  return order;
}
/** Swap an order nobody wants to fill. A short rest, no penalty. */
export function swapHarborOrder(g: Garden, id: string, now: number) {
  const slot = slotOf(g, id);
  delete (slot as HarborOrderSlot).order;
  slot.readyAt = now + ORDER_SWAP_MS;
}
