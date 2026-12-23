// The finished Lv3 manor's flower garden: a rose arch, a cherry tree, a bench, a broad winding path over a small lawn,
// and flower borders planted in big single-colour groups. Built around its own origin; the props the dog walks around
// come from the shared island rules.
import { seasonProgress } from './seasons';
import { GARDEN_ISLET_WALK } from '../island-placement';
import { GARDEN_ISLET_PROPS as AT, gardenIsletOutline } from '../islands';
import { Geo, P, Rand, lantern, type V3 } from './artisan';
import * as art from './scenery';
import { boulder, FIELD_STONE, IVY, ivyLeaf, mixHex, starFlower } from './island-mesh';
import { flower, flowerClump, layPath, leafyBush, paveStones, plantingSeason, plumeGrass, type PavingStone } from './planting';
import type { Season } from './scenery';
import { CHERRY, speciesTree } from './species-trees';

const LEAF = ['#5f9a45', '#4f8a3d', '#74ab50', '#86b85c'];

/** A layered rose, facing `out`: ruffled outer petals round a furled darker heart. */
function rose(g: Geo, r: Rand, c: V3, out: V3, size: number, color: string) {
  const d = Math.hypot(...out) || 1, n: V3 = [out[0] / d, out[1] / d, out[2] / d];
  const u0: V3 = Math.abs(n[1]) > .9 ? [1, 0, 0] : [-n[2], 0, n[0]], ul = Math.hypot(...u0), u: V3 = [u0[0] / ul, u0[1] / ul, u0[2] / ul];
  const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const p = (a: number, q: number, h: number): V3 => [0, 1, 2].map(i => c[i] + (u[i] * Math.cos(a) + v[i] * Math.sin(a)) * q * size + n[i] * h * size) as V3;
  const deep = mixHex(color, '#a8406a', .28), pale = mixHex(color, '#ffffff', .3), turn = r.uniform(0, 6);
  for (const [count, q, h, base, tint] of [[6, 1, .3, 0, pale], [5, .68, .58, .12, color], [3, .36, .72, .3, deep]] as const) for (let k = 0; k < count; k++) {
    const a = turn + k / count * 6.283 + q, w = 3.6 / count;
    g.quad(p(a, q * .18, base), p(a - w * .5, q * .86, h * .72), p(a, q, h), p(a + w * .5, q * .86, h * .72), k % 2 ? tint : mixHex(tint, '#ffffff', .1));
  }
}

/** A tall delphinium: a leafy foot and a tapering column of florets. */
function delphinium(g: Geo, r: Rand, x: number, z: number, h: number, color: string) {
  const lean: V3 = [r.uniform(-.05, .05), 0, r.uniform(-.03, .06)], at = (t: number): V3 => [x + lean[0] * t, h * t, z + lean[2] * t];
  g.cyl(at(0), at(1), .011, LEAF[1], 4, .006);
  for (let k = 0; k < 6; k++) { const a = k * 2.4, q = at(.04 + k * .055); ivyLeaf(g, q, [Math.cos(a), .35, Math.sin(a)], [-Math.cos(a) * .4, 1, -Math.sin(a) * .4], r.uniform(.13, .19), r.choice(LEAF), r.choice(LEAF)); }
  const rows = 9, dark = mixHex(color, '#5a48b0', .15), pale = mixHex(color, '#ffffff', .45);
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1), c = at(.34 + t * .66), w = .075 * (1 - t * .8), up = h * .066;
    for (let k = 0; k < 5; k++) {
      const a = k * 1.2566 + i * .63, b = a + .95, m = (a + b) / 2;
      g.quad([c[0] + Math.cos(a) * w * .35, c[1] - up * .3, c[2] + Math.sin(a) * w * .35], [c[0] + Math.cos(a) * w, c[1] + up * .4, c[2] + Math.sin(a) * w],
        [c[0] + Math.cos(m) * w * .8, c[1] + up * 1.1, c[2] + Math.sin(m) * w * .8], [c[0] + Math.cos(b) * w, c[1] + up * .2, c[2] + Math.sin(b) * w], i > 6 ? pale : (k + i) % 3 ? color : dark);
    }
  }
}

