// One paint pass for the supplied models as they load. Their vertex paint was baked from soft pictures: colours bleed
// across big faces, shade is burnt in, timber leans orange, stone lilac and moss olive. Here those
// tones move to the garden's palette and plain walls get one clean colour per face, so buildings, props and planting
// look like one set.
import { seasonAt } from './seasons';
import { BufferAttribute, Color, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { Season } from './scenery';

export interface Finish {
  /** Move timber, stone and moss to the garden's palette. */
  palette: boolean;
  /** Give big faces one tone each: for plain walls and roofs, not for painted stripes and planks. */
  crisp: boolean;
  /** Move timber as well (not autumn leaves). */
  timber: boolean;
  /** The model brings its own patch of grass, which follows the season with the lawn round it. */
  turf?: boolean;
  /** How far baked shade is opened up, 0..1. */
  lift: number;
}

/** What a model file gets, or null for models that keep their own paint. */
export function finishFor(url: string): Finish | null {
  const at = /models\/([a-z]+)\/([\w-]+)/.exec(url);
  if (!at) return null;
  const [, set, name] = at;
  // the main cottages are repainted face by face (shell-paint.ts); animals and rooms are already clean
  if (/^cottage-lv/.test(name) || /^(dog|pets|fish)$/.test(set) || (set === 'interior' && name !== 'cottage-shell') || /^(cow|hen|pig)$/.test(name)) return null;
  if (set === 'island') return { palette: false, timber: false, crisp: false, lift: .3 }; // the volcano keeps its embers
  if (set === 'snow') return { palette: false, timber: false, crisp: false, lift: .15 };
  return { palette: true, turf: /^(coop|pigsty|swing|cottage-guest)$/.test(name) || set === 'gate', timber: set !== 'trees', crisp: /^(terminal|tower|observatory|woodshop|cottage-guest)$/.test(name), lift: set === 'gate' || set === 'trees' ? .12 : .3 };
}

const hsl = { h: 0, s: 0, l: 0 };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 inside the hue band (degrees), fading to 0 over `soft` degrees on either side. */
const band = (h: number, from: number, to: number, soft: number) => ramp(h, from - soft, from) * (1 - ramp(h, to, to + soft));

/** One supplied colour in the garden's palette. */
export function finishColor(c: Color, f: Finish): Color {
  c.getHSL(hsl, 'srgb');
  let h = hsl.h * 360, { s, l } = hsl;
  l = mix(l, l ** .78, f.lift);
  if (f.palette) {
    // honey timber instead of mustard
    const wood = band(h, 20, 44, 5) * ramp(s, .5, .7) * (1 - ramp(l, .58, .7)) * (f.timber ? 1 : 0);
    h = mix(h, 28, wood * .7); s = mix(s, Math.min(s, .5), wood * .85);
    // warm stone and plaster instead of lilac grey
    const stone = band(h < 60 ? h + 360 : h, 225, 374, 12) * (1 - ramp(s, .22, .36));
    if (stone > .3) h = 34;
    s = mix(s, .15, stone);
    // fresh leaves instead of olive
    const moss = band(h, 54, 84, 5) * ramp(s, .3, .5) * (1 - ramp(l, .56, .7));
    h = mix(h, 94, moss * .8); s = mix(s, Math.min(s, .56), moss); l = mix(l, l * 1.06 + .02, moss);
  }
  return c.setHSL(h / 360, Math.min(1, s), Math.min(1, l), 'srgb');
}

/** Grass painted into a model, turned to the lawn's autumn olive or winter straw. */
export function seasonTurf(c: Color, season: Season): Color {
  if (season !== 'autumn' && season !== 'winter') return c;
  c.getHSL(hsl, 'srgb');
  const h = hsl.h * 360, k = band(h, 72, 150, 12) * ramp(hsl.s, .15, .3), [hue, s] = season === 'winter' ? [66, .36] : [62, .44];
  return c.setHSL(mix(h, hue, k) / 360, mix(hsl.s, Math.min(hsl.s, s), k), hsl.l + (season === 'winter' ? .05 : .02) * k, 'srgb');
}

/** Largest corner-to-corner colour difference in a face that still reads as one tone. */
const SAME = .1;

/**
 * Gives every sizeable face whose corners disagree the colour most of it wears. Only those faces get corners of their
 * own; the rest of the mesh stays indexed, so a cleaned model costs little more memory than the supplied one.
 */
export function crispFaces(geo: BufferGeometry, minEdge: number) {
  const paint = geo.getAttribute('color'), pos = geo.getAttribute('position'), index = geo.index;
  if (!index || !paint || Object.keys(geo.morphAttributes).length || geo.groups.length) return 0;
  const p = [new Vector3(), new Vector3(), new Vector3()], c = [new Color(), new Color(), new Color()];
  const gap = (a: Color, b: Color) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
  const faces: number[] = [], tone: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    for (let k = 0; k < 3; k++) c[k].fromBufferAttribute(paint, index.getX(i + k)).convertLinearToSRGB();
    const ab = gap(c[0], c[1]), bc = gap(c[1], c[2]), ca = gap(c[2], c[0]);
    if (Math.max(ab, bc, ca) < SAME) continue;
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index.getX(i + k));
    if (Math.max(p[0].distanceToSquared(p[1]), p[1].distanceToSquared(p[2]), p[2].distanceToSquared(p[0])) < minEdge * minEdge) continue;
    // the corner nearest the other two speaks for the face; between two, the lighter (dark ones are baked shade)
    const cost = [ab + ca, ab + bc, bc + ca].map((v, k) => v - (c[k].r + c[k].g + c[k].b) * .04);
    faces.push(i); tone.push(index.getX(i + cost.indexOf(Math.min(...cost))));
  }
  if (!faces.length) return 0;
  const from = pos.count, total = from + faces.length * 3;
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.getAttribute(name) as BufferAttribute, n = a.itemSize;
    const next = new BufferAttribute(new (a.array.constructor as Float32ArrayConstructor)(total * n), n, a.normalized);
    for (let i = 0; i < from; i++) for (let k = 0; k < n; k++) next.setComponent(i, k, a.getComponent(i, k));
    faces.forEach((at, f) => {
      for (let v = 0; v < 3; v++) for (let k = 0; k < n; k++) next.setComponent(from + f * 3 + v, k, a.getComponent(name === 'color' ? tone[f] : index.getX(at + v), k));
    });
    geo.setAttribute(name, next);
  }
  const order = new (total > 65535 ? Uint32Array : Uint16Array)(index.count);
  for (let i = 0; i < index.count; i++) order[i] = index.getX(i);
  faces.forEach((at, f) => { for (let v = 0; v < 3; v++) order[at + v] = from + f * 3 + v; });
  geo.setIndex(new BufferAttribute(order, 1));
  return faces.length;
}

/** Cleans a freshly loaded model in place. Textured parts keep their pictures. */
export function finishModel(url: string, root: Object3D) {
  const finish = finishFor(url);
  if (!finish) return;
  const c = new Color(), done = new Set<BufferGeometry>(), season = seasonAt().season;
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const geo = node.geometry as BufferGeometry, paint = geo.getAttribute('color');
    const mats = (Array.isArray(node.material) ? node.material : [node.material]) as MeshStandardMaterial[];
    if (!paint || done.has(geo) || mats.some(m => m.map)) return;
    done.add(geo);
    geo.computeBoundingSphere();
    if (finish.crisp) crispFaces(geo, geo.boundingSphere!.radius * .035);
    const src = geo.getAttribute('color'), out = new BufferAttribute(new Uint8Array(src.count * 4), 4, true);
    for (let i = 0; i < src.count; i++) {
      finishColor(c.fromBufferAttribute(src, i), finish);
      if (finish.turf) seasonTurf(c, season);
      out.setXYZW(i, c.r, c.g, c.b, src.itemSize > 3 ? src.getW(i) : 1);
    }
    geo.setAttribute('color', out);
  });
}
