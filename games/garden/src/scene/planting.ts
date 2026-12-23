// Garden planting shared by the manor's grounds, terraces and cottages: leafy bushes, flower drifts with real stems
// and heads, clipped topiary, potted plants and close-fitted flagstone paths. All of it is small faceted geometry
// that can be merged by the hundred.
import { Geo, P, Rand, V3, pottery } from './artisan';
import { grassTuft, ivyLeaf, IVY, mixHex, starFlower } from './island-mesh';
import { berries, LEAFY, leafRamp, lobe, type Ramp, type Season } from './scenery';

/** The season the garden is drawn in. World sets it once, before any scenery is built. */
let season: Season = 'summer';
export const setPlantingSeason = (s: Season) => { season = s; };
export const plantingSeason = () => season;

const BUSH: Record<Season, string[]> = {
  spring: ['#6fa84a', '#7fb554', '#5f9a48'],
  summer: ['#74ab4c', '#83b852', '#649c49'],
  autumn: ['#b3843a', '#a5643a', '#7f8d42'],
  winter: ['#5c8747', '#6a934e', '#4f7841'],
};
/** Bed flowers: whites and pinks lead, with yellow and violet between. Autumn turns to asters and rust, winter to a few hardy blooms. */
export const BED: Record<Season, string[]> = {
  spring: ['#fff6ea', '#f7a6bd', '#ffd45e', '#b89be2', '#fff6ea', '#ef7f9f'],
  summer: ['#fffaf0', '#f28fae', '#ffd257', '#a98adb', '#fffaf0', '#8fa6ea'],
  autumn: ['#fff1d8', '#e98a4a', '#f0b64a', '#b678a8', '#d9603f'],
  winter: ['#fbf4e8', '#dc93a8', '#a8648f', '#f2cf63'], // hellebores, cyclamen, aconites
};
export const FOLIAGE: Record<Season, string[]> = {
  spring: ['#6aa548', '#7db554', '#589345'],
  summer: ['#5a9242', '#6ea54b', '#4b833d'],
  autumn: ['#8c9142', '#a2843c', '#74863f'],
  winter: ['#76864c', '#918f58', '#627645'],
};

const unit = (x: number, y: number, z: number): V3 => { const d = Math.hypot(x, y, z) || 1; return [x / d, y / d, z / d]; };

/**
 * A leafy bush: a dark faceted core under a coat of separate leaves, optionally in flower. `rad` = half size on each
 * axis, `c` = its centre. `density` scales the number of leaves.
 */
