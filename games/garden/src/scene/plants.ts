// Procedural plants in the "artisan" style: folded veined leaves, layered cupped petals, seed discs.
// Each plant is one vertex-coloured mesh built from its species, its own seed (count, height, lean,
// colour) and how far it has grown, so every bed looks a little different and changes as it grows:
// seed → sprout → leafy → bud → bloom. Thirsty plants droop and fade.
import { Color, Mesh, MeshStandardMaterial, DoubleSide, IcosahedronGeometry, MeshBasicMaterial } from 'three';
import parts from './flower-parts.json';
import { Geo, Rand, P, V3 } from './artisan';
import { cropOf, SpeciesId, Stage, speciesOf, STAGE_AT, type CropId } from '../sim';
import { CROP_BUILDERS } from './vegetables';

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

type Tones = [string, string, string];
function tones(col: string, light = 0.18): Tones {
  return [hex(new Color(col).multiplyScalar(0.69)), col, hex(new Color(col).lerp(new Color(P.petalwhite), light))];
}

/** Stamp a Blender surface into the bed mesh. Local X is radial, Y up, Z across.
 * Shear follows the stalk for tight buds without flattening the petal's fold. */
function part(c: Ctx, kind: keyof typeof parts, root: V3, angle: number, reach: number,
  rise: number, width: number, colors: Tones, shear = 0) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const points = parts[kind].vertices.map(([x, y, z]): V3 => {
    const r = x * reach + y * shear, w = z * width;
    return [root[0] + r * ca - w * sa, root[1] + y * rise, root[2] + r * sa + w * ca];
  });
  for (const [a, b, d, tone] of parts[kind].faces) c.g.tri(points[a], points[b], points[d], colors[tone]);
}

function blade(c: Ctx, root: V3, angle: number, reach: number, rise: number, width: number, color: string) {
  part(c, 'leaf', root, angle, reach, rise, width, [P.leaf, color, P.leaf3]);
}

/** Nods everything built since `mark` toward the viewer (+z) and a little to one side, about `at`. */
function nod(c: Ctx, mark: ReturnType<Geo['mark']>, at: V3, front: number, side = 0) {
  const cf = Math.cos(front), sf = Math.sin(front), cs = Math.cos(side), ss = Math.sin(side);
  c.g.transformSince(mark, ([x, y, z]) => {
    const dx = x - at[0], dy = y - at[1], dz = z - at[2], y1 = dy * cf - dz * sf, z1 = dy * sf + dz * cf;
    return [at[0] + dx * cs + y1 * ss, at[1] - dx * ss + y1 * cs, at[2] + z1];
  });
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
  // freshly turned earth: a low heap with a few crumbs round it
  c.g.ell(0, -0.03, 0, 0.29, 0.065, 0.26, P.soil2, 9, 4);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.257 + 0.4, d = 0.24 + (k % 2) * 0.05, s = 0.034 + (k % 3) * 0.008;
    c.g.ell(Math.cos(a) * d, 0.004, Math.sin(a) * d, s, s * 0.7, s, k % 2 ? P.soilrim : P.soil, 5, 2);
  }
}

