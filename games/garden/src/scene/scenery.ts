// Island scenery in the "artisan" style, laid out on the game's own coordinates (plots, pond, islet, paths).
// Everything here is static and returns geometry into a Geo; World turns it into a few merged meshes.
import { Color, IcosahedronGeometry, Vector3 } from 'three';
import { Geo, Rand, P, V3, foliage, barrel, pottery, wheelbarrow, wateringCan, mushroom, lantern, linspace } from './artisan';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/** Grass shades per season (the pack's palette is summer). */
export const GRASS_BY_SEASON: Record<Season, [string, string, string, string]> = {
  spring: ['#8db35c', '#9cbb67', '#7da653', '#83a656'],
  summer: [P.grass, '#93ad5f', '#7c9c53', P.lip],
  autumn: ['#8ea958', '#a0b063', '#81994f', '#87a055'],
  winter: ['#a2b392', '#b9c6aa', '#8fa182', '#98a98a'],
};
export const TREE_BY_SEASON: Record<Season, string[]> = {
  spring: [P.leaf2, P.leaf3, '#f4b6c8', '#a3b953'],
  summer: [P.leaf2, P.leaf3, P.grass3, '#a3b953'],
  autumn: ['#d9822b', '#e8a33a', '#c4542a', '#a3b953', '#e0b040'],
  winter: ['#4c7a52', '#5a8a5e', '#466e4a'],
};

/** Island outline: radius at angle a (same function the old terrain used, so the shape stays). */
export type Outline = (a: number) => number;

/**
 * A floating island: grass cap with a lip, layered rock walls narrowing to a point, rim stones,
 * rock pillars hanging under the rim and vines trailing down. Top surface at y = top.
 * `rim` stretches the spacing of the rim's moss cushions and rocks (1 = the usual density, false = omit); `keepOut(x, z)`
 * leaves bare turf wherever something sits on the rim (a deck), so no cushion or pillar top pokes through it.
 */
export function island(...args: Parameters<typeof islandSteps>) {
  const steps = islandSteps(...args);
  while (!steps.next().done) { /* Synchronous callers build the complete island. */ }
}

