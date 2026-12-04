import { AUTHORED_LAND_HEIGHTS, LAND_HEIGHT_ALPHABET } from './authored-land-heights.js';
import { FARM_BUILDINGS, creekDistance } from './farm.js';
import { factoryPlacementClear } from './factory-placement.js';
import { distanceToSegment } from './harbor-routes.js';
import {
  AIRPORT_AT, FARM_GARDEN_WALK, GARDEN_ISLET_PROPS, ISLAND_DESIGN, ISLET_BEDS, ISLET_BEDS_LV3,
  farmOutline, factoryGrassContains, gardenIsletOutline, isletOutline, isletScale, toLocal, type Island, type IslandId,
} from './islands.js';
import { FACTORY_PLATFORM, factoryStationOutline, railPlacementBlocked } from './rail-layout.js';
import { RESOURCE_PADS } from './resource-island-assets.js';
import { SNOW_CABLE_FROM, SNOW_PADS } from './snow-island-assets.js';
import { CARGO_APRON, CARGO_CONNECTOR, TROPICAL_PADS } from './tropical-island-assets.js';

type XZ = { x: number; z: number };
type Footprint = XZ & { width: number; depth: number };
const terrain = AUTHORED_LAND_HEIGHTS as Partial<Record<string, readonly string[]>>;

function authoredHeight(rows: readonly string[], x: number, z: number) {
  const centre = (rows.length - 1) / 2;
  const gx = x * 2 + centre, gz = z * 2 + centre;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const a = rows[iz], b = rows[iz + 1];
  if (!a || !b || ix < 0 || ix + 1 >= a.length) return null;
  const heights = [a[ix], a[ix + 1], b[ix], b[ix + 1]].map(c => LAND_HEIGHT_ALPHABET.indexOf(c));
  if (heights.some(h => h < 0) || Math.max(...heights) - Math.min(...heights) > 10) return null;
  const [ul, ur, ll, lr] = heights, dx = gx - ix, dz = gz - iz;
  return ((ul * (1 - dx) + ur * dx) * (1 - dz) + (ll * (1 - dx) + lr * dx) * dz) * .02 - .8;
}

/** Vertical offset from the canonical island origin, shared by placement previews and saved models. */
export function placementElevation(id: IslandId, localX: number, localZ: number) {
  const rows = terrain[ISLAND_DESIGN[id]?.theme];
  return rows ? authoredHeight(rows, localX, localZ) ?? 0 : 0;
}

export function runwayGrassRadius(angle: number, middle: boolean) {
  const cos = Math.cos(angle) / 5.7, sin = Math.sin(angle);
  return (cos ** 4 + (sin / (sin > 0 && middle ? 8 : 4.1)) ** 4) ** -.25;
}

export function islandPlacementSurface(island: Island, x: number, z: number, margin = 0): boolean {
  if (!island.level || island.theme === 'home') return false;
  const p = toLocal(island, x, z);
  const angle = Math.atan2(p.z, p.x), radius = Math.hypot(p.x, p.z) + margin;
  switch (island.theme) {
    case 'factory': return factoryGrassContains(island, x, z, margin);
    case 'farm': return radius < farmOutline(angle) * .96;
    case 'flower-islet': return radius < isletOutline(angle) * isletScale(island.terrainLevel) * .96;
    case 'garden-islet': return radius < gardenIsletOutline(angle) * .96;
    case 'resource-beach': return radius < beachGrassRadius(angle) * .96;
    case 'lighthouse': return radius < lighthouseGrassRadius(angle) * .96;
    case 'rail-platform': return radius < factoryStationOutline(angle) * .96;
    case 'runway': return radius < runwayGrassRadius(angle, island.id === 'runway-2') * .96;
    default: {
      const rows = terrain[island.theme];
      if (!rows || authoredHeight(rows, p.x, p.z) === null) return false;
      return margin <= 0 || [[margin, 0], [-margin, 0], [0, margin], [0, -margin]]
        .every(([dx, dz]) => authoredHeight(rows, p.x + dx, p.z + dz) !== null);
    }
  }
}

