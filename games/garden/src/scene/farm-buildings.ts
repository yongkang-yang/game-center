// The farm's three buildings, drawn at their own origin with the front facing +z: the hens' house on stilts, the pigs'
// yard with its shelter, and the cow's red barn between two lean-tos. Footprints match FARM_BUILDINGS.
import { Geo, P, Rand, barrel, range, type V3 } from './artisan';
import { archway, bale, beam, boards, bracedLeaf, casement, churn, foot, ridgeCaps, shingles, straw } from './carpentry';
import { boulder, FIELD_STONE, grassTuft, mixHex } from './island-mesh';
import { FOLIAGE, plantingSeason } from './planting';
import { placed } from './yard-kit';

const HONEY = '#c98d4f', HONEY2 = '#b67a41', HONEY3 = '#d69d5f', TRIM = '#f1e6d3', TRIM2 = '#e2d3ba';
const CLAY = ['#d2653f', '#c8593a', '#db7349', '#bd5236'], RED = ['#b8432f', '#c04d37', '#ad3c2b', '#c65640'], BROWN = ['#7d563c', '#8a6145', '#714c36', '#946a4b'], CREAM = ['#f3e5c9', '#eedcbb', '#f7ebd4'];

/** Tufts along the foot of a building, in the season's green. */
const tufts = (g: Geo, r: Rand, at: readonly [number, number][]) => { for (const [x, z] of at) grassTuft(g, r, [x, 0, z], r.uniform(.1, .18), FOLIAGE[plantingSeason()]); };

