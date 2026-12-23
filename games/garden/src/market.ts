import type { MaterialId } from './materials.js';

/** Goods the harbour orders never ask for (see harbor-orders.ts). */
export const NOT_ORDERED: readonly MaterialId[] = ['wood', 'stone', 'egg', 'milk', 'fertilizer'];
/** Conservative surplus buyback, in petals per unit. Processing never beats selling its inputs. */
export const SELL_PRICE: Partial<Record<MaterialId, number>> = {
  wood: 1, stone: 1, sand: 1, ore: 2, obsidian: 2, sulfur: 1, crude: 3,
  plank: 2, brick: 2, glass: 3, metal: 4, cement: 3, steel: 8, asphalt: 4, fuel: 6,
  milk: 3, egg: 2, fertilizer: 1, cold_ore: 3, ice: 2, jade: 4,
  seed: 4, spirit_herb: 5, spirit_wood: 6,
};

/** Emergency imports cost at least ten times buyback; fuel also matches direct tank purchases. */
export const EMERGENCY_CATALOG = {
  wood: 50, stone: 50, sand: 35, ore: 90, obsidian: 100, sulfur: 80, crude: 120, fuel: 60, cold_ore: 150, ice: 100, jade: 200,
  seed: 240, spirit_herb: 300, spirit_wood: 360,
} as const;
