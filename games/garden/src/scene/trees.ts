// Trees the two of you plant on the grass: sakura, maple, orange. Three sizes (sapling, young, grown),
// coloured by season. Their shapes are in species-trees.ts, built with the same Geo toolkit as the island.
import type { Group } from 'three';
import { Geo, Rand } from './artisan';
import { CHERRY_LEAVES, speciesTree } from './species-trees';
import type { Season } from './scenery';
import type { TreeKind } from '../sim';
import { seasonAt, seasonProgress, blendPalette } from './seasons';

const LEAVES: Record<TreeKind, Record<Season, string[]>> = {
  sakura: {
    spring: ['#f9c5d5', '#f6b0c8', '#fde0ea', '#f7bcd0'],
    ...CHERRY_LEAVES,
  },
  maple: {
    spring: ['#9cc464', '#8bb556', '#b2d27a'],
    summer: ['#6f9a46', '#7fa84f', '#5f8a3e'],
    autumn: ['#c8452e', '#d9682f', '#e08a3a', '#b8362a'],
    winter: ['#a8503c', '#9a4636', '#b45c42'], // deeper than autumn's, and none of it falls
  },
  orange: {
    spring: ['#5f8f3e', '#6f9e48', '#557f37'],
    summer: ['#4f7f34', '#5f8f3e', '#476f2e'],
    autumn: ['#567f36', '#5f8f3e', '#6a8a3a'],
    winter: ['#4c7333', '#567a3a'],
  },
};

export function treeModel(kind: TreeKind, stage: 0 | 1 | 2, seed: number, season: Season, progress = .5) {
  const g = new Geo(), r = new Rand(seed);
  const sa = seasonAt();
  const leaves = sa.season === season && kind !== 'sakura' ? blendPalette(LEAVES[kind][season], LEAVES[kind][sa.next], sa.w) : LEAVES[kind][season];
  speciesTree(g, r, { kind, season, leaves, stage, progress });
  const grp: Group = g.toGroup({ cast: true, receive: true });
  return grp;
}

const grown = new Map<string, Group>();
/** Trees of one kind, stage and look share geometry between the places they stand; three shapes keep a row lively. */
export function plantedTree(kind: TreeKind, stage: 0 | 1 | 2, seed: number, season: Season) {
  const form = seed % 3, sa = seasonAt(), progress = sa.season === season ? seasonProgress() : .5, key = [kind, stage, form, season, progress, sa.season === season ? sa.w.toFixed(2) : ''].join();
  let tree = grown.get(key);
  if (!tree) {
    tree = treeModel(kind, stage, 101 + form * 37, season, progress);
    tree.traverse((o) => { o.userData.shared = true; });
    grown.set(key, tree);
  }
  return tree.clone(true);
}

/** What flies off a tree of this kind when it is shaken, by season. */
export function shakeTones(kind: TreeKind, season: Season): string[] {
  if (kind === 'orange') return { spring: ['#fffaf0', '#fff3dc', '#7fae4c'], summer: ['#7fa83e', '#5f8f3e', '#94b84a'], autumn: ['#f39c32', '#5f8f3e', '#f7a93e'], winter: ['#f39c32', '#5f8f3e', '#e58a2a'] }[season];
  return LEAVES[kind][season];
}
/** The season a tree looks most like itself in, for its picture in the shop. */
export const BEST_SEASON: Record<TreeKind, Season> = { sakura: 'spring', maple: 'autumn', orange: 'autumn' };

/** Height of the canopy top, for placing the "shake me" badge. */
export const treeTop = (stage: 0 | 1 | 2) => [0.9, 1.52, 2.55][stage];
