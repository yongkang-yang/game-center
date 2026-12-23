// Joinery for the small timber buildings: boarded walls, shingled slopes, framed doors and windows. Every part is a
// clean solid in one tone, so edges stay crisp close up. Drawn in the caller's local frame, fronts facing +z.
import { Geo, P, Rand, range, type V3 } from './artisan';
import { mixHex } from './island-mesh';

const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const plus = (a: V3, n: V3, d: number): V3 => [a[0] + n[0] * d, a[1] + n[1] * d, a[2] + n[2] * d];
const side = (a: V3, b: V3, c: V3): V3 => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};

/** A squared timber from a to b, `w` wide in the plane of the wall and `t` thick across it (z). */
export function beam(g: Geo, a: V3, b: V3, w: number, t: number, color: string) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = -(b[1] - a[1]) / l * w / 2, py = (b[0] - a[0]) / l * w / 2, h = t / 2;
  const at = (p: V3, s: number, d: number): V3 => [p[0] + px * s, p[1] + py * s, p[2] + d * h];
  const c = [at(a, -1, 1), at(b, -1, 1), at(b, 1, 1), at(a, 1, 1), at(a, -1, -1), at(b, -1, -1), at(b, 1, -1), at(a, 1, -1)];
  for (const [i, j, k, m] of [[0, 1, 2, 3], [5, 4, 7, 6], [3, 2, 6, 7], [4, 5, 1, 0], [1, 5, 6, 2], [4, 0, 3, 7]]) g.quad(c[i], c[j], c[k], c[m], color);
}

/** Upright boards side by side from x0 to x1 in the plane z, each cut to the line `top(x)`; `skip` leaves an opening. */
export function boards(g: Geo, r: Rand, x0: number, x1: number, y0: number, z: number, top: (x: number) => number, tones: readonly string[], width = .13, skip?: (x: number) => [number, number] | null) {
  const n = Math.max(2, Math.round((x1 - x0) / width)), w = (x1 - x0) / n, gap = w * .045, dark = mixHex(tones[0], '#2c1a14', .55);
  const piece = (a: number, b: number, lo: number, ha: number, hb: number, d: number, color: string) => {
    if (Math.max(ha, hb) - lo < .01) return;
    g.quad([a, lo, z + d], [b, lo, z + d], [b, hb, z + d], [a, ha, z + d], color);
    g.quad([a, lo, z], [a, lo, z + d], [a, ha, z + d], [a, ha, z], dark); g.quad([b, lo, z + d], [b, lo, z], [b, hb, z], [b, hb, z + d], dark);
  };
  for (const i of range(n)) {
    const a = x0 + i * w, b = a + w, mid = (a + b) / 2, hole = skip?.(mid), d = .022 + r.uniform(0, .008), tone = r.choice(tones), ridge = top(mid) > Math.max(top(a), top(b)) + .004;
    const spans: [number, number | null][] = hole ? [[y0, hole[0]], [hole[1], null]] : [[y0, null]];
    for (const [lo, hi] of spans) {
      piece(a, b, lo, hi ?? top(a), hi ?? top(b), 0, dark);
      piece(a + gap, b - gap, lo, hi ?? top(a + gap), hi ?? top(b - gap), d, tone);
      if (ridge && hi === null) g.tri([a + gap, top(a + gap), z + d], [b - gap, top(b - gap), z + d], [mid, top(mid), z + d], tone);
    }
  }
}

/**
 * A slope of lapped shingles. e0-e1 is the eave and t0-t1 the upper edge, listed so that the slope faces outward
 * counter-clockwise (e0, e1, t1, t0). Each shingle is a slab with its own butt end; courses break joint.
 */