export function leafyBush(g: Geo, r: Rand, c: V3, rad: V3, leaf = r.choice(BUSH[season]), blooms: readonly string[] = [], density = 1) {
  const ramp = leafRamp(leaf), core: Ramp = [mixHex(ramp[0], '#1f3a22', .25), ramp[0], ramp[1], mixHex(ramp[1], ramp[2], .5), ramp[2]];
  lobe(g, r, c, [rad[0] * .9, rad[1] * .9, rad[2] * .9], core, .06, .7, true, LEAFY);
  const mean = (rad[0] + rad[1] + rad[2]) / 3, size = Math.min(.15, .045 + mean * .2), broad = size * 1.16;
  const area = 4 * Math.PI * mean * mean, n = Math.round(Math.min(240, area / (size * size) * 1.15) * density), turn = r.uniform(0, 6.28);
  for (let i = 0; i < n; i++) {
    const y = 1 - (1.72 * (i + .5)) / n, a = turn + i * 2.399963, q = Math.sqrt(Math.max(0, 1 - y * y));
    const d: V3 = [q * Math.cos(a), y, q * Math.sin(a)], out = unit(d[0] / rad[0], d[1] / rad[1], d[2] / rad[2]);
    // leaves droop outward, tips turned a little sideways
    const t = a + r.uniform(-.9, .9), dir = unit(Math.cos(t) * (1 - Math.abs(y) * .3), -.55 + r.uniform(-.3, .3), Math.sin(t) * (1 - Math.abs(y) * .3));
    const k = r.uniform(.9, 1.04), at: V3 = [c[0] + d[0] * rad[0] * k, c[1] + d[1] * rad[1] * k, c[2] + d[2] * rad[2] * k];
    const lit = Math.max(0, Math.min(4, Math.round(y * 1.5 + 2 + r.uniform(-.45, .45)))), s = broad * r.uniform(.8, 1.2);
    // broad leaves cover with fewer of them; the draws stay the same, so whatever is planted next keeps its place
    if (i % 3 !== 1) ivyLeaf(g, at, dir, out, s, ramp[lit], ramp[Math.max(0, lit - 1)]);
  }
  if (season === 'winter') {
    // every other bush is a holly or cotoneaster in berry
    const own = new Rand(r.seed);
    if (own.random() < .5) berries(g, own, c, rad, Math.round(3 + area * 7), Math.min(.034, .016 + mean * .05));
    return;
  }
  if (!blooms.length) return;
  const m = Math.round(area * 26 * density) + 2;
  for (let i = 0; i < m; i++) {
    const y = r.uniform(-.1, 1), a = r.uniform(0, 6.283), q = Math.sqrt(1 - y * y), d: V3 = [q * Math.cos(a), y, q * Math.sin(a)];
    starFlower(g, r, [c[0] + d[0] * rad[0] * 1.08, c[1] + d[1] * rad[1] * 1.08, c[2] + d[2] * rad[2] * 1.08], d, r.uniform(.045, .065), r.choice(blooms));
  }
}

/** A clipped ball of box, or a short cone of it, on the ground. */
export function topiary(g: Geo, r: Rand, x: number, y: number, z: number, size: number, cone = false) {
  const leaf = season === 'winter' ? '#527052' : '#4b8040';
  if (!cone) { leafyBush(g, r, [x, y + size * .85, z], [size, size, size], leaf, [], 1.1); return; }
  g.cyl([x, y, z], [x, y + size * .5, z], size * .14, P.wood, 5);
  for (const [h, w] of [[.95, 1], [1.7, .74], [2.4, .46]] as const) leafyBush(g, r, [x, y + size * h, z], [size * w * .8, size * .62, size * w * .8], leaf, [], .8);
}

type Head = 'star' | 'daisy' | 'spire' | 'globe' | 'cup';
/** One flower on its stem. */
function flower(g: Geo, r: Rand, x: number, y: number, z: number, h: number, head: Head, color: string) {
  const green = r.choice(FOLIAGE[season]), top: V3 = [x + r.uniform(-.04, .04), y + h, z + r.uniform(-.04, .04)];
  g.cyl([x, y, z], top, .008, green, 3);
  const lean: V3 = [r.uniform(-.45, .45), 1, r.uniform(-.2, .65)];
  if (head === 'spire') {
    // lupin or delphinium: florets thinning to a pointed tip
    const n = 7, len = h * .62, dark = mixHex(color, '#6a4aa0', .22), pale = mixHex(color, '#ffffff', .3);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), w = .043 * (1 - t * .78), yy = top[1] - len * (1 - t);
      const p = (a: number, q: number, dy: number): V3 => [top[0] + Math.cos(a) * q, yy + dy, top[2] + Math.sin(a) * q], turn = i * .8;
      for (let k = 0; k < 4; k++) { const a = turn + k * 1.5708; g.tri(p(a, w, 0), p(a + 1.5708, w, 0), p(a + .7854, w * .35, len * .19), k % 2 ? color : i > 4 ? pale : dark); }
    }
  } else if (head === 'globe') {
    lobe(g, r, top, [.065, .055, .065], [mixHex(color, '#7a4a78', .35), mixHex(color, '#7a4a78', .15), color, mixHex(color, '#ffffff', .2), mixHex(color, '#ffffff', .4)], .16, .8, true);
  } else if (head === 'cup') {
    const pale = mixHex(color, '#ffffff', .25);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.2566, b = a + 1.2566, q = .034;
      g.quad([top[0], top[1] - .012, top[2]], [top[0] + Math.cos(a) * q, top[1] + .018, top[2] + Math.sin(a) * q],
        [top[0] + Math.cos((a + b) / 2) * q * .9, top[1] + .068, top[2] + Math.sin((a + b) / 2) * q * .9], [top[0] + Math.cos(b) * q, top[1] + .018, top[2] + Math.sin(b) * q], k % 2 ? color : pale);
    }
  } else starFlower(g, r, top, lean, head === 'daisy' ? .062 : .055, color, color === '#ffd257' || color === '#ffd45e' ? '#b9791f' : P.gold);
}

