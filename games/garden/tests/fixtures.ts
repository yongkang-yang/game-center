import type { Garden } from '../src/sim';
/** The lighthouse burns the garden's own fuel only once the garden can make some. */
export function ownFuel<T extends Pick<Garden, 'testOwnFuel'>>(g: T): T {
  g.testOwnFuel = true;
  return g;
}
