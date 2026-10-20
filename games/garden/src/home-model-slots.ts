import { COTTAGE_AT, inCottage } from './layout.js';
import { POND_CENTER, inPond } from './home-expansion.js';

/** Pending user-supplied art. Tier variants replace one another, never coexist.
 * Keep the existing roots and gameplay exclusion footprints; concept images do
 * not authorize moving saved objects or inventing larger collision envelopes.
 * No model URL is registered until the actual GLB is delivered and inspected.
 */
export const HOME_MODEL_SLOTS = [
  { id: 'home-cottage-lv2', asset: 'BD212_cottage_Lv2', kind: 'cottage', level: 2,
    x: COTTAGE_AT.x, y: 0, z: COTTAGE_AT.z, rotationY: COTTAGE_AT.rot },
  { id: 'home-cottage-lv3', asset: 'BD212_cottage_Lv3', kind: 'cottage', level: 3,
    x: COTTAGE_AT.x, y: 0, z: COTTAGE_AT.z, rotationY: COTTAGE_AT.rot },
  { id: 'home-pond-lv2', asset: 'BD212_pond_Lv2', kind: 'pond', level: 2,
    x: POND_CENTER.x, y: 0, z: POND_CENTER.z, rotationY: 0 },
  { id: 'home-pond-lv3', asset: 'BD212_pond_Lv3', kind: 'pond', level: 3,
    x: POND_CENTER.x, y: 0, z: POND_CENTER.z, rotationY: 0 },
] as const;

/** The already protected core, not an unapproved future-model bounding box. */
export function inHomeModelSlotCore(x: number, z: number) {
  return inCottage(x, z) || inPond(x, z, 1);
}
