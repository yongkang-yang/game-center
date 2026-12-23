import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Shape, TorusGeometry, Vector3,
} from 'three';
import { Geo, Rand } from './artisan';
import { IVY, ivyLeaf, starFlower } from './island-mesh';
import { leafyBush, plantingSeason } from './planting';

/**
 * Crisp window and door kits laid over the AI-generated Lv2/Lv3 cottage shells.
 *
 * The shells carry their openings only as vertex paint, which reads as soft blobs up close. Each kit
 * covers one painted opening with a stone surround, a recessed wooden frame, muntins, a sill and a
 * separate glass pane that glows at night. Positions come from orthographic raycast scans of the
 * shell GLBs in glTF space (see games/garden/scripts/blender/facade_scan.py).
 */
export type Facade = 'front' | 'back' | 'left' | 'right';
export interface Opening {
  name: string;
  facade: Facade;
  kind: 'window' | 'door';
  /** Centre along the facade: x for front/back, z for left/right. */
  u: number;
  /** Bottom of the clear opening. */
  y0: number;
  w: number;
  h: number;
  top: 'arch' | 'flat' | 'round';
  /** Facade plane: z for front/back, x for left/right. */
  wall: number;
  /** Outermost shell point inside the full glass outline (ignoring porch railings), along the `wall` axis. */
  paint: number;
  /** Hang a flower box under the sill. */
  planter?: boolean;
}

const ROT: Record<Facade, number> = { front: 0, back: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 };
const OUT: Record<Facade, number> = { front: 1, back: -1, right: 1, left: -1 };

const DRESSED = ['#efe4cd', '#e6d8bd', '#f3e9d5', '#dfd0b2', '#eadcc2'], STONE_SHADE = '#ddd0b8', KEYSTONE = '#f6eddb';
const FRAME = '#9a5b30', SASH = '#c98a50';
const BLOOMS = ['#f28fae', '#fff6ea', '#e8637f', '#ffd257', '#b48be0'];
const PLANKS = ['#8b5230', '#9c5f38', '#a96a40', '#93583a'], DOOR_SEAM = '#5a3018', IRON = '#3e3a38', BRASS = '#e0b552';

/** Measured from cottage-lv2.glb (glTF space, before the runtime uniform scale). */
export const LV2_OPENINGS: readonly Opening[] = [
  { name: 'front-gable', facade: 'front', kind: 'window', u: .02, y0: 1.249, w: .30, h: .40, top: 'arch', wall: .859, paint: .838 },
  { name: 'front-gable-left', facade: 'front', kind: 'window', u: -1.196, y0: 1.009, w: .11, h: .15, top: 'arch', wall: .860, paint: .864 },
  { name: 'front-gable-right', facade: 'front', kind: 'window', u: 1.255, y0: 1.009, w: .11, h: .15, top: 'arch', wall: .861, paint: .865 },
  { name: 'front-wing-left', facade: 'front', kind: 'window', u: -1.188, y0: .504, w: .22, h: .28, top: 'arch', wall: .886, paint: .865, planter: true },
  { name: 'front-wing-right', facade: 'front', kind: 'window', u: 1.243, y0: .504, w: .23, h: .28, top: 'arch', wall: .886, paint: .864, planter: true },
  { name: 'front-tower', facade: 'front', kind: 'window', u: -.46, y0: 2.088, w: .15, h: .15, top: 'round', wall: .267, paint: .284 },
  { name: 'front-door', facade: 'front', kind: 'door', u: .037, y0: .17, w: .35, h: .63, top: 'arch', wall: .920, paint: .936 },
  { name: 'back-tower', facade: 'back', kind: 'window', u: -.47, y0: 2.096, w: .14, h: .14, top: 'round', wall: -.204, paint: -.219 },
  { name: 'back-gable', facade: 'back', kind: 'window', u: .02, y0: 1.616, w: .15, h: .27, top: 'flat', wall: -.429, paint: -.430 },
  { name: 'back-centre', facade: 'back', kind: 'window', u: .04, y0: .501, w: .27, h: .31, top: 'arch', wall: -.452, paint: -.425 },
  { name: 'back-gable-left', facade: 'back', kind: 'window', u: -1.18, y0: 1.009, w: .11, h: .15, top: 'arch', wall: -.424, paint: -.427 },
  { name: 'back-gable-right', facade: 'back', kind: 'window', u: 1.26, y0: 1.009, w: .10, h: .15, top: 'arch', wall: -.424, paint: -.427 },
  { name: 'left-tower', facade: 'left', kind: 'window', u: .03, y0: 2.096, w: .13, h: .13, top: 'round', wall: -.683, paint: -.701 },
  { name: 'left-gable', facade: 'left', kind: 'window', u: .145, y0: 1.021, w: .13, h: .18, top: 'arch', wall: -1.560, paint: -1.563 },
  { name: 'right-gable', facade: 'right', kind: 'window', u: .153, y0: 1.021, w: .12, h: .16, top: 'arch', wall: 1.610, paint: 1.609 },
];

