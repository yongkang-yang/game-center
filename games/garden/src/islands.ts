// The islands of the garden and the links between them. No renderer dependency: the browser and the API
// share it. Everything that sits on an island is stored as "island id + local x/z"; the main island `home`
// sits at the world origin without rotation, so its local coordinates are the world coordinates.
//
// Island poses and docks follow the built manor terrain tier. Saves keep island-local points and levels.
import { FACTORY_STATION_ISLET } from './rail-layout.js';
import { islandRadius } from './layout.js';

export type IslandId = string;
export type IslandTheme = 'home' | 'flower-islet' | 'garden-islet' | 'farm' | 'factory' | 'mine' | 'runway' | 'resource-beach' | 'resource-volcano' | 'resource-snow' | 'resource-tropical' | 'lighthouse' | 'rail-platform';
/** The manor (home and its satellites, close together) and the far-away industry district. */
export type Region = 'manor' | 'industry' | 'airport';
export interface Vec3 { x: number; y: number; z: number }
export interface Island {
  id: IslandId;
  theme: IslandTheme;
  region: Region;
  /** Completed expansion tier. */
  level: number;
  /** Main island's earned footprint, including land projects and legacy test terrain. */
  terrainLevel?: number;
  /** World position of the island's local origin (y is its grass level) and its turn about +Y. */
  at: Vec3;
  rot: number;
}
export type LinkKind = 'bridge' | 'rail';
/** A bridge or a rail line between two docks, given in each island's local coordinates. */
export interface Link { id: string; kind: LinkKind; a: { island: IslandId } & Vec3; b: { island: IslandId } & Vec3; sag: number; raisedLanding?: boolean; manorTerrainLevel?: number }
export interface IslandPoint { island: IslandId; x: number; z: number }

export const HOME: IslandId = 'home';
export const FLOWER_ISLET: IslandId = 'flower-islet';
export const FACTORY: IslandId = 'factory';
export const FARM: IslandId = 'farm';
/** Derived from progress (see `shownIslands`), so it is never written to a save. */
export const GARDEN_ISLET: IslandId = 'garden-islet';
export const RUNWAYS = ['runway-1', 'runway-2', 'runway-3'] as const;
/** The farm grows by projects: 1 the chicken coop, 2 the pig pen, 3 the cow barn. */
export const MAX_LEVEL: Record<IslandTheme, number> = { home: 3, 'flower-islet': 1, 'garden-islet': 1, farm: 3, factory: 3, mine: 1, runway: 1, 'resource-beach': 1, 'resource-volcano': 1, 'resource-snow': 1, 'resource-tropical': 1, lighthouse: 1, 'rail-platform': 1 };

/**
 * Planned anchors for islands that later work will add (BD-224 / BD-330 / BD-219), world metres.
 * The resource islands fan out from the industrial port so their routes never cross the main island or the
 * lighthouse; each docks at a platform on the port's rim. The airport's three east-west runway segments sit
 * north of the manor so aircraft takeoffs and landings stay visible from the main island; planes take off
 * heading east into open sky, and a sky bridge joins the west cargo end to the port's north dock.
 */
export const WORLD_PLAN = {
  beach: { x: -58, z: 2, dock: { x: -33.3, z: -6.8 } },       // flying sailboat → sailboat pier
  volcano: { x: -58, z: -40, dock: { x: -31.7, z: -13.7 } },  // lava airship → airship mooring
  ice: { x: -72, z: -14, dock: { x: -33.2, z: -11.5 } },      // cable car → west port cable-car station
  tropical: { x: -6, z: -62 },                                 // cargo plane → the airport
  airport: { x: 2, z: -36, segment: 12, cargoEnd: { x: -16, z: -36 }, dock: { x: -25.9, z: -15.6 } },
} as const;
/** Centre of the middle runway segment; segments sit WORLD_PLAN.airport.segment apart along x. */
export const AIRPORT_AT = { x: WORLD_PLAN.airport.x, y: -2.5, z: WORLD_PLAN.airport.z } as const;
export const RUNWAY_LENGTH = WORLD_PLAN.airport.segment;

