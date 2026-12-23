import { cottagePoint, inCottage, islandRadius } from './layout.js';
import { HOME, FARM, FACTORY, FLOWER_ISLET, nearGardenDock, ISLAND_DESIGN, isletSceneryPoint, manorIslandPose, toLocal, toWorld, homeOutline, type IslandId } from './islands.js';
import { ISLAND_SCENERY } from './island-scenery.js';
import { inPond, pondCenter, pondPoint, type PondShape } from './home-expansion.js';

export type LandscapeKind = 'flower' | 'shrub' | 'grass' | 'stone' | 'tree' | 'mushroom';
export const LANDSCAPE_VERSION = 1;
export interface LandscapeItem {
  /** `island` with `lx`/`lz` local to it; `x`/`z` are the same point in world space (kept exactly as saved v1). */
  id: string; kind: LandscapeKind; name: string; island: IslandId; lx: number; lz: number; x: number; z: number;
  size: number; radius: number; reward: number; seed: number;
  y?: number;
  minHomeLevel?: number;
  spot?: 'rock' | 'tree' | 'bush' | 'pondstone' | 'islet';
}
export const GRASS_PATCH_SIZE = 1.5;
export const grassPatchId = (x: number, z: number) => `grass:${Math.floor(x / GRASS_PATCH_SIZE)}:${Math.floor(z / GRASS_PATCH_SIZE)}`;
// Saved v1 object IDs and seeds depend on this original exclusion footprint.
// The expanded house still fits its 0.4-unit buffer; navigation uses the current layout.
const COTTAGE_V1 = {x:-5.6,z:-3.3,rot:.1,halfW:1.72,back:-1.3,front:3.05};

/** Only scenery outside functional structures is scattered / selectable here. */
export function landscapeBlocked(x: number, z: number) {
  if (Math.abs(x) < 3.51 && Math.abs(z - 0.7) < 3.51 || inCottage(x, z, 0.4,COTTAGE_V1)) return true;
  if (((x + 4.7) / 2.3) ** 2 + ((z - 3.7) / 1.9) ** 2 < 1) return true;
  const points: [number, number, number][] = [
    [5.2, -3.5, 1.2], [6.6, -1.2, 0.9], [2.4, -5.4, 1.1], [-7.6, 3.5, 0.9],
    [6.9, 3.6, 1.2], [-6.9, 1.7, 0.9], [4.4, 2.9, 0.55], [1.15, 4.55, 0.35],
    [...cottagePoint(-1.4, 3.55), 0.8], [...cottagePoint(-2.15, 3), 0.6],
    [...cottagePoint(1.25, 3.4), 0.6], [...cottagePoint(-2.35, 0.8), 0.55], [...cottagePoint(2.25, -0.4), 0.55],
  ];
  return points.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r);
}

export const LANDSCAPE_GRASS_COUNT = 5000;
/** Renderer-independent layout lets the server know which grass patches really exist. */
export function grassBlades(R: (a: number) => number, blocked: (x: number, z: number) => boolean, count: number, seed = 7) {
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const uniform = (a: number, b: number) => a + (b - a) * random();
  const blades: { x: number; y: number; z: number; width: number; height: number; depth: number; angle: number; color: number; shade: number }[] = [];
  for (let tries = 0; blades.length < count && tries < count * 4; tries++) {
    const a = random() * Math.PI * 2, f = Math.sqrt(random()) * 0.9, rad = R(a) * f;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (blocked(x, z)) continue;
    const clump = 1 + Math.floor(random() * 3);
    for (let k = 0; k < clump && blades.length < count; k++) {
      const bx = x + uniform(-0.08, 0.08), bz = z + uniform(-0.08, 0.08);
      const height = uniform(0.11, 0.24) * (1 - f * 0.25), angle = uniform(0, Math.PI * 2);
      const width = uniform(0.05, 0.075), depth = uniform(0.05, 0.075), color = random(), shade = uniform(0.92, 1.08);
      blades.push({ x: bx, y: 0.012 - f * 0.012, z: bz, height, angle, width, depth, color, shade });
    }
  }
  return blades;
}

