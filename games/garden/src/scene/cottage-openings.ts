import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Shape, ShapeGeometry,
} from 'three';
import { Geo, P } from './artisan';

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
}

const ROT: Record<Facade, number> = { front: 0, back: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 };
const OUT: Record<Facade, number> = { front: 1, back: -1, right: 1, left: -1 };

const STONE = '#eadfca', STONE_SHADE = '#ddd0b8', KEYSTONE = '#f2eadb';
const FRAME = '#b07a48', MUNTIN = P.woodlight;
const DOOR = '#8b5532', DOOR_PANEL = '#704022', DOOR_SEAM = '#542e17', IRON = '#3e3a38', BRASS = '#e0b552';

/** Measured from cottage-lv2.glb (glTF space, before the runtime uniform scale). */
export const LV2_OPENINGS: readonly Opening[] = [
  { name: 'front-gable', facade: 'front', kind: 'window', u: .02, y0: 1.249, w: .30, h: .40, top: 'arch', wall: .859, paint: .838 },
  { name: 'front-gable-left', facade: 'front', kind: 'window', u: -1.196, y0: 1.009, w: .11, h: .15, top: 'arch', wall: .860, paint: .864 },
  { name: 'front-gable-right', facade: 'front', kind: 'window', u: 1.255, y0: 1.009, w: .11, h: .15, top: 'arch', wall: .861, paint: .865 },
  { name: 'front-wing-left', facade: 'front', kind: 'window', u: -1.188, y0: .504, w: .22, h: .28, top: 'arch', wall: .886, paint: .865 },
  { name: 'front-wing-right', facade: 'front', kind: 'window', u: 1.243, y0: .504, w: .23, h: .28, top: 'arch', wall: .886, paint: .864 },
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
  { name: 'front-wing-left', facade: 'front', kind: 'window', u: -.758, y0: .395, w: .14, h: .25, top: 'arch', wall: .949, paint: .930 },
  { name: 'front-wing-right', facade: 'front', kind: 'window', u: 1.396, y0: .395, w: .13, h: .25, top: 'arch', wall: .889, paint: .868 },
  { name: 'front-door', facade: 'front', kind: 'door', u: -.081, y0: .17, w: .30, h: .66, top: 'arch', wall: 1.054, paint: 1.025 },
  { name: 'back-gable', facade: 'back', kind: 'window', u: -.057, y0: 1.17, w: .22, h: .31, top: 'arch', wall: -.559, paint: -.575 },
  { name: 'back-door', facade: 'back', kind: 'door', u: -.068, y0: .31, w: .27, h: .46, top: 'arch', wall: -.551, paint: -.553 },
  { name: 'back-wing-left', facade: 'back', kind: 'window', u: -.766, y0: .395, w: .16, h: .25, top: 'arch', wall: -.554, paint: -.535 },
  { name: 'back-dormer-left', facade: 'back', kind: 'window', u: -.71, y0: 1.565, w: .11, h: .175, top: 'arch', wall: -.329, paint: -.327 },
  { name: 'back-dormer-right', facade: 'back', kind: 'window', u: .565, y0: 1.565, w: .11, h: .175, top: 'arch', wall: -.329, paint: -.329 },
  { name: 'left-wing', facade: 'left', kind: 'window', u: .486, y0: .395, w: .17, h: .27, top: 'arch', wall: -1.568, paint: -1.554 },
  { name: 'right-wing', facade: 'right', kind: 'window', u: .489, y0: .395, w: .16, h: .25, top: 'arch', wall: 1.782, paint: 1.770 },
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

function addWindow(o: Opening, put: (g: BufferGeometry, color: string) => void, glass: (g: BufferGeometry) => void) {
  const ng = glassDepth(o), face = Math.max(0, ng);
  const frame = o.w < .13 ? .024 : .034, stone = o.w < .13 ? .028 : .038, bw = o.w < .13 ? .018 : .026;
  glass(new ShapeGeometry(outline(o, 0), 8).translate(0, 0, ng));
  put(ring(o, frame + stone, frame, -.02, face + .03), STONE);
  put(ring(o, frame, 0, ng - .006, ng + .024), FRAME);
  if (o.top === 'round') {
    const d = Math.min(o.w, o.h);
    put(bar(0, o.h / 2, ng + .011, bw, d, .018), MUNTIN);
    put(bar(0, o.h / 2, ng + .011, d, bw, .018), MUNTIN);
    put(bar(0, -frame - stone * .5, face + .03, stone * 1.6, stone * .8, .02), KEYSTONE);
    return;
  }
  const r = rise(o), spring = o.top === 'flat' ? o.h * .55 : o.h - r;
  put(bar(0, o.h / 2, ng + .011, bw, o.h, .018), MUNTIN);
  put(bar(0, spring, ng + .011, o.w, bw, .018), MUNTIN);
  // Sill and keystone
  const sw = o.w + 2 * (frame + stone) + .04;
  put(bar(0, -frame - stone + .012, face + .02, sw, .026, .07), STONE_SHADE);
  if (o.top === 'arch') put(bar(0, o.h + frame + stone * .45, face + .03, stone * 1.5, stone * 1.3, .022), KEYSTONE);
}

function addDoor(o: Opening, put: (g: BufferGeometry, color: string) => void, glass: (g: BufferGeometry) => void) {
  const ng = glassDepth(o), face = Math.max(0, ng);
  const r = rise(o), leafH = o.h - r, hw = o.w / 2;
  // Stone surround, keystone and threshold
  put(ring(o, .056, 0, -.02, face + .032), STONE);
  put(bar(0, o.h + .03, face + .04, .07, .08, .024), KEYSTONE);
  put(bar(0, -.006, face + .025, o.w + .16, .024, .1), STONE_SHADE);
  // Two oak leaves under a glazed fanlight
  put(bar(-hw / 2, leafH / 2, ng + .012, hw - .004, leafH, .028), DOOR);
  put(bar(hw / 2, leafH / 2, ng + .012, hw - .004, leafH, .028), DOOR);
  put(bar(0, leafH / 2, ng + .028, .012, leafH, .008), DOOR_SEAM);
  for (const sx of [-hw / 2, hw / 2]) {
    put(bar(sx, leafH * .28, ng + .028, hw * .62, leafH * .3, .008), DOOR_PANEL);
    put(bar(sx, leafH * .7, ng + .028, hw * .62, leafH * .32, .008), DOOR_PANEL);
  }
  for (const hy of [leafH * .2, leafH * .78]) for (const side of [-1, 1]) {
    put(bar(side * (hw - .045), hy, ng + .031, .07, .014, .006), IRON);
  }
  for (const side of [-1, 1]) {
    put(bar(side * .03, leafH * .5, ng + .031, .016, .03, .006), BRASS);
    put(knob(side * .03, leafH * .44, ng + .036), BRASS);
  }
  // Fanlight: glass in the arch head with a transom and three radial muntins
  const head = new Shape();
  head.moveTo(hw, leafH);
  head.absellipse(0, leafH, hw, r, 0, Math.PI, false);
  head.closePath();
  glass(new ShapeGeometry(head, 8).translate(0, 0, ng + .002));
  put(bar(0, leafH, ng + .012, o.w, .032, .03), FRAME);
  for (const a of [-.75, 0, .75]) {
    put(bar(Math.sin(a) * hw * .46, leafH + Math.cos(a) * r * .46, ng + .011, .018, r * .92, .018, -a), MUNTIN);
  }
}

/** The front door kit, which also places the cottage's tap target. */
export function frontDoor(openings: readonly Opening[]): Opening {
  const door = openings.find(o => o.kind === 'door' && o.facade === 'front');
  if (!door) throw new Error('cottage openings need a front door');
  return door;
}

/** Night-glowing glass for the kits. `dayGlow` keeps the panes from reading as daytime lamps. */
export function openingGlass(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#f0d9a0', emissive: '#ffb752', emissiveIntensity: .16, roughness: .3, flatShading: true });
  m.userData.dayGlow = .16;
  return m;
}

/** Adds the kits for a whole shell: one merged frame mesh group and one glass mesh. */
export function addCottageOpenings(shell: Group, glow: MeshStandardMaterial[], openings: readonly Opening[], name: string) {
  const geo = new Geo(), panes: BufferGeometry[] = [];
  for (const o of openings) {
    const m = facadeMatrix(o);
    const put = (g: BufferGeometry, color: string) => { g.applyMatrix4(m); geo.append(g, color); };
    const glass = (g: BufferGeometry) => { panes.push(g.applyMatrix4(m)); };
    if (o.kind === 'door') addDoor(o, put, glass);
    else addWindow(o, put, glass);
  }
  const frames = geo.toGroup({ receive: true });
  frames.name = `${name}-openings`;
  const glassGeo = new Geo();
  for (const g of panes) glassGeo.append(g, '#ffffff');
  const material = openingGlass();
  glow.push(material);
  const pane = new Mesh(glassGeo.geometry('all') ?? new BufferGeometry(), material);
  pane.name = `${name}-glass`;
  shell.add(frames, pane);
}
