// The floating islands themselves: a lawn of even facets, a thick scalloped turf lip folding over the edge, a wall
// of big faceted boulders in tiers underneath, and flowering ivy spilling down it. Everything outside the outline is
// scenery only: the outline decides where people can walk and build, and nothing here changes it.
import { Color, Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { Geo, P, Rand, V3 } from './artisan';
import { SNOW_ROLL } from './snow-field';
import { GRASS_BY_SEASON, type Outline, type Ramp, type Season } from './scenery';

/** A hex colour part way from a to b. */
export const mixHex = (a: string, b: string, t: number) => '#' + new Color(a).lerp(new Color(b), t).getHexString();

/** Boulder shades from the shaded underside to the sunlit top. The cliff mixes warm brown, umber and a little slate. */
export const CLIFF_RAMPS: Ramp[] = [
  ['#6a5b55', '#82716a', '#998779', '#ad9a8a', '#c0ad9b'],
  ['#6f5f55', '#89776a', '#a08c7c', '#b39f8e', '#c6b3a0'],
  ['#625b65', '#787079', '#8e858b', '#a2999d', '#b6adae'],
  ['#74645d', '#8f7d73', '#a69386', '#b9a698', '#ccbaa9'],
];
/** Loose stones lying in the grass: pale, weathered grey. */
export const FIELD_STONE: Ramp = ['#857d77', '#9c948d', '#b3aba3', '#c6beb4', '#d8d0c5'];

/**
 * One faceted boulder: the convex hull of a few points on a squared-off ellipsoid. It has large flat faces and
 * crisp edges, unlike a jittered sphere. `points` sets how many faces it gets (about 2 × points).
 */
export function boulder(g: Geo, r: Rand, c: V3, rad: V3, ramp: Ramp, points = 18, ceiling = Infinity) {
  const pts: Vector3[] = [], turn = r.uniform(0, 6.28);
  for (let i = 0; i < points; i++) {
    const y = 1 - (2 * (i + 0.5)) / points, a = turn + i * 2.399963 + r.uniform(-0.25, 0.25), q = Math.sqrt(1 - y * y);
    const d = [q * Math.cos(a), y, q * Math.sin(a)];
    // push the sphere toward a rounded box so the front reads as a flat slab
    const m = (1 / Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2]))) ** 0.45 * r.uniform(0.86, 1.04);
    pts.push(new Vector3(c[0] + d[0] * rad[0] * m, Math.min(ceiling, c[1] + d[1] * rad[1] * m), c[2] + d[2] * rad[2] * m));
  }
  const hull = new ConvexHull().setFromPoints(pts);
  for (const face of hull.faces) {
    const tri: V3[] = [];
    let e = face.edge;
    do { const p = e.head().point; tri.push([p.x, p.y, p.z]); e = e.next; } while (e !== face.edge);
    const shade = Math.max(0, Math.min(4, Math.round((face.normal.y * 0.5 + 0.5) * 3.4 + 0.2 + r.uniform(-0.45, 0.45))));
    g.poly(tri, ramp[shade]);
  }
}

/**
 * A light leaf: an oval with a blunt tip, folded a little along its rib. Meant for ivy and shrubs, where there are
 * hundreds: it takes the light of the surface it grows on (`out`), so a bush shades as one round mass.
 */
export function ivyLeaf(g: Geo, at: V3, dir: V3, out: V3, size: number, color: string, shade: string) {
  // dir = where the tip points, out = away from the surface it grows on
  const s: V3 = [dir[1] * out[2] - dir[2] * out[1], dir[2] * out[0] - dir[0] * out[2], dir[0] * out[1] - dir[1] * out[0]];
  const p = (along: number, side: number, lift: number): V3 => [
    at[0] + (dir[0] * along + s[0] * side + out[0] * lift) * size,
    at[1] + (dir[1] * along + s[1] * side + out[1] * lift) * size,
    at[2] + (dir[2] * along + s[2] * side + out[2] * lift) * size];
  const base = p(0, 0, 0), tip = p(0.98, 0, 0.1), dark = leafShade(color, shade);
  // the light leans a little with each leaf, enough to tell them apart
  const n = (side: number): V3 => [out[0] + dir[0] * 0.16 + s[0] * side, out[1] + dir[1] * 0.16 + s[1] * side + 0.12, out[2] + dir[2] * 0.16 + s[2] * side];
  g.softPoly([base, p(0.27, 0.36, 0.17), p(0.74, 0.37, 0.2), tip], color, n(0.2));
  g.softPoly([base, tip, p(0.74, -0.37, 0.2), p(0.27, -0.36, 0.17)], dark, n(-0.2));
}

