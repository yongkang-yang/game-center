import { amenityPlot } from './manor-amenities.js';
/** BD-349: the separate red-roof house in the upper-center between the main Lv3 cottage and the observatory. */
export const SECONDARY_COTTAGE = { x: 2.35, z: -6.95, halfW: 1.85, halfD: 1.92 };
interface Point { x: number; z: number; island?: string }
export interface SecondaryCottageState {
 expansion?: { built: readonly { project: string; amenityLayout?: 2 }[] };
 decor?: readonly Point[]; trees?: readonly Point[]; pet?: { bed?: Point | null } | null;
}
export function inSecondaryCottage(x: number, z: number, margin = 0) {
 const c = SECONDARY_COTTAGE;
 return Math.abs(x-c.x) < c.halfW+margin && Math.abs(z-c.z) < c.halfD+margin;
}
function oldObservatoryInWay(g: SecondaryCottageState) {
 if (!g.expansion?.built.some(b => b.project === 'manor_observatory')) return false;
 const p = amenityPlot(g, 'observatory');
 return inSecondaryCottage(p.x, p.z, p.radius);
}
/** Old saves keep their placed objects; the house waits until its footprint is clear. */
export function secondaryCottageVisible(g: SecondaryCottageState) {
 return !!g.expansion?.built.some(b => b.project === 'home_landscape') && !oldObservatoryInWay(g) &&
  ![...(g.decor ?? []), ...(g.trees ?? []), ...(g.pet?.bed ? [g.pet.bed] : [])]
   .some(o => (o.island ?? 'home') === 'home' && inSecondaryCottage(o.x,o.z,.9));
}
export const secondaryCottageBlocks = (g: SecondaryCottageState, x: number, z: number, margin = 0) =>
 secondaryCottageVisible(g) && inSecondaryCottage(x,z,margin);
