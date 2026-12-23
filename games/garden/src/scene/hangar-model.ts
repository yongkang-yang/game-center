// The airliner's hangar: a vaulted hall on orange timber walls, open at both ends so the plane can be seen from the
// garden, with a workshop lean-to on its west side. Drawn round the middle of its floor; north (-z) faces the taxiway.
import { Geo, P, Rand, barrel, lantern, linspace, range, type V3 } from './artisan';
import { doorHeight, HANGAR, HANGAR_APRON, vaultHeight } from '../airport-hangar';
import { hedge, railFence } from './island-borders';
import { boulder, FIELD_STONE } from './island-mesh';
import { flowerClump, leafyBush, pottedPlant, topiary } from './planting';
import { crate, CUT_STONE, placed } from './yard-kit';

const W = HANGAR.halfWidth, D = HANGAR.halfDepth, WALL = HANGAR.wall, DOOR = HANGAR.door;
const ORANGE = ['#cf7f4f', '#d98a5a', '#c57548', '#dd9464'], TRIM = '#f1e2c2', STEEL = '#5b6470', ROOF = ['#7f8f9c', '#8593a0', '#7b8b98', '#8a98a4'], GLASS = '#8ec3cf', GLASS2 = '#a9d5dc', PAVING = '#b6baa5', TAR = '#85928a';
const arc = (a: number, out: number, z: number): V3 => [Math.cos(a) * (W + out), WALL + Math.sin(a) * (HANGAR.rise + out), z];

/** A flat face looking along z (`s` = 1 or -1): the contact shading needs the right side out. Points run anticlockwise seen from +z. */
const facing = (g: Geo, s: number, a: V3, b: V3, c: V3, d: V3, color: string) => s > 0 ? g.quad(a, b, c, d, color) : g.quad(d, c, b, a, color);

export interface HangarParts {
  /** Weathered outside, sheltered inside, and the panes that light up after dark. */
  outside: Geo; inside: Geo; panes: Geo;
  /** Gables and verges: they take no cast shadow, which the thin overhang would draw as ragged steps. */
  gables: Geo;
}

/** The vault: standing-seam sheets over a pale lining, with two rows of roof lights. */
function roof(p: HangarParts, detailed: boolean) {
  const { outside: g, inside, panes, gables } = p, n = detailed ? 18 : 10, bays = detailed ? 7 : 1, z0 = -D - .14, z1 = D + .14, r = new Rand(41);
  const lights = detailed ? [4, 13] : [];
  for (const b of range(bays)) {
    const a0 = z0 + (z1 - z0) * b / bays, a1 = z0 + (z1 - z0) * (b + 1) / bays;
    for (const k of range(n)) {
      const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n;
      if (lights.includes(k) && b % 2 === 1) {
        // a roof light: frame, glass, and the pane that glows
        g.quad(arc(t0, .1, a0), arc(t1, .1, a0), arc(t1, .1, a1), arc(t0, .1, a1), TRIM);
        const m = (t1 - t0) * .13, e = .07; for (const [q, geo, color] of [[.112, g, b % 4 === 1 ? GLASS : GLASS2], [.118, panes, P.window]] as const) geo.quad(arc(t0 + m, q, a0 + e), arc(t1 - m, q, a0 + e), arc(t1 - m, q, a1 - e), arc(t0 + m, q, a1 - e), color);
      } else g.quad(arc(t0, .08, a0), arc(t1, .08, a0), arc(t1, .08, a1), arc(t0, .08, a1), detailed ? r.choice(ROOF) : ROOF[k % 2]);
      if (detailed) inside.quad(arc(t0, .03, a0), arc(t0, .03, a1), arc(t1, .03, a1), arc(t1, .03, a0), lights.includes(k) && b % 2 === 1 ? '#d4ecee' : k % 2 ? '#e2d3b2' : '#eadcbd');
    }
    if (detailed && b) for (const k of range(n)) { const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n; for (const s of [-1, 1]) g.quad(arc(t0, .08, a0 + s * .025), arc(t1, .08, a0 + s * .025), arc(t1, .13, a0), arc(t0, .13, a0), '#67767f'); }
  }
  // pale verges on both ends, eaves gutters
  for (const s of [-1, 1]) for (const k of range(n)) {
    const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n, z = s * (D + .14), q = s * (D + .2);
    facing(gables, s, arc(t0, .15, q), arc(t1, .15, q), arc(t1, -.03, q), arc(t0, -.03, q), TRIM); facing(g, s, arc(t0, .15, z - s * .07), arc(t1, .15, z - s * .07), arc(t1, .15, q), arc(t0, .15, q), '#e4d2ab');
    if (detailed) facing(gables, -s, arc(t0, -.03, z - s * .02), arc(t1, -.03, z - s * .02), arc(t1, -.03, q), arc(t0, -.03, q), '#d9c69e');
  }
  for (const s of [-1, 1]) g.box(s * (W + .1), WALL - .06, 0, .12, .09, D * 2 + .34, STEEL);
  if (!detailed) return;
  // ridge vents
  for (const z of [-1.55, 0, 1.55]) {
    const y = WALL + HANGAR.rise + .06; g.box(0, y, z, .34, .14, .62, '#c9d1d3'); for (const k of range(3)) g.box(0, y + .03 + k * .035, z, .36, .012, .5, STEEL);
    for (const s of [-1, 1]) g.quad([s * .26, y + .13, z - .37], [0, y + .24, z - .37], [0, y + .24, z + .37], [s * .26, y + .13, z + .37], s < 0 ? ROOF[0] : ROOF[1]);
    for (const e of [-1, 1]) g.tri([-.26, y + .13, z + e * .37], [.26, y + .13, z + e * .37], [0, y + .24, z + e * .37], TRIM);
  }
}