// ---------- species ----------
function tulip(c: Ctx, multi: string[] | null = null) {
  const n = 2 + Math.floor(c.r.random() * 2);
  for (const [x, z] of spots(c, n, 0.22)) {
    const H = c.r.uniform(0.62, 0.92), h = H * c.veg;
    const col = c.pick();
    c.g.cyl([x, 0, z], [x + 0.04, h, z + 0.02], 0.024, P.leaf2, 6, 0.018);
    // Upright blades wrap the cup, opening into a fan as the stem lengthens.
    for (let k = 0; k < 3; k++) {
      const a = Math.atan2(z, x) + k * 2.4;
      blade(c, [x, 0.02, z], a, 0.1 + 0.18 * c.veg, h * (0.8 - k * 0.14), 0.05 + 0.05 * c.veg, LEAVES[k]);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const cx = x + 0.04, cz = z + 0.02;
    const base: V3 = [cx, h - 0.045, cz];
    const open = c.bloom ? 1 : 0.42 + 0.34 * c.bud;
    for (let k = 0; k < 6; k++) {
      const inner = k % 2 === 1;
      const pc = multi ? multi[k % multi.length] : col;
      const tint = c.bloom ? pc : budCol(pc, c.bud);
      part(c, 'cup', base, k * Math.PI / 3 + x + 0.43, (inner ? 0.143 : 0.17) * open,
        (inner ? 0.37 : 0.32) * (0.54 + 0.46 * open), (inner ? 0.14 : 0.155) * open,
        tones(tint), c.bloom ? (inner ? -0.049 : -0.013) : -0.114 * open);
    }
    c.g.ell(cx, h, cz, 0.065, 0.05, 0.065, c.bloom ? P.gold : P.leaf2, 7, 3);
    if (c.bloom) for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3;
      const tip: V3 = [cx + Math.cos(a) * 0.045, h + 0.19, cz + Math.sin(a) * 0.045];
      c.g.cyl(base, tip, 0.008, P.gold, 4);
      c.g.ell(...tip, 0.016, 0.025, 0.016, '#ab5d36', 5, 3);
    }
  }
}

/** Successively tighter, offset whorls overlap around a high, furled heart. */
function roseCup(c: Ctx, centre: V3, col: string) {
  const [x, y, z] = centre;
  const colors = tones(col, 0.15);
  for (const [count, radius, height, lift, width] of [
    [6, 0.184, 0.104, 0, 0.133], [5, 0.14, 0.147, 0.02, 0.115],
    [4, 0.096, 0.158, 0.047, 0.094], [3, 0.053, 0.155, 0.074, 0.061],
  ]) {
    for (let k = 0; k < count; k++) {
      const angle = k * Math.PI * 2 / count + count * 0.75 + x;
      part(c, 'rose', [x, y + lift, z], angle, radius, height, width, colors, count < 5 ? -0.021 : 0);
    }
  }
  c.g.ell(x, y + 0.167, z, 0.035, 0.048, 0.035, colors[0], 6, 3);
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
    c.g.cyl([x, 0, z], top, 0.019, P.leaf2, 6, 0.013);
    // Three compound sprays, the lowest fullest, turning round the stem.
    const angle = Math.atan2(z, x) + c.r.uniform(-0.35, 0.35);
    const spread = 0.5 + 0.5 * c.veg;
    for (const [f, turn] of [[0.2, 1.9], [0.4, 0], [0.64, Math.PI]]) {
      const a = angle + turn, y = h * f;
      const root: V3 = [x + lean[0] * f, y, z + lean[1] * f];
      const tip: V3 = [root[0] + Math.cos(a) * 0.19 * spread, y + 0.06 * spread, root[2] + Math.sin(a) * 0.19 * spread];
      c.g.cyl(root, tip, 0.008, P.leaf, 4, 0.004);
      for (const offset of [-1.1, 0, 1.1]) {
        const start: V3 = [root[0] + (tip[0] - root[0]) * 0.55, y + 0.02 * spread, root[2] + (tip[2] - root[2]) * 0.55];
        blade(c, start, a + offset, 0.21 * spread, (offset === 0 ? 0.112 : 0.071) * spread,
          0.035 + 0.046 * spread, P.leaf2);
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
      const tint = tones(budCol(col, c.bud));
      for (let k = 0; k < 5; k++) {
        part(c, 'cup', top, k * 1.257, 0.113 * s, 0.25 * s, 0.086 * s, tint, -0.094 * s);
      }
      for (let k = 0; k < 3; k++) blade(c, top, k * 2.094, 0.12 * s, 0.13 * s, 0.04 * s, P.leaf2);
    }
  }
}

