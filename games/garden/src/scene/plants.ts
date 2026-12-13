// Procedural plants in the "artisan" style: folded veined leaves, layered cupped petals, seed discs.
// Each plant is one vertex-coloured mesh built from its species, its own seed (count, height, lean,
// colour) and how far it has grown, so every bed looks a little different and changes as it grows:
// seed → sprout → leafy → bud → bloom. Thirsty plants droop and fade.
import { Color, Mesh, MeshStandardMaterial, DoubleSide, IcosahedronGeometry, MeshBasicMaterial } from 'three';
import { Geo, Rand, P, V3 } from './artisan';
import { SpeciesId, Stage, speciesOf, STAGE_AT } from '../sim';

/** Plants are modelled in the art-study units; this maps them onto our slightly tighter plot grid. */
export const PLANT_SCALE = 0.86;
export const plantMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.78, side: DoubleSide });

export interface Look { species: SpeciesId; seed: number; t: number; stage: Stage; thirsty: boolean; cut?: boolean }

const STAR_HEART = new IcosahedronGeometry(0.03, 1);
const STAR_GLOW = new MeshBasicMaterial({ color: '#fff4c8' });
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const DRY = new Color('#b9a76a');
const GREEN = new Color(P.leaf3);
const hex = (c: Color) => '#' + c.getHexString();
/** Bud colours: the flower colour still mostly green, warming up as the bud swells. */
const budCol = (col: string, bud: number) => hex(new Color(col).lerp(GREEN, 0.75 - 0.5 * bud));

interface Ctx {
  g: Geo; r: Rand;
  veg: number;          // 0..1 vegetative growth (stem height, leaves)
  bud: number;          // 0..1 bud swelling (stage 3)
  bloom: boolean;
  cols: string[];       // this species' flower colours
  pick: () => string;   // one of them, chosen by the plant's seed
  glow?: V3[];          // little lights to add on top (the starlight's star hearts)
}

const LEAVES = [P.leaf, P.leaf2, P.leaf3] as const;

/** A folded leaf pointing away from its own stem. */
function blade(c: Ctx, root: V3, angle: number, reach: number, rise: number, width: number, color: string) {
  c.g.leaf(root, [root[0] + Math.cos(angle) * reach, root[1] + rise, root[2] + Math.sin(angle) * reach],
    width, color, P.leaf, P.leaf3);
}

/** Spots for a clump of n stems inside the bed. */
function spots(c: Ctx, n: number, spread = 0.26): [number, number][] {
  if (n === 1) return [[c.r.uniform(-0.05, 0.05), c.r.uniform(-0.05, 0.05)]];
  const out: [number, number][] = [];
  const a0 = c.r.random() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2, d = spread * (0.7 + c.r.random() * 0.4);
    out.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  return out;
}

function mound(c: Ctx) {
  c.g.ell(0, -0.02, 0, 0.26, 0.06, 0.22, P.soil2, 8, 3);
  c.g.ell(0.05, 0.03, 0.03, 0.055, 0.035, 0.04, '#e1b572', 6, 3);
}

