/** World-space control points of the single railway, also used to reserve room for its sleepers. */
export const RAIL_CONTROL_POINTS = [
  [-10.1, .13, -3.9], [-12.4, .15, -4], [-15.2, .35, -3.8],
  [-18.5, .5, -3.6], [-21, .53, -3.5], [-32, .53, -3.5],
] as const;
export const FACTORY_PLATFORM = { x: -26.7, y: .53, z: -1.3, halfWidth: 2.25, halfDepth: .8 } as const;

export const FACTORY_STATION_ISLET = {
  x: FACTORY_PLATFORM.x, y: FACTORY_PLATFORM.y - .16, z: FACTORY_PLATFORM.z + .75,
} as const;
export function factoryStationOutline(angle: number) {
  const x = Math.cos(angle), z = Math.sin(angle);
  return (2.5 + .2 * Math.sin(angle * 3 + FACTORY_PLATFORM.x)) * Math.hypot(x, z * .62) / Math.hypot(x * .62 * 1.3, z * .62);
}

export function railPlacementBlocked(x: number, z: number, clearance: number) {
  return RAIL_CONTROL_POINTS.slice(1).some(([bx, , bz], i) => {
    const [ax, , az] = RAIL_CONTROL_POINTS[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - t * dx, z - az - t * dz) < clearance + .08;
  });
}
