// What the volcano, snow and tropical islands look like from far away, until their models are needed: the same
// outline and colours in a few hundred faces.
import { Geo, P, Rand, type V3 } from './artisan';
import { leafRamp, lobe } from './scenery';

interface Body { rx: number; rz: number; top: number; depth: number; cap: readonly string[]; rock: readonly string[]; /** Colour seen in the cracks near the bottom. */ seam?: string }

/** A floating rock with a level top: a broken rim, then crags narrowing to a few points. */
function body(g: Geo, r: Rand, b: Body) {
  const n = 18, levels = [[0, 1], [.05, 1.03], [.24, .9], [.5, .66], [.76, .38], [1, .1]] as const;
  const edge = Array.from({ length: n }, () => r.uniform(.9, 1.03)), hang = Array.from({ length: n }, () => r.uniform(.72, 1.12));
  const rings = levels.map(([t, w], k) => edge.map((e, i): V3 => {
    const a = (i + (k % 2) * .5) / n * Math.PI * 2, q = w * e * (k > 1 ? r.uniform(.86, 1.12) : 1);
    return [Math.cos(a) * b.rx * q, b.top - t * b.depth * (k > 1 ? hang[i] : 1), Math.sin(a) * b.rz * q];
  }));
  const inner = edge.map((_, i): V3 => { const a = (i + .5) / n * Math.PI * 2, q = r.uniform(.5, .62); return [Math.cos(a) * b.rx * q, b.top + r.uniform(0, .05), Math.sin(a) * b.rz * q]; });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    g.tri([0, b.top + .04, 0], inner[j], inner[i], b.cap[i % b.cap.length]);
    g.tri(rings[0][i], inner[i], rings[0][j], r.choice(b.cap));
    g.tri(inner[i], inner[j], rings[0][j], r.choice(b.cap));
    for (let k = 0; k < rings.length - 1; k++) {
      const up = rings[k], low = rings[k + 1], tone = (): string => k === 0 ? b.cap[(i + 1) % b.cap.length] : b.seam && k > 1 && r.random() < .22 ? b.seam : r.choice(b.rock);
      if (k % 2) { g.tri(up[i], up[j], low[j], tone()); g.tri(up[i], low[j], low[i], tone()); }
      else { g.tri(up[i], up[j], low[i], tone()); g.tri(up[j], low[j], low[i], tone()); }
    }
  }
}

/** A steep faceted peak; `cap` covers it above `line` (0..1 of its height). */
function peak(g: Geo, r: Rand, at: V3, rad: number, h: number, rock: readonly string[], cap: readonly string[], line: number) {
  const n = 9, ring = (t: number, q: number, wild: number) => Array.from({ length: n }, (_, i): V3 => {
    const a = (i + t) / n * Math.PI * 2, d = rad * q * r.uniform(1 - wild, 1 + wild);
    return [at[0] + Math.cos(a) * d, at[1] + h * t + (t && t < 1 ? r.uniform(-.09, .09) * h : 0), at[2] + Math.sin(a) * d];
  });
  const base = ring(0, 1, .08), mid = ring(line, 1 - line * .86, .14), tip: V3 = [at[0] + r.uniform(-.08, .08) * rad, at[1] + h, at[2]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    g.tri(base[i], base[j], mid[i], r.choice(rock)); g.tri(base[j], mid[j], mid[i], r.choice(rock));
    g.tri(mid[i], mid[j], tip, r.choice(cap));
  }
}

export function farVolcano(): Geo {
  const g = new Geo(), r = new Rand(61), rock = ['#4d3d47', '#5a4650', '#43353f', '#66505a'], ember = '#e8612c';
  body(g, r, { rx: 10.7, rz: 11.7, top: .15, depth: 8.6, cap: ['#5c4b54', '#665460', '#544550'], rock, seam: '#c9482a' });
  // the cone: two broken steps round a bright crater, with lava running down the front
  const c: V3 = [-2, 0, -3], ring = (q: number, y: number, wild: number) => Array.from({ length: 12 }, (_, i): V3 => { const a = i / 12 * Math.PI * 2, d = q * r.uniform(1 - wild, 1 + wild); return [c[0] + Math.cos(a) * d, y + r.uniform(-.12, .12), c[2] + Math.sin(a) * d]; });
  const steps = [ring(4.6, .1, .06), ring(3.6, 2, .07), ring(3.1, 2.2, .06), ring(2.2, 4.4, .07), ring(1.9, 5.2, .05), ring(1.35, 4.7, .04)];
  for (let k = 0; k < steps.length - 1; k++) for (let i = 0; i < 12; i++) {
    const j = (i + 1) % 12, lava = (i === 3 || (i === 7 && k < 2)) && k < 5;
    g.quad(steps[k][i], steps[k][j], steps[k + 1][j], steps[k + 1][i], k === 4 || lava ? (k % 2 ? '#f59a3a' : ember) : r.choice(rock));
  }
  g.poly(steps[5], '#ffb347');
  for (const [x, z, q] of [[7.6, -5, 1.3], [-8, 3.4, 1.1], [-8.2, -5.5, 1.5], [6.8, 6.5, 1]] as const) peak(g, r, [x, 0, z], q, q * 2.1, rock, rock, .5);
  return g;
}

