// Which materials a garden can make or gather today. Crafts and harbour orders only ever ask for these, so
// neither one names a good (or a place) the players have not met.
import { FACTORIES, availableRecipes, factoryBuilt } from './industry.js';
import { isBuilt } from './expansion.js';
import { have, type MaterialId } from './materials.js';
import type { Garden } from './sim.js';

export type FlowGarden = Pick<Garden, 'expansion' | 'industry' | 'warehouse' | 'resourceIsland' | 'volcanoIsland' | 'snowIsland' | 'tropicalIsland'>;

export function producible(g: FlowGarden): Set<MaterialId> {
  const out = new Set<MaterialId>(['wood', 'stone']);
  if (isBuilt(g, 'farm')) out.add('egg');
  if (isBuilt(g, 'pigsty')) out.add('fertilizer');
  if (isBuilt(g, 'barn')) out.add('milk');
  for (const f of FACTORIES) if (factoryBuilt(g, f.id)) for (const r of availableRecipes(g as Garden, f.id)) out.add(r.output);
  if (g.resourceIsland?.facilities.sand.level) out.add('sand');
  if (g.volcanoIsland?.facilities.mine.level) for (const id of ['ore', 'obsidian', 'sulfur'] as const) out.add(id);
  if (g.volcanoIsland?.facilities.oil.level) out.add('crude');
  if (g.snowIsland?.facilities.mine.level) for (const id of ['ice', 'cold_ore', 'jade'] as const) out.add(id);
  if (g.tropicalIsland?.facilities.seed.level) out.add('seed');
  if (g.tropicalIsland?.facilities.herb.level) for (const id of ['spirit_herb', 'spirit_wood'] as const) out.add(id);
  return out;
}
/** Met: it can be produced now, or some is already in the warehouse. */
export const metMaterial = (g: FlowGarden, id: MaterialId, made = producible(g)) => made.has(id) || have(g.warehouse, id) > 0;
