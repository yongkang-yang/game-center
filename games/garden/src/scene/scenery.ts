// Island scenery in the "artisan" style, laid out on the game's own coordinates (plots, pond, islet, paths).
// Everything here is static and returns geometry into a Geo; World turns it into a few merged meshes.
import { Color, IcosahedronGeometry, Vector3 } from 'three';
import { Geo, Rand, P, V3, foliage, barrel, pottery, wheelbarrow, wateringCan, mushroom, lantern, lanternBox, linspace } from './artisan';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/** Grass shades per season: base, sunlit, shaded, and the turf folding over an island's edge. */
export const GRASS_BY_SEASON: Record<Season, [string, string, string, string]> = {
  spring: ['#a3c558', '#b9d46c', '#8db54c', '#86ab46'],
  summer: ['#a2bf52', '#b6cc62', '#8cab46', '#83a23f'],
  autumn: ['#b0b252', '#c6bd62', '#979c46', '#8b9040'],
  winter: ['#bab66e', '#cfc284', '#a4a65c', '#90954f'], // olive going to straw: resting, not frozen
};
export const TREE_BY_SEASON: Record<Season, string[]> = {
  spring: ['#8fc455', '#f4b6c8', '#f7c8d5', '#a8cc5c'],
  summer: ['#7fae48', '#92ba4e', '#74a645', '#a6bf52'],
  autumn: ['#d9822b', '#e8a33a', '#c4542a', '#d8b23f', '#e0b040'],
  winter: ['#4f7f45', '#5d8d4c', '#46703f'],
};

/** Island outline: radius at angle a (same function the old terrain used, so the shape stays). */
export type Outline = (a: number) => number;

import { grassTuft, ivyLeaf, mixHex, starFlower } from './island-mesh';
import { limb, spray, unit } from './wood';
import { FOLIAGE, flowerClump, leafyBush, paveStones, plantingSeason, type PavingStone } from './planting';
export { island, islandSteps } from './island-mesh';

/** A five-petal blossom facing out and slightly up. */
export function blossom(g: Geo, r: Rand, c: V3, s: number, color: string) {
  for (let p = 0; p < 5; p++) {
    const a = p * 1.2566 + r.uniform(0, 0.3);
    g.ell(c[0] + Math.cos(a) * s * 0.55, c[1] + Math.sin(a) * s * 0.55, c[2], s * 0.48, s * 0.48, s * 0.2, color, 5, 2);
  }
  g.ell(c[0], c[1], c[2] + s * 0.05, s * 0.28, s * 0.28, s * 0.18, P.gold, 5, 2);
}

// ---------- the cottage (built at the origin facing +z; the World places and rotates it) ----------
/** Footprint for walking/placing checks, in the cottage's own frame: |x| < HALF_W, Z0 < z < Z1. */
export const COTTAGE = { scale: 0.8, halfW: 1.92, z0: -1.55, z1: 3.05 };