/** Measured from cottage-lv3.glb (glTF space, before the runtime uniform scale). */
export const LV3_OPENINGS: readonly Opening[] = [
  { name: 'front-gable', facade: 'front', kind: 'window', u: -.073, y0: 1.203, w: .22, h: .32, top: 'arch', wall: 1.059, paint: 1.025 },
  { name: 'front-dormer-left', facade: 'front', kind: 'window', u: -.708, y0: 1.562, w: .11, h: .18, top: 'arch', wall: .929, paint: .919 },
  { name: 'front-dormer-right', facade: 'front', kind: 'window', u: .567, y0: 1.565, w: .11, h: .18, top: 'arch', wall: .926, paint: .927 },
  { name: 'front-wing-left', facade: 'front', kind: 'window', u: -.758, y0: .395, w: .14, h: .25, top: 'arch', wall: .949, paint: .930, planter: true },
  { name: 'front-wing-right', facade: 'front', kind: 'window', u: 1.396, y0: .395, w: .13, h: .25, top: 'arch', wall: .889, paint: .868, planter: true },
  { name: 'front-door', facade: 'front', kind: 'door', u: -.081, y0: .17, w: .30, h: .66, top: 'arch', wall: 1.054, paint: 1.025 },
  { name: 'front-gable-right', facade: 'front', kind: 'window', u: 1.545, y0: 1.07, w: .11, h: .11, top: 'round', wall: .895, paint: .895 },
  { name: 'back-gable', facade: 'back', kind: 'window', u: -.057, y0: 1.17, w: .22, h: .31, top: 'arch', wall: -.559, paint: -.575 },
  { name: 'back-door', facade: 'back', kind: 'door', u: -.068, y0: .31, w: .27, h: .46, top: 'arch', wall: -.551, paint: -.553 },
  { name: 'back-wing-left', facade: 'back', kind: 'window', u: -.766, y0: .395, w: .16, h: .25, top: 'arch', wall: -.554, paint: -.535, planter: true },
  { name: 'back-dormer-left', facade: 'back', kind: 'window', u: -.71, y0: 1.565, w: .11, h: .175, top: 'arch', wall: -.329, paint: -.327 },
  { name: 'back-dormer-right', facade: 'back', kind: 'window', u: .565, y0: 1.565, w: .11, h: .175, top: 'arch', wall: -.329, paint: -.329 },
  { name: 'left-wing', facade: 'left', kind: 'window', u: .486, y0: .395, w: .17, h: .27, top: 'arch', wall: -1.568, paint: -1.554, planter: true },
  { name: 'right-wing', facade: 'right', kind: 'window', u: .489, y0: .395, w: .16, h: .25, top: 'arch', wall: 1.782, paint: 1.770, planter: true },
];

const rise = (o: Opening) => o.top === 'arch' ? Math.min(o.w / 2, o.h * .5) : 0;

/** The opening outline in facade space (x across, y up from the sill), grown by `e`. */
function outline(o: Opening, e: number): Shape {
  const s = new Shape(), hw = o.w / 2 + e;
  if (o.top === 'round') {
    s.absarc(0, o.h / 2, Math.min(o.w, o.h) / 2 + e, 0, Math.PI * 2, false);
    return s;
  }
  s.moveTo(-hw, -e);
  s.lineTo(hw, -e);
  if (o.top === 'flat') {
    s.lineTo(hw, o.h + e);
    s.lineTo(-hw, o.h + e);
  } else {
    const r = rise(o);
    s.lineTo(hw, o.h - r);
    s.absellipse(0, o.h - r, hw, r + e, 0, Math.PI, false);
  }
  s.closePath();
  return s;
}