// ---------- species ----------
function tulip(c: Ctx, multi: string[] | null = null) {
  const n = 2 + Math.floor(c.r.random() * 2);
  for (const [x, z] of spots(c, n, 0.22)) {
    const H = c.r.uniform(0.62, 0.92), h = H * c.veg;
    const col = c.pick();
    c.g.cyl([x, 0, z], [x + 0.04, h, z + 0.02], 0.03, P.leaf, 6, 0.022);
    // Upright blades wrap the cup, opening into a fan as the stem lengthens.
    for (let k = 0; k < 3; k++) {
      const a = Math.atan2(z, x) + k * 2.4;
      blade(c, [x, 0.02, z], a, 0.1 + 0.18 * c.veg, h * (0.8 - k * 0.14), 0.05 + 0.05 * c.veg, LEAVES[k]);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    // a cup of six petals, each a curved strip; buds are smaller, closed and greener
    const open = c.bloom ? 1 : 0.48 + 0.36 * c.bud;
    const cx = x + 0.04, cz = z + 0.02;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3, rows: V3[][] = [];
      for (let t = 0; t < 6; t++) {
        const q = t / 5;
        const radius = (0.025 + 0.135 * Math.sin(q * Math.PI * (c.bloom ? 0.62 : 0.98 - 0.13 * c.bud))) * open;
        const yy = h - 0.08 + q * 0.35 * (0.6 + 0.4 * open);
        rows.push([-0.59, -0.3, 0, 0.3, 0.59].map((v) => [cx + radius * Math.cos(a + v), yy - 0.045 * (Math.abs(v) / 0.59) ** 2 * q, cz + radius * Math.sin(a + v)] as V3));
      }
      const pc = multi ? multi[k % multi.length] : col;
      const petalCol = c.bloom ? pc : budCol(pc, c.bud);
      const light = hex(new Color(petalCol).lerp(new Color(P.petalwhite), 0.45));
      for (let j = 0; j < 5; j++) for (let m = 0; m < 4; m++) {
        const tipLight = j === 4 || (j === 3 && k % 2 === 0);
        c.g.quad(rows[j][m], rows[j + 1][m], rows[j + 1][m + 1], rows[j][m + 1], tipLight ? light : petalCol);
      }
    }
    c.g.ell(cx, h - 0.035, cz, 0.055, 0.045, 0.055, c.bloom ? P.gold : P.leaf2, 7, 3);
  }
}

/** Broad overlapping cup petals, with a darker throat and a softly lit rolled rim. */
function roseCup(c: Ctx, centre: V3, col: string) {
  const pale = hex(new Color(col).lerp(new Color(P.petalwhite), 0.28));
  const shade = hex(new Color(col).multiplyScalar(0.88));
  for (let layer = 0; layer < 3; layer++) {
    const count = 7 - layer, radius = 0.215 - layer * 0.058;
    for (let k = 0; k < count; k++) {
      const angle = k * Math.PI * 2 / count + layer * 0.52;
      const rows: V3[][] = [];
      for (let j = 0; j < 4; j++) {
        const t = j / 3, r = radius * (0.22 + 0.78 * t);
        rows.push([-1, -0.5, 0, 0.5, 1].map(v => {
          const a = angle + v * (0.57 * Math.sin(t * Math.PI * 0.72) + 0.12);
          return [centre[0] + Math.cos(a) * r,
            centre[1] + layer * 0.052 + 0.12 * t * t - 0.025 * v * v * t,
            centre[2] + Math.sin(a) * r] as V3;
        }));
      }
      for (let j = 0; j < 3; j++) for (let m = 0; m < 4; m++)
        c.g.quad(rows[j][m], rows[j + 1][m], rows[j + 1][m + 1], rows[j][m + 1], j === 2 ? pale : j === 0 ? shade : col);
    }
  }
  // A small closed spiral at the centre; no extra mesh or material.
  c.g.lathe(centre[0], centre[1] + 0.12, centre[2], [[0.026, 0], [0.04, 0.045], [0.025, 0.083], [0.009, 0.085]], shade, 7);
  for (let k = 0; k < 3; k++) c.g.petal([centre[0], centre[1] + 0.19, centre[2]], k * Math.PI * 2 / 3 + 0.4, 0.041, 0.022, pale, 0.025, 0.008);
}