/** One end: jambs and a planked gable round the opening, sliding leaves parked on their outriggers. */
function end(p: HangarParts, s: number, detailed: boolean) {
  const { outside: g, panes } = p, z = s * D, r = new Rand(60 + s), f = z + s * .012;
  // planks from the opening up to the vault
  const xs = linspace(-W, W, detailed ? 39 : 13);
  xs.slice(1).forEach((x1, i) => {
    const x0 = xs[i], mid = (x0 + x1) / 2, low = doorHeight(mid), top = (x: number) => vaultHeight(x) + .02;
    const base = (x: number) => low ? Math.max(low, doorHeight(x)) : 0, color = low ? (i % 2 ? '#f0dfba' : '#f6e9cb') : r.choice(ORANGE);
    for (const [q, look] of detailed ? [[f, s], [z - s * .07, -s]] : [[f, s]]) facing(p.gables, look, [x0, base(x0), q], [x1, base(x1), q], [x1, top(x1), q], [x0, top(x0), q], color);
  });
  // the frame of the opening
  const frame: V3[] = [[-DOOR.half, 0, f], [-DOOR.half, DOOR.side, f], [-DOOR.flat, DOOR.top, f], [DOOR.flat, DOOR.top, f], [DOOR.half, DOOR.side, f], [DOOR.half, 0, f]];
  frame.slice(1).forEach((b, i) => g.cyl(frame[i], b, .055, STEEL, 4));
  if (!detailed) { for (const e of [-1, 1]) g.box(e * 3.05, .06, z + s * .12, 1.3, 1.6, .06, P.woodlight); return; }
  // a winged badge over the opening
  const y = DOOR.top + .33, b = z + s * .03;
  g.cyl([0, y, b - s * .02], [0, y, b + s * .03], .19, TRIM, 14); g.cyl([0, y, b + s * .03], [0, y, b + s * .045], .15, '#d8693f', 14);
  for (const k of range(5)) { const a = k / 5 * 6.2832 + 1.571; g.ell(Math.cos(a) * .065, y + Math.sin(a) * .065, b + s * .05, .045, .045, .014, '#fff3d7', 7, 3); } g.ell(0, y, b + s * .06, .035, .035, .014, P.gold, 6, 3);
  for (const e of [-1, 1]) for (const k of range(3)) g.poly([[e * .2, y + .07 - k * .06, b], [e * (.62 - k * .11), y + .13 - k * .075, b], [e * (.56 - k * .11), y + .075 - k * .075, b], [e * .2, y + .02 - k * .06, b]], k % 2 ? '#dfe5e6' : '#c4cfd2');
  // the leaves roll on tracks let into the floor; the guides above stop at the jambs, so the tail passes freely
  for (const q of [.1, .19]) { g.box(0, 0, z + s * q, 7.4, .01, .03, STEEL); for (const e of [-1, 1]) g.box(e * 3.06, 1.78, z + s * q, 1.5, .08, .05, STEEL); }
  for (const e of [-1, 1]) {
    const px = e * 3.74; g.box(px, 0, z + s * .15, .1, 1.9, .16, STEEL); g.box(px, 0, z + s * .15, .24, .08, .28, CUT_STONE[1]); g.cyl([px, 1.7, z + s * .1], [e * W, 2.02, z - s * .3], .03, STEEL, 5); g.cyl([px, .9, z + s * .06], [e * (W + .06), .06, z - s * .75], .03, STEEL, 5);
    for (const [i, x0] of [2.42, 2.7].entries()) {
      const q = z + s * (.1 + i * .09), x = e * (x0 + .48), w = .96, h = 1.72, face = q + s * .024;
      g.box(x, .04, q, w, h, .045, ORANGE[i]);
      if (!i) { g.box(e * 2.45, .04, q + s * .03, .06, h, .02, TRIM); continue; }
      for (const k of range(5)) g.box(x - .39 + k * .195, .1, face, .012, h - .12, .008, '#b0673e');
      for (const yy of [.04, .84, h - .06]) g.box(x, yy, face + s * .006, w, .1, .025, TRIM); for (const o of [-1, 1]) g.box(x + o * (w / 2 - .045), .04, face + s * .006, .09, h, .025, TRIM);
      g.cyl([x - .4, .14, face + s * .012], [x + .4, .85, face + s * .012], .03, TRIM, 4); g.cyl([x + .4, .14, face + s * .012], [x - .4, .85, face + s * .012], .03, TRIM, 4);
      for (const o of [-1, 1]) { g.box(x + o * .2, 1.02, face, .3, .5, .016, STEEL); g.box(x + o * .2, 1.05, face + s * .008, .25, .44, .016, o < 0 ? GLASS : GLASS2); panes.box(x + o * .2, 1.05, face + s * .012, .25, .44, .016, P.window); }
      for (const o of [-1, 1]) g.cyl([x + o * .3, 1.74, q], [x + o * .3, 1.84, q], .035, P.metal2, 8); g.cyl([x - e * .4, .82, face + s * .03], [x - e * .4, 1.0, face + s * .03], .016, P.metal2, 5);
    }
    // striped bollards guard the opening
    const cx = e * 2.42, cz = z + s * .42; for (const k of range(4)) g.cyl([cx, k * .1, cz], [cx, k * .1 + .1, cz], .055, k % 2 ? '#fff0d0' : '#d8693f', 8); g.ell(cx, .4, cz, .055, .04, .055, '#d8693f', 8, 4);
  }
}