/** A flat band between two outlines, extruded from n0 to n1 along the facade normal. */
function ring(o: Opening, outer: number, inner: number, n0: number, n1: number): BufferGeometry {
  const shape = outline(o, outer);
  shape.holes.push(outline(o, inner));
  const g = new ExtrudeGeometry(shape, { depth: n1 - n0, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, n0);
  return g;
}

function bar(x: number, y: number, n: number, w: number, h: number, d: number, rotZ = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, n);
  return g;
}

/** A small round door knob facing out of the facade. */
function knob(x: number, y: number, n: number): BufferGeometry {
  return new CylinderGeometry(.013, .015, .012, 8).rotateX(Math.PI / 2).translate(x, y, n);
}

function facadeMatrix(o: Opening): Matrix4 {
  const m = new Matrix4().makeRotationY(ROT[o.facade]);
  return o.facade === 'front' || o.facade === 'back'
    ? m.setPosition(o.u, o.y0, o.wall)
    : m.setPosition(o.wall, o.y0, o.u);
}

/** Glass sits just proud of the painted recess, so no blurred paint shows through. */
const glassDepth = (o: Opening) => OUT[o.facade] * (o.paint - o.wall) + .006;

type Point = [number, number];
type Put = (g: BufferGeometry, color: string) => void;

/** A convex slab from n0 to n1 with chamfered front edges, so every stone and plank catches its own light. */
function slab(points: Point[], n0: number, n1: number, chamfer = .006): BufferGeometry {
  const cx = points.reduce((t, p) => t + p[0], 0) / points.length, cy = points.reduce((t, p) => t + p[1], 0) / points.length;
  const inner = points.map(([x, y]): Point => {
    const d = Math.hypot(x - cx, y - cy) || 1, k = Math.max(.4, 1 - chamfer * 1.3 / d);
    return [cx + (x - cx) * k, cy + (y - cy) * k];
  });
  const out: number[] = [], n = points.length;
  const tri = (a: Point, an: number, b: Point, bn: number, c: Point, cn: number) => out.push(a[0], a[1], an, b[0], b[1], bn, c[0], c[1], cn);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = points[i], q = points[j], e = n1 - chamfer;
    tri(p, n0, q, n0, q, e); tri(p, n0, q, e, p, e);
    tri(p, e, q, e, inner[j], n1); tri(p, e, inner[j], n1, inner[i], n1);
    if (i > 0 && i < n - 1) tri(inner[0], n1, inner[i], n1, inner[j], n1);
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(out, 3));
}
const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Separate dressed stones round an opening: alternating long and short blocks up the sides, wedges over the arch. */
function surround(o: Opening, put: Put, inner: number, width: number, n1: number, foot = -inner) {
  const hw = o.w / 2 + inner, r = rise(o), joint = .0035, back = -.07;
  const tone = (k: number) => DRESSED[(k * 7 + Math.round((o.u + o.y0) * 31) + 700) % DRESSED.length];
  const wedges = (cy: number, rx: number, ry: number, from: number, to: number, n: number, key: number) => {
    for (let k = 0; k < n; k++) {
      const a0 = from + (to - from) * k / n, a1 = from + (to - from) * (k + 1) / n, isKey = k === key;
      const w = width * (isKey ? 1.32 : 1), ja = joint / rx;
      const at = (a: number, e: number): Point => [Math.cos(a) * (rx + e), cy + Math.sin(a) * (ry + e)];
      put(slab([at(a0 + ja, 0), at(a0 + ja, w), at(a1 - ja, w), at(a1 - ja, 0)], back, n1 + (isKey ? .014 : 0)), isKey ? KEYSTONE : tone(k));
    }
  };
  if (o.top === 'round') { wedges(o.h / 2, hw, hw, 0, Math.PI * 2, 10, -1); return; }
  const top = o.top === 'flat' ? o.h + inner : o.h - r, rows = Math.max(2, Math.round((top - foot) / .075));
  for (let k = 0; k < rows; k++) {
    const y0 = foot + (top - foot) * k / rows + joint, y1 = foot + (top - foot) * (k + 1) / rows - joint, w = width * (k % 2 ? .82 : 1.12);
    put(slab(box(hw, y0, hw + w, y1), back, n1), tone(k));
    put(slab(box(-hw - w, y0, -hw, y1), back, n1), tone(k + 3));
  }
  if (o.top === 'flat') {
    for (const [x0, x1, k] of [[-hw - width, -.03, 1], [.03, hw + width, 2]] as const) put(slab(box(x0, top + joint, x1, top + width), back, n1), tone(k));
    put(slab([[-.024, top], [.024, top], [.034, top + width * 1.25], [-.034, top + width * 1.25]], back, n1 + .012), KEYSTONE);
  } else {
    const n = o.w < .13 ? 5 : o.w < .2 ? 7 : 9;
    wedges(o.h - r, hw, r + inner, 0, Math.PI, n, (n - 1) / 2);
  }
}

