/**
 * Generates src/island-scenery.ts: the tidy-able wild flowers, tufts, stones, mushrooms and trees on the farm
 * and factory islands (island-local). Kept as literal data so landscape.ts needs no runtime import of the farm
 * or factory modules (those import sim, which imports landscape).
 *
 * The checked-in output is FROZEN once released: saves store cleared/regrow state by these ids, and ids follow
 * generation order, so a re-run would move saved state onto different objects. tests/island-scenery.test.ts
 * pins the rows by hash. To change scenery later, append new rows with new ids by hand (or move a single row
 * that a new building covers) instead of regenerating. Re-running needs --force:
 *     npx tsx games/garden/scripts/gen-island-scenery.ts --force
 */
import { writeFileSync } from 'node:fs';
if (!process.argv.includes('--force')) { console.error('island-scenery.ts is frozen; see the header before using --force'); process.exit(1); }
import { FARM_BUILDINGS, inCreek, FOOTBRIDGE } from '../src/farm';
import { FACTORIES, WAREHOUSE_AT } from '../src/industry';
import { farmOutline, FARM_R, ISLAND_DESIGN } from '../src/islands';
import { WALKS, factoryIslandOutline } from '../src/scene/industry-scene';
import { inRailCorridor } from '../src/scene/rail-path';

type Kind = 'flower' | 'shrub' | 'stone' | 'mushroom' | 'tree';
interface Row { island: 'farm' | 'factory'; id: string; kind: Kind; name: string; lx: number; lz: number; size: number; radius: number; reward: number }
let seed = 20261018;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const round = (v: number) => Math.round(v * 100) / 100;
const rows: Row[] = [];
const near = (x: number, z: number, r: number, island: Row['island']) => rows.some((o) => o.island === island && Math.hypot(o.lx - x, o.lz - z) < o.radius + r + 0.12);

// ---------- the farm ----------
const farmBlocked = (x: number, z: number, r: number) =>
  FARM_BUILDINGS.some((b) => Math.abs(x - b.x) < b.hx + 0.35 + r && Math.abs(z - b.z) < b.hz + 0.35 + r)
  || inCreek(x, z, 0.18 + r) || Math.hypot(x - FOOTBRIDGE.x, z - FOOTBRIDGE.z) < 0.7
  || Math.abs(x + 2.0) < 0.9 && Math.abs(z + 0.2) < 0.5; // the cow's patch in front of the barn
// the two trees that stood baked into the island (same spots and size as before)
rows.push({ island: 'farm', id: 'farm-tree:0', kind: 'tree', name: '农场岛的树', lx: 0.3, lz: -3.9, size: 0.7, radius: 0.7, reward: 15 });
rows.push({ island: 'farm', id: 'farm-tree:1', kind: 'tree', name: '农场岛的树', lx: -2.6, lz: 3.1, size: 0.7, radius: 0.7, reward: 15 });
let n = 0;
for (let tries = 0; n < 34 && tries < 2000; tries++) {
  const a = random() * Math.PI * 2, r = farmOutline(a) * (0.25 + random() * 0.6), x = Math.cos(a) * r, z = Math.sin(a) * r;
  const shrub = random() < 0.35, size = shrub ? 0.65 + random() * 0.35 : 0.8 + random() * 0.3, rad = shrub ? 0.3 * size : 0.15;
  if (farmBlocked(x, z, rad) || near(x, z, rad, 'farm')) continue;
  rows.push({ island: 'farm', id: `farm-wild:${n++}`, kind: shrub ? 'shrub' : 'flower', name: shrub ? '小草丛' : '野花', lx: round(x), lz: round(z), size: round(size), radius: round(rad), reward: shrub ? 3 : 1 });
}
n = 0;
for (let tries = 0; n < 22 && tries < 2000; tries++) {
  const a = random() * Math.PI * 2, r = farmOutline(a) * (0.9 + random() * 0.07), size = 0.12 + random() * 0.2;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (farmBlocked(x, z, size) || near(x, z, size, 'farm')) continue;
  rows.push({ island: 'farm', id: `farm-stone:${n++}`, kind: 'stone', name: size > 0.25 ? '大些的碎石' : '小碎石', lx: round(x), lz: round(z), size: round(size), radius: round(size), reward: size > 0.25 ? 3 : 2 });
}
n = 0;
for (let tries = 0; n < 3 && tries < 500; tries++) {
  const a = random() * Math.PI * 2, r = FARM_R * (0.5 + random() * 0.3), x = Math.cos(a) * r, z = Math.sin(a) * r, size = 0.1 + random() * 0.05;
  if (farmBlocked(x, z, size) || near(x, z, size, 'farm')) continue;
  rows.push({ island: 'farm', id: `farm-mushroom:${n++}`, kind: 'mushroom', name: '野蘑菇', lx: round(x), lz: round(z), size: round(size), radius: round(size), reward: 1 });
}