/** The design: where each island sits. A save lists the ones that exist (see `normalizeIslands`). */
export const ISLAND_DESIGN: Record<IslandId, Omit<Island, 'level'>> = {
  /** The airport's three runway segments (BD-219), east-west at WORLD_PLAN.airport, west to east. */
  ...Object.fromEntries(RUNWAYS.map((id, index) => [id, { id, theme: 'runway' as const, region: 'airport' as const, at: { x: AIRPORT_AT.x + (index - 1) * RUNWAY_LENGTH, y: AIRPORT_AT.y, z: AIRPORT_AT.z }, rot: 0 }])),
  /** The first resource island (BD-226), at its layout D anchor (WORLD_PLAN.beach). */
  'resource-tropical': { id: 'resource-tropical', theme: 'resource-tropical', region: 'industry', at: { x: WORLD_PLAN.tropical.x, y: -.5, z: WORLD_PLAN.tropical.z }, rot: 0 },
  'resource-snow': { id: 'resource-snow', theme: 'resource-snow', region: 'industry', at: { x: WORLD_PLAN.ice.x, y: -.5, z: WORLD_PLAN.ice.z }, rot: 0 },
  'resource-volcano': { id: 'resource-volcano', theme: 'resource-volcano', region: 'industry', at: { x: WORLD_PLAN.volcano.x, y: -.5, z: WORLD_PLAN.volcano.z }, rot: 0 },
  'resource-beach': { id: 'resource-beach', theme: 'resource-beach', region: 'industry', at: { x: -58, y: -.5, z: 2 }, rot: 0 },
  /** The industrial port (layout D, BD-224 / BD-330): off the main island's left, in front of the lighthouse (clear of the cottage in the default view); the resource
   *  islands dock here and one railway runs to the main island's 南天门. */
  lighthouse: { id: 'lighthouse', theme: 'lighthouse', region: 'industry', at: { x: -34, y: -3, z: -30 }, rot: 0 },
  'factory-station': { id: 'factory-station', theme: 'rail-platform', region: 'industry', at: FACTORY_STATION_ISLET, rot: 0 },
  [FACTORY]: { id: FACTORY, theme: 'factory', region: 'industry', at: { x: -27, y: 0.4, z: -9 }, rot: 0 },
  [HOME]: { id: HOME, theme: 'home', region: 'manor', at: { x: 0, y: 0, z: 0 }, rot: 0 },
  [FLOWER_ISLET]: { id: FLOWER_ISLET, theme: 'flower-islet', region: 'manor', at: { x: 11.7, y: -0.75, z: 7.2 }, rot: 0 },
  /** Built through the expansion plan (BD-201 / BD-211); off the main island's back-right edge. */
  [FARM]: { id: FARM, theme: 'farm', region: 'manor', at: { x: 16.5, y: -0.6, z: -5.5 }, rot: 0 },
  /** The finished Lv3 manor's flower garden, beyond the Lv3 farm. */
  [GARDEN_ISLET]: { id: GARDEN_ISLET, theme: 'garden-islet', region: 'manor', at: { x: 28.1, y: -0.2, z: -14.3 }, rot: 0 },
};
/** The rope bridge off the main island's front-right edge, landing on the islet's north-west rim. */
export const LINKS: Link[] = [
  { id: 'home-islet', kind: 'bridge', a: { island: HOME, x: 6.85, y: -0.05, z: 3.55 }, b: { island: FLOWER_ISLET, x: -1.35, y: 0.03, z: -1.15 }, sag: 0.45 },
  { id: 'home-farm', kind: 'bridge', a: { island: HOME, x: 8.25, y: -0.05, z: -2.45 }, b: { island: FARM, x: -4.15, y: 0.03, z: 1.2 }, sag: 0.5 },
  { id: 'farm-garden', kind: 'bridge', a: { island: FARM, x: 4.2, y: 0.03, z: -0.45 }, b: { island: GARDEN_ISLET, x: -1.05, y: 0.03, z: 2.82 }, sag: 0.4 },
];

/** Keeps the farm end of the garden islet's bridge free of stones and bushes. */
export const nearGardenDock = (lx: number, lz: number, room = .75) => Math.hypot(lx - 4.2, lz + .45) < room;
/** Farm-local waypoints over the plank bridge and between the coop and the pen, to the garden islet's bridge. */
export const FARM_GARDEN_WALK = [[-2.6, .6], [-1.3, .3], [-.66, .3], [-.25, .22], [-.2, -.2], [.2, -.37], [.7, -.37], [1.4, -.37], [2.3, -.37], [3.2, -.37], [3.8, -.35], [3.75, .4]] as const;

export const defaultIslands = (): Island[] => [HOME, FLOWER_ISLET].map((id) => ({ ...ISLAND_DESIGN[id], at: { ...ISLAND_DESIGN[id].at }, level: 1 }));

