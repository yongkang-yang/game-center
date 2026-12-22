// Ivy grown straight onto a loaded building: leaves are scattered over the model's own upright faces, thickest at the
// foot of the wall and climbing in uneven columns, and they keep clear of every window and door.
import { Matrix3, Mesh, Vector3, type Object3D } from 'three';
import { Geo, Rand, type V3 } from './artisan';
import type { Opening } from './cottage-openings';
import { IVY, ivyLeaf, starFlower } from './island-mesh';
import { plantingSeason } from './planting';

export interface IvyColumn {
  /** Which way the wall looks: the outward normal must lean this way. */
  x: number; z: number;
  /** Centre along the wall (x for front and back, z for the sides), half width, foot and top height. */
  u: number; half: number; foot: number; top: number;
}

/**
 * Adds ivy to `g` in the space of `root`. One pass over the triangles, so it costs a few milliseconds even on a
 * detailed shell. `leaves` is roughly how many leaves a square unit of dense ivy carries.
 */
export function growWallIvy(g: Geo, root: Object3D, seed: number, columns: readonly IvyColumn[], openings: readonly Opening[], leaves = 900, size = .062) {
  const r = new Rand(seed), a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3(), n = new Vector3(), up = new Matrix3();
  const season = plantingSeason(), tones = IVY[season], toRoot = root.matrixWorld.clone().invert();
  const pane = (o: Opening, u: number, y: number) => Math.abs(u - o.u) < o.w / 2 + .045 && y > o.y0 - .03 && y < o.y0 + o.h + .06;
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const pos = node.geometry.getAttribute('position'), index = node.geometry.index, count = index ? index.count : pos.count;
    if (!pos) return;
    const m = toRoot.clone().multiply(node.matrixWorld);
    up.getNormalMatrix(m);
    for (let i = 0; i < count; i += 3) {
      const at = (k: number) => index ? index.getX(i + k) : i + k;
      a.fromBufferAttribute(pos, at(0)).applyMatrix4(m); b.fromBufferAttribute(pos, at(1)).applyMatrix4(m); c.fromBufferAttribute(pos, at(2)).applyMatrix4(m);
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      const area = n.length() / 2;
      if (area < 1e-7) continue;
      n.divideScalar(area * 2);
      if (Math.abs(n.y) > .55) continue;
      for (const col of columns) {
        if (n.x * col.x + n.z * col.z < .6) continue;
        const front = Math.abs(col.z) > .5;
        let want = area * leaves;
        want = Math.floor(want) + (r.random() < want % 1 ? 1 : 0);
        for (let k = 0; k < want; k++) {
          let s = r.random(), t = r.random();
          if (s + t > 1) { s = 1 - s; t = 1 - t; }
          const p: V3 = [a.x + ab.x * s + ac.x * t, a.y + ab.y * s + ac.y * t, a.z + ab.z * s + ac.z * t];
          const u = front ? p[0] : p[2], h = (p[1] - col.foot) / (col.top - col.foot);
          if (h < 0 || h > 1) continue;
          // the column narrows and wanders as it climbs
          const middle = col.u + col.half * .45 * Math.sin(h * 4.2 + col.u * 7), reach = col.half * (1.05 - h * .62) * (1 + .3 * Math.sin(h * 17 + col.u * 11));
          const edge = 1 - Math.abs(u - middle) / reach;
          if (edge <= 0 || r.random() > Math.min(1, edge * 2.2) * (1 - h * .3)) continue;
          if (openings.some(o => (o.facade === 'front' || o.facade === 'back') === front && (o.facade === 'front' ? col.z > .5 : o.facade === 'back' ? col.z < -.5 : o.facade === 'right' ? col.x > .5 : col.x < -.5) && pane(o, u, p[1]))) continue;
          const lean = r.uniform(-1, 1), d: V3 = [-n.z * Math.sin(lean), -Math.cos(lean), n.x * Math.sin(lean)];
          ivyLeaf(g, [p[0] + n.x * .012, p[1], p[2] + n.z * .012], d, [n.x, n.y + .15, n.z], size * r.uniform(.75, 1.3), r.choice(tones), r.choice(tones));
          if (season !== 'winter' && r.random() < .035) starFlower(g, r, [p[0] + n.x * .035, p[1], p[2] + n.z * .035], [n.x, .3, n.z], size * r.uniform(.45, .62), r.choice(['#fffaf0', '#fffaf0', '#f8b7c8']));
        }
      }
    }
  });
}
