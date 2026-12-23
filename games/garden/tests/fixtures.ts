import type { Garden } from '../src/sim';
/** The lighthouse burns the garden's own fuel only once its refinery stands. */
export function ownRefinery<T extends Pick<Garden, 'expansion'>>(g: T): T {
  if (!g.expansion.built.some(b => b.project === 'refinery')) g.expansion.built.push({ project: 'refinery', at: 0, by: ['a', 'b'], names: [] });
  return g;
}
