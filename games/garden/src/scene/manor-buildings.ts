// Two small houses of the manor after the Lv3 reference picture: the open woodshop under a blue metal roof, and the
// guest cottage with its wisteria walk. Fronts face +z; plants follow the season.
import { Geo, P, Rand, range, type V3 } from './artisan';
import { archway, beam, boards, casement, foot, ridgeCaps, shingles, shutter } from './carpentry';
import { grassTuft, IVY, ivyLeaf, mixHex } from './island-mesh';
import { flowerClump, FOLIAGE, leafyBush, plantingSeason, pottedPlant } from './planting';
import { log, placed } from './yard-kit';

const OAK = '#b0713c', OAK2 = '#9a6034', OAK3 = '#c68950', DARK = '#6d4229';
const BLUE = ['#4f73a2', '#587eae', '#486a97'], TERRACOTTA = ['#d2653f', '#c95b3a', '#dc7549', '#be5437'], WALL = '#efe2c8', QUOIN = ['#cfc2a8', '#dacfb8', '#bfb298', '#c9b99c'];

/** Leaves over a patch of wall in the plane z, thickest at the foot. */
export function wallCreeper(g: Geo, r: Rand, x: number, y: number, z: number, w: number, h: number, n: number) {
  const season = plantingSeason(), tones = IVY[season];
  for (let i = 0; i < n; i++) {
    const v = Math.pow(r.random(), 1.35), u = r.uniform(-.5, .5) * w * (1 - v * .45), a = r.uniform(0, 6.283);
    ivyLeaf(g, [x + u + Math.sin(v * 5) * w * .12, y + v * h, z + r.uniform(.01, .05)], [Math.cos(a) * .6, -.7, .25], [0, .3, 1], r.uniform(.055, .09), r.choice(tones), r.choice(tones));
  }
}
/** Wisteria over a beam: racemes in spring, green in summer, gold in autumn; in winter the twisted stems and a few pods. */
export function wisteria(g: Geo, r: Rand, a: V3, b: V3, width = .12) {
  const season = plantingSeason(), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  g.tube(range(13).map((i): V3 => { const p = at(i / 12); return [p[0] + Math.sin(i * 1.7) * .02, p[1] + .025 + Math.cos(i * 1.7) * .015, p[2] + Math.cos(i * 1.7) * .02]; }), .014, DARK, 5);
  const leaves = { spring: ['#86b45a', '#79a850', '#94c069'], summer: ['#5b9443', '#69a34d', '#4f863b'], autumn: ['#d9b04a', '#c99a3f', '#a9a04b'], winter: ['#a57a48', '#8f6a42'] }[season];
  for (let i = 0, n = Math.round(len * (season === 'winter' ? 11 : 105)); i < n; i++) { const p = at(r.random()), u = r.uniform(0, 6.283); ivyLeaf(g, [p[0] + Math.cos(u) * width * r.random(), p[1] + r.uniform(-.03, .1), p[2] + Math.sin(u) * width * r.random()], [Math.cos(u) * .7, -.6, Math.sin(u) * .7], [Math.cos(u) * .5, .8, Math.sin(u) * .5], r.uniform(.06, .1), r.choice(leaves), r.choice(leaves)); }
  const hang = season === 'spring' ? 7 : season === 'summer' ? 4 : season === 'autumn' ? 2 : 2.4;
  for (let i = 0, n = Math.round(len * hang); i < n; i++) {
    const p = at((i + r.uniform(.2, .8)) / n), x = p[0] + r.uniform(-.7, .7) * width, z = p[2] + r.uniform(-.7, .7) * width, l = r.uniform(.15, .25);
    if (season === 'winter' || season === 'autumn') { g.cyl([x, p[1], z], [x, p[1] - .05, z], .004, DARK, 3); g.ell(x, p[1] - .1, z, .013, .055, .009, '#9c7a4e', 6, 5); continue; }
    for (const k of range(5)) { const t = k / 4, q = .038 * (1 - t * .72); g.ell(x + r.uniform(-.006, .006), p[1] - .03 - t * l, z + r.uniform(-.006, .006), q, .03, q, ['#8d74cf', '#a18adb', '#b8a5e6', '#c9bbee', '#ddd3f5'][k], 7, 4); }
  }
}
/** A rounded stone, laid flat. */
const cobble = (g: Geo, r: Rand, [x, y, z]: V3, [a, b, c]: V3) => g.ell(x, y, z, a * r.uniform(.92, 1.1), b * r.uniform(.92, 1.08), c * r.uniform(.92, 1.1), r.choice(['#b9ae9c', '#c8bda9', '#a99e8d', '#d2c8b5', '#b3a793']), 9, 5);
/** A pot, a little tray or a jar on a table top. */
const wares = (g: Geo, r: Rand, x0: number, x1: number, y: number, z: number, n: number) => { for (const i of range(n)) { const x = x0 + (x1 - x0) * (i + .5) / n, k = i % 3; if (k === 1) g.lathe(x, y, z, [[.032, 0], [.045, .05], [.03, .085], [.036, .1]], ['#6f93ad', '#e8dcc2', '#c86f52'][i % 3], 9); else pottedPlant(g, r, x, y, z, .21, k === 2); } };

