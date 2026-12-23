// Oil works: the port's small refinery and the lighthouse's lamp-oil tank, each growing with its level.
import { Geo, P, Rand, lantern, range } from './artisan';
import { TILES, gableRoof, mooringPost, placed } from './yard-kit';

const COPPER = ['#c07a4d', '#cf8a5a', '#b06b42'] as const, BRICK = [P.roof, P.roof2, P.terra, P.roof4] as const;
/** A riveted vessel standing on y: banded, domed, with a round hatch toward +z. */
function vessel(g: Geo, x: number, y: number, z: number, radius: number, h: number, color: string, band: string) {
  g.lathe(x, y, z, [[0, 0], [radius * .96, 0], [radius, .04], [radius, h * .82], [radius * .86, h * .93], [radius * .5, h], [0, h * 1.02]], color, 14);
  for (const t of [.1, .46, .78]) g.lathe(x, y + h * t, z, [[radius, 0], [radius * 1.045, .006], [radius * 1.045, .034], [radius, .04]], band, 14);
  for (const k of range(14)) { const a = (k + .5) / 14 * Math.PI * 2; g.ell(x + Math.cos(a) * radius * 1.04, y + h * .46 + .02, z + Math.sin(a) * radius * 1.04, .012, .012, .012, P.gold, 4, 2); }
}
function gauge(g: Geo, x: number, y: number, z: number, s = .06) { g.cyl([x, y, z], [x, y, z + .025], s, P.metal, 10); g.cyl([x, y, z + .025], [x, y, z + .03], s * .78, P.white, 10); g.box(x + s * .2, y - .004, z + .033, s * .7, .01, .004, P.roof3); }
function valve(g: Geo, x: number, y: number, z: number, s = .05) { for (const k of range(6)) { const a = k / 6 * 6.283, b = a + 1.047; g.cyl([x + Math.cos(a) * s, y + Math.sin(a) * s, z], [x + Math.cos(b) * s, y + Math.sin(b) * s, z], .01, P.roof2, 4); } for (const k of range(3)) { const a = k * 1.047; g.cyl([x - Math.cos(a) * s, y - Math.sin(a) * s, z], [x + Math.cos(a) * s, y + Math.sin(a) * s, z], .007, P.roof2, 3); } }