/** A small open flower facing `out`: five rounded petals round a yellow eye (17 triangles). */
export function starFlower(g: Geo, r: Rand, c: V3, out: V3, size: number, color: string, eye: string = P.gold) {
  const n = new Vector3(...out).normalize(), u = new Vector3(0, 1, 0).cross(n);
  if (u.lengthSq() < 0.01) u.set(1, 0, 0);
  u.normalize();
  const v = n.clone().cross(u), turn = r.uniform(0, 1.2566);
  const at = (a: number, q: number, h: number): V3 => [0, 1, 2].map(i =>
    c[i] + (u.getComponent(i) * Math.cos(a) + v.getComponent(i) * Math.sin(a)) * q * size + n.getComponent(i) * h * size) as V3;
  for (let k = 0; k < 5; k++) {
    const a = turn + k * 1.2566;
    g.softPoly([at(a, 0.08, 0), at(a - 0.5, 0.62, 0.18), at(a - 0.27, 0.98, 0.14), at(a + 0.27, 0.98, 0.14), at(a + 0.5, 0.62, 0.18)], color, at(a, 0.35, 1).map((v, i) => v - c[i]) as V3);
  }
  g.poly([0, 1, 2, 3].map(k => at(turn + k * 1.57, 0.26, 0.16)), eye);
}

/** The far half of a leaf: only a touch darker than the near one. */
const shades = new Map<string, string>();
function leafShade(color: string, shade: string) {
  const key = color + shade;
  let mid = shades.get(key);
  if (!mid) { mid = mixHex(color, shade, 0.4); shades.set(key, mid); }
  return mid;
}

export const IVY: Record<Season, string[]> = {
  spring: ['#5f9a45', '#76ad4f', '#8cbd59', '#4f8840'],
  summer: ['#4f8a40', '#649a45', '#7bad4e', '#417a3b'],
  autumn: ['#a65a32', '#c2773a', '#8f8a3f', '#b4492f'],
  winter: ['#5f7d43', '#74884a', '#8a6b45', '#4f6d3c'], // evergreen, bronzed by the cold
};
const VINE_BLOOM: Record<Season, string[]> = {
  spring: ['#fff8ef', '#ffe0ea', '#fff8ef'],
  summer: ['#fffaf0', '#fffaf0', '#fff0c8'],
  autumn: ['#fff3dc', '#f6d58a'],
  winter: ['#ffffff'],
};

/** A mat of ivy folding over the edge with a few long strands hanging from it. `out` is the horizontal way off the island. */
export function ivyFall(g: Geo, r: Rand, at: V3, a: number, width: number, length: number, season: Season) {
  const leaves = IVY[season], blooms = VINE_BLOOM[season], bloomRate = season === 'winter' ? 0 : season === 'autumn' ? 0.07 : 0.16;
  const ca = Math.cos(a), sa = Math.sin(a), out: V3 = [ca * 0.94, 0.34, sa * 0.94];
  const on = (side: number, y: number, off: number): V3 => [at[0] - sa * side + ca * off, at[1] + y, at[2] + ca * side + sa * off];
  const grow = (p: V3, size: number) => {
    const t = r.uniform(-1.1, 1.1), color = r.choice(leaves);
    ivyLeaf(g, p, [-sa * Math.sin(t), -Math.cos(t), ca * Math.sin(t)], out, size, color, r.choice(leaves));
    if (r.random() < bloomRate) starFlower(g, r, [p[0] + ca * 0.05, p[1], p[2] + sa * 0.05], out, size * r.uniform(0.42, 0.6), r.choice(blooms));
  };
  const mat = Math.round(width * 34);
  for (let i = 0; i < mat; i++) {
    const side = r.uniform(-0.5, 0.5), y = r.random();
    grow(on(side * width * (1 - y * 0.35), 0.05 - y * 0.62, 0.05 + Math.sin(Math.min(1, y * 1.6) * 1.57) * 0.14 + r.uniform(0, 0.05)), r.uniform(0.13, 0.21));
  }
  const strands = Math.max(1, Math.round(width * 2.6));
  for (let k = 0; k < strands; k++) {
    const side = ((k + 0.5) / strands - 0.5) * width * 0.9 + r.uniform(-0.06, 0.06), len = length * r.uniform(0.35, 1), wob = r.uniform(0, 6.28);
    const steps = Math.max(3, Math.round(len / 0.13));
    let old = on(side, -0.4, 0.17);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps, p = on(side + 0.07 * Math.sin(j * 0.55 + wob), -0.4 - t * len, 0.17 + 0.04 * Math.sin(j * 0.4 + wob));
      if (j % 2 === 0 || j === steps) { g.cyl(old, p, 0.011, leaves[0], 3); old = p; }
      grow(p, r.uniform(0.1, 0.16) * (1.1 - t * 0.45));
      if (t < 0.6) grow(p, r.uniform(0.1, 0.15));
    }
  }
}