/** The woodshop: a stone-chimneyed shed, its counter open to the front, a vine pergola to the left and an awning to the right. */
export function woodshopModel(g: Geo) {
  const r = new Rand(131), X0 = -.56, X1 = .74, Z0 = -.86, Z1 = .1, E = 1.02, H = 1.5, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
  const planks = ['#b9793f', '#ad6e39', '#c5854a'];
  // a boarded floor on a stone sill
  g.box(cx, 0, cz, X1 - X0 + .16, .07, Z1 - Z0 + .16, '#b8ad9b'); for (const i of range(7)) g.box(cx, .07, Z0 + (i + .5) * (Z1 - Z0) / 7, X1 - X0 + .06, .03, (Z1 - Z0) / 7 * .94, planks[i % 3]);
  // back and end walls, the ends rising into the gables
  placed(g, 0, 0, Z0, Math.PI, () => boards(g, r, -X1, -X0, .1, 0, () => E, planks, .11));
  boards(g, r, X0, X1, .1, Z0 + .02, () => E, ['#8f5b34', '#85532e', '#99643b'], .13);
  const gable = (z: number) => E + (H - E) * (1 - Math.abs(z) / ((Z1 - Z0) / 2)) - .02;
  for (const s of [-1, 1]) { const x = s < 0 ? X0 : X1; placed(g, x, 0, cz, s * Math.PI / 2, () => boards(g, r, -(Z1 - Z0) / 2, (Z1 - Z0) / 2, .1, 0, gable, planks, .11)); placed(g, x, 0, cz, -s * Math.PI / 2, () => boards(g, r, -(Z1 - Z0) / 2, (Z1 - Z0) / 2, .1, -.01, gable, ['#8f5b34', '#85532e', '#99643b'], .13)); }
  for (const x of [X0, X1]) { for (const z of [Z0, Z1]) g.box(x, .07, z, .095, E - .04, .095, OAK2); g.box(x, E - .05, cz, .07, .08, Z1 - Z0 + .1, OAK2); for (const s of [-1, 1]) placed(g, x + (x < cx ? -.045 : .045), 0, cz, Math.PI / 2, () => beam(g, [s * (Z1 - Z0) / 2, E - .06, 0], [0, H - .06, 0], .07, .06, OAK2)); }
  g.box(cx, E - .1, Z1, X1 - X0 + .2, .085, .09, OAK); for (const x of [X0, cx, X1]) if (x !== cx) { const s = x < cx ? 1 : -1; beam(g, [x + s * .03, E - .27, Z1], [x + s * .24, E - .02, Z1], .05, .06, OAK3); }
  // blue metal roof with standing seams, timber barge boards and a capped ridge
  for (const s of [-1, 1]) {
    const e = [cz + s * ((Z1 - Z0) / 2 + .15), E - .1] as const, n = 9, x0 = X0 - .14, w = X1 - X0 + .28, up = .032;
    g.quad([x0, H + .01, cz], [x0 + w, H + .01, cz], [x0 + w, e[1], e[0]], [x0, e[1], e[0]], DARK); g.quad([x0 + w, H + .01, cz], [x0, H + .01, cz], [x0, e[1], e[0]], [x0 + w, e[1], e[0]], DARK);
    for (const i of range(n)) { const a = x0 + w * i / n, b = x0 + w * (i + 1) / n, c = BLUE[(i * 2 + (s > 0 ? 1 : 0)) % 3], q = (x: number, t: number, d: number): V3 => [x, e[1] + (H + .01 - e[1]) * t + d, e[0] + (cz - e[0]) * t]; const face: V3[] = [q(a, 0, up), q(b, 0, up), q(b, 1, up), q(a, 1, up)]; if (s > 0) g.quad(face[0], face[1], face[2], face[3], c); else g.quad(face[1], face[0], face[3], face[2], c); g.box((a + b) / 2, e[1] - .02, e[0], (b - a) * .98, .05, .012, mixHex(c, '#22324a', .25)); }
    for (const i of range(n + 1)) { const x = x0 + w * i / n; g.cyl([x, e[1] + up + .008, e[0] + s * .008], [x, H + .01 + up + .008, cz], .014, '#7096c4', 5); }
    for (const x of [x0 - .025, x0 + w + .025]) g.cyl([x, e[1] - .015, e[0] + s * .02], [x, H + .03, cz], .04, OAK, 6);
  }
  g.cyl([X0 - .19, H + .05, cz], [X1 + .19, H + .05, cz], .045, OAK, 8);
  // chimney of field stones at the back left, a thread of warmth inside
  placed(g, X0 + .1, 0, Z0 - .1, 0, () => { for (const k of range(9)) for (const s of [-1, 1]) for (const q of [-1, 1]) cobble(g, r, [s * .08 + (k % 2 ? .02 : -.02), .08 + k * .19, q * .075], [.115, .108, .1]); g.box(0, 1.72, 0, .36, .06, .34, '#a99f90'); g.box(0, 1.78, 0, .2, .07, .2, '#8b8276'); });
  // the counter with a drawer front, tools on the wall, shelves, and two hanging lamps
  g.box(cx, .1, Z1 - .06, X1 - X0 - .16, .32, .16, OAK2); for (const i of range(5)) g.box(X0 + .19 + i * .23, .14, Z1 + .026, .2, .23, .018, planks[i % 3]); g.box(cx, .42, Z1 - .04, X1 - X0 - .06, .045, .28, OAK3);
  for (const i of range(3)) { const x = X0 + .3 + i * .2; g.box(x, .465, Z1 - .02, .16, .022 + i * .01, .1, planks[i], i * .3 - .2); } g.box(.42, .465, Z1 - .02, .2, .05, .1, '#7d8792'); g.box(.42, .515, Z1 - .02, .07, .055, .08, '#5f6973'); g.cyl([.34, .5, Z1 + .05], [.34, .5, Z1 + .11], .01, P.metal2, 5);
  for (const y of [.52, .72]) g.box(cx, y, Z0 + .11, X1 - X0 - .2, .022, .13, OAK); wares(g, r, X0 + .12, cx - .05, .54, Z0 + .11, 3); for (const i of range(5)) g.box(cx + .05 + i * .1, .54, Z0 + .11, .075, .1, .09, ['#c86f52', '#6f93ad', '#e0b25e', '#7d9b6f', '#c9a27c'][i]);
  for (const i of range(6)) { const x = X0 + .25 + i * .16; g.cyl([x, .77, Z0 + .07], [x, .9, Z0 + .07], .01, OAK3, 5); g.box(x, .755, Z0 + .07, i % 2 ? .075 : .045, .035, .022, '#8c969f'); }
  for (const x of [X0 + .36, X1 - .36]) { g.cyl([x, E + .02, cz + .12], [x, .84, cz + .12], .006, P.metal, 4); g.cone(x, .82, cz + .12, .06, .045, '#4a5560', 10); g.ell(x, .81, cz + .12, .034, .032, .034, P.window2, 9, 6); }
  // striped awning on two posts, a stall of pots beneath
  const ax = X1 + .56, stripes = 6; for (const z of [Z0 + .16, Z1 + .02]) { foot(g, ax, z, .1, .05); g.cyl([ax, .04, z], [ax, .72, z], .026, OAK2, 7); } g.cyl([ax, .72, Z0 + .1], [ax, .72, Z1 + .08], .022, OAK, 6);
  for (const i of range(stripes)) { const z0 = Z0 + .08 + (Z1 - Z0) * i / stripes * 1.02, z1 = Z0 + .08 + (Z1 - Z0) * (i + 1) / stripes * 1.02, c = i % 2 ? '#e9d6b3' : '#fbf3e2', p = (x: number, y: number, z: number): V3 => [x, y, z], mx = (X1 + ax) / 2 + .06, my = .8; g.quad(p(X1 + .03, .94, z1), p(mx, my, z1), p(mx, my, z0), p(X1 + .03, .94, z0), c); g.quad(p(mx, my, z1), p(ax + .07, .74, z1), p(ax + .07, .74, z0), p(mx, my, z0), c); g.quad(p(X1 + .03, .925, z0), p(mx, my - .015, z0), p(mx, my - .015, z1), p(X1 + .03, .925, z1), mixHex(c, '#a98a5e', .25)); g.quad(p(mx, my - .015, z0), p(ax + .07, .725, z0), p(ax + .07, .725, z1), p(mx, my - .015, z1), mixHex(c, '#a98a5e', .25)); g.poly([p(ax + .072, .74, z1), p(ax + .078, .665, z1), p(ax + .08, .645, (z0 + z1) / 2), p(ax + .078, .665, z0), p(ax + .072, .74, z0)], c); }
  g.box(X1 + .32, .32, cz + .02, .38, .035, .74, OAK3); for (const x of [X1 + .17, X1 + .47]) for (const z of [cz - .3, cz + .34]) g.box(x, 0, z, .045, .32, .045, OAK2);
  placed(g, X1 + .36, 0, cz + .02, Math.PI / 2, () => wares(g, r, -.32, .32, .355, 0, 5)); for (const i of range(3)) g.lathe(X1 + .2, .355, cz - .22 + i * .22, [[.045, 0], [.06, .06], [.055, .06], [.04, .02]], P.terra, 9);
  // the pergola: a bench with a half-planed board and a sawn log, vines overhead
  const px0 = -1.42, px1 = X0 - .1, pz0 = -.62, pz1 = .3, ph = 1.02;
  for (const x of [px0, px1]) for (const z of [pz0, pz1]) { foot(g, x, z, .1, .05); g.box(x, .04, z, .062, ph - .04, .062, OAK2); }
  for (const z of [pz0, pz1]) g.box((px0 + px1) / 2, ph, z, px1 - px0 + .22, .055, .05, OAK); for (const i of range(6)) g.box(px0 + (px1 - px0) * i / 5, ph + .055, (pz0 + pz1) / 2, .036, .042, pz1 - pz0 + .24, OAK3);
  for (const i of [0, 2, 4]) { const x = px0 + (px1 - px0) * i / 5; wisteria(g, r, [x, ph + .1, pz0 - .05], [x, ph + .1, pz1 + .05], .13); } g.tube([[px0, 0, pz1 + .05], [px0 - .04, .3, pz1 + .03], [px0 + .04, .65, pz1 + .05], [px0, ph + .1, pz1]], .017, DARK, 5);
  g.box(-1.02, .33, -.2, .56, .045, .3, OAK3); for (const x of [-1.24, -.8]) for (const z of [-.3, -.1]) g.box(x, 0, z, .05, .33, .05, OAK2); g.box(-1.02, .1, -.2, .5, .025, .22, OAK); g.box(-1.06, .375, -.2, .4, .022, .1, '#dfae72', .08); g.box(-.94, .397, -.19, .1, .04, .05, '#8a4f2b', .08); for (const i of range(3)) log(g, [-1.2, .16 + (i === 2 ? .075 : 0), -.24 + (i % 2) * .09 + (i === 2 ? .045 : 0)], [-.84, .16 + (i === 2 ? .075 : 0), -.24 + (i % 2) * .09 + (i === 2 ? .045 : 0)], .042);
  // in front: a planter on legs, a stool and a chopping block
  g.box(.16, .2, .66, .82, .025, .3, OAK2); for (const s of [-1, 1]) { g.box(.16, .2, .66 + s * .15, .82, .13, .03, OAK3); g.box(.16 + s * .4, .2, .66, .03, .13, .33, OAK3); for (const z of [.54, .78]) g.box(.16 + s * .36, 0, z, .05, .2, .05, OAK2); } g.box(.16, .3, .66, .76, .015, .27, P.soil3 ?? '#6b4630');
  for (const i of range(5)) flowerClump(g, r, -.14 + i * .15, .66 + (i % 2 ? .05 : -.05), .31, .55, ['#fffaf0', '#f28fae', '#ffd257', '#a98adb', '#f0785a'][i], (['daisy', 'cup', 'globe', 'star', 'daisy'] as const)[i], true);
  g.cyl([-.62, 0, .62], [-.62, .2, .62], .12, OAK2, 12, .11); g.cyl([-.62, .2, .62], [-.62, .206, .62], .105, '#e2bd8a', 12); for (const q of [.035, .07]) g.lathe(-.62, .206, .62, [[q, 0], [q + .006, .003]], '#b98a56', 12); beam(g, [-.68, .42, .62], [-.54, .22, .62], .02, .02, OAK3); g.box(-.55, .2, .62, .03, .07, .07, '#8c969f');
  for (const [x, z] of [[-1.5, .5], [-.5, -1.05], [1.32, .3], [.55, .9], [-1.2, .55]] as const) grassTuft(g, r, [x, 0, z], .14, FOLIAGE[plantingSeason()]);
}