export function farSnow(): Geo {
  const g = new Geo(), r = new Rand(83), rock = ['#8296a6', '#91a5b4', '#74899b', '#9fb2bf'], snow = ['#f2f7fa', '#e4eef4', '#fafcfd', '#d5e3ec'];
  body(g, r, { rx: 9.6, rz: 9.7, top: .15, depth: 7.4, cap: snow, rock, seam: '#a9d8ea' });
  for (const [x, z, q, h] of [[-1, -3.6, 3.6, 5.6], [-4.2, -2.6, 2.4, 3.4], [2.3, -3.6, 2.3, 3.7], [6.6, -4.4, 1.3, 2.2], [-7.2, 2.8, 1.1, 1.7]] as const) peak(g, r, [x, .05, z], q, h, rock, snow, .42);
  for (const [x, z, q] of [[-6.4, -5.6, .9], [5.4, -6.4, .8], [7.6, 1.2, .7], [-7.8, -.6, .75], [4.6, 7, .7]] as const) {
    g.cyl([x, 0, z], [x, .5 * q, z], .12, P.wood, 5);
    for (const [y, w] of [[.4, .85], [1, .64], [1.55, .42]] as const) { g.cone(x, y * q, z, w * q, .95 * q, '#5f8577', 7); g.cone(x, (y + .32) * q, z, w * .66 * q, .66 * q, snow[0], 7); }
  }
  return g;
}

/** `deck` = height of the island's level top. */
export function farTropical(deck: number): Geo {
  const g = new Geo(), r = new Rand(47), stone = ['#9a7d62', '#a98a6c', '#8a6f59', '#b69a7a'], turf = ['#8dba4e', '#9bc65a', '#80ad47'];
  body(g, r, { rx: 5.8, rz: 5.4, top: deck, depth: 4.6, cap: turf, rock: stone });
  // the jungle hill and its waterfall
  peak(g, r, [-.3, deck - .1, -2.2], 2.3, 2.7, stone, turf, .55);
  g.quad([-.62, deck + 1.5, -1.12], [-.1, deck + 1.5, -1.1], [.02, deck + .06, -.02], [-.74, deck + .06, -.04], '#a9dcec');
  g.ell(-.36, deck + .03, .25, .75, .05, .5, '#7cc4dc', 9, 2);
  for (const [x, z, q] of [[-2.3, -2.4, .85], [1.7, -2.8, .8], [-.4, -3, .95], [2.6, -1.2, .55], [-3.1, -.7, .55]] as const)
    lobe(g, r, [x, deck + q * .9 + (Math.abs(x) < 1 ? 1.5 : 0), z], [q, q * .8, q], leafRamp(r.choice(['#6cab43', '#7cb84c', '#5c9a3e'])), false, .08, .75, true);
  for (const [x, z, h] of [[-4.2, 1.8, 1.7], [4.3, .6, 1.9], [3.5, 2.9, 1.5], [-3, 3.6, 1.4]] as const) {
    const top: V3 = [x + .22, deck + h, z + .08];
    g.cyl([x, deck - .05, z], [x + .06, deck + h * .5, z], .11, P.woodmid, 6, .08); g.cyl([x + .06, deck + h * .5, z], top, .08, P.woodlight, 6, .06);
    for (let k = 0; k < 7; k++) {
      const a = k * .9 + r.uniform(-.2, .2), c = Math.cos(a), s = Math.sin(a), mid: V3 = [top[0] + c * .5, top[1] + .2, top[2] + s * .5], end: V3 = [top[0] + c * .98, top[1] - .16, top[2] + s * .98];
      for (const side of [-1, 1]) {
        const w: V3 = [mid[0] - s * .17 * side, mid[1] - .1, mid[2] + c * .17 * side];
        g.tri(top, mid, w, side > 0 ? '#7fbb4b' : '#6aa640'); g.tri(mid, end, w, side > 0 ? '#74b045' : '#5f9a3b');
      }
    }
  }
  return g;
}