/** Long walls: a stone footing, timber between steel buttresses, windows. */
function side(p: HangarParts, e: number, detailed: boolean) {
  const { outside: g, inside, panes } = p, r = new Rand(80 + e), bays = 5, step = D * 2 / bays, x = e * W;
  if (!detailed) { g.box(x, 0, 0, .1, WALL + .1, D * 2, ORANGE[1]); g.box(x, 0, 0, .16, .24, D * 2, CUT_STONE[0]); return; }
  for (const k of range(16)) g.box(x, 0, -D + D * 2 * (k + .5) / 16, .17 + r.uniform(0, .03), .24 + r.uniform(-.02, .02), D * 2 / 16 - .015, r.choice(CUT_STONE));
  for (const k of range(28)) g.box(x, .2, -D + D * 2 * (k + .5) / 28, .07, WALL - .12, D * 2 / 28 - .006, r.choice(ORANGE));
  inside.box(e * (W - .05), 0, 0, .03, WALL + .06, D * 2 - .1, '#d9b98d');
  for (const k of range(bays + 1)) { const z = -D + step * k + (k ? k === bays ? -.07 : 0 : .07); g.box(x + e * .08, 0, z, .12, WALL + .05, .11, STEEL); g.cyl([x + e * .26, .02, z], [x + e * .12, .85, z], .035, STEEL, 5); g.box(x + e * .26, 0, z, .16, .07, .16, CUT_STONE[1]); }
  for (const k of range(bays)) {
    if (e < 0 && k > 1) continue; // the lean-to stands here
    const z = -D + step * (k + .5), q = x + e * .045; g.box(q, .44, z, .05, .52, .74, TRIM); g.box(q + e * .02, .5, z, .03, .4, .62, GLASS); panes.box(q + e * .026, .5, z, .03, .4, .62, P.window);
    for (const o of [-.1, .1]) g.box(q + e * .036, .5, z + o, .03, .4, .022, TRIM); g.box(q + e * .036, .69, z, .03, .022, .62, TRIM); g.box(q + e * .04, .4, z, .1, .04, .82, '#e4d2ab');
  }
}

