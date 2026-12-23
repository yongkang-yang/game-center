import { FACTORIES, REFINERY_FOOTPRINT, WAREHOUSE_AT } from './industry.js';
import { WORLD_PLAN, factoryGrassContains, factoryRadius, toLocal, type Island } from './islands.js';
import { WALKS, WORKSHOP_WALKS } from './factory-walks.js';
import { HARBOR_ROUTES, distanceToSegment } from './harbor-routes.js';
import { FACTORY_PLATFORM, railPlacementBlocked } from './rail-layout.js';

const workshops = () => ({
  sawmill: [1.75, 1.55], brick_kiln: [1.5, 1.5], glass_workshop: [1.6, 1.5],
  blacksmith: [1.9, 1.3], mixer: [1.45, 1.65],
  refinery: [REFINERY_FOOTPRINT.halfWidth, REFINERY_FOOTPRINT.halfDepth],
} as const);

const walks = [...WALKS, ...WORKSHOP_WALKS].flatMap(route =>
  route.slice(1).map(([x, z], i) => [{ x: route[i][0], z: route[i][1] }, { x, z }] as const));
const docks = [WORLD_PLAN.beach.dock, WORLD_PLAN.volcano.dock, WORLD_PLAN.ice.dock, WORLD_PLAN.airport.dock];

export function factoryPlacementClear(island: Island, x: number, z: number, margin: number) {
  if (!factoryGrassContains(island, x, z, margin) || railPlacementBlocked(x, z, .62 + margin)) return false;
  const local = toLocal(island, x, z);
  const hits = (at: { x: number; z: number }, width: number, depth: number) =>
    Math.abs(local.x - at.x) < width + margin && Math.abs(local.z - at.z) < depth + margin;
  if (hits({ x: 0, z: 0 }, 1.2, 1) || hits(toLocal(island, FACTORY_PLATFORM.x, FACTORY_PLATFORM.z), FACTORY_PLATFORM.halfWidth, FACTORY_PLATFORM.halfDepth)) return false;
  if (hits(toLocal(island, WORLD_PLAN.volcano.dock.x, WORLD_PLAN.volcano.dock.z), 1.6, 1.5)) return false;
  const footprint = workshops();
  if (hits(WAREHOUSE_AT, 1.2, 1.5) || FACTORIES.some(f => hits(f, footprint[f.id][0], footprint[f.id][1]))) return false;
  // Reserve the approaches and fixed harbor mounts so future upgrades cannot cover saved placements.
  if (walks.some(([a, b]) => distanceToSegment(local, a, b) < .34 + margin)) return false;
  if (docks.some(dock => Math.hypot(dock.x - x, dock.z - z) < 1 + margin)) return false;
  const [a, b] = HARBOR_ROUTES.bridge;
  if (distanceToSegment({ x, z }, a, b) < .55 + margin) return false;
  if (Math.abs(Math.hypot(local.x, local.z) - (factoryRadius(3) - .6)) < .52 + margin) return false;
  return ![{ x: -5, z: -3 }, ...[-5, 0, 5].map(x => ({ x, z: 5.5 }))]
    .some(at => hits(at, .32, .32));
}