// ---------- the factory island ----------
const walks = WALKS.flatMap((p) => p.slice(1).map((b, i) => [p[i], b] as const));
const pathDistance = (x: number, z: number) => Math.min(...walks.map(([a, b]) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}));
const factoryAt = ISLAND_DESIGN.factory.at;
const factoryBlocked = (x: number, z: number, r: number) =>
  inRailCorridor(x + factoryAt.x, z + factoryAt.z, .78 + r) || pathDistance(x, z) < 0.6 + r
  || Math.abs(x - WAREHOUSE_AT.x) < 1.45 + r && Math.abs(z - WAREHOUSE_AT.z) < 1.4 + r
  || FACTORIES.some((f) => Math.abs(x - f.x) < (f.id === 'sawmill' ? 2.2 : 1.95) + r && Math.abs(z - f.z) < 2.0 + r);
for (const [i, [x, z, size]] of [[0, -4.2, 0.43], [4.9, -0.2, 0.36], [-5.0, -2.45, 0.4]].entries()) {
  rows.push({ island: 'factory', id: `factory-tree:${i}`, kind: 'tree', name: '工厂岛的树', lx: x, lz: z, size, radius: 0.6, reward: 12 });
}
n = 0;
for (let tries = 0; n < 22 && tries < 3000; tries++) {
  const a = random() * Math.PI * 2, r = factoryIslandOutline(a) * (0.3 + random() * 0.6), x = Math.cos(a) * r, z = Math.sin(a) * r;
  const shrub = random() < 0.18, size = shrub ? 0.65 + random() * 0.35 : 0.8 + random() * 0.3, rad = shrub ? 0.3 * size : 0.15;
  if (factoryBlocked(x, z, rad) || near(x, z, rad, 'factory')) continue;
  rows.push({ island: 'factory', id: `factory-wild:${n++}`, kind: shrub ? 'shrub' : 'flower', name: shrub ? '小草丛' : '野花', lx: round(x), lz: round(z), size: round(size), radius: round(rad), reward: shrub ? 3 : 1 });
}
n = 0;
for (let tries = 0; n < 24 && tries < 3000; tries++) {
  const a = random() * Math.PI * 2, r = factoryIslandOutline(a) * (0.9 + random() * 0.07), size = 0.12 + random() * 0.22;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (factoryBlocked(x, z, size) || near(x, z, size, 'factory')) continue;
  rows.push({ island: 'factory', id: `factory-stone:${n++}`, kind: 'stone', name: size > 0.25 ? '大些的碎石' : '小碎石', lx: round(x), lz: round(z), size: round(size), radius: round(size), reward: size > 0.25 ? 3 : 2 });
}

const body = rows.map((r) => `  ${JSON.stringify(r)},`).join('\n');
writeFileSync(new URL('../src/island-scenery.ts', import.meta.url), `// Initially generated by scripts/gen-island-scenery.ts. Preserve released IDs and row order.
// Tidy-able scenery on the satellite islands; it appears once the island exists and grows back like the main island's.
export interface IslandSceneryRow { island: 'farm' | 'factory'; id: string; kind: 'flower' | 'shrub' | 'stone' | 'mushroom' | 'tree'; name: string; lx: number; lz: number; size: number; radius: number; reward: number }
export const ISLAND_SCENERY: readonly IslandSceneryRow[] = [
${body}
];
`);
console.log(`island scenery: ${rows.filter((r) => r.island === 'farm').length} on the farm, ${rows.filter((r) => r.island === 'factory').length} on the factory island`);
