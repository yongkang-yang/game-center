// The workbench's own pieces (see craft-recipes.ts). Each one shows what it was made from: warm planks, brick,
// panes of glass, black volcanic stone, jade, spirit wood. Same prop kit as the rest of the garden, at garden scale.
import { Group, Mesh, MeshStandardMaterial, IcosahedronGeometry } from 'three';
import { Geo, Rand, P, range, type V3 } from './artisan';
import { flowerClump, leafyBush } from './planting';
import type { CraftKind } from '../craft-recipes';

const OBSIDIAN = '#4d4862', OBSIDIAN2 = '#676184', OBSIDIAN3 = '#8d86ab';
const JADE = '#8fc3a4', JADE2 = '#b4dcc0', JADE3 = '#6ea588';
const SPIRIT = '#a98f86', SPIRIT2 = '#c4aaa0', SPIRIT3 = '#7f6a68';
const ICE_MAT = new MeshStandardMaterial({ color: '#cfeaf6', flatShading: true, roughness: .18, transparent: true, opacity: .72 });
const PANE_MAT = new MeshStandardMaterial({ color: '#d9f0ee', flatShading: true, roughness: .12, transparent: true, opacity: .3, depthWrite: false });
const WATER_MAT = new MeshStandardMaterial({ color: '#8fd3cf', flatShading: true, roughness: .15, transparent: true, opacity: .86 });
const STEAM_MAT = new MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, transparent: true, opacity: .2, depthWrite: false });

const clear = (build: (g: Geo) => void, material: MeshStandardMaterial) => {
  const g = new Geo(); build(g);
  const m = new Mesh(g.geometry()!, material);
  m.receiveShadow = true; m.renderOrder = 2; m.userData.clear = true;
  return m;
};
/** A ring of irregular, tapered blocks: the edge of a pool, a hearth or a planter. */
function blockRing(g: Geo, r: Rand, radius: number, n: number, w: number, h: number, colors: readonly string[], y = 0) {
  for (const k of range(n)) {
    const a = k / n * Math.PI * 2 + r.uniform(-.05, .05), ph = h * r.uniform(.85, 1.15), pw = w * r.uniform(.88, 1.02);
    const c = Math.cos(a), s = Math.sin(a), color = r.choice(colors), m = g.mark();
    g.lathe(0, 0, 0, [[pw * .5, 0], [pw * .54, ph * .25], [pw * .5, ph * .78], [pw * .36, ph], [0, ph]], color, 6);
    g.transformSince(m, ([x, py, z]) => { const lx = x * .8, lz = z * 1.08; return [c * (radius + lx) - s * lz, y + py, s * (radius + lx) + c * lz]; });
  }
}
/** Two courses of offset bricks around a circle. */
function brickRing(g: Geo, r: Rand, radius: number, n: number, courses: number, y = 0) {
  const arc = 2 * Math.PI * radius / n;
  for (const c of range(courses)) for (const k of range(n))
    g.box(Math.cos((k + (c % 2) / 2) / n * Math.PI * 2) * radius, y + c * .085, Math.sin((k + (c % 2) / 2) / n * Math.PI * 2) * radius, arc * .92, .078, .11,
      r.choice([P.roof, P.roof2, P.roof4, P.terra]), Math.PI / 2 - (k + (c % 2) / 2) / n * Math.PI * 2);
}