export function cottage(g: Geo, seed = 7, part: 'all' | 'roof' | 'porch' = 'all') {
  const R = new Rand(seed);
  const S = COTTAGE.scale;
  g.xf = (p) => [p[0] * S, p[1] * S, p[2] * S];
  const HX = 0, HZ = 0;
  const FR = HZ + 1.36;
  if (part === 'all') {
    // stone plinth, walls with a timber frame
    g.box(HX, 0, HZ, 4.1, 0.31, 2.8, P.stone);
    for (const zz of [-1.27, 1.27]) g.box(HX, 0.06, zz, 4.16, 0.16, 0.25, P.stone2);
    g.box(HX, 0.29, HZ, 3.85, 2.45, 2.66, P.walls);
    g.box(HX, 0.29, HZ, 3.74, 0.11, 2.84, P.walls2);
    for (const xx of [HX - 1.92, HX + 1.92]) for (const zz of [HZ - 1.3, HZ + 1.3]) g.box(xx, 0.27, zz, 0.16, 2.55, 0.16, P.woodlight);
    for (const yy of [0.39, 2.57]) g.box(HX, yy, HZ, 4.08, 0.15, 2.85, P.woodlight);
  }
  if (part !== 'porch') {
    // gable ends
    for (const z of [-1.39, 1.39]) g.tri([HX - 2.07, 2.69, z], [HX + 2.07, 2.69, z], [HX, 4.2, z], P.walls2);
    // tiled roof: rows of slightly overlapping tiles in four reds
    const ridgeY = 4.39, edgeY = 2.77;
    for (const sign of [-1, 1]) {
      const edgeX = HX + sign * 2.35;
      g.quad([HX, ridgeY, HZ - 1.69], [edgeX, edgeY, HZ - 1.69], [edgeX, edgeY, HZ + 1.64], [HX, ridgeY, HZ + 1.64], P.roof3);
      for (let i = 0; i < 8; i++) {
        const t0 = i / 8, t1 = (i + 1) / 8;
        const xa = HX + sign * 2.37 * t0, xb = HX + sign * 2.37 * t1;
        const ya = ridgeY + (edgeY - ridgeY) * t0 + 0.035, yb = ridgeY + (edgeY - ridgeY) * t1 + 0.035;
        for (let j = 0; j < 8; j++) {
          const z0 = HZ - 1.7 + j * (3.38 / 8), z1 = z0 + 0.46;
          g.quad([xa, ya, z0], [xb, yb, z0], [xb, yb, z1], [xa, ya, z1], R.choice([P.roof, P.roof2, P.roof3, P.roof4, P.roof]));
          g.quad([xb, yb + 0.012, z0], [xb, yb - 0.05, z0], [xb, yb - 0.05, z1], [xb, yb + 0.012, z1], P.roof3);
        }
      }
    }
    g.cyl([HX - 0.01, 4.41, HZ - 1.72], [HX - 0.01, 4.41, HZ + 1.7], 0.15, P.roof4, 7);
    for (let j = 0; j < 13; j++) g.lathe(HX, 4.43, HZ - 1.68 + j * 0.264, [[0, 0], [0.115, 0], [0.145, 0.022], [0.145, 0.09], [0.095, 0.13], [0, 0.13]], P.roof4, 8);
    for (const z of [HZ - 1.73, HZ + 1.7]) for (const sign of [-1, 1]) {
      g.cyl([HX, 4.35, z], [HX + sign * 2.36, 2.74, z], 0.065, P.wooddark, 6);
      g.cyl([HX, 4.39, z + 0.022], [HX + sign * 2.36, 2.78, z + 0.022], 0.031, P.woodlight, 5);
    }
    // chimney with brick joints
    g.box(HX - 1.32, 3.09, HZ - 0.86, 0.63, 1.65, 0.54, P.roof3);
    g.box(HX - 1.32, 4.68, HZ - 0.86, 0.86, 0.18, 0.77, P.roof2);
    g.box(HX - 1.32, 4.85, HZ - 0.86, 0.4, 0.09, 0.37, P.wooddark);
    for (let j = 0; j < 6; j++) {
      const yy = 3.27 + j * 0.235;
      g.box(HX - 1.32, yy, HZ - 0.581, 0.635, 0.017, 0.018, P.stone);
      g.box(HX - 0.998, yy, HZ - 0.86, 0.018, 0.017, 0.55, P.stone);
      for (let k = 0; k < 2; k++) g.box(HX - 1.57 + k * 0.31 + (j % 2 ? 0.14 : 0), yy + 0.016, HZ - 0.579, 0.014, 0.21, 0.018, P.stone);
    }
  }
  if (part === 'all') {
    // front: door with a glass panel, two shuttered windows with flower boxes
    g.box(HX, 0.32, FR + 0.06, 1.02, 2.0, 0.18, P.wooddark);
    g.box(HX, 0.34, FR + 0.16, 0.75, 1.8, 0.09, P.wood);
    g.box(HX, 2.27, FR + 0.15, 1.17, 0.15, 0.18, P.woodlight);
    g.ell(HX + 0.27, 1.24, FR + 0.26, 0.05, 0.05, 0.04, P.gold);
    for (let j = 0; j < 5; j++) g.box(HX - 0.3 + j * 0.15, 0.4, FR + 0.215, 0.012, 1.08, 0.012, P.wooddark);
    g.box(HX, 1.5, FR + 0.218, 0.51, 0.48, 0.024, P.window);
    g.box(HX, 1.5, FR + 0.237, 0.045, 0.5, 0.015, P.woodlight);
    g.box(HX, 1.73, FR + 0.24, 0.53, 0.045, 0.015, P.woodlight);
    const frontWindow = (x: number, y: number, z: number, w = 0.66, h = 0.84) => {
      g.box(x, y, z, w + 0.2, h + 0.21, 0.17, P.wooddark);
      g.box(x, y + 0.07, z + 0.1, w, h, 0.12, P.window);
      g.box(x, y + 0.07, z + 0.17, 0.08, h, 0.14, P.woodlight);
      g.box(x, y + 0.06, z + 0.18, w, 0.07, 0.14, P.woodlight);
      for (const dx of [-0.26, 0.25]) g.box(x + dx, y + 0.23, z + 0.18, 0.11, 0.07, 0.06, P.window2);
      g.box(x, y - h * 0.5 - 0.05, z + 0.17, w + 0.36, 0.15, 0.3, P.stone2);
      // louvred shutters with iron hinges
      for (const sign of [-1, 1]) {
        const xx = x + sign * 0.49;
        g.box(xx, y + 0.01, z + 0.11, 0.21, 0.83, 0.06, P.shutter);
        for (let j = 0; j < 7; j++) g.box(xx, y + 0.06 + j * 0.095, z + 0.151, 0.19, 0.018, 0.016, P.shutter2);
        for (const yy of [0.14, 0.61]) g.box(xx, y + yy, z + 0.166, 0.15, 0.034, 0.017, P.metal);
      }
    };
    frontWindow(HX - 1.43, 1.5, FR + 0.06);
    frontWindow(HX + 1.43, 1.5, FR + 0.06);
    for (const x of [HX - 1.46, HX + 1.47]) {
      g.box(x, 0.91, FR + 0.38, 0.82, 0.25, 0.38, P.woodlight);
      for (let k = 0; k < 5; k++) {
        const xx = x + (k - 2) * 0.14;
        g.cyl([xx, 1.04, FR + 0.44], [xx, 1.34 + R.random() * 0.22, FR + 0.44], 0.021, P.leaf, 5);
        g.ell(xx, 1.4, FR + 0.44, 0.07, 0.06, 0.07, R.choice([P.pink, P.white, P.gold]), 6, 3);
      }
    }
    // side window
    const sx = HX + 1.97;
    g.box(sx + 0.03, 1.52, HZ - 0.35, 0.1, 1.07, 0.89, P.wooddark);
    g.box(sx + 0.12, 1.55, HZ - 0.35, 0.09, 0.91, 0.75, P.window);
    g.box(sx + 0.18, 1.56, HZ - 0.35, 0.08, 0.94, 0.065, P.woodlight);
    g.box(sx + 0.18, 1.56, HZ - 0.35, 0.08, 0.07, 0.79, P.woodlight);
  }
  if (part !== 'porch') {
    // attic arched window with a flower box
    g.box(HX, 2.86, FR + 0.015, 0.75, 0.65, 0.085, P.wooddark);
    g.ell(HX, 3.5, FR + 0.016, 0.375, 0.36, 0.042, P.wooddark, 12, 6);
    g.box(HX, 2.9, FR + 0.07, 0.57, 0.59, 0.035, P.window);
    g.ell(HX, 3.48, FR + 0.07, 0.285, 0.27, 0.025, P.window, 12, 6);
    g.box(HX, 2.9, FR + 0.1, 0.055, 0.83, 0.025, P.woodlight);
    g.box(HX, 3.38, FR + 0.11, 0.59, 0.055, 0.028, P.woodlight);
    g.box(HX, 2.84, FR + 0.11, 0.9, 0.1, 0.2, P.stone2);
    for (let j = 0; j < 6; j++) {
      const xx = HX + (j - 2.5) * 0.13;
      g.cyl([xx, 2.86, FR + 0.23], [xx, 3.02, FR + 0.23], 0.012, P.leaf, 4);
      g.ell(xx, 3.03, FR + 0.23, 0.06, 0.04, 0.055, R.choice([P.white, P.gold, P.pink]), 6, 3);
    }
  }
  if (part !== 'roof') {
    // porch: stone deck, posts, striped awning with a scalloped edge, steps, a little table
    g.box(HX, 0.18, FR + 0.85, 3.8, 0.19, 1.45, P.stone2);
    for (const z of [FR + 0.36, FR + 1.18]) g.box(HX, 0.22, z, 3.9, 0.06, 0.16, P.stone);
    for (let j = 0; j < 11; j++) g.box(HX - 1.9 + j * 0.38, 0.21, FR + 1.58, 0.012, 0.14, 0.016, P.stone);
    for (const xx of [HX - 1.82, HX + 1.82]) g.cyl([xx, 0.32, FR + 1.49], [xx, 2.48, FR + 1.49], 0.1, P.woodlight, 8);
    g.box(HX, 2.18, FR + 1.87, 4.12, 0.08, 0.1, P.woodlight);
    for (let stripe = 0; stripe < 12; stripe++) {
      const ax = HX - 2.19 + (stripe * 4.38) / 12, bx = ax + 4.38 / 12;
      const col = stripe % 2 ? P.white : P.walls;
      g.quad([ax, 2.66, FR + 0.74], [ax, 2.35, FR + 1.91], [bx, 2.35, FR + 1.91], [bx, 2.66, FR + 0.74], col);
      g.ell((ax + bx) / 2, 2.34, FR + 1.9, 0.19, 0.1, 0.04, col, 7, 3);
    }
    for (let i = 0; i < 7; i++) g.box(HX - 2.08 + i * 0.69, 2.38, FR + 1.81, 0.055, 0.06, 0.14, P.roof3);
    for (let i = 0; i < 3; i++) g.box(HX + 0.05, 0.1 - i * 0.065, FR + 1.73 + i * 0.32, 1.6, 0.11, 0.38, P.stone2);
    // Match the compact first floor and keep the entry visible past the chair.
    const porchXf = g.xf;
    if (part==='porch') g.xf = p => porchXf!([HX+1.2+(p[0]-HX-1.2)*.65,.32+(p[1]-.32)*.65,FR+1.24+(p[2]-FR-1.24)*.65]);
    g.cyl([HX + 1.2, 0.34, FR + 1.24], [HX + 1.2, 1.07, FR + 1.24], 0.065, P.wooddark, 6);
    g.cyl([HX + 1.2, 1.06, FR + 1.24], [HX + 1.2, 1.11, FR + 1.24], 0.47, P.woodlight, 10);
    g.ell(HX + 1.19, 1.15, FR + 1.2, 0.11, 0.07, 0.1, P.white);
    g.ell(HX + 1.4, 1.15, FR + 1.12, 0.09, 0.07, 0.1, P.white);
    for (const dx of [-0.29, 0.29]) g.box(HX + 0.57 + dx, 0.35, FR + 1.19, 0.08, 0.7, 0.08, P.wooddark);
    g.box(HX + 0.57, 0.7, FR + 1.19, 0.72, 0.12, 0.45, P.woodlight);
    g.box(HX + 0.57, 0.89, FR + 0.95, 0.74, 0.55, 0.1, P.wood);
    g.xf = porchXf;
    // vines climbing the porch posts
    for (const [x, z] of [[HX - 1.82, FR + 1.5], [HX + 1.82, FR + 1.5], [HX + 1.9, FR + 0.13]]) {
      for (let j = 0; j < 16; j++) {
        const yy = 0.34 + j * 0.125, xx = x + 0.07 * Math.sin(j * 0.95);
        g.cyl([xx, yy, z], [x + 0.07 * Math.sin((j + 1) * 0.95), yy + 0.125, z], 0.017, P.leaf, 4);
        g.leaf([xx, yy, z], [xx + (j % 2 ? -1 : 1) * 0.2, yy + 0.07, z + 0.07], 0.09, R.choice([P.leaf2, P.leaf3]));
        if (j % 4 === 0) g.ell(xx + 0.13, yy + 0.1, z + 0.08, 0.048, 0.045, 0.05, P.white, 6, 3);
      }
    }
    // pots of flowers on the porch
    for (const [x, z] of [[HX - 1.52, FR + 1.8], [HX + 1.4, FR + 1.84]]) {
      pottery(g, x, 0.24, z);
      for (let j = 0; j < 7; j++) {
        const xx = x + R.uniform(-0.19, 0.19), zz = z + R.uniform(-0.16, 0.16), yy = R.uniform(0.82, 0.99);
        g.cyl([xx, 0.6, zz], [xx, yy, zz], 0.014, P.leaf, 4);
        g.ell(xx, yy, zz, 0.065, 0.05, 0.065, R.choice([P.white, P.gold, P.pink]), 7, 3);
      }
    }
  }
  g.xf = null;
}