/** Older saves have no island list: they get the main island and the little flower islet. Fills in new fields. */
export function normalizeIslands(list: Island[] | undefined): Island[] {
  const out = list ?? defaultIslands();
  for (const d of defaultIslands()) if (!out.some((i) => i.id === d.id)) out.push(d);
  for (const i of out) {
    const d = ISLAND_DESIGN[i.id];
    if (d) { i.theme = d.theme; i.region = d.region; i.at = { ...d.at }; i.rot = d.rot; } // poses follow the design
    i.level = Math.max(1, Math.min(MAX_LEVEL[i.theme] ?? 1, Math.floor(i.level || 1)));
  }
  return out;
}

type IslandPose = Pick<Island, 'at' | 'rot'>;

/** Move the satellites outward with the expanding lawn while keeping their own local layout. */
export function manorIslandPose(id: IslandId, terrainLevel = 1): IslandPose {
  const base = ISLAND_DESIGN[id] ?? ISLAND_DESIGN[HOME];
  if (terrainLevel < 2 || (id !== FLOWER_ISLET && id !== FARM)) return base;
  // The Lv3 flower islet is also wider, so it moves out far enough to keep its bridge a bridge.
  const gap = (terrainLevel - 1) * (id === FLOWER_ISLET ? 2.25 : 2.6) + (id === FLOWER_ISLET && terrainLevel >= 3 ? 1.8 : 0);
  const { x, y, z } = base.at, length = Math.hypot(x, z);
  return { at: { x: x + x * gap / length, y, z: z + z * gap / length }, rot: base.rot };
}

const pose = (island: IslandId | IslandPose) => typeof island === 'string' ? manorIslandPose(island) : island;
/** Island-local → world. */
export function toWorld(island: IslandId | IslandPose, x: number, z: number) {
  const p = pose(island), c = Math.cos(p.rot), s = Math.sin(p.rot);
  return { x: p.at.x + x * c + z * s, y: p.at.y, z: p.at.z - x * s + z * c };
}
/** World → island-local. */
export function toLocal(island: IslandId | IslandPose, x: number, z: number) {
  const p = pose(island), c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.at.x, dz = z - p.at.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export const pointWorld = (p: IslandPoint, terrainLevel = 1) => toWorld(manorIslandPose(p.island, terrainLevel), p.x, p.z);
export const worldVec = (island: IslandId | IslandPose, v: Vec3) => { const w = toWorld(island, v.x, v.z); return { x: w.x, y: w.y + v.y, z: w.z }; };

/** Add an outer ring without transforming anything inside the old outline. */
export function homeOutline(level = 1) {
  const ring = Math.min(2, Math.max(0, level - 1)) * 1.5;
  return ring === 0 ? islandRadius : (a: number) => islandRadius(a) + ring;
}
/** Ease the final grass lip back at the existing mainland bridgeheads. */
export const manorGrassOutline = (angle: number) => {
  const original = homeOutline(3)(angle);
  const walkable = 1 / Math.hypot(Math.cos(angle) / 11.2, Math.sin(angle) / 10);
  let radius = original;
  for (const bridge of LINKS.filter(link => link.kind === 'bridge' && link.a.island === HOME)) {
    const heading = Math.atan2(bridge.a.z, bridge.a.x);
    const delta = Math.abs(Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading)));
    const t = Math.max(0, 1 - delta / .25);
    radius = Math.min(radius, original - t * t * Math.max(0, original - walkable - .04));
  }
  return radius;
};

/** The flower islet's outline (island-local, around its four beds). */
export const isletOutline = (a: number) => 1.95 + 0.12 * Math.sin(a * 3 + 1) + 0.25 * Math.abs(Math.cos(a));
/** The final land expansion widens the islet, making room for every flower bed. */
export const isletScale = (terrainLevel = 1) => terrainLevel >= 3 ? 1.7 : 1;
/** The islet's own tree and bush step out to the wider rim, clear of the larger beds and the bridge. */
const ISLET_RIM_SCENERY: Record<string, { x: number; z: number }> = {
  'native-tree:islet': { x: 3.12, z: -1.02 }, 'islet-bush': { x: -3.02, z: 1.2 },
};
export function isletSceneryPoint(id: string, lx: number, lz: number, terrainLevel = 1) {
  const k = isletScale(terrainLevel);
  return k === 1 ? { x: lx, z: lz } : ISLET_RIM_SCENERY[id] ?? { x: lx * k, z: lz * k };
}
export const GARDEN_R = 3;
export const gardenIsletOutline = (a: number) => GARDEN_R + .32 + .16 * Math.sin(a * 3 + .4) + .1 * Math.cos(a * 5);
/** What stands on the garden islet (island-local circles), shared by its scene and the dog's navigation. */
export const GARDEN_ISLET_PROPS = {
  sakura: { x: 1.75, z: -1.2, r: .45 }, tree: { x: -2.05, z: -1.1, r: .3 },
  archLeft: { x: -.78, z: -1.85, r: .18 }, archRight: { x: .62, z: -1.85, r: .18 },
  bench: { x: 1.85, z: .15, r: .5 }, lantern: { x: -1.95, z: .55, r: .2 },
} as const;

