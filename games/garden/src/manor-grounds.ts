// Fixed furniture on the expanded lawn, shared by its scene and the dog's navigation. No renderer dependency.
// Furniture never reserves land: a piece simply steps aside (is not drawn and does not block) while something
// the players placed, a facility or the water needs its spot.
import { homeComplete, homePondShape, inPond, type PondShape } from './home-expansion.js';
import { cottageShift, inCottage, lv3Finished, wideDecor, COTTAGE_WIDE_FOOTPRINT } from './layout.js';
import { amenityClear } from './manor-amenities.js';
import { secondaryCottageBlocks } from './secondary-cottage.js';
import type { Garden } from './sim.js';

export type GroundProp =
  | { kind: 'tree' | 'table' | 'bench' | 'lamp' | 'cypress' | 'hedge'; x: number; z: number; rot: number; radius: number }
  | { kind: 'fence'; x: number; z: number; x2: number; z2: number; radius: number };

const bench = (x: number, z: number, rot: number): GroundProp => ({ kind: 'bench', x, z, rot, radius: .46 });
const table = (x: number, z: number): GroundProp => ({ kind: 'table', x, z, rot: 0, radius: .72 });
const fence = (x: number, z: number, x2: number, z2: number): GroundProp => ({ kind: 'fence', x, z, x2, z2, radius: .07 });

const lamp = (x: number, z: number): GroundProp => ({ kind: 'lamp', x, z, rot: 0, radius: .12 });
const cypress = (x: number, z: number): GroundProp => ({ kind: 'cypress', x, z, rot: 0, radius: .24 });

export const LV2_GROUND_PROPS: readonly GroundProp[] = [
  table(-5.2, 1.3), bench(-8.2, 1.15, .5), bench(7.9, -2.6, -.3), bench(7.95, 2.1, -1.2),
  lamp(8.6, -1.7), lamp(-7.3, 2.0), lamp(4.75, 3.55),
  { kind: 'hedge', x: 5.95, z: 2.3, rot: 0, radius: .5 },
];
export const LV3_GROUND_PROPS: readonly GroundProp[] = [
  { kind: 'tree', x: .55, z: -1.35, rot: 0, radius: .42 },
  table(1.75, -.45), bench(.35, .25, .32), bench(3.1, 6.0, .18), bench(8.9, 1.2, -1.35),
  fence(-.35, 2.1, .95, 3.45), fence(3.4, 4.25, 4.45, 4.95), fence(.3, -4.15, 2.0, -4.55),
  // lamps along the walks, cypresses behind the houses and at the turnings
  lamp(-.35, -2.75), lamp(3.75, -2.35), lamp(6.6, -.7), lamp(9.35, 1.95), lamp(4.9, 6.0), lamp(1.15, 4.6), lamp(-7.1, 1.35), lamp(-8.75, .95),
  cypress(5.15, -6.35), cypress(8.9, -6.0), cypress(9.75, -4.75), cypress(4.55, -1.15), cypress(8.05, 1.55), cypress(2.2, 6.9), cypress(-8.9, -.35),
];

type GroundState = Pick<Garden, 'decor' | 'trees'> & Partial<Pick<Garden, 'islands' | 'expansion' | 'pet'>>;

export function groundPropDistance(p: GroundProp, x: number, z: number) {
  if (p.kind !== 'fence') return Math.hypot(x - p.x, z - p.z);
  const dx = p.x2 - p.x, dz = p.z2 - p.z;
  const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - p.x - t * dx, z - p.z - t * dz);
}

function standing(g: GroundState, p: GroundProp, shape: PondShape) {
  const near = (o: { island?: string; x: number; z: number }, room: number) =>
    (o.island ?? 'home') === 'home' && groundPropDistance(p, o.x, o.z) < p.radius + room;
  if (g.decor.some(o => near(o, wideDecor(o.kind) ? .85 : .55))) return false;
  if (g.trees.some(o => near(o, .75)) || (g.pet?.bed && near(g.pet.bed, .5))) return false;
  const shift = cottageShift(g);
  const ends = p.kind === 'fence' ? [p, { x: p.x2, z: p.z2 }, { x: (p.x + p.x2) / 2, z: (p.z + p.z2) / 2 }] : [p];
  return ends.every(({ x, z }) => !inPond(x, z, shape, p.radius + .2) && amenityClear(g, x, z, p.radius)
    && !secondaryCottageBlocks(g, x, z, p.radius) && !inCottage(x - shift.x, z - shift.z, p.radius, COTTAGE_WIDE_FOOTPRINT));
}

/** Everything that could stand here, before checking what is in its way. */
export const groundCandidates = (g: GroundState) => !g.expansion || !homeComplete({ expansion: g.expansion }) ? []
  : lv3Finished(g) ? LV3_GROUND_PROPS : LV2_GROUND_PROPS;
const shapeOf = (g: GroundState) => g.islands && g.expansion ? homePondShape({ ...g, islands: g.islands, expansion: g.expansion }) : 1;

/** The furniture that stands in this garden now. `near` skips the fuller checks for pieces that cannot matter. */
export function manorGroundProps(g: GroundState, near: (p: GroundProp) => boolean = () => true) {
  const close = groundCandidates(g).filter(near);
  if (!close.length) return close;
  const shape = shapeOf(g);
  return close.filter(p => standing(g, p, shape));
}