/** Trusses, floor markings, benches and stores. Nothing stands where the wings or the tail pass. */
function interior(p: HangarParts) {
  const g = p.inside, r = new Rand(97);
  for (const z of [-2.35, -1.2, 0, 1.2, 2.35]) {
    const pts = range(13).map(k => arc(Math.PI * k / 12, -.06, z)); g.tube(pts, .038, '#b98a58', 5);
    for (const e of [-1, 1]) { g.box(e * (W - .1), 0, z, .09, WALL + .1, .1, '#a5714a'); }
    g.cyl([-1.05, 2.92, z], [1.05, 2.92, z], .024, '#a5714a', 5); for (const x of [-.5, .5]) g.cyl([x, 2.92, z], [x * 1.3, 3.12, z], .018, '#a5714a', 4);
  }
  for (const [x, z] of [[-1.3, -1.2], [1.3, -1.2], [-1.3, 1.2], [1.3, 1.2]] as const) { g.cyl([x, 2.44, z], [x, 2.86, z], .01, STEEL, 4); g.cone(x, 2.36, z, .15, .11, '#3f7f71', 9, .03); g.ell(x, 2.35, z, .07, .05, .07, P.window2, 7, 4); }
  // floor: swept concrete, a yellow lead-in line, a red walkway edge
  const floor = '#c7c3b2'; for (const i of range(4)) for (const j of range(4)) g.box((i - 1.5) * W / 2 * .985, .004, (j - 1.5) * D / 2, W / 2 * .97, .012, D / 2 - .018, (i + j) % 2 ? floor : '#cfcbbb');
  g.box(0, .017, 0, .06, .006, D * 2, '#e9bc4a'); for (const e of [-1, 1]) { g.box(e * 2.22, .017, 0, .035, .006, D * 2 - .3, '#c9563a'); }
  for (const e of [-1, 1]) g.box(e * .74, .017, .72, .3, .05, .08, '#e9bc4a'); // chocks' line
  // west wall: a bench with a vice, tool board, red tool chest
  g.box(-2.52, .42, 1.55, .4, .05, 1.5, '#a5714a'); for (const z of [.86, 1.55, 2.24]) for (const x of [-2.66, -2.38]) g.box(x, .02, z, .05, .4, .05, P.wood); g.box(-2.52, .14, 1.55, .36, .03, 1.42, P.woodlight);
  g.box(-2.44, .47, 1.0, .1, .1, .12, P.metal); g.box(-2.36, .5, 1.0, .05, .07, .14, P.metal2); g.box(-2.56, .47, 1.7, .16, .1, .26, '#4d8f86'); g.box(-2.5, .47, 2.05, .22, .03, .16, '#e4d2ab');
  g.box(-2.76, .6, 1.55, .03, .42, 1.3, '#4f7f82'); for (const k of range(6)) { const z = 1.05 + k * .2; g.box(-2.735, .74, z, .02, .2, .03, k % 2 ? P.metal2 : P.woodlight); g.box(-2.73, .9, z, .024, .05, .1, k % 2 ? P.metal2 : '#c9563a'); }
  g.box(-2.52, .06, -1.55, .3, .44, .5, '#c9563a'); for (const k of range(4)) g.box(-2.36, .12 + k * .095, -1.55, .012, .075, .44, '#d96a4c'); for (const z of [-1.74, -1.36]) g.cyl([-2.52, .02, z], [-2.52, .07, z], .04, STEEL, 7);
  // east wall: shelves of stores and a spare propeller
  for (const y of [.02, .36, .7]) g.box(2.58, y, 1.5, .3, .03, 1.5, P.woodlight); for (const z of [.77, 1.5, 2.23]) g.box(2.7, 0, z, .05, .95, .04, STEEL);
  for (const [y, z, w, h, c] of [[.05, .98, .3, .22, P.woodmid], [.05, 1.34, .24, .17, '#d9aa70'], [.05, 1.95, .34, .24, P.wood], [.39, 1.05, .22, .2, '#4d8f86'], [.39, 1.72, .3, .16, '#e4b34c'], [.39, 2.05, .2, .22, '#c9563a'], [.73, 1.0, .3, .14, '#d9aa70'], [.73, 1.6, .24, .2, '#8fa6ad'], [.73, 1.98, .3, .13, P.woodmid]] as const) g.box(2.57, y, z, .22, h, w, c);
  const hub: V3 = [2.74, .86, -1.6]; for (const k of range(3)) { const a = k / 3 * 6.2832 + .5; g.cyl(hub, [2.72, .86 + Math.sin(a) * .42, -1.6 + Math.cos(a) * .42], .035, '#e4b34c', 5, .055); } g.cyl([2.78, .86, -1.6], [2.66, .86, -1.6], .07, '#c9563a', 9);
  for (const [x, z] of [[2.5, -2.2], [2.52, -.5]] as const) crate(g, x, .02, z, .34, r.uniform(-.1, .1));
}