/** Cottage-frame point → world, for a cottage at (cx, cz) turned by rot. */
export function cottageToWorld(cx: number, cz: number, rot: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [cx + lx * c + lz * s, cz - lx * s + lz * c];
}

// ---------- fence, beds, lanterns ----------
export function fence(g: Geo, corners: [number, number][], gateX: number | null) {
  // slim post-and-rail fence after the reference art: square posts with a small cap, two thin rails
  const post = (x: number, z: number) => {
    g.box(x, 0, z, 0.1, 0.56, 0.1, P.wood);
    g.box(x, 0.56, z, 0.13, 0.04, 0.13, P.woodlight);
  };
  const rails = (x1: number, z1: number, x2: number, z2: number) => {
    for (const h of [0.26, 0.46]) g.cyl([x1, h, z1], [x2, h, z2], 0.035, P.woodmid, 5);
  };
  for (let e = 0; e < corners.length; e++) {
    const a = corners[e], b = corners[(e + 1) % corners.length];
    const isGate = gateX !== null && e === 2; // the front edge has the gate
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.04));
    const at = (k: number): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    for (let k = 0; k <= n; k++) {
      const [x, z] = at(k);
      if (!(isGate && Math.abs(x - gateX!) < 0.45)) post(x, z);
      if (k === n) continue;
      const [x2, z2] = at(k + 1);
      if (isGate && Math.min(Math.abs(x - gateX!), Math.abs(x2 - gateX!)) < 0.6) continue;
      rails(x, z, x2, z2);
    }
  }
}

/**
 * A planting plot after the reference art: warm sandy soil (the soil mesh itself is the World's) edged with a
 * low rounded log border and a few pebbles, with tiny leaf tufts at two corners. No tall boards.
 */
export function bed(g: Geo, r: Rand, x: number, z: number, size: number, y0 = 0) {
  const h = size / 2 + 0.03, top = y0 + 0.16; // the border sits level with the soil top
  for (const sign of [-1, 1]) {
    g.cyl([x - h, top, z + sign * h], [x + h, top, z + sign * h], 0.045, r.choice([P.woodlight, P.woodmid]), 6);
    g.cyl([x + sign * h, top, z - h], [x + sign * h, top, z + h], 0.045, r.choice([P.woodlight, P.woodmid]), 6);
  }
  for (const [sx, sz] of [[-1, -1], [1, 1]] as const) foliage(g, r, x + sx * (h + 0.02), y0 + 0.08, z + sz * (h + 0.02), 0.07);
  for (let k = 0; k < 4; k++) {
    g.ell(x + r.uniform(-0.4, 0.4) * size, y0 + 0.2, z + r.uniform(-0.4, 0.4) * size, r.uniform(0.02, 0.035), 0.014, 0.022, r.choice([P.stone, P.stone2]), 5, 3);
  }
}