/** Persisted v1 catalogue: preserve its seeded sequence; append future objects separately (see docs/garden-landscape-events.md). */
function buildLandscape(): readonly LandscapeItem[] {
  let seed = 20261015;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const items: LandscapeItem[] = [];
  const add = (item: Omit<LandscapeItem, 'seed' | 'island' | 'lx' | 'lz'> & { island?: IslandId }) => {
    const island = item.island ?? HOME, l = toLocal(island, item.x, item.z);
    items.push({ ...item, island, lx: island === HOME ? item.x : l.x, lz: island === HOME ? item.z : l.z, seed: Math.floor(random() * 0x7fffffff) });
  };
  add({ id: 'native-tree:large', kind: 'tree', name: '原来的大树', x: 5.2, z: -3.5, size: 1.1, radius: 1.1, reward: 25, spot: 'tree' });
  add({ id: 'native-tree:small', kind: 'tree', name: '原来的小树', x: 6.6, z: -1.2, size: 0.72, radius: 0.8, reward: 18 });
  add({ id: 'native-rock:large', kind: 'stone', name: '大石头', x: 2.4, z: -5.4, size: 0.95, radius: 0.95, reward: 12, spot: 'rock' });
  add({ id: 'native-rock:small', kind: 'stone', name: '石头', x: 2, z: -5, size: 0.42, radius: 0.42, reward: 6 });
  add({ id: 'native-bush', kind: 'shrub', name: '大灌木丛', x: -7.6, z: 3.5, size: 1.8, radius: 0.9, reward: 10, spot: 'bush' });
  add({ island: FLOWER_ISLET, id: 'native-tree:islet', kind: 'tree', name: '小岛原来的树', x: 12.6, z: 6.1, y: -0.75, size: 0.55, radius: 0.6, reward: 15, spot: 'islet' });
  add({ island: FLOWER_ISLET, id: 'islet-bush', kind: 'shrub', name: '小岛草丛', x: 10.5, z: 6.5, y: -0.75, size: 1, radius: 0.5, reward: 5 });
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    add({ id: `pond-stone:${i}`, kind: 'stone', name: '池塘边的石头', x: -4.7 + Math.cos(a) * 1.67, z: 3.7 + Math.sin(a) * 1.32, y: 0.1, size: 0.3, radius: 0.3, reward: 3, ...(i === 5 ? { spot: 'pondstone' as const } : {}) });
  }
  for (let i = 0; i < 4; i++) add({ id: `path-stone:${i}`, kind: 'stone', name: '路上的石头', x: 0, z: 4.41 + i * 0.8, size: 0.3, radius: 0.3, reward: 2 });
  for (const [i, [lx, lz]] of [[0.2, 3.5], [0.5, 4.2], [1.2, 4.7]].entries()) {
    const [x, z] = cottagePoint(lx, lz);
    add({ id: `cottage-stone:${i}`, kind: 'stone', name: '门前的石头', x, z, size: 0.3, radius: 0.3, reward: 2 });
  }
  for (let i = 0; i < 120; i++) {
    const x = (random() - 0.5) * 5.62, z = 0.7 + (random() - 0.5) * 5.62;
    const nearBed = Array.from({ length: 16 }, (_, k) => [((k % 4) - 1.5) * 1.23, 0.7 + (Math.floor(k / 4) - 1.5) * 1.23])
      .some(([px, pz]) => Math.abs(x - px) < 0.66 && Math.abs(z - pz) < 0.66);
    if (!nearBed) add({ id: `bed-tuft:${i}`, kind: 'shrub', name: '小杂草', x, z, size: 0.35, radius: 0.15, reward: 1 });
  }
  for (const [i, [x, z, size]] of [[5.95, -2.75, 0.14], [6.15, -2.9, 0.1], [4.55, -4.2, 0.12], [-3.4, 5.3, 0.11], [-7.2, -1.3, 0.12]].entries()) {
    add({ id: `mushroom:${i}`, kind: 'mushroom', name: '野蘑菇', x, z, size, radius: size, reward: 1 });
  }
  for (let i = 0; i < 95; i++) {
    const a = random() * Math.PI * 2, r = islandRadius(a) * (0.92 + random() * 0.07), size = 0.12 + random() * 0.23;
    add({ id: `rim-stone:${i}`, kind: 'stone', name: size > 0.25 ? '大些的碎石' : '小碎石', x: Math.cos(a) * r, z: Math.sin(a) * r, size, radius: size, reward: size > 0.25 ? 3 : 2 });
  }
  for (let i = 0; i < 190; i++) {
    const a = random() * Math.PI * 2, r = islandRadius(a) * (0.35 + random() * 0.55), x = r * Math.cos(a), z = r * Math.sin(a);
    if (landscapeBlocked(x, z)) continue;
    const shrub = random() < 0.38, size = shrub ? 0.7 + random() * 0.4 : 0.85 + random() * 0.3;
    add({ id: `wild:${i}`, kind: shrub ? 'shrub' : 'flower', name: shrub ? '小草丛' : '野花', x, z, size, radius: shrub ? 0.3 * size : 0.15, reward: shrub ? 3 : 1 });
  }
  // Patches come from the exact same blade layout as the renderer, including thin edge fragments.
  for (const id of new Set(grassBlades(islandRadius, landscapeBlocked, LANDSCAPE_GRASS_COUNT).map((blade) => grassPatchId(blade.x, blade.z)))) {
    const [, ix, iz] = id.split(':');
    const x = (Number(ix) + 0.5) * GRASS_PATCH_SIZE, z = (Number(iz) + 0.5) * GRASS_PATCH_SIZE;
    add({ id, kind: 'grass', name: '一片草坪', x, z, size: GRASS_PATCH_SIZE, radius: GRASS_PATCH_SIZE / 2, reward: 4 });
  }
  // ---- appended after v1 (its seeded order above is untouched) ----
  // Satellite islands: wild flowers, tufts, stones, mushrooms and their trees, tidy-able once the island exists.
  // Island-local positions come from island-scenery.ts; world x/z follow the island's designed pose.
  let seed2 = 20261018;
  const random2 = () => { seed2 = (Math.imul(seed2, 1664525) + 1013904223) >>> 0; return seed2 / 4294967296; };
  for (const row of ISLAND_SCENERY) {
    const w = toWorld(row.island, row.lx, row.lz), y = ISLAND_DESIGN[row.island]?.at.y ?? 0;
    items.push({ id: row.id, kind: row.kind, name: row.name, island: row.island, lx: row.lx, lz: row.lz, x: w.x, z: w.z,
      y: y + (row.kind === 'stone' ? 0.04 : 0),
      // the farm's two trees are drawn as orchard trees, so they no longer hide the yard behind them
      size: row.id.startsWith('farm-tree:') ? row.size * .56 : row.size, radius: row.radius, reward: row.reward, seed: Math.floor(random2() * 0x7fffffff) });
  }
  // Append Lv2 scenery with its own seed and IDs: v1 coordinates, seeds and cleared IDs never change.
  let ringSeed = 212;
  const ringRandom = () => { ringSeed = (Math.imul(ringSeed, 1664525) + 1013904223) >>> 0; return ringSeed / 4294967296; };
  const reserved = [[-1, -7.7], [8.4, 2], [2, 7.4]];
  for (let k = 0; k < 120; k++) {
    const a = ringRandom() * Math.PI * 2, rad = homeOutline(1)(a) + .35 + ringRandom() * .8;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (x < -8 && z > -5.4 && z < -2.4) continue; // existing railway and gate clearance
    if (reserved.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.3)) continue;
    if (Math.hypot(x - 7.9, z - 4.2) < 1 || Math.hypot(x - 9.7, z + 2.9) < 1) continue;
    const kind = k % 7 === 0 ? 'stone' : k % 3 === 0 ? 'shrub' : 'flower';
    const size = kind === 'stone' ? .18 + ringRandom() * .16 : .65 + ringRandom() * .25;
    items.push({ id: `home-lv2:${k}`, island: HOME, minHomeLevel: 2, x, z, lx: x, lz: z, kind,
      name: kind === 'stone' ? '外圈碎石' : kind === 'shrub' ? '外圈小草丛' : '外圈野花',
      size, radius: kind === 'stone' ? size : .2, reward: kind === 'stone' ? 2 : 1, seed: Math.floor(ringRandom() * 0x7fffffff) });
  }
  return Object.freeze(items.map((item) => Object.freeze(item)));
}
export const LANDSCAPE = buildLandscape();
const byId = new Map(LANDSCAPE.map((item) => [item.id, item]));
export const landscapeItem = (id: string) => byId.get(id);
export const LANDSCAPE_SPOTS = new Map(LANDSCAPE.filter((item) => item.spot).map((item) => [item.spot!, item.id]));

