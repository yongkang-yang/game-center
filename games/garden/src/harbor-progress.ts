import type { Garden } from './sim.js';
import type { FreightVehicle } from './lighthouse-freight.js';
/** Read the persistent receipts owned by BD-232, with a legacy voyage fallback. */
export function deliveredToHarbor(g: Partial<Pick<Garden, 'freight'>>, vehicle: FreightVehicle) {
  if (!g.freight) return false;
  const receipts = g.freight.deliveredRoutes;
  return Object.values(receipts ?? {}).includes(vehicle) || g.freight.voyages.some(v => v.route.vehicle === vehicle
    && ['industrial-port', 'volcano-anchor', 'harbor-sailboat', 'harbor-cable', 'harbor-airport'].includes(v.route.to)
    && v.settledAt !== undefined && Object.values(v.unloaded).some(n => (n ?? 0) > 0));
}
export function harborMilestones(g: Pick<Garden, 'expansion' | 'freight'>) {
  const built = (id: string) => g.expansion.built.some(b => b.project === id);
  return [
    { name: '帆船码头', done: built('sailboat_platform_1') },
    { name: '海滩线路首次到港', done: deliveredToHarbor(g, 'flying-sailboat') },
    { name: '二级港区', done: built('factory_2') },
    { name: '飞艇线路首次到港', done: deliveredToHarbor(g, 'lava-airship') },
    { name: '缆车线路首次到港', done: deliveredToHarbor(g, 'cable-car') },
    { name: '完整港区与机场接驳', done: built('factory_3') && built('airport_platform_1') },
  ];
}

/** New port buffers must count as actual deliveries when BD-232 is merged. Empty/failed trips never count. */
export function rememberHarborDeliveries(g: Pick<Garden, 'freight'>) {
  for (const v of g.freight.voyages) if (g.freight.lines?.[v.route.id]
    && ['industrial-port', 'volcano-anchor', 'harbor-sailboat', 'harbor-cable', 'harbor-airport'].includes(v.route.to)
    && v.settledAt !== undefined && Object.values(v.unloaded).some(n => (n ?? 0) > 0)) {
    (g.freight.deliveredRoutes ??= {})[v.route.id] = v.route.vehicle;
  }
}