/** Workshop lean-to with its own door, stove pipe and flower box. */
function leanTo(p: HangarParts) {
  const { outside: g, panes } = p, r = new Rand(113), x0 = -W - .05, x1 = -W - 1.2, z0 = -.45, z1 = 2.45, h = .92;
  for (const k of range(9)) g.box(x1, 0, z0 + (z1 - z0) * (k + .5) / 9, .15, .2, (z1 - z0) / 9 - .012, r.choice(CUT_STONE));
  for (const k of range(16)) g.box(x1, .17, z0 + (z1 - z0) * (k + .5) / 16, .07, h - .17, (z1 - z0) / 16 - .006, k % 2 ? '#f0dfba' : '#f6e9cb');
  for (const z of [z0, z1]) for (const k of range(7)) { const a = x1 + (x0 - x1) * k / 7, b = x1 + (x0 - x1) * (k + 1) / 7, up = (x: number) => h + .3 * (x - x1) / (x0 - x1); facing(g, z === z1 ? 1 : -1, [a, 0, z], [b, 0, z], [b, up(b), z], [a, up(a), z], k % 2 ? '#f0dfba' : '#f6e9cb'); }
  for (const z of [z0, z1]) g.box(x1, 0, z, .11, h + .02, .11, ORANGE[2]);
  // roof in lapped courses
  for (const c of range(4)) for (const k of range(9)) {
    const t0 = c / 4, t1 = (c + 1) / 4 + .05, a0 = z0 - .12 + (z1 - z0 + .24) * k / 9, a1 = z0 - .12 + (z1 - z0 + .24) * (k + 1) / 9 - .008, xx = (t: number) => x1 - .2 + (x0 - x1 + .22) * t, y = (t: number) => h - .03 + .36 * t, q = r.choice(ROOF);
    g.quad([xx(t0), y(t0) + .05, a0], [xx(t0), y(t0) + .05, a1], [xx(t1), y(t1) + .02, a1], [xx(t1), y(t1) + .02, a0], q); g.quad([xx(t0), y(t0) + .015, a0], [xx(t0), y(t0) + .015, a1], [xx(t0), y(t0) + .05, a1], [xx(t0), y(t0) + .05, a0], '#6a7983');
  }
  g.quad([x1 - .2, h - .03, z0 - .12], [x1 - .2, h - .03, z1 + .12], [x0, h + .32, z1 + .12], [x0, h + .32, z0 - .12], P.woodmid);
  // door on the west side, two windows, a flower box
  const q = x1 - .05; g.box(q, .02, .1, .05, .8, .5, TRIM); g.box(q - .015, .02, .1, .05, .74, .4, '#4d8f86'); for (const o of [-.1, .1]) g.box(q - .03, .06, .1 + o, .03, .34, .15, '#5f9f95'); g.box(q - .03, .48, .1, .03, .2, .28, GLASS); panes.box(q - .036, .48, .1, .03, .2, .28, P.window); g.ell(q - .06, .4, .25, .02, .02, .02, P.gold, 6, 4); g.box(q - .1, 0, .1, .3, .05, .56, CUT_STONE[1]);
  for (const z of [.95, 1.85]) { g.box(q, .36, z, .05, .44, .6, TRIM); g.box(q - .015, .41, z, .05, .34, .5, GLASS2); panes.box(q - .021, .41, z, .05, .34, .5, P.window); g.box(q - .03, .41, z, .05, .34, .02, TRIM); g.box(q - .03, .57, z, .05, .02, .5, TRIM); g.box(q - .08, .27, z, .14, .1, .6, P.woodmid); for (const k of range(4)) flowerClump(g, r, q - .08, z - .21 + k * .14, .35, .42, ['#f28fae', '#fffaf0'][k % 2], 'daisy'); }
  g.cyl([x1 + .45, 1.0, 1.4], [x1 + .45, 1.62, 1.4], .055, STEEL, 8); g.cone(x1 + .45, 1.64, 1.4, .1, .08, STEEL, 8); for (const y of [1.2, 1.45]) g.cyl([x1 + .45, y, 1.4], [x1 + .45, y + .03, 1.4], .065, P.metal2, 8);
}