/** Half the clear width at a height above the sill. */
function halfWidth(o: Opening, y: number): number {
  if (o.top === 'round') { const q = Math.min(o.w, o.h) / 2; return Math.sqrt(Math.max(0, q * q - (y - o.h / 2) ** 2)); }
  const r = rise(o), over = y - (o.h - r);
  return o.top === 'arch' && over > 0 ? o.w / 2 * Math.sqrt(Math.max(0, 1 - (over / r) ** 2)) : o.w / 2;
}

/** Lamp-lit glass: warm at the sill, deeper amber towards the head, with curtains and a slanted glint. */
function pane(o: Opening, ng: number, glass: Put) {
  const flat = (points: Point[], n: number) => {
    const out: number[] = [];
    for (let i = 1; i < points.length - 1; i++) for (const p of [points[0], points[i], points[i + 1]]) out.push(p[0], p[1], n);
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(out, 3));
  };
  const rows = 10, tones = ['#ffdc95', '#ffe2a2', '#ffe4a8', '#ffdf9c', '#ffd88e', '#fbcf80', '#f5c372', '#edb766', '#e5ab5c', '#dda053'];
  for (let k = 0; k < rows; k++) {
    const y0 = o.h * k / rows, y1 = o.h * (k + 1) / rows, a = halfWidth(o, y0), b = halfWidth(o, y1);
    glass(flat([[-a, y0], [a, y0], [b, y1], [-b, y1]], ng), tones[k]);
  }
  if (o.w < .13 || o.top === 'round') return;
  const hw = o.w / 2, top = o.top === 'arch' ? o.h - rise(o) : o.h, tie = top * .42;
  for (const side of [-1, 1]) {
    const x = (t: number) => side * (hw - o.w * t), edge = side * hw;
    const cloth = (y0: number, t0: number, y1: number, t1: number, color: string) => {
      const p: Point[] = [[edge, y0], [x(t0), y0], [x(t1), y1], [edge, y1]];
      glass(flat(side < 0 ? p : p.reverse(), ng + .0015), color);
      const q: Point[] = [[x(t0 * .5), y0], [x(t0), y0], [x(t1), y1], [x(t1 * .5), y1]];
      glass(flat(side < 0 ? q : q.reverse(), ng + .0022), '#fff6e2');
    };
    cloth(tie, .1, top, .27, '#f7e3c2'); cloth(0, .19, tie, .1, '#f1dab4');
  }
  glass(flat([[-hw * .1, top * .12], [hw * .16, top * .12], [hw * .5, top * .86], [hw * .24, top * .86]], ng + .003), '#fff1c6');
}

