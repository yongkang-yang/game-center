// Vegetables for the planting beds, in the same folded low-poly style as the flowers. Each builder draws the whole
// life of one plot from its growth: leaves first, then the crop swelling and taking on its ripe colour.
import type { CropId } from '../sim';
import { Geo, P, Rand, type V3 } from './artisan';
import { mixHex, starFlower } from './island-mesh';

export interface CropCtx { g: Geo; r: Rand; veg: number; bud: number; bloom: boolean }

const at = (o: V3, a: number, q: number, y: number): V3 => [o[0] + Math.cos(a) * q, o[1] + y, o[2] + Math.sin(a) * q];
/** How big the crop is: nothing before the bud stage, then swelling to full size when ripe. */
const swell = (c: CropCtx) => c.bloom ? 1 : c.bud ? .34 + .5 * c.bud : 0;
/** A crop colour on its way from green to ripe. */
const ripen = (c: CropCtx, ripe: string, green = '#a9c264') => c.bloom ? ripe : mixHex(green, ripe, .15 + .45 * c.bud);

interface Blade { reach: number; rise: number; width: number; curl?: number; ruffle?: number; blunt?: boolean; rib?: string; ribW?: number; tones: readonly [string, string, string] }
/** A broad leaf arching out from `root`: two folded halves about a rib, wavy at the edge when `ruffle` is set. */
function blade(c: CropCtx, root: V3, a: number, b: Blade, n = 5) {
  const { g, r } = c, ca = Math.cos(a), sa = Math.sin(a), curl = b.curl ?? .5, ruffle = b.ruffle ?? 0;
  const p = (t: number, across: number, lift: number): V3 => {
    // rises first, then falls away toward the tip
    const q = b.reach * (t * (1 - curl * .25) + curl * .25 * t * t), y = b.rise * (Math.sin(Math.min(1, t * (1 + curl * .75)) * 1.5708) - Math.max(0, t - .72) * curl * 1.5);
    return [root[0] + ca * q - sa * across, root[1] + y + lift, root[2] + sa * q + ca * across];
  };
  const wide = (t: number) => b.width * Math.sin(Math.min(1, .1 + t * .98) * 2.9) ** .75;
  for (const s of [-1, 1]) {
    let edge = p(0, 0, 0), mid = p(0, 0, 0);
    for (let k = 1; k <= n; k++) {
      const t = k / n, w = k === n ? (b.blunt ? b.width * .5 : 0) : wide(t), m = p(t, 0, 0), e = p(t, s * w, w * .3 + (ruffle && (k < n || b.blunt) ? (k % 2 ? 1 : -.6) * ruffle * r.uniform(.7, 1.2) : 0));
      const tone = b.tones[(k + (s > 0 ? 1 : 0)) % 2 + (k > n * .6 ? 1 : 0)];
      g.quad(mid, m, e, edge, tone);
      mid = m; edge = e;
    }
  }
  if (!b.rib) return;
  const w = b.ribW ?? .012;
  for (let k = 0; k < n - 1; k++) {
    const w0 = w * (1 - k / n), w1 = w * (1 - (k + 1) / n);
    g.quad(p(k / n, -w0, .008), p((k + 1) / n, -w1, .008), p((k + 1) / n, w1, .008), p(k / n, w0, .008), b.rib);
  }
}

/** A round, ribbed fruit: gores pinched between the ribs. */
function gourd(g: Geo, r: Rand, o: V3, rad: number, squash: number, tones: readonly string[], gores = 10) {
  const rows = 5, turn = r.uniform(0, 6);
  const p = (k: number, i: number, ridge: boolean): V3 => {
    const v = -1.35 + 2.75 * i / rows, q = Math.cos(v) * rad * (ridge ? 1 : .84), dip = i === rows ? -.12 : 0;
    return [o[0] + Math.cos(turn + k * 3.14159 / gores) * q, o[1] + (Math.sin(v) + dip) * rad * squash, o[2] + Math.sin(turn + k * 3.14159 / gores) * q];
  };
  for (let k = 0; k < gores * 2; k++) for (let i = 0; i < rows; i++) {
    const ridge = k % 2 === 0;
    g.quad(p(k, i, ridge), p(k, i + 1, ridge), p(k + 1, i + 1, !ridge), p(k + 1, i, !ridge), tones[Math.min(tones.length - 1, Math.floor(i / 2) + (ridge ? 0 : 1) * (i > 2 ? 0 : 1))]);
  }
}

