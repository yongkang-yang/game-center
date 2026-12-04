import { SNOW_CABLE_FROM, SNOW_CABLE_TO } from './snow-island-assets.js';
import { AIRPORT_AT, ISLAND_DESIGN, WORLD_PLAN } from './islands.js';
import { PORT_SAILBOAT_BERTH, RESOURCE_PADS } from './resource-island-assets.js';
type Point = { x: number; z: number };
// The same lane endpoints are consumed by scene connectors and the clearance regression tests.
export const HARBOR_ROUTES: Record<string, readonly Point[]> = {
  sailboat: [{ x: WORLD_PLAN.beach.x + RESOURCE_PADS.sailboat.x, z: WORLD_PLAN.beach.z + RESOURCE_PADS.sailboat.z }, PORT_SAILBOAT_BERTH],
  volcano: [WORLD_PLAN.volcano, WORLD_PLAN.volcano.dock],
  cable: [SNOW_CABLE_FROM, SNOW_CABLE_TO],
  plane: [WORLD_PLAN.tropical, { x: WORLD_PLAN.airport.x, z: WORLD_PLAN.airport.z }],
  bridge: [WORLD_PLAN.airport.cargoEnd, WORLD_PLAN.airport.dock],
};
/** Deck surface endpoints shared by the freight bridge and the moving cargo. */
export const AIRPORT_FREIGHT_BRIDGE = [
  { ...WORLD_PLAN.airport.cargoEnd, y: AIRPORT_AT.y + .16 },
  { ...WORLD_PLAN.airport.dock, y: ISLAND_DESIGN.factory.at.y + .12 },
] as const;
export const distanceToSegment = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
};
