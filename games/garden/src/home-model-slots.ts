import entries from '../../../assets/garden/manor-lv3/catalog.json';
import { COTTAGE_AT, inCottage } from './layout.js';
import { POND_CENTER, inPond } from './home-expansion.js';

/** Level-aware user-supplied art anchors. Tier variants replace one another, never coexist.
 * Keep the existing roots and gameplay exclusion footprints; concept images do
 * not authorize moving saved objects or inventing larger collision envelopes.
 * Lv2 files are delivered; Lv3 remains reserved until its expansion PR.
 */
export const HOME_MODEL_SLOTS = [
  { id: 'home-cottage-lv2', asset: 'BD212_cottage_Lv2', kind: 'cottage', level: 2,
    x: COTTAGE_AT.x, y: 0, z: COTTAGE_AT.z, rotationY: COTTAGE_AT.rot },
  { id: 'home-cottage-lv3', asset: 'home-cottage-lv3', kind: 'cottage', level: 3,
    x: COTTAGE_AT.x, y: 0, z: COTTAGE_AT.z, rotationY: COTTAGE_AT.rot },
  { id: 'home-pond-lv2', asset: 'BD212_pond_Lv2', kind: 'pond', level: 2,
    x: POND_CENTER.x, y: 0, z: POND_CENTER.z, rotationY: 0 },
  { id: 'home-pond-lv3', asset: 'home-pond-lv3', kind: 'pond', level: 3,
    x: POND_CENTER.x, y: 0, z: POND_CENTER.z, rotationY: 0 },
] as const;

/** The already protected core, not an unapproved future-model bounding box. */
export function inHomeModelSlotCore(x: number, z: number) {
  return inCottage(x, z) || inPond(x, z, 1);
}

export type ManorModelSlot = 'home-cottage-lv3' | 'home-pond-lv3' | 'home-boardwalk-lv3'
  | 'manor-observatory' | 'manor-woodshop' | 'manor-fountain';

const PUBLIC_ROOT = 'games/garden/public/';
const catalog: readonly { id: string; status: string; file: string | null }[] = entries;
/** Only approved runtime files turn a reserved mount into a download. */
export function manorModelPath(slot: ManorModelSlot) {
  const entry = catalog.find(e => e.id === slot);
  const file: string | null | undefined = entry?.file;
  if (entry && ['approved', 'in-game'].includes(entry.status) && file?.startsWith(`${PUBLIC_ROOT}models/`) && file.endsWith('.glb')) {
    return file.slice(PUBLIC_ROOT.length);
  }
  return null;
}