/** One planted group: a bank of leaves carrying many flowers of the same kind and colour. */
export type BorderGroup = { x: number; z: number; s: number; kind: 'spires' | 'hydrangea' | 'roses' | 'daisies'; color: string };
export function plant(g: Geo, r: Rand, p: BorderGroup) {
  const season = plantingSeason(), winter = season === 'winter';
  // hydrangeas bud green in spring, flush antique rose in autumn, then dry on the bush and stand all winter
  const { x, z, s } = p, color = p.kind !== 'hydrangea' ? p.color : winter ? mixHex(p.color, '#a5835c', .86) : season === 'autumn' ? mixHex(p.color, '#a8606c', .55) : season === 'spring' ? '#bfd493' : p.color;
  if (p.kind === 'daisies') {
    for (let k = 0; k < 8; k++) { const a = k * 2.4, q = .34 * s * Math.sqrt((k + .3) / 8); flowerClump(g, r, x + Math.cos(a) * q, z + Math.sin(a) * q, 0, 1.15 * s, color, 'daisy'); }
    return;
  }
  if (p.kind === 'spires') {
    leafyBush(g, r, [x, .08 * s, z], [.34 * s, .17 * s, .28 * s], LEAF[0], [], .7);
    // tulips before the delphiniums, silvergrass after them
    if (season === 'spring') for (let k = 0; k < 14; k++) { const a = k * 2.4, q = .34 * s * Math.sqrt((k + .3) / 14); flower(g, r, x + Math.cos(a) * q * 1.1, .1 * s, z + Math.sin(a) * q, r.uniform(.2, .3) * s, 'cup', k % 4 ? color : mixHex(color, '#ffffff', .4)); }
    else if (season !== 'summer') for (const [dx, dz] of [[-.13, .02], [.14, -.05], [.02, .14]]) plumeGrass(g, r, x + dx * s, .06 * s, z + dz * s, r.uniform(.6, .78) * s, 5);
    else for (let k = 0; k < 9; k++) { const a = k * 2.4, q = .3 * s * Math.sqrt((k + .2) / 9); delphinium(g, r, x + Math.cos(a) * q * 1.15, z + Math.sin(a) * q, s * (.86 - q * .9 + r.uniform(-.06, .06)), k % 4 ? color : mixHex(color, '#ffffff', .25)); }
    return;
  }
  const high = p.kind === 'roses' ? .27 : .24, rad: V3 = [.36 * s, high * s, .32 * s];
  leafyBush(g, r, [x, high * .75 * s, z], rad, LEAF[p.kind === 'roses' ? 1 : 2], [], .8);
  if (winter && p.kind === 'roses') return;
  const n = p.kind === 'roses' ? { spring: 6, summer: 15, autumn: 5, winter: 0 }[season] : 11, open = season === 'spring' ? .62 : 1;
  for (let k = 0; k < n; k++) {
    // spread over the upper half, the way real heads crowd the top of a bush
    const y = 1 - (k + .5) / n * .92, a = k * 2.399963 + r.uniform(-.2, .2), q = Math.sqrt(1 - y * y), d: V3 = [q * Math.cos(a), y, q * Math.sin(a)];
    const c: V3 = [x + d[0] * rad[0] * 1.02, high * .75 * s + d[1] * rad[1] * 1.06, z + d[2] * rad[2] * 1.02];
    if (p.kind === 'roses') rose(g, r, c, [d[0], d[1] + .35, d[2]], r.uniform(.075, .1) * s * open, color);
    else {
      const w = r.uniform(.105, .135) * s * open, dry = winter ? 1 : 0, deep = mixHex(color, dry ? '#5e4430' : '#5a3f86', .35), base = k % 3 ? color : mixHex(color, dry ? '#c9a878' : '#f3b4d6', .3), pale = dry ? '#e6d3ac' : '#ffffff';
      art.lobe(g, r, c, [w, w * .82, w], [deep, mixHex(base, deep, .45), base, mixHex(base, pale, .22), mixHex(base, pale, .42)], .13, .7);
    }
  }
}

