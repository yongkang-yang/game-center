// The Lv3 flower islet's four planting beds and everything around them: a low plank frame round each bed, a stone
// cross path, a gourd trellis, a scarecrow, a work table and a rope-linked rim. Built around the islet's own origin.
import { ISLET_BEDS_LV3, isletOutline, isletScale } from '../islands';
import { Geo, P, Rand, lantern, type V3 } from './artisan';
import { ivyLeaf, mixHex, starFlower } from './island-mesh';
import { flowerClump, layPath, leafyBush, paveStones, plantingSeason, type PavingStone } from './planting';

const PLANKS = ['#b98350', '#a87446', '#c08e5b', '#9f6c41'];
const FURROW = ['#5b3a27', '#643f2a', '#523322'];
const STRAW = ['#e3c273', '#d3ad5b', '#edd18a'];

function bed(g: Geo, r: Rand, bx: number, bz: number, half: number) {
  for (const c of FURROW) g.earth.add(c);
  // earth first: a dark slab, then low rounded furrows running along the bed
  g.box(bx, 0, bz, half * 2 - .1, .135, half * 2 - .1, FURROW[2]);
  const rows = 7, inner = half - .11, step = inner * 2 / rows;
  for (let k = 0; k < rows; k++) {
    const z = bz - inner + step * (k + .5), n = 9;
    for (let i = 0; i < n; i++) {
      const x0 = bx - inner + (inner * 2 * i) / n, x1 = x0 + inner * 2 / n, h = .185 + r.uniform(-.008, .012), w = step * .5;
      const a: V3 = [x0, .13, z - w], b: V3 = [x1, .13, z - w], c: V3 = [x1, h, z], d: V3 = [x0, h, z], e: V3 = [x1, .13, z + w], f: V3 = [x0, .13, z + w];
      g.quad(a, d, c, b, FURROW[(k + i) % 2]);
      g.quad(d, f, e, c, FURROW[(k + i) % 2 + (r.random() < .2 ? 1 : 0)]);
    }
  }
  // two planks per side, slightly uneven, capped by a flat rail and pegged at squat corner posts
  for (const side of [-1, 1]) {
    for (const [y, h] of [[0, .105], [.112, .095]] as const) {
      g.box(bx, y, bz + side * (half - .035), half * 2 - .06, h, .07, r.choice(PLANKS));
      g.box(bx + side * (half - .035), y, bz, .07, h, half * 2 - .06, r.choice(PLANKS));
    }
    g.box(bx, .207, bz + side * (half - .035), half * 2 + .02, .022, .115, '#cf9d68');
    g.box(bx + side * (half - .035), .207, bz, .115, .022, half * 2 - .16, '#cf9d68');
    for (const s of [-1, 1]) {
      g.box(bx + side * (half - .02), 0, bz + s * (half - .02), .125, .255, .125, P.wood);
      g.box(bx + side * (half - .02), .255, bz + s * (half - .02), .15, .025, .15, P.wooddark);
    }
  }
}

