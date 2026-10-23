// The BD-226 subset of BD-292: sustainable beach resources only. Future islands extend this catalogue.
import { GardenError, type Garden } from './sim.js';
import { freeSP, SP, store, type MaterialId } from './materials.js';
import { ledger } from './economy.js';

/** Provisional high-cost, small-batch tuning, pending the full BD-292 economy pass. */
export const EMERGENCY_CATALOG = { wood: 50, stone: 50, sand: 35, ore: 90, obsidian: 100, sulfur: 80, crude: 120 } as const;
export const PURCHASE_MAX = 5;
export function emergencyPurchase(g: Garden, item: string, n: number, who: string, now: number) {
  if (!Object.hasOwn(EMERGENCY_CATALOG, item) || !Number.isSafeInteger(n) || n < 1 || n > PURCHASE_MAX) throw new GardenError('请选择可采购资源，每次 1–5 件');
  const id = item as keyof typeof EMERGENCY_CATALOG, cost = EMERGENCY_CATALOG[id] * n;
  if (g.petals < cost) throw new GardenError('花瓣不够，先减少采购数量');
  if (freeSP(g.warehouse) < SP[id] * n) throw new GardenError('主岛仓库空间不足，未扣花瓣');
  g.petals -= cost; store(g.warehouse, id as MaterialId, n);
  const key = `act:${now}:${who}:emergencyPurchase:${g.warehouse.central?.sequence ?? 0}`;
  ledger({ id: `${key}:petals`, at: now, kind: 'purchase', resource: 'petals', amount: cost,
    from: 'shared:petals', to: 'sink:emergency-purchase', actor: who, reason: 'emergency-purchase' });
  ledger({ id: `${key}:${id}`, at: now, kind: 'purchase', resource: id, amount: n,
    from: 'source:emergency-purchase', to: 'shared:warehouse', actor: who, reason: 'emergency-purchase' });
}