/** Spots for `n` plants of a plot, evenly turned round its middle. */
function places(c: CropCtx, n: number, spread: number): V3[] {
  const turn = c.r.uniform(-.35, .35) + (n === 2 ? .35 : n === 3 ? .52 : .785);
  return Array.from({ length: n }, (_, k): V3 => { const a = turn + k / n * 6.28319, q = spread * c.r.uniform(.94, 1.06); return [Math.cos(a) * q, 0, Math.sin(a) * q]; });
}

function lettuce(c: CropCtx) {
  const { r } = c, heart = swell(c);
  for (const o of places(c, 3, .3)) {
    const s = c.veg * r.uniform(.94, 1.06), rings = [[7, .25, .09, .15], [6, .19, .17, .14], [5, .11, .21, .11]] as const;
    rings.forEach(([n, reach, rise, width], ring) => {
      if (ring === 2 && c.veg < .45) return;
      for (let k = 0; k < n; k++) blade(c, at(o, k, .012, .01), k / n * 6.283 + ring * .4 + r.uniform(-.1, .1),
        { reach: reach * s, rise: rise * s * r.uniform(.92, 1.1), width: width * s, curl: .7, ruffle: .022 * s, blunt: true,
          tones: ring === 2 ? ['#c4e07a', '#b4d766', '#d6ea96'] : ring ? ['#8fc750', '#a0d25c', '#b3dc6c'] : ['#66a83c', '#77b746', '#8cc656'], rib: ring ? '#dcedaa' : '#b9d884', ribW: .011 * s }, 4);
    });
    if (heart) c.g.ell(o[0], .1 * s, o[2], .085 * heart, .1 * heart, .085 * heart, '#d9ec9f', 7, 4);
  }
}

function cabbage(c: CropCtx) {
  const { g, r } = c, heart = swell(c);
  for (const o of places(c, 2, .235)) {
    const s = (.32 + .68 * c.veg) * r.uniform(.96, 1.04);
    // the tight head: overlapping pale leaves wrapped round a barrel, frilled at the top
    if (heart) {
      const h = .45 * heart * s, w = .155 * (.55 + .45 * heart) * s, n = 6;
      for (let layer = 0; layer < 2; layer++) for (let k = 0; k < n; k++) {
        // each leaf wraps past its neighbour: white and fleshy below, crinkled yellow-green above
        const a = k / n * 6.283 + layer * .52, half = .72, q = w * (layer ? .8 : 1 + (k % 2) * .05), top = h * (layer ? 1.12 : .97 + (k % 3) * .04);
        const v = (da: number, y: number, m: number): V3 => at(o, a + da, q * m, y);
        const [low, mid, high, tip] = layer ? ['#f1f0c4', '#eef0b0', '#e6ec97', '#dbe685'] : ['#fbfaf0', '#eef2cb', '#cfe48f', '#b3d66d'];
        for (const d of [-1, 1]) {
          g.quad(v(0, .01, .82), v(0, top * .42, 1.12), v(d * half, top * .42, 1.03), v(d * half, .01, .74), d > 0 ? low : mixHex(low, '#dfe8c0', .3));
          g.quad(v(0, top * .42, 1.12), v(0, top * .72, 1.07), v(d * half, top * .7, .98), v(d * half, top * .42, 1.03), mid);
          g.quad(v(0, top * .72, 1.07), v(0, top * .95, .84), v(d * half * .95, top * .92, .76), v(d * half, top * .7, .98), high);
          g.quad(v(0, top * .95, .84), v(d * .12, top * 1.03, .6), v(d * half * .8, top * 1.0, .52), v(d * half * .95, top * .92, .76), tip);
        }
        g.quad(v(-.13, .02, .86), v(-.05, top * .74, 1.09), v(.05, top * .74, 1.09), v(.13, .02, .86), '#ffffff');
      }
      g.ell(o[0], h * .8, o[2], w * .6, h * .27, w * .6, '#eaf0a6', 7, 4);
    }
    // loose outer leaves with broad white ribs
    const n = 7;
    for (let k = 0; k < n; k++) blade(c, at(o, k / n * 6.283, .05 * s, .01), k / n * 6.283 + r.uniform(-.1, .1),
      { reach: r.uniform(.23, .27) * s, rise: (k % 2 ? .3 : .2) * s, width: .14 * s, curl: .55, ruffle: .016 * s, blunt: true, tones: k % 2 ? ['#6fae47', '#82bd52', '#99cb63'] : ['#5b9c3f', '#6cab48', '#82bb55'], rib: '#f2f3dc', ribW: .034 * s });
  }
}