/** Allows a scene to retain its distant silhouette while building the same detailed geometry over several frames. */
export function* islandSteps(g: Geo, R: Outline, cx: number, cz: number, top: number, height: number, seed: number, season: Season, opts: { vines?: number; pillars?: number; stones?: number; rim?: number | false; coarseCap?: boolean; keepOut?: (x: number, z: number) => boolean } = {}): Generator<void> {
  const r = new Rand(seed);
  const [G1, G2, G3, LIP] = GRASS_BY_SEASON[season];
  const n = 40;
  const ang = Array.from({ length: n }, (_, i) => (2 * Math.PI * i) / n);
  const bumps = ang.map(() => 0.96 + r.random() * 0.07);
  const ring = (mul: number, y: number, bump = 0): V3[] => ang.map((a, i) => {
    const rad = R(a) * mul * bumps[i];
    return [cx + rad * Math.cos(a), y + (r.random() - 0.5) * bump, cz + rad * Math.sin(a)];
  });
  const lip = Math.min(0.68, 0.3 + height * 0.06); // turf thickness, scaled down for the small islets
  const rings = [ring(1, top, 0.04), ring(1.035, top - lip * 0.4, 0.08), ring(1.015, top - lip, 0.1), ring(0.9, top - height * 0.3, 0.24), ring(0.67, top - height * 0.52, 0.31), ring(0.33, top - height, 0.22)];
  // the grass cap: concentric bands cut into cells, so colour varies in patches instead of pie wedges
  const bands = [0, 0.22, 0.42, 0.6, 0.76, 0.9].map((f) => (f ? ring(f, top + 0.012 - f * 0.012) : null));
  // Inside 0.9 of the radius the cap is a fine polar mesh with soft, mottled colour (the reference's lawn):
  // larger light and dark drifts from smooth noise, plus small per-facet variation. Its outer edge follows the
  // coarse 0.9 ring exactly (points on its straight segments), so it meets the rim band without cracks.
  // A separate RNG keeps the main one, and everything placed with it, unchanged.
  {
    const mr = new Rand(seed * 7 + 3), edge = bands[bands.length - 1]!;
    const sub = opts.coarseCap ? 1 : 4, M = n * sub, B = opts.coarseCap ? 3 : 14;
    const tones = [G3, mixHex(G3, G1, 0.5), G1, mixHex(G1, G2, 0.5), G2];
    const ph = [mr.uniform(0, 6.28), mr.uniform(0, 6.28), mr.uniform(0, 6.28)];
    const noise = (x: number, z: number) => 0.5 + 0.36 * Math.sin(x * 0.55 + ph[0]) * Math.cos(z * 0.62 + ph[1])
      + 0.16 * Math.sin((x + z) * 1.3 + ph[2]) + 0.06 * Math.sin(x * 2.9 - z * 2.3);
    const pt = (k: number, b: number): V3 => {
      const f = b / B, i = Math.floor(k / sub) % n, t = (k % sub) / sub, e0 = edge[i], e1 = edge[(i + 1) % n];
      const ex = e0[0] + (e1[0] - e0[0]) * t, ez = e0[2] + (e1[2] - e0[2]) * t;
      return [cx + (ex - cx) * f, top + 0.012 - f * 0.9 * 0.012, cz + (ez - cz) * f];
    };
    const tone = (a: V3, b: V3, c: V3) => {
      const v = noise((a[0] + b[0] + c[0]) / 3 - cx, (a[2] + b[2] + c[2]) / 3 - cz) + mr.uniform(-0.09, 0.09); // island-local, so moving an island never changes it
      return tones[Math.max(0, Math.min(4, Math.floor(v * 5)))];
    };
    for (let b = 0; b < B; b++) {
      if (b && b % 4 === 0) yield;
      for (let k = 0; k < M; k++) {
        const a0 = pt(k, b), a1 = pt(k + 1, b), b0 = pt(k, b + 1), b1 = pt(k + 1, b + 1);
        if (b === 0) { g.tri(a0, b1, b0, tone(a0, b1, b0)); continue; }
        g.tri(a0, a1, b1, tone(a0, a1, b1)); g.tri(a0, b1, b0, tone(a0, b1, b0));
      }
    }
    for (let k = 0; k < 5 * n; k++) r.random(); // the old inner bands' colour draws, so later scenery keeps its place
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      g.quad(edge[i], edge[j], rings[0][j], rings[0][i], r.choice([G1, G1, G1, G1, G2, G3]));
    }
  }
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      let c1: string, c2: string;
      if (k === 0) { c1 = c2 = r.choice([G3, LIP, G1]); }
      else if (k === 1) { c1 = c2 = r.choice([G3, LIP, LIP]); }
      else { c1 = r.choice([P.rock, P.rock1, P.rock2, P.rock3, P.rock4]); c2 = r.choice([P.rock, P.rock1, P.rock2, P.rock3]); }
      g.tri(rings[k][i], rings[k + 1][i], rings[k][j], c1);
      g.tri(rings[k + 1][i], rings[k + 1][j], rings[k][j], c2);
    }
  }
  g.poly(rings[rings.length - 1], P.rock3);
  // rim stones
  const stones = opts.stones ?? 120;
  for (let k = 0; k < stones; k++) {
    const a = r.random() * Math.PI * 2, f = r.uniform(0.92, 0.99), rad = R(a) * f;
    const sz = r.uniform(0.12, 0.35);
    const color = r.choice([P.stone, P.stone2, P.rock1, P.rock2]); // always drawn, so keepOut never shifts the other stones
    if (opts.keepOut?.(cx + rad * Math.cos(a), cz + rad * Math.sin(a))) continue;
    g.ell(cx + rad * Math.cos(a), top + 0.04, cz + rad * Math.sin(a), sz, sz * 0.43, sz * 0.8, color, 7, 3);
  }
  // rock pillars hanging under the rim, some with a grass cap
  const pillars = opts.pillars ?? 30;
  for (let k = 0; k < pillars; k++) {
    const a = (2 * Math.PI * k) / pillars + r.uniform(-0.06, 0.06), rad = R(a) * 0.89;
    const y = top - r.uniform(0.9, 1.55) * (height / 4.7);
    const s = height / 4.7, px = cx + rad * Math.cos(a), pz = cz + rad * Math.sin(a);
    const sx = r.uniform(0.42, 0.75) * s, sy = r.uniform(0.65, 1.18) * s;
    g.ell(px, y, pz, sx, opts.keepOut?.(px, pz) ? Math.min(sy, top - 0.05 - y) : sy, r.uniform(0.42, 0.66) * s, r.choice([P.rock, P.rock1, P.rock2, P.rock3]), 7, 4);
    if (k % 3 === 0) g.ell(cx + rad * Math.cos(a), top - 0.45 * s, cz + rad * Math.sin(a), 0.48 * s, 0.11 * s, 0.45 * s, G3, 7, 3);
  }
  // vines trailing down the cliff
  const vines = opts.vines ?? 30;
  for (let k = 0; k < vines; k++) {
    if (k && k % 6 === 0) yield;
    const a = (k * Math.PI * 2) / vines + 0.03, rad = R(a) * 0.985;
    const x0 = cx + rad * Math.cos(a), z0 = cz + rad * Math.sin(a);
    const len = r.uniform(1.3, 3.55) * (height / 4.7), steps = Math.max(3, Math.trunc(len / 0.2));
    let old: V3 = [x0, top + 0.02, z0];
    for (let j = 0; j < steps; j++) {
      const t = j / Math.max(1, steps - 1);
      const px = cx + (x0 - cx) * (1 - 0.11 * t) + 0.1 * Math.sin(j * 0.61 + k);
      const pz = cz + (z0 - cz) * (1 - 0.1 * t) + 0.07 * Math.cos(j * 0.77 + k);
      const yy = top + 0.02 - t * len;
      g.cyl(old, [px, yy, pz], 0.016, P.leaf, 4);
      old = [px, yy, pz];
      if (j % 2 === 0) for (const side of [-1, 1]) g.leaf([px, yy, pz], [px + side * 0.14 * Math.sin(a), yy - 0.08, pz - side * 0.14 * Math.cos(a)], 0.085, r.choice([P.leaf, P.leaf2, P.leaf3]));
      // little blossoms along the trailing vines, as in the reference art
      if (j % 3 === 1 && k % 3 !== 2) blossom(g, r, [px + 0.06 * Math.cos(a), yy, pz + 0.06 * Math.sin(a)], 0.055, r.choice(BLOSSOM));
    }
  }
  // A natural rim: walking around the edge with uneven steps, each stretch is a moss cushion (one to three
  // lumps of mixed size, some slumping lower), a weathered rock breaking through the turf, or bare turf.
  // Some cushions trail a short leafy vine. Nothing here is walkable or placeable; it only dresses the cliff.
  if (opts.rim === false) return;
  const mossRamps = [leafRamp(G3), leafRamp(LIP), leafRamp(P.leaf3)];
  const rockRamp: Ramp = ['#8d8379', '#a19588', '#b4a899', '#c5baab', '#d4cabb'];
  const s0 = Math.min(1, height / 4.7 + 0.35), spacing = opts.rim ?? 1;
  let rimSteps = 0;
  for (let a = r.uniform(0, 0.2); a < Math.PI * 2; ) {
    if (rimSteps++ % 8 === 0) yield;
    const rad = R(a), ca = Math.cos(a), sa = Math.sin(a);
    const at = (out: number, y: number, side = 0): V3 => [cx + (rad * out) * ca - side * sa, y, cz + (rad * out) * sa + side * ca];
    if (opts.keepOut?.(cx + rad * ca, cz + rad * sa)) { a += r.uniform(0.04, 0.16) * spacing; continue; }
    const roll = r.random();
    if (roll < 0.64) {
      // moss cushion
      const ramp = r.choice(mossRamps), n = 1 + Math.floor(r.random() * 3), slump = r.random() < 0.3;
      for (let i = 0; i < n; i++) {
        const sz = r.uniform(0.14, 0.48) * s0 * (i === 0 ? 1.25 : 0.9);
        const y = top - lip * r.uniform(0.25, 0.6) - (slump && i > 0 ? sz * 1.4 : 0);
        lobe(g, r, at(r.uniform(1.0, 1.045), y, r.uniform(-0.25, 0.25) * s0), [sz * r.uniform(1.1, 1.5), sz * r.uniform(0.9, 1.2), sz * r.uniform(0.9, 1.2)], ramp, false, 0.07);
      }
      if (r.random() < 0.35) {
        // a short vine falling from the cushion
        let p0 = at(1.03, top - lip * 0.7, 0);
        const len = r.uniform(0.5, 1.4) * s0, steps = Math.max(3, Math.round(len / 0.16));
        for (let j = 1; j <= steps; j++) {
          const p1: V3 = [p0[0] + r.uniform(-0.03, 0.03), p0[1] - len / steps, p0[2] + r.uniform(-0.03, 0.03)];
          g.cyl(p0, p1, 0.014, P.leaf, 4);
          if (j % 2 === 0) for (const side of [-1, 1]) g.leaf(p1, [p1[0] + side * 0.11 * sa, p1[1] - 0.06, p1[2] - side * 0.11 * ca], 0.07, r.choice([P.leaf, P.leaf2, P.leaf3]));
          if (j === steps && r.random() < 0.5) blossom(g, r, p1, 0.05, r.choice(BLOSSOM));
          p0 = p1;
        }
      }
      a += r.uniform(0.04, 0.2) * spacing;
    } else if (roll < 0.86) {
      // a rock breaking through the turf at the rim, sometimes with a small companion
      const sz = r.uniform(0.18, 0.4) * s0;
      lobe(g, r, at(r.uniform(0.99, 1.03), top - lip * r.uniform(0.15, 0.55), 0), [sz * r.uniform(1.0, 1.4), sz * r.uniform(0.8, 1.1), sz], rockRamp, false, 0.1, 0.7);
      if (r.random() < 0.5) lobe(g, r, at(1.02, top - lip * 0.7, r.uniform(-0.3, 0.3) * s0), [sz * 0.55, sz * 0.5, sz * 0.5], rockRamp, false, 0.1, 0.7);
      a += r.uniform(0.05, 0.1) * spacing;
    } else {
      a += r.uniform(0.04, 0.16) * spacing; // a bare stretch of turf
    }
  }
}