/** The refinery in its own frame, inside a 1.2 x 1.3 m footprint: a brick firebox under a copper still. */
export function refineryModel(level: number) {
  const g = new Geo(), r = new Rand(515);
  g.plinth(1.24, 1.34, .1, P.stone2); placed(g, 0, 0, 0, 0, () => { for (const k of range(5)) g.box(-.45 + k * .22, 0, .6, .2, .012, .1, k % 2 ? P.stone : '#c7bba8'); });
  // firebox, coursed brick with an arched, glowing door
  for (const c of range(5)) for (const [dx, dz, w, d] of [[0, .235, .62, .1], [0, -.235, .62, .1], [-.26, 0, .1, .38], [.26, 0, .1, .38]] as const) {
    const n = w > d ? 4 : 3; for (const k of range(n)) { const t = (k + .5) / n - .5; g.box(-.2 + dx + (w > d ? t * w : 0), c * .075, -.2 + dz + (w > d ? 0 : t * d), w > d ? w / n * .95 : w, .07, w > d ? d : d / n * .95, r.choice(BRICK)); }
  }
  g.box(-.2, .37, -.2, .7, .05, .6, P.stone); g.box(-.2, .05, .09, .2, .17, .02, P.window); g.cyl([-.2, .2, .085], [-.2, .2, .1], .1, P.window, 9); for (const s of [-1, 1]) g.box(-.2 + s * .12, .04, .095, .035, .2, .03, P.metal);
  vessel(g, -.2, .42, -.2, .25, .62, COPPER[0], COPPER[1]);
  // the swan neck runs over to the cooling barrel
  g.tube([[-.2, 1.04, -.2], [-.2, 1.24, -.2], [-.08, 1.36, -.12], [.12, 1.32, 0], [.28, 1.05, .1], [.3, .62, .12]], .05, COPPER[1], 8);
  g.lathe(.31, 0, .12, [[0, 0], [.17, 0], [.2, .1], [.205, .3], [.18, .5], [.15, .5], [.14, .44], [0, .44]], P.woodmid, 12); for (const y of [.1, .38]) g.lathe(.31, y, .12, [[.2, 0], [.21, .005], [.21, .04], [.198, .045]], P.metal, 12);
  g.cyl([.31, .16, .31], [.31, .16, .4], .022, COPPER[2], 6); g.lathe(.31, 0, .45, [[.055, 0], [.07, .1], [.06, .1], [0, .02]], P.tin2, 9);
  gauge(g, -.2, .82, .05); valve(g, .02, .62, -.02); g.cyl([.02, .62, -.12], [.02, .62, -.03], .012, P.metal, 5);
  // the firebox chimney
  g.cyl([-.48, .1, -.46], [-.48, level >= 3 ? 1.85 : 1.5, -.46], .085, P.roof3, 9, .07); g.lathe(-.48, level >= 3 ? 1.85 : 1.5, -.46, [[.07, 0], [.1, .02], [.1, .07], [.06, .08], [0, .05]], P.stone, 9);
  for (const k of range(4)) g.cyl([-.48, .4 + k * .28, -.46], [-.48, .43 + k * .28, -.46], .09, P.terra, 9);
  if (level >= 2) {
    // a second column with its ladder and a run of pipe
    vessel(g, .33, .02, -.36, .19, 1.18, P.tin2, P.tin); g.tube([[.33, 1.2, -.36], [.33, 1.33, -.36], [.05, 1.33, -.36], [-.2, 1.22, -.3]], .032, COPPER[2], 7);
    for (const s of [-.05, .05]) g.cyl([.33 + s, .03, -.13], [.33 + s, 1.12, -.155], .01, P.metal, 4); for (const k of range(7)) g.cyl([.28, .16 + k * .14, -.133 - k * .003], [.38, .16 + k * .14, -.133 - k * .003], .008, P.metal, 3);
  }
  if (level >= 3) {
    // a tiled canopy over the still and a stand of finished fuel cans
    for (const [x, z] of [[-.56, .12], [.12, .12]] as const) g.cyl([x, 0, z], [x, 1.46, z], .025, P.wood, 6);
    gableRoof(g, r, -.2, 1.44, -.16, .86, .84, .26, TILES.clay, 3);
    for (const [x, z, c] of [[-.42, .48, '#c9694a'], [-.24, .52, '#7ba7a4'], [-.34, .36, '#d9a441']] as const) { g.lathe(x, 0, z, [[0, 0], [.075, 0], [.08, .02], [.08, .17], [.06, .2], [.025, .21], [.025, .24], [0, .24]], c, 9); g.cyl([x - .04, .235, z], [x + .04, .235, z], .009, P.metal, 4); }
    lantern(g, .5, .5, 0, .62);
  }
  return g;
}
/** The lamp-oil tank beside the lighthouse, at its own origin: a banded drum on brick feet that grows with its level. */
export function lampOilTank(level: number) {
  const g = new Geo(), r = new Rand(77), h = .7 + .2 * level, q = .46 + .03 * level;
  g.plinth(1.42, 1.28, .12, P.stone2); for (const k of range(9)) g.box(r.uniform(-.62, .62), -.005, r.uniform(-.55, .55), .2, .012, .15, r.choice(['#c7bba8', P.stone]), r.uniform(0, 3));
  for (const k of range(6)) { const a = k / 6 * 6.283; for (const c of range(2)) g.box(Math.cos(a) * q * .78, c * .07, Math.sin(a) * q * .78, .17, .065, .13, r.choice(BRICK), -a + Math.PI / 2); }
  vessel(g, 0, .14, 0, q, h, P.tin2, P.tin);
  g.cyl([0, .14 + h, 0], [0, .22 + h, 0], .12, P.roof3, 10); g.cyl([0, .22 + h, 0], [0, .25 + h, 0], .15, P.roof2, 10); valve(g, 0, .3 + h, 0, .06);
  // the feed pipe toward the tower, its valve and the level gauge
  g.tube([[-q, .32, 0], [-q - .22, .32, 0], [-q - .3, .24, 0], [-q - .3, -.05, 0]], .05, COPPER[1], 8); g.cyl([-q - .12, .32, 0], [-q - .12, .32, .1], .016, P.metal, 5); valve(g, -q - .12, .32, .1, .065); gauge(g, 0, .14 + h * .62, q * 1.02, .075);
  for (const s of [-.07, .07]) g.cyl([.32 + s, 0, q * .98 + .1], [.32 + s, .14 + h * .86, q * .98 - .1], .013, P.metal, 4); for (const k of range(Math.round(h * 6))) { const t = (k + .8) / Math.round(h * 6); g.cyl([.25, (.14 + h * .86) * t, q * .98 + .1 - .2 * t], [.39, (.14 + h * .86) * t, q * .98 + .1 - .2 * t], .01, P.metal, 3); }
  if (level >= 2) for (const [x, c] of [[-.45, '#c9694a'], [-.6, '#d9a441']] as const) { g.lathe(x, 0, .46 - (x + .45) * .6, [[0, 0], [.075, 0], [.08, .02], [.08, .17], [.06, .2], [.025, .21], [.025, .24], [0, .24]], c, 9); }
  if (level >= 3) { for (const s of [-1, 1]) for (const e of [-1, 1]) g.cyl([s * .64, 0, e * .56], [s * .64, .3 + h, e * .56], .03, P.wood, 6); placed(g, 0, 0, 0, 0, () => gableRoof(g, r, 0, .3 + h, 0, 1.5, 1.36, .4, TILES.clay, 3)); }
  else { mooringPost(g, .62, .54, 0, .34); mooringPost(g, .62, -.54, 0, .34); g.cyl([.62, .26, .54], [.62, .26, -.54], .012, P.rope, 3); }
  return g;
}