/** Feathery or lobed tops over a root whose shoulder shows above the soil. */
function roots(c: CropCtx, kind: 'carrot' | 'radish') {
  const { g, r } = c, carrot = kind === 'carrot', size = swell(c);
  for (const o of places(c, carrot ? 4 : 3, carrot ? .27 : .26)) {
    const s = (.3 + .7 * c.veg) * r.uniform(.92, 1.08), up = size * (carrot ? .105 : .16), w = size * (carrot ? .062 : .082);
    if (size) {
      const main = ripen(c, carrot ? '#f0842c' : '#fbf8ee', carrot ? '#e5b25a' : '#e8efc8'), deep = mixHex(main, carrot ? '#b9501a' : '#c3cba8', .3);
      const ring = (y: number, q: number, y1: number, q1: number, col: string, m = 9) => { for (let k = 0; k < m; k++) { const a = k / m * 6.283, b = (k + 1) / m * 6.283; g.quad(at(o, a, q, y), at(o, a, q1, y1), at(o, b, q1, y1), at(o, b, q, y), k % 3 ? col : mixHex(col, '#ffffff', .14)); } };
      if (carrot) { ring(-.02, w * .8, up * .55, w, main); ring(up * .5, w * 1.03, up * .56, w * 1.03, deep); ring(up * .55, w, up * .92, w * .84, main); ring(up * .92, w * .84, up, w * .3, mixHex(main, '#8a9a3c', .35)); }
      else { ring(-.02, w * .96, up * .6, w, main); ring(up * .6, w, up * .9, w * .82, mixHex(main, '#a8cf5e', .55)); ring(up * .9, w * .82, up, w * .35, '#a4cb5c'); }
      // earth pushed aside by the root
      for (let k = 0; k < 6; k++) { const a = k * 1.047 + r.uniform(-.2, .2); g.ell(o[0] + Math.cos(a) * w * 1.35, .004, o[2] + Math.sin(a) * w * 1.35, .03, .022, .026, k % 2 ? P.soilrim : P.soil, 5, 2); }
    }
    const top: V3 = [o[0], up * .96, o[2]];
    if (!carrot) {
      for (let k = 0; k < 8; k++) blade(c, top, k * 2.4 + r.uniform(-.2, .2), { reach: r.uniform(.17, .23) * s, rise: (.36 - k * .018) * s, width: .058 * s, curl: .62, ruffle: .016 * s, tones: k % 2 ? ['#5d9f42', '#6fb04b', '#86c058'] : ['#4c8c3a', '#5d9f42', '#74b14e'], rib: '#d5e8a6', ribW: .009 }, 5);
      continue;
    }
    for (let k = 0; k < 7; k++) {
      // a fern-like frond: a bent stalk with paired leaflets shrinking to the tip
      const a = k * 2.4 + r.uniform(-.25, .25), reach = r.uniform(.12, .2) * s, high = r.uniform(.34, .46) * s * (k < 5 ? 1 : .75);
      const p = (t: number): V3 => at(top, a, reach * t * t, high * (t - .22 * t * t * t));
      for (let i = 0; i < 4; i++) g.cyl(p(i / 4), p((i + 1) / 4), .007, '#83b552', 3);
      for (let i = 1; i <= 6; i++) {
        const t = .24 + i / 6 * .76, q = p(t), len = .1 * s * (1.12 - t * .75);
        for (const d of i === 6 ? [0] : [-1.25, 1.25]) {
          const b = a + d, dir = (m: number, da: number, y: number): V3 => [q[0] + Math.cos(b + da) * len * m, q[1] + y * len, q[2] + Math.sin(b + da) * len * m], col = (i + k) % 3 ? '#66ac41' : '#81c253';
          g.quad(q, dir(.55, .5, .22), dir(1, 0, .12), dir(.55, -.5, .22), col);
          g.tri(q, dir(.72, .85, .3), dir(.45, .3, .16), '#92cd60');
        }
      }
    }
  }
}