const lighthouse = { ...ISLAND_DESIGN.lighthouse, level: 1 };
const station = { ...ISLAND_DESIGN['factory-station'], level: 1 };
/** These two islets already exist in the scene and do not need construction records in a save. */
export function placementIslands(islands: readonly Island[]) {
  return islands.some(island => island.id === 'factory' && island.level > 0) ? [...islands, lighthouse, station] : [...islands, lighthouse];
}
export const placementIslandAt = (islands: readonly Island[], x: number, z: number) =>
  placementIslands(islands).filter(island => islandPlacementSurface(island, x, z))
    .sort((a, b) => b.at.y - a.at.y)[0];

export function lighthouseGrassRadius(angle: number) {
  return 4.4 * (1 + .08 * Math.sin(angle * 3 + 11)) * Math.hypot(Math.cos(angle), .85 * Math.sin(angle));
}
export function beachGrassRadius(angle: number) { return 6.2 + .35 * Math.sin(angle * 3); }
export const VOLCANO_PADS = { volcano: [-2, -3], mine: [-6, 3], oil: [0, 5], mooring: [6, 2], airship: [8, 6] } as const;

const farmWalk = [[-3.9, 1.1], [-.3, .2], [0.15, .2], [.91, -.44]] as const;
export const GARDEN_ISLET_WALK = [[-1.0, 2.55], [-.72, 2.1], [-.38, 1.62], [.02, 1.15], [.2, .62], [.1, .08], [-.06, -.46], [-.1, -1.0], [-.08, -1.5], [-.08, -2.05]] as const;
const nearWalk = (p: XZ, walk: readonly (readonly [number, number])[], clearance: number) =>
  walk.some(([x, z], i) => i > 0 && distanceToSegment(p, { x: walk[i - 1][0], z: walk[i - 1][1] }, { x, z }) < clearance);

/** Footprints relocated with the airport and snow island, shared by placement and save repair. */
export function movedTransportBlocks(island: Island, x: number, z: number, margin: number) {
  if (island.theme === 'resource-snow') {
    const p = toLocal(island, x, z), cable = toLocal(island, SNOW_CABLE_FROM.x + .7, SNOW_CABLE_FROM.z);
    return Math.abs(p.x - cable.x) < 1.65 + margin && Math.abs(p.z - cable.z) < 1.45 + margin;
  }
  return island.theme === 'runway' && Math.abs(x - AIRPORT_AT.x - CARGO_APRON.x) < CARGO_APRON.width / 2 + margin
    && (Math.abs(z - AIRPORT_AT.z - CARGO_APRON.z) < CARGO_APRON.depth / 2 + margin
      || Math.abs(z - AIRPORT_AT.z - CARGO_APRON.z - CARGO_CONNECTOR.zOffset) < CARGO_CONNECTOR.depth / 2 + margin);
}