function scarecrow(g: Geo, r: Rand, x: number, z: number) {
  const at = (dx: number, y: number, dz = 0): V3 => [x + dx, y, z + dz];
  g.cyl(at(0, 0), at(0, .98), .034, P.wooddark, 6);
  g.cyl(at(-.46, .76), at(.46, .72), .026, P.woodmid, 6);
  // a patched shirt with full sleeves over the cross pole, straw at the cuffs, belt and hem
  g.cyl(at(0, .36), at(0, .8), .2, '#4f7fae', 9, .12);
  g.cyl(at(0, .34), at(0, .39), .205, '#8a5a3a', 9, .2);
  for (const s of [-1, 1]) {
    g.cyl(at(s * .08, .755), at(s * .37, .735), .085, '#5b8cba', 7, .07);
    for (let k = 0; k < 7; k++) g.cyl(at(s * .37, .735), at(s * r.uniform(.45, .53), .735 + r.uniform(-.07, .06), r.uniform(-.06, .06)), .011, r.choice(STRAW), 3);
  }
  for (let k = 0; k < 15; k++) { const a = k / 15 * 6.283; g.cyl(at(Math.cos(a) * .17, .36, Math.sin(a) * .17), at(Math.cos(a) * .215, r.uniform(.2, .27), Math.sin(a) * .215), .013, r.choice(STRAW), 3); }
  g.box(x + .06, .5, z + .165, .09, .09, .02, '#e0a24a', .2); g.box(x - .07, .62, z + .145, .075, .075, .02, '#cf6d5a', -.3);
  // sack head with stitched eyes and smile, a red neckerchief, and a wide straw hat
  g.ell(x, .92, z, .135, .14, .125, '#efd6a6', 9, 6);
  g.cyl(at(0, .77), at(0, .82), .13, '#cf5a4c', 8, .1); g.cone(x + .03, .66, z + .12, .05, .12, '#cf5a4c', 4);
  for (const s of [-1, 1]) g.ell(x + s * .048, .945, z + .115, .016, .02, .012, '#4b3527', 5, 3);
  g.ell(x, .912, z + .13, .02, .016, .025, '#e59a57', 5, 3);
  for (let k = -2; k <= 2; k++) g.box(x + k * .021, .866 + Math.abs(k) * .007, z + .112, .012, .011, .012, '#7a4a35');
  g.cyl(at(0, .995), at(.004, 1.02), .245, STRAW[1], 12, .225); g.cyl(at(0, 1.02), at(.02, 1.17), .145, STRAW[0], 10, .085); g.cyl(at(0, 1.02), at(0, 1.055), .149, '#c65a48', 10, .142);
}

/** A small striped gourd hanging from (x, y, z). */
function gourd(g: Geo, x: number, y: number, z: number, s: number, tone: string, rib: string) {
  g.cyl([x, y, z], [x, y - .07, z], .009, '#5d7a3c', 4);
  for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283; g.ell(x + Math.cos(a) * s * .48, y - .07 - s * .82, z + Math.sin(a) * s * .48, s * .56, s * .84, s * .56, k % 2 ? tone : rib, 7, 5); }
  g.cyl([x, y - .1, z], [x, y - .06, z], .02, '#6f8a45', 5, .012);
}