export function coopModel(g: Geo) {
  const r = new Rand(71), W = .6, Z0 = -.62, Z1 = .46, F = .32, E = .8, H = 1.27, top = (x: number) => E + (H - E) * (1 - Math.abs(x + .1) / W) - .02, cx = -.1;
  // stilts on stone feet, braced under the floor
  for (const sx of [-1, 1]) for (const z of [Z0 + .07, Z1 - .07]) { const x = cx + sx * (W - .06); foot(g, x, z, .15); g.box(x, .06, z, .1, F - .06, .1, HONEY2); beam(g, [x - sx * .22, F - .02, z], [x, .12, z], .04, .05, HONEY3); }
  g.box(cx, F - .05, (Z0 + Z1) / 2, W * 2 + .12, .07, Z1 - Z0 + .12, HONEY2);
  // boarded walls inside an oak frame
  boards(g, r, cx - W, cx + W, F, Z1, top, CREAM, .11);
  placed(g, 0, 0, Z0, Math.PI, () => boards(g, r, -cx - W, -cx + W, F, 0, x => top(-x), CREAM, .11));
  for (const s of [-1, 1]) placed(g, cx + s * W, 0, (Z0 + Z1) / 2, s * Math.PI / 2, () => boards(g, r, -(Z1 - Z0) / 2, (Z1 - Z0) / 2, F, 0, () => E, CREAM, .11));
  for (const sx of [-1, 1]) for (const z of [Z0, Z1]) g.box(cx + sx * W, F, z, .09, E - F + .04, .09, HONEY);
  for (const z of [Z0 - .02, Z1 + .03]) { g.box(cx, F, z, W * 2, .07, .05, HONEY); beam(g, [cx - W - .02, E - .01, z], [cx, H - .02, z], .06, .06, HONEY); beam(g, [cx + W + .02, E - .01, z], [cx, H - .02, z], .06, .06, HONEY); }
  // the hens' arch with straw spilling out, and a round window above
  archway(g, cx, F + .07, Z1 + .03, .27, .34, HONEY3, '#3b281c', .06);
  straw(g, r, cx, F + .075, Z1 + .05, .11, .045, .03);
  g.cyl([cx, .97, Z1 + .025], [cx, .97, Z1 + .05], .1, HONEY, 16); g.cyl([cx, .97, Z1 + .045], [cx, .97, Z1 + .056], .074, P.window, 16);
  for (const a of [0, Math.PI / 2]) beam(g, [cx - Math.cos(a) * .08, .97 - Math.sin(a) * .08, Z1 + .06], [cx + Math.cos(a) * .08, .97 + Math.sin(a) * .08, Z1 + .06], .018, .014, HONEY);
  // the landing and the cleated ramp down to the yard
  g.box(cx, F - .02, Z1 + .13, .5, .035, .2, HONEY3);
  const from: V3 = [cx, F + .01, Z1 + .2], to: V3 = [cx, .015, Z1 + .72];
  for (const i of range(3)) { const x = cx - .1 + i * .1; g.quad([x - .046, to[1], to[2]], [x + .046, to[1], to[2]], [x + .046, from[1], from[2]], [x - .046, from[1], from[2]], [HONEY, HONEY3, HONEY2][i]); g.quad([x - .046, to[1] - .03, to[2] - .02], [x - .046, to[1], to[2]], [x - .046, from[1], from[2]], [x - .046, from[1] - .03, from[2] - .02], HONEY2); }
  for (const i of range(6)) { const t = (i + .6) / 6.4; g.box(cx, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t, .33, .022, .03, HONEY2); }
  // clay roof, its ridge capped with half-round tiles
  const ov = .13, y0 = E - .1;
  shingles(g, r, [cx - W - ov, y0, Z0 - .13], [cx - W - ov, y0, Z1 + .15], [cx, H + .02, Z0 - .13], [cx, H + .02, Z1 + .15], CLAY, { rows: 5, width: .15, thick: .04, deck: HONEY2 });
  shingles(g, r, [cx + W + ov, y0, Z1 + .15], [cx + W + ov, y0, Z0 - .13], [cx, H + .02, Z1 + .15], [cx, H + .02, Z0 - .13], CLAY, { rows: 5, width: .15, thick: .04, deck: HONEY2 });
  ridgeCaps(g, [cx, H + .035, Z0 - .15], [cx, H + .035, Z1 + .17], .055, CLAY, .2);
  g.cyl([cx, H + .035, Z1 + .17], [cx, H + .035, Z1 + .19], .068, HONEY, 10);
  // nesting boxes along the right wall under a lifted lid, each with straw and an egg
  const nx = cx + W + .16, nz = -.08;
  g.box(nx, F + .02, nz, .28, .05, .76, HONEY2); g.box(nx + .13, F + .05, nz, .03, .12, .76, HONEY);
  for (const i of range(4)) g.box(nx, F + .05, nz - .37 + i * .247, .26, .2, .026, HONEY);
  for (const i of range(3)) { const z = nz - .247 + i * .247; straw(g, r, nx + .01, F + .08, z, .1, .09, .05); if (i !== 1) g.ell(nx + .03, F + .145, z, .03, .037, .03, '#fbf0dc', 8, 6); }
  shingles(g, r, [nx + .24, F + .25, nz + .42], [nx + .24, F + .25, nz - .42], [cx + W + .02, F + .42, nz + .42], [cx + W + .02, F + .42, nz - .42], CLAY, { rows: 2, width: .15, thick: .03, deck: HONEY2 });
  for (const s of [-1, 1]) beam(g, [nx + .1, F + .04, nz + s * .36], [cx + W - .02, F - .2, nz + s * .36], .035, .04, HONEY3);
  // feed trough, water dish, a perch and a basket of eggs
  const tx = -.95; g.box(tx, .05, .35, .17, .025, .56, HONEY); for (const s of [-1, 1]) { g.box(tx + s * .085, .055, .35, .022, .08, .56, HONEY2); g.box(tx, .055, .35 + s * .28, .17, .08, .024, HONEY2); g.box(tx, 0, .35 + s * .2, .2, .05, .05, HONEY3); }
  for (const i of range(26)) g.ell(tx + r.uniform(-.06, .06), .085 + r.uniform(0, .015), .35 + r.uniform(-.24, .24), .013, .01, .013, r.choice(['#e8c65f', '#d9a944', '#f1d886']), 5, 3);
  g.lathe(.58, 0, .86, [[.1, 0], [.12, .05], [.105, .055], [.09, .03]], P.terra, 14); g.cyl([.58, .03, .86], [.58, .042, .86], .094, '#7cc0dc', 14);
  for (const s of [-1, 1]) { g.cyl([.9, 0, .1 + s * .22], [.9, .26, .1 + s * .22], .022, HONEY2, 6); } g.cyl([.9, .25, -.16], [.9, .25, .36], .022, HONEY3, 7);
  g.lathe(-.72, 0, .82, [[.07, 0], [.095, .07], [.1, .085], [.085, .085], [.07, .03]], '#c99a55', 12); for (const [dx, dz] of [[-.03, 0], [.035, .02], [0, -.04]]) g.ell(-.72 + dx, .085, .82 + dz, .03, .037, .03, dx > 0 ? '#e8c39a' : '#fbf0dc', 8, 6);
  tufts(g, r, [[-.86, -.6], [-.8, -.3], [.62, -.72], [.42, .56], [-.62, .56], [.75, -.3], [-.3, -.78]]);
}

