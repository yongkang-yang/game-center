// Procedural plants in the "artisan" style: folded veined leaves, layered cupped petals, seed discs.
// Each plant is one vertex-coloured mesh built from its species, its own seed (count, height, lean,
// colour) and how far it has grown, so every bed looks a little different and changes as it grows:
// seed → sprout → leafy → bud → bloom. Thirsty plants droop and fade.
import { Color, Mesh, MeshStandardMaterial, DoubleSide, IcosahedronGeometry, MeshBasicMaterial } from 'three';
import { Geo, Rand, P, foliage, V3 } from './artisan';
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

function stem(c: Ctx, x: number, z: number, h: number, r = 0.037, lean: [number, number] = [0.06, 0.02], leaves = true): V3 {
  const top: V3 = [x + lean[0], h, z + lean[1]];
  c.g.cyl([x, 0, z], top, r, P.leaf, 6, r * 0.68);
  if (leaves) for (const f of [0.22, 0.48]) if (f * h > 0.08) foliage(c.g, c.r, x + lean[0] * f, h * f + 0.1, z + lean[1] * f, 0.27 * Math.min(1, 0.5 + c.veg * 0.5), LEAVES);
  return top;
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

function sprouts(c: Ctx, size: number) {
  const n = 2 + Math.floor(c.r.random() * 2);
  for (let k = 0; k < n; k++) {
    const x = c.r.uniform(-0.2, 0.2), z = c.r.uniform(-0.18, 0.18), h = (0.1 + c.r.random() * 0.12) * size + 0.05;
    c.g.cyl([x, 0, z], [x + 0.02, h, z], 0.022, P.leaf, 5);
    for (const s of [-1, 1]) c.g.leaf([x, h, z], [x + s * 0.11 * size, h + 0.05 * size, z + 0.03], 0.05 * size + 0.01, P.leaf3);
  }
}

function mound(c: Ctx) {
  c.g.ell(0, -0.02, 0, 0.26, 0.06, 0.22, P.soil2, 8, 3);
  c.g.ell(0.05, 0.03, 0.03, 0.035, 0.022, 0.03, '#c9a46a', 6, 3);
}

// ---------- species ----------
function tulip(c: Ctx, multi: string[] | null = null) {
  const n = 2 + Math.floor(c.r.random() * 2);
  for (const [x, z] of spots(c, n, 0.22)) {
    const H = c.r.uniform(0.62, 0.92), h = H * c.veg;
    const col = c.pick();
    c.g.cyl([x, 0, z], [x + 0.04, h, z + 0.02], 0.03, P.leaf, 6, 0.022);
    for (const s of [-1, 1]) c.g.leaf([x, 0.04, z], [x + s * 0.22, Math.max(0.12, h * 0.75), z + 0.1], 0.08, P.leaf2);
    if (!(c.bud > 0 || c.bloom)) continue;
    // a cup of six petals, each a curved strip; buds are smaller, closed and greener
    const open = c.bloom ? 1 : 0.45 + 0.3 * c.bud;
    const cx = x + 0.04, cz = z + 0.02;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3, rows: V3[][] = [];
      for (let t = 0; t < 6; t++) {
        const q = t / 5;
        const radius = (0.025 + 0.135 * Math.sin(q * Math.PI * (c.bloom ? 0.72 : 0.9))) * open;
        const yy = h - 0.08 + q * 0.35 * (0.6 + 0.4 * open);
        rows.push([-0.59, -0.3, 0, 0.3, 0.59].map((v) => [cx + radius * Math.cos(a + v), yy - 0.045 * (Math.abs(v) / 0.59) ** 2 * q, cz + radius * Math.sin(a + v)] as V3));
      }
      const pc = multi ? multi[k % multi.length] : col;
      const petalCol = c.bloom ? pc : budCol(pc, c.bud);
      const light = hex(new Color(petalCol).lerp(new Color(P.petalwhite), 0.45));
      for (let j = 0; j < 5; j++) for (let m = 0; m < 4; m++) {
        const tipLight = c.bloom && (j + m + k) % 5 === 0;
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
    for (const [f, side] of [[0.36, 1], [0.62, -1]]) {
      const a = angle + (side < 0 ? Math.PI : 0), y = h * f;
      const root: V3 = [x + lean[0] * f, y, z + lean[1] * f];
      const tip: V3 = [root[0] + Math.cos(a) * 0.19 * c.veg, y + 0.06 * c.veg, root[2] + Math.sin(a) * 0.19 * c.veg];
      c.g.cyl(root, tip, 0.008, P.leaf, 4, 0.004);
      for (const offset of [-1.1, 0, 1.1]) {
        const start: V3 = [root[0] + (tip[0] - root[0]) * 0.55, y + 0.02 * c.veg, root[2] + (tip[2] - root[2]) * 0.55];
        c.g.leaf(start, [tip[0] + Math.cos(a + offset) * 0.15 * c.veg, y + (offset === 0 ? 0.12 : 0.07) * c.veg, tip[2] + Math.sin(a + offset) * 0.15 * c.veg], 0.06 * c.veg, P.leaf3, P.leaf2, P.leaf3);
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
      const s = 0.55 + 0.45 * c.bud;
      c.g.ell(cx, cy + 0.065 * s, cz, 0.055 * s, 0.1 * s, 0.055 * s, budCol(col, c.bud), 7, 4);
    }
  }
}

function sunflower(c: Ctx) {
  const H = c.r.uniform(1.45, 1.75), h = H * c.veg;
  stem(c, 0, 0, h, 0.065, [0.04, 0.02]);
  // big leaves up the stem
  for (let k = 0; k < 3; k++) {
    const y = h * (0.3 + k * 0.18), a = k * 2.4;
    c.g.leaf([0.02, y, 0.01], [0.02 + Math.cos(a) * 0.36, y + 0.02, 0.01 + Math.sin(a) * 0.36], 0.14, LEAVES[k % 3]);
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
    const s = 0.4 + 0.5 * c.bud;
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
  const scale = c.r.uniform(0.9, 1.02) * (0.45 + 0.55 * c.veg);
  const col = c.pick();
  const light = hex(new Color(col).lerp(new Color(P.petalwhite), 0.22));
  // Three distinct flower domes, with foliage below them and open space around their necks.
  const heads: V3[] = [[-0.28, 0.73, 0.14], [0.28, 0.8, 0.1], [0, 1.02, -0.28]];
  for (let j = 0; j < heads.length; j++) {
    const [x, h, z] = heads[j].map(v => v * scale);
    c.g.cyl([x * 0.35, 0, z * 0.35], [x, h, z], 0.025 * scale, P.leaf2, 5, 0.014 * scale);
    for (const side of [-1, 1]) {
      const a = j * Math.PI * 2 / 3 + side * 0.8, y = (0.33 + (side + 1) * 0.06) * scale;
      const root: V3 = [x * 0.65, y, z * 0.65];
      c.g.leaf(root, [root[0] + Math.cos(a) * 0.28 * scale, y + 0.085 * scale, root[2] + Math.sin(a) * 0.28 * scale], 0.11 * scale, j % 2 ? P.leaf3 : P.leaf2, P.leaf2, P.leaf3);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const s = scale * (c.bloom ? 1 : 0.35 + 0.55 * c.bud);
    // A flower-coloured core prevents green blobs showing through gaps, especially at night.
    c.g.ell(x, h, z, 0.205 * s, 0.145 * s, 0.205 * s, c.bloom ? col : budCol(col, c.bud), 8, 4);
    const count = c.bloom ? 34 : 20;
    const phase = c.r.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count, theta = i * 2.399963 + phase;
      const tilt = Math.acos(1 - u * 1.55), rad = Math.sin(tilt);
      const centre: V3 = [x + Math.cos(theta) * 0.225 * s * rad, h + Math.cos(tilt) * 0.17 * s, z + Math.sin(theta) * 0.225 * s * rad];
      hydrangeaFloret(c, centre, theta, tilt, 0.074 * s,
        c.bloom ? (i % 5 === 0 ? light : col) : budCol(col, c.bud), c.bloom ? light : budCol(light, c.bud));
    }
  }
}

function lavender(c: Ctx) {
  const n = 7 + Math.floor(c.r.random() * 3);
  for (let j = 0; j < n; j++) {
    const a = j * 2.3999, rr = 0.08 + 0.028 * j;
    const xx = Math.cos(a) * rr, zz = Math.sin(a) * rr;
    const h = c.r.uniform(0.62, 1.05) * c.veg;
    c.g.cyl([xx, 0, zz], [xx + Math.cos(a) * 0.06, h, zz + Math.sin(a) * 0.06], 0.022, '#6f8f5c', 5);
    if (j % 2 === 0) foliage(c.g, c.r, xx, 0.22, zz, 0.2, ['#7f9d6a', '#8aa77a', P.leaf2]);
    if (!(c.bud > 0 || c.bloom)) continue;
    const tx = xx + Math.cos(a) * 0.06, tz = zz + Math.sin(a) * 0.06;
    const m = c.bloom ? 7 : 3 + Math.round(3 * c.bud);
    for (let k = 0; k < m; k++) {
      const yy = h - 0.05 - k * 0.057;
      const col = c.bloom ? c.r.choice(c.cols) : budCol(c.cols[0], c.bud);
      c.g.ell(tx, yy, tz, 0.06 * (1 - k * 0.04), 0.05, 0.058 * (1 - k * 0.04), col, 6, 3);
    }
  }
}

function lily(c: Ctx) {
  const n = 1 + Math.floor(c.r.random() * 2);
  for (const [x, z] of spots(c, n, 0.18)) {
    const H = c.r.uniform(0.95, 1.2), h = H * c.veg;
    const col = c.pick();
    c.g.cyl([x, 0, z], [x + 0.05, h, z], 0.032, P.leaf, 6, 0.024);
    const nl = Math.max(3, Math.round(8 * c.veg));
    for (let k = 0; k < nl; k++) {
      const y = h * (0.15 + 0.7 * (k / nl)), a = k * 2.4;
      c.g.leaf([x, y, z], [x + Math.cos(a) * 0.2, y + 0.06, z + Math.sin(a) * 0.2], 0.035, P.leaf2);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const cx = x + 0.05, cz = z;
    if (c.bloom) {
      // six recurved star petals with a pale throat, stamens with orange anthers
      const throat = hex(new Color(col).lerp(new Color('#fff6dd'), 0.5));
      for (let k = 0; k < 6; k++) c.g.petal([cx, h, cz], (k * Math.PI) / 3 + (k % 2) * 0.1, 0.3, 0.075, k % 2 ? col : throat, 0.14, 0.12);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + 0.5;
        const tip: V3 = [cx + Math.cos(a) * 0.1, h + 0.15, cz + Math.sin(a) * 0.1];
        c.g.cyl([cx, h, cz], tip, 0.006, '#d9c27a', 3);
        c.g.ell(tip[0], tip[1], tip[2], 0.014, 0.02, 0.014, '#c8642a', 5, 3);
      }
    } else {
      const s = 0.5 + 0.5 * c.bud;
      c.g.ell(cx + 0.03, h + 0.1 * s, cz, 0.045 * s, 0.13 * s, 0.045 * s, budCol(col, c.bud), 7, 4);
    }
  }
}

function daisy(c: Ctx) {
  for (const [x, z] of spots(c, 3, 0.22)) {
    const H = c.r.uniform(0.62, 0.92), h = H * c.veg, radius = 0.15;
    const col = c.pick();
    const [cx, cy, cz] = stem(c, x, z, h, 0.028);
    if (!(c.bud > 0 || c.bloom)) continue;
    if (c.bloom) {
      for (let k = 0; k < 10; k++) c.g.petal([cx, cy + 0.02, cz], (k * Math.PI * 2) / 10, radius, radius * 0.19, col, 0.035);
      c.g.ell(cx, cy + 0.06, cz, radius * 0.45, 0.06, radius * 0.45, P.gold, 10, 4);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.3999, rr = radius * 0.25 * Math.sqrt(k / 7);
        c.g.ell(cx + rr * Math.cos(a), cy + 0.1, cz + rr * Math.sin(a), 0.014, 0.011, 0.014, P.yellow, 5, 3);
      }
    } else {
      const s = 0.5 + 0.5 * c.bud;
      c.g.ell(cx, cy + 0.03, cz, 0.06 * s, 0.05 * s, 0.06 * s, budCol(col, c.bud), 7, 3);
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
  const c: Ctx = {
    g: new Geo(), r, cols,
    pick: () => (r.random() < 0.7 ? own : r.choice(cols)),
    // height grows over the whole bloom (full height just before it opens), not all at the start;
    // a harvested plant starts from a trimmed clump
    veg: Math.max(look.cut ? 0.3 : 0.15, smooth((look.t - STAGE_AT[1]) / 0.8)),
    bud: look.stage === 3 ? smooth((look.t - STAGE_AT[3]) / (1 - STAGE_AT[3])) : 0,
    bloom: look.stage === 4,
  };
  mound(c);
  if (look.stage <= 1 && !look.cut) { if (look.stage === 1) sprouts(c, 0.5 + 1.5 * smooth((look.t - STAGE_AT[1]) / (STAGE_AT[2] - STAGE_AT[1]))); }
  else BUILDERS[(sp.look in BUILDERS ? sp.look : 'tulip') as LookId](c, look.species);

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