/** The climbing frame: two stout posts with a pole lashed across, rungs and strings, and a gourd vine over all of it. */
function trellis(g: Geo, r: Rand, a: [number, number], b: [number, number]) {
  const season = plantingSeason(), H = 1.62, n = 7;
  const p = (t: number, y: number, off = 0): V3 => {
    const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1;
    return [a[0] + dx * t - dz / d * off, y, a[1] + dz * t + dx / d * off];
  };
  for (const t of [0, 1]) {
    const [x, , z] = p(t, 0); g.box(x, 0, z, .17, .06, .17, P.stone);
    g.cyl(p(t, 0), p(t, H + .16), .052, P.woodmid, 8, .044); g.ell(x, H + .16, z, .046, .025, .046, P.woodlight, 8, 4);
    g.cyl(p(t, .02, -.26), p(t, .78, -.02), .026, P.wood, 6); // a prop behind each post
    for (const y of [H - .035, H, H + .035]) g.lathe(x, y, z, [[.05, -.012], [.064, 0], [.05, .012]], P.rope, 9);
  }
  g.cyl(p(-.07, H, .05), p(1.07, H + .01, .05), .042, P.woodlight, 7); g.cyl(p(-.05, .84, .045), p(1.05, .85, .045), .03, P.woodmid, 7); g.cyl(p(-.05, .2, .045), p(1.05, .2, .045), .026, P.woodmid, 7);
  for (let k = 1; k < n; k++) g.cyl(p(k / n, .02, .03), p(k / n + r.uniform(-.01, .01), H, .03), .014, k % 2 ? P.woodlight : P.woodmid, 5);
  for (const y of [.52, 1.12, 1.38]) g.cyl(p(0, y, .03), p(1, y + r.uniform(-.02, .02), .03), .011, P.rope, 4);
  // Young vines climb in spring, flower and set fruit in summer, and hang heavy and yellowing in autumn. In winter the
  // dry stems stay on the frame with a few crisp leaves and the last gourds left for seed.
  const leaves = { spring: ['#7fb452', '#74a94b', '#90c062'], summer: ['#5f9a41', '#6da548', '#4d8539', '#7cb352'], autumn: ['#b59a42', '#8f9142', '#c4a950', '#7f9a45'], winter: ['#a67f4c', '#8f6b41', '#b8935a'] }[season];
  const stem = season === 'winter' ? '#8d6b46' : '#5d8a3c', off = .1, height = season === 'spring' ? .62 : 1;
  for (let k = 0; k <= n * 2; k++) {
    const t0 = k / (n * 2), top = Math.min(H + .1, r.uniform(1.3, 1.78)) * height, turn = r.uniform(0, 6);
    let last = p(t0, .02, off * .5);
    for (let i = 1; i <= 11; i++) {
      const q = p(Math.min(1.02, Math.max(-.02, t0 + Math.sin(turn + i * .8) * .05)), top * i / 11, off * .6 + Math.cos(turn + i) * .025);
      g.cyl(last, q, season === 'winter' ? .011 : .01, stem, 4); last = q;
      for (let j = 0, m = season === 'winter' ? (r.random() < .3 ? 1 : 0) : 3; j < m; j++) {
        const w = r.uniform(0, 6.283), s = r.random() < .72 ? 1 : -1, c = r.choice(leaves);
        ivyLeaf(g, [q[0] + Math.cos(w) * .07, q[1] + r.uniform(-.06, .06), q[2] + s * r.uniform(.03, .1)], [Math.cos(w) * .8, -.6, Math.sin(w) * .3], [0, .4, s], season === 'winter' ? r.uniform(.08, .12) : r.uniform(.13, .2), c, mixHex(c, '#ffffff', .1));
      }
      if (season === 'winter' && r.random() < .22) g.tube([q, [q[0] + .03, q[1] + .03, q[2] + .04], [q[0] + .05, q[1], q[2] + .05], [q[0] + .03, q[1] - .02, q[2] + .06]], .005, stem, 3); // a curled tendril
      if (i > 2 && r.random() < (season === 'summer' ? .3 : season === 'spring' ? .14 : 0)) starFlower(g, r, [q[0], q[1], q[2] + .13], [r.uniform(-.3, .3), .2, 1], r.uniform(.07, .09), '#ffd23f', '#e2932f');
    }
  }
  const fruit: [number, number, number][] = season === 'spring' ? [] : season === 'winter' ? [[.16, 1.5, .075], [.52, .82, .085], [.8, 1.36, .07]] : [[.09, 1.02, .085], [.24, 1.5, .08], [.36, .76, .1], [.5, 1.22, .09], [.63, .68, .095], [.74, 1.48, .085], [.9, 1.02, .1]];
  for (const [t, y, s] of fruit) { const [x, , z] = p(t, 0, .15), k = season === 'summer' ? .85 : 1.1; gourd(g, x, y, z, s * k, ...(season === 'summer' ? ['#e9b93f', '#d9c04e'] : ['#e58a34', '#d97a2a']) as [string, string]); }
}

/** A plank table with a crate of roots, a stack of pots and a watering can beneath. Faces the middle of the islet. */
function workTable(g: Geo, r: Rand, x: number, z: number) {
  for (let k = 0; k < 3; k++) g.box(x - .15 + k * .15, .4, z, .14, .035, .86, PLANKS[k]);
  for (const sx of [-.16, .16]) for (const sz of [-.36, .36]) g.box(x + sx, 0, z + sz, .06, .4, .06, P.wooddark);
  for (const sz of [-.36, .36]) g.box(x, .33, z + sz, .36, .06, .04, P.wood);
  const cz = z + .17;
  for (const s of [-1, 1]) for (const y of [.44, .505]) { g.box(x + s * .14, y, cz, .02, .055, .34, PLANKS[y > .5 ? 0 : 2]); g.box(x, y, cz + s * .16, .28, .055, .02, PLANKS[y > .5 ? 3 : 1]); }
  g.box(x, .435, cz, .27, .02, .31, P.wooddark);
  for (let k = 0; k < 9; k++) {
    const cx = x - .08 + (k % 3) * .08 + r.uniform(-.01, .01), z0 = cz - .1 + Math.floor(k / 3) * .1;
    g.cyl([cx, .47, z0], [cx + r.uniform(-.02, .02), .585, z0 + r.uniform(-.02, .02)], .02, '#ee8a3c', 6, .032);
    for (let j = 0; j < 3; j++) g.cyl([cx, .58, z0], [cx + r.uniform(-.045, .045), .66, z0 + r.uniform(-.045, .045)], .008, '#69a045', 3, .015);
  }
  for (const [y, s] of [[.435, 1], [.5, .92]] as const) g.lathe(x, y, z - .22, [[.055 * s, 0], [.08 * s, .1 * s], [.09 * s, .1 * s], [.09 * s, .125 * s]], y > .45 ? P.terralight : P.terra, 9);
  g.cyl([x + .02, 0, z - .05], [x + .02, .17, z - .05], .09, P.tin, 9, .08); g.cyl([x + .1, .06, z - .05], [x + .24, .2, z - .05], .018, P.tin2, 5); g.tube([[x - .06, .13, z - .05], [x - .14, .17, z - .05], [x - .14, .06, z - .05], [x - .07, .04, z - .05]], .011, P.tin2, 4);
}

