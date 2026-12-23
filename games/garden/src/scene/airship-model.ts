// The lava airship seen from afar and until its detailed model has loaded: a banded envelope over an open wooden
// hull, in the same colours and at the same size (5.2 m long, bow toward +z) as the detailed ships.
import { Geo, P, Rand, range } from './artisan';

const RED = ['#a83a2c', '#b8452f', '#98322a'] as const, BRASS = '#d9a23c';
export function airshipModel(level: number) {
  const g = new Geo(), r = new Rand(31), gores = 12, rings = 9, y = 2.75, half = 2.35, girth = .92 + level * .06;
  const at = (i: number, k: number, swell = 1): [number, number, number] => {
    const t = i / rings, a = k / gores * Math.PI * 2, rad = girth * swell * Math.pow(Math.sin(Math.PI * (.05 + t * .9)), .72);
    return [Math.cos(a) * rad, y + Math.sin(a) * rad, -half + t * 2 * half];
  };
  for (const i of range(rings)) for (const k of range(gores)) g.quad(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), RED[(k + (i > 3 ? 1 : 0)) % 3]);
  // brass bands, nose cap and the glowing burner at the stern
  for (const i of [2, 4.5, 7]) for (const k of range(gores)) g.cyl(at(i, k, 1.015), at(i, k + 1, 1.015), .045, BRASS, 5);
  g.ell(0, y, half - .04, .34, .34, .2, BRASS, 9, 4); g.cyl([0, y, -half - .22], [0, y, -half + .1], .36, '#6b4a3c', 10, .42); g.ell(0, y, -half - .2, .3, .3, .08, P.window, 9, 3);
  for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) {
    const c = Math.cos(a), s = Math.sin(a), p = (rad: number, z: number, w: number): [number, number, number] => [c * rad - s * w, y + s * rad + c * w, z];
    for (const w of [-.03, .03]) { const q = [p(.5, -1.35, w), p(1.32, -2.0, w), p(1.3, -2.5, w), p(.42, -2.2, w)] as const; if (w < 0) g.quad(q[0], q[1], q[2], q[3], RED[1]); else g.quad(q[3], q[2], q[1], q[0], RED[1]); }
    g.cyl(p(.5, -1.33, 0), p(1.32, -1.98, 0), .035, BRASS, 5);
  }
  // the hull: clinker strakes, a rail and a canvas-covered hold
  const beam = (t: number) => .78 * Math.pow(Math.sin(Math.PI * (.12 + t * .8)), .55);
  for (const s of [-1, 1]) for (const c of range(4)) for (const k of range(8)) {
    const a = k / 8, b = (k + 1) / 8, w = (t: number, h: number) => s * beam(t) * (.55 + h * .15), z = (t: number) => -1.55 + t * 3.1;
    const lo = .12 + c * .17, q: [number, number, number][] = [[w(a, c), lo, z(a)], [w(b, c), lo, z(b)], [w(b, c + 1), lo + .175, z(b)], [w(a, c + 1), lo + .175, z(a)]];
    g.quad(...(s > 0 ? [q[1], q[0], q[3], q[2]] : q) as [typeof q[0], typeof q[0], typeof q[0], typeof q[0]], r.choice([P.wood, P.woodmid, '#9a6a3e']));
    if (c === 3) g.cyl([w(a, 4), .82, z(a)], [w(b, 4), .82, z(b)], .04, BRASS, 5);
  }
  for (const s of [-1, 1]) g.box(0, .1, s * 1.53, beam(s < 0 ? 0 : 1) * 1.95, .73, .06, P.woodmid); g.cyl([0, .1, 1.55], [0, .98, 1.72], .055, BRASS, 6);
  g.box(0, .08, 0, .8, .1, 2.9, P.wooddark); g.box(0, .62, 0, 1.15, .06, 2.5, P.woodmid);
  for (const k of range(5)) { const a = k / 5 * Math.PI, b = (k + 1) / 5 * Math.PI; g.quad([Math.cos(a) * .42, .7 + Math.sin(a) * .36, 1.05], [Math.cos(a) * .42, .7 + Math.sin(a) * .36, .15], [Math.cos(b) * .42, .7 + Math.sin(b) * .36, .15], [Math.cos(b) * .42, .7 + Math.sin(b) * .36, 1.05], '#e8dcc2'); }
  g.box(0, .68, -.7, .7, .5, .6, '#7d4a34'); g.cyl([0, 1.15, -.7], [0, 1.5, -.7], .13, BRASS, 8, .2); g.ell(0, 1.52, -.7, .13, .05, .13, P.window, 7, 3);
  for (const s of [-1, 1]) for (const z of [-1.2, -.4, .4, 1.2]) g.cyl([s * .72, .84, z], [s * girth * .72, y - girth * .58, z * 1.05], .022, P.rope, 4);
  if (level >= 2) for (const s of [-1, 1]) { g.cyl([s * .85, .35, -.9], [s * .85, .35, -.4], .15, BRASS, 8); g.ell(s * .85, .35, -.92, .11, .11, .05, P.window, 7, 3); }
  return g;
}