function sunflower(c: Ctx) {
  const H = c.r.uniform(1.45, 1.75), h = H * c.veg;
  c.g.cyl([0, 0, 0], [0.04, h, 0.02], 0.03 + 0.02 * c.veg, P.leaf2, 7, 0.026);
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
    const outer: Tones = ['#d27a28', '#f8aa22', '#ffce47'];
    const inner: Tones = ['#e89022', '#ffcb2e', '#ffe17c'];
    for (let k = 0; k < 17; k++) {
      const a = (Math.PI * 2 * k) / 17;
      part(c, 'sun', [cx, h, cz], a, 0.535, 0.07 + 0.016 * (k % 3), 0.098, outer);
      part(c, 'sun', [cx, h + 0.034, cz], a + 0.184, 0.45, 0.113, 0.083, inner);
    }
    c.g.ell(cx, h + 0.065, cz, 0.27, 0.17, 0.27, P.sunmiddle, 12, 5);
    for (let k = 0; k < 40; k++) {
      const a = k * 2.3999, rr = 0.22 * Math.sqrt(k / 40);
      const yy = h + 0.065 + 0.17 * Math.sqrt(Math.max(0, 1 - (rr / 0.27) ** 2));
      c.g.ell(cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr, 0.023, 0.014, 0.023, k % 5 === 0 ? '#df9f45' : '#8a6235', 5, 3);
    }
  } else {
    const s = 0.55 + 0.65 * c.bud;
    for (let k = 0; k < 10; k++) {
      part(c, 'sun', [cx, h, cz], k * Math.PI / 5, 0.23 * s, 0.14 * s, 0.076 * s,
        [P.leaf, P.leaf2, budCol(P.gold, c.bud)]);
    }
    c.g.ell(cx, h + 0.04, cz, 0.16 * s, 0.1 * s, 0.16 * s, P.leaf2, 9, 4);
  }
  // tilt the head toward the viewer (+z), around its own centre
  const ang = c.bloom ? 1.0 : 0.5;
  c.g.transformSince(m, ([vx, vy, vz]) => {
    const dy = vy - h, dz = vz - cz;
    return [vx, h + dy * Math.cos(ang) - dz * Math.sin(ang), cz + dy * Math.sin(ang) + dz * Math.cos(ang)];
  });
}

/** Turn each small four-sepal flower outwards along the dome. */
function hydrangeaFloret(c: Ctx, centre: V3, theta: number, tilt: number, size: number, colors: Tones) {
  // Tangent frame: the florets follow the dome instead of floating horizontally through it.
  const point = (x: number, y: number, z: number): V3 => [
    centre[0] + x * Math.cos(theta) * Math.cos(tilt) - z * Math.sin(theta) + y * Math.cos(theta) * Math.sin(tilt),
    centre[1] - x * Math.sin(tilt) + y * Math.cos(tilt),
    centre[2] + x * Math.sin(theta) * Math.cos(tilt) + z * Math.cos(theta) + y * Math.sin(theta) * Math.sin(tilt),
  ];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.35;
    const points = parts.floret.vertices.map(([x, y, z]) => point(
      size * (Math.cos(a) * x - Math.sin(a) * z * 0.55), size * y * 0.38,
      size * (Math.sin(a) * x + Math.cos(a) * z * 0.55)));
    for (const [i, j, l, tone] of parts.floret.faces) c.g.tri(points[i], points[j], points[l], colors[tone]);
  }
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, r = size * 0.21;
    c.g.tri(point(r * Math.cos(a), 0, r * Math.sin(a)), point(-r * Math.sin(a), 0, r * Math.cos(a)),
      point(0, r, 0), '#fff2bd');
  }
}