/**
 * Snow lying over the rim: it swells a little above the lawn, rolls over the edge and hangs in uneven scallops. It
 * sits just outside the turf lip, whose thickness is `lip`.
 */
function snowRoll(g: Geo, r: Rand, R: Outline, cx: number, cz: number, top: number, lip: number, size: number, n: number, keepOut?: (x: number, z: number) => boolean) {
  const ph = [r.uniform(0, 6.28), r.uniform(0, 6.28), r.uniform(0, 6.28)], lobes = Math.max(4, Math.round(n / 11));
  const hang = (a: number) => {
    const s = 0.5 + 0.28 * Math.sin(a * lobes + ph[0] + 1.3 * Math.sin(a * 2 + ph[1])) + 0.22 * Math.sin(a * lobes * 2.3 + ph[2]);
    return 0.1 + 0.5 * Math.max(0, s) ** 1.5;
  };
  const rows = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, d = hang(a), q = R(a), fat = r.uniform(0.9, 1.1) * size;
    const p = (off: number, y: number): V3 => [cx + (q + off * size) * Math.cos(a), top + y, cz + (q + off * size) * Math.sin(a)];
    // full tongues bulge, thin places lie close to the turf
    return [p(-0.5, 0.004), p(-0.2, 0.05 * fat), p(0.0, 0.05 * fat), p(0.09 + 0.05 * d, 0.0), p(0.12 + 0.14 * d, -lip * d * 0.5), p(0.11 + 0.16 * d, -lip * d * 0.9), p(0.06 + 0.12 * d, -lip * d * 1.02), p(0.0, -lip * d * 0.92)];
  });
  for (let i = 0; i < n; i++) {
    const a = rows[i], b = rows[(i + 1) % n];
    if (keepOut?.(a[2][0], a[2][2]) || keepOut?.(b[2][0], b[2][2])) continue;
    for (let k = 0; k < a.length - 1; k++) {
      if ((i + k) % 2) { g.tri(a[k], b[k], a[k + 1], SNOW_ROLL); g.tri(a[k + 1], b[k], b[k + 1], SNOW_ROLL); }
      else { g.tri(a[k], b[k + 1], a[k + 1], SNOW_ROLL); g.tri(a[k], b[k], b[k + 1], SNOW_ROLL); }
    }
  }
}

/** A tuft of grass: a few soft blades with rounded tips, bowing out from one spot. */
export function grassTuft(g: Geo, r: Rand, c: V3, h: number, tones: readonly string[]) {
  const n = 5 + Math.floor(r.random() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r.uniform(-0.3, 0.3), q = h * r.uniform(0.25, 0.5), w = h * 0.105, ca = Math.cos(a), sa = Math.sin(a), tall = h * r.uniform(0.75, 1.1) * 0.94;
    const at = (out: number, y: number, side: number): V3 => [c[0] + ca * q * out - sa * w * side, c[1] + tall * y, c[2] + sa * q * out + ca * w * side], light: V3 = [ca * 0.45, 1, sa * 0.45];
    g.softPoly([at(0, 0, -0.8), at(0, 0, 0.8), at(0.42, 0.62, 1), at(0.82, 0.92, 0.72), at(1, 1, 0), at(0.82, 0.92, -0.72), at(0.42, 0.62, -1)], r.choice(tones), light);
  }
}

