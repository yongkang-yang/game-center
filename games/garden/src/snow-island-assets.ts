import { WORLD_PLAN } from './islands.js';

/** Independent mounts on the supplied BD-228 base, fitted to the measured deck. */
export const SNOW_PADS = {
  mine: { x: -4, y: .019, z: 2 }, station: { x: 3.8, y: .075, z: 2.6 }, mountain: { x: -1, y: .012, z: -3 },
} as const;
export const SNOW_DECK = 6.8712;
// The cable keeps its original anchor when the building mount moves onto the flat pad.
export const SNOW_CABLE_FROM = { x: WORLD_PLAN.ice.x + 4, y: 4, z: WORLD_PLAN.ice.z + 3 };
export const SNOW_CABLE_TO = { x: WORLD_PLAN.ice.dock.x, y: 4.4, z: WORLD_PLAN.ice.dock.z };
