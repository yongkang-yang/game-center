/** Optional Lv3 amenities. Locations are proposals, not a migration of player layouts. */
export const AMENITIES = {
 fountain: { x: 0, z: 5.5, radius: .9, project: 'manor_fountain' },
 woodshop: { x: 8, z: -3.8, radius: 1.6, project: 'manor_woodshop' },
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