/** A lobed leaflet spray for tomato and eggplant: `n` leaflets along a drooping stalk. */
function spray(c: CropCtx, root: V3, a: number, size: number, tones: readonly [string, string, string]) {
  const p = (t: number): V3 => at(root, a, size * t, size * (.35 * t - .55 * t * t));
  c.g.cyl(p(0), p(.6), .008, tones[0], 3);
  for (const [t, d, k] of [[.42, -1.1, .62], [.42, 1.1, .62], [.6, 0, 1]] as const) blade(c, p(t), a + d, { reach: size * .62 * k, rise: size * .06, width: size * .27 * k, curl: 1, tones }, 3);
}

function tomato(c: CropCtx) {
  const { g, r } = c, h = (.3 + .82 * c.veg) * 1.02, size = swell(c);
  if (c.veg > .3) {
    // a cane tripod, tied at the top; longer canes go in as the plant climbs
    const cane = .42 + .78 * c.veg;
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + .4; g.cyl([Math.cos(a) * .2, 0, Math.sin(a) * .2], [Math.cos(a) * -.03, cane, Math.sin(a) * -.03], .013, '#c59a63', 5); }
    g.cyl([0, cane * .86, 0], [0, cane * .89, 0], .036, P.rope, 7);
  }
  const p = (t: number): V3 => [Math.sin(t * 5) * .05, h * t, Math.cos(t * 4.2) * .05 - .05];
  for (let i = 0; i < 6; i++) g.cyl(p(i / 6), p((i + 1) / 6), .02 - i * .002, '#5f9140', 5);
  const n = 7 + Math.round(9 * c.veg);
  for (let k = 0; k < n; k++) { const t = .12 + .86 * (k + .5) / n; spray(c, p(t), k * 2.4, (.36 - t * .12) * (.5 + .5 * c.veg), k % 2 ? ['#4f8f3d', '#62a249', '#77b456'] : ['#437f37', '#549443', '#69a64d']); }
  if (!size) return;
  for (let k = 0; k < 6; k++) {
    // two or three fruits hang on each truss; the lowest ripen first
    const t = .28 + k * .125, a = k * 2.4 + 1.2, o = p(t), knee = at(o, a, .13, .02);
    g.cyl(o, knee, .008, '#6f9f48', 3);
    for (let j = 0; j < 3 - (k > 3 ? 1 : 0); j++) {
      const q = .058 * size * r.uniform(.9, 1.12), f = at(knee, a + (j - 1) * 1.1, .045, -.045 - (j % 2) * .055), col = c.bloom && k === 5 ? '#f2a03c' : ripen(c, k % 2 ? '#e2412f' : '#ee5335');
      g.ell(f[0], f[1], f[2], q, q * .88, q, col, 8, 5);
      for (let i = 0; i < 5; i++) { const b = i * 1.257; g.tri(at(f, b - .4, q * .25, q * .86), at(f, b, q * .85, q * .8), at(f, b + .4, q * .25, q * .86), '#5b9a3f'); }
    }
  }
  if (!c.bloom) for (let k = 0; k < 5; k++) starFlower(g, r, at(p(.4 + k * .12), k * 2.4 + .4, .13, .03), [Math.cos(k * 2.4), .3, Math.sin(k * 2.4)], .035, '#ffd84f', '#e59a2c');
}

