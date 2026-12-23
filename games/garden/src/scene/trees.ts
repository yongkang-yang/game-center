// Trees the two of you plant on the grass: sakura, maple, orange. Three sizes (sapling, young, grown),
// coloured by season. Built with the same Geo toolkit as the island so they match the scenery.
import { Color, Group, Vector3, type Mesh, type Object3D } from 'three';
import { Geo, P, Rand, type V3 } from './artisan';
import { grassTuft, ivyLeaf, starFlower } from './island-mesh';
import * as art from './scenery';
import type { Season } from './scenery';
import type { TreeKind } from '../sim';
import { seasonAt, blendPalette } from './seasons';

const LEAVES: Record<TreeKind, Record<Season, string[]>> = {
  sakura: {
    spring: ['#f9c5d5', '#f6b0c8', '#fde0ea', '#f7bcd0'],
    summer: ['#f6b9cd', '#f3a9c2', '#f9cbdb'],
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
    // a sapling: a slender curved stem tied to its stake, three leafy tufts, in a ring of turned soil and grass
    for (const [rad, h, c] of [[0.3, 0.035, P.soil], [0.2, 0.06, P.soil2]] as const) art.lobe(g, r, [0, 0, 0], [rad, h, rad], [c, c, c, P.soil2, P.soilrim], false, 0.09, 0.2, true);
    for (let k = 0; k < 6; k++) { const a = k * 1.05 + r.uniform(-0.3, 0.3); grassTuft(g, r, [Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29], r.uniform(0.06, 0.1), [P.grass, P.grass2, P.leaf3]); }
    const stem: V3[] = [[0, 0, 0], [0.025, 0.2, 0.01], [0.015, 0.42, 0.015], [-0.015, 0.66, 0.01]];
    for (let k = 0; k < 3; k++) g.cyl(stem[k], stem[k + 1], 0.026 - k * 0.005, k % 2 ? P.woodmid : P.wood, 6, 0.021 - k * 0.005);
    g.cyl([0.1, 0, 0.05], [0.085, 0.54, 0.045], 0.014, P.woodlight, 5, 0.012);
    for (const y of [0.3, 0.33]) g.cyl([0.1, y, 0.05], [0.005, y + 0.01, 0.005], 0.008, P.rope, 4);
    const ramp = art.leafRamp(r.choice(leaves)), snow = season === 'winter';
    const tufts: art.Lobe[] = [{ c: [-0.015, 0.76, 0.01], rad: [0.14, 0.13, 0.14] }, { c: [0.12, 0.6, -0.03], rad: [0.1, 0.085, 0.1] }, { c: [-0.12, 0.56, 0.05], rad: [0.095, 0.08, 0.095] }];
    for (const [k, t] of tufts.entries()) { if (k) g.cyl(stem[2], [t.c[0], t.c[1] - 0.03, t.c[2]], 0.012, P.wood, 4, 0.007); art.lobe(g, r, t.c, t.rad, ramp, snow, 0.06, 0.8, true); }
    art.crownLeaves(g, r, tufts, ramp, 0.075, 34, snow);
  } else {
    const s = SIZE[stage], crown = art.tree(g, r, 0, 0, s, leaves, season === 'winter');
    /** A point on the outside of the crown, low lobes first. */
    const onCrown = (k: number, low: number, high: number): { at: V3; out: V3 } => {
      const l = crown[k % 6], a = Math.atan2(l.c[2], l.c[0]) + r.uniform(-0.8, 0.8), y = r.uniform(low, high), q = Math.sqrt(1 - y * y), out: V3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      return { at: [l.c[0] + out[0] * l.rad[0], l.c[1] + out[1] * l.rad[1], l.c[2] + out[2] * l.rad[2]], out };
    };
    if (kind === 'orange' && season !== 'winter') {
      // oranges at the edge of the canopy, each under its own leaf
      for (let k = 0; k < (stage === 2 ? 20 : 9); k++) {
        const { at, out } = onCrown(k, -0.55, 0.45), o = 0.2 * s;
        g.ell(at[0], at[1], at[2], o, o * 0.95, o, r.choice(['#f39c32', '#f7a93e', '#ee8c25']), 8, 5);
        ivyLeaf(g, [at[0], at[1] + o * 0.85, at[2]], [out[0], -0.1, out[2]], [0, 1, 0], o * 1.7, '#6fa848', '#4f8a3c');
      }
    }
    if (kind === 'sakura' && season !== 'winter') {
      for (let k = 0; k < (stage === 2 ? 60 : 34); k++) {
        const { at, out } = onCrown(k, -0.5, 0.95);
        starFlower(g, r, at, out, 0.17 * s, r.choice(['#fff4f7', '#fde0ea', '#f7a9c4']), '#e8779c');
      }
      // a few fallen petals at its feet
      for (let k = 0; k < (stage === 2 ? 14 : 0); k++) {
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