export function shingles(g: Geo, r: Rand, e0: V3, e1: V3, t0: V3, t1: V3, tones: readonly string[], o: { rows?: number; width?: number; thick?: number; deck?: string } = {}) {
  const run = Math.hypot(t0[0] - e0[0], t0[1] - e0[1], t0[2] - e0[2]), wide = Math.hypot(e1[0] - e0[0], e1[1] - e0[1], e1[2] - e0[2]);
  const rows = o.rows ?? Math.max(2, Math.round(run / .17)), cols = Math.max(2, Math.round(wide / (o.width ?? .17))), thick = o.thick ?? .035, n = side(e0, e1, t1), deck = o.deck ?? P.wooddark;
  const on = (u: number, v: number, d: number): V3 => plus(lerp(lerp(e0, e1, u), lerp(t0, t1, u), v), n, d);
  // the deck the shingles lie on, with its underside and edges
  const c = [0, 1].flatMap(d => [on(0, 0, -d * .035), on(1, 0, -d * .035), on(1, 1, -d * .035), on(0, 1, -d * .035)]);
  for (const [i, j, k, m] of [[7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [3, 7, 4, 0]]) g.quad(c[i], c[j], c[k], c[m], deck);
  for (const k of range(rows)) for (const i of range(cols + (k % 2))) {
    const u0 = Math.max(0, (i - (k % 2 ? .5 : 0)) / cols), u1 = Math.min(1, (i + 1 - (k % 2 ? .5 : 0)) / cols); if (u1 - u0 < .12 / cols) continue;
    const v0 = (k - (k ? r.uniform(0, .1) : .12)) / rows, v1 = Math.min(1, (k + 1.12) / rows), gap = .018 / cols * 2, lift = thick + r.uniform(0, .009), tone = r.choice(tones), a = u0 + gap, b = u1 - gap;
    const A = on(a, v0, lift), B = on(b, v0, lift), C = on(b, v1, .008), D = on(a, v1, .008), A0 = on(a, v0, .002), B0 = on(b, v0, .002);
    g.quad(A, B, C, D, tone); g.quad(A0, B0, B, A, mixHex(tone, '#2c1a14', .28)); g.tri(A0, A, D, mixHex(tone, '#2c1a14', .2)); g.tri(B, B0, C, mixHex(tone, '#2c1a14', .2));
  }
}
/** Half-round caps along a ridge from a to b. */
export function ridgeCaps(g: Geo, a: V3, b: V3, radius: number, tones: readonly string[], step = .2) {
  const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
  for (const i of range(n)) g.cyl(lerp(a, b, i / n), lerp(a, b, (i + 1.06) / n), radius * 1.06, tones[i % tones.length], 9, radius * .94);
}

/** Points of an arch springing at height `y`, from right to left. */
const arch = (x: number, y: number, rad: number, z: number, n = 9): V3[] => range(n).map(i => { const a = i / (n - 1) * Math.PI; return [x + Math.cos(a) * rad, y + Math.sin(a) * rad, z]; });
/** An arched opening: a dark recess with a moulded surround. `h` is the height to the top of the arch. */
export function archway(g: Geo, x: number, y: number, z: number, w: number, h: number, frame: string, inside = '#3a271d', edge = .07) {
  const rad = w / 2, spring = y + h - rad, inner = [[x + rad, y, z] as V3, ...arch(x, spring, rad, z), [x - rad, y, z] as V3], outer = [[x + rad + edge, y, z] as V3, ...arch(x, spring, rad + edge, z), [x - rad - edge, y, z] as V3], out = (p: V3): V3 => [p[0], p[1], z + .045];
  g.poly(inner.map((p): V3 => [p[0], p[1], z + .006]), inside);
  for (const i of range(inner.length - 1)) { g.quad(out(inner[i]), out(outer[i]), out(outer[i + 1]), out(inner[i + 1]), i % 2 ? frame : mixHex(frame, '#ffffff', .08)); g.quad(outer[i], outer[i + 1], out(outer[i + 1]), out(outer[i]), mixHex(frame, '#3a271d', .25)); g.quad(out(inner[i]), out(inner[i + 1]), inner[i + 1], inner[i], mixHex(frame, '#3a271d', .4)); }
}
/** A square-headed window: glowing panes behind glazing bars, a frame and a sill. */
export function casement(g: Geo, x: number, y: number, z: number, w: number, h: number, frame: string, bars: [number, number] = [2, 2]) {
  g.box(x, y, z, w, h, .02, P.window);
  for (const s of [-1, 1]) g.box(x + s * (w / 2 + .012), y - .02, z + .012, .034, h + .04, .045, frame);
  for (const yy of [y - .022, y + h - .012]) g.box(x, yy, z + .012, w + .058, .034, .045, frame);
  for (const i of range(bars[0] - 1)) g.box(x + ((i + 1) / bars[0] - .5) * w, y, z + .014, .014, h, .02, frame);
  for (const i of range(bars[1] - 1)) g.box(x, y + (i + 1) / bars[1] * h - .007, z + .014, w, .014, .02, frame);
  g.box(x, y - .045, z + .03, w + .11, .026, .08, mixHex(frame, '#ffffff', .1));
}
/** A louvred shutter standing open beside a window. */
export function shutter(g: Geo, x: number, y: number, z: number, w: number, h: number, color: string) {
  g.box(x, y, z, w, h, .022, color); const pale = mixHex(color, '#ffffff', .14);
  for (const s of [-1, 1]) g.box(x + s * (w / 2 - .012), y, z + .013, .024, h, .02, pale);
  for (const yy of [y, y + h / 2 - .012, y + h - .024]) g.box(x, yy, z + .013, w, .024, .02, pale);
  const n = Math.max(3, Math.round(h / .05)); for (const i of range(n)) if (Math.abs(i / n - .5) > .06) g.box(x, y + .03 + i * (h - .06) / n, z + .012, w - .05, .014, .012, pale);
}
/** A boarded door leaf with its frame and a cross brace. */
export function bracedLeaf(g: Geo, r: Rand, x: number, y: number, z: number, w: number, h: number, planks: readonly string[], frame: string, flip = 1) {
  boards(g, r, x - w / 2, x + w / 2, y, z, () => y + h, planks, .095);
  const f = .055, d = .034, front = z + .036;
  for (const s of [-1, 1]) g.box(x + s * (w / 2 - f / 2), y, front, f, h, d, frame);
  for (const yy of [y, y + h * .5 - f / 2, y + h - f]) g.box(x, yy, front, w, f, d, frame);
  beam(g, [x - flip * (w / 2 - f), y + f, front], [x + flip * (w / 2 - f), y + h * .5 - f / 2, front], f * .8, d * .8, frame);
  beam(g, [x + flip * (w / 2 - f), y + h * .5 + f / 2, front], [x - flip * (w / 2 - f), y + h - f, front], f * .8, d * .8, frame);
}
/** A round straw bale lying on its side, or a square one tied with twine. */
export function bale(g: Geo, r: Rand, x: number, y: number, z: number, w: number, h: number, d: number, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), at = (a: number, b: number, e: number): V3 => [x + a * c + e * s, y + b, z - a * s + e * c];
  g.box(x, y, z, w, h, d, '#e2bf62', rot);
  for (const q of [-.25, .25]) for (const [a, b] of [[[q * w, -.002, d / 2 + .004], [q * w, h + .004, d / 2 + .004]], [[q * w, h + .004, d / 2], [q * w, h + .004, -d / 2]]] as const) g.cyl(at(a[0], a[1], a[2]), at(b[0], b[1], b[2]), .007, '#a87f3c', 4);
  for (const i of range(16)) { const a = r.uniform(-.5, .5) * w, e = r.choice([-1, 1]) * d / 2, b = r.uniform(.05, 1) * h, p = at(a, b, e); g.cyl(p, [p[0] + r.uniform(-.05, .05), p[1] + r.uniform(-.02, .04), p[2] + Math.sign(e) * .025], .005, r.choice(['#f0d583', '#cfa549']), 3, .002); }
}
/** Loose straw: a low mound with stalks poking out. */
export function straw(g: Geo, r: Rand, x: number, y: number, z: number, w: number, d: number, h = .05) {
  g.ell(x, y, z, w, h, d, '#dcb757', 11, 4);
  for (const i of range(Math.round(14 + w * d * 160))) { const a = r.uniform(0, 6.283), q = Math.sqrt(r.random()), px = x + Math.cos(a) * q * w, pz = z + Math.sin(a) * q * d, b = r.uniform(0, 6.283), py = y + h * Math.sqrt(1 - q * q) * .9; g.cyl([px, py, pz], [px + Math.cos(b) * .07, py + r.uniform(.005, .03), pz + Math.sin(b) * .07], .005, ['#f0d583', '#cfa549', '#e8c76c'][i % 3], 3, .002); }
}
/** A milk churn. */
export function churn(g: Geo, x: number, y: number, z: number, s = 1) {
  g.lathe(x, y, z, [[.085 * s, 0], [.09 * s, .02 * s], [.09 * s, .16 * s], [.05 * s, .215 * s], [.05 * s, .245 * s], [.062 * s, .255 * s], [.062 * s, .275 * s], [0, .29 * s]], P.tin2, 12);
  for (const yy of [.045, .135]) g.cyl([x, y + yy * s, z], [x, y + (yy + .014) * s, z], .094 * s, P.metal2, 12);
  for (const e of [-1, 1]) g.tube([[x + e * .052 * s, y + .23 * s, z], [x + e * .092 * s, y + .22 * s, z], [x + e * .09 * s, y + .17 * s, z]], .008 * s, P.metal, 4);
}
/** A stone foot under a post. */
export const foot = (g: Geo, x: number, z: number, w = .16, h = .08) => { g.box(x, 0, z, w * 1.12, h * .55, w * 1.12, '#a99f90'); g.box(x, h * .5, z, w, h * .5, w, '#c4baa8'); };
