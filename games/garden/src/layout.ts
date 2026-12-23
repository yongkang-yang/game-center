// Shared coordinates for scenery, placement rules and pet navigation. No renderer dependency.
import { WIDE_CRAFTS } from './craft-recipes.js';
/** Decorations with a wide footprint (bench, swing and the two walk-through arches): other things keep
 *  0.85 from them instead of the small-decor default. */
export const wideDecor = (kind?: string) => kind === 'bench' || kind === 'swing' || kind === 'arch' || kind === 'rainbow_arch' || (kind !== undefined && WIDE_CRAFTS.has(kind));

export const COTTAGE_AT = { x: -5.6, z: -3.3, rot: 0.1, halfW: 1.92, back: -1.55, front: 3.05 };
// The upgraded eaves remain inside the original decoration exclusion margin.
export const COTTAGE_UPGRADE_WIDTH_SCALE = 1.14;
export const COTTAGE_UPGRADE_FOOTPRINT = { ...COTTAGE_AT, halfW: 2.21 };
export function cottagePoint(lx: number, lz: number): [number, number] {
  const c = Math.cos(COTTAGE_AT.rot), s = Math.sin(COTTAGE_AT.rot);
  return [COTTAGE_AT.x + lx * c + lz * s, COTTAGE_AT.z - lx * s + lz * c];
}
export const COTTAGE_WIDE_LEFT_SCALE = 1.96;
export const COTTAGE_WIDE_FOOTPRINT = { ...COTTAGE_UPGRADE_FOOTPRINT, left: 3.85 };
type CottageFootprint = typeof COTTAGE_AT & { left?: number };
function cottageLocal(x: number, z: number, footprint: CottageFootprint) {
  const dx = x - footprint.x, dz = z - footprint.z, c = Math.cos(footprint.rot), s = Math.sin(footprint.rot);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export function inCottage(x: number, z: number, margin = 0, footprint: CottageFootprint = COTTAGE_AT) {
  const local = cottageLocal(x, z, footprint);
  return local.x > -(footprint.left ?? footprint.halfW) - margin && local.x < footprint.halfW + margin
    && local.z > footprint.back - margin && local.z < footprint.front + margin;
}

/** The finished Lv3 cottage stands a little further from the railway. */
export const COTTAGE_LV3_SHIFT = { x: 1.55, z: -.55 };
const NO_SHIFT = { x: 0, z: 0 };

interface YardPoint { x: number; z: number; island?: string }
export interface CottageYard {
  decor?: readonly (YardPoint & { kind?: string })[];
  trees?: readonly YardPoint[];
  pet?: { bed?: YardPoint | null } | null;
  expansion?: { built: readonly { project: string }[] };
}

const onHome = (p: YardPoint) => !p.island || p.island === 'home';
export const lv3Finished = (g: Pick<CottageYard, 'expansion'>) =>
  ['home_final_land', 'home_landscape'].every(id => g.expansion?.built.some(b => b.project === id));

/**
 * How far the cottage, its porch and the pet's things have moved. Saved objects never move: the house keeps its
 * old place until the new one is free. Margins stay within the placement rules, so a legal placement beside
 * the moved cottage can never send it back.
 */
export function cottageShift(g: CottageYard): { x: number; z: number } {
  if (!lv3Finished(g)) return NO_SHIFT;
  const { x: dx, z: dz } = COTTAGE_LV3_SHIFT;
  const spots: [number, number, number][] = [[...cottagePoint(-.72, 1.98), .85]];
  if (g.pet) {
    spots.push([...cottagePoint(-2.15, 3), .7]);
    if (!g.pet.bed) spots.push([...cottagePoint(-1.4, 3.55), .95]);
  }
  const blocked = (p: YardPoint) => onHome(p) && (inCottage(p.x - dx, p.z - dz, .28, COTTAGE_UPGRADE_FOOTPRINT)
    || spots.some(([x, z, r]) => Math.hypot(p.x - dx - x, p.z - dz - z) < r));
  const bed = g.pet?.bed;
  return (g.decor ?? []).some(blocked) || (g.trees ?? []).some(blocked)
    || (bed && onHome(bed) && inCottage(bed.x - dx, bed.z - dz, .28, COTTAGE_UPGRADE_FOOTPRINT)) ? NO_SHIFT : COTTAGE_LV3_SHIFT;
}

/** The wing test, in the unshifted frame: subtract `cottageShift` from world points first. */
export function overlapsCottageWing(x: number, z: number, radius: number) {
  return cottageLocal(x, z, COTTAGE_AT).x < -COTTAGE_UPGRADE_FOOTPRINT.halfW + radius
    && inCottage(x, z, radius, COTTAGE_WIDE_FOOTPRINT);
}

/** Older gardens keep the compact exterior until the western wing has room. */
export function cottageCanWiden(g: CottageYard) {
  const shift = cottageShift(g);
  const overlaps = (p: YardPoint, radius: number) => onHome(p) && overlapsCottageWing(p.x - shift.x, p.z - shift.z, radius);
  return !(g.decor ?? []).some(o => overlaps(o, wideDecor(o.kind) ? .85 : .55))
    && !(g.trees ?? []).some(o => overlaps(o, .75))
    && !(g.pet?.bed && overlaps(g.pet.bed, .5));
}

// Keep the existing island outline exactly, including its seeded bumps.
let seed = 2026;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const bumps = Array.from({ length: 5 }, () => [random() * Math.PI * 2, 0.04 + random() * 0.06, 2 + Math.floor(random() * 4)]);
export function islandRadius(a: number) {
  let k = 1;
  for (const [phase, amp, freq] of bumps) k += amp * Math.sin(a * freq + phase);
  return k * Math.hypot(9.2 * Math.cos(a), 8 * Math.sin(a));
}
