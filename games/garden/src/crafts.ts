// The woodshop's workbench: warehouse goods become placeable decorations.
import { isBuilt } from './expansion.js';
import { have, materialOf, take, type MaterialId } from './materials.js';
import { CRAFTS, type CraftRecipe } from './craft-recipes.js';
import { metMaterial, producible } from './material-flow.js';
import { GardenError, type Garden } from './sim.js';
export { CRAFTS };

const inputsOf = (r: CraftRecipe) => Object.entries(r.inputs) as [MaterialId, number][];
export const craftMissing = (g: Pick<Garden, 'warehouse'>, r: CraftRecipe) =>
  inputsOf(r).filter(([id, n]) => have(g.warehouse, id) < n).map(([id, n]) => ({ id, short: n - have(g.warehouse, id) }));
/** Recipes whose materials the garden has all met. The rest are only counted, never named. */
export function knownCrafts(g: Garden) {
  const made = producible(g);
  return CRAFTS.filter(r => inputsOf(r).every(([id]) => metMaterial(g, id, made)));
}
export function craft(g: Garden, kind: string) {
  const recipe = CRAFTS.find(r => r.kind === kind);
  if (!recipe) throw new GardenError('没有这种手作');
  if (!isBuilt(g, 'manor_woodshop')) throw new GardenError('木工作坊还没建好');
  const missing = craftMissing(g, recipe);
  if (missing.length) throw new GardenError(`还差${missing.map(m => `${materialOf(m.id)!.name} ${m.short}`).join('、')}`);
  for (const [id, n] of inputsOf(recipe)) take(g.warehouse, id, n);
  g.inventory[recipe.kind] = (g.inventory[recipe.kind] ?? 0) + 1;
  return recipe;
}