/** A solid gabled block of plastered stone: walls, quoins and loose stones showing through. Ridge along z. */
function stoneBlock(g: Geo, r: Rand, x0: number, x1: number, z0: number, z1: number, e: number, h: number) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  g.box(cx, 0, cz, w, e, d, WALL); g.box(cx, 0, cz, w + .07, .13, d + .07, '#bdb09a');
  for (const s of [-1, 1]) { const z = s > 0 ? z1 : z0, a: V3 = [x0, e, z], b: V3 = [x1, e, z], c: V3 = [cx, h, z]; if (s > 0) g.tri(a, b, c, WALL); else g.tri(b, a, c, WALL); }
  for (const sx of [-1, 1]) for (const z of [z0, z1]) for (const k of range(Math.floor((e - .13) / .1))) { const long = k % 2 ? .13 : .085; g.box((sx > 0 ? x1 : x0) - sx * (long / 2 - .014), .13 + k * .1, z + Math.sign(z - cz) * .004, long, .088, .036, r.choice(QUOIN)); g.box((sx > 0 ? x1 : x0) + sx * .004, .13 + k * .1, z - Math.sign(z - cz) * ((.215 - long) / 2 - .014), .036, .088, .215 - long, r.choice(QUOIN)); }
}
const showing = (g: Geo, r: Rand, at: readonly [number, number][], z: number) => { for (const [x, y] of at) g.box(x, y, z + .004, r.uniform(.09, .14), r.uniform(.05, .075), .02, r.choice(QUOIN)); };
/** Tiled roof over such a block. */
function tiled(g: Geo, r: Rand, x0: number, x1: number, z0: number, z1: number, e: number, h: number, rows: number) {
  const cx = (x0 + x1) / 2, o = .12, drop = (h - e) / ((x1 - x0) / 2) * o, y = e - drop + .03, u = h + .03;
  shingles(g, r, [x0 - o, y, z0], [x0 - o, y, z1], [cx, u, z0], [cx, u, z1], TERRACOTTA, { rows, width: .14, thick: .034, deck: OAK2 });
  shingles(g, r, [x1 + o, y, z1], [x1 + o, y, z0], [cx, u, z1], [cx, u, z0], TERRACOTTA, { rows, width: .14, thick: .034, deck: OAK2 });
  ridgeCaps(g, [cx, u + .015, z0 - .01], [cx, u + .015, z1 + .01], .046, TERRACOTTA, .17);
  for (const z of [z0 + .012, z1 - .012]) { beam(g, [x0 - o, y - .045, z], [cx, u - .045, z], .06, .035, OAK); beam(g, [x1 + o, y - .045, z], [cx, u - .045, z], .06, .035, OAK); }
}

