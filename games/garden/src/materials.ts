// Materials for building the manor (BD-211), shared by the browser and the API. Both of you put into and take
// from one warehouse. The catalogue already has the later tiers (BD-215's factories turn raw materials into
// parts, then parts into heavy materials); only the raw ones can be gathered yet.
import type { LandscapeItem } from './landscape.js';

export type MaterialId =
  | 'wood' | 'stone' | 'sand' | 'milk' | 'egg' | 'fertilizer'           // tier 1: gathered on the islands
  | 'plank' | 'brick' | 'glass' | 'metal'                      // tier 2: made in workshops (later)
  | 'cement' | 'steel' | 'asphalt' | 'fuel';                   // tier 3: heavy materials (later)
export interface MaterialInfo { id: MaterialId; name: string; icon: string; tier: 1 | 2 | 3; from: string; soon?: boolean }
export const MATERIALS: MaterialInfo[] = [
  { id: 'wood', name: '木头', icon: '🪵', tier: 1, from: '整理灌木和旧树、摇树、每日小惊喜' },
  { id: 'stone', name: '石头', icon: '🪨', tier: 1, from: '整理石头和碎石、每日小惊喜' },
  { id: 'sand', name: '沙子', icon: '🏖️', tier: 1, from: '工厂岛边的沙滩，每人每天捡一小袋' },
  { id: 'milk', name: '牛奶', icon: '🥛', tier: 1, from: '农场的奶牛' },
  { id: 'egg', name: '鸡蛋', icon: '🥚', tier: 1, from: '农场的母鸡' },
  { id: 'fertilizer', name: '肥料', icon: '💩', tier: 1, from: '清理猪圈' },
  { id: 'plank', name: '木板', icon: '🪚', tier: 2, from: '锯木坊' },
  { id: 'brick', name: '砖块', icon: '🧱', tier: 2, from: '砖窑' },
  { id: 'glass', name: '玻璃', icon: '🪟', tier: 2, from: '玻璃坊' },
  { id: 'metal', name: '金属件', icon: '🔩', tier: 2, from: '工厂', soon: true },
  { id: 'cement', name: '水泥', icon: '🏗️', tier: 3, from: '工厂', soon: true },
  { id: 'steel', name: '钢梁', icon: '🏗️', tier: 3, from: '工厂', soon: true },
  { id: 'asphalt', name: '跑道沥青', icon: '🛣️', tier: 3, from: '工厂', soon: true },
  { id: 'fuel', name: '航空燃油', icon: '⛽', tier: 3, from: '工厂', soon: true },
];
export const materialOf = (id: string) => MATERIALS.find((m) => m.id === id);
export const isMaterial = (id: string): id is MaterialId => !!materialOf(id);

export type Stock = Partial<Record<MaterialId, number>>;
/** The shared warehouse. Every kind has its own cap; upgrading the warehouse (later) raises all of them. */
export interface Warehouse { level: number; stock: Stock }
export const emptyWarehouse = (): Warehouse => ({ level: 1, stock: {} });
export const warehouseCap = (w: Warehouse, _id: MaterialId) => 80 * Math.max(1, w.level);
export const have = (w: Warehouse, id: MaterialId) => w.stock[id] ?? 0;
/** Puts materials in, up to the cap; returns how many actually fit. */
export function store(w: Warehouse, id: MaterialId, n: number) {
  const fit = Math.max(0, Math.min(Math.floor(n), warehouseCap(w, id) - have(w, id)));
  if (fit) w.stock[id] = have(w, id) + fit;
  return fit;
}
export function storeAll(w: Warehouse, s: Stock) {
  const got: Stock = {};
  for (const [id, n] of Object.entries(s) as [MaterialId, number][]) { const k = store(w, id, n); if (k) got[id] = k; }
  return got;
}
/** Takes materials out (the caller checks there are enough). */
export function take(w: Warehouse, id: MaterialId, n: number) {
  w.stock[id] = Math.max(0, have(w, id) - n);
  if (!w.stock[id]) delete w.stock[id];
}
export const stockText = (s: Stock) => (Object.entries(s) as [MaterialId, number][]).filter(([, n]) => n > 0).map(([id, n]) => `${materialOf(id)!.icon}${n}`).join(' ');

/**
 * What tidying up one piece of scenery the first time gives besides its petals. Cleared pieces grow back in
 * the same spot after a few days (regrow.ts, a handful at a time), which makes tidying a slow, steady source.
 */
export function landscapeMaterials(item: Pick<LandscapeItem, 'kind' | 'size'>): Stock {
  if (item.kind === 'tree') return { wood: Math.max(2, Math.round(item.size * 6)) };
  if (item.kind === 'shrub') return item.size >= 1 ? { wood: item.size >= 1.5 ? 2 : 1 } : {};
  if (item.kind === 'stone') return item.size > 0.25 ? { stone: item.size >= 0.9 ? 3 : item.size >= 0.4 ? 2 : 1 } : {};
  return {};
}