/** Returns where the lantern stands, for its light. */
export function flowerIsletGarden(g: Geo): { x: number; z: number } {
  const r = new Rand(505), { centers, half, hx } = ISLET_BEDS_LV3, k = isletScale(3);
  const rim = (a: number, inset = .34): [number, number] => { const d = isletOutline(a) * k - inset; return [Math.cos(a) * d, Math.sin(a) * d]; };
  for (const [x, z] of centers) bed(g, r, x, z, half);

  // From the bridge landing round to the back, then the cross between the beds.
  const walk: PavingStone[] = [], row = (pts: [number, number][], w: number) => layPath(walk, r, pts.map(([x, z]) => ({ x, z })), w, (x, z) => centers.some(([bx, bz]) => Math.abs(x - bx) < half + .13 && Math.abs(z - bz) < half + .13));
  row([[-2.42, -2.0], [-2.0, -2.34], [-1.2, -2.4], [0, -2.42]], .2);
  row([[0, -2.42], [0, 2.4]], .1); row([[-2.4, 0], [2.4, 0]], .1);
  paveStones(g, r, walk);

  scarecrow(g, r, ...rim(-2.02, .62));
  trellis(g, new Rand(506), [.12, -2.66], [1.78, -2.58]);
  workTable(g, r, ...rim(3.1, .5));
  // Stone posts and a slack rope round the open front, flowers heaped at their feet.
  let last: [number, number] | null = null;
  const posts = 11, from = -.02, step = .245, colors = ['#fffaf0', '#f28fae', '#ffd257', '#a98adb', '#8fa6ea'];
  for (let i = 0; i < posts; i++) {
    const a = from + i * step, [x, z] = rim(a, .26);
    g.box(x, 0, z, .15, .33, .15, '#d9d0bd'); g.box(x, 0, z, .19, .06, .19, '#c9bfab'); g.box(x, .33, z, .19, .05, .19, '#ece5d6'); g.cone(x, .38, z, .1, .05, '#e2dac8', 4);
    if (last) {
      const at = (t: number): V3 => [last![0] + (x - last![0]) * t, .29 - .3 * t * (1 - t), last![1] + (z - last![1]) * t];
      for (let j = 0; j < 5; j++) g.cyl(at(j / 5), at((j + 1) / 5), .017, P.rope, 5);
      const c = colors[i % 5];
      for (let j = 0; j < 4; j++) { const [fx, fz] = rim(a - step * (.24 + j * .175), .3 + (j % 2) * .13); flowerClump(g, r, fx, fz, 0, j % 2 ? .95 : 1.15, j < 3 ? c : colors[(i + 2) % 5], j < 3 ? (['daisy', 'globe', 'cup', 'spire', 'star'] as const)[i % 5] : 'daisy'); }
    }
    last = [x, z];
  }
  for (const a of [-1.85, -.62, -2.78]) { const [x, z] = rim(a, .3); leafyBush(g, r, [x, .13, z], [.24, .19, .22], undefined, [colors[0], mixHex('#f28fae', '#ffffff', .2)], 1.1); }
  const [x, z] = [hx + .42, -hx - .12]; lantern(g, x, z, 0, .72);
  return { x, z };
}