function rose(c: Ctx, blue = false) {
  const n = 1 + Math.floor(c.r.random() * 2.4);
  let index = 0;
  for (const [x, z] of spots(c, n, 0.265)) {
    // Separate flower heads horizontally and vertically, with a bare neck above the leaves.
    const h = (0.91 + (index++ % 3) * 0.13 + c.r.uniform(-0.035, 0.035)) * c.veg;
    const col = hex(new Color(c.pick()).lerp(new Color(blue ? P.blue : P.pink), blue ? 0.16 : 0.12));
    const lean: [number, number] = [x * 0.12 + 0.025, z * 0.12];
    const top: V3 = [x + lean[0], h, z + lean[1]];
    c.g.cyl([x, 0, z], top, 0.024, P.leaf2, 6, 0.016);
    // Only two compound sprays, alternating outwards; no duplicate generic foliage.
    const angle = Math.atan2(z, x) + c.r.uniform(-0.35, 0.35);
    const spread = 0.5 + 0.5 * c.veg;
    for (const [f, side] of [[0.36, 1], [0.62, -1]]) {
      const a = angle + (side < 0 ? Math.PI : 0), y = h * f;
      const root: V3 = [x + lean[0] * f, y, z + lean[1] * f];
      const tip: V3 = [root[0] + Math.cos(a) * 0.19 * spread, y + 0.06 * spread, root[2] + Math.sin(a) * 0.19 * spread];
      c.g.cyl(root, tip, 0.008, P.leaf, 4, 0.004);
      for (const offset of [-1.1, 0, 1.1]) {
        const start: V3 = [root[0] + (tip[0] - root[0]) * 0.55, y + 0.02 * spread, root[2] + (tip[2] - root[2]) * 0.55];
        c.g.leaf(start, [tip[0] + Math.cos(a + offset) * 0.15 * spread, y + (offset === 0 ? 0.12 : 0.07) * spread, tip[2] + Math.sin(a + offset) * 0.15 * spread], 0.025 + 0.035 * spread, P.leaf3, P.leaf2, P.leaf3);
      }
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const [cx, cy, cz] = top;
    for (let k = 0; k < 5; k++) {
      const a = k * Math.PI * 2 / 5;
      c.g.leaf([cx, cy - 0.035, cz], [cx + Math.cos(a) * 0.085, cy + 0.015, cz + Math.sin(a) * 0.085], 0.018, P.leaf2);
    }
    if (c.bloom) roseCup(c, top, col);
    else {
      const s = 0.6 + 0.4 * c.bud;
      c.g.lathe(cx, cy, cz, [[0.025, 0], [0.105 * s, 0.07 * s], [0.08 * s, 0.17 * s], [0, 0.23 * s]], budCol(col, c.bud), 8);
      for (let k = 0; k < 3; k++) blade(c, top, k * 2.094, 0.12 * s, 0.13 * s, 0.04 * s, P.leaf2);
    }
  }
}

function sunflower(c: Ctx) {
  const H = c.r.uniform(1.45, 1.75), h = H * c.veg;
  c.g.cyl([0, 0, 0], [0.04, h, 0.02], 0.038 + 0.027 * c.veg, P.leaf, 7, 0.03);
  // Broad paired seed leaves, then alternating leaves higher up the stalk.
  for (let k = 0; k < 5; k++) {
    const f = k < 2 ? 0.22 : 0.4 + (k - 2) * 0.14;
    const size = k < 2 ? 0.54 + 0.34 * c.veg : c.veg;
    blade(c, [0.04 * f, f * h, 0.02 * f], k < 2 ? k * Math.PI + 0.3 : k * 2.4,
      0.44 * size, 0.11 * size, 0.17 * size, LEAVES[k % 3]);
  }
  if (!(c.bud > 0 || c.bloom)) return;
  const m = c.g.mark();
  const cx = 0.04, cz = 0.02;
  if (c.bloom) {
    for (let k = 0; k < 15; k++) {
      const a = (Math.PI * 2 * k) / 15;
      c.g.petal([cx, h, cz], a, 0.51, 0.085, k % 3 ? P.yellow : P.gold, 0.09);
      c.g.petal([cx, h - 0.025, cz], a + 0.13, 0.44, 0.077, P.gold, 0.07);
    }
    c.g.ell(cx, h + 0.065, cz, 0.27, 0.17, 0.27, P.sunmiddle, 12, 5);
    for (let k = 0; k < 40; k++) {
      const a = k * 2.3999, rr = 0.22 * Math.sqrt(k / 40);
      const yy = h + 0.065 + 0.17 * Math.sqrt(Math.max(0, 1 - (rr / 0.27) ** 2));
      c.g.ell(cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr, 0.016, 0.011, 0.016, k % 4 === 0 ? P.gold : '#8a6235', 5, 3);
    }
  } else {
    const s = 0.55 + 0.65 * c.bud;
    for (let k = 0; k < 10; k++) c.g.petal([cx, h, cz], (Math.PI * 2 * k) / 10, 0.22 * s, 0.07 * s, k % 2 ? P.leaf2 : budCol(P.gold, c.bud), 0.12);
    c.g.ell(cx, h + 0.04, cz, 0.16 * s, 0.1 * s, 0.16 * s, P.leaf2, 9, 4);
  }
  // tilt the head toward the viewer (+z), around its own centre
  const ang = c.bloom ? 1.0 : 0.5;
  c.g.transformSince(m, ([vx, vy, vz]) => {
    const dy = vy - h, dz = vz - cz;
    return [vx, h + dy * Math.cos(ang) - dz * Math.sin(ang), cz + dy * Math.sin(ang) + dz * Math.cos(ang)];
  });
}

/** A four-sepal floret on a domed head. Six facets per sepal keep dense beds inexpensive. */
function hydrangeaFloret(c: Ctx, centre: V3, theta: number, tilt: number, size: number, col: string, light: string) {
  // Tangent frame: the florets follow the dome instead of floating horizontally through it.
  const point = (x: number, y: number, z: number): V3 => [
    centre[0] + x * Math.cos(theta) * Math.cos(tilt) - z * Math.sin(theta) + y * Math.cos(theta) * Math.sin(tilt),
    centre[1] - x * Math.sin(tilt) + y * Math.cos(tilt),
    centre[2] + x * Math.sin(theta) * Math.cos(tilt) + z * Math.cos(theta) + y * Math.sin(theta) * Math.sin(tilt),
  ];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.35;
    const petal = (r: number, w: number, y: number) => point(
      size * (Math.cos(a) * r - Math.sin(a) * w), size * y,
      size * (Math.sin(a) * r + Math.cos(a) * w));
    const outline = [petal(0.06, 0, 0), petal(0.48, -0.48, 0.04), petal(0.92, -0.32, 0.02),
      petal(1, 0, 0), petal(0.92, 0.32, 0.02), petal(0.48, 0.48, 0.04)];
    const ridge = petal(0.5, 0, 0.08);
    for (let j = 0; j < 6; j++) c.g.tri(outline[j], outline[(j + 1) % 6], ridge, j === 2 ? light : col);
  }
  c.g.quad(point(-size * 0.12, size * 0.06, 0), point(0, size * 0.06, size * 0.12),
    point(size * 0.12, size * 0.06, 0), point(0, size * 0.06, -size * 0.12), light);
}

