// Shared parts for the working yards: tiled roofs, plank decks, cranes, logs, cut stone, sacks and crates.
// Everything is drawn in the caller's local frame and stays at garden scale (a door is about 1.1 m high).
import { Geo, P, Rand, barrel, range, type V3 } from './artisan';

export const TILES = {
  moss: ['#6d8a63', '#7d9b6f', '#5e7a58', '#8aa678'], teal: ['#4f7f82', '#5f9294', '#447073', '#72a3a2'], clay: [P.roof, P.roof2, P.roof3, P.roof4],
} as const;
export const PLANKS = [P.woodmid, P.woodlight, P.wood, '#a5714a'] as const;
export const CUT_STONE = ['#c9c1b0', '#d8d0be', '#b7ae9e', '#c1b59f'] as const;

const at = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Places everything `build` draws at (x, y, z), turned by `rot` about y. */
export function placed(g: Geo, x: number, y: number, z: number, rot: number, build: () => void) {
  const m = g.mark(), c = Math.cos(rot), s = Math.sin(rot);
  build();
  g.transformSince(m, ([px, py, pz]) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
}
/** A gable roof, ridge along x, on eaves at height y: courses of lapped tiles, barge boards and a ridge. */
export function gableRoof(g: Geo, r: Rand, x: number, y: number, z: number, w: number, d: number, rise: number, tones: readonly string[], courses = 4) {
  const tiles = Math.max(4, Math.round(w / .27));
  for (const s of [-1, 1]) {
    const eave: V3 = [x, y, z + s * d / 2], ridge: V3 = [x, y + rise, z];
    g.quad([x - w / 2, ridge[1] - .04, ridge[2]], [x + w / 2, ridge[1] - .04, ridge[2]], [x + w / 2, eave[1] - .04, eave[2]], [x - w / 2, eave[1] - .04, eave[2]], P.wood);
    for (const k of range(courses)) {
      const hi = at(eave, ridge, (k + 1.12) / courses > 1 ? 1 : (k + 1.12) / courses), lo = at(eave, ridge, k / courses);
      for (const i of range(tiles)) {
        const x0 = x - w / 2 + (i + (k % 2 ? .06 : 0)) * w / tiles, x1 = Math.min(x + w / 2, x0 + w / tiles * .95), lift = .045 + r.uniform(0, .014), color = r.choice(tones);
        const a: V3 = [x0, lo[1] + lift, lo[2] + s * .03], b: V3 = [x1, lo[1] + lift, lo[2] + s * .03];
        g.quad(a, b, [x1, hi[1] + .006, hi[2]], [x0, hi[1] + .006, hi[2]], color);
        g.quad(a, b, [b[0], b[1] - .05, b[2] - s * .012], [a[0], a[1] - .05, a[2] - s * .012], color);
      }
    }
    for (const e of [-1, 1]) g.cyl([x + e * (w / 2 + .02), y - .02, z + s * (d / 2 + .02)], [x + e * (w / 2 + .02), y + rise + .02, z], .035, P.wooddark, 5);
  }
  for (const i of range(tiles)) g.cyl([x - w / 2 + (i + .02) * w / tiles, y + rise + .03, z], [x - w / 2 + (i + .96) * w / tiles, y + rise + .045, z], .055, tones[i % 2], 6);
}
/** An open post-and-beam shed under a gable roof. */
export function openShed(g: Geo, r: Rand, x: number, z: number, w: number, d: number, h: number, rise: number, tones: readonly string[], back = true) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = x + sx * (w / 2 - .12), pz = z + sz * (d / 2 - .1);
    g.box(px, 0, pz, .17, .07, .17, P.stone); g.box(px, .05, pz, .1, h - .05, .1, P.wood);
    g.cyl([px, h - .32, pz], [px - sx * .26, h - .03, pz], .028, P.woodmid, 5);
  }
  for (const sz of [-1, 1]) g.box(x, h - .04, z + sz * (d / 2 - .1), w, .09, .1, P.woodmid);
  for (const sx of [-1, 1]) { g.box(x + sx * (w / 2 - .12), h - .04, z, .09, .08, d, P.woodmid); g.cyl([x + sx * (w / 2 - .12), h, z], [x + sx * (w / 2 - .12), h + rise - .03, z], .035, P.wood, 5); }
  if (back) for (const i of range(5)) g.box(x, .16 + i * .16, z - d / 2 + .08, w - .28, .145, .035, PLANKS[i % 3]);
  gableRoof(g, r, x, h + .04, z, w + .3, d + .34, rise, tones);
}
/** Planks laid across z, on two bearers. */
export function plankDeck(g: Geo, r: Rand, x0: number, x1: number, z0: number, z1: number, y: number, step = .17) {
  const n = Math.max(2, Math.round((z1 - z0) / step)), p = (z1 - z0) / n;
  for (const i of range(n)) g.box((x0 + x1) / 2 + r.uniform(-.015, .015), y - .055 + r.uniform(0, .008), z0 + (i + .5) * p, x1 - x0, .055, p * .93, r.choice(PLANKS));
  for (const x of [x0 + (x1 - x0) * .16, x1 - (x1 - x0) * .16]) g.box(x, y - .16, (z0 + z1) / 2, .1, .11, z1 - z0, P.wooddark);
}
/** One sawn log lying from a to b, bark outside and rings on both ends. */
export function log(g: Geo, a: V3, b: V3, radius: number, bark: string = P.wood) {
  g.cyl(a, b, radius, bark, 8, radius * .94);
  const n = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u: V3 = [(b[0] - a[0]) / n, (b[1] - a[1]) / n, (b[2] - a[2]) / n];
  for (const [p, s] of [[a, -1], [b, 1]] as const) {
    const on = (d: number): V3 => [p[0] + u[0] * s * d, p[1] + u[1] * s * d, p[2] + u[2] * s * d];
    g.cyl(on(-.01), on(.008), radius * .86, '#e3bd86', 8); g.cyl(on(0), on(.014), radius * .45, '#c99a62', 6);
  }
}
/** A chocked pyramid of logs along x. */
export function logPile(g: Geo, r: Rand, x: number, z: number, rows: number, length: number, radius = .13, y = 0) {
  for (const row of range(rows)) for (const i of range(rows - row)) {
    const pz = z + (i - (rows - row - 1) / 2) * radius * 2.02, py = y + radius + row * radius * 1.74, dx = r.uniform(-.05, .05);
    log(g, [x - length / 2 + dx, py, pz], [x + length / 2 + dx, py, pz], radius * r.uniform(.92, 1), r.choice([P.wood, '#855638', '#a06d48']));
  }
}
export function plankStack(g: Geo, r: Rand, x: number, y: number, z: number, w: number, d: number, layers: number) {
  for (const l of range(layers)) {
    if (l % 2 === 0) for (const e of [-.32, .32]) g.box(x + e * w, y + l * .075, z, .06, .03, d, P.wooddark);
    for (const i of range(4)) g.box(x + r.uniform(-.02, .02), y + .03 + l * .075, z - d / 2 + (i + .5) * d / 4, w, .045, d / 4 * .9, r.choice(['#d9aa70', '#cf9c62', '#e2b981']));
  }
}
export function cutBlock(g: Geo, r: Rand, x: number, y: number, z: number, w: number, h: number, d: number, rot = 0) {
  const color = r.choice(CUT_STONE), m = g.mark();
  // chamfered: a slightly smaller cap reads as a dressed edge without a second material
  g.box(x, y, z, w, h * .9, d, color, rot); g.box(x, y + h * .9, z, w * .93, h * .1, d * .9, '#e4ddcb', rot);
  g.transformSince(m, p => p);
}
export function sack(g: Geo, r: Rand, x: number, y: number, z: number, s = 1, color = '#d9c39a') {
  g.lathe(x, y, z, [[0, 0], [.13 * s, .01], [.165 * s, .08 * s], [.15 * s, .19 * s], [.06 * s, .26 * s], [.085 * s, .33 * s], [0, .31 * s]], color, 8);
  g.cyl([x, y + .255 * s, z], [x, y + .275 * s, z], .07 * s, P.terra, 7);
}
export function crate(g: Geo, x: number, y: number, z: number, s: number, rot = 0) {
  placed(g, x, y, z, rot, () => {
    g.box(0, .02, 0, s * .93, s * .9, s * .93, P.woodlight);
    for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(a * s * .46, 0, b * s * .46, s * .13, s, s * .13, P.wood);
    for (const y0 of [.02, .86]) for (const e of [-1, 1]) { g.box(0, y0 * s, e * s * .47, s, s * .12, s * .09, P.woodmid); g.box(e * s * .47, y0 * s, 0, s * .09, s * .12, s, P.woodmid); }
  });
}
/** A post crane, its jib reaching along +x, with the load line hanging `drop` below the tip. */
export function jibCrane(g: Geo, x: number, z: number, h: number, reach: number, drop: number, y = 0): V3 {
  g.cyl([x, y, z], [x, y + .16, z], .16, P.stone, 8, .13); g.cyl([x, y + .1, z], [x, y + h, z], .075, P.wood, 8, .06);
  const tip: V3 = [x + reach, y + h + .12, z];
  g.cyl([x - reach * .34, y + h - .06, z], tip, .05, P.woodmid, 6); g.cyl([x, y + h * .52, z], [x + reach * .62, y + h + .05, z], .036, P.woodmid, 6);
  g.box(x - reach * .34, y + h - .24, z, .17, .19, .17, P.stone2);
  g.cyl([tip[0] - .02, tip[1] - .1, z - .045], [tip[0] - .02, tip[1] - .1, z + .045], .065, P.metal, 8);
  g.cyl([tip[0], tip[1] - .1, z], [tip[0], tip[1] - drop, z], .012, P.rope, 4); g.cyl([tip[0], tip[1] - drop, z], [tip[0], tip[1] - drop - .07, z], .025, P.metal, 5);
  // the winch on the post
  g.cyl([x, y + .5, z - .1], [x, y + .5, z + .1], .07, P.woodlight, 8); g.cyl([x, y + .5, z + .1], [x, y + .5, z + .15], .025, P.metal, 5); g.box(x, y + .47, z + .15, .16, .025, .025, P.metal);
  g.cyl([x + .05, y + .53, z], [tip[0] - .06, tip[1] - .06, z], .008, P.rope, 3);
  return [tip[0], tip[1] - drop - .07, z];
}
export function mooringPost(g: Geo, x: number, z: number, y: number, h = .4) {
  g.cyl([x, y, z], [x, y + h, z], .06, P.wooddark, 7, .055); g.cyl([x, y + h, z], [x, y + h + .035, z], .072, P.woodlight, 7, .05);
  g.cyl([x, y + h * .5, z], [x, y + h * .72, z], .074, P.rope, 7);
}
const ROUGH: Record<string, readonly string[]> = { ore: ['#a5776a', '#8d6a67', '#b98c79'], obsidian: ['#4d4862', '#676184', '#3f3b54'], sulfur: ['#e3c44f', '#d1ae3d', '#eed46d'], jade: ['#8fc3a4', '#6ea588', '#b4dcc0'], seed: ['#a98f86', '#8fae66', '#c4aaa0'], herb: ['#7cae62', '#94c274', '#69984f'] };
/** Whatever goods are in store, drawn as what they are: logs, dressed blocks, sacks of sand, drums, ice, ore. */
export function goodsPile(g: Geo, stock: Record<string, number | undefined>, detailed: boolean, seed = 5) {
  const r = new Rand(seed), kinds = Object.entries(stock).filter(([, n]) => n! > 0);
  let x = -(kinds.length - 1) * .3;
  for (const [id, n] of kinds) {
    const many = detailed && n! > 4;
    if (id === 'wood') logPile(g, r, x, 0, many ? 3 : 2, .5, .085);
    else if (id === 'stone' || id === 'ice') for (const [dx, y, dz] of many ? [[-.13, 0, -.14], [.13, 0, -.1], [-.02, 0, .18], [0, .2, -.06]] : [[-.12, 0, 0], [.13, 0, .06]]) {
      if (id === 'stone') cutBlock(g, r, x + dx, y, dz, .23, .2, .2, r.uniform(-.2, .2));
      else { const rot = r.uniform(-.2, .2); g.box(x + dx, y, dz, .22, .19, .2, r.choice(['#b9e0ee', '#cdebf4', '#a6d3e6']), rot); g.box(x + dx, y + .19, dz, .2, .012, .18, '#f2fafc', rot); }
    }
    else if (id === 'crude' || id === 'fuel') for (const [dx, dz] of many ? [[-.15, -.1], [.15, -.1], [0, .16]] : [[-.13, 0], [.14, .05]]) barrel(g, x + dx, 0, dz, .52);
    else if (id === 'plank') plankStack(g, r, x, 0, 0, .54, .42, many ? 4 : 2);
    else if (id === 'brick') for (const l of range(many ? 4 : 2)) for (const i of range(3)) for (const j of range(2)) g.box(x + (l % 2 ? (j - .5) * .23 : (i - 1) * .15), l * .085, l % 2 ? (i - 1) * .15 : (j - .5) * .23, l % 2 ? .21 : .135, .078, l % 2 ? .135 : .21, r.choice(['#c4623f', '#b5553a', '#d17651']));
    else if (id === 'glass') { crate(g, x, 0, 0, .4); for (const k of range(4)) g.box(x - .12 + k * .08, .1, 0, .022, .46, .3, r.choice(['#a9dbe6', '#c6ecf0', '#8fcbdc'])); }
    else if (id === 'metal') for (const l of range(many ? 3 : 2)) for (const i of range(3 - l)) g.box(x + (i - (2 - l) / 2) * .17, l * .09, 0, .145, .08, .44, i % 2 ? P.metal2 : P.tin2);
    else if (ROUGH[id]) {
      // loose finds travel in an open crate
      crate(g, x, 0, 0, .34); for (const [dx, dz, s] of [[-.08, -.07, .1], [.08, -.05, .09], [-.02, .08, .11], [.07, .09, .07]] as const) g.ell(x + dx, .34, dz, s, s * (id === 'herb' ? .7 : .85), s, r.choice(ROUGH[id]), 6, 3);
    }
    else for (const [dx, dz] of many ? [[-.14, -.1], [.14, -.12], [0, .15]] : [[-.12, 0], [.12, .06]]) sack(g, r, x + dx, 0, dz, .85);
    x += .6;
  }
}
/** Ground marked out with stakes and string: a yard that could be built here. */
export function stakedPlot(g: Geo, hx = .85, hz = .75) {
  const c: [number, number][] = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  for (const [i, [x, z]] of c.entries()) { const [x1, z1] = c[(i + 1) % 4]; g.cyl([x, -.05, z], [x, .3, z], .025, P.woodlight, 5); g.cyl([x, .24, z], [x1, .24, z1], .008, P.rope, 3); g.tri([(x + x1) / 2, .24, (z + z1) / 2], [(x * .6 + x1 * .4), .24, z * .6 + z1 * .4], [(x * .55 + x1 * .45), .13, z * .55 + z1 * .45], i % 2 ? P.roof4 : P.gold); }
}
/** Poles, walkways and a hoist round a yard under construction. */
export function scaffold(g: Geo, hx = 1, z0 = -.7, z1 = .75, h = 1.45) {
  for (const x of [-hx, 0, hx]) for (const z of [z0, z1]) g.cyl([x, -.05, z], [x, h, z], .03, P.woodlight, 5);
  for (const z of [z0, z1]) { for (const y of [.62, 1.22]) g.cyl([-hx - .08, y, z], [hx + .08, y, z], .024, P.woodmid, 5); g.cyl([-hx, .1, z], [0, 1.2, z], .018, P.woodmid, 4); }
  for (const x of [-hx, hx]) for (const y of [.62, 1.22]) g.cyl([x, y, z0 - .06], [x, y, z1 + .06], .024, P.woodmid, 5);
  g.box(0, .64, z1 - .1, hx * 2, .035, .24, '#d9aa70'); g.box(0, 1.24, z0 + .1, hx * 2, .035, .24, '#d9aa70');
}
export const ROCK = ['#a07a5e', '#8f6c55', '#b08a6a'], TURF = ['#6fae3f', '#7dbb49'];
/** A shelf of rock under a paved strip, centred at (x, z): deeper in the middle, with turf along both long edges. */
export function rockShelf(g: Geo, r: Rand, x0: number, z: number, length: number, half: number, top: number, spare: (x: number, side: number) => boolean = () => false) {
  const n = Math.round(length / .77), step = length / n;
  for (const k of range(n)) { const x = -length / 2 + step * (k + .5), t = Math.abs(x) / (length * .9), depth = half * (1 - t) + r.uniform(-.1, .15); g.ell(x0 + x, top - .04 - depth * .62, z + r.uniform(-.12, .12), step * .8, depth * .7, half * (.9 - t * .2), r.choice(ROCK), 7, 4); }
  const m = Math.round(length / .63); for (const k of range(m)) for (const s of [-1, 1]) { const x = x0 - length / 2 + length / m * (k + .5); if (!spare(x, s)) g.ell(x, top + .02, z + s * half, .4, .11, .2, r.choice(TURF), 7, 3); }
}