export function pigstyModel(g: Geo) {
  const r = new Rand(83), ground = (a: number) => 1.3 + .05 * Math.sin(a * 3 + 1) + .035 * Math.sin(a * 7), at = (a: number, q: number, y: number): V3 => [Math.cos(a) * q, y, Math.sin(a) * q], TAU = Math.PI * 2;
  // trodden earth in three rings, a little paler where the pigs lie
  for (const [k, [q0, q1]] of ([[0, .45], [.45, .8], [.8, 1]] as const).entries()) for (const i of range(30)) { const a = i / 30 * TAU, b = (i + 1) / 30 * TAU, tone = mixHex(['#d3b185', '#cba67a', '#bf9a6e'][k], '#a87f57', r.uniform(0, .16)), y = [.022, .02, .014]; g.quad(at(a, ground(a) * q0, y[0] - k * .001), at(b, ground(b) * q0, y[0] - k * .001), at(b, ground(b) * q1, k === 2 ? .003 : .021 - k * .001), at(a, ground(a) * q1, k === 2 ? .003 : .021 - k * .001), tone); }
  // the wallow: a raised lip round wet mud
  const mud = (q: number, y: number): V3[] => range(18).map(i => { const a = i / 18 * TAU, w = 1 + .1 * Math.sin(a * 2 + .6) + .06 * Math.sin(a * 5); return [-.58 + Math.cos(a) * q * w, y, .3 + Math.sin(a) * q * w * .8]; });
  const rings = [mud(.56, .02), mud(.5, .05), mud(.43, .034)]; for (const k of range(2)) for (const i of range(18)) { const j = (i + 1) % 18; g.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i], k ? '#7d5233' : r.choice(['#966843', '#8d603c'])); }
  g.poly(rings[2], '#6f4629'); for (const [x, z, s] of [[-.7, .2, .13], [-.42, .42, .1], [-.55, .12, .06]] as const) { g.cyl([x, .034, z], [x, .038, z], s, '#855738', 11); g.cyl([x, .037, z], [x, .041, z], s * .6, '#6f4629', 10); }
  // post-and-rail fence with a gate in the front
  const posts = 11, ring = range(posts).map(i => { const a = Math.PI / 2 + (i + .5) / posts * TAU; return at(a, 1.34, 0); });
  const post = ([x, , z]: V3, h = .5) => { g.cyl([x, 0, z], [x, h, z], .052, HONEY2, 8, .047); g.ell(x, h, z, .05, .03, .05, HONEY3, 8, 4); };
  ring.forEach((p, i) => {
    post(p); const q = ring[(i + 1) % posts], gate = i === posts - 1, dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz), yaw = -Math.atan2(dz, dx);
    placed(g, (p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2, yaw, () => {
      if (!gate) { for (const [y, tone] of [[.12, HONEY], [.3, HONEY3]] as const) beam(g, [-l / 2 + .03, y + .045 + r.uniform(-.012, .012), 0], [l / 2 - .03, y + .045 + r.uniform(-.012, .012), 0], .095, .035, tone); return; }
      const w = l - .14; for (const y of [.1, .235, .37]) g.box(0, y, 0, w, .07, .03, HONEY3); for (const s of [-1, 1]) g.box(s * (w / 2 - .03), .07, .004, .06, .4, .04, HONEY); beam(g, [-w / 2 + .04, .1, .026], [w / 2 - .04, .43, .026], .055, .02, HONEY2);
      for (const y of [.13, .4]) g.box(-w / 2 - .02, y, .03, .12, .022, .012, P.metal); g.box(w / 2 + .02, .27, .03, .1, .022, .02, P.metal);
    });
  });
  // the shelter: four posts, boarded on three sides, deep straw, a clay roof falling to the back
  const X = .38, w = .56, Z0 = -1.18, Z1 = -.52, hi = .98, lo = .78;
  for (const sx of [-1, 1]) for (const [z, h] of [[Z0, lo], [Z1, hi]] as const) { const x = X + sx * w; foot(g, x, z, .15); g.box(x, .06, z, .095, h - .06, .095, HONEY2); }
  boards(g, r, X - w, X + w, .06, Z0, () => lo, ['#a8713f', '#9c6839', '#b27b48'], .12);
  for (const s of [-1, 1]) placed(g, X + s * w, 0, (Z0 + Z1) / 2, s * -Math.PI / 2, () => boards(g, r, -.33, .33, .06, -.02, () => .5, ['#a8713f', '#9c6839', '#b27b48'], .11));
  g.box(X, hi - .06, Z1, w * 2 + .16, .085, .1, HONEY); g.box(X, lo - .05, Z0, w * 2 + .16, .075, .09, HONEY);
  for (const s of [-1, 1]) { beam(g, [X + s * w, hi - .3, Z1], [X + s * (w - .24), hi - .04, Z1], .055, .06, HONEY3); g.cyl([X + s * w, lo, Z0 - .05], [X + s * w, hi, Z1 + .05], .035, HONEY, 6); }
  shingles(g, r, [X + w + .13, lo - .02, Z0 - .17], [X - w - .13, lo - .02, Z0 - .17], [X + w + .13, hi + .1, Z1 + .19], [X - w - .13, hi + .1, Z1 + .19], CLAY, { rows: 5, width: .15, thick: .04, deck: HONEY2 });
  ridgeCaps(g, [X - w - .15, hi + .1, Z1 + .19], [X + w + .15, hi + .1, Z1 + .19], .05, CLAY, .19);
  for (const s of [-1, 1]) g.cyl([X + s * (w + .15), hi + .1, Z1 + .19], [X + s * (w + .17), hi + .1, Z1 + .19], .062, HONEY, 10);
  straw(g, r, X, .03, -.84, .48, .28, .07);
  bale(g, r, X + .36, .03, -1.0, .3, .2, .2, .2);
  // trough of mash, a water barrel, bales and stones
  placed(g, .72, 0, .55, .22, () => { for (const s of [-1, 1]) { g.quad([-.36, .1, s * .07], [.36, .1, s * .07], [.38, .25, s * .15], [-.38, .25, s * .15], HONEY); g.quad([-.35, .12, s * .045], [.35, .12, s * .045], [.37, .25, s * .12], [-.37, .25, s * .12], HONEY2); g.box(0, .245, s * .137, .78, .022, .045, HONEY3); g.box(s * .37, .06, 0, .045, .2, .3, HONEY2); for (const z of [-.11, .11]) g.box(s * .3, 0, z, .055, .12, .055, HONEY2); } g.box(0, .09, 0, .72, .02, .15, HONEY2); g.box(0, .19, 0, .7, .012, .2, '#d8b46a'); for (const i of range(14)) g.ell(r.uniform(-.32, .32), .205, r.uniform(-.08, .08), .026, .014, .022, r.choice(['#a8c25a', '#ee8f3f', '#e7cd86']), 6, 3); });
  barrel(g, -.4, .02, -.98, .62); g.cyl([-.4, .325, -.98], [-.4, .33, -.98], .145, '#7cc0dc', 14);
  bale(g, r, -.78, .02, -.74, .34, .22, .24, .7);
  for (const [x, z, s] of [[-1.02, -.35, .07], [1.05, -.1, .06], [.15, 1.08, .055]] as const) boulder(g, r, [x, s * .5, z], [s * 1.2, s * .8, s], FIELD_STONE, 12);
  tufts(g, r, ring.filter((_, i) => i % 2 === 0).map(([x, , z]): [number, number] => [x * 1.05, z * 1.05]));
}