function hydrangea(c: Ctx) {
  const scale = c.r.uniform(0.9, 1.02) * (0.32 + 0.68 * c.veg);
  const col = c.pick();
  const light = hex(new Color(col).lerp(new Color(P.petalwhite), 0.22));
  // Three distinct flower domes, with foliage below them and open space around their necks.
  const heads: V3[] = [[-0.28, 0.73, 0.14], [0.28, 0.8, 0.1], [0, 1.02, -0.28]];
  for (let j = 0; j < heads.length; j++) {
    const [x, h, z] = heads[j].map(v => v * scale);
    c.g.cyl([x * 0.35, 0, z * 0.35], [x, h, z], 0.025 * scale, P.leaf2, 5, 0.014 * scale);
    for (const side of [-1, 1]) {
      const a = j * Math.PI * 2 / 3 + side * 0.8, y = (0.33 + (side + 1) * 0.06) * scale;
      const f = 0.35 + 0.65 * y / h;
      const root: V3 = [x * f, y, z * f];
      c.g.leaf(root, [root[0] + Math.cos(a) * 0.34 * scale, y + 0.12 * scale, root[2] + Math.sin(a) * 0.34 * scale], 0.15 * scale, j % 2 ? P.leaf3 : P.leaf2, P.leaf2, P.leaf3);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const s = scale * (c.bloom ? 1 : 0.42 + 0.42 * c.bud);
    // A flower-coloured core prevents green blobs showing through gaps, especially at night.
    c.g.ell(x, h, z, 0.205 * s, 0.145 * s, 0.205 * s, c.bloom ? col : budCol(col, c.bud), 8, 4);
    const count = c.bloom ? 34 : 16;
    const phase = c.r.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count, theta = i * 2.399963 + phase;
      const tilt = Math.acos(1 - u * 1.55), rad = Math.sin(tilt);
      const centre: V3 = [x + Math.cos(theta) * 0.225 * s * rad, h + Math.cos(tilt) * 0.17 * s, z + Math.sin(theta) * 0.225 * s * rad];
      if (c.bloom) hydrangeaFloret(c, centre, theta, tilt, 0.074 * s, i % 5 === 0 ? light : col, light);
      else c.g.ell(...centre, 0.065 * s, 0.068 * s, 0.065 * s, budCol(i % 3 ? col : light, c.bud), 5, 3);
    }
  }
}