/** A hex colour part way from a to b. */
function mixHex(a: string, b: string, t: number) { return '#' + new Color(a).lerp(new Color(b), t).getHexString(); }

const BLOSSOM = ['#fff7ec', '#fff7ec', '#ffd9e4', '#fde9b8'];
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

/** Lawn detail: low dark grass clumps and small clusters of white clover flowers scattered over the grass. */
export function lawnDetail(g: Geo, r: Rand, R: Outline, blocked: (x: number, z: number) => boolean, y = 0, season: Season = 'summer') {
  const clump = leafRamp(GRASS_BY_SEASON[season][2]), winter = season === 'winter';
  for (let k = 0; k < 140; k++) {
    const a = r.random() * Math.PI * 2, rad = R(a) * Math.sqrt(r.random()) * 0.88, x = rad * Math.cos(a), z = rad * Math.sin(a);
    if (blocked(x, z)) continue;
    if (r.random() < 0.6 || winter) {
      // a clump of blades (no clover flowers in winter): a few thin leaves fanning up from one spot
      const n = 4 + Math.floor(r.random() * 3), h = r.uniform(0.12, 0.2);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2 + r.uniform(-0.3, 0.3);
        g.leaf([x, y, z], [x + Math.cos(t) * h * 0.45, y + h, z + Math.sin(t) * h * 0.45], 0.035, r.choice(clump), clump[0], clump[1]);
      }
    } else {
      // little white flowers straight out of the grass on thin stems, a couple of leaves at their feet
      for (let i = 0; i < 2; i++) { const a = r.uniform(0, 6.28); g.leaf([x, y, z], [x + Math.cos(a) * 0.07, y + 0.05, z + Math.sin(a) * 0.07], 0.025, r.choice(clump)); }
      const f = 2 + Math.floor(r.random() * 2);
      for (let i = 0; i < f; i++) {
        const p: V3 = [x + r.uniform(-0.08, 0.08), y + r.uniform(0.07, 0.11), z + r.uniform(-0.08, 0.08)];
        g.cyl([p[0], y, p[2]], p, 0.006, P.leaf, 4);
        blossom(g, r, p, 0.035, '#fffaf0');
      }
    }
  }
}

