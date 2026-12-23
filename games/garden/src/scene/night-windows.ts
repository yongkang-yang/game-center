// Real window panes for the supplied buildings whose windows are only paint. Each pane sits just proud of the painted
// glass, inside its stone reveal, and lights up with the garden's lamps. Positions are measured in glTF space from
// both detail levels, so one set serves either.
import { BufferGeometry, Float32BufferAttribute, Mesh, type Group, type Material, type Object3D } from 'three';
import { Geo, P, type V3 } from './artisan';

export interface Pane {
  /** Centre of the sill on the wall, and the direction the window looks (radians, 0 = +z, a quarter turn = +x). */
  x: number; z: number; turn: number;
  y: number; w: number; h: number;
}

const DEG = Math.PI / 180;
/** Windows round a tower standing at z = `cz`. */
const round = (cz: number, angles: readonly number[], r: number, y: number, w: number, h: number): Pane[] =>
  angles.map(a => ({ x: Math.sin(a * DEG) * r, z: cz + Math.cos(a * DEG) * r, turn: a * DEG, y, w, h }));

export const PANES = {
  observatory: [
    ...round(-.16, [-63, 63], .985, .62, .35, .56), ...round(-.16, [-127.3, 127.3], 1.055, .62, .29, .53),
    ...round(-.16, [-42, 42], .805, 2.16, .25, .41), ...round(-.16, [-143.3, 143.3], .955, 2.16, .25, .41),
  ],
  'cottage-guest': [
    { x: 0, z: .47, turn: 0, y: 1.085, w: .17, h: .19 }, { x: 0, z: -.79, turn: Math.PI, y: .49, w: .21, h: .27 },
    { x: .745, z: -.16, turn: Math.PI / 2, y: .385, w: .165, h: .14 }, { x: -.745, z: -.23, turn: -Math.PI / 2, y: .385, w: .165, h: .14 },
  ],
  lighthouse: [
    { x: -.01, z: .682, turn: 0, y: 1.58, w: .15, h: .3 }, { x: -.01, z: .605, turn: 0, y: 2.75, w: .15, h: .3 },
    { x: 0, z: -.7, turn: Math.PI, y: 2.75, w: .15, h: .3 },
  ],
} satisfies Record<string, Pane[]>;

/** Arched panes with a wooden frame and glazing bars. */
export function paneGeometry(panes: readonly Pane[]): Geo {
  const g = new Geo(), frame = '#9a6238', bar = '#b0764a';
  for (const p of panes) {
    const c = Math.cos(p.turn), s = Math.sin(p.turn), half = p.w / 2, spring = Math.max(p.h * .35, p.h - half * 1.15);
    const at = (u: number, v: number, out: number): V3 => [p.x + u * c + out * s, p.y + v, p.z - u * s + out * c];
    const arch: [number, number][] = [[-half, 0], [half, 0]];
    for (let k = 0; k <= 6; k++) { const a = Math.PI * k / 6; arch.push([Math.cos(a) * half, spring + Math.sin(a) * (p.h - spring)]); }
    g.poly(arch.map(([u, v]) => at(u, v, 0)), P.window);
    const thick = Math.min(.026, p.w * .1), mid: [number, number] = [0, p.h * .5];
    arch.forEach(([u, v], k) => {
      const [u2, v2] = arch[(k + 1) % arch.length], inset = (a: number, b: number): [number, number] => {
        const d = Math.hypot(a - mid[0], b - mid[1]) || 1; return [a + (mid[0] - a) / d * thick * 1.25, b + (mid[1] - b) / d * thick * 1.25];
      };
      const [iu, iv] = inset(u, v), [iu2, iv2] = inset(u2, v2);
      g.quad(at(u, v, .012), at(u2, v2, .012), at(iu2, iv2, .012), at(iu, iv, .012), frame);
      g.quad(at(iu, iv, .012), at(iu2, iv2, .012), at(iu2, iv2, 0), at(iu, iv, 0), frame);
    });
    const strip = (u0: number, v0: number, u1: number, v1: number) => g.quad(at(u0, v0, .008), at(u1, v0, .008), at(u1, v1, .008), at(u0, v1, .008), bar);
    strip(-thick * .4, 0, thick * .4, p.h - thick * .5);
    strip(-half, p.h * .46 - thick * .4, half, p.h * .46 + thick * .4);
  }
  return g;
}

/** Hangs a building's panes on its model, so they follow its scale and visibility. */
export function addPanes(model: Group | { add(o: Group): unknown }, name: keyof typeof PANES, glow: Material) {
  const panes = paneGeometry(PANES[name]).toGroup({ glow, cast: false, receive: true });
  panes.name = `${name}-panes`;
  model.add(panes);
  return panes;
}

/** Window blue as painted on the supplied airport models: clearly bluer and greener than it is red (a slate-blue roof is not). */
const isGlass = (r: number, g: number, b: number) => g - r > .08 && b - r > .13 && b > g * .92 && r < b * .4;
/**
 * The painted window glass of a model as a mesh of its own, so it can light up at night. It follows the model's
 * surface exactly; the material needs a polygon offset. Undefined when the model has no such glass.
 */
export function glassOf(model: Object3D, material: Material): Mesh | undefined {
  const at: number[] = [];
  model.updateWorldMatrix(true, true); const inverse = model.matrixWorld.clone().invert();
  model.traverse(o => {
    if (!(o instanceof Mesh)) return;
    const p = o.geometry.getAttribute('position'), c = o.geometry.getAttribute('color'), index = o.geometry.getIndex(); if (!c) return;
    const m = inverse.clone().multiply(o.matrixWorld), v = o.position.clone(), n = index ? index.count : p.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const ids = [i, i + 1, i + 2].map(k => index ? index.getX(k) : k), mean = (f: (k: number) => number) => (f(ids[0]) + f(ids[1]) + f(ids[2])) / 3;
      if (!isGlass(mean(k => c.getX(k)), mean(k => c.getY(k)), mean(k => c.getZ(k)))) continue;
      for (const k of ids) { v.fromBufferAttribute(p, k).applyMatrix4(m); at.push(v.x, v.y, v.z); }
    }
  });
  if (!at.length) return;
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute(at, 3)); geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material); mesh.name = 'night-glass'; mesh.castShadow = mesh.receiveShadow = false;
  return mesh;
}