function picnicTable(g: Geo, r: Rand) {
  for (const x of [-.48, .48]) {
    for (const s of [-1, 1]) g.cyl([x, 0, s * .5], [x, .6, s * .13], .036, P.wooddark, 6);
    g.box(x, .3, 0, .07, .06, 1.3, P.wood);
  }
  for (const i of range(5)) g.box(0, .6, -.3 + i * .15, 1.36, .045, .138, r.choice([P.woodmid, P.woodlight, P.wood]));
  for (const s of [-1, 1]) for (const i of range(2)) g.box(0, .355, s * (.55 + i * .13), 1.36, .04, .12, r.choice([P.woodmid, P.woodlight]));
  // a checked runner with its two hanging ends
  for (const i of range(4)) for (const j of range(8)) g.box(-.2 + i * .13 + .005, .6455, -.35 + j * .1, .13, .006, .1, (i + j) % 2 ? P.pink : P.white);
  for (const s of [-1, 1]) for (const i of range(4)) g.box(-.195 + i * .13, .53, s * .405, .13, .12, .008, i % 2 ? P.pink : P.white);
  // tea for two, a loaf and a jar of flowers
  for (const [x, z] of [[-.42, -.16], [.4, .17]] as const) {
    g.lathe(x, .646, z, [[0, 0], [.1, .004], [.115, .02], [.09, .016], [0, .012]], P.white, 12);
    g.lathe(x, .66, z, [[.03, 0], [.05, .03], [.052, .07], [.043, .07], [.04, .02], [0, .02]], P.blue, 10);
  }
  g.lathe(.02, .652, -.04, [[0, 0], [.13, .004], [.14, .03], [.12, .03], [0, .016]], P.woodlight, 14);
  for (const k of range(3)) g.ell(-.04 + k * .06, .71, -.04, .04, .045, .055, k % 2 ? P.woodlight : '#d99a56', 8, 5);
  g.lathe(.02, .652, .2, [[.035, 0], [.05, .03], [.045, .1], [.03, .12], [.034, .13]], P.tin2, 10);
  flowerClump(g, r, .02, .2, .76, .62, P.gold, 'daisy', true);
}
function brickPlanter(g: Geo, r: Rand) {
  brickRing(g, r, .36, 13, 4);
  g.lathe(0, .33, 0, [[.29, 0], [.425, 0], [.43, .035], [.29, .035]], P.stone2, 20);
  g.cyl([0, 0, 0], [0, .33, 0], .31, P.soil3, 14);
  leafyBush(g, r, [0, .44, 0], [.2, .2, .2], '#6ba34a', [P.white, P.pink2], 1, true);
  for (const k of range(7)) {
    const a = k / 7 * Math.PI * 2;
    flowerClump(g, r, Math.cos(a) * .22, Math.sin(a) * .22, .33, .95, [P.pink, P.gold, P.purple][k % 3], (['daisy', 'cup', 'star'] as const)[k % 3], true);
  }
}
function glasshouse(g: Geo, r: Rand, out: Group) {
  const W = .56, D = .42, H = .74, top = 1.12;
  for (const c of range(3)) for (const s of [-1, 1]) {
    for (const i of range(7)) g.box(-W + .08 + i * .16 + (c % 2 ? .04 : 0) - .04, c * .07, s * D, .15, .064, .09, r.choice([P.roof, P.roof2, P.terra]));
    for (const i of range(5)) if (s < 0 || i !== 2) g.box(s * W, c * .07, -D + .1 + i * .16, .09, .064, .15, r.choice([P.roof, P.roof2, P.terra]));
  }
  const bar = (a: V3, b: V3, w = .018) => g.cyl(a, b, w, P.white, 5);
  for (const x of [-W, W]) for (const z of [-D, D]) bar([x, .2, z], [x, H, z], .026);
  for (const z of [-D, D]) { bar([-W, .21, z], [W, .21, z]); bar([-W, H, z], [W, H, z], .024); for (const x of [-.19, .19]) bar([x, .21, z], [x, H, z]); }
  for (const x of [-W, W]) { bar([x, .21, -D], [x, .21, D]); bar([x, H, -D], [x, H, D], .024); bar([x, H, -D], [x, top, 0], .024); bar([x, H, D], [x, top, 0], .024); }
  bar([-W - .03, top, 0], [W + .03, top, 0], .03);
  for (const x of [-.19, .19]) for (const z of [-D, D]) bar([x, H, z], [x, top, 0]);
  for (const x of [-W, W]) g.ell(x, top + .05, 0, .035, .045, .035, P.gold, 8, 5);
  for (const z of [-.13, .13]) bar([W, .21, z], [W, .84, z], .02); // the door
  bar([W, .52, -.13], [W, .52, .13]); g.ell(W + .02, .5, .09, .018, .018, .018, P.gold, 6, 4);
  // staging, seed trays and a small warm lantern inside
  for (const [y, z] of [[.3, -.22], [.3, .22]] as const) { g.box(-.08, y, z, .82, .03, .24, P.woodlight); for (const x of [-.44, .28]) g.box(x, 0, z, .035, .3, .2, P.wood); }
  for (const [x, z, c] of [[-.38, -.22, P.pink], [-.1, -.2, P.gold], [.18, -.22, P.purple], [-.3, .22, P.white], [.02, .22, P.pink2]] as const) {
    g.cyl([x, .33, z], [x, .43, z], .055, P.terra, 9, .075); leafyBush(g, r, [x, .5, z], [.09, .08, .09], '#6ba34a', [c], .7, true);
  }
  g.cyl([.24, .33, .22], [.24, .42, .22], .035, P.window, 8); g.cone(.24, .42, .22, .05, .05, P.wooddark, 8);
  const pane = clear(q => {
    for (const s of [-1, 1]) { q.quad([-W, .21, s * D], [W, .21, s * D], [W, H, s * D], [-W, H, s * D], P.white); q.quad([-W, H, s * D], [W, H, s * D], [W, top, 0], [-W, top, 0], P.white);
      q.poly([[s * W, .21, -D], [s * W, .21, D], [s * W, H, D], [s * W, top, 0], [s * W, H, -D]], P.white); }
  }, PANE_MAT);
  out.add(pane);
}
function firePit(g: Geo, r: Rand) {
  blockRing(g, r, .36, 11, .2, .2, [P.rock1, P.rock2, P.rock4, P.stone]);
  blockRing(g, r, .34, 10, .19, .13, [P.rock, P.rock1, P.stone], .17);
  g.cyl([0, 0, 0], [0, .16, 0], .3, '#4b3b36', 14);
  for (const k of range(6)) { const a = k / 6 * Math.PI * 2 + .2; g.cyl([Math.cos(a) * .24, .17, Math.sin(a) * .24], [Math.cos(a + 2.7) * .05, .4, Math.sin(a + 2.7) * .05], .034, k % 2 ? P.wooddark : P.wood, 6); }
  for (const k of range(5)) { const a = k / 5 * Math.PI * 2; g.cone(Math.cos(a) * .09, .2, Math.sin(a) * .09, .075, .24 + (k % 2) * .08, k % 2 ? '#f08a3c' : P.yellow, 6); }
  g.cone(0, .22, 0, .1, .42, P.window2, 7);
  for (const k of range(9)) { const a = k * 2.4; g.ell(Math.cos(a) * .17, .18, Math.sin(a) * .17, .035, .025, .03, k % 3 ? P.window : '#8d5a44', 5, 3); }
  // an iron grate arm, forged from the metal part of the recipe
  g.tube([[.46, 0, .2], [.46, .62, .2], [.4, .7, .17], [.12, .72, .05]], .016, P.metal, 6); g.cyl([.13, .72, .055], [.13, .62, .055], .006, P.metal, 4);
  g.lathe(.13, .5, .055, [[0, 0], [.055, .01], [.075, .06], [.06, .12], [.05, .12]], P.metal, 10);
}
function crystal(g: Geo, x: number, z: number, h: number, w: number, lean: V3, colors: readonly string[], y = 0) {
  const n = 6, base = range(n).map(k => { const a = k / n * Math.PI * 2; return [x + Math.cos(a) * w, y, z + Math.sin(a) * w] as V3; });
  const mid = range(n).map(k => { const a = k / n * Math.PI * 2 + .18; return [x + lean[0] * .75 + Math.cos(a) * w * .86, y + h * (.7 + (k % 2) * .1), z + lean[2] * .75 + Math.sin(a) * w * .86] as V3; });
  const tip: V3 = [x + lean[0], y + h, z + lean[2]];
  for (const k of range(n)) { const j = (k + 1) % n; g.quad(base[k], base[j], mid[j], mid[k], colors[k % colors.length]); g.tri(mid[k], mid[j], tip, colors[(k + 1) % colors.length]); }
}
function obsidianLamp(g: Geo) {
  const dark = [OBSIDIAN, OBSIDIAN2, OBSIDIAN, OBSIDIAN3];
  g.lathe(0, 0, 0, [[.24, 0], [.25, .05], [.19, .09], [0, .09]], P.rock3, 9);
  crystal(g, 0, 0, .92, .12, [.0, 0, 0], dark, .06);
  crystal(g, .13, .07, .52, .075, [.09, 0, .05], dark, .05); crystal(g, -.12, .08, .4, .07, [-.1, 0, .06], dark, .05); crystal(g, .02, -.14, .6, .07, [.02, 0, -.09], dark, .05);
  // the glass globe sits in a claw of the same stone
  for (const k of range(4)) { const a = k * Math.PI / 2 + .4; g.tube([[Math.cos(a) * .07, .82, Math.sin(a) * .07], [Math.cos(a) * .16, .94, Math.sin(a) * .16], [Math.cos(a) * .15, 1.1, Math.sin(a) * .15]], .017, OBSIDIAN2, 5); }
  g.ell(0, 1.04, 0, .135, .145, .135, P.window2, 10, 7);
}
function hotSpring(g: Geo, r: Rand, out: Group) {
  g.cyl([0, 0, 0], [0, .1, 0], .6, P.stone, 18);
  blockRing(g, r, .64, 15, .25, .25, [P.rock1, P.rock2, P.rock4, P.stone2, P.stone]);
  for (const [a, s] of [[2.2, 1.55], [2.62, 1.2], [3.05, .95]] as const) g.ell(Math.cos(a) * .72, .16 * s, Math.sin(a) * .66, .19 * s, .2 * s, .16 * s, s > 1.3 ? P.rock1 : P.rock2, 7, 5);
  for (const k of range(7)) { const a = 1.9 + k * .2; g.ell(Math.cos(a) * .57, .2, Math.sin(a) * .57, .035, .02, .03, '#e6c95c', 5, 3); } // sulphur crust at the spring's mouth
  // bamboo spout with its bucket and folded towel
  g.cyl([-.62, .1, -.42], [-.62, .62, -.42], .035, P.leaf3, 8); g.cyl([-.66, .55, -.45], [-.3, .45, -.2], .03, P.leaf3, 8);
  g.lathe(.56, .24, .36, [[.09, 0], [.115, .13], [.1, .13], [.08, .03], [0, .03]], P.woodlight, 11); g.cyl([.56, .28, .36], [.56, .295, .36], .118, P.wooddark, 11);
  for (const [i, c] of [P.white, P.pink].entries()) g.box(.66, .25 + i * .035, -.16, .15, .034, .11, c, .5);
  leafyBush(g, r, [-.36, .26, -.66], [.17, .16, .13], '#6ba34a', [P.white], .8, true);
  out.add(clear(q => q.cyl([0, .1, 0], [0, .19, 0], .55, P.white, 18), WATER_MAT));
  for (const k of range(4)) {
    const puff = new Mesh(new IcosahedronGeometry(.09 + k * .02, 1), STEAM_MAT);
    puff.position.set(Math.cos(k * 2.1) * .24, .34 + k * .16, Math.sin(k * 2.1) * .22);
    puff.userData.steam = { phase: k / 4, x: puff.position.x, z: puff.position.z }; puff.renderOrder = 3; puff.userData.clear = true;
    out.add(puff);
  }
}
function sundial(g: Geo) {
  g.lathe(0, 0, 0, [[.3, 0], [.3, .07], [.24, .1], [.13, .15], [.1, .28], [.105, .52], [.16, .62], [.3, .66], [.32, .7], [.31, .75], [0, .75]], P.stone2, 16);
  g.lathe(0, .75, 0, [[.27, 0], [.27, .012], [.22, .012], [.22, 0]], OBSIDIAN2, 24);
  for (const k of range(12)) { const a = k / 12 * Math.PI * 2; g.box(Math.cos(a) * .245, .763, Math.sin(a) * .245, k % 3 ? .03 : .045, .006, .012, P.gold, -a); }
  g.tri([-.02, .762, -.16], [-.02, .762, .14], [-.02, 1.0, -.16], P.gold); g.tri([.02, .762, -.16], [.02, 1.0, -.16], [.02, .762, .14], P.gold);
  g.quad([-.02, .762, .14], [.02, .762, .14], [.02, 1, -.16], [-.02, 1, -.16], P.yellow); g.quad([-.02, .762, -.16], [-.02, 1, -.16], [.02, 1, -.16], [.02, .762, -.16], P.gold);
  for (const k of range(5)) { const a = k / 5 * Math.PI * 2 + .3; g.leaf([Math.cos(a) * .27, .03, Math.sin(a) * .27], [Math.cos(a) * .4, .1, Math.sin(a) * .4], .07, P.leaf2); }
}
function windChime(g: Geo, out: Group) {
  g.lathe(-.22, 0, 0, [[.16, 0], [.15, .06], [.06, .1], [0, .1]], P.rock2, 9);
  g.tube([[-.22, .04, 0], [-.24, .7, 0], [-.18, 1.12, 0], [.0, 1.3, 0], [.16, 1.26, 0]], .026, P.wood, 7);
  g.tube([[-.24, .82, 0], [-.12, .95, 0], [-.02, 1.28, 0]], .014, P.wooddark, 5);
  const swing = new Group(), s = new Geo();
  s.cyl([0, 0, 0], [0, -.12, 0], .006, P.rope, 4); s.lathe(0, -.19, 0, [[.135, 0], [.14, .02], [.07, .06], [.02, .08], [0, .08]], P.tin, 12);
  for (const k of range(6)) { const a = k / 6 * Math.PI * 2, len = .26 + (k % 3) * .06, x = Math.cos(a) * .1, z = Math.sin(a) * .1; s.cyl([x, -.24, z], [x, -.19, z], .003, P.rope, 3); s.cyl([x, -.24 - len, z], [x, -.24, z], .017, k % 2 ? P.tin2 : '#9fc0d6', 7); }
  s.cyl([0, -.62, 0], [0, -.19, 0], .003, P.rope, 3); s.ell(0, -.4, 0, .045, .02, .045, P.woodlight, 9, 4);
  s.leaf([0, -.6, 0], [0, -.8, .02], .075, '#a9d6e4', '#8fc0d2', '#cfeaf2');
  swing.add(...s.toGroup().children); swing.position.set(.16, 1.25, 0); swing.userData.swing = true;
  out.add(swing);
}
function iceLantern(g: Geo, r: Rand, out: Group) {
  g.lathe(0, 0, 0, [[.27, 0], [.28, .05], [.2, .1], [0, .1]], '#e9f2f6', 10);
  for (const k of range(7)) { const a = k / 7 * Math.PI * 2; g.ell(Math.cos(a) * .25, .05, Math.sin(a) * .25, r.uniform(.05, .08), .045, .06, '#f6fbfd', 6, 4); }
  g.cyl([0, .1, 0], [0, .24, 0], .045, P.window, 8); g.cone(0, .24, 0, .04, .1, P.window2, 7);
  out.add(clear(q => {
    q.lathe(0, .1, 0, [[.17, 0], [.2, .1], [.16, .34], [.2, .4], [.12, .46], [.04, .5]], P.white, 8);
    for (const k of range(5)) { const a = k / 5 * Math.PI * 2 + .3; crystal(q, Math.cos(a) * .15, Math.sin(a) * .15, .3 + (k % 3) * .13, .042, [Math.cos(a) * .1, 0, Math.sin(a) * .1], [P.white], .06); }
    crystal(q, 0, 0, .3, .05, [0, 0, 0], [P.white], .56);
  }, ICE_MAT));
}
function jadeTable(g: Geo) {
  g.lathe(0, 0, 0, [[.24, 0], [.25, .05], [.12, .12], [.1, .36], [.2, .46], [0, .46]], P.stone, 12);
  g.lathe(0, .46, 0, [[.4, 0], [.44, .02], [.44, .07], [.41, .09], [0, .09]], JADE, 8);
  for (const i of range(6)) for (const j of range(6)) g.box(-.2 + i * .08, .551, -.2 + j * .08, .08, .005, .08, (i + j) % 2 ? JADE2 : JADE3);
  for (const [i, j, c] of [[0, 1, P.white], [1, 3, P.white], [3, 2, P.white], [2, 4, OBSIDIAN], [4, 3, OBSIDIAN], [5, 1, OBSIDIAN], [4, 5, P.white], [1, 0, OBSIDIAN]] as const) g.lathe(-.2 + i * .08, .556, -.2 + j * .08, [[.026, 0], [.03, .01], [.02, .022], [0, .024]], c, 9);
  for (const s of [-1, 1]) { g.lathe(s * .66, 0, 0, [[.13, 0], [.17, .08], [.175, .2], [.14, .3], [.15, .33], [0, .33]], P.stone2, 11); g.lathe(s * .66, .33, 0, [[.145, 0], [.15, .03], [0, .035]], s > 0 ? P.pink : P.blue, 12); }
}
function tropicalPlanter(g: Geo, r: Rand) {
  g.lathe(0, 0, 0, [[.2, 0], [.29, .12], [.3, .24], [.25, .32], [.28, .36], [.24, .36], [.22, .3], [0, .3]], P.roof2, 14);
  g.lathe(0, .16, 0, [[.3, 0], [.31, .03], [.3, .06]], P.gold, 14); g.cyl([0, .3, 0], [0, .32, 0], .22, P.soil3, 12);
  for (const k of range(9)) {
    const a = k * 2.4, up = .34 + (k % 3) * .14, reach = .2 + (k % 3) * .06, x = Math.cos(a), z = Math.sin(a);
    g.tube([[x * .04, .32, z * .04], [x * .1, .32 + up * .8, z * .1], [x * .17, .34 + up, z * .17]], .012, P.leaf, 4);
    g.leaf([x * .15, .33 + up, z * .15], [x * (.17 + reach), .3 + up - .06, z * (.17 + reach)], .2, [P.leaf2, P.leaf3, '#4e9462'][k % 3]);
  }
  g.cyl([0, .32, 0], [0, .78, 0], .016, P.leaf, 5);
  for (const k of range(7)) g.petal([0, .8, 0], k / 7 * Math.PI * 2, .19, .1, k % 2 ? P.pink2 : P.pink, .09, .03);
  g.ell(0, .83, 0, .045, .05, .045, P.gold, 8, 5); void r;
}
function spiritPavilion(g: Geo, r: Rand) {
  const R = .7, post = range(6).map(k => { const a = k / 6 * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * R, Math.sin(a) * R] as const; });
  g.lathe(0, 0, 0, [[.82, 0], [.82, .06], [.77, .07], [.77, .12], [0, .12]], P.stone2, 6);
  g.lathe(0, .12, 0, [[.74, 0], [.74, .02], [0, .02]], SPIRIT2, 6);
  for (const [x, z] of post) { g.cyl([x, .12, z], [x, 1.32, z], .034, SPIRIT3, 7); g.lathe(x, .12, z, [[.055, 0], [.05, .06], [.036, .08]], P.stone, 7); }
  // rails and a bench on every side but the open front
  for (const k of range(6)) {
    const [ax, az] = post[k], [bx, bz] = post[(k + 1) % 6];
    g.cyl([ax, 1.26, az], [bx, 1.26, bz], .026, SPIRIT, 6);
    if (k === 0) continue;
    g.cyl([ax, .5, az], [bx, .5, bz], .017, SPIRIT, 5);
    for (const t of [.25, .5, .75]) g.cyl([ax + (bx - ax) * t, .3, az + (bz - az) * t], [ax + (bx - ax) * t, .5, az + (bz - az) * t], .01, SPIRIT3, 4);
    const inn = .8, m = .06; g.quad([ax, .32, az], [bx, .32, bz], [bx * inn, .32, bz * inn], [ax * inn, .32, az * inn], P.woodlight); g.quad([ax * inn, .32, az * inn], [bx * inn, .32, bz * inn], [bx * inn, .32 - m, bz * inn], [ax * inn, .32 - m, az * inn], P.woodmid);
  }
  // six swept roof panels, laid in rows of shingles, with lifted corners
  const eave = (k: number): V3 => { const a = k / 6 * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * .98, 1.32, Math.sin(a) * .98]; };
  const at = (k: number, t: number): V3 => { const [x, , z] = eave(k), s = 1 - t; return [x * s, 1.24 + .1 * s ** 3 + .52 * t ** 1.35, z * s]; };
  for (const k of range(6)) for (const i of range(5)) {
    const t0 = i / 5, t1 = (i + 1) / 5 + .02, a = at(k, t0), b = at(k + 1, t0), c = at(k + 1, Math.min(1, t1)), d = at(k, Math.min(1, t1)), mid = (p: V3, q: V3, sag: number): V3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - sag, (p[2] + q[2]) / 2];
    const m0 = mid(a, b, .045 * (1 - t0)), m1 = mid(d, c, .045 * (1 - t1)), col = [P.shutter, P.tin2, '#86a9ab'][(i + k) % 3], lift = .012;
    for (const [p, q, u, v] of [[a, m0, m1, d], [m0, b, c, m1]] as const) g.quad([p[0], p[1] + lift, p[2]], [q[0], q[1] + lift, q[2]], u, v, col);
    if (!i) for (const [p, q] of [[a, m0], [m0, b]] as const) g.quad([p[0], p[1] + lift, p[2]], [q[0], q[1] + lift, q[2]], [q[0], q[1] - .035, q[2]], [p[0], p[1] - .035, p[2]], SPIRIT3);
  }
  for (const k of range(6)) g.tube([at(k, 0), at(k, .33), at(k, .66), at(k, 1)].map(([x, y, z]) => [x, y + .02, z] as V3), .02, SPIRIT3, 5);
  g.lathe(0, 1.72, 0, [[.07, 0], [.08, .05], [.03, .1], [.05, .14], [0, .22]], P.gold, 9);
  for (const k of [0, 1]) { const [x, y, z] = eave(k); g.cyl([x * .95, y - .13, z * .95], [x * .95, y - .02, z * .95], .004, P.rope, 3); g.lathe(x * .95, y - .27, z * .95, [[.03, 0], [.055, .04], [.055, .09], [.03, .13]], P.window, 8); g.cone(x * .95, y - .14, z * .95, .05, .04, SPIRIT3, 8); }
  void r;
}