export function barnModel(g: Geo) {
  const r = new Rand(97), W = .84, Z0 = -.72, Z1 = .62, E = 1.0, KX = .58, KY = 1.45, H = 1.8, ZM = (Z0 + Z1) / 2;
  const top = (x: number) => { const a = Math.abs(x); return a > KX ? KY + (E - KY) * (a - KX) / (W - KX) : H + (KY - H) * a / KX; };
  // footing, then the red boards front and back with the loft opening left out
  g.box(0, 0, ZM, W * 2 + .1, .09, Z1 - Z0 + .1, '#b7ae9e');
  const loft = { w: .17, y0: 1.18, y1: 1.46 };
  boards(g, r, -W, W, .08, Z1, x => top(x) - .02, RED, .1, x => Math.abs(x) < loft.w ? [loft.y0, loft.y1] : null);
  placed(g, 0, 0, Z0, Math.PI, () => boards(g, r, -W, W, .08, 0, x => top(x) - .02, RED, .1));
  for (const s of [-1, 1]) placed(g, s * W, 0, ZM, s * Math.PI / 2, () => boards(g, r, -(Z1 - Z0) / 2, (Z1 - Z0) / 2, .08, 0, () => E, RED, .1));
  // white framing: posts, tie beam, barge boards, braces
  const f = Z1 + .035;
  for (const s of [-1, 1]) {
    g.box(s * (W - .02), .08, f, .11, E - .08, .07, TRIM); g.box(s * (W - .02), .08, Z0 - .03, .11, E - .08, .06, TRIM); g.box(s * .47, .08, f, .075, E - .1, .055, TRIM);
    beam(g, [s * (W + .03), E - .03, f], [s * (KX + .01), KY, f], .075, .07, TRIM); beam(g, [s * (KX + .01), KY - .01, f], [0, H - .01, f], .075, .07, TRIM);
    beam(g, [s * (W + .03), E - .03, Z0 - .03], [s * KX, KY, Z0 - .03], .075, .06, TRIM); beam(g, [s * KX, KY - .01, Z0 - .03], [0, H - .01, Z0 - .03], .075, .06, TRIM);
    g.box(s * .36, E + .03, f, .06, top(.36) - E - .06, .05, TRIM); beam(g, [s * (W - .1), E + .05, f], [s * .4, 1.34, f], .05, .045, TRIM2);
    // a small paned window either side of the doors
    casement(g, s * .645, .42, Z1 + .03, .14, .22, TRIM, [2, 2]);
  }
  g.box(0, E - .06, f + .004, W * 2 + .06, .09, .075, TRIM); g.box(0, E - .06, Z0 - .034, W * 2 + .06, .09, .06, TRIM);
  // double doors on strap hinges
  for (const s of [-1, 1]) {
    bracedLeaf(g, r, s * .215, .09, Z1 + .02, .42, .82, ['#c08a55', '#b67f4b', '#ca9560'], TRIM, s);
    for (const y of [.2, .74]) g.box(s * .37, y, Z1 + .08, .13, .026, .012, P.metal);
    g.cyl([s * .045, .5, Z1 + .075], [s * .045, .5, Z1 + .095], .02, P.metal, 8); g.tube(range(9).map((i): V3 => [s * .045 + Math.sin(i / 8 * 6.283) * .03, .47 + Math.cos(i / 8 * 6.283) * .03, Z1 + .1]), .006, P.metal2, 4);
  }
  // the hayloft: deep opening, hay to the sill, shutters thrown back, a hoist above
  g.box(0, loft.y0, Z1 - .2, loft.w * 2, loft.y1 - loft.y0, .02, '#4a2c20'); for (const s of [-1, 1]) g.quad([s * loft.w, loft.y0, Z1 + .02], [s * loft.w, loft.y0, Z1 - .2], [s * loft.w, loft.y1, Z1 - .2], [s * loft.w, loft.y1, Z1 + .02], '#5d3828');
  g.box(0, loft.y0 - .01, Z1 - .09, loft.w * 2, .02, .24, HONEY2); straw(g, r, 0, loft.y0 + .02, Z1 - .06, .15, .09, .11);
  for (const s of [-1, 1]) { g.box(s * (loft.w + .02), loft.y0 - .03, f, .045, loft.y1 - loft.y0 + .06, .06, TRIM); placed(g, s * (loft.w + .045), loft.y0, f + .03, s * -.42, () => { g.box(s * .075, 0, 0, .15, loft.y1 - loft.y0, .025, HONEY); for (const y of [.03, .21]) g.box(s * .075, y, .018, .15, .03, .015, HONEY3); }); }
  g.box(0, loft.y0 - .04, f + .01, loft.w * 2 + .13, .045, .085, TRIM); g.box(0, loft.y1 + .005, f, loft.w * 2 + .13, .045, .07, TRIM);
  g.box(0, H - .14, Z1 + .13, .06, .07, .36, HONEY2); g.cyl([-.025, H - .17, Z1 + .25], [.025, H - .17, Z1 + .25], .035, P.metal, 10); g.cyl([0, H - .19, Z1 + .25], [0, 1.4, Z1 + .25], .006, P.rope, 4); g.tube([[0, 1.4, Z1 + .25], [.02, 1.375, Z1 + .25], [.012, 1.35, Z1 + .25], [-.015, 1.355, Z1 + .25]], .007, P.metal, 4);
  // gambrel roof in two pitches a side, shingled to the ridge
  const a0 = Z0 - .12, a1 = Z1 + .15, ex = W + .09, ey = E - .07, kx = KX + .035, ky = KY + .025, up = H + .035;
  shingles(g, r, [-ex, ey, a0], [-ex, ey, a1], [-kx, ky, a0], [-kx, ky, a1], BROWN, { rows: 4, width: .15 }); shingles(g, r, [ex, ey, a1], [ex, ey, a0], [kx, ky, a1], [kx, ky, a0], BROWN, { rows: 4, width: .15 });
  shingles(g, r, [-kx - .03, ky - .01, a0], [-kx - .03, ky - .01, a1], [0, up, a0], [0, up, a1], BROWN, { rows: 4, width: .15 }); shingles(g, r, [kx + .03, ky - .01, a1], [kx + .03, ky - .01, a0], [0, up, a1], [0, up, a0], BROWN, { rows: 4, width: .15 });
  ridgeCaps(g, [0, up + .02, a0 - .01], [0, up + .02, a1 + .01], .045, BROWN, .17);
  // a cockerel on the weathervane
  const vz = -.32, vy = up + .05; g.cyl([0, vy - .03, vz], [0, vy + .2, vz], .008, P.metal, 5); g.ell(0, vy + .02, vz, .03, .03, .03, P.gold, 8, 5); for (const [dx, dz] of [[1, 0], [0, 1]]) g.cyl([-dx * .07, vy + .08, vz - dz * .07], [dx * .07, vy + .08, vz + dz * .07], .005, P.metal, 4);
  for (const z of [vz - .004, vz + .004]) { g.poly([[-.075, vy + .2, z], [.05, vy + .2, z], [.085, vy + .27, z], [.06, vy + .29, z], [.02, vy + .245, z], [-.04, vy + .25, z], [-.1, vy + .3, z]], '#e0ab45'); g.tri([.06, vy + .29, z], [.085, vy + .27, z], [.1, vy + .315, z], '#c8382f'); }
  // the two lean-tos on their own posts
  for (const s of [-1, 1]) {
    const x0 = s * (W + .02), x1 = s * 1.62, zf = .5, zb = -.66, yh = .93, yl = .7;
    for (const z of [zf, zb]) { foot(g, x1 - s * .06, z, .15); g.box(x1 - s * .06, .06, z, .09, yl - .1, .09, TRIM2); }
    g.box(x1 - s * .06, yl - .06, (zf + zb) / 2, .08, .07, zf - zb + .16, TRIM); beam(g, [x0, yh - .04, zf], [x1, yl - .02, zf], .075, .075, TRIM); beam(g, [x1 - s * .06, .45, zf], [x1 - s * .26, yl + .02, zf], .045, .05, TRIM);
    placed(g, 0, 0, zb, Math.PI, () => { const a = -x1, b = -x0; boards(g, r, Math.min(a, b), Math.max(a, b), .05, 0, x => yl - .02 + (yh - yl) * (Math.abs(x1) - Math.abs(x)) / (Math.abs(x1) - Math.abs(x0)), RED, .11); }); boards(g, r, Math.min(x0, x1), Math.max(x0, x1), .05, zb, () => yl - .06, ['#a56e42', '#98643a', '#af784a'], .12);
    if (s < 0) shingles(g, r, [x1 - .1, yl - .02, zb - .12], [x1 - .1, yl - .02, zf + .14], [x0, yh + .03, zb - .12], [x0, yh + .03, zf + .14], BROWN, { rows: 4, width: .15 });
    else shingles(g, r, [x1 + .1, yl - .02, zf + .14], [x1 + .1, yl - .02, zb - .12], [x0, yh + .03, zf + .14], [x0, yh + .03, zb - .12], BROWN, { rows: 4, width: .15 });
  }
  // left: a slatted manger heaped with hay
  const mx = -1.22; for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(mx + sx * .28, 0, -.08 + sz * .42, .06, .42, .06, HONEY2);
  for (const y of [.12, .36]) { for (const s of [-1, 1]) { g.box(mx, y, -.08 + s * .42, .6, .055, .035, HONEY); g.box(mx + s * .28, y, -.08, .035, .055, .86, HONEY); } }
  for (const i of range(6)) g.box(mx - .23 + i * .092, .15, .345, .03, .23, .02, HONEY3); g.box(mx, .14, -.08, .54, .02, .82, HONEY2); straw(g, r, mx, .3, -.08, .27, .4, .19);
  // right: the milking corner, with churns, a stool, a bucket and a shelf of cans
  g.box(1.2, .3, -.46, .56, .035, .24, HONEY); for (const x of [.97, 1.43]) g.box(x, 0, -.46, .05, .3, .2, HONEY2); churn(g, 1.08, .335, -.46, .62); churn(g, 1.3, .335, -.46, .62);
  churn(g, 1.36, 0, .16, 1.05); churn(g, 1.13, 0, .02, .95); g.cyl([1.08, .15, .32], [1.08, .18, .32], .1, HONEY3, 12); for (const i of range(3)) { const a = i * 2.094; g.cyl([1.08 + Math.cos(a) * .06, .15, .32 + Math.sin(a) * .06], [1.08 + Math.cos(a) * .085, 0, .32 + Math.sin(a) * .085], .014, HONEY2, 5); }
  g.lathe(1.32, 0, .4, [[.06, 0], [.08, .12], [.085, .125], [.07, .1]], P.tin2, 12); g.cyl([1.32, .09, .4], [1.32, .1, .4], .072, '#fffaf0', 12); g.tube(range(7).map((i): V3 => [1.32 + Math.cos(i / 6 * Math.PI) * .08, .125 + Math.sin(i / 6 * Math.PI) * .06, .4]), .005, P.metal, 4);
  tufts(g, r, [[-1.66, .62], [-1.0, .72], [1.0, .74], [1.66, .6], [-1.6, -.75], [.7, -.84]]);
}