function eggplant(c: CropCtx) {
  const { g, r } = c, h = .2 + .5 * c.veg, size = swell(c);
  g.cyl([0, 0, 0], [.02, h, 0], .028, '#6a5a57', 6, .018);
  const limbs = 5;
  for (let k = 0; k < limbs; k++) {
    const a = k / limbs * 6.283 + .5, y = h * (.45 + (k % 2) * .16), tip = at([0, y, 0], a, .22 * (.4 + .6 * c.veg), h * .42);
    g.cyl([0, y, 0], tip, .015, '#6d6358', 5, .009);
    for (let j = 0; j < 5; j++) blade(c, j ? tip : at([0, y, 0], a, .12, .06), a + (j - 2) * .95, { reach: .25 * (.5 + .5 * c.veg), rise: .05 + .03 * j, width: .12 * (.5 + .5 * c.veg), curl: .95, tones: (j + k) % 2 ? ['#4f8b4c', '#62a058', '#79b166'] : ['#437c45', '#548f4f', '#6ba35c'], rib: '#8d6fa8', ribW: .008 }, 4);
    if (!size || k === 4) continue;
    // glossy fruit hanging clear of the leaves, fatter toward the tip
    const top = at([0, y + h * .2, 0], a + .35, .27, 0), len = .27 * size, w = .062 * (.6 + .4 * size), lean = (t: number): V3 => at([top[0], top[1] - len * t, top[2]], a, .035 * t, 0);
    g.cyl(tip, top, .008, '#5f8b46', 4);
    const prof = [.45, .72, .9, 1.02, .98, .6, .12], cols = [ripen(c, '#5b3286', '#a78bb8'), ripen(c, '#6d3f9c', '#b59bc6'), ripen(c, '#8757b5', '#c3add2')];
    for (let i = 0; i < prof.length - 1; i++) for (let m = 0; m < 8; m++) {
      const o0 = lean(i / 6), o1 = lean((i + 1) / 6), b0 = m * .7854, b1 = b0 + .7854;
      g.quad(at(o0, b0, w * prof[i], 0), at(o0, b1, w * prof[i], 0), at(o1, b1, w * prof[i + 1], 0), at(o1, b0, w * prof[i + 1], 0), m === 2 ? cols[2] : cols[(i + m) % 2]);
    }
    for (let m = 0; m < 5; m++) { const b = m * 1.257; g.tri(at(top, b - .55, w * .3, .012), at(top, b, w * .86, -len * .24), at(top, b + .55, w * .3, .012), '#5f9b47'); }
  }
  if (c.bud || c.bloom) for (let k = 0; k < 3; k++) starFlower(g, r, at([0, h * 1.12, 0], k * 2.1 + .2, .17, 0), [Math.cos(k * 2.1), .7, Math.sin(k * 2.1)], .05, '#b690dc', '#ffd24f');
}

function corn(c: CropCtx) {
  const { g, r } = c, size = swell(c);
  for (const [j, o] of places(c, 3, .2).entries()) {
    const h = (.22 + 1.18 * c.veg) * r.uniform(.93, 1.03) * (j === 1 ? .94 : 1), turn = r.uniform(0, 6);
    for (let i = 0; i < 4; i++) g.cyl([o[0], h * i / 4, o[2]], [o[0], h * (i + 1) / 4 + .004, o[2]], .021 - i * .0025, i % 2 ? '#86b04e' : '#769f45', 6);
    const n = 4 + Math.round(5 * c.veg);
    for (let k = 0; k < n; k++) blade(c, [o[0], h * (.1 + .8 * k / n), o[2]], turn + k * 3.3 + r.uniform(-.25, .25), { reach: (.37 - .018 * k) * (.55 + .45 * c.veg), rise: .25 * (.5 + .5 * c.veg), width: .055 * (.6 + .4 * c.veg), curl: 1.1, tones: k % 2 ? ['#66a043', '#7ab34f', '#92c55e'] : ['#58923c', '#6aa447', '#80b754'], rib: '#cfe49c', ribW: .006 }, 5);
    if (!size) continue;
    for (let k = 0; k < 7; k++) { const a = k * 2.4, tip = at([o[0], h, o[2]], a, .035 + k * .011, .17 - k * .012); g.cyl([o[0], h, o[2]], tip, .008, k % 2 ? '#e2bd5f' : '#d0a54c', 3, .012); }
    // one ear leaning off the stalk, its husk peeled back when ripe
    const a = turn + 1.6 + j * .4, y = h * .5, len = .27 * size, w = .05 * (.6 + .4 * size);
    const e = (t: number, b: number, q: number): V3 => { const m = at([o[0], y + len * t * .93, o[2]], a, .03 + len * t * .42, 0); return at(m, b, q, 0); };
    const prof = [.7, 1, 1, .92, .7, .18];
    for (let i = 0; i < 5; i++) for (let m = 0; m < 8; m++) { const b0 = m * .7854, b1 = b0 + .7854; g.quad(e(i / 5, b0, w * prof[i]), e((i + 1) / 5, b0, w * prof[i + 1]), e((i + 1) / 5, b1, w * prof[i + 1]), e(i / 5, b1, w * prof[i]), c.bloom ? ((i + m) % 2 ? '#ffd23f' : '#f6bd2c') : (m % 2 ? '#a4cb5f' : '#93bd52')); }
    for (let m = 0; m < 5; m++) {
      const b = m * 1.257 + .3, open = c.bloom ? 1.75 : 1.12, reach = c.bloom ? .78 : 1.02;
      g.quad(e(-.04, b - .7, w * .75), e(reach * .5, b - .5, w * open * .9), e(reach, b, w * open * (c.bloom ? 1.2 : .5)), e(reach * .5, b + .5, w * open * .9), m % 2 ? '#a6cd63' : '#8fbd50');
    }
    for (let m = 0; m < 5; m++) g.cyl(e(1, 0, 0), at(e(1.16, 0, 0), m * 1.257, .035, m % 2 ? .02 : -.02), .005, '#b5713e', 3);
  }
}

