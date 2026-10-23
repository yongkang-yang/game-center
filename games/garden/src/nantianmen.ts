import type { Garden } from './sim';
import { PORT_PIER, type FreightVehicle } from './lighthouse-freight';
import { RESOURCE_LINE } from './resource-island';

export type GateLevel = 1 | 2 | 3;

/** Visual growth follows working freight routes, independently of island and train upgrades. */
export function nanTianMenLevel(g: Pick<Garden, 'freight'>): GateLevel {
  const delivered = (vehicle: FreightVehicle, routeId?: string) =>
    Object.entries(g.freight.deliveredRoutes ?? {}).some(([id, kind]) => kind === vehicle && (!routeId || id === routeId)) ||
    g.freight.voyages.some((v) =>
    v.route.vehicle === vehicle && (!routeId || v.route.id === routeId) &&
    (v.route.to === PORT_PIER || v.route.to === 'home') &&
    !!g.freight.lines?.[v.route.id] && v.settledAt !== undefined &&
    Object.values(v.unloaded).some((n) => (n ?? 0) > 0));
  if (!delivered('flying-sailboat', RESOURCE_LINE)) return 1;
  // No cable route is installed yet. Its supplied model is ready when that real route can deliver.
  return delivered('cable-car') ? 3 : 2;
}