function lavender(c: Ctx) {
  const n = 7 + Math.floor(c.r.random() * 3);
  for (let j = 0; j < n; j++) {
    const a = j * 2.3999, rr = 0.08 + 0.028 * j;
    const xx = Math.cos(a) * rr, zz = Math.sin(a) * rr;
    const h = c.r.uniform(0.62, 1.05) * c.veg;
    const tx = xx + Math.cos(a) * 0.06, tz = zz + Math.sin(a) * 0.06;
    c.g.cyl([xx, 0, zz], [tx, h, tz], 0.018, '#6f8f5c', 5, 0.012);
    for (const side of [-1, 1]) {
      blade(c, [xx, h * 0.16, zz], a + side * 0.9, 0.09 + c.veg * 0.1, h * 0.34, 0.035, '#8aaa83');
    }
    // Draw the same colour in every stage so later stems keep their seeded height.
    const col = c.pick();
    if (!(c.bud > 0 || c.bloom)) continue;
    const size = c.bloom ? 1 : 0.45 + 0.35 * c.bud;
    const light = hex(new Color(col).lerp(new Color(P.petalwhite), 0.28));
    for (let k = 0; k < 6; k++) {
      const y = h - k * 0.056 * size;
      const w = size * (0.046 + 0.029 * Math.sin(k * 0.65));
      const tone = k < 2 ? light : col;
      c.g.ell(tx, y, tz, w, 0.05 * size, w, c.bloom ? tone : budCol(tone, c.bud), 6, 3);
    }
  }
}

function lily(c: Ctx) {
  const n = 1 + Math.floor(c.r.random() * 2);
  for (const [x, z] of spots(c, n, 0.18)) {
    const H = c.r.uniform(0.95, 1.2), h = H * c.veg;
    const col = c.pick();
    c.g.cyl([x, 0, z], [x + 0.05, h, z], 0.032, P.leaf, 6, 0.024);
    const nl = 3 + Math.floor(5 * c.veg);
    for (let k = 0; k < nl; k++) {
      const f = 0.15 + 0.09 * k, a = k * 2.4;
      blade(c, [x + 0.05 * f, h * f, z], a, 0.17 + 0.12 * c.veg, 0.085 + 0.08 * c.veg, 0.058, P.leaf2);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const cx = x + 0.05, cz = z;
    if (c.bloom) {
      // six recurved star petals with a pale throat, stamens with orange anthers
      const throat = hex(new Color(col).lerp(new Color('#fff6dd'), 0.5));
      for (let k = 0; k < 6; k++) c.g.petal([cx, h, cz], (k * Math.PI) / 3 + (k % 2) * 0.1, 0.34, 0.098, k % 2 ? col : throat, 0.12, 0.045);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + 0.5;
        const tip: V3 = [cx + Math.cos(a) * 0.1, h + 0.15, cz + Math.sin(a) * 0.1];
        c.g.cyl([cx, h, cz], tip, 0.006, '#d9c27a', 3);
        c.g.ell(tip[0], tip[1], tip[2], 0.014, 0.02, 0.014, '#c8642a', 5, 3);
      }
    } else {
      const s = 0.5 + 0.5 * c.bud;
      const mark = c.g.mark();
      c.g.lathe(cx, h, cz, [[0.02, 0], [0.09 * s, 0.095 * s], [0.06 * s, 0.24 * s], [0, 0.34 * s]], budCol(col, c.bud), 6);
      c.g.transformSince(mark, ([vx, vy, vz]) => [vx + (vy - h) * 0.36, vy, vz]);
    }
  }
}

