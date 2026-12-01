// Shared coordinates for scenery, placement rules and pet navigation. No renderer dependency.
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

interface YardPoint { x: number; z: number; island?: string }
export interface CottageYard {
  decor?: readonly (YardPoint & { kind?: string })[];
  trees?: readonly YardPoint[];
  pet?: { bed?: YardPoint | null } | null;
}

export function overlapsCottageWing(x: number, z: number, radius: number) {
  return cottageLocal(x, z, COTTAGE_AT).x < -COTTAGE_UPGRADE_FOOTPRINT.halfW + radius
    && inCottage(x, z, radius, COTTAGE_WIDE_FOOTPRINT);
}

/** Older gardens keep the compact exterior until the western wing has room. */
export function cottageCanWiden(g: CottageYard) {
  const overlaps = (p: YardPoint, radius: number) => (!p.island || p.island === 'home') && overlapsCottageWing(p.x, p.z, radius);
  return !(g.decor ?? []).some(o => overlaps(o, ['bench', 'swing', 'arch'].includes(o.kind ?? '') ? .85 : .55))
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