/** A continuous raised patch of garden soil (half sizes hx, hz) with a soft rounded rim and a few pebbles. */
export function sandField(g: Geo, r: Rand, hx: number, hz: number, x = 0, z = 0) {
  // Tilled earth, not a slab: a fine mesh of small facets with gently lifted vertices and close sand tones,
  // so light catches the surface unevenly. Facets are far smaller than a plot and coloured at random per
  // triangle, so no tiles or plot grid can be read in it.
  const top = 0.1, step = 0.17, sand = ['#7a5236', '#734d33', '#80573a', '#6c482f', '#7d5538']; // rich garden soil
  for (const c of sand) g.earth.add(c);
  const nx = Math.ceil((hx * 2) / step), nz = Math.ceil((hz * 2) / step);
  const lift: number[][] = [];
  for (let i = 0; i <= nx; i++) { lift.push([]); for (let j = 0; j <= nz; j++) {
    const edge = i === 0 || j === 0 || i === nx || j === nz;
    lift[i].push(edge ? 0 : r.uniform(0, 0.011)); } }
  const P3 = (i: number, j: number): V3 => {
    const jx = i > 0 && i < nx ? r.uniform(-0.04, 0.04) : 0, jz = j > 0 && j < nz ? r.uniform(-0.04, 0.04) : 0;
    return [x - hx + (i * 2 * hx) / nx + jx, top + lift[i][j], z - hz + (j * 2 * hz) / nz + jz];
  };
  const pts: V3[][] = [];
  for (let i = 0; i <= nx; i++) { pts.push([]); for (let j = 0; j <= nz; j++) pts[i].push(P3(i, j)); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = pts[i][j + 1], b = pts[i + 1][j + 1], c = pts[i + 1][j], d = pts[i][j];
    if (r.random() < 0.5) { g.tri(a, b, c, r.choice(sand)); g.tri(a, c, d, r.choice(sand)); }
    else { g.tri(a, b, d, r.choice(sand)); g.tri(b, c, d, r.choice(sand)); }
  }
  // crumbs of darker soil, small clods and a few pebbles
  for (let k = 0; k < 90; k++) g.ell(x + r.uniform(-hx, hx) * 0.97, top + 0.012, z + r.uniform(-hz, hz) * 0.97, r.uniform(0.015, 0.03), 0.01, r.uniform(0.012, 0.025), r.choice(['#5e3e28', '#8a6243', '#664430']), 5, 2);
  for (let k = 0; k < 26; k++) { const sz = r.uniform(0.035, 0.06); g.ell(x + r.uniform(-hx, hx) * 0.95, top + sz * 0.3, z + r.uniform(-hz, hz) * 0.95, sz, sz * 0.6, sz * 0.8, r.choice(['#86603f', '#6a462f']), 6, 3); }
  // rounded rim where the sand meets the lawn
  const edge = (a: V3, b: V3) => g.cyl(a, b, 0.06, '#5a3c28', 6);
  edge([x - hx, top - 0.02, z - hz], [x + hx, top - 0.02, z - hz]); edge([x + hx, top - 0.02, z - hz], [x + hx, top - 0.02, z + hz]);
  edge([x + hx, top - 0.02, z + hz], [x - hx, top - 0.02, z + hz]); edge([x - hx, top - 0.02, z + hz], [x - hx, top - 0.02, z - hz]);
  for (let k = 0; k < 14; k++) g.ell(x + r.uniform(-hx, hx), top + 0.02, z + r.uniform(-hz, hz), r.uniform(0.02, 0.04), 0.016, 0.025, r.choice([P.stone, P.stone2]), 5, 3);
  // tufts of grass creeping in along the edge
  for (let k = 0; k < 22; k++) { const side = r.random() < 0.5, t = r.uniform(-1, 1), o = r.random() < 0.5 ? -1 : 1;
    foliage(g, r, side ? x + o * (hx - 0.06) : x + t * hx * 0.95, top + 0.03, side ? z + t * hz * 0.95 : z + o * (hz - 0.06), 0.06); }
}

/**
 * The lighthouse keeper's hut: a small, plain whitewashed cottage (one room) with a pitched slate roof, a
 * plank door, one lit window and a stubby chimney. Deliberately simpler than the manor cottage.
 * Ground-contact centre at (x, y, z), turned by rot about Y.
 */
export function keeperHut(g: Geo, x: number, y: number, z: number, rot = 0) {
  const m = g.mark(), w = 1.3, d = 1.0, h = 0.85, ridge = 0.6;
  g.box(0, 0, 0, w + 0.12, 0.12, d + 0.12, P.stone);                 // stone footing
  g.box(0, 0.12, 0, w, h, d, P.walls2);                               // whitewashed walls
  // gable ends
  for (const s of [-1, 1]) g.tri([-w / 2, 0.12 + h, s * d / 2], [w / 2, 0.12 + h, s * d / 2], [0, 0.12 + h + ridge, s * d / 2], P.walls);
  // slate roof: two slopes with a small overhang, and a ridge cap
  const eave = 0.12 + h - 0.04, o = 0.14;
  for (const s of [-1, 1]) g.quad([s * (w / 2 + o), eave, -(d / 2 + o)], [0, 0.12 + h + ridge + 0.02, -(d / 2 + o)], [0, 0.12 + h + ridge + 0.02, d / 2 + o], [s * (w / 2 + o), eave, d / 2 + o], '#5f6a78');
  g.box(0, 0.12 + h + ridge - 0.01, 0, 0.08, 0.06, d + 2 * o, '#4b5462');
  // door and one window on the front (+z), chimney at the back
  g.box(-0.3, 0.12, d / 2 + 0.01, 0.32, 0.56, 0.04, P.wood);
  g.box(0.3, 0.42, d / 2 + 0.01, 0.3, 0.26, 0.04, P.window);
  g.box(0.3, 0.4, d / 2 + 0.03, 0.36, 0.04, 0.06, P.woodlight);       // sill
  g.box(0.38, 0.12 + h + 0.15, -0.2, 0.18, 0.55, 0.18, P.stone2);
  const c = Math.cos(rot), s = Math.sin(rot);
  g.transformSince(m, ([px, py, pz]) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
}

/** Lawn detail: grass tufts, small patches of daisies and buttercups through spring and summer, fallen leaves after that. */
export function lawnDetail(g: Geo, r: Rand, R: Outline, blocked: (x: number, z: number) => boolean, y = 0, season: Season = 'summer') {
  const [G1, G2, G3, LIP] = GRASS_BY_SEASON[season], blades = [G1, G3, LIP, G2], winter = season === 'winter';
  for (let k = 0; k < 230; k++) {
    const a = r.random() * Math.PI * 2, rad = R(a) * Math.sqrt(r.random()) * 0.9, x = rad * Math.cos(a), z = rad * Math.sin(a);
    if (blocked(x, z)) continue;
    grassTuft(g, r, [x, y, z], r.uniform(0.08, 0.17), blades);
    // autumn leaves and spring petals lying where the wind left them
    if (season === 'autumn' || season === 'spring') for (let i = 0; i < 9; i++) {
      const t = r.uniform(0, 6.283), q = r.uniform(0.05, 0.75), s = season === 'autumn' ? r.uniform(0.07, 0.12) : r.uniform(0.035, 0.055);
      const lx = x + Math.cos(t) * q, lz = z + Math.sin(t) * q, tones = season === 'autumn' ? ['#d9822b', '#c4542a', '#e0b040', '#b86a2c'] : ['#f9d3de', '#f4b6c8', '#fff1f4'];
      if (!blocked(lx, lz)) ivyLeaf(g, [lx, y + 0.022, lz], [Math.cos(t * 3), 0, Math.sin(t * 3)], [0, 1, 0], s, r.choice(tones), r.choice(tones));
    }
    if (winter) {
      // what autumn left behind
      const own = new Rand(r.seed);
      if (k % 3 === 0) for (let i = 0; i < 4; i++) {
        const t = own.uniform(0, 6.283), q = own.uniform(0.05, 0.5), lx = x + Math.cos(t) * q, lz = z + Math.sin(t) * q, tone = own.choice(SHED);
        if (!blocked(lx, lz)) ivyLeaf(g, [lx, y + 0.02, lz], [Math.cos(t * 3), 0, Math.sin(t * 3)], [0, 1, 0], own.uniform(0.06, 0.1), tone, tone);
      }
      continue;
    }
    if (r.random() < (season === 'summer' ? 0.62 : 0.5) || season === 'autumn') continue;
    const gold = r.random() < (season === 'spring' ? 0.45 : 0.15), f = 2 + Math.floor(r.random() * 4);
    for (let i = 0; i < f; i++) {
      const p: V3 = [x + r.uniform(-0.17, 0.17), y + r.uniform(0.05, 0.11), z + r.uniform(-0.17, 0.17)];
      g.cyl([p[0], y, p[2]], p, 0.005, LIP, 3);
      starFlower(g, r, p, [r.uniform(-0.3, 0.3), 1, r.uniform(-0.1, 0.5)], r.uniform(0.032, 0.046), gold ? '#ffdc62' : '#fffaf0', gold ? '#d59a2c' : P.gold);
    }
  }
}

/** Flat stepping stones along a straight line (garden aisles), slightly irregular like the reference path. */
export function steppingStones(g: Geo, r: Rand, a: [number, number], b: [number, number], gap = 0.42, y = 0.012) {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap)), stones: PavingStone[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    stones.push({ x: a[0] + (b[0] - a[0]) * t + r.uniform(-0.03, 0.03), z: a[1] + (b[1] - a[1]) * t + r.uniform(-0.03, 0.03), r: r.uniform(0.13, 0.16) });
  }
  paveStones(g, r, stones, y);
}