function daisy(c: Ctx) {
  for (const [x, z] of spots(c, 3, 0.22)) {
    const H = c.r.uniform(0.62, 0.92), h = H * c.veg, radius = 0.205;
    const col = c.pick();
    const cx = x * 1.13, cy = h, cz = z * 1.13;
    c.g.cyl([x, 0, z], [cx, cy, cz], 0.022, P.leaf, 5, 0.016);
    for (let k = 0; k < 4; k++) {
      blade(c, [x, 0.025, z], k * Math.PI / 2 + Math.atan2(z, x),
        0.11 + 0.16 * c.veg, 0.06 + 0.14 * c.veg, 0.045 + 0.035 * c.veg, LEAVES[k % 3]);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    if (c.bloom) {
      for (let k = 0; k < 10; k++) c.g.petal([cx, cy + 0.02, cz], (k * Math.PI * 2) / 10, radius, radius * 0.26, col, 0.035);
      c.g.ell(cx, cy + 0.06, cz, radius * 0.45, 0.06, radius * 0.45, P.gold, 10, 4);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.3999, rr = radius * 0.25 * Math.sqrt(k / 7);
        c.g.ell(cx + rr * Math.cos(a), cy + 0.1, cz + rr * Math.sin(a), 0.014, 0.011, 0.014, P.yellow, 5, 3);
      }
    } else {
      const s = 0.5 + 0.5 * c.bud;
      c.g.ell(cx, cy + 0.04, cz, 0.095 * s, 0.085 * s, 0.095 * s, budCol(col, c.bud), 7, 4);
      for (let k = 0; k < 5; k++) blade(c, [cx, cy, cz], k * Math.PI * 2 / 5, 0.105 * s, 0.055 * s, 0.034 * s, P.leaf2);
    }
  }
}

function sakura(c: Ctx) {
  // a small tree: tapered trunk forking into branches that end in blossom (or leaf) clouds
  const H = (1.6 + c.r.random() * 0.3) * c.veg;
  c.g.cyl([0, 0, 0], [0.03, H, 0], 0.09 * (0.5 + c.veg * 0.5), '#6b4a36', 7, 0.05);
  for (let k = 0; k < 6; k++) {
    const a = k * 2.3999, len = (0.42 + c.r.random() * 0.25) * c.veg;
    const y0 = H * (0.55 + c.r.random() * 0.3);
    const tip: V3 = [Math.cos(a) * len, y0 + len * 0.7, Math.sin(a) * len];
    c.g.cyl([0, y0, 0], tip, 0.04, '#71503b', 6, 0.018);
    for (let j = 0; j < 4; j++) {
      const col = c.bloom ? c.pick() : c.bud > 0 ? hex(new Color(P.leaf3).lerp(new Color(c.cols[1] ?? c.cols[0]), 0.15 + 0.45 * c.bud)) : c.r.choice(LEAVES);
      const s = (0.15 + c.r.random() * 0.09) * (0.4 + 0.6 * c.veg);
      c.g.ell(tip[0] + c.r.uniform(-0.15, 0.15), tip[1] + c.r.uniform(-0.05, 0.12), tip[2] + c.r.uniform(-0.15, 0.15), s, s * 0.8, s, col, 8, 4);
    }
  }
  if (c.bloom) {
    // a few fallen petals on the soil
    for (let k = 0; k < 9; k++) {
      const a = c.r.random() * Math.PI * 2, d = 0.12 + c.r.random() * 0.3;
      c.g.petal([Math.cos(a) * d, 0.012, Math.sin(a) * d], c.r.random() * 6, 0.05, 0.03, c.cols[k % c.cols.length], 0.005);
    }
  }
}

