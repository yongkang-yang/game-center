/** Proposed optional facilities. Plot markers alone leave these footprints usable. */
export const AMENITIES = {
 fountain: { x: 0, z: 5.5, radius: .9, project: 'manor_fountain' },
 woodshop: { x: 8, z: -3.8, radius: 1.6, project: 'manor_woodshop' },
 observatory: { x: 4.3, z: -6.7, radius: 1.15, project: 'manor_observatory' },
} as const;
export type Amenity = keyof typeof AMENITIES;
export function inAmenity(x:number,z:number,kind:Amenity,margin=0) {
 const a=AMENITIES[kind];return Math.hypot(x-a.x,z-a.z)<a.radius+margin;
}

export function builtAmenities(g: { expansion?: { built: readonly { project: string }[]; site?: {project: string} | null } }) {
 return (Object.keys(AMENITIES) as Amenity[]).filter(k => g.expansion?.built.some(b => b.project === AMENITIES[k].project));
}
export function amenityClear(g: { expansion?: { built: readonly { project: string }[]; site?: {project: string} | null } }, x: number, z: number, margin = 0) {
 return !(Object.keys(AMENITIES) as Amenity[]).some(k => (g.expansion?.built.some(b => b.project === AMENITIES[k].project) || g.expansion?.site?.project === AMENITIES[k].project) && inAmenity(x, z, k, margin));
}

interface PlacedPoint { island?: string; x: number; z: number }
export function amenityOccupied(g: {
  decor: readonly (PlacedPoint & { kind?: string })[];
  trees: readonly PlacedPoint[];
  pet?: { bed?: PlacedPoint | null } | null;
}, kind: Amenity) {
  const overlaps = (o: PlacedPoint, margin: number) =>
    (o.island ?? 'home') === 'home' && inAmenity(o.x, o.z, kind, margin);
  return g.decor.some(o => overlaps(o, ['bench', 'swing', 'arch'].includes(o.kind ?? '') ? .85 : .5))
    || g.trees.some(o => overlaps(o, .9))
    || (!!g.pet?.bed && overlaps(g.pet.bed, .5));
}