export function islandPlacementClear(island: Island, x: number, z: number, margin: number) {
  if (island.theme === 'factory') return factoryPlacementClear(island, x, z, margin);
  if (!islandPlacementSurface(island, x, z, margin) || movedTransportBlocks(island, x, z, margin)) return false;
  const p = toLocal(island, x, z);
  const box = (at: XZ, hx: number, hz: number) =>
    Math.abs(p.x - at.x) < hx + margin && Math.abs(p.z - at.z) < hz + margin;
  const circle = (at: XZ, r: number) => Math.hypot(p.x - at.x, p.z - at.z) < r + margin;
  const pad = (at: Footprint) => box(at, at.width / 2, at.depth / 2);

  switch (island.theme) {
    case 'farm':
      return creekDistance(p.x, p.z) >= .23 + margin
        && !FARM_BUILDINGS.some(f => box(f, f.hx, f.hz))
        && !box({ x: -2, z: -.2 }, .75, .45)
        && !nearWalk(p, farmWalk, .34 + margin)
        && !nearWalk(p, FARM_GARDEN_WALK, .29 + margin);
    case 'flower-islet':
      // Island-local placements survive manor expansion, so keep both bed layouts clear.
      return !box({ x: 0, z: 0 }, ISLET_BEDS.hx, ISLET_BEDS.hz)
        && !ISLET_BEDS_LV3.centers.some(([x, z]) => box({ x, z }, ISLET_BEDS_LV3.half, ISLET_BEDS_LV3.half))
        && !box({ x: 0, z: 0 }, 2, .17) && !box({ x: 0, z: 0 }, .17, 2);
    case 'garden-islet':
      return !Object.values(GARDEN_ISLET_PROPS).some(at => circle(at, at.r))
        && !box({ x: -.08, z: -1.85 }, .72, .22)
        && !nearWalk(p, GARDEN_ISLET_WALK, .46 + margin);
    case 'resource-beach': {
      const { logging, quarry, sand, port } = RESOURCE_PADS;
      const sandbank = ((p.x + .2) / (5.2 + margin)) ** 2 + ((p.z - 3.1) / (2.5 + margin)) ** 2 < 1;
      const hills = [[-1.2, -3, 2.64, 2.09], [1.5, -3, 2.4, 1.9], [0, -1.6, 1.56, 1.24]];
      return !box(logging, 1, 1.2) && !box(quarry, 1, 1.2) && !box(sand, 1, .95)
        && !box(port, 1.5, 1.65) && !sandbank && p.z < 3.1 - margin
        && !box({ x: -.5, z: -2.8 }, 4.6, 1.55)
        && !hills.some(([x, z, rx, rz]) => ((p.x - x) / (rx + margin)) ** 2 + ((p.z - z) / (rz + margin)) ** 2 < 1);
    }
    case 'resource-volcano':
      return !Object.entries(VOLCANO_PADS).some(([id, [x, z]]) =>
        id === 'volcano' ? circle({ x, z }, 4.85) : box({ x, z }, 2.1, id === 'airship' ? 2.6 : 2))
        && !box({ x: -1, z: 7.2 }, .75, .5) && !box({ x: 5, z: 4.2 }, .75, .5);
    case 'resource-snow':
      return !box(SNOW_PADS.mine, 1.8, 1.8) && !box(SNOW_PADS.station, 2.4, 2.25)
        && !box(SNOW_PADS.mountain, 5.35, 4.35);
    case 'resource-tropical':
      return !pad(TROPICAL_PADS.seed) && !pad(TROPICAL_PADS.herb) && !pad(TROPICAL_PADS.depot)
        && !box(TROPICAL_PADS.jungle, 2.9, 2.4) && p.z < 4.8 - margin;
    case 'lighthouse':
      return !box({ x: -1.4, z: .8 }, 1.15, 1.05) && !circle({ x: -2.4, z: -1.2 }, .75)
        && !circle({ x: 1, z: -.5 }, 1.25) && !box({ x: 2.75, z: 0 }, .7, .625);
    case 'rail-platform':
      return !box(toLocal(island, FACTORY_PLATFORM.x, FACTORY_PLATFORM.z), FACTORY_PLATFORM.halfWidth, FACTORY_PLATFORM.halfDepth)
        && ![FACTORY_PLATFORM.x - 2, FACTORY_PLATFORM.x + 2].some(x =>
          circle(toLocal(island, x, FACTORY_PLATFORM.z + .55), .22))
        && !railPlacementBlocked(x, z, .62 + margin);
    case 'runway':
      return !box({ x: 0, z: 0 }, 6, 2.3) && !box({ x: 0, z: 3 }, 6, .65)
        && (island.id === 'runway-1' || !circle({ x: 3.8, z: -3 }, .2))
        && !((island.id === 'runway-2' || island.id === 'runway-3') && box({ x: island.id === 'runway-2' ? 0 : -6.15, z: 5.7 }, 4.45, 1.95));
    default: return false;
  }
}