/** The quest's starlight: slender silver-green stems, each topped with a five-pointed star flower
 *  (pale blue tips, a warm gold heart) that keeps a soft light of its own. */
function starlight(c: Ctx) {
  c.glow = [];
  // a rosette of slender silver-teal blades at the foot
  const nb = 4 + Math.round(5 * c.veg);
  for (let k = 0; k < nb; k++) {
    const a = k * 2.3999 + c.r.random() * 0.3, len = 0.22 + 0.16 * c.veg;
    c.g.leaf([0, 0.02, 0], [Math.cos(a) * len, 0.12 + 0.12 * c.veg, Math.sin(a) * len], 0.035, k % 2 ? '#8fbfae' : '#a9d1c2', '#6f9a8a', '#d6ece4');
  }
  const star = (cx: number, cy: number, cz: number, R: number, rot: number) => {
    const r = R * 0.42, up = R * 0.18;
    const P5 = (k: number, rad: number, lift: number): V3 => [cx + Math.cos(rot + k * Math.PI / 5) * rad, cy + lift, cz + Math.sin(rot + k * Math.PI / 5) * rad];
    for (let k = 0; k < 10; k += 2) {
      const tip = P5(k, R, up + 0.025), l = P5(k - 1, r, up * 0.35), rr = P5(k + 1, r, up * 0.35), mid = P5(k, R * 0.5, up * 0.7), ctr: V3 = [cx, cy + 0.005, cz];
      for (const [p1, p2, p3, col] of [[ctr, l, mid, '#ffd978'], [ctr, mid, rr, '#ffcf5c'], [l, tip, mid, '#e4f1ff'], [mid, tip, rr, '#b9d8ff']] as [V3, V3, V3, string][]) {
        c.g.tri(p1, p2, p3, col); c.g.tri(p1, p3, p2, col);
      }
    }
    c.g.ell(cx, cy + 0.02, cz, R * 0.2, R * 0.14, R * 0.2, '#ffe9a0', 7, 3);
    c.glow!.push([cx, cy + 0.035, cz]);
  };
  for (const [x, z] of spots(c, 3, 0.15)) {
    const H = c.r.uniform(0.62, 0.9), h = H * c.veg, top: V3 = [x + c.r.uniform(-0.05, 0.05), h, z + c.r.uniform(-0.05, 0.05)];
    c.g.cyl([x, 0, z], top, 0.02, '#7fa79a', 6, 0.014);
    for (const f of [0.35, 0.6]) { const y = h * f, a = c.r.random() * 6; c.g.leaf([x, y, z], [x + Math.cos(a) * 0.14, y + 0.08, z + Math.sin(a) * 0.14], 0.03, '#a9d1c2', '#6f9a8a', '#d6ece4'); }
    if (!(c.bud > 0 || c.bloom)) continue;
    const [cx, cy, cz] = top;
    if (!c.bloom) { const s2 = 0.5 + 0.5 * c.bud; c.g.ell(cx, cy + 0.05 * s2, cz, 0.05 * s2, 0.08 * s2, 0.05 * s2, budCol('#ffe9a0', c.bud), 7, 4); continue; }
    star(cx, cy, cz, 0.2, c.r.random() * Math.PI);
    // a little side sprig with a smaller star
    const a = c.r.random() * Math.PI * 2, sx = x + (cx - x) * 0.6, sy = h * 0.62, sz = z + (cz - z) * 0.6, ex = sx + Math.cos(a) * 0.13, ez = sz + Math.sin(a) * 0.13;
    c.g.cyl([sx, sy, sz], [ex, sy + 0.1, ez], 0.009, '#7fa79a', 4);
    star(ex, sy + 0.1, ez, 0.09, c.r.random() * Math.PI);
  }
}

