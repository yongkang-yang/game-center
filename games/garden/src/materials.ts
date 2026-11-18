// Shared material catalogue/storage for manor construction and workshop production.
// Raw-material sources belong to their feature; new sand acquisition is reserved for BD-223.
import type { LandscapeItem } from './landscape.js';
import { freeSP, SP, type StorageState } from './warehouse-capacity.js';
export { capacity, usedSP, reservedSP, freeSP, stockSP, SP, reserveInbound, releaseInbound, inboundOf } from './warehouse-capacity.js';

export type MaterialId =
  | 'obsidian' | 'sulfur' | 'crude' | 'cold_ore' | 'jade' | 'spirit_herb' | 'spirit_wood'
  | 'wood' | 'stone' | 'sand' | 'ore' | 'seed' | 'ice' | 'milk' | 'egg' | 'fertilizer' // tier 1
  | 'plank' | 'brick' | 'glass' | 'metal'                      // tier 2: workshop products
  | 'cement' | 'steel' | 'asphalt' | 'fuel';                   // tier 3: heavy materials (later)
export interface MaterialInfo { id: MaterialId; name: string; icon: string; tier: 1 | 2 | 3; from: string; soon?: boolean }
export const MATERIALS: MaterialInfo[] = [
  { id: 'wood', name: '原木', icon: '🪵', tier: 1, from: '每日小惊喜、摇长大的树、整理灌木和旧树（整理过的地方过几天会再长出来）' },
  { id: 'stone', name: '石头', icon: '🪨', tier: 1, from: '每日小惊喜、整理石头和碎石（整理过的地方过几天会再长出来）' },
  { id: 'sand', name: '沙子', icon: '🏖️', tier: 1, from: '采沙点船运入库，或在仓库高价应急采购' },
  { id: 'ore', name: '金属矿', icon: '⛏️', tier: 1, from: '火山金属岛矿场，经飞艇到工业港；主岛所需由火车返仓' },
  { id: 'obsidian', name: '黑曜石', icon: '🪨', tier: 1, from: '火山金属岛矿场；用于后续高温工艺' },
  { id: 'sulfur', name: '硫磺', icon: '🟡', tier: 1, from: '火山金属岛矿场；用于后续工业配方' },
  { id: 'crude', name: '原油', icon: '🛢️', tier: 1, from: '火山岛油井，经飞艇到工业港锚台，送港内炼油工位；原油不能直接给灯塔加油' },
  { id: 'seed', name: '种子', icon: '🌰', tier: 1, from: '热带种子采集区，经货机到机场、栈桥到工业港，再由火车返仓；不同于花圃品种解锁' },
  { id: 'spirit_herb', name: '灵草', icon: '🌿', tier: 1, from: '热带培育区，经货机、机场栈桥与火车返仓；后续加工用途待开放' },
  { id: 'spirit_wood', name: '灵木', icon: '🪵', tier: 1, from: '热带培育区，经货机、机场栈桥与火车返仓；后续加工用途待开放' },
  { id: 'ice', name: '冰晶', icon: '🧊', tier: 1, from: '冰雪采矿点，经缆车到工业港，再由火车返仓' },
  { id: 'cold_ore', name: '寒铁矿', icon: '⛏️', tier: 1, from: '冰雪采矿点，经缆车到工业港；后续高级工艺尚待开放' },
  { id: 'jade', name: '寒玉', icon: '💎', tier: 1, from: '冰雪采矿点，经缆车到工业港；后续加工用途尚待开放' },
  { id: 'milk', name: '牛奶', icon: '🥛', tier: 1, from: '农场的奶牛' },
  { id: 'egg', name: '鸡蛋', icon: '🥚', tier: 1, from: '农场的母鸡' },
  { id: 'fertilizer', name: '肥料', icon: '💩', tier: 1, from: '清理猪圈' },
  { id: 'plank', name: '木板', icon: '🪚', tier: 2, from: '锯木坊' },
  { id: 'brick', name: '砖块', icon: '🧱', tier: 2, from: '砖窑' },
  { id: 'glass', name: '玻璃', icon: '🪟', tier: 2, from: '玻璃坊' },
  { id: 'metal', name: '金属件', icon: '🔩', tier: 2, from: '铁匠铺' },
  { id: 'cement', name: '水泥', icon: '🏗️', tier: 3, from: '混合站' },
  { id: 'steel', name: '钢梁', icon: '🏗️', tier: 3, from: '铁匠铺' },
  { id: 'asphalt', name: '跑道沥青', icon: '🛣️', tier: 3, from: '混合站' },
  { id: 'fuel', name: '精炼燃油', icon: '⛽', tier: 3, from: '工厂炼油后由火车返仓，或灯塔面板高价应急采购' },
];
export const materialOf = (id: string) => MATERIALS.find((m) => m.id === id);
export const isMaterial = (id: string): id is MaterialId => !!materialOf(id);

export type Stock = Partial<Record<MaterialId, number>>;
/** One canonical shared stock, migrated in place. Decorations remain in Garden.inventory. */
/**
 * `inbound` holds every reservation of destination space, keyed by a business id (voyage, trip,
 * delivery). It is the single reservation model (economy-ledger.md): counted in SP by reservedSP().
 */
export interface Warehouse { level: number; stock: Stock; capacitySP?: number; central?: StorageState; inbound?: Record<string, Partial<Record<string, number>>> }
export const emptyWarehouse = (): Warehouse => ({ level: 1, stock: {} });
// Quantity limit for legacy callers (not an independent per-kind capacity).
export const warehouseCap = (w: Warehouse, id: MaterialId) => have(w, id) + Math.floor(freeSP(w) / SP[id]);
export const have = (w: Warehouse, id: MaterialId) => w.stock[id] ?? 0;
/** Puts materials in, up to the cap; returns how many actually fit. */
export function store(w: Warehouse, id: MaterialId, n: number) {
  if (!Number.isFinite(n) || n <= 0 || !isMaterial(id)) return 0;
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
