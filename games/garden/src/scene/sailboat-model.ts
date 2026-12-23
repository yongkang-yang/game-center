// The beach island's flying sailboat, bow along +z, deck about .26 m above the origin. Half-span stays under .9 m so it
// lies alongside either jetty without touching it. Each level is a bigger rig on the same hull.
import { Geo, P, Rand, lantern, range, type V3 } from './artisan';
import { PLANKS, TILES, gableRoof, placed } from './yard-kit';

const LENGTH = [-1.45, 1.6] as const;
const TRIM = ['#7ba7a4', '#c9694a', '#4f7f92'] as const, SAIL = [['#f8efdc', '#f1e3c6'], ['#fbf1dd', '#e59d7a'], ['#fdf6e6', '#7fb1b8']] as const;
const width = (t: number) => .6 * Math.min(1, .66 + t * 1.15) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - .42) / .58) ** 2.3));
const sheer = (t: number) => .34 + .42 * Math.max(0, t - .45) ** 1.7 + .16 * Math.max(0, .25 - t);
const keel = (t: number) => -.17 + .62 * Math.max(0, t - .72) ** 1.6 * 1.6 + .1 * Math.max(0, .15 - t);

function hull(g: Geo, r: Rand, trim: string) {
  const N = 10, rings = range(N + 1).map(i => {
    const t = i / N, z = LENGTH[0] + (LENGTH[1] - LENGTH[0]) * t, w = Math.max(.012, width(t)), k = keel(t), s = sheer(t);
    return [[0, 0], [.5, .1], [.82, .36], [.97, .68], [1, 1]].map(([x, y]) => [x * w, k + (s - k) * y, z] as V3);
  });
  const strakes = ['#7a4e34', '#94633e', '#a8744a', trim];
  for (const side of [-1, 1]) for (const i of range(N)) for (const j of range(4)) {
    const q = [rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]].map(p => [p[0] * side, p[1], p[2]] as V3);
    g.quad(q[0], q[1], q[2], q[3], strakes[j]);
  }
  // transom, stem post, keel and gunwales
  const stern = rings[0]; g.poly([...stern.map(p => [-p[0], p[1], p[2]] as V3).reverse(), ...stern], '#94633e');
  for (const y of [.12, .22]) g.box(0, y, LENGTH[0] - .012, .62, .025, .03, P.woodlight);
  for (const i of range(N)) g.cyl([0, rings[i][0][1] - .02, rings[i][0][2]], [0, rings[i + 1][0][1] - .02, rings[i + 1][0][2]], .035, P.wooddark, 5);
  g.cyl(rings[N][0], [0, sheer(1) + .16, LENGTH[1] + .05], .045, P.wooddark, 6); g.ell(0, sheer(1) + .19, LENGTH[1] + .05, .065, .065, .065, P.gold, 7, 5);
  for (const side of [-1, 1]) for (const i of range(N)) {
    const a = rings[i][4], b = rings[i + 1][4];
    g.cyl([a[0] * side, a[1], a[2]], [b[0] * side, b[1], b[2]], .032, P.woodlight, 5);
  }
  // the deck, plank by plank, a little below the gunwale
  for (const i of range(16)) {
    const t0 = .02 + i * .056, t = t0 + .028; if (t > .94) break;
    g.box(0, sheer(t) - .13, LENGTH[0] + (LENGTH[1] - LENGTH[0]) * t, width(t) * 1.9, .03, .16, PLANKS[(i * 2 + 1) % 3]);
  }
  // rudder and tiller
  g.box(0, -.2, LENGTH[0] - .08, .035, .46, .16, P.woodmid); g.cyl([0, .3, LENGTH[0] - .06], [0, .42, LENGTH[0] + .36], .02, P.wood, 5);
  void r;
}
/** A square sail between four corners, bellied out along `belly`, in vertical cloths. */
function sail(g: Geo, tl: V3, tr: V3, br: V3, bl: V3, belly: V3, colors: readonly string[], cloths = 6) {
  const M = 5, p = (u: number, v: number): V3 => {
    const b = Math.sin(Math.PI * u) ** .8 * Math.sin(Math.PI * Math.min(1, v * .92 + .02)) ** .75;
    return [0, 1, 2].map(c => (tl[c] * (1 - u) + tr[c] * u) * (1 - v) + (bl[c] * (1 - u) + br[c] * u) * v + belly[c] * b) as V3;
  };
  for (const i of range(cloths)) for (const j of range(M))
    g.quad(p(i / cloths, j / M), p((i + 1) / cloths, j / M), p((i + 1) / cloths, (j + 1) / M), p(i / cloths, (j + 1) / M), colors[i % colors.length]);
}
function mast(g: Geo, z: number, foot: number, h: number, half: number, drop: number, colors: readonly string[], flag: string) {
  g.cyl([0, foot, z], [0, h, z], .05, P.wood, 7, .034); g.ell(0, h + .02, z, .05, .04, .05, P.gold, 6, 4);
  const top = h - .16, low = top - drop;
  g.cyl([-half, top, z + .06], [half, top, z + .06], .028, P.woodmid, 6); g.cyl([-half * .84, low, z + .05], [half * .84, low, z + .05], .022, P.woodmid, 6);
  sail(g, [-half * .95, top - .02, z + .07], [half * .95, top - .02, z + .07], [half * .8, low + .02, z + .06], [-half * .8, low + .02, z + .06], [0, 0, .36], colors);
  for (const s of [-1, 1]) g.cyl([0, h - .05, z], [s * .5, .36, z - .28], .008, P.rope, 3);
  g.tri([0, h + .02, z], [0, h - .13, z], [0, h - .05, z - .36], flag); 
}
/** Canvas fins on light ribs, held up at a slant: what the boat flies on. */
function fins(g: Geo, z: number, span: number, colors: readonly string[]) {
  for (const s of [-1, 1]) {
    const root: V3 = [s * .5, .2, z], tips = range(4).map(k => { const a = -.5 + k * .42; return [s * (.5 + span * Math.cos(a * .8)), .2 + span * .62 + .05 * k, z - .06 - Math.sin(a) * .62 * (span / .36)] as V3; });
    for (const [k, t] of tips.entries()) { g.cyl(root, t, .014, P.wooddark, 4); if (k) g.tri(root, tips[k - 1], t, colors[k % colors.length]); }
  }
}
export function sailboatModel(level: number, detailed = true) {
  const g = new Geo(), r = new Rand(70 + level), n = Math.max(1, Math.min(3, level)) - 1, trim = TRIM[n], cloth = SAIL[n];
  hull(g, r, trim);
  if (level < 3) mast(g, .1, .2, 2.5, .78, 1.5, cloth, trim);
  else { mast(g, .42, .2, 2.75, .82, 1.62, cloth, trim); mast(g, -.62, .5, 2.3, .62, .92, cloth, trim); }
  fins(g, -.25, .34, cloth);
  if (level >= 2) {
    fins(g, .5, .26, cloth);
    // bowsprit and jib
    const z = level >= 3 ? .42 : .1;
    g.cyl([0, .56, 1.3], [0, .74, 1.98], .03, P.wood, 6);
    g.tri([0, 2.2, z + .04], [.07, .82, z + .42], [0, .76, 1.92], cloth[0]); g.cyl([0, 2.25, z], [0, .74, 1.96], .008, P.rope, 3);
  }
  if (level === 2) {
    // a small canvas shelter aft
    for (const s of [-1, 1]) for (const z of [-1.2, -.55]) g.cyl([s * .36, .2, z], [s * .36, .78, z], .02, P.wood, 5);
    for (const i of range(6)) { const a = (k: number): V3 => { const q = -1 + k / 3; return [q * .42, .78 + .16 * (1 - q * q), 0]; }, p = a(i), q = a(i + 1); g.quad([p[0], p[1], -1.28], [q[0], q[1], -1.28], [q[0], q[1], -.47], [p[0], p[1], -.47], i % 2 ? cloth[0] : cloth[1]); }
  }
  if (level >= 3) {
    // the stern cabin: panelled sides, a lit window each side and a tiled roof
    g.box(0, .2, -.98, .84, .5, .66, P.walls2); for (const sx of [-1, 1]) { g.box(sx * .425, .36, -.98, .02, .2, .26, P.window); g.box(sx * .43, .34, -.98, .03, .025, .32, P.wood); for (const z of [-1.3, -.66]) g.box(sx * .41, .2, z, .06, .52, .06, P.wood); }
    g.box(0, .22, -.645, .26, .4, .03, P.woodmid); g.ell(.08, .42, -.62, .015, .015, .015, P.gold, 5, 3);
    placed(g, 0, .7, -.98, Math.PI / 2, () => gableRoof(g, r, 0, 0, 0, .82, 1.02, .24, TILES.teal, 3));
    for (const s of [-1, 1]) for (const i of range(5)) g.ell(s * width(.3 + i * .12) * 1.02, sheer(.3 + i * .12) - .1, LENGTH[0] + 3.05 * (.3 + i * .12), .03, .03, .03, P.gold, 5, 3);
    // the stern propeller that lets a loaded boat make way in still air
    g.cyl([0, .06, -1.5], [0, .06, -1.68], .035, P.metal, 6);
  }
  if (detailed) {
    g.lathe(.3, sheer(.62) - .1, .5, [[.05, 0], [.13, .01], [.14, .05], [.07, .06]], P.rope, 9);
    for (const s of [-1, 1]) g.lathe(s * width(.4) * 1.05, .02, -.2 + s * .1, [[.05, 0], [.085, .05], [.085, .12], [.05, .17]], P.rope, 7);
  }
  lantern(g, -.3, 1.18, .3, .44);
  return g;
}
export function boatPropeller() {
  const g = new Geo();
  for (const k of range(4)) { const a = k * Math.PI / 2; g.quad([0, 0, 0], [Math.cos(a - .22) * .2, Math.sin(a - .22) * .2, .03], [Math.cos(a) * .25, Math.sin(a) * .25, 0], [Math.cos(a + .22) * .2, Math.sin(a + .22) * .2, -.03], P.woodlight); }
  g.ell(0, 0, -.01, .045, .045, .05, P.gold, 6, 4);
  return g;
}