export { lantern };

// ---------- trees, ground cover ----------
// Storybook trees after the user's reference art (BD-294): a short flared trunk forking into visible limbs,
// under a wide dome of soft low-poly lobes. Each lobe takes one colour family; its faces are painted
// darker underneath and lighter on top (five steps), so the crown reads as one rounded volume.
export type Ramp = [string, string, string, string, string];
const LOBE = new IcosahedronGeometry(1, 2);
/** A coarser lobe (80 faces) for small, numerous things like ground-cover bushes. */
const LOBE_SMALL = new IcosahedronGeometry(1, 1);
const rampCache = new Map<string, Ramp>();
/** Five shades around a base leaf colour: underside .. sunlit top, slightly richer than the base. */
export function leafRamp(base: string): Ramp {
  let ramp = rampCache.get(base);
  if (ramp) return ramp;
  const hsl = { h: 0, s: 0, l: 0 };
  new Color(base).getHSL(hsl);
  const c = new Color();
  ramp = [-0.17, -0.09, 0, 0.07, 0.13].map((dl, i) =>
    '#' + c.setHSL(hsl.h + (i - 2) * 0.008, Math.min(1, hsl.s + 0.06), Math.min(0.92, Math.max(0.08, hsl.l + dl))).getHexString()) as Ramp;
  rampCache.set(base, ramp);
  return ramp;
}
/** Which triangle corners share a point, so a jittered lobe stays closed. */
function sharedCorners(geo: IcosahedronGeometry): number[] {
  const pos = geo.getAttribute('position'), seen = new Map<string, number>(), out: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, seen.size);
    out.push(seen.get(k)!);
  }
  return out;
}
const LOBE_CORNERS = sharedCorners(LOBE), LOBE_SMALL_CORNERS = sharedCorners(LOBE_SMALL);
/** How far foliage is lit as one round mass. */
export const LEAFY = .7;
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3();
/** The direction of a lobe's surface at `p`, mixed with the facet's own by `round`. */
function swell(p: V3, c: V3, rad: V3, face: Vector3, round: number): V3 {
  const x = (p[0] - c[0]) / rad[0] ** 2, y = (p[1] - c[1]) / rad[1] ** 2, z = (p[2] - c[2]) / rad[2] ** 2, k = round / (Math.hypot(x, y, z) || 1);
  return [x * k + face.x * (1 - round), y * k + face.y * (1 - round), z * k + face.z * (1 - round)];
}
/**
 * One soft lobe: an icosphere with gentle per-vertex jitter, faces coloured by how much they look up. `round` above 0
 * lights it as a rounded mass (1 = no facets at all), which is what foliage wants.
 */
export function lobe(g: Geo, r: Rand, c: V3, rad: V3, ramp: Ramp, jitter = 0.045, under = 0.82, coarse = false, round = 0) {
  const pos = (coarse ? LOBE_SMALL : LOBE).getAttribute('position');
  const corner = coarse ? LOBE_SMALL_CORNERS : LOBE_CORNERS, scale: number[] = [];
  const v = (i: number): V3 => {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), m = scale[corner[i]] ??= 1 + r.uniform(-jitter, jitter);
    return [c[0] + x * rad[0] * m, c[1] + (y < 0 ? y * under : y) * rad[1] * m, c[2] + z * rad[2] * m];
  };
  for (let i = 0; i < pos.count; i += 3) {
    const a = v(i), b = v(i + 1), d = v(i + 2);
    const face = _b.fromArray(b).sub(_a.fromArray(a)).cross(_c.fromArray(d).sub(_a)).normalize(), ny = face.y;
    const step = Math.max(0, Math.min(4, Math.round((ny * 0.5 + 0.5) * 4 + r.uniform(-0.22, 0.22) * (1 - round * 0.6)))), color = ramp[step];
    if (!round) { g.tri(a, b, d, color); continue; }
    g.soft(a, b, d, color, [swell(a, c, rad, face, round), swell(b, c, rad, face, round), swell(d, c, rad, face, round)]);
  }
}
/** A crown's lobe: centre and half sizes. */
export interface Lobe { c: V3; rad: V3 }
/** Whether a point on `own` lies inside a neighbouring lobe. */
const buried = (lobes: readonly Lobe[], p: V3, own: Lobe) => lobes.some(l => l !== own && ((p[0] - l.c[0]) / l.rad[0]) ** 2 + ((p[1] - l.c[1]) / l.rad[1]) ** 2 + ((p[2] - l.c[2]) / l.rad[2]) ** 2 < 1);
/** Loose leaves over a crown, so its outline breaks up into foliage. Points buried in a neighbouring lobe are skipped. */
export function crownLeaves(g: Geo, r: Rand, lobes: readonly Lobe[], ramp: Ramp, size: number, perLobe: number) {
  for (const l of lobes) for (let i = 0; i < perLobe; i++) {
    const y = r.uniform(-.75, .98), a = r.uniform(0, 6.283), q = Math.sqrt(1 - y * y), d: V3 = [q * Math.cos(a), y, q * Math.sin(a)];
    const under = y < 0 ? .84 : 1, at: V3 = [l.c[0] + d[0] * l.rad[0], l.c[1] + d[1] * l.rad[1] * under, l.c[2] + d[2] * l.rad[2]];
    const t = a + r.uniform(-1.2, 1.2), droop = r.uniform(-.9, -.45), turn = Math.sqrt(1 - droop * droop);
    if (buried(lobes, at, l)) continue;
    const lit = Math.max(1, Math.min(4, Math.round(y * 1.4 + 2.4 + r.uniform(-.4, .4))));
    ivyLeaf(g, at, [Math.cos(t) * turn, droop, Math.sin(t) * turn], d, size * r.uniform(.75, 1.25), ramp[lit], ramp[lit - 1]);
  }
}
/**
 * A drift of blossom as soft clumps: a broad mass with three puffs swelling out of its back and four smaller ones round its rim,
 * sunk deep enough to read as one cloud rather than separate balls.
 */
