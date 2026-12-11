import { activeSites } from './construction-sites.js';
import { wideDecor } from './layout.js';

/** Optional facilities. Plot markers alone leave these footprints usable. */
export const AMENITIES = {
 fountain: { x: -3.45, z: .75, radius: .9, project: 'manor_fountain' },
 woodshop: { x: 6.4, z: 3.35, radius: 1.55, project: 'manor_woodshop' },
 observatory: { x: 7.2, z: -3.8, radius: 2.15, project: 'manor_observatory' },
} as const;
export type Amenity = keyof typeof AMENITIES;
interface AmenityRecord { project: string; amenityLayout?: 2 }
interface AmenityState { expansion?: { built: readonly AmenityRecord[]; site?: AmenityRecord | null; parallelSite?: AmenityRecord } }
function amenitySite(g: AmenityState, project: string) {
 return activeSites(g.expansion).find(site => site.project === project);
}
const previousPlots = {
 fountain: { ...AMENITIES.fountain, x: 0, z: 5.5 },
 woodshop: { ...AMENITIES.woodshop, x: 8, z: -3.8, radius: 1.6 },
 observatory: { ...AMENITIES.observatory, x: 4.3, z: -6.7, radius: 1.15 },
};

export function newAmenityLayout(project: string): { amenityLayout?: 2 } {
 return Object.values(AMENITIES).some(a => a.project === project) ? { amenityLayout: 2 } : {};
}

/** Persist the layout at groundbreaking so existing sites and completed buildings keep their land. */
export function amenityPlot(g: AmenityState, kind: Amenity) {
 const plot = AMENITIES[kind];
 const record = g.expansion?.built.find(b => b.project === plot.project)
   ?? amenitySite(g, plot.project);
 return record && !record.amenityLayout ? previousPlots[kind] : plot;
}

export function inAmenity(x: number, z: number, kind: Amenity, margin = 0, g: AmenityState = {}) {
 const plot = amenityPlot(g, kind);
 return Math.hypot(x - plot.x, z - plot.z) < plot.radius + margin;
}

export function builtAmenities(g: AmenityState) {
 return (Object.keys(AMENITIES) as Amenity[]).filter(k => g.expansion?.built.some(b => b.project === AMENITIES[k].project));
}
export function amenityClear(g: AmenityState, x: number, z: number, margin = 0) {
 return !(Object.keys(AMENITIES) as Amenity[]).some(k => (g.expansion?.built.some(b => b.project === AMENITIES[k].project) || amenitySite(g, AMENITIES[k].project)) && inAmenity(x, z, k, margin, g));
}

interface PlacedPoint { island?: string; x: number; z: number }
/** A built facility, still on its earlier plot, that reaches into this one. */
export function amenityNeighbour(g: AmenityState, kind: Amenity) {
  const plot = AMENITIES[kind];
  return builtAmenities(g).find(other => {
    if (other === kind) return false;
    const at = amenityPlot(g, other);
    return Math.hypot(at.x - plot.x, at.z - plot.z) < at.radius + plot.radius;
  });
}
export function amenityOccupied(g: {
  decor: readonly (PlacedPoint & { kind?: string })[];
  trees: readonly PlacedPoint[];
  pet?: { bed?: PlacedPoint | null } | null;
} & AmenityState, kind: Amenity) {
  if (amenityNeighbour(g, kind)) return true;
  const overlaps = (o: PlacedPoint, margin: number) =>
    (o.island ?? 'home') === 'home' && inAmenity(o.x, o.z, kind, margin);
  return g.decor.some(o => overlaps(o, wideDecor(o.kind) ? .85 : .5))
    || g.trees.some(o => overlaps(o, .9))
    || (!!g.pet?.bed && overlaps(g.pet.bed, .5));
}
