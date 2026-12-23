// Bent wood: one smooth tapering limb, and branches that fork from it the way an old tree grows.
import { Geo, Rand, type V3 } from './artisan';

const TAU = Math.PI * 2;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: V3): V3 => { const d = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A smooth curve through the control points. */
function curve(pts: readonly V3[], steps: number): V3[] {
  const out: V3[] = [], n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)) as V3);
    }
  }
  out.push(pts[n]);
  return out;
}

/** One continuous bent branch, thinning from `r0` to `r1`; `flare` spreads the foot into roots. */
export function limb(g: Geo, r: Rand, pts: readonly V3[], r0: number, r1: number, bark: readonly string[], n = 6, flare = 0, steps = 3) {
  const line = curve(pts, steps), rings: V3[][] = [], turn = r.uniform(0, TAU), roots = r.uniform(0, TAU);
  const first = unit(add(line[1], line[0], -1));
  let side: V3 = Math.abs(first[0]) > .8 ? [0, 0, 1] : [1, 0, 0];
  line.forEach((p, i) => {
    const dir: V3 = flare && !i ? [0, 1, 0] : unit(add(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)], -1)), v = unit(cross(dir, side));
    side = unit(cross(v, dir));
    const t = i / (line.length - 1), rad = r0 + (r1 - r0) * t ** .8;
    rings.push(Array.from({ length: n }, (_, k) => {
      const a = turn + k / n * TAU, foot = flare * Math.max(0, 1 - t * 3) ** 2.2 * (.45 + 1.1 * Math.max(0, Math.cos((a + roots) * 5)));
      const q = rad * (1 + foot) * (i && i < line.length - 1 ? r.uniform(.93, 1.07) : 1);
      return add(add(flare && !i ? add(p, [0, -.03, 0]) : p, side, Math.cos(a) * q), v, Math.sin(a) * q);
    }));
  });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, face = cross(add(rings[i][j], rings[i][k], -1), add(rings[i + 1][k], rings[i][k], -1));
    const lit = unit(face)[1], tone = bark[Math.max(0, Math.min(2, Math.round(1 + lit * 1.4 + r.uniform(-.42, .42))))];
    g.tri(rings[i][k], rings[i][j], rings[i + 1][k], tone); g.tri(rings[i][j], rings[i + 1][j], rings[i + 1][k], tone);
  }
  return line;
}

/**
 * A branch that wanders: it sags a little under its own weight, turns up again at the end, and throws side branches left
 * and right that do the same, `depth` levels deep. `tip` is called wherever a twig ends.
 */
export function spray(g: Geo, r: Rand, from: V3, dir: V3, len: number, thick: number, bark: readonly string[], depth: number, tip?: (at: V3, out: V3) => void, round = 6) {
  const level = unit([dir[2] || .01, 0, -dir[0]]), swing = r.choice([-1, 1]) * r.uniform(.2, .34), pts: V3[] = [from], ways: V3[] = [], lifts = depth ? [.02, -.12, .1, .24] : [-.1, .3];
  let d = unit(dir), p = from;
  for (const [i, lift] of lifts.entries()) {
    d = unit(add(add(d, level, swing * (i % 2 ? -1.6 : 1)), [0, lift, 0]));
    p = add(p, d, len / lifts.length); pts.push(p); ways.push(d);
  }
  const end = .4;
  limb(g, r, pts, thick, thick * end, bark, depth > 1 ? round : depth ? round - 1 : 3, 0, depth > 1 ? 2 : 1);
  if (!depth) { tip?.(p, d); return; }
  // side branches leave to the left and to the right in turn, each rolled a little out of the flat
  let side = r.choice([-1, 1]);
  for (const at of depth > 1 ? [1, 2, 3] : round > 4 ? [0, 1, 2, 3] : [1, 2]) {
    const way = ways[at], flat = unit([way[2] || .01, 0, -way[0]]), over = unit(cross(flat, way)), roll = r.uniform(-.5, .9);
    const out = unit(add(add(way, flat, side * r.uniform(.9, 1.35)), over, (over[1] < 0 ? -1 : 1) * roll));
    spray(g, r, pts[at], out, len * r.uniform(.62, .8) * (1.12 - at * .14), thick * (1 - (1 - end) * (at / 4)) * .62, bark, depth - 1, tip, round);
    side = -side;
  }
  spray(g, r, p, unit(add(d, [0, .06, 0])), len * .58, thick * end, bark, depth - 1, tip, round);
}