function hydrangea(c: Ctx) {
  const scale = c.r.uniform(0.9, 1.02) * (0.32 + 0.68 * c.veg);
  const col = c.pick();
  const light = hex(new Color(col).lerp(new Color(P.petalwhite), 0.27));
  const petals = tones(col), pale = tones(light), shade = tones(petals[0]);
  // Three distinct flower domes, with foliage below them and open space around their necks.
  const heads: V3[] = [[-0.28, 0.73, 0.14], [0.28, 0.8, 0.1], [0, 1.02, -0.28]];
  for (let j = 0; j < heads.length; j++) {
    const [x, h, z] = heads[j].map(v => v * scale);
    c.g.cyl([x * 0.35, 0, z * 0.35], [x, h, z], 0.021 * scale, P.leaf2, 5, 0.013 * scale);
    for (const side of [-1, 1]) {
      const a = j * Math.PI * 2 / 3 + side * 0.8, y = (0.33 + (side + 1) * 0.06) * scale;
      const f = 0.35 + 0.65 * y / h;
      const root: V3 = [x * f, y, z * f];
      blade(c, root, a, 0.37 * scale, 0.14 * scale, 0.165 * scale, j % 2 ? P.leaf3 : P.leaf2);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const s = scale * (c.bloom ? 1 : 0.42 + 0.42 * c.bud);
    // A flower-coloured core prevents green blobs showing through gaps, especially at night.
    c.g.ell(x, h, z, 0.205 * s, 0.145 * s, 0.205 * s, c.bloom ? shade[0] : budCol(col, c.bud), 8, 4);
    const count = c.bloom ? 22 : 16;
    const phase = c.r.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count, theta = i * 2.399963 + phase;
      const tilt = Math.acos(1 - u * 1.55), rad = Math.sin(tilt);
      const centre: V3 = [x + Math.cos(theta) * 0.225 * s * rad, h + Math.cos(tilt) * 0.17 * s, z + Math.sin(theta) * 0.225 * s * rad];
      if (c.bloom) hydrangeaFloret(c, centre, theta, tilt, 0.111 * s, i % 4 === 0 ? pale : i % 3 === 0 ? shade : petals);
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
    const tint = tones(c.bloom ? col : budCol(col, c.bud), 0.25), tip = tones(tint[2], 0.3);
    for (let k = 0; k < 6; k++) {
      const y = h - k * 0.055 * size, f = y / h;
      const root: V3 = [xx + (tx - xx) * f, y, zz + (tz - zz) * f];
      const w = size * (0.046 + 0.042 * Math.sin(k * 0.61));
      for (let lobe = 0; lobe < 3; lobe++) {
        part(c, 'floret', root, a + k * 1.05 + lobe * 2.094, w, size * 0.091, w * 0.85, k < 2 ? tip : tint);
      }
    }
  }
}

function lily(c: Ctx) {
  const n = 1 + Math.floor(c.r.random() * 2);
  for (const [x, z] of spots(c, n, 0.18)) {
    const H = c.r.uniform(0.95, 1.2), h = H * c.veg;
    const col = c.pick();
    c.g.cyl([x, 0, z], [x + 0.05, h, z], 0.022, P.leaf2, 6, 0.016);
    const nl = 3 + Math.floor(5 * c.veg);
    for (let k = 0; k < nl; k++) {
      const f = 0.15 + 0.09 * k, a = k * 2.4;
      blade(c, [x + 0.05 * f, h * f, z], a, 0.17 + 0.12 * c.veg, 0.085 + 0.08 * c.veg, 0.058, P.leaf2);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    const cx = x + 0.05, cz = z;
    if (c.bloom) {
      // six recurved star petals with a pale throat, stamens with orange anthers
      const head = c.g.mark(), tint: Tones = ['#ffda88', col, hex(new Color(col).lerp(new Color('#fff9ec'), 0.42))];
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        part(c, 'lily', [cx, h, cz], a, k % 2 ? 0.342 : 0.375, k % 2 ? 0.193 : 0.153, 0.122, tint);
      }
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + 0.5;
        const tip: V3 = [cx + Math.cos(a) * 0.1, h + 0.237, cz + Math.sin(a) * 0.1];
        c.g.cyl([cx, h, cz], tip, 0.006, '#d9c27a', 3);
        c.g.ell(tip[0], tip[1], tip[2], 0.026, 0.017, 0.017, '#bf582e', 5, 3);
      }
      nod(c, head, [cx, h, cz], 0.6, (x > 0 ? 1 : -1) * 0.25);
    } else {
      const s = 0.5 + 0.5 * c.bud;
      const mark = c.g.mark();
      const colors = tones(budCol(col, c.bud));
      for (let k = 0; k < 6; k++) {
        part(c, 'cup', [cx, h, cz], k * Math.PI / 3, 0.109 * s, 0.34 * s, 0.062 * s, colors, -0.109 * s);
      }
      c.g.transformSince(mark, ([vx, vy, vz]) => [vx + (vy - h) * 0.36, vy, vz]);
    }
  }
}