/** The guest cottage: a gabled house with an arched door, a lower wing, and a wisteria walk before the wing. */
export function guestCottageModel(g: Geo) {
  const r = new Rand(149), X0 = -.12, X1 = .82, Z0 = -.86, Z1 = .24, E = .78, H = 1.42, cx = (X0 + X1) / 2, f = Z1;
  stoneBlock(g, r, X0, X1, Z0, Z1, E, H); tiled(g, r, X0, X1, Z0 - .13, Z1 + .16, E, H, 6);
  // the wing runs left behind the walk, its ridge along x
  const wx0 = -.98, wz0 = -.72, wz1 = -.02, we = .66, wh = 1.08;
  placed(g, 0, 0, 0, Math.PI / 2, () => { stoneBlock(g, r, -wz1, -wz0, wx0, X0 + .05, we, wh); tiled(g, r, -wz1, -wz0, wx0 - .13, X0 + .3, we, wh, 4); });
  showing(g, r, [[.0, .5], [.74, .62], [.7, .36], [.02, .24]], f); showing(g, r, [[-.86, .3], [-.3, .52], [-.24, .22]], wz1);
  // door under its own little tiled hood, a step and a lamp
  const dx = cx + .1; archway(g, dx, .1, f, .27, .5, '#cdbf9f', '#8a5632', .055); for (const i of range(4)) g.box(dx - .094 + i * .063, .1, f + .012, .055, .36 + (i % 3 ? .1 : .035), .016, ['#a4673a', '#97602f', '#ad7142'][i % 3]); for (const y of [.18, .4]) g.box(dx - .02, y, f + .024, .2, .018, .01, P.metal); g.ell(dx + .085, .31, f + .03, .014, .014, .012, P.gold, 7, 5);
  g.box(dx, 0, f + .12, .44, .05, .2, '#c9bfab'); g.box(dx, .05, f + .08, .36, .05, .12, '#dad0bc');
  g.box(dx + .23, .5, f + .035, .02, .02, .06, P.metal); g.box(dx + .23, .425, f + .06, .045, .07, .045, P.window2); g.cone(dx + .23, .495, f + .06, .042, .035, '#4a3128', 4);
  // an arched window in the gable, a paned one beside the door with shutters and a flower box
  archway(g, cx, .9, f, .17, .27, '#d9ccb0', P.window, .038); g.box(cx, .9, f + .02, .012, .26, .014, OAK2); g.box(cx, 1.03, f + .02, .165, .012, .014, OAK2); g.box(cx, .87, f + .035, .28, .028, .08, '#dad0bc');
  casement(g, .1, .4, f + .012, .16, .22, OAK2); for (const s of [-1, 1]) shutter(g, .1 + s * .14, .385, f + .02, .085, .25, '#6f9a8a');
  const box = (x: number, y: number, z: number, w: number) => { g.box(x, y, z, w, .06, .09, OAK3); for (const i of range(3)) leafyBush(g, r, [x + (i - 1) * w * .3, y + .075, z], [.05, .04, .045], undefined, [['#f28fae', '#fffaf0', '#ffd257'][i]], .8, true); }; box(.1, .3, f + .07, .26);
  casement(g, -.56, .32, wz1 + .012, .22, .22, OAK2, [3, 2]); for (const s of [-1, 1]) shutter(g, -.56 + s * .18, .305, wz1 + .02, .1, .25, '#6f9a8a');
  placed(g, X1, 0, (Z0 + Z1) / 2, Math.PI / 2, () => { casement(g, .1, .36, .012, .18, .24, OAK2); for (const s of [-1, 1]) shutter(g, .1 + s * .15, .345, .02, .09, .27, '#6f9a8a'); wallCreeper(g, r, -.36, .02, .01, .34, .7, 70); });
  // brick chimney with a capped top
  const hx = .66, hz = -.5; for (const k of range(9)) g.box(hx, .78 + k * .1, hz, .235 - (k % 2) * .008, .094, .21 - (k % 2) * .008, ['#b9674a', '#ac5c42', '#c47355'][k % 3]); g.box(hx, 1.68, hz, .3, .05, .27, '#cbbfa8'); g.box(hx, 1.73, hz, .2, .05, .17, '#a5573d'); g.box(hx, 1.78, hz, .24, .03, .21, '#cbbfa8');
  wallCreeper(g, r, -.03, .02, f + .01, .26, .8, 90); wallCreeper(g, r, .75, .02, f + .01, .2, .9, 80); wallCreeper(g, r, -.9, .02, wz1 + .01, .24, .6, 60);
  // the wisteria walk before the wing, a potting table in its shade
  const a = -1.02, b = X0 - .08, zf = .5, ph = .74; for (const x of [a, (a + b) / 2, b]) { foot(g, x, zf, .09, .045); g.box(x, .03, zf, .055, ph - .03, .055, OAK2); for (const s of [-1, 1]) if ((x !== a || s > 0) && (x !== b || s < 0)) beam(g, [x, ph - .16, zf], [x + s * .12, ph, zf], .03, .035, OAK3); }
  g.box((a + b) / 2, ph, zf, b - a + .18, .055, .055, OAK); g.box((a + b) / 2, ph, wz1 + .05, b - a + .1, .05, .05, OAK); for (const i of range(7)) g.box(a + (b - a) * i / 6, ph + .052, (zf + wz1) / 2 + .02, .034, .04, zf - wz1 + .2, OAK3);
  wisteria(g, r, [a - .06, ph + .1, zf], [b + .06, ph + .1, zf], .11); wisteria(g, r, [a - .03, ph + .1, .22], [b + .03, ph + .1, .22], .14); g.tube([[a, 0, zf + .05], [a - .035, .22, zf + .04], [a + .03, .48, zf + .045], [a, ph + .1, zf]], .017, DARK, 5);
  g.box(-.5, .27, .2, .42, .03, .22, OAK3); for (const x of [-.66, -.34]) for (const z of [.12, .28]) g.box(x, 0, z, .035, .27, .035, OAK2); wares(g, r, -.68, -.32, .3, .2, 3);
  // a low curved wall of field stone with a gap at the path, planted behind and set with pots
  for (const i of range(19)) { const t = i / 18, x = -1.28 + t * 2.5; if (Math.abs(x - dx) < .3) continue; const z = 1.0 - .34 * ((x - .1) / 1.35) ** 2; for (const y of [0, .1]) cobble(g, r, [x + (y ? .06 : 0), y + .055, z], [.088, .058, .08]); if (i % 2) { const back = z - .17; if (i % 4 === 1) flowerClump(g, r, x, back, 0, .85); else leafyBush(g, r, [x, .09, back], [.12, .1, .1], undefined, ['#fffaf0', '#f28fae']); } }
  for (const s of [-1, 1]) { const x = dx + s * .33, z = .95; g.box(x, 0, z, .15, .27, .15, '#d3c8b2'); g.box(x, .27, z, .19, .035, .19, '#e6dcc8'); pottedPlant(g, r, x, .305, z, .3, true); }
  pottedPlant(g, r, dx - .26, .02, f + .16, .34); pottedPlant(g, r, -.24, .02, .62, .36); pottedPlant(g, r, X1 + .12, .02, f + .02, .38, true);
  for (const i of range(4)) { const z = .42 + i * .16; for (const s of [-1, 1]) g.cyl([dx + s * .09 + r.uniform(-.02, .02), 0, z + r.uniform(-.02, .02)], [dx + s * .09, .02, z], .075, r.choice(['#cbb8a0', '#c6b298', '#d2c2a8']), 7); }
}