function addWindow(o: Opening, put: Put, glass: Put) {
  const ng = glassDepth(o), face = Math.max(0, ng), small = o.w < .13;
  const frame = small ? .022 : .03, bw = small ? .012 : .016;
  pane(o, ng, glass);
  surround(o, put, frame - .004, small ? .036 : .062, face + .026);
  put(ring(o, frame, .002, ng - .006, ng + .028), FRAME);
  put(ring(o, .002, small ? -.01 : -.014, ng - .002, ng + .017), SASH);
  if (o.top === 'round') {
    const d = Math.min(o.w, o.h);
    put(bar(0, o.h / 2, ng + .009, bw, d, .014), SASH);
    put(bar(0, o.h / 2, ng + .009, d, bw, .014), SASH);
    return;
  }
  const r = rise(o), spring = o.top === 'flat' ? o.h : o.h - r, bars = Math.max(1, Math.round(spring / .1));
  put(bar(0, spring / 2, ng + .012, bw * 1.35, spring, .02), FRAME);
  for (let k = 1; k <= bars; k++) if (k < bars || o.top === 'arch') put(bar(0, spring * k / bars, ng + .009, o.w, k === bars ? bw * 1.3 : bw, .014), k === bars ? FRAME : SASH);
  if (o.top === 'arch') for (const a of small ? [0] : [-.72, 0, .72]) {
    const reach = 1 / Math.hypot(Math.sin(a) / (o.w / 2), Math.cos(a) / r);
    put(bar(Math.sin(a) * reach / 2, spring + Math.cos(a) * reach / 2, ng + .009, bw * .85, reach, .014, -a), SASH);
  }
  // a thick sill on two corbels
  const sw = o.w / 2 + frame + (small ? .045 : .075), sy = -frame + .004, sh = small ? .024 : .034;
  put(slab(box(-sw, sy - sh, sw, sy), -.06, face + (small ? .04 : .056)), KEYSTONE);
  if (!small) for (const side of [-1, 1]) put(slab(box(side * sw * .7 - .016, sy - sh - .032, side * sw * .7 + .016, sy - sh), -.06, face + .036), STONE_SHADE);
}

/** A slatted planter hung under a sill, spilling flowers. */
function addFlowerBox(o: Opening, geo: Geo, put: Put, m: Matrix4) {
  const r = new Rand(Math.round((o.u + 9) * 100)), w = o.w + .1, y = -.075, d = .075, n = Math.max(0, glassDepth(o)) + .05;
  put(slab(box(-w / 2, y - .055, w / 2, y), n - .02, n + d, .005), PLANKS[0]);
  put(slab(box(-w / 2 - .008, y - .012, w / 2 + .008, y + .006), n - .02, n + d + .008, .004), PLANKS[2]);
  for (const side of [-1, 1]) put(slab(box(side * w * .3 - .008, y - .055, side * w * .3 + .008, y), n + d - .01, n + d + .008, .003), IRON);
  const count = Math.max(3, Math.round(w / .075)), at = new Vector3(), out = new Vector3(0, 0, 1).transformDirection(m);
  for (let k = 0; k < count; k++) {
    at.set(-w / 2 + w * (k + .5) / count, y, n + d * .45).applyMatrix4(m);
    leafyBush(geo, r, [at.x, at.y + .008, at.z], [.042, .034, .036], undefined, [], 1, true);
    if (plantingSeason() !== 'winter') for (let j = 0; j < 3; j++) {
      const a = r.uniform(0, 6.283), tone = r.choice(BLOOMS);
      starFlower(geo, r, [at.x + Math.cos(a) * .026, at.y + r.uniform(.034, .052), at.z + Math.sin(a) * .022 + out.z * .012], [out.x + Math.cos(a) * .4, .7, out.z + Math.sin(a) * .4], r.uniform(.024, .034), tone);
    }
    for (let j = 0; j < 3; j++) {
      at.set(-w / 2 + w * r.random(), y - r.uniform(0, .035), n + d + .01).applyMatrix4(m);
      ivyLeaf(geo, [at.x, at.y, at.z], [r.uniform(-.3, .3), -1, 0], [out.x, .2, out.z], r.uniform(.03, .045), r.choice(IVY[plantingSeason()]), r.choice(IVY[plantingSeason()]));
    }
  }
}