function daisy(c: Ctx) {
  for (const [x, z] of spots(c, 3, 0.22)) {
    const H = c.r.uniform(0.62, 0.92), h = H * c.veg, radius = 0.205;
    const col = c.pick();
    const cx = x * 1.13, cy = h, cz = z * 1.13;
    c.g.cyl([x, 0, z], [cx, cy, cz], 0.016, P.leaf2, 5, 0.012);
    for (let k = 0; k < 4; k++) {
      blade(c, [x, 0.025, z], k * Math.PI / 2 + Math.atan2(z, x),
        0.11 + 0.16 * c.veg, 0.06 + 0.14 * c.veg, 0.045 + 0.035 * c.veg, LEAVES[k % 3]);
    }
    if (!(c.bud > 0 || c.bloom)) continue;
    if (c.bloom) {
      const tint = tones(col, 0.35), head = c.g.mark();
      for (let k = 0; k < 15; k++) {
        const a = k * Math.PI * 2 / 15;
        part(c, 'ray', [cx, cy + 0.014, cz], a, radius * (k % 2 ? 1.12 : 1), k % 2 ? 0.04 : 0.062, 0.048, tint);
      }
      c.g.ell(cx, cy + 0.06, cz, radius * 0.45, 0.06, radius * 0.45, P.gold, 10, 4);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.3999, rr = radius * 0.25 * Math.sqrt(k / 7);
        c.g.ell(cx + rr * Math.cos(a), cy + 0.113, cz + rr * Math.sin(a), 0.018, 0.014, 0.018, P.yellow, 5, 3);
      }
      nod(c, head, [cx, cy, cz], 0.55, (cx > 0 ? 1 : -1) * 0.18);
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
    const r = R * 0.42, up = R * 0.18, head = c.g.mark();
    const P5 = (k: number, rad: number, lift: number): V3 => [cx + Math.cos(rot + k * Math.PI / 5) * rad, cy + lift, cz + Math.sin(rot + k * Math.PI / 5) * rad];
    for (let k = 0; k < 10; k += 2) {
      const tip = P5(k, R, up + 0.025), l = P5(k - 1, r, up * 0.35), rr = P5(k + 1, r, up * 0.35), mid = P5(k, R * 0.5, up * 0.7), ctr: V3 = [cx, cy + 0.005, cz];
      for (const [p1, p2, p3, col] of [[ctr, l, mid, '#ffd978'], [ctr, mid, rr, '#ffcf5c'], [l, tip, mid, '#e4f1ff'], [mid, tip, rr, '#b9d8ff']] as [V3, V3, V3, string][]) {
        c.g.tri(p1, p2, p3, col); c.g.tri(p1, p3, p2, col);
      }
    }
    c.g.ell(cx, cy + 0.02, cz, R * 0.2, R * 0.14, R * 0.2, '#ffe9a0', 7, 3);
    nod(c, head, [cx, cy, cz], 0.6);
    c.glow!.push([cx, cy + 0.028, cz + 0.02]);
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
    if (cropOf(look.species)) CROP_BUILDERS[sp.look as CropId](c);
    else BUILDERS[sp.look as LookId](c, look.species);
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
  // a sunflower tops the other flowers by half, not by double
  const scale = PLANT_SCALE * (look.species === 'sunflower' ? .8 : 1);
  mesh.scale.setScalar(scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // starlight hearts: tiny unlit lights the bloom pass turns into a soft glow at dusk
  for (const p of c.glow ?? []) {
    const light = new Mesh(STAR_HEART, STAR_GLOW);
    light.position.set(p[0], p[1], p[2]);
    light.userData.noAO = true;
    mesh.add(light);
  }
  return { mesh, height: geo.boundingBox!.max.y * scale };
}
