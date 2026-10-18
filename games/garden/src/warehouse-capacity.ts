// Pure storage accounting. Kept separate from the BD-216 factory rules.
import type { Stock, MaterialId, Warehouse } from './materials.js';
import { SP } from './economy.js';
export { SP };

export const STORAGE_CAPS = [100, 200, 400] as const;
export type Cargo = Partial<Record<string, number>>;
export interface Delivery {
  id: string; destination: 'home' | 'factory'; stock: Cargo; from: string; to: string; route: string;
  departedAt: number; arrivesAt: number; by: string;
}
/** UI cache only ("recent changes" in the warehouse panel). Not the ledger: see economy.ts / BD-295. */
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
export const capacity = (w: Warehouse) => w.capacitySP ?? STORAGE_CAPS[Math.min(2, Math.max(0, Math.floor(w.level || 1) - 1))];
export const stockSP = (stock: Stock) => Object.entries(stock).reduce((n, [id, count]) => n + Math.max(0, count ?? 0) * (SP[id as MaterialId] ?? 1), 0);
export const cargoSP = (w: Warehouse, stock: Cargo) => Object.entries(stock).reduce((n, [id, count]) => n + Math.max(0, count ?? 0) * (SP[id as MaterialId] ?? specialSP(w.central?.items[id])), 0);
export const usedSP = (w: Warehouse) => stockSP(w.stock) + Object.entries(w.central?.special ?? {}).reduce((n, [id, count]) => n + count * specialSP(w.central?.items[id]), 0);
export const isIncoming = (d: Delivery) => d.destination === 'home';
export const reservedSP = (w: Warehouse) => (w.central?.deliveries ?? []).reduce((n, d) => n + (isIncoming(d) ? cargoSP(w, d.stock) : 0), 0)
  + Object.values(w.inbound ?? {}).reduce((n, cargo) => n + cargoSP(w, cargo), 0);
/** Units of one item currently reserved for inbound movements (all keys). */
export const inboundOf = (w: Warehouse, id: string) => Object.values(w.inbound ?? {}).reduce((n, cargo) => n + (cargo[id] ?? 0), 0);
/** Reserves destination space for an inbound movement (voyage, train trip). Caller checks freeSP first. */
export function reserveInbound(w: Warehouse, key: string, cargo: Cargo) {
  const entry = ((w.inbound ??= {})[key] ??= {});
  for (const [id, n] of Object.entries(cargo)) if (n) entry[id] = (entry[id] ?? 0) + n;
  if (!Object.keys(entry).length) delete w.inbound![key];
}
/** Releases part of a reservation (lost cargo), or all of it when `cargo` is omitted (arrival). */
export function releaseInbound(w: Warehouse, key: string, cargo?: Cargo) {
  const entry = w.inbound?.[key];
  if (!entry) return;
  if (!cargo) { delete w.inbound![key]; return; }
  for (const [id, n] of Object.entries(cargo)) {
    entry[id] = Math.max(0, (entry[id] ?? 0) - (n ?? 0));
    if (!entry[id]) delete entry[id];
  }
  if (!Object.keys(entry).length) delete w.inbound![key];
}
export const freeSP = (w: Warehouse) => Math.max(0, capacity(w) - usedSP(w) - reservedSP(w));