function addDoor(o: Opening, put: Put, glass: Put) {
  const ng = glassDepth(o), face = Math.max(0, ng), r = rise(o), spring = o.h - r, hw = o.w / 2;
  surround(o, put, .016, .07, face + .034, 0);
  put(ring(o, .018, -.006, ng - .006, ng + .036), FRAME);
  put(slab(box(-hw - .1, -.03, hw + .1, .004), -.06, face + .085), KEYSTONE);
  // arched leaves of upright planks
  const per = o.w > .32 ? 4 : 3;
  for (const side of [-1, 1]) for (let k = 0; k < per; k++) {
    const x0 = side * (.004 + (hw - .004) * k / per), x1 = side * (.004 + (hw - .004) * (k + 1) / per) - side * .0025, a = Math.min(x0, x1), b = Math.max(x0, x1);
    put(slab([[a, .004], [b, .004], [b, halfHeight(o, b)], [a, halfHeight(o, a)]], ng, ng + .022, .004), PLANKS[(k * 2 + (side > 0 ? 1 : 0)) % PLANKS.length]);
  }
  put(bar(0, (o.h - .01) / 2, ng + .02, .014, o.h - .012, .02), DOOR_SEAM);
  for (const side of [-1, 1]) {
    // a small glazed light in each leaf
    const cx = side * hw * .5, lw = hw * .44, y0 = spring * .7, y1 = spring + r * .42;
    const light: Point[] = [[cx - lw / 2, y0], [cx + lw / 2, y0], [cx + lw / 2, y1 - lw * .3], [cx, y1], [cx - lw / 2, y1 - lw * .3]];
    const grow = (e: number) => light.map(([x, y]): Point => { const my = (y0 + y1) / 2; return [x + Math.sign(x - cx) * e, y + Math.sign(y - my) * e]; });
    put(slab(grow(.012), ng + .01, ng + .029, .004), PLANKS[2]);
    glass(slab(light, ng + .02, ng + .031, .001), '#ffd88e');
    put(bar(cx, (y0 + y1) / 2, ng + .032, .006, y1 - y0, .006), FRAME);
    put(bar(cx, y0 + (y1 - y0) * .46, ng + .032, lw, .006, .006), FRAME);
    // strap hinges with a pointed tip, and a ring pull
    for (const hy of [spring * .16, spring * .56]) {
      const outer = side * (hw - .004), tip = side * hw * .22, h = .009, p: Point[] = [[outer, hy - h], [tip + side * .02, hy - h * .8], [tip, hy], [tip + side * .02, hy + h * .8], [outer, hy + h]];
      put(slab(side < 0 ? p : p.reverse(), ng + .018, ng + .028, .002), IRON);
    }
    put(knob(side * .026, spring * .4, ng + .03), BRASS);
    put(new TorusGeometry(.015, .0035, 5, 10).translate(side * .026, spring * .4 - .014, ng + .034), BRASS);
  }
}
/** Height of the opening's head above a point across it. */
function halfHeight(o: Opening, x: number): number {
  const r = rise(o);
  return o.h - r + r * Math.sqrt(Math.max(0, 1 - (x / (o.w / 2)) ** 2)) - .002;
}

/** A painted clock over the tower's modelled dial. */
export interface Clock { u: number; y: number; wall: number; r: number }
export const LV3_CLOCK: Clock = { u: 1.052, y: 2.155, wall: .85, r: .135 };
function addClock(c: Clock, put: Put, glass: Put) {
  const disc = (q: number, n0: number, n1: number, color: string, to: Put = put) => to(slab(Array.from({ length: 20 }, (_, k): Point => [Math.cos(k * Math.PI / 10) * q, Math.sin(k * Math.PI / 10) * q]), n0, n1, .005), color);
  disc(c.r * 1.16, -.05, .018, BRASS);
  disc(c.r, 0, .024, '#fff3d6', glass);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6, long = k % 3 === 0;
    put(bar(Math.sin(a) * c.r * .82, Math.cos(a) * c.r * .82, .026, long ? .011 : .006, long ? .026 : .016, .004, -a), IRON);
  }
  for (const [a, len, w] of [[-1.05, .5, .012], [.35, .74, .008]] as const) put(bar(Math.sin(a) * c.r * len / 2, Math.cos(a) * c.r * len / 2, .03, w, c.r * len, .005, -a), IRON);
  put(knob(0, 0, .034), BRASS);
}