const BLUE = '#8fa4f0', VIOLET = '#a886e6', LILAC = '#b592e0', PINK = '#ee93b8', WHITE = '#fff6ec', GOLD = '#ffcf4d', ROSE = '#f4869f';
/** Tall spires stand along the back and rim, shrubs before them, daisies spill at the front. The lawn stays open. */
const BORDERS: BorderGroup[] = [
  // left, from the lantern round to the arch
  { x: -2.72, z: 1.0, s: .95, kind: 'spires', color: BLUE }, { x: -2.15, z: 1.28, s: 1, kind: 'hydrangea', color: LILAC }, { x: -2.55, z: 1.62, s: .8, kind: 'daisies', color: GOLD },
  { x: -2.84, z: .22, s: 1.02, kind: 'roses', color: WHITE }, { x: -2.78, z: -.48, s: 1.05, kind: 'spires', color: VIOLET }, { x: -1.55, z: -1.72, s: 1, kind: 'hydrangea', color: BLUE },
  { x: -1.5, z: -2.35, s: 1, kind: 'spires', color: BLUE }, { x: -2.35, z: -1.8, s: .85, kind: 'daisies', color: WHITE },
  // right of the arch, under the cherry
  { x: 1.05, z: -2.45, s: 1.05, kind: 'spires', color: VIOLET }, { x: 1.72, z: -2.1, s: 1, kind: 'roses', color: ROSE }, { x: 2.45, z: -1.5, s: 1, kind: 'hydrangea', color: PINK },
  { x: 2.72, z: -.75, s: .95, kind: 'spires', color: BLUE }, { x: 2.85, z: -.05, s: .85, kind: 'daisies', color: GOLD }, { x: 2.78, z: .72, s: 1.08, kind: 'hydrangea', color: VIOLET },
  // the deep front border
  { x: 2.45, z: 1.42, s: 1.05, kind: 'roses', color: WHITE }, { x: 1.72, z: 1.62, s: .8, kind: 'daisies', color: GOLD }, { x: 1.92, z: 2.18, s: 1.05, kind: 'spires', color: BLUE },
  { x: 1.2, z: 2.22, s: 1.05, kind: 'hydrangea', color: PINK }, { x: 1.28, z: 2.78, s: .85, kind: 'daisies', color: WHITE }, { x: .5, z: 2.72, s: .95, kind: 'roses', color: ROSE },
];

