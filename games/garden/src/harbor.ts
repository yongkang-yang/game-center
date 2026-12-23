// Port-side buffers use the existing freight depots and railway account; no duplicate yard balance.
import type { Garden } from './sim.js';
import { isBuilt } from './expansion.js';
import { PLATFORM_SP, PLATFORM_RATE, platformProject, type PlatformId } from './harbor-projects.js';
import { DEPOT_SP } from './railway.js';
import { SP, stockSP, have, take, store, freeSP, type MaterialId } from './materials.js';
import { crudeYardRoom } from './volcano-island.js';
import { ledgerTransfer } from './warehouse.js';
export const PLATFORM_IDS = ['sailboat', 'cable', 'airport'] as const;
export function platformDepot(id: PlatformId) { return `harbor-${id}`; }
export interface Harbor { handled: number; jobs: Partial<Record<PlatformId, { item: MaterialId; readyAt: number }>> }
export const platformLevel = (g: Pick<Garden, 'expansion'>, id: PlatformId) => [3, 2, 1].find(n => isBuilt(g, platformProject(id, n))) ?? 0;
export const harborInputRoom = (g: Garden) => {
  const r = g.railway, trip = r.trip?.to === 'factory' ? r.trip : null;
  const inbound = trip ? stockSP(trip.cargo) : 0;
  const reserved = trip ? stockSP(r.depot.inbound?.[`rail-trip-${trip.id}`] ?? {}) : 0;
  return Math.max(0, Math.min(freeSP(r.depot) - Math.max(0, inbound - reserved),
    DEPOT_SP - stockSP(r.depot.stock) - stockSP(r.outgoing) - inbound));
};
export function settleHarbor(g: Garden, at: number) {
  for (const id of PLATFORM_IDS) {
    const level = platformLevel(g, id); if (!level) continue;
    const state = g.harbor ??= { handled: 0, jobs: {} };
    const key = platformDepot(id), w = g.freight.depots[key] ??= { level: 1, stock: {} };
    w.capacitySP = PLATFORM_SP[level - 1];
    const job = state.jobs[id];
    if (job && job.readyAt <= at && have(w, job.item) && harborInputRoom(g) - crudeYardRoom(g) >= SP[job.item]) {
      take(w, job.item, 1); store(g.railway.depot, job.item, 1);
      ledgerTransfer({ [job.item]: 1 }, `shared:depot:${key}`, 'shared:depot:rail-factory',
        `harbor:handle:${++state.handled}`, at, null, 'port-handling');
      delete state.jobs[id];
    }
    if (!state.jobs[id]) {
      const item = (Object.keys(w.stock) as MaterialId[]).find(item => have(w, item) > 0 && harborInputRoom(g) - crudeYardRoom(g) >= SP[item]);
      if (item) state.jobs[id] = { item, readyAt: at + Math.ceil(SP[item] * 3600_000 / PLATFORM_RATE[level - 1]) };
    }
  }
}
export function nextHarborEvent(g: Garden, after: number, until: number) {
  let next = until;
  for (const job of Object.values(g.harbor?.jobs ?? {})) if (job && job.readyAt > after) next = Math.min(next, job.readyAt);
  return next;
}
