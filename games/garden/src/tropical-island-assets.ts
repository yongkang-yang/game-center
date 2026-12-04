import { AIRPORT_AT, ISLAND_DESIGN } from './islands.js';
export const TROPICAL_DECK = 4.0871429443359375;
export const TROPICAL_STRIP_Z = 6.35;
export const TROPICAL_PADS = {
  // Fit each facility across all three model tiers, including the foundation rim.
  seed: { x: -3.25, y: .15, z: .5, scale: .88, width: 2.24, depth: 2.0, footing: .22 },
  herb: { x: 3.15, y: .065, z: 1.35, scale: .94, width: 2.42, depth: 2.22, footing: .15 },
  depot: { x: .35, y: .05, z: 3.05, scale: .86, width: 2.26, depth: 2.08, footing: .14 },
  // The reused hill includes its own rocky underside; embed that base into the raised pad.
  jungle: { x: -2, y: -.9, z: -2.5 },
} as const;
/** Reused runway-style flight deck keeps the model's wheels on a clear surface, outside the planted pads. */
export const TROPICAL_STAND = { x: ISLAND_DESIGN['resource-tropical'].at.x, y: ISLAND_DESIGN['resource-tropical'].at.y + .15, z: ISLAND_DESIGN['resource-tropical'].at.z + TROPICAL_STRIP_Z };
// The north-west apron keeps parked freight aircraft beside the west cargo end and clear of the south passenger taxiway.
export const CARGO_APRON = { x: -11.5, z: -4.4, y: .16, width: 13, depth: 2.2 } as const;
export const CARGO_CONNECTOR = { zOffset: 1.8, depth: 1.4 } as const;
export const CARGO_STAND = { x: AIRPORT_AT.x - 9, y: AIRPORT_AT.y + CARGO_APRON.y, z: AIRPORT_AT.z + CARGO_APRON.z };
export const CARGO_DOCK = { x: AIRPORT_AT.x - 16, y: CARGO_STAND.y, z: CARGO_STAND.z };