export function craftModel(kind: CraftKind, seed = 1, glow?: MeshStandardMaterial): Group {
  const g = new Geo(), r = new Rand(seed), out = new Group();
  switch (kind) {
    case 'picnic_table': picnicTable(g, r); break;
    case 'brick_planter': brickPlanter(g, r); break;
    case 'glasshouse': glasshouse(g, r, out); break;
    case 'fire_pit': firePit(g, r); break;
    case 'obsidian_lamp': obsidianLamp(g); break;
    case 'hot_spring': hotSpring(g, r, out); break;
    case 'sundial': sundial(g); break;
    case 'wind_chime': windChime(g, out); break;
    case 'ice_lantern': iceLantern(g, r, out); break;
    case 'jade_table': jadeTable(g); break;
    case 'tropical_planter': tropicalPlanter(g, r); break;
    case 'spirit_pavilion': spiritPavilion(g, r); break;
  }
  out.add(...g.toGroup({ glow }).children);
  return out;
}
/** Steam rises from the pool, grows and thins out before it starts again. */
export function driftSteam(o: { position: { set(x: number, y: number, z: number): void }; scale: { setScalar(s: number): void }; userData: Record<string, unknown> }, t: number) {
  const { phase, x, z } = o.userData.steam as { phase: number; x: number; z: number }, k = (t * .16 + phase) % 1;
  o.position.set(x + Math.sin(t * .7 + phase * 9) * .07, .26 + k * .75, z + Math.cos(t * .6 + phase * 7) * .06);
  o.scale.setScalar(Math.sin(Math.PI * k) * (.7 + k * .7) + .001);
}