/** Flat stepping stones along a straight line (garden aisles), slightly irregular like the reference path. */
export function steppingStones(g: Geo, r: Rand, a: [number, number], b: [number, number], gap = 0.42, y = 0.012) {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = a[0] + (b[0] - a[0]) * t + r.uniform(-0.03, 0.03), z = a[1] + (b[1] - a[1]) * t + r.uniform(-0.03, 0.03);
    g.ell(x, y, z, r.uniform(0.12, 0.15), 0.025, r.uniform(0.1, 0.13), r.choice([P.stone2, '#d8ccb6', '#cfc2ab']), 7, 2);
  }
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
const SNOW = '#eef2f6';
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
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3();
/** One soft lobe: an icosphere with gentle per-vertex jitter, faces coloured by how much they look up. */
export function lobe(g: Geo, r: Rand, c: V3, rad: V3, ramp: Ramp, snow = false, jitter = 0.045, under = 0.82, coarse = false) {
  const pos = (coarse ? LOBE_SMALL : LOBE).getAttribute('position');
  const scale = new Map<string, number>();
  const v = (i: number): V3 => {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let m = scale.get(k);
    if (m === undefined) { m = 1 + r.uniform(-jitter, jitter); scale.set(k, m); }
    return [c[0] + x * rad[0] * m, c[1] + (y < 0 ? y * under : y) * rad[1] * m, c[2] + z * rad[2] * m];
  };
  for (let i = 0; i < pos.count; i += 3) {
    const a = v(i), b = v(i + 1), d = v(i + 2);
    const ny = _b.fromArray(b).sub(_a.fromArray(a)).cross(_c.fromArray(d).sub(_a)).normalize().y;
    const step = Math.max(0, Math.min(4, Math.round((ny * 0.5 + 0.5) * 4 + r.uniform(-0.22, 0.22))));
    g.tri(a, b, d, snow && ny > 0.5 ? SNOW : ramp[step]);
  }
}
/**
 * A broadleaf tree. `leaves` is the season's palette: each tree takes one colour from it (so autumn mixes
 * orange, gold and green trees, spring brings blossom), and its lobes are shaded from that colour.
 * Footprint and height stay close to the previous tree (crown radius about 2·s, top about 4.4·s).
 */