/** What stands round the hall: paving, drums, a planted edge and the lamps. */
function grounds(g: Geo) {
  const r = new Rand(131), ax = HANGAR_APRON.x - HANGAR.x, az = HANGAR_APRON.z - HANGAR.z;
  g.box(ax, -.2, az, HANGAR_APRON.width, .19, HANGAR_APRON.depth, PAVING); g.box(ax, -.02, az, HANGAR_APRON.width - .3, .016, HANGAR_APRON.depth, TAR);
  g.box(0, -.2, 0, W * 2 + .3, .2, D * 2 + .2, PAVING); g.box(0, -.2, D + .55, 5.4, .19, 1.0, PAVING);
  g.box(0, -.003, az, .06, .008, HANGAR_APRON.depth, '#e9bc4a'); for (const k of range(9)) g.box(-2.3 + k * .575, -.003, -D - .1, .3, .008, .07, '#f2e9d3');
  // the tug's bay
  for (const z of [-.36, .36]) g.box(4.35, -.003, 4.7 - HANGAR.z + z, 1.15, .008, .04, '#f2e9d3'); g.box(4.92, -.003, 4.7 - HANGAR.z, .04, .008, .76, '#f2e9d3');
  // east side: fuel drums on a rack, a steel cylinder cage, fire buckets
  placed(g, 3.75, 0, 1.1, 0, () => {
    g.box(0, -.12, 0, .9, .13, 1.9, CUT_STONE[0]);
    for (const [x, z] of [[-.2, -.65], [.2, -.6], [-.18, -.2]] as const) { g.cyl([x, .01, z], [x, .47, z], .16, z < -.5 ? '#4d8f86' : '#d8693f', 12); for (const y of [.15, .31]) g.cyl([x, y, z], [x, y + .025, z], .168, TRIM, 12); g.cyl([x, .47, z], [x, .478, z], .14, STEEL, 12); }
    for (const x of [-.3, .3]) for (const z of [.2, .75]) g.box(x, 0, z, .04, .75, .04, STEEL); for (const y of [.35, .72]) { for (const z of [.2, .75]) g.box(0, y, z, .62, .03, .025, STEEL); for (const x of [-.3, .3]) g.box(x, y, .475, .025, .03, .55, STEEL); }
    for (const [x, z, c] of [[-.14, .36, '#7fa9c9'], [.13, .36, '#7fa9c9'], [0, .6, '#e4b34c']] as const) { g.cyl([x, .02, z], [x, .56, z], .095, c, 10); g.ell(x, .56, z, .095, .07, .095, c, 10, 4); g.cyl([x, .6, z], [x, .7, z], .03, P.metal2, 6); }
  });
  for (const [x, z, s] of [[3.45, -1.35, .75], [3.72, -1.05, .7]] as const) barrel(g, x, -.13, z, s);
  crate(g, 3.5, -.14, -.65, .36, .25);
  // west of the lean-to: a bench by the door
  for (const z of [-1.3, -.8]) g.box(-3.55, -.13, z, .3, .28, .06, P.wood); for (const k of range(3)) g.box(-3.45 - k * .1, .15, -1.05, .085, .035, .72, k % 2 ? P.woodlight : P.woodmid);
  pottedPlant(g, r, -4.35, -.13, -.4, .62, true); pottedPlant(g, r, -4.35, -.13, .62, .5);
  // planting along the outer lawn, low enough to keep the doors in view
  hedge(g, r, [-5.0, -1.9], [-5.0, 2.2], .24, .22); hedge(g, r, [5.0, -1.9], [5.0, 2.6], .24, .22);
  for (const x of [-3.15, 3.15]) { topiary(g, r, x, -.13, D + .8, .36, true); }
  for (const [x, z, c] of [[-3.7, 3.35, '#f28fae'], [-4.3, 3.0, '#fffaf0'], [3.75, 3.35, '#a98adb'], [4.35, 3.0, '#fffaf0'], [-4.6, 2.55, '#f28fae'], [4.6, 3.45, '#ffd257'], [-3.35, 3.8, '#ffd257'], [3.3, 3.8, '#f28fae']] as const) flowerClump(g, r, x, z, -.13, .95, c);
  leafyBush(g, r, [-4.35, .0, 3.45], [.3, .24, .28]); leafyBush(g, r, [4.4, .02, 2.95], [.32, .26, .3]);
  for (const [x, z, s] of [[-4.75, -2.4, .16], [4.85, 3.35, .17], [-2.9, 3.95, .14]] as const) boulder(g, r, [x, -.1, z], [s, s * .8, s], FIELD_STONE, 11);
  railFence(g, r, [[-2.4, 3.98], [-1.6, 4.12], [-.8, 4.18], [0, 4.2], [.8, 4.18], [1.6, 4.12], [2.4, 3.98]], .34);
  for (const x of [-4.55, 4.55]) lantern(g, x, -2.95, -.03, .95);
}