export function gardenIslet(season: Season, leaves: string[]) {
  const ground = new Geo(), detail = new Geo(), r = new Rand(23), winter = season === 'winter';
  art.island(ground, gardenIsletOutline, 0, 0, 0, 3.2, 23, season, { vines: 12, pillars: 10, stones: 16,
    keepOut: (x, z) => Math.hypot(x + 1.05, z - 2.95) < .95 }); // the bridge landing stays open
  speciesTree(detail, r, { kind: 'sakura', progress: seasonProgress(), season, leaves: CHERRY, stage: 2, size: .96, at: [AT.sakura.x, 0, AT.sakura.z] });
  art.tree(detail, r, AT.tree.x, AT.tree.z, .34, leaves, winter);

  // From the bridge landing, over the lawn, up one step and under the arch.
  const walk: PavingStone[] = [];
  layPath(walk, r, GARDEN_ISLET_WALK.map(([x, z]) => ({ x, z })), .37);
  paveStones(detail, r, walk);

  const mid = (AT.archLeft.x + AT.archRight.x) / 2, half = (AT.archRight.x - AT.archLeft.x) / 2, az = AT.archLeft.z;
  for (const side of [-1, 1]) for (const dz of [-.15, .15]) detail.cyl([mid + side * half, 0, az + dz], [mid + side * half, 1.45, az + dz], .04, '#f2ece0', 6);
  detail.box(mid, 0, az, half * 2 - .24, .06, .46, '#d6c9ac'); detail.box(mid, .06, az, half * 2 - .3, .025, .4, '#e8dcc0');
  const roses = [ROSE, '#ffb3c4', WHITE, '#f06f8e'];
  for (let k = 0; k <= 26; k++) {
    // up one post, over the top and down the other
    const t = k / 26, a = Math.PI * (t - .25) / .5;
    const [vx, vy] = t < .25 ? [mid - half, t / .25 * 1.4] : t > .75 ? [mid + half, (1 - t) / .25 * 1.4]
      : [mid - Math.cos(a) * half, 1.4 + Math.sin(a) * .55];
    for (let i = 0; i < 26; i++) {
      const u = r.uniform(0, 6.283), v = r.uniform(-.21, .21), out: V3 = [Math.cos(u), Math.sin(u) * .7, v * 4], q = r.uniform(.07, .13);
      ivyLeaf(detail, [vx + Math.cos(u) * q, vy + Math.sin(u) * q, az + v], [r.uniform(-.6, .6), -.7, r.uniform(-.5, .5)], out, r.uniform(.1, .16), r.choice(IVY[season]), r.choice(IVY[season]));
    }
    if (winter || season === 'spring' && k % 2 || season === 'autumn' && k % 4) continue; // the climber opens in spring and fades out in autumn
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) if (s > 0 || i) rose(detail, r, [vx + r.uniform(-.1, .1), vy + r.uniform(-.07, .09), az + s * r.uniform(.2, .25)], [(vx - mid) * .5 + r.uniform(-.3, .3), .25, s], r.uniform(.07, .105), r.choice(roses));
  }
  for (const s of [-1, 1]) leafyBush(detail, r, [mid + s * (half + .1), .14, az + .05], [.24, .2, .26], LEAF[1], winter ? [] : [ROSE, WHITE], 1.1);

  // The bench looks out over the lawn and the path.
  const mark = detail.mark(), { x: bx, z: bz } = AT.bench, turn = .62, ca = Math.cos(turn), sa = Math.sin(turn);
  for (let k = 0; k < 3; k++) detail.box(0, .27, -.13 + k * .125, 1, .04, .11, [P.woodlight, '#c79461', P.woodlight][k]);
  for (let k = 0; k < 2; k++) detail.box(0, .4 + k * .13, -.225 - k * .025, 1, .1, .035, k ? '#c79461' : P.woodmid);
  for (const s of [-1, 1]) {
    detail.box(s * .42, 0, .1, .07, .27, .07, P.wood); detail.box(s * .42, 0, -.2, .07, .6, .06, P.wood);
    detail.box(s * .47, .42, -.05, .06, .035, .36, P.woodmid); detail.box(s * .47, .27, .1, .045, .16, .045, P.wood); detail.box(s * .42, .215, -.05, .05, .05, .3, P.wooddark);
  }
  detail.transformSince(mark, ([x, y, z]) => [bx + x * ca - z * sa, y, bz + x * sa + z * ca]);

  for (const b of BORDERS) plant(detail, r, b);
  for (const [x, z, s] of [[-2.0, .78, .15], [-2.45, 2.02, .2], [2.28, -.35, .16], [.78, 1.92, .17], [2.32, 2.0, .2], [-2.05, -1.55, .17], [.92, -2.0, .14]] as const) {
    boulder(detail, r, [x, s * .3, z], [s * 1.2, s * .85, s], FIELD_STONE, 16);
    boulder(detail, r, [x + s * 1.35, s * .14, z + s * .5], [s * .6, s * .45, s * .55], FIELD_STONE, 12);
  }
  // a few daisies loose in the lawn, never in groups
  if (season === 'spring' || season === 'summer') for (let k = 0; k < 26; k++) {
    const a = r.uniform(0, 6.283), q = 2.1 * Math.sqrt(r.random()), x = Math.cos(a) * q, z = Math.sin(a) * q;
    if (walk.some(s => Math.hypot(s.x - x, s.z - z) < .34)) continue;
    detail.cyl([x, 0, z], [x, .07, z], .005, LEAF[2], 3); starFlower(detail, r, [x, .075, z], [r.uniform(-.3, .3), 1, .2], .034, r.choice([WHITE, WHITE, GOLD]));
  }
  lantern(detail, AT.lantern.x, AT.lantern.z, 0, .8);
  return { ground, detail };
}