function pumpkin(c: CropCtx) {
  const { g, r } = c, s = .35 + .65 * c.veg, size = swell(c), turn = r.uniform(-.3, .3);
  const fruits: [number, number, number][] = [[-.19, .1, .205], [.23, -.12, .165]];
  // vines wander over the bed and curl at their ends
  for (let k = 0; k < 4; k++) {
    let a = turn + k * 1.571 + .5, q: V3 = [0, .02, 0];
    for (let i = 0; i < 6; i++) { a += Math.sin(i * 1.3 + k) * .4; const w: V3 = [q[0] + Math.cos(a) * .075 * s, .03 + .02 * Math.sin(i * 2), q[2] + Math.sin(a) * .075 * s]; g.cyl(q, w, .014, '#6c9f43', 5); q = w; }
  }
  const n = 5 + Math.round(6 * c.veg);
  for (let k = 0; k < n; k++) {
    // round, notched leaves held up on hollow stalks
    const a = turn + k * 2.4, q = (.15 + .25 * Math.sqrt((k + .5) / n)) * s, h = (.13 + (k % 3) * .055) * s, top = at([0, 0, 0], a, q, h), w = r.uniform(.115, .15) * s, tones = k % 2 ? ['#5a9a40', '#6cab4a'] : ['#4c8a3a', '#5f9d43'], m = 9;
    g.cyl(at([0, 0, 0], a, q * .8, 0), top, .01, '#8ab75a', 4);
    const rim = (i: number): V3 => { const b = a + Math.PI + .35 + i / m * 5.58, z = w * (i % 2 ? 1.08 : .86); return at([top[0], top[1] + .02, top[2]], b, z, -.035 + (i % 2) * .02); };
    for (let i = 0; i < m; i++) g.tri(top, rim(i + 1), rim(i), tones[i % 2]);
    for (const b of [-.8, 0, .8]) { const e = at(top, a + b, w * .8, .01), l = at(top, a + b + 1.5708, .006, .012), m0 = at(top, a + b - 1.5708, .006, .012); g.tri(l, e, m0, '#a9cf74'); }
  }
  if (size) for (const [x, z, rad] of fruits) {
    const w = rad * (.35 + .65 * size), main = ripen(c, '#f0842b', '#9dbb58');
    gourd(g, r, [x, w * .7, z], w, .78, [mixHex(main, '#a8481a', .4), main, mixHex(main, '#ffc266', .35)]);
    g.tube([[x, w * 1.28, z], [x + .012, w * 1.28 + .05, z], [x + .045, w * 1.28 + .085, z + .015]], .021, '#7d8f47', 5);
  }
  if (c.bud || c.bloom) for (let k = 0; k < 2; k++) {
    const o = at([0, 0, 0], turn + 2.1 + k * 2.6, .3 * s, .17 * s), top: V3 = [o[0], o[1] + .06, o[2]];
    g.cyl([o[0], .02, o[2]], o, .009, '#7fae50', 4); starFlower(g, r, top, [.2, 1, .5], .075, '#ffbe3a', '#e08a28'); g.cone(o[0], o[1], o[2], .02, .07, '#ffab2e', 5, .034);
  }
}

export const CROP_BUILDERS: Record<CropId, (c: CropCtx) => void> = {
  lettuce, cabbage, carrot: (c) => roots(c, 'carrot'), radish: (c) => roots(c, 'radish'), tomato, eggplant, corn, pumpkin,
};
