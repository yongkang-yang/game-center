// Pure storage accounting. Kept separate from the BD-216 factory rules.
import type { Stock, MaterialId, Warehouse } from './materials.js';

export const SP: Record<MaterialId, number> = {
  wood: 2, stone: 2, sand: 1, ore: 2, seed: 1, ice: 1,
  plank: 2, brick: 2, glass: 1, metal: 1, cement: 2, steel: 3,
  asphalt: 2, fuel: 2, milk: 1, egg: 1, fertilizer: 1,
};
export const STORAGE_CAPS = [100, 200, 400] as const;
export type Cargo = Partial<Record<string, number>>;
export interface Delivery {
  id: string; destination: 'home' | 'factory'; stock: Cargo; from: string; to: string; route: string;
  departedAt: number; arrivesAt: number; by: string;
}
export interface StorageEntry {
  id: number; at: number; by: string; item: string; amount: number; reason: string; route?: string;
}
/** Future supply-chain features write trusted item metadata; wire actions cannot mint it. */
export interface SpecialItem {
  name: string; icon: string; kind: 'pill' | 'spirit' | 'loot' | 'collection'; sp: number;
  category?: 'raw' | 'processed' | 'special';
  sources: string[]; uses: { text: string; knowledge: number }[];
}
export interface PersonalBag { returned: boolean; stock: Stock; special: Record<string, number> }
export const specialSP = (item?: SpecialItem) => item?.kind === 'collection' ? 0 : item?.sp ?? 1;
export interface StorageState {
  version: 1; location: 'home'; upgrade: Partial<Record<MaterialId | 'petals', number>>;
  deliveries: Delivery[]; history: StorageEntry[]; sequence: number;
  special: Record<string, number>; items: Record<string, SpecialItem>;
  bags: Record<string, PersonalBag>; knowledge: Record<string, number>;
}
export const capacity = (w: Warehouse) => STORAGE_CAPS[Math.min(2, Math.max(0, Math.floor(w.level || 1) - 1))];
export const stockSP = (stock: Stock) => Object.entries(stock).reduce((n, [id, count]) => n + Math.max(0, count ?? 0) * (SP[id as MaterialId] ?? 1), 0);
export const cargoSP = (w: Warehouse, stock: Cargo) => Object.entries(stock).reduce((n, [id, count]) => n + Math.max(0, count ?? 0) * (SP[id as MaterialId] ?? specialSP(w.central?.items[id])), 0);
export const usedSP = (w: Warehouse) => stockSP(w.stock) + Object.entries(w.central?.special ?? {}).reduce((n, [id, count]) => n + count * specialSP(w.central?.items[id]), 0);
export const isIncoming = (d: Delivery) => d.destination === 'home';
export const reservedSP = (w: Warehouse) => (w.central?.deliveries ?? []).reduce((n, d) => n + (isIncoming(d) ? cargoSP(w, d.stock) : 0), 0);
export const freeSP = (w: Warehouse) => Math.max(0, capacity(w) - usedSP(w) - reservedSP(w));
