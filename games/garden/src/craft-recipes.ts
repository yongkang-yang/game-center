// Workbench recipes: every one turns warehouse goods into a decoration the players place themselves.
// Data only (type imports), so sim.ts can list these kinds without an import cycle.
import type { Stock } from './materials.js';

export const CRAFT_KINDS = ['picnic_table', 'brick_planter', 'glasshouse', 'fire_pit', 'obsidian_lamp', 'hot_spring',
  'sundial', 'wind_chime', 'ice_lantern', 'jade_table', 'tropical_planter', 'spirit_pavilion'] as const;
export type CraftKind = typeof CRAFT_KINDS[number];
export type CraftRecipe = { kind: CraftKind | 'pot'; name: string; blurb: string; inputs: Stock };

/** Ordered by how early their materials can be made. `pot` is also sold in the shop. */
export const CRAFTS: readonly CraftRecipe[] = [
  { kind: 'pot', name: '花盆', blurb: '一盆小花', inputs: { wood: 2 } },
  { kind: 'picnic_table', name: '野餐桌', blurb: '铺着格子布，摆好了两个人的点心', inputs: { plank: 6, wood: 4 } },
  { kind: 'brick_planter', name: '砖砌花坛', blurb: '暖红色砖沿里开着一圈小花', inputs: { brick: 6, fertilizer: 1 } },
  { kind: 'glasshouse', name: '玻璃小花房', blurb: '给怕冷的花留的小房子，晚上透着光', inputs: { glass: 6, metal: 3, plank: 4 } },
  { kind: 'fire_pit', name: '石砌火盆', blurb: '晚上会亮起暖暖的火光', inputs: { stone: 8, metal: 2, fuel: 1 } },
  { kind: 'obsidian_lamp', name: '黑曜石灯', blurb: '乌亮的石柱托着一团暖光', inputs: { obsidian: 4, glass: 2 } },
  { kind: 'hot_spring', name: '小温泉', blurb: '石头围起来的一池热水，冒着白汽', inputs: { sulfur: 6, stone: 10, brick: 4 } },
  { kind: 'sundial', name: '日晷', blurb: '石台上的影子，会慢慢走过一天', inputs: { cement: 6, metal: 2, obsidian: 1 } },
  { kind: 'wind_chime', name: '寒铁风铃', blurb: '风一吹就轻轻晃', inputs: { cold_ore: 4, glass: 2, wood: 2 } },
  { kind: 'ice_lantern', name: '冰灯', blurb: '冰晶雕成的灯，夜里透出淡蓝色', inputs: { ice: 6, cold_ore: 1 } },
  { kind: 'jade_table', name: '寒玉棋桌', blurb: '一张棋桌，两只石凳，等你们下一盘', inputs: { jade: 4, stone: 6 } },
  { kind: 'tropical_planter', name: '热带盆景', blurb: '宽叶子围着一朵大花', inputs: { seed: 4, brick: 3, fertilizer: 2 } },
  { kind: 'spirit_pavilion', name: '灵木小亭', blurb: '能坐下两个人的小亭子，檐角挂着灯', inputs: { spirit_wood: 6, plank: 8, steel: 2 } },
];
/** Decorations with a real footprint; they keep a wider gap from other things. */
export const WIDE_CRAFTS: ReadonlySet<string> = new Set(['picnic_table', 'glasshouse', 'hot_spring', 'jade_table', 'spirit_pavilion']);
