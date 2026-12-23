import { WORLD_PLAN } from './islands.js';

/** Independent mounts on the supplied BD-228 base, fitted to the measured deck. The supplied station
 * models carry their own rocky icicle base (~1.2 m below the deck); the station is sunk so that base
 * sits in the snow and the deck stays ~0.3 m above the snow surface (world y ≈ -0.505). The mountain was
 * modelled as a floating rock too: its rim hangs up to 1.9 m above its lowest icicle, so it is sunk by that much. */
export const SNOW_PADS = {
  mine: { x: -4, y: .019, z: 2 }, station: { x: 3.8, y: -.88, z: 2.6 }, mountain: { x: -1, y: -1.9, z: -3 },
} as const;
export const SNOW_DECK = 6.8712;
/** World height of the snow surface around the station and the island cable landing. */
export const SNOW_GROUND_Y = -.505;
/** The port's turf under the cable car's other landing. */
export const PORT_GROUND_Y = .4;
// The island end of the cable stands on the open eastern snow shelf past the station, along the line
// to the port's west dock; it is low so a docked gondola rests on that deck instead of hanging mid-air.
export const SNOW_CABLE_FROM = { x: WORLD_PLAN.ice.x + 5.5, y: 1.52, z: WORLD_PLAN.ice.z - .9 };
// The port end is just high enough for the car to clear the rim and settle on its landing.
export const SNOW_CABLE_TO = { x: WORLD_PLAN.ice.dock.x, y: 2.55, z: WORLD_PLAN.ice.dock.z };
