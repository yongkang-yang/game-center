// Where every flower bed stands. No renderer dependency, so soil, plants, marks and tests share one answer.
import { FLOWER_ISLET, HOME, ISLET_BEDS_LV3, manorIslandPose, toWorld, type IslandId } from './islands.js';

export const PITCH = 1.23;     // distance between plot centres in the main garden
export const GARDEN_Z = 0.7;   // main garden centre z
const ROWS = 4, COLS = 4, MAIN = ROWS * COLS;

export interface PlotPlace {
  island: IslandId; x: number; y: number; z: number;
  /** Set in the main garden's continuous sand field rather than in a raised bed. */
  field: boolean;
}

/**
 * Beds move to the flower islet only once the whole Lv3 manor is finished. The land alone (terrain level 3)
 * changes where the islet floats, but leaves the main garden where it was.
 */
export function plotPlace(i: number, terrainLevel = 1, finished = false): PlotPlace {
  const main = i < MAIN;
  if (main && !finished) {
    return { island: HOME, x: ((i % COLS) - (COLS - 1) / 2) * PITCH, y: 0.2,
      z: GARDEN_Z + (Math.floor(i / COLS) - (ROWS - 1) / 2) * PITCH, field: true };
  }
  let lx: number, lz: number;
  if (finished) {
    // Four main plots sit at each bed's corners, with one of the islet's own plots in the middle.
    const [bx, bz] = ISLET_BEDS_LV3.centers[main ? Math.floor(i / 4) : i - MAIN];
    const slot = i % 4;
    lx = bx + (main ? (slot % 2 - .5) * ISLET_BEDS_LV3.gap : 0);
    lz = bz + (main ? (Math.floor(slot / 2) - .5) * ISLET_BEDS_LV3.gap : 0);
  } else {
    const k = i - MAIN;
    lx = (k % 2 - 0.5) * 0.98;
    lz = (Math.floor(k / 2) - 0.5) * 0.9;
  }
  const w = toWorld(manorIslandPose(FLOWER_ISLET, terrainLevel), lx, lz);
  return { island: FLOWER_ISLET, x: w.x, y: w.y + 0.2, z: w.z, field: false };
}
