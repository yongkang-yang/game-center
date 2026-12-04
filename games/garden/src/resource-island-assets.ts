import { ISLAND_DESIGN, WORLD_PLAN } from './islands.js';
// Stable BD-226 mounts. Populate URLs only after the separate GLB pipeline passes asset budgets.
// Level pieces are additive by default; a whole-level GLB can explicitly replace earlier pieces.
export interface ResourceAsset { file: string; url?: string; lodUrl?: string; replacesBase?: boolean }
export const RESOURCE_ASSETS: Record<string, ResourceAsset> = {
  base: { file: 'BD226_island_base.glb' }, mountain: { file: 'BD226_island_mountain.glb' },
  forest: { file: 'BD226_forest_decor.glb' }, cargo: { file: 'BD226_cargo_props.glb' },
  ...Object.fromEntries(['logging', 'quarry', 'sand', 'port', 'sailboat'].flatMap((id) => [1, 2, 3].map((level) =>
    [`${id}-${level}`, { file: `BD226_${id}_Lv${level}.glb` }]))),
};
export const BEACH_PORT_LV3_MODEL = 'beach/port-lv3';
/** Metres, Y-up, +Z forward, bottom-centred; pads remain level and separate from the mountain. */
export const RESOURCE_PADS = {
  logging: { x: -3.2, y: .08, z: -.3 }, quarry: { x: 2.6, y: .08, z: -.4 },
  sand: { x: -.8, y: .09, z: 3.3 }, port: { x: 3.1, y: .1, z: 4.1 },
  sailboat: { x: 3.8, y: .75, z: 6.3 },
} as const;
/** The sailboat pier on the industrial port's outer rim (WORLD_PLAN.beach.dock), world metres at deck level. */
export const PORT_SAILBOAT_PIER = { x: WORLD_PLAN.beach.dock.x, y: ISLAND_DESIGN.factory.at.y - .05, z: WORLD_PLAN.beach.dock.z };

const dx = PORT_SAILBOAT_PIER.x - ISLAND_DESIGN.factory.at.x, dz = PORT_SAILBOAT_PIER.z - ISLAND_DESIGN.factory.at.z;
const length = Math.hypot(dx, dz);
export const PORT_SAILBOAT_BERTH = { x: PORT_SAILBOAT_PIER.x + dx / length * 1.9 + dz / length * 1.65,
  y: PORT_SAILBOAT_PIER.y + .25, z: PORT_SAILBOAT_PIER.z + dz / length * 1.9 - dx / length * 1.65 };