/** Rough size of an island for framing the camera and picking: centre (world) and radius. */
export function islandDisc(i: Pick<Island, 'id' | 'theme' | 'level' | 'terrainLevel'> & Partial<IslandPose>) {
  const at = i.at ?? pose(i.id).at;
  const r = i.theme === 'home' ? 9.6 + 1.5 * ((i.terrainLevel ?? i.level) - 1) : i.theme === 'flower-islet' ? 2.3 * isletScale(i.terrainLevel) : i.theme === 'garden-islet' ? GARDEN_R + .4 : i.theme === 'farm' ? FARM_R + 0.5 : i.theme === 'factory' ? factoryRadius(i.level) + .4 : i.theme === 'runway' ? 7 : i.theme === 'resource-volcano' ? 14 : i.theme === 'resource-snow' ? 11 : i.theme === 'resource-tropical' ? 7 : 6;
  return { x: at.x, y: at.y, z: at.z, r };
}

// ---------- where the dog can stand on each island (island-local) ----------
/** The islet's grass: a disc inside its rocky rim around the block of four beds. */
export const ISLET_R = 1.7, ISLET_BEDS = { hx: 0.93, hz: 0.89 };
/** Finished Lv3: four raised beds with a cross path. `half` is each bed's half width, border included. */
export const ISLET_BEDS_LV3 = { centers: [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]], half: .9, hx: 2, hz: 2, gap: .96 } as const;
/** Radius of the factory island's grass, shared with its scene and camera framing. */
export const FACTORY_R = 6.3;
export const factoryRadius = (level: number) => level >= 2 ? 7.6 : FACTORY_R;
export function factoryGrassRadius(angle: number, level = 1) {
  return level >= 2 ? 7.8 + .2 * Math.sin(angle * 3)
    : FACTORY_R + .22 * Math.sin(angle * 3 + .8) + .14 * Math.sin(angle * 5);
}

export function factoryGrassContains(island: Island, x: number, z: number, margin = 0) {
  const local = toLocal(island, x, z);
  // Match the rendered cap's seeded rim variation conservatively when reserving object space.
  return Math.hypot(local.x, local.z) + margin < .96 * factoryGrassRadius(Math.atan2(local.z, local.x), island.level);
}

/** The farm island's grass radius (its outline wobbles a little outside this). */
export const FARM_R = 4.6;
export const farmOutline = (a: number) => FARM_R + 0.22 * Math.sin(a * 3 + 0.7) + 0.14 * Math.sin(a * 5 + 2);
type GroundIsland = Pick<Island, 'id' | 'theme' | 'level' | 'terrainLevel'> & Partial<IslandPose>;
type XZ = { x: number; z: number };

function walkableRadii(island: GroundIsland): [number, number] | null {
  if (island.theme === 'home') {
    const ring = 1.5 * ((island.terrainLevel ?? island.level) - 1);
    return [8.2 + ring, 7 + ring];
  }
  if (island.theme === 'flower-islet') { const r = isletScale(island.terrainLevel) > 1 ? 3 : ISLET_R; return [r, r]; }
  if (island.theme === 'garden-islet') return [GARDEN_R - .2, GARDEN_R - .2];
  if (island.theme === 'farm') return [FARM_R - 0.35, FARM_R - 0.35];
  return null;
}

/** Inside the island's walkable outline (ignoring what stands on it). Convex shapes let segments skip sampling. */
export function insideIsland(island: GroundIsland, x: number, z: number) {
  const radii = walkableRadii(island);
  if (!radii) return false;
  const l = toLocal(island.at && island.rot !== undefined ? { at: island.at, rot: island.rot } : island.id, x, z);
  return island.theme === 'home' ? (l.x / radii[0]) ** 2 + (l.z / radii[1]) ** 2 <= 1 : Math.hypot(l.x, l.z) < radii[0];
}