type LookId = 'tulip' | 'lavender' | 'lily' | 'hydrangea' | 'rose' | 'sunflower' | 'sakura' | 'daisy' | 'starlight';
const BUILDERS: Record<LookId, (c: Ctx, sp: SpeciesId) => void> = {
  tulip: (c, sp) => tulip(c, sp === 'rainbow' ? c.cols : null),
  lavender: (c) => lavender(c), lily: (c) => lily(c), hydrangea: (c) => hydrangea(c),
  rose: (c, sp) => rose(c, sp === 'bluerose'), sunflower: (c) => sunflower(c), sakura: (c) => sakura(c), daisy: (c) => daisy(c), starlight: (c) => starlight(c),
};

/** Returns a mesh standing at the origin (soil level) and its approximate height. */
export function buildPlant(look: Look): { mesh: Mesh; height: number } {
  const r = new Rand(look.seed * 7 + 13);
  const sp = speciesOf(look.species);
  const cols = sp.colors;
  const own = cols[Math.floor(r.random() * cols.length)];
  const start = look.cut ? 0.3 : 0.12;
  const c: Ctx = {
    g: new Geo(), r, cols,
    pick: () => (r.random() < 0.7 ? own : r.choice(cols)),
    // height grows over the whole bloom (full height just before it opens), not all at the start;
    // a harvested plant starts from a trimmed clump
    veg: start + (1 - start) * smooth(look.t / 0.9),
    bud: look.stage === 3 ? 0.12 + 0.88 * smooth((look.t - STAGE_AT[3]) / (1 - STAGE_AT[3])) : 0,
    bloom: look.stage === 4,
  };
  mound(c);
  if (look.stage > 0 || look.cut) {
    // Use the same roots, stem count and seed from the first leaves through regrowth.
    BUILDERS[sp.look as LookId](c, look.species);
  }

  // Pale cut faces distinguish a trimmed crown from a newly planted seedling.
  // Keep the stubs low so the next set of leaves grows over them.
  if (look.cut && look.stage < 2) {
    for (const side of [-1, 1]) {
      const x = 0.13 * side, y = side < 0 ? 0.18 : 0.24;
      c.g.cyl([x * 0.55, 0, 0.06], [x, y, 0.15], 0.052, '#789149', 6, 0.042);
      c.g.cyl([x, y, 0.15], [x, y + 0.016, 0.15], 0.042, '#f3d49a', 6);
    }
  }

  const geo = c.g.geometry('all', look.thirsty ? (col) => col.lerp(DRY, 0.35) : undefined)!;
  geo.computeBoundingBox();
  const top = geo.boundingBox!.max.y;
  if (look.thirsty && top > 0.15) {
    // wilt: bend everything over, more toward the top
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, pos.getY(i)) / top;
      pos.setX(i, pos.getX(i) + t * t * top * 0.22);
      pos.setY(i, pos.getY(i) - t * t * top * 0.08);
    }
    geo.computeVertexNormals();
    geo.computeBoundingBox();
  }
  const mesh = new Mesh(geo, plantMaterial);
  mesh.scale.setScalar(PLANT_SCALE);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // starlight hearts: tiny unlit lights the bloom pass turns into a soft glow at dusk
  for (const p of c.glow ?? []) {
    const light = new Mesh(STAR_HEART, STAR_GLOW);
    light.position.set(p[0], p[1], p[2]);
    light.userData.noAO = true;
    mesh.add(light);
  }
  return { mesh, height: geo.boundingBox!.max.y * PLANT_SCALE };
}
