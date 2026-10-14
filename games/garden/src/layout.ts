// Shared coordinates for scenery, placement rules and pet navigation. No renderer dependency.
export const COTTAGE_AT = { x: -5.6, z: -3.3, rot: 0.1, halfW: 1.72, back: -1.3, front: 3.05 };
export function cottagePoint(lx: number, lz: number): [number, number] {
  const c = Math.cos(COTTAGE_AT.rot), s = Math.sin(COTTAGE_AT.rot);
  return [COTTAGE_AT.x + lx * c + lz * s, COTTAGE_AT.z - lx * s + lz * c];
}
export function inCottage(x: number, z: number, margin = 0) {
  const dx = x - COTTAGE_AT.x, dz = z - COTTAGE_AT.z, c = Math.cos(COTTAGE_AT.rot), s = Math.sin(COTTAGE_AT.rot);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < COTTAGE_AT.halfW + margin && lz > COTTAGE_AT.back - margin && lz < COTTAGE_AT.front + margin;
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