/** A flowering clump: blades and leaves at the foot, then five or six flowers of one kind above them. */
export function flowerClump(g: Geo, r: Rand, x: number, z: number, y = 0, scale = 1, color = r.choice(BED[season]), head: Head = r.choice(['star', 'daisy', 'spire', 'globe', 'cup'])) {
  const tones = FOLIAGE[season];
  for (let i = 0; i < 9; i++) {
    const a = r.uniform(0, 6.283), q = r.uniform(.02, .1) * scale, dir = unit(Math.cos(a), r.uniform(.25, .9), Math.sin(a));
    ivyLeaf(g, [x + Math.cos(a) * q, y + r.uniform(.01, .08) * scale, z + Math.sin(a) * q], dir, unit(-dir[0] * .4, 1, -dir[2] * .4), r.uniform(.09, .15) * scale, r.choice(tones), r.choice(tones));
  }
  grassTuft(g, r, [x, y, z], .15 * scale, tones);
  if (season === 'winter') {
    // a low winter bloomer, or the seed heads the last summer left standing
    const own = new Rand(r.seed), alive = own.random() < .45, tone = own.choice(BED.winter);
    for (let i = 0; i < (alive ? 4 : 5); i++) {
      const a = i * 2.4 + own.uniform(-.4, .4), q = (.03 + .08 * Math.sqrt(i / 5)) * scale, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
      if (alive) { flower(g, own, px, y, pz, own.uniform(.11, .17) * scale, tone === '#a8648f' ? 'cup' : 'star', tone); continue; }
      const h = own.uniform(.2, .34) * scale, top: V3 = [px + own.uniform(-.05, .05), y + h, pz + own.uniform(-.05, .05)];
      g.cyl([px, y, pz], top, .007, '#a58a58', 3); g.ell(top[0], top[1], top[2], .024, .03, .024, own.choice(['#7d5a3a', '#94704a', '#6d4c34']), 6, 4);
    }
    return;
  }
  const n = head === 'spire' ? 3 : 4 + Math.floor(r.random() * 3);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r.uniform(-.4, .4), q = (.03 + .1 * Math.sqrt(i / n)) * scale;
    flower(g, r, x + Math.cos(a) * q, y, z + Math.sin(a) * q, (head === 'spire' ? r.uniform(.3, .44) : r.uniform(.17, .29)) * scale, head, color);
  }
}

/** A drift of mixed clumps around (x, z), taller ones toward the middle. */
export function flowerDrift(g: Geo, r: Rand, x: number, z: number, n = 4, spread = .22, y = 0) {
  const kinds: Head[] = ['star', 'daisy', 'cup', 'globe', 'spire', 'star'];
  for (let k = 0; k < n; k++) {
    const a = k * 2.399963 + r.uniform(-.3, .3), q = spread * 1.25 * Math.sqrt((k + .3) / n);
    const px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q, near = q < spread * .8;
    flowerClump(g, r, px, pz, y, near ? 1.05 : .85, r.choice(BED[season]), near ? r.choice(kinds) : r.choice(kinds.slice(0, 3)));
  }
}

