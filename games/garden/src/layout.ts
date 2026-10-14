// Shared coordinates for scenery, placement rules and pet navigation. No renderer dependency.
export const COTTAGE_AT = { x: -5.6, z: -3.3, rot: 0.1, halfW: 1.92, back: -1.55, front: 3.05 };
export function cottagePoint(lx: number, lz: number): [number, number] {
  const c = Math.cos(COTTAGE_AT.rot), s = Math.sin(COTTAGE_AT.rot);
  return [COTTAGE_AT.x + lx * c + lz * s, COTTAGE_AT.z - lx * s + lz * c];
}
export function inCottage(x: number, z: number, margin = 0, footprint = COTTAGE_AT) {
  const dx = x - footprint.x, dz = z - footprint.z, c = Math.cos(footprint.rot), s = Math.sin(footprint.rot);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < footprint.halfW + margin && lz > footprint.back - margin && lz < footprint.front + margin;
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