export function blossomPuffs(r: Rand, l: Lobe): Lobe[] {
  const [w, h, d] = l.rad, turn = r.uniform(0, Math.PI * 2), puffs: Lobe[] = [{ c: l.c, rad: [w * .82, h * .84, d * .82] }];
  for (let i = 0; i < 7; i++) {
    const high = i < 3, a = turn + (high ? i / 3 : .1 + i / 4) * Math.PI * 2 + r.uniform(-.2, .2), q = high ? r.uniform(.34, .5) : r.uniform(.58, .68), size = w * (high ? r.uniform(.42, .54) : r.uniform(.34, .46));
    puffs.push({ c: [l.c[0] + Math.cos(a) * w * q, l.c[1] + h * (high ? r.uniform(.3, .5) : r.uniform(-.24, .16)), l.c[2] + Math.sin(a) * d * q], rad: [size, size * .82, size] });
  }
  return puffs;
}
/** A light sprinkle of open flowers over a crown in blossom; its lobes carry the colour. */
function crownBlossom(g: Geo, r: Rand, lobes: readonly Lobe[], ramp: Ramp, size: number) {
  const n = 3, pale = [ramp[2], ramp[3], ramp[4], '#fdeaf0', '#fff4f6'];
  for (const l of lobes) for (let i = 0; i < n; i++) {
    const y = 1 - 1.8 * (i + .5) / n, a = i * 2.399963 + r.uniform(-.5, .5), q = Math.sqrt(1 - y * y), d: V3 = [q * Math.cos(a), y, q * Math.sin(a)];
    const at: V3 = [l.c[0] + d[0] * l.rad[0], l.c[1] + d[1] * l.rad[1] * (y < 0 ? .84 : 1), l.c[2] + d[2] * l.rad[2]];
    if (buried(lobes, at, l)) continue;
    const lit = Math.max(0, Math.min(4, Math.round(y * 1.5 + 2.2 + r.uniform(-.7, .7))));
    starFlower(g, r, [at[0] + d[0] * .012, at[1] + d[1] * .012, at[2] + d[2] * .012], d, size * r.uniform(.8, 1.15), pale[lit], '#e07a9c');
  }
}
/** Leaves that never fell: straw, tan and dull bronze, a few steps from the winter lawn so the two belong together. */
export const WITHERED = ['#c2a468', '#b19259', '#cdb47e', '#a88f5c', '#b99a62'];
/** Weathered bark for the winter's bare wood: grey-brown, never red. */
export const REST_BARK = ['#75644f', '#8c795d', '#a59070'] as const;
/** What still hangs on a resting tree, dull gold through bronze-olive. */
const HELD = ['#c8a56c', '#bb965f', '#cfb07a', '#b89f6c'];
const MOSS = ['#7f8a55', '#8a955e', '#75814e'];
/** What lies under it, a shade deeper so it reads against the grass. */
const SHED = ['#b0854c', '#a57a48', '#bf9759', '#997246', '#c7a468'];
/** A cushion of leaves that stayed on the twig: a small soft lobe with a ragged coat. */
export function heldLeaves(g: Geo, r: Rand, c: V3, rad: V3, base: string, leaf: number, n = 12) {
  const ramp = leafRamp(base), l = { c, rad };
  lobe(g, r, c, [rad[0] * .9, rad[1] * .9, rad[2] * .9], [mixHex(ramp[0], '#5a5238', .3), ramp[0], ramp[1], ramp[2], ramp[3]], .08, .8, true, LEAFY);
  crownLeaves(g, r, [l], ramp, leaf, n);
}
/** The carpet a tree or bush has shed: overlapping leaves thickest at the foot, with straw coming up through them. */
export function leafLitter(g: Geo, r: Rand, x: number, y: number, z: number, reach: number, n: number, tones: readonly string[] = SHED) {
  for (let k = 0; k < n; k++) {
    const a = k * 2.399963 + r.uniform(-.3, .3), q = reach * (.16 + .84 * ((k + .5) / n) ** .8), t = r.uniform(0, 6.283), tone = r.choice(tones);
    ivyLeaf(g, [x + Math.cos(a) * q, y + .016 + r.uniform(0, .012), z + Math.sin(a) * q], [Math.cos(t), 0, Math.sin(t)], [r.uniform(-.15, .15), 1, r.uniform(-.15, .15)], r.uniform(.075, .115), tone, mixHex(tone, '#8a7448', .25));
  }
}
/** Red berries in twos and threes over the sunny side of a bush or crown. */
export function berries(g: Geo, r: Rand, c: V3, rad: V3, n: number, size: number) {
  for (let i = 0; i < n; i++) {
    const y = r.uniform(-.1, .9), a = r.uniform(0, 6.283), q = Math.sqrt(1 - y * y), at: V3 = [c[0] + q * Math.cos(a) * rad[0] * 1.08, c[1] + y * rad[1] * 1.08, c[2] + q * Math.sin(a) * rad[2] * 1.08];
    for (let k = 0; k < 2 + i % 2; k++) g.ell(at[0] + r.uniform(-1, 1) * size, at[1] + r.uniform(-1, 1) * size, at[2] + r.uniform(-1, 1) * size, size * .66, size * .66, size * .66, k ? '#c8382f' : '#dc4b3a', 4, 2);
  }
}
/**
 * An old tree at rest. It keeps the round outline of its summer crown: boughs that sag and turn up again, cushions of dull
 * gold leaves still holding on to about half of them, fine twigs between. Moss on the roots and boughs and a ball or two
 * of mistletoe carry the lawn's green up into the wood, and the leaves it has dropped lie in a carpet round its foot.
 */