/** A terracotta pot of flowers or a clipped ball. `s` = 1 is about half a unit tall. */
export function pottedPlant(g: Geo, r: Rand, x: number, y: number, z: number, s: number, ball = false) {
  pottery(g, x, y, z, s);
  if (ball) { topiary(g, r, x, y + .34 * s, z, .26 * s); return; }
  leafyBush(g, r, [x, y + .5 * s, z], [.24 * s, .17 * s, .24 * s], undefined, [r.choice(BED[season]), r.choice(BED[season])], 1.2);
}

/** Ivy leaves scattered over a slab standing at `at`, facing `out`: a wall patch `w` wide and `h` tall, thinning to the top. */
export function ivyPatch(g: Geo, r: Rand, at: V3, out: V3, w: number, h: number, blooms: readonly string[] = [], density = 1) {
  const o = unit(...out), side: V3 = unit(-o[2], 0, o[0]), leaves = IVY[season], n = Math.round(w * h * 95 * density);
  for (let i = 0; i < n; i++) {
    const v = r.random() ** 1.35, s = r.uniform(-.5, .5) * w * (1 - v * .55) + .12 * w * Math.sin(v * 5);
    const p: V3 = [at[0] + side[0] * s + o[0] * .02, at[1] + v * h, at[2] + side[2] * s + o[2] * .02], t = r.uniform(-1, 1);
    ivyLeaf(g, p, unit(side[0] * Math.sin(t), -Math.cos(t), side[2] * Math.sin(t)), o, r.uniform(.07, .125), r.choice(leaves), r.choice(leaves));
    if (blooms.length && season !== 'winter' && r.random() < .1) starFlower(g, r, [p[0] + o[0] * .04, p[1], p[2] + o[2] * .04], [o[0], .35, o[2]], r.uniform(.04, .055), r.choice(blooms));
  }
}

// ---------- paving ----------
export interface PavingStone { x: number; z: number; r: number }
const SAND = '#cdb288';
const SLAB = ['#e2d2b0', '#d9c7a3', '#d0bc95', '#e8dabc', '#dccaa8', '#d5c19c'];

/** Adds staggered stone centres along a line, skipping blocked places and stones already laid (so junctions knit together). */
export function layPath(into: PavingStone[], r: Rand, points: readonly { x: number; z: number }[], half: number, blocked: (x: number, z: number) => boolean = () => false) {
  const step = .33, rows = Math.max(2, Math.round((half * 2) / .3));
  let carry = 0, line = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-4) continue;
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    for (let d = carry; d < len; d += step, line++) {
      for (let k = 0; k < rows; k++) {
        const across = ((k + .5) / rows - .5) * half * 2 + r.uniform(-.045, .045), along = d + (line % 2 ? .04 : -.04) + (k % 2 ? step / 2 : 0) + r.uniform(-.05, .05);
        const x = a.x + ux * along - uz * across, z = a.z + uz * along + ux * across;
        if (blocked(x, z) || into.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < .042)) continue;
        into.push({ x, z, r: r.uniform(.2, .235) });
      }
    }
    carry = (carry - len) % step; if (carry < 0) carry += step;
  }
}

/**
 * Close-fitted flagstones on a bed of sand. Each stone is its share of the ground between its neighbours, trimmed to
 * its own size and set back a little, so the joints stay even and the edge of the path is softly irregular.
 */
