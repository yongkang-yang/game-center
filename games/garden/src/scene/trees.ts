// Trees the two of you plant on the grass: sakura, maple, orange. Three sizes (sapling, young, grown),
// coloured by season. Their shapes are in species-trees.ts, built with the same Geo toolkit as the island.
import type { Group } from 'three';
import { Geo, Rand } from './artisan';
import { speciesTree } from './species-trees';
import type { Season } from './scenery';
import type { TreeKind } from '../sim';
import { seasonAt, blendPalette } from './seasons';

const LEAVES: Record<TreeKind, Record<Season, string[]>> = {
  sakura: {
    spring: ['#f9c5d5', '#f6b0c8', '#fde0ea', '#f7bcd0'],
    summer: ['#f6b9cd', '#f3a9c2', '#f9cbdb'],
    autumn: ['#f0b3c4', '#e99fb6', '#f7cbd8'],
    winter: ['#e8c2cf', '#dcb2c1'],
  },
  maple: {
    spring: ['#9cc464', '#8bb556', '#b2d27a'],
    summer: ['#6f9a46', '#7fa84f', '#5f8a3e'],
    autumn: ['#c8452e', '#d9682f', '#e08a3a', '#b8362a'],
    winter: ['#b8562e', '#a4492a'],
  },
  orange: {
    spring: ['#5f8f3e', '#6f9e48', '#557f37'],
    summer: ['#4f7f34', '#5f8f3e', '#476f2e'],
    autumn: ['#567f36', '#5f8f3e', '#6a8a3a'],
    winter: ['#4c7333', '#567a3a'],
  },
};

export function treeModel(kind: TreeKind, stage: 0 | 1 | 2, seed: number, season: Season) {
  const g = new Geo(), r = new Rand(seed);
  const sa = seasonAt();
  const leaves = sa.season === season ? blendPalette(LEAVES[kind][season], LEAVES[kind][sa.next], sa.w) : LEAVES[kind][season];
  speciesTree(g, r, { kind, season, leaves, stage });
  const grp: Group = g.toGroup({ cast: true, receive: true });
  return grp;
}

const grown = new Map<string, Group>();
/** Trees of one kind, stage and look share geometry between the places they stand; three shapes keep a row lively. */
export function plantedTree(kind: TreeKind, stage: 0 | 1 | 2, seed: number, season: Season) {
  const form = seed % 3, sa = seasonAt(), key = [kind, stage, form, season, sa.season === season ? sa.w.toFixed(2) : ''].join();
  let tree = grown.get(key);
  if (!tree) {
    tree = treeModel(kind, stage, 101 + form * 37, season);
    tree.traverse((o) => { o.userData.shared = true; });
    grown.set(key, tree);
  }
  return tree.clone(true);
}

/** Height of the canopy top, for placing the "shake me" badge. */
export const treeTop = (stage: 0 | 1 | 2) => [0.9, 1.52, 2.55][stage];
