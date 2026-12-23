// Repaints the supplied cottage shells face by face.
//
// Their vertex paint blends across every triangle and carries a layer of modelled ivy melted into the walls. Tinting that
// ivy cream left stains and lumps on the plaster. Here each face gets one clean colour instead: plaster on the
// broad flat walls, individually toned blocks on corners and trims, fired clay on the roof, and leaf green on the
// modelled ivy, whose faces are returned so real leaves can be grown over them.
import { BufferAttribute, Color, Matrix3, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { WallLamp } from './cottage-openings';
import { IVY } from './island-mesh';
import { plantingSeason } from './planting';

const PLASTER = '#fbeed3';
const BLOCKS = ['#ece0c8', '#e4d6ba', '#efe4cf', '#dfd1b6'];
const CLAY = ['#cf6a3e', '#d87447', '#df7d4e', '#d56f42'];

export interface IvyFace { a: Vector3; b: Vector3; c: Vector3; n: Vector3; area: number }

const linear = (hex: string) => new Color(hex);
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** The front steps stay swept: ivy modelled across them becomes stone again. */
const onSteps = (p: Vector3) => Math.abs(p.x - .07) < .8 && p.y < .3 && p.z > 1.3;

/** `lamps` replace the soft modelled ones, whose faces are folded away. Faces are returned in the space of the shell root, so call this after its world matrices are up to date. */
export function repaintShell(mesh: Mesh, lamps: readonly WallLamp[] = []): IvyFace[] {
  const paint = mesh.geometry.getAttribute('color');
  if (!paint) return [];
  if (mesh.geometry.index) { const flat = mesh.geometry.toNonIndexed(); mesh.geometry.dispose(); mesh.geometry = flat; }
  const geo = mesh.geometry, pos = geo.getAttribute('position'), src = geo.getAttribute('color');
  const out = new Float32Array(pos.count * 3), normals = new Float32Array(pos.count * 3), ivy: IvyFace[] = [];
  const plaster = linear(PLASTER), blocks = BLOCKS.map(linear), clay = CLAY.map(linear), leaves = IVY[plantingSeason()].map(linear);
  const toRoot = mesh.matrixWorld, toMesh = new Matrix3().getNormalMatrix(toRoot).invert(), c = new Color();
  const p = [new Vector3(), new Vector3(), new Vector3()], ab = new Vector3(), ac = new Vector3(), n = new Vector3(), m = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, i + k).applyMatrix4(toRoot);
    n.crossVectors(ab.subVectors(p[1], p[0]), ac.subVectors(p[2], p[0]));
    const area = n.length() / 2;
    if (area > 0) n.divideScalar(area * 2);
    let green = 0, r = 0, g = 0, b = 0, dry = 0;
    for (let k = 0; k < 3; k++) {
      const x = src.getX(i + k), y = src.getY(i + k), z = src.getZ(i + k);
      if (y > x * 1.04 && y > z * 1.25) green++;
      else { r += x; g += y; b += z; dry++; }
    }
    m.copy(p[0]).add(p[1]).add(p[2]).divideScalar(3);
    if (lamps.some(l => m.z > l.z - .06 && m.z < l.z + .25
      && (m.z > l.z + .012 && Math.abs(m.x - l.x) < .1 && Math.abs(m.y - l.y + .01) < .135 || !green && b < Math.max(r, g) * .3 && Math.abs(m.x - l.x) < .14 && Math.abs(m.y - l.y) < .2))) {
      for (let k = 1; k < 3; k++) pos.setXYZ(i + k, pos.getX(i), pos.getY(i), pos.getZ(i));
      continue;
    }
    // a wall is broad and square to the house; the melted ivy never is
    const square = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) > .996, broad = area > .0022;
    const olive = !!dry && g > r * .8 && b < r * .3;
    if ((green >= 2 || (olive && green)) && !(square && broad) && n.y > -.5 && !onSteps(m)) {
      c.copy(leaves[Math.floor(hash(Math.round(m.x * 14), Math.round(m.y * 14), Math.round(m.z * 14)) * leaves.length)]).multiplyScalar(.8 + .2 * Math.max(0, n.y));
      ivy.push({ a: p[0].clone(), b: p[1].clone(), c: p[2].clone(), n: n.clone(), area });
    } else {
      if (dry) { r /= dry; g /= dry; b /= dry; } else { r = .7; g = .6; b = .45; }
      const top = Math.max(.001, r, g, b);
      if ((b / top > .3 && g / top > .55) || (green && g / top > .5) || (olive && square && broad) || !dry) {
        if (square && broad) c.copy(plaster);
        else c.copy(blocks[Math.floor(hash(Math.round(m.x * 5), Math.round(m.y * 9.5), Math.round(m.z * 5)) * blocks.length)]);
      } else if (m.y < .6 && r / top > .99 && g / top < .5) {
        c.copy(blocks[0]); // roof colour bled onto the garden wall
      } else if (m.y > 2.7 && g / top > .33 && b / top < .3) c.set('#e0b552'); // the gilded finial
      else if (r / top > .99 && g / top < .5 || (m.y > .8 && b / top < .35 && n.y > .2)) {
        // one tone per tile: rows run along the roof, so step by height and by position along the ridge
        c.copy(clay[Math.floor(hash(Math.round(m.x * 4.5), Math.round(m.y * 16), Math.round(m.z * 4.5)) * clay.length)]);
      } else c.setRGB(Math.min(1, 1.17 * r ** .7), Math.min(1, 1.1 * g ** .7), Math.min(1, 1.04 * b ** .72));
    }
    // the flat shading comes from the face itself, not from the supplied soft normals
    ab.copy(n).applyMatrix3(toMesh).normalize();
    for (let k = 0; k < 3; k++) { c.toArray(out, (i + k) * 3); ab.toArray(normals, (i + k) * 3); }
  }
  geo.setAttribute('color', new BufferAttribute(out, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  if (mesh.material instanceof MeshStandardMaterial) mesh.material.flatShading = true;
  return ivy;
}