export type IslandOptions = { vines?: number; pillars?: number; stones?: number; rim?: number | false; coarseCap?: boolean; keepOut?: (x: number, z: number) => boolean };

/**
 * A floating island with its lawn at y = top. `vines` sets how much ivy hangs from the rim, `stones` how many loose
 * rocks sit along it; `rim` stretches the spacing of the rim's tufts and flowers (1 = the usual density, false = omit);
 * `keepOut(x, z)` leaves bare turf wherever something sits on the rim (a deck, a bridge landing). `pillars: 0` leaves
 * out the boulders, for the small far-off fragments.
 */
export function island(...args: Parameters<typeof islandSteps>) {
  const steps = islandSteps(...args);
  while (!steps.next().done) { /* Synchronous callers build the complete island. */ }
}

/** Allows a scene to retain its distant silhouette while building the same detailed geometry over several frames. */
export function* islandSteps(g: Geo, R: Outline, cx: number, cz: number, top: number, height: number, seed: number, season: Season, opts: IslandOptions = {}): Generator<void> {
  const r = new Rand(seed);
  const [G1, G2, G3, LIP] = GRASS_BY_SEASON[season];
  let around = 0, reach = 0;
  for (let i = 0; i < 48; i++) { const q = R((i * Math.PI) / 24); around += (q * Math.PI) / 24; reach = Math.max(reach, q); }
  const facet = opts.coarseCap ? 0.8 : Math.max(0.2, Math.min(0.44, reach * 0.09));
  const K = Math.max(4, Math.round(around / facet / 6)), n = K * 6;
  const lip = Math.min(0.72, 0.26 + height * 0.075); // turf thickness, scaled down for the small islets
  const noise = (() => {
    const ph = [r.uniform(0, 6.28), r.uniform(0, 6.28), r.uniform(0, 6.28), r.uniform(0, 6.28)];
    // island-local, so moving an island never changes its lawn
    return (x: number, z: number) => 0.5 + 0.3 * Math.sin(x * 0.52 + ph[0]) * Math.cos(z * 0.58 + ph[1])
      + 0.14 * Math.sin((x + z) * 1.15 + ph[2]) + 0.08 * Math.sin(x * 2.3 - z * 1.9 + ph[3]);
  })();

  // ---- the lawn: rings of near-equal triangles, coloured in soft drifts
  const tones = [mixHex(G3, G1, 0.25), mixHex(G3, G1, 0.65), G1, mixHex(G1, G2, 0.45), mixHex(G1, G2, 0.9)];
  const tone = (a: V3, b: V3, c: V3) => {
    const v = noise((a[0] + b[0] + c[0]) / 3 - cx, (a[2] + b[2] + c[2]) / 3 - cz) + r.uniform(-0.11, 0.11);
    return tones[Math.max(0, Math.min(4, Math.floor(v * 5)))];
  };
  const ringAt = (k: number): V3[] => {
    if (!k) return [[cx, top + 0.01, cz]];
    const m = k * 6, f = k / K, wobble = k === K ? 0 : 0.26;
    return Array.from({ length: m }, (_, i) => {
      const a = ((i + r.uniform(-wobble, wobble)) / m) * Math.PI * 2, q = R(a) * (f + r.uniform(-wobble, wobble) / K);
      return [cx + q * Math.cos(a), top + (k === K ? 0 : r.uniform(0, 0.01)), cz + q * Math.sin(a)];
    });
  };
  let inner = ringAt(0);
  for (let k = 1; k <= K; k++) {
    if (k % 6 === 0) yield;
    const outer = ringAt(k), im = inner.length;
    for (let s = 0; s < 6; s++) for (let j = 0; j < k; j++) {
      const o0 = outer[s * k + j], o1 = outer[(s * k + j + 1) % (k * 6)], i0 = inner[(s * (k - 1) + j) % im];
      g.tri(i0, o1, o0, tone(i0, o1, o0));
      if (j < k - 1) { const i1 = inner[(s * (k - 1) + j + 1) % im]; g.tri(i0, i1, o1, tone(i0, i1, o1)); }
    }
    inner = outer;
  }
  yield;

  // ---- the turf lip: rounded over the edge, hanging lower in uneven scallops
  const lobes = Math.max(5, Math.round(around / 1.9)), ph = r.uniform(0, 6.28), ph2 = r.uniform(0, 6.28);
  const size = Math.min(1, reach / 5);
  const scallop = (a: number) => 0.62 * Math.abs(Math.sin((a * lobes) / 2 + ph + 0.9 * Math.sin(a * 3 + ph2))) + 0.38 * Math.abs(Math.sin(a * lobes * 1.13 + ph2));
  const lipRing = (off: (s: number) => number, drop: (s: number) => number, shift = 0): V3[] => Array.from({ length: n }, (_, i) => {
    const a = ((i + shift) / n) * Math.PI * 2, s = scallop(a), q = R(a) + off(s) * size + r.uniform(-0.012, 0.012);
    return [cx + q * Math.cos(a), top - drop(s) * lip + r.uniform(-0.01, 0.01), cz + q * Math.sin(a)];
  });
  const turf = [
    inner,
    lipRing(() => 0.07, () => 0.07, 0.5),
    lipRing(s => 0.13 + 0.08 * s, s => 0.34 + 0.1 * s),
    lipRing(s => 0.1 + 0.12 * s, s => 0.62 + 0.35 * s, 0.5),
    lipRing(s => -0.02 + 0.08 * s, s => 0.78 + 0.62 * s),
    lipRing(() => -0.3, s => 0.72 + 0.25 * s, 0.5),
  ];
  const side = [mixHex(G1, LIP, 0.4), LIP, mixHex(LIP, G3, 0.6), mixHex(G3, '#3f5a2c', 0.28), mixHex(G3, '#33492a', 0.5)];
  for (let k = 0; k < turf.length - 1; k++) {
    const up = turf[k], lo = turf[k + 1], shifted = k % 2 === 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, c = () => mixHex(side[k], r.random() < 0.5 ? G1 : G3, r.uniform(0, 0.22));
      if (shifted) { g.tri(up[i], up[j], lo[i], c()); g.tri(lo[i], up[j], lo[j], c()); }
      else { g.tri(up[i], lo[j], lo[i], c()); g.tri(up[i], up[j], lo[j], c()); }
    }
  }
  yield;

  if (season === 'winter') snowRoll(g, new Rand(seed + 7001), R, cx, cz, top, lip, size, Math.round(n * 1.4), opts.keepOut);

  // ---- the core behind the boulders, so no gap shows the sky
  const core: V3[][] = [turf[turf.length - 1]];
  const small = Math.min(1, reach / 4);
  for (const [f, d] of [[0.9, 0.24], [0.76, 0.42], [0.52, 0.66], [0.2, 0.9]] as const) core.push(Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, q = R(a) * f * r.uniform(0.95, 1.03);
    return [cx + q * Math.cos(a), top - height * d * r.uniform(0.95, 1.05), cz + q * Math.sin(a)];
  }));
  for (let k = 0; k < core.length - 1; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ramp = k === 0 ? [P.soil3, P.soil, '#5a4434'] : [CLIFF_RAMPS[0][0], CLIFF_RAMPS[0][1], CLIFF_RAMPS[2][1]];
    g.tri(core[k][i], core[k + 1][i], core[k][j], r.choice(ramp));
    g.tri(core[k + 1][i], core[k + 1][j], core[k][j], r.choice(ramp));
  }
  g.poly(core[core.length - 1], CLIFF_RAMPS[0][0]);

  // ---- tiers of boulders, the largest right under the turf
  if (opts.pillars !== 0) {
    const big = Math.min(height * 0.2, reach * 0.24, 1.25);
    const ceiling = top - lip * 0.62;
    for (const [tier, f, d, scale] of [[0, 0.93, 0.25, 1], [1, 0.8, 0.47, 0.95], [2, 0.58, 0.68, 0.95], [3, 0.3, 0.88, 0.9]] as const) {
      const w = big * scale, count = Math.max(tier === 3 ? 2 : 5, Math.round((around * f) / (w * 1.62)));
      const turn = r.uniform(0, 6.28);
      for (let k = 0; k < count; k++) {
        if (k % 10 === 9) yield;
        const a = turn + ((k + r.uniform(-0.16, 0.16)) / count) * Math.PI * 2, k1 = r.uniform(0.82, 1.18);
        const tall = height * 0.19 * r.uniform(0.85, 1.35) * (tier === 3 ? 1.1 : 1);
        const q = Math.max(0, R(a) * f - w * 0.42 * small);
        // the block is built facing +x, then turned to face off the island
        const block = new Geo(), ca = Math.cos(a), sa = Math.sin(a), y = top - height * d - r.uniform(-0.05, 0.08) * height;
        block.xf = ([x, yy, z]) => [cx + (q + x) * ca - z * sa, yy, cz + (q + x) * sa + z * ca];
        boulder(block, r, [0, y, 0], [w * r.uniform(0.6, 0.8), tall, w * k1], r.choice(CLIFF_RAMPS), 16 + Math.floor(r.random() * 7), tier === 0 ? ceiling : Infinity);
        for (const [c, tris] of block.g) { const into = g.g.get(c); if (into) for (const v of tris) into.push(v); else g.g.set(c, tris); }
      }
    }
    yield;
  }

  // ---- ivy spilling over the rim in clumps, with bare turf between
  const vines = opts.vines ?? 30, falls = Math.ceil(vines * 0.78);
  for (let k = 0; k < falls; k++) {
    if (k % 4 === 3) yield;
    const a = ((k + r.uniform(-0.32, 0.32)) / falls) * Math.PI * 2, q = R(a) + 0.02;
    const x = cx + q * Math.cos(a), z = cz + q * Math.sin(a), width = r.uniform(0.35, 1.35) * Math.min(1, 0.35 + reach / 9);
    const len = r.uniform(0.35, 1) * Math.min(3.4, height * 0.56);
    if (opts.keepOut?.(x, z)) continue;
    ivyFall(g, r, [x, top, z], a, width, len, season);
  }

  // ---- the rim: loose stones, tufts and small flowers, never tall enough to hide what stands behind
  const at = (a: number, f: number): [number, number] => [cx + R(a) * f * Math.cos(a), cz + R(a) * f * Math.sin(a)];
  const near = 1 - 0.32 / Math.max(1.2, reach);
  const rock = (a: number, f: number, s: number) => {
    const [x, z] = at(a, f);
    if (!opts.keepOut?.(x, z)) boulder(g, r, [x, top + s * 0.18, z], [s * r.uniform(0.9, 1.3), s * r.uniform(0.6, 0.85), s], FIELD_STONE, 13);
  };
  for (let k = 0; k < (opts.stones ?? 60) / 2.5; k++) {
    const a = r.uniform(0, 6.283), f = near - r.uniform(0, 0.03), s = r.uniform(0.1, 0.24) * Math.min(1, 0.5 + reach / 8);
    rock(a, f, s);
    if (r.random() < 0.55) rock(a + (s * 1.7) / reach, f - r.uniform(0, 0.02), s * 0.6);
  }
  if (opts.rim === false) return;
  yield;
  const blades = [G3, LIP, mixHex(G3, '#4d7a33', 0.45), G2];
  const petals = season === 'winter' ? ['#fdfaf0', '#fdfaf0', '#e7b3c4'] : season === 'autumn' ? ['#f0b64a', '#e98a4a', '#fff1d8', '#c77fa8'] : ['#fffaf0', '#ffd257', '#f59ab4', '#b59ae0', '#fffaf0'];
  const spots = Math.round(around / (0.62 * (opts.rim ?? 1)));
  for (let k = 0; k < spots; k++) {
    if (k % 24 === 23) yield;
    const a = ((k + r.uniform(-0.4, 0.4)) / spots) * 6.283, [x, z] = at(a, near + r.uniform(-0.01, 0.03) * Math.min(1, 4 / reach)), roll = r.random();
    if (opts.keepOut?.(x, z) || roll > 0.8) continue;
    grassTuft(g, r, [x, top - 0.01, z], r.uniform(0.12, 0.26), blades);
    if (roll > (season === 'winter' ? 0.14 : 0.42)) continue;
    const color = r.choice(petals), m = 2 + Math.floor(r.random() * 4);
    for (let i = 0; i < m; i++) {
      const c: V3 = [x + r.uniform(-0.2, 0.2), top + r.uniform(0.07, 0.2), z + r.uniform(-0.2, 0.2)];
      g.cyl([c[0], top, c[2]], c, 0.007, '#5d8f3f', 3);
      starFlower(g, r, c, [r.uniform(-0.4, 0.4), 1, r.uniform(-0.4, 0.4)], r.uniform(0.05, 0.075), color, color === '#ffd257' ? '#c98524' : P.gold);
    }
  }
}