/** Removable scenery follows its island or pond bank as the manor grows. */
export function landscapePosition(item: LandscapeItem, pondLevel: PondShape, terrainLevel = 1) {
  if (item.island !== HOME && terrainLevel > 1) {
    const l = item.island === FLOWER_ISLET ? isletSceneryPoint(item.id, item.lx, item.lz, terrainLevel) : { x: item.lx, z: item.lz };
    return toWorld(manorIslandPose(item.island, terrainLevel), l.x, l.z);
  }
  const center = pondCenter(pondLevel);
  if (item.id === 'native-bush' && inPond(item.x, item.z, pondLevel, item.radius * .5)) {
    const angle = Math.atan2(item.z - center.z, item.x - center.x);
    let bank = pondPoint(pondLevel, angle, .48);
    // the full basin's waterfall stands on this stretch of bank, so the bush steps round it
    if (inPond(center.x + bank.x, center.z + bank.z, pondLevel, item.radius * .3)) bank = pondPoint(pondLevel, -1.65, .48);
    return { x: center.x + bank.x, z: center.z + bank.z };
  }
  if (!item.id.startsWith('pond-stone:')) return item;
  const rim = pondPoint(pondLevel, Number(item.id.slice('pond-stone:'.length)) * Math.PI / 8, .12);
  return { x: center.x + rim.x, z: center.z + rim.z };
}