/** A caged lamp on an iron bracket beside the front door; `z` is the front of the wall or post it hangs on. */
export interface WallLamp { x: number; y: number; z: number }
export const LV3_LAMPS: readonly WallLamp[] = [{ x: -.385, y: .72, z: 1.1 }, { x: .258, y: .72, z: 1.1 }];
export const LV2_LAMPS: readonly WallLamp[] = [{ x: -.34, y: .67, z: 1.2 }, { x: .41, y: .67, z: 1.2 }];
function addWallLamp(l: WallLamp, geo: Geo, glass: Geo) {
  const c = l.z + .075, h = .05, w = .03, t = .04;
  geo.box(l.x, l.y - .02, l.z + .006, .036, .15, .016, IRON);
  geo.cyl([l.x, l.y + .1, l.z], [l.x, l.y + .115, c], .007, IRON, 5);
  geo.cyl([l.x, l.y + .115, c], [l.x, l.y + h + .03, c], .005, IRON, 5);
  geo.cyl([l.x, l.y + h, c], [l.x, l.y + h + .045, c], .062, '#b9582f', 4, .012);
  geo.cyl([l.x, l.y - h - .014, c], [l.x, l.y - h, c], .03, IRON, 4, .044);
  glass.cyl([l.x, l.y - h, c], [l.x, l.y + h, c], w * 1.1, '#ffe2a2', 4, t * 1.15);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, x = Math.cos(a), z = Math.sin(a);
    geo.cyl([l.x + x * w * 1.15, l.y - h, c + z * w * 1.15], [l.x + x * t * 1.2, l.y + h, c + z * t * 1.2], .005, IRON, 4);
  }
}

/** Openings moved `by` further out, for the compact shell whose simplified walls bulge past the measured glass. */
export const proudOf = (openings: readonly Opening[], by: number): Opening[] => openings.map(o => ({ ...o, paint: o.paint + OUT[o.facade] * by }));

/** The front door kit, which also places the cottage's tap target. */
export function frontDoor(openings: readonly Opening[]): Opening {
  const door = openings.find(o => o.kind === 'door' && o.facade === 'front');
  if (!door) throw new Error('cottage openings need a front door');
  return door;
}

/** Night-glowing glass for the kits. `dayGlow` keeps the panes from reading as daytime lamps. */
export function openingGlass(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, emissive: '#ffb752', emissiveIntensity: .2, roughness: .3, flatShading: true });
  m.userData.dayGlow = .2;
  // the curtains and the shaded head of each pane keep their tones when the lamps are lit
  m.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb;'); };
  m.customProgramCacheKey = () => 'opening-glass';
  return m;
}

/** Adds the kits for a whole shell: one merged frame mesh group and one glass mesh. */
export function addCottageOpenings(shell: Group, glow: MeshStandardMaterial[], openings: readonly Opening[], name: string, clock?: Clock, lamps: readonly WallLamp[] = []) {
  const geo = new Geo(), glassGeo = new Geo();
  for (const o of openings) {
    const m = facadeMatrix(o);
    const put = (g: BufferGeometry, color: string) => { g.applyMatrix4(m); geo.append(g, color); };
    const glass = (g: BufferGeometry, color: string) => { g.applyMatrix4(m); glassGeo.append(g, color); };
    if (o.kind === 'door') addDoor(o, put, glass);
    else addWindow(o, put, glass);
    if (o.planter) addFlowerBox(o, geo, put, m);
  }
  for (const l of lamps) addWallLamp(l, geo, glassGeo);
  if (clock) {
    const m = new Matrix4().setPosition(clock.u, clock.y, clock.wall);
    addClock(clock, (g, color) => geo.append(g.applyMatrix4(m), color), (g, color) => glassGeo.append(g.applyMatrix4(m), color));
  }
  const frames = geo.toGroup({ receive: true });
  frames.name = `${name}-openings`;
  const material = openingGlass();
  glow.push(material);
  const pane = new Mesh(glassGeo.geometry('all') ?? new BufferGeometry(), material);
  pane.name = `${name}-glass`;
  shell.add(frames, pane);
}