export function paveStones(g: Geo, r: Rand, stones: readonly PavingStone[], y = .012, lift = .022) {
  const cells = new Map<string, PavingStone[]>(), key = (x: number, z: number) => `${Math.floor(x / .6)},${Math.floor(z / .6)}`;
  for (const s of stones) { const k = key(s.x, s.z); const c = cells.get(k); if (c) c.push(s); else cells.set(k, [s]); }
  stones.forEach((s, i) => {
    const turn = r.uniform(0, 6.283), sand: V3[] = [];
    let poly: [number, number][] = [];
    for (let k = 0; k < 9; k++) {
      const a = -(turn + (k / 9) * 6.283), q = s.r * r.uniform(.93, 1.07);
      poly.push([Math.cos(a) * q, Math.sin(a) * q]);
      sand.push([s.x + Math.cos(a) * (s.r + .055), y + (i % 7) * .0004, s.z + Math.sin(a) * (s.r + .055)]);
    }
    g.poly(sand, SAND);
    for (let cx = -1; cx <= 1; cx++) for (let cz = -1; cz <= 1; cz++) for (const o of cells.get(key(s.x + cx * .6, s.z + cz * .6)) ?? []) {
      const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz);
      if (o === s || d > s.r + o.r + .03 || d < 1e-3) continue;
      // keep the side of the half-way line that belongs to this stone, less half a joint
      const nx = dx / d, nz = dz / d, limit = d / 2 - .013, next: [number, number][] = [];
      for (let k = 0; k < poly.length; k++) {
        const p = poly[k], q = poly[(k + 1) % poly.length], dp = p[0] * nx + p[1] * nz - limit, dq = q[0] * nx + q[1] * nz - limit;
        if (dp <= 0) next.push(p);
        if (dp * dq < 0) { const t = dp / (dp - dq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
      poly = next;
      if (poly.length < 3) break;
    }
    if (poly.length < 3) return;
    const color = r.choice(SLAB), edge = mixHex(color, '#8d7450', .4), top = y + lift + r.uniform(-.004, .005);
    const cap = poly.map(([px, pz]): V3 => { const q = Math.hypot(px, pz) || 1, k = Math.max(0, 1 - .02 / q); return [s.x + px * k, top, s.z + pz * k]; });
    g.poly(cap, color);
    for (let k = 0; k < poly.length; k++) {
      const j = (k + 1) % poly.length;
      g.quad([s.x + poly[k][0], y, s.z + poly[k][1]], [s.x + poly[j][0], y, s.z + poly[j][1]], cap[j], cap[k], edge);
    }
  });
}

/** Rings of wedge-shaped flags round a centre, for a plaza or terrace: `rings` = [inner radius, outer radius, count]. */
export function paveRings(g: Geo, r: Rand, x: number, z: number, y: number, rings: readonly (readonly [number, number, number])[], lift = .022) {
  const at = (a: number, q: number, yy: number): V3 => [x + Math.cos(a) * q, yy, z + Math.sin(a) * q];
  for (const [q0, q1, n] of rings) {
    const turn = r.uniform(0, 1);
    let start = turn;
    for (let k = 0; k < n; k++) {
      const end = k === n - 1 ? turn + 6.28319 : turn + ((k + 1 + r.uniform(-.13, .13)) / n) * 6.28319;
      const gapA = .013 / q1, color = r.choice(SLAB), edge = mixHex(color, '#8d7450', .4), top = y + lift + r.uniform(-.003, .003), m = Math.max(1, Math.round((end - start) / .2));
      const a0 = start + gapA, a1 = end - gapA, b = .014;
      for (let i = 0; i < m; i++) {
        const u = a0 + ((a1 - a0) * i) / m, v = a0 + ((a1 - a0) * (i + 1)) / m;
        g.quad(at(u, q0 + .013 + b, top), at(v, q0 + .013 + b, top), at(v, q1 - .013 - b, top), at(u, q1 - .013 - b, top), color);
        g.quad(at(u, q1 - .013 - b, top), at(v, q1 - .013 - b, top), at(v, q1 - .013, y), at(u, q1 - .013, y), edge);
        g.quad(at(u, q0 + .013, y), at(v, q0 + .013, y), at(v, q0 + .013 + b, top), at(u, q0 + .013 + b, top), edge);
      }
      start = end;
    }
  }
}