export function tree(g: Geo, outer: Rand, x: number, z: number, s: number, leaves: string[], snow = false, y = 0) {
  const r = new Rand(Math.floor(outer.random() * 4294967296)); // one draw from the caller, so its later layout is stable
  const ramp = leafRamp(r.choice(leaves));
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
  const cy = y + 2.75 * s, ph = r.uniform(0, 1);
  for (let k = 0; k < 6; k++) {
    const a = ((k + ph) / 6) * Math.PI * 2 + r.uniform(-0.2, 0.2), d = r.uniform(1.1, 1.25) * s, sz = r.uniform(0.72, 0.82) * s;
    lobe(g, r, [x + Math.cos(a) * d, cy + r.uniform(-0.05, 0.12) * s, z + Math.sin(a) * d * 0.9], [sz, sz * 0.88, sz], ramp, snow);
  }
  for (let k = 0; k < 4; k++) {
    const a = ((k + ph + 0.5) / 4) * Math.PI * 2, sz = r.uniform(0.78, 0.88) * s;
    lobe(g, r, [x + Math.cos(a) * 0.65 * s, cy + 0.6 * s, z + Math.sin(a) * 0.65 * s * 0.9], [sz, sz * 0.78, sz], ramp, snow);
  }
  lobe(g, r, [x, cy + 1.05 * s, z], [0.8 * s, 0.55 * s, 0.76 * s], ramp, snow);
}

/** A columnar cypress: a tall soft spindle in deep greens with a smaller tip lobe (about 3.6·s tall). */
export function cypress(g: Geo, r: Rand, x: number, z: number, s: number, snow = false, y = 0) {
  const ramp: Ramp = ['#2c4a2e', '#365a37', '#436b40', '#527d49', '#628f53'];
  g.cyl([x, y, z], [x, y + 0.3 * s, z], 0.1 * s, P.wood, 6, 0.08 * s);
  lobe(g, r, [x, y + 1.55 * s, z], [0.55 * s, 1.45 * s, 0.55 * s], ramp, snow, 0.035);
  lobe(g, r, [x + 0.06 * s, y + 2.75 * s, z], [0.32 * s, 0.75 * s, 0.32 * s], ramp, snow, 0.035);
}

/** A round leafy shrub: two or three soft lobes in one green family. */
export function shrub(g: Geo, outer: Rand, x: number, z: number, s = 1, y = 0) {
  const r = new Rand(Math.floor(outer.random() * 4294967296));
  const ramp = leafRamp(r.choice([P.grass3, P.leaf2, P.leaf3]));
  const n = 2 + Math.floor(r.random() * 2);
  for (let k = 0; k < n; k++) {
    const sz = (0.26 + r.random() * 0.1) * s;
    lobe(g, r, [x + r.uniform(-0.18, 0.18) * s, y + (0.16 + r.random() * 0.08) * s, z + r.uniform(-0.18, 0.18) * s], [sz, sz * 0.85, sz * 0.95], ramp);
  }
}

/**
 * Wild flowers and little shrubs scattered on the grass, skipping places `blocked` says are taken. Shrubs are one
 * soft shaded lobe; flowers are a small clump: a couple of folded leaves and one or two stems with five-petal heads.
 */
