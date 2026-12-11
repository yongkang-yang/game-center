// Trees the two of you plant on the grass: sakura, maple, orange. Three sizes (sapling, young, grown),
// coloured by season. Built with the same Geo toolkit as the island so they match the scenery.
import { Color, Group, Vector3, type Mesh, type Object3D } from 'three';
import { Geo, P, Rand } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';
import type { TreeKind } from '../sim';
import { seasonAt, blendPalette } from './seasons';

const LEAVES: Record<TreeKind, Record<Season, string[]>> = {
  sakura: {
    spring: ['#f9c5d5', '#f6b0c8', '#fde0ea', '#f7bcd0'],
    summer: ['#f6b9cd', '#f3a9c2', '#fbd7e3', '#8fb15a'],
    autumn: ['#f0b3c4', '#e99fb6', '#d9895e', '#f7cbd8'],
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
/** Grown-tree scale for the scenery `tree` builder (the big island tree is 1.1). */
const SIZE = [0, 0.36, 0.6];

export function treeModel(kind: TreeKind, stage: 0 | 1 | 2, seed: number, season: Season) {
  const g = new Geo(), r = new Rand(seed);
  const sa = seasonAt();
  const leaves = sa.season === season ? blendPalette(LEAVES[kind][season], LEAVES[kind][sa.next], sa.w) : LEAVES[kind][season];
  if (stage === 0) {
    // a sapling: a thin stake-supported stem with a few leaves, in a ring of turned soil
    g.ell(0, 0.01, 0, 0.32, 0.04, 0.32, P.soil, 8, 2);
    g.cyl([0, 0, 0], [0.02, 0.62, 0], 0.03, P.wood, 6, 0.018);
    g.cyl([0.09, 0, 0.05], [0.09, 0.48, 0.05], 0.015, P.woodlight, 4, 0.015);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7 + r.uniform(0, 0.4);
      g.ell(Math.cos(a) * 0.1, 0.5 + k * 0.05, Math.sin(a) * 0.1, 0.12, 0.08, 0.1, r.choice(leaves), 6, 3);
    }
  } else {
    const s = SIZE[stage];
    art.tree(g, r, 0, 0, s, leaves, season === 'winter');
    if (kind === 'orange' && season !== 'winter') {
      // little oranges hanging in the canopy
      for (let k = 0; k < (stage === 2 ? 16 : 6); k++) {
        const a = r.uniform(0, Math.PI * 2), d = r.uniform(1.0, 1.4) * s, o = 0.13 * s / 0.6;
        g.ell(Math.cos(a) * d, r.uniform(2.2, 3.4) * s, Math.sin(a) * d * 0.85, o, o, o, r.choice(['#f39c32', '#f7a93e', '#ee8c25']), 7, 4);
      }
    }
    if (kind === 'sakura' && season !== 'winter' && stage === 2) {
      // a few fallen petals at its feet
      for (let k = 0; k < 14; k++) {
        const a = r.uniform(0, Math.PI * 2), d = r.uniform(0.3, 1.3);
        g.ell(Math.cos(a) * d, 0.012, Math.sin(a) * d, 0.05, 0.008, 0.04, r.choice(['#f9c5d5', '#fde0ea']), 5, 2);
      }
    }
  }
  const grp: Group = g.toGroup({ cast: true, receive: true });
  return grp;
}

/** Height of the canopy top, for placing the "shake me" badge. */
export const treeTop = (stage: 0 | 1 | 2) => (stage === 0 ? 0.9 : SIZE[stage] * 4.2);

/** Size of the grown-tree model for each stage (models/trees/*.glb are 2.6 tall: the grown tree). */
export const TREE_MODEL_SCALE = [0, 0.6, 1] as const;
const SNOW_TOP = new Color('#eef2f6');
const SNOW_SHADE = new Color('#d5e0ec');
const _pos = new Vector3();
const _norm = new Vector3();

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * The maple model is painted in its autumn reds; outside autumn its leaves (the strongly red-orange vertices above
 * the trunk) take the season's colours instead, keeping each vertex's light and shade.
 */
export function seasonMaple(o: Object3D, season: Season) {
  if (season === 'autumn') return;
  const sa = seasonAt();
  const pal = (sa.season === season ? blendPalette(LEAVES.maple[season], LEAVES.maple[sa.next], sa.w) : LEAVES.maple[season]).map((c) => new Color(c));
  o.updateMatrixWorld(true);
  o.traverse((x) => {
    const m = x as Mesh;
    const col = m.isMesh ? m.geometry.getAttribute('color') : null, pos = m.isMesh ? m.geometry.getAttribute('position') : null;
    if (!col || !pos) return;
    for (let i = 0; i < col.count; i++) {
      _pos.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const r = col.getX(i), g = col.getY(i), b = col.getZ(i), hi = Math.max(r, g, b), lo = Math.min(r, g, b);
      if (_pos.y < 0.9 || (_pos.y < 1.15 && Math.hypot(_pos.x, _pos.z) < 0.42) || r !== hi || hi - lo < 0.6 * hi || r < 0.08) continue; // trunk, bark and pale bits stay
      const c = pal[i % pal.length], k = (r + g + b) / 3 / ((c.r + c.g + c.b) / 3 || 1);
      col.setXYZ(i, Math.min(1, c.r * Math.min(1.4, k)), Math.min(1, c.g * Math.min(1.4, k)), Math.min(1, c.b * Math.min(1.4, k)));
    }
    col.needsUpdate = true;
  });
}

/**
 * Dust upward-facing canopy surfaces of a planted tree GLB with winter snow while keeping the trunk,
 * sides and undersides in the species' own colours so each sculpted tree stays recognizable.
 */
export function winterTreeSnow(o: Object3D) {
  o.updateMatrixWorld(true);
  o.traverse((x) => {
    const m = x as Mesh;
    const col = m.isMesh ? m.geometry.getAttribute('color') : null;
    const pos = m.isMesh ? m.geometry.getAttribute('position') : null;
    const norm = m.isMesh ? m.geometry.getAttribute('normal') : null;
    if (!col || !pos || !norm) return;
    for (let i = 0; i < col.count; i++) {
      _pos.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (_pos.y < 0.62 || (_pos.y < 1.15 && Math.hypot(_pos.x, _pos.z) < 0.42)) continue; // keep trunk and inner stem snow-free
      _norm.fromBufferAttribute(norm, i).transformDirection(m.matrixWorld);
      const heightBias = Math.max(0, Math.min(1, (_pos.y - 0.85) / 1.55));
      const ripple = 0.065 * Math.sin(_pos.x * 5.3 + _pos.z * 4.7) + 0.045 * Math.cos(_pos.y * 6.1 - _pos.x * 3.9);
      const t = smoothstep(0.40, 0.72, _norm.y + heightBias * 0.14 + ripple);
      if (t <= 0) continue;
      const shade = smoothstep(0.45, 0.92, _norm.y) * (0.35 + 0.65 * heightBias);
      const sr = SNOW_SHADE.r + (SNOW_TOP.r - SNOW_SHADE.r) * shade;
      const sg = SNOW_SHADE.g + (SNOW_TOP.g - SNOW_SHADE.g) * shade;
      const sb = SNOW_SHADE.b + (SNOW_TOP.b - SNOW_SHADE.b) * shade;
      const amount = t * 0.94;
      const r = col.getX(i), g = col.getY(i), b = col.getZ(i);
      col.setXYZ(i, r + (sr - r) * amount, g + (sg - g) * amount, b + (sb - b) * amount);
    }
    col.needsUpdate = true;
  });
}

/** Apply seasonal foliage colour and winter snow cover to a loaded planted-tree GLB. */
export function prepareTreeModel(o: Object3D, kind: TreeKind, season: Season) {
  if (kind === 'maple') seasonMaple(o, season);
  if (season === 'winter') winterTreeSnow(o);
}