/** Portion of the line a + t(b − a) on the island's walkable ellipse. */
export function islandWalkableSpan(island: GroundIsland, a: XZ, b: XZ): [number, number] | null {
  const radii = walkableRadii(island);
  if (!radii) return null;
  const [rx, rz] = radii;
  const localPose = island.at && island.rot !== undefined ? { at: island.at, rot: island.rot } : island.id;
  const start = toLocal(localPose, a.x, a.z), end = toLocal(localPose, b.x, b.z);
  const x = start.x / rx, z = start.z / rz;
  const dx = (end.x - start.x) / rx, dz = (end.z - start.z) / rz;
  const lengthSquared = dx * dx + dz * dz;
  if (!lengthSquared) return insideIsland(island, a.x, a.z) ? [0, 1] : null;
  const middle = -(x * dx + z * dz) / lengthSquared;
  const gap = 1 - (x + middle * dx) ** 2 - (z + middle * dz) ** 2;
  if (gap <= 0) return null;
  const halfSpan = Math.sqrt(gap / lengthSquared);
  return [middle - halfSpan, middle + halfSpan];
}
/** The island a world point stands on, if any. */
export const islandAt = (islands: Island[], x: number, z: number) => islands.find((i) => insideIsland(i, x, z)) ?? null;

// ---------- links ----------
export const linkEnds = (l: Link) => ({
  a: worldVec(manorIslandPose(l.a.island, l.manorTerrainLevel), l.a),
  b: worldVec(manorIslandPose(l.b.island, l.manorTerrainLevel), l.b),
});
/** Where a world point is along a link: t 0..1 from a to b, signed offset and distance from its centre line. */
export function alongLink(l: Link, x: number, z: number) {
  const { a, b } = linkEnds(l);
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  const t = ((x - a.x) * dx + (z - a.z) * dz) / len2;
  const side = (dx * (z - a.z) - dz * (x - a.x)) / Math.sqrt(len2);
  return { t, side, d: Math.abs(side) };
}
/** Deck height at t (a bridge sags in the middle). */
export function linkDeckY(l: Link, t: number) {
  const { a, b } = linkEnds(l);
  const progress = l.raisedLanding ? t * t : t;
  const sag = l.raisedLanding ? l.sag * t : l.sag;
  return a.y + (b.y - a.y) * progress - Math.sin(t * Math.PI) * sag;
}
/** Evenly spaced points along a link's centre line (waypoints for the dog or a train). */
export const BRIDGE_LANDING_LENGTH = .85;
export const BRIDGE_BOARD_HEIGHT = .10;

export function bridgeLanding(link: Link) {
  const { a, b } = linkEnds(link);
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: a.x - (b.x - a.x) * BRIDGE_LANDING_LENGTH / length, z: a.z - (b.z - a.z) * BRIDGE_LANDING_LENGTH / length, length };
}

export function linkPath(l: Link, steps = 10) {
  const { a, b } = linkEnds(l);
  return Array.from({ length: steps + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / steps, z: a.z + (b.z - a.z) * i / steps }));
}
/** Links between islands that exist; the dog only walks bridges, trains only run on rails. */
export const linksFor = (islands: Island[], kind: LinkKind) => LINKS.filter((l) => l.kind === kind && islands.some((i) => i.id === l.a.island) && islands.some((i) => i.id === l.b.island)).map(l => {
  const level = islands.find(i => i.id === HOME);
  const manorTerrainLevel = level?.terrainLevel ?? level?.level ?? 1;
  const ring = Math.max(0, manorTerrainLevel - 1) * 1.5;
  if (!ring) return l;
  if (l.a.island !== HOME) return { ...l, manorTerrainLevel };
  const k = l.b.island === FLOWER_ISLET ? isletScale(manorTerrainLevel) : 1;
  const b = k === 1 ? l.b : { ...l.b, x: l.b.x * k, z: l.b.z * k };
  const len = Math.hypot(l.a.x, l.a.z);
  const a = { ...l.a, x: l.a.x + l.a.x / len * ring, z: l.a.z + l.a.z / len * ring };
  if (kind === 'bridge' && ring === 3) {
    // Keep the first Lv3 boards above the grassy lip and the longer span gently bowed.
    const heading = Math.atan2(a.z, a.x);
    const radius = Math.min(len + ring, manorGrassOutline(heading) + .06);
    return { ...l, b, a: { ...a, x: Math.cos(heading) * radius, z: Math.sin(heading) * radius, y: .19 }, sag: l.sag * .7, raisedLanding: true, manorTerrainLevel };
  }
  return { ...l, a, b, manorTerrainLevel };
});
/** Islands reachable from `from` over links of one kind (breadth first, including `from`). */
export function reachable(islands: Island[], from: IslandId, kind: LinkKind) {
  const seen = new Set([from]), queue = [from], links = linksFor(islands, kind);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const l of links) for (const [x, y] of [[l.a.island, l.b.island], [l.b.island, l.a.island]]) if (x === cur && !seen.has(y)) { seen.add(y); queue.push(y); }
  }
  return [...seen];
}