/** Everything round the middle of the floor. Without `detailed` only the outline is drawn, for the far view. */
export function hangarModel(detailed: boolean): HangarParts {
  const p = { outside: new Geo(), inside: new Geo(), panes: new Geo(), gables: new Geo() };
  roof(p, detailed); for (const s of [-1, 1]) { end(p, s, detailed); side(p, s, detailed); }
  if (detailed) { interior(p); leanTo(p); grounds(p.outside); }
  return p;
}

/** The little tow tractor, facing +z, wheels on the ground, with its bar reaching back over the tow. */
export function tugModel(): Geo {
  const g = new Geo(), YELLOW = '#e9b44c', DARK = '#3a4246';
  g.box(0, .1, 0, .4, .13, .8, YELLOW); g.box(0, .23, .2, .36, .1, .36, '#f2c566'); g.box(0, .33, .2, .3, .015, .28, '#d99d38'); g.box(0, .11, .405, .42, .08, .03, DARK); g.box(0, .11, -.405, .42, .08, .03, DARK);
  for (const x of [-.13, .13]) g.cyl([x, .25, .375], [x, .25, .395], .035, P.window2, 8);
  g.box(0, .23, -.16, .26, .06, .2, DARK); g.box(0, .29, -.27, .26, .15, .045, DARK); g.cyl([0, .26, .06], [0, .39, -.01], .012, DARK, 5); g.cyl([0, .385, -.015], [0, .4, -.005], .06, DARK, 10);
  g.cyl([.15, .23, -.34], [.15, .62, -.34], .01, STEEL, 4); g.ell(.15, .63, -.34, .03, .035, .03, '#ff9d4d', 7, 4);
  for (const x of [-.2, .2]) for (const z of [-.24, .25]) { g.cyl([x - .035, .095, z], [x + .035, .095, z], .095, DARK, 12); g.cyl([x + Math.sign(x) * .036, .095, z], [x + Math.sign(x) * .042, .095, z], .05, TRIM, 8); }
  g.cyl([0, .14, -.4], [0, .13, -.78], .018, '#c9563a', 5); g.cyl([-.1, .13, -.78], [.1, .13, -.78], .018, '#c9563a', 5);
  return g;
}