function bareTree(g: Geo, r: Rand, x: number, y: number, z: number, s: number): Lobe[] {
  const bark = REST_BARK, lean = r.uniform(0, 6.283), c = Math.cos(lean), d = Math.sin(lean), hue = r.choice(HELD);
  const on = (out: number, side: number, up: number): V3 => [x + (c * out - d * side) * s, y + up * s, z + (d * out + c * side) * s];
  const trunk = [on(0, 0, 0), on(.07, .03, .55), on(.02, .1, 1.1), on(-.1, .04, 1.6), on(-.08, -.07, 2.1), on(.05, -.07, 2.5)];
  limb(g, r, trunk, .26 * s, .09 * s, bark, 10, .6, 4);
  const crown: V3 = [x, y + 2.75 * s, z], ends: { at: V3; out: V3 }[] = [];
  const tip = (at: V3, out: V3) => { ends.push({ at, out }); };
  for (const [turn, from, up, len, thick] of [[.2, 2, .72, 1.34, .105], [2.4, 2, .8, 1.3, .1], [4.3, 3, .55, 1.26, .098], [1.3, 3, .66, 1.22, .09], [3.4, 4, .62, 1.12, .084], [5.4, 4, .58, 1.16, .084]]) {
    const a = lean + turn + r.uniform(-.2, .2), h = Math.cos(up);
    spray(g, r, trunk[from], [Math.cos(a) * h, Math.sin(up), Math.sin(a) * h], len * s, thick * s, bark, 2, tip);
  }
  spray(g, r, trunk[5], unit([c * .25, 1, d * .25]), .8 * s, .085 * s, bark, 2, tip);
  // the leaves that stayed: loose tufts on neighbouring twig ends, whole boughs of them with bare wood between
  const tufts: V3[] = [];
  for (const { at } of ends) if (tufts.length < 13 && tufts.every(o => Math.hypot(o[0] - at[0], o[1] - at[1], o[2] - at[2]) > .66 * s)) tufts.push(at);
  const leaf = (p: V3, out: V3, size: number) => {
    const a = Math.atan2(out[2], out[0]) + r.uniform(-1.1, 1.1), high = (p[1] - crown[1]) / s, tone = mixHex(r.choice([hue, hue, r.choice(HELD)]), high > 0 ? '#dcc89c' : '#8f8a5e', Math.min(.4, .1 + Math.abs(high) * .4));
    ivyLeaf(g, p, unit([Math.cos(a) * .6, -.8, Math.sin(a) * .6]), unit([out[0] * .7, .7, out[2] * .7]), size, tone, mixHex(tone, '#8a7448', .16));
  };
  for (const { at, out } of ends) {
    const near = Math.min(...tufts.map(o => Math.hypot(o[0] - at[0], o[1] - at[1], o[2] - at[2]))) / s, n = near < .38 ? 7 : r.random() < .3 ? 1 : 0;
    for (let k = 0; k < n; k++) leaf([at[0] + r.uniform(-.12, .12) * s, at[1] + r.uniform(-.12, .09) * s, at[2] + r.uniform(-.12, .12) * s], out, r.uniform(.11, .16) * s);
  }
  // mistletoe on the upper boughs, moss over the roots and up the shaded side
  for (let k = 0; k < 2; k++) { const a = lean + 1.1 + k * 2.9, q = r.uniform(.55, .8) * s, w = r.uniform(.17, .22) * s, p: V3 = [x + Math.cos(a) * q, y + r.uniform(2.35, 2.75) * s, z + Math.sin(a) * q]; heldLeaves(g, r, p, [w, w * .92, w], MOSS[k], .1 * s, 26); }
  for (let k = 0; k < 7; k++) { const a = lean + k * .9, q = r.uniform(.25, .4) * s, w = r.uniform(.12, .2) * s; lobe(g, r, [x + Math.cos(a) * q, y + .02 * s, z + Math.sin(a) * q], [w, w * .55, w], leafRamp(MOSS[k % 3]), .08, .4, true, LEAFY); }
  for (let k = 0; k < 4; k++) { const p = trunk[1 + (k >> 1)], a = lean + 2.6 + k * .5, q = (.2 - k * .015) * s; lobe(g, r, [p[0] + Math.cos(a) * q, p[1] + (k % 2 ? .22 : -.1) * s, p[2] + Math.sin(a) * q], [.085 * s, .17 * s, .085 * s], leafRamp(MOSS[(k + 1) % 3]), .08, 1, true, LEAFY); }
  leafLitter(g, r, x, y, z, 1.7 * s, Math.round(80 * Math.min(1.3, Math.max(.6, s))));
  for (let k = 0; k < 6; k++) { const a = r.uniform(0, 6.283), q = r.uniform(.5, 1.3) * s; grassTuft(g, r, [x + Math.cos(a) * q, y, z + Math.sin(a) * q], r.uniform(.13, .2), ['#c9ba84', '#b3a769', '#9ca05a']); }
  return [{ c: [x, y + 2.9 * s, z], rad: [1.7 * s, 1.1 * s, 1.6 * s] }];
}
/**
 * A broadleaf tree. `leaves` is the season's palette: each tree takes one colour from it (so autumn mixes
 * orange, gold and green trees, spring brings blossom), and its lobes are shaded from that colour.
 * Footprint and height stay close to the previous tree (crown radius about 2·s, top about 4.4·s).
 */
export function tree(g: Geo, outer: Rand, x: number, z: number, s: number, leaves: string[], winter = false, y = 0): Lobe[] {
  const r = new Rand(Math.floor(outer.random() * 4294967296)); // one draw from the caller, so its later layout is stable
  const base = r.choice(leaves), ramp = leafRamp(base), tint = new Color(base), inFlower = tint.b > tint.g; // a pink tree is one in flower
  if (winter) return bareTree(g, r, x, y, z, s);
  const bark = P.wood, barkDark = P.wooddark;
  g.cyl([x, y, z], [x + 0.03 * s, y + 1.35 * s, z], 0.3 * s, bark, 9, 0.2 * s);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.047 + 0.35;
    g.cyl([x, y + 0.36 * s, z], [x + 0.52 * s * Math.cos(a), y + 0.02, z + 0.46 * s * Math.sin(a)], 0.1 * s, barkDark, 5, 0.035 * s);
  }
  // four curved limbs reaching most of the way to the crown's edge
  const turn = r.uniform(0, Math.PI * 2);
  for (let k = 0; k < 4; k++) {
    const a = turn + k * (Math.PI / 2) + r.uniform(-0.3, 0.3), ca = Math.cos(a), sa = Math.sin(a) * 0.9;
    const mid: V3 = [x + ca * 0.5 * s, y + 1.75 * s, z + sa * 0.5 * s];
    g.cyl([x, y + 1.15 * s, z], mid, 0.15 * s, bark, 6, 0.1 * s);
    g.cyl(mid, [x + ca * 1.05 * s, y + 2.3 * s, z + sa * 1.05 * s], 0.1 * s, bark, 6, 0.05 * s);
  }
  const crowns: Lobe[] = [], crown = (c: V3, rad: V3) => { crowns.push({ c, rad }); if (!inFlower) lobe(g, r, c, rad, ramp, 0.045, 0.82, false, LEAFY); };
  const cy = y + 2.75 * s, ph = r.uniform(0, 1);
  for (let k = 0; k < 6; k++) {
    const a = ((k + ph) / 6) * Math.PI * 2 + r.uniform(-0.2, 0.2), d = r.uniform(1.1, 1.25) * s, sz = r.uniform(0.72, 0.82) * s;
    crown([x + Math.cos(a) * d, cy + r.uniform(-0.05, 0.12) * s, z + Math.sin(a) * d * 0.9], [sz, sz * 0.88, sz]);
  }
  for (let k = 0; k < 4; k++) {
    const a = ((k + ph + 0.5) / 4) * Math.PI * 2, sz = r.uniform(0.78, 0.88) * s;
    crown([x + Math.cos(a) * 0.65 * s, cy + 0.6 * s, z + Math.sin(a) * 0.65 * s * 0.9], [sz, sz * 0.78, sz]);
  }
  crown([x, cy + 1.05 * s, z], [0.8 * s, 0.55 * s, 0.76 * s]);
  if (inFlower) {
    const puffs = crowns.flatMap(l => blossomPuffs(r, l));
    for (const p of puffs) lobe(g, r, p.c, p.rad, ramp, .05, .84, true, LEAFY);
    crownBlossom(g, r, puffs, ramp, .12 * s);
  }
  else {
    crownLeaves(g, r, crowns, ramp, .22 * s, 66);
  }
  return crowns;
}