export function groundCover(g: Geo, r: Rand, R: Outline, count: number, blocked: (x: number, z: number) => boolean, y = 0) {
  for (let k = 0; k < count; k++) {
    const a = r.random() * Math.PI * 2, f = r.uniform(0.35, 0.9), rad = R(a) * f;
    const x = rad * Math.cos(a), z = rad * Math.sin(a);
    if (blocked(x, z)) continue;
    if (r.random() < 0.38) {
      const s = r.uniform(0.12, 0.26), ramp = leafRamp(r.choice([P.grass3, P.leaf2, P.leaf3]));
      lobe(g, r, [x, y + s * 0.55, z], [s, s * r.uniform(0.9, 1.15), s * r.uniform(0.85, 1)], ramp, false, 0.06, 0.6, true);
    } else {
      const color = r.choice([P.white, P.pink, P.purple, P.yellow]), ramp = leafRamp(P.leaf2);
      for (let i = 0; i < 2; i++) {
        const t = r.uniform(0, Math.PI * 2);
        g.leaf([x, y, z], [x + Math.cos(t) * 0.11, y + 0.07, z + Math.sin(t) * 0.11], 0.035, ramp[2], ramp[0], ramp[1]);
      }
      const n = 1 + Math.floor(r.random() * 2);
      for (let i = 0; i < n; i++) {
        const top: V3 = [x + r.uniform(-0.06, 0.06), y + r.uniform(0.2, 0.3), z + r.uniform(-0.06, 0.06)];
        g.cyl([x, y, z], top, 0.01, P.leaf, 3, 0.007);
        // five rounded petals opening upward round a small centre
        for (let p = 0; p < 5; p++) {
          const a = p * 1.2566 + i;
          g.ell(top[0] + Math.cos(a) * 0.035, top[1] + 0.008, top[2] + Math.sin(a) * 0.035, 0.034, 0.012, 0.034, color, 5, 2);
        }
        g.ell(top[0], top[1] + 0.018, top[2], 0.018, 0.014, 0.018, color === P.yellow ? P.sunmiddle : P.gold, 5, 2);
      }
    }
  }
}

/** Little leaf clusters between the beds. */
export function tufts(g: Geo, r: Rand, n: number, inArea: (x: number, z: number) => boolean, area: [number, number, number, number]) {
  for (let k = 0; k < n; k++) {
    const x = r.uniform(area[0], area[1]), z = r.uniform(area[2], area[3]);
    if (!inArea(x, z)) continue;
    foliage(g, r, x, 0.16, z, 0.13);
  }
}

// ---------- props and the rope bridge ----------
export { barrel, pottery, wheelbarrow, wateringCan, mushroom };

export function plantedBarrel(g: Geo, r: Rand, x: number, z: number, y = 0) {
  barrel(g, x, y, z);
  for (let i = 0; i < 4; i++) g.ell(x + r.uniform(-0.12, 0.12), y + 0.68, z + r.uniform(-0.12, 0.12), 0.1, 0.14, 0.1, r.choice([P.leaf, P.leaf2, P.pink, P.white]), 7, 3);
}

/** A sagging rope bridge from a to b: plank rows with nails, posts with rope knots, two hand ropes. */
export function ropeBridge(g: Geo, a: V3, b: V3, rows = 8, sag = .5,
  deckY = (t: number) => a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag,
  landing?: { x: number; z: number }) {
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
        g.ell(px, y + 1.14, pz, 0.085, 0.04, 0.085, P.woodlight, 7, 3);
        for (const h of [0.88, 0.94, 1.0]) g.lathe(px, y, pz, [[0.075, h], [0.083, h + 0.005], [0.083, h + 0.025], [0.075, h + 0.03]], P.rope, 8);
      } else {
        const rt = at(t);
        g.cyl([px, y + 0.12, pz], [px, rt[1] + 0.98 - 0.16 * Math.sin(t * Math.PI * 2) ** 2 + Math.sin(t * Math.PI) * sag * 0.6, pz], 0.013, P.rope, 4);
      }
    }
  }
  for (const side of [-1, 1]) {
    g.tube(linspace(0, 1, 33).map((t) => {
      const [x, y, z] = at(t);
      return [x + nx * side * width, y + 0.98 + Math.sin(t * Math.PI) * sag * 0.6 - 0.16 * Math.sin(t * Math.PI * 2) ** 2, z + nz * side * width] as V3;
    }), 0.028, P.rope, 5);
  }
}