/** Earth plots reserved beside the Lv2 garden. */
export const LV2_RESERVED = [
  { x: 5.8, z: .4, w: 2.6, d: 2.2, rot: -.07 },
  { x: 4.5, z: 5.05, w: 2.8, d: 2.1, rot: .05 },
] as const;

/**
 * Scenery the expanded lawn no longer draws. It cannot be tapped, so the rules must not ask anyone to clear it
 * and the dog must not walk around it. Saved IDs stay untouched.
 */
export function sceneryThinned(item: LandscapeItem, terrainLevel: number, finished = false) {
  // The working islands have planted borders now: a few loose flowers and field stones stay out on their lawns.
  if (item.island === FARM || item.island === FACTORY) {
    if (item.island === FARM && finished && nearGardenDock(item.lx, item.lz)) return true;
    return item.kind === 'shrub' || item.kind === 'flower' && item.seed % 3 > 0 || item.kind === 'stone' && item.seed % 5 > 1;
  }
  if (item.island !== HOME || item.spot || terrainLevel < 2) return false;
  // Nothing grows on the reserved earth, whatever its kind.
  if (terrainLevel === 2 && ['stone', 'shrub', 'flower'].includes(item.kind)
    && LV2_RESERVED.some(p => Math.abs(item.x - p.x) < p.w / 2 + .3 && Math.abs(item.z - p.z) < p.d / 2 + .3)) return true;
  if (item.id.startsWith('rim-stone:')) return item.seed % 10 < 6;
  if (item.id.startsWith('wild:') && item.kind === 'shrub') return item.seed % 10 < 5;
  if (item.id.startsWith('home-lv2:') && (item.kind === 'stone' || item.kind === 'shrub')) return item.seed % 10 < 6;
  // Weeds between the old beds go with the beds.
  return item.id.startsWith('bed-tuft:') && finished;
}