/** A columnar cypress: a tall soft spindle in deep greens with a smaller tip lobe (about 3.6·s tall). */
export function cypress(g: Geo, r: Rand, x: number, z: number, s: number, y = 0) {
  // bronzed a little by the cold, so it sits with the winter lawn
  const ramp: Ramp = plantingSeason() === 'winter' ? ['#43533a', '#4f6143', '#5d7049', '#6b7e51', '#7a8c5b'] : ['#2c4a2e', '#365a37', '#436b40', '#527d49', '#628f53'];
  g.cyl([x, y, z], [x, y + 0.3 * s, z], 0.1 * s, P.wood, 6, 0.08 * s);
  lobe(g, r, [x, y + 1.55 * s, z], [0.55 * s, 1.45 * s, 0.55 * s], ramp, 0.035, 0.82, false, LEAFY);
  lobe(g, r, [x + 0.06 * s, y + 2.75 * s, z], [0.32 * s, 0.75 * s, 0.32 * s], ramp, 0.035, 0.82, false, LEAFY);
}

/** A round leafy shrub: two or three overlapping leafy mounds in one green family, now and then in flower. An `evergreen` one keeps its leaves in winter. */
export function shrub(g: Geo, outer: Rand, x: number, z: number, s = 1, y = 0, evergreen = false) {
  const r = new Rand(Math.floor(outer.random() * 4294967296));
  const n = 2 + Math.floor(r.random() * 2), turn = r.uniform(0, 6.28);
  const blooms = r.random() < 0.4 ? [r.choice(['#fffaf0', '#f6a3b9', '#ffd97a'])] : [];
  for (let k = 0; k < n; k++) {
    const sz = (k ? 0.24 : 0.31) * r.uniform(0.92, 1.12) * s, a = turn + k * 2.3, q = k ? 0.24 * s : 0.05 * s;
    leafyBush(g, r, [x + Math.cos(a) * q, y + sz * 0.62, z + Math.sin(a) * q], [sz, sz * 0.84, sz * 0.96], undefined, blooms, 0.8, evergreen);
  }
}

/** Wild flowers and little shrubs scattered on the grass, skipping places `blocked` says are taken. */
export function groundCover(g: Geo, r: Rand, R: Outline, count: number, blocked: (x: number, z: number) => boolean, y = 0) {
  for (let k = 0; k < count; k++) {
    const a = r.random() * Math.PI * 2, f = r.uniform(0.35, 0.9), rad = R(a) * f;
    const x = rad * Math.cos(a), z = rad * Math.sin(a);
    if (blocked(x, z)) continue;
    if (r.random() < 0.3) { const s = r.uniform(0.12, 0.24); leafyBush(g, r, [x, y + s * 0.55, z], [s, s * r.uniform(0.85, 1.05), s * r.uniform(0.85, 1)], undefined, [], 0.7); }
    else flowerClump(g, r, x, z, y, r.uniform(0.7, 0.95));
  }
}

/** Little leaf clusters between the beds. */
export function tufts(g: Geo, r: Rand, n: number, inArea: (x: number, z: number) => boolean, area: [number, number, number, number]) {
  for (let k = 0; k < n; k++) {
    const x = r.uniform(area[0], area[1]), z = r.uniform(area[2], area[3]);
    if (!inArea(x, z)) continue;
    foliage(g, r, x, 0.16, z, 0.13, FOLIAGE[plantingSeason()]);
  }
}

// ---------- props and the rope bridge ----------
export { barrel, pottery, wheelbarrow, wateringCan, mushroom };

export function plantedBarrel(g: Geo, r: Rand, x: number, z: number, y = 0) {
  barrel(g, x, y, z);
  leafyBush(g, r, [x, y + 0.62, z], [0.27, 0.2, 0.27], undefined, ['#fffaf0', '#f59ab4'], 1.1, true);
}

/** A sagging rope bridge from a to b: plank rows with nails, posts with rope knots, two hand ropes. */
export function ropeBridge(g: Geo, a: V3, b: V3, rows = 8, sag = .5,
  deckY = (t: number) => a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag,
  landing?: { x: number; z: number }): V3[] {
  const lamps: V3[] = [];
  const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len, nx = -uz, nz = ux; // along and across
  const ang = Math.atan2(-uz, ux);
  const at = (t: number): V3 => [a[0] + dx * t, deckY(t), a[2] + dz * t];
  const width = 0.47;
  if (landing) {
    const point = (t: number, side: number, offsetY = 0): V3 => [
      landing.x + (a[0] - landing.x) * t + nx * side,
      .027 + (deckY(0) + .10 - .027) * t + offsetY,
      landing.z + (a[2] - landing.z) * t + nz * side,
    ];
    for (let i = 0; i < 4; i++) {
      const start = i / 4, end = (i + 1) / 4, half = .35;
      const p = point(start, half), q = point(end, half), r = point(end, -half), s = point(start, -half);
      g.quad(p, q, r, s, i % 2 ? P.woodlight : P.woodmid);
      for (const side of [-half, half]) {
        g.quad(point(start, side), point(end, side), point(end, side, -.09), point(start, side, -.09), P.wood);
      }
    }
  }
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows, [x, y, z] = at(t);
    for (let j = -1; j <= 1; j++) {
      const px = x + nx * j * 0.243, pz = z + nz * j * 0.243;
      g.box(px, y, pz, (len / rows) * 0.92, 0.1, 0.224, [P.wood, P.woodlight, P.woodmid][(i + j + 3) % 3], ang);
      for (const d of [-0.36, 0.36]) {
        const qx = px + ux * d * (len / rows), qz = pz + uz * d * (len / rows);
        g.cyl([qx, y + 0.1, qz], [qx, y + 0.107, qz], 0.014, P.metal, 5);
      }
    }
    for (const side of [-1, 1]) {
      const px = x + nx * side * width, pz = z + nz * side * width;
      if (i === 0 || i === rows - 1 || i === Math.floor(rows / 2)) {
        g.cyl([px, y, pz], [px, y + 1.12, pz], 0.074, P.wooddark, 7);
        // a lantern on each post at either end lights the way on and off the bridge
        if (i === 0 || i === rows - 1) {
          g.box(px, y + 1.1, pz, 0.2, 0.05, 0.2, P.woodmid, ang);
          lanternBox(g, px, y + 1.47, pz, 0.95); lamps.push([px, y + 1.31, pz]);
        } else g.ell(px, y + 1.14, pz, 0.085, 0.04, 0.085, P.woodlight, 7, 3);
        for (const h of [0.88, 0.94, 1.0]) g.lathe(px, y, pz, [[0.075, h], [0.083, h + 0.005], [0.083, h + 0.025], [0.075, h + 0.03]], P.rope, 8);
      } else {
        const rt = at(t);
        g.cyl([px, y + 0.12, pz], [px, rt[1] + 0.98 - 0.16 * Math.sin(t * Math.PI * 2) ** 2 + Math.sin(t * Math.PI) * sag * 0.6, pz], 0.013, P.rope, 4);
      }
    }
  }
  for (const side of [-1, 1]) {
    g.tube(linspace(.5 / rows, 1 - .5 / rows, 33).map((t) => {
      const [x, y, z] = at(t);
      return [x + nx * side * width, y + 0.98 + Math.sin(t * Math.PI) * sag * 0.6 - 0.16 * Math.sin(t * Math.PI * 2) ** 2, z + nz * side * width] as V3;
    }), 0.028, P.rope, 5);
  }
  return lamps;
}

