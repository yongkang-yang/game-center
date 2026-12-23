// Leaves for the ivy that is modelled into a supplied building.
import { Geo, Rand, type V3 } from './artisan';
import { IVY, ivyLeaf, starFlower } from './island-mesh';
import { plantingSeason } from './planting';
import type { IvyFace } from './shell-paint';

/** Leaves over the ivy modelled into a supplied shell, so its simple green mass reads as a full climber. */
export function leafIvy(g: Geo, faces: readonly IvyFace[], seed: number, leaves = 620, size = .06) {
  const r = new Rand(seed), season = plantingSeason(), tones = IVY[season];
  for (const { a, b, c, n, area } of faces) {
    if (n.y < -.5) continue;
    const want = area * leaves, count = Math.floor(want) + (r.random() < want % 1 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      let s = r.random(), t = r.random();
      if (s + t > 1) { s = 1 - s; t = 1 - t; }
      const p: V3 = [a.x + (b.x - a.x) * s + (c.x - a.x) * t + n.x * .012, a.y + (b.y - a.y) * s + (c.y - a.y) * t + n.y * .012, a.z + (b.z - a.z) * s + (c.z - a.z) * t + n.z * .012];
      const lean = r.uniform(-1.1, 1.1);
      ivyLeaf(g, p, [-n.z * Math.sin(lean), -Math.cos(lean), n.x * Math.sin(lean)], [n.x, n.y + .2, n.z], size * r.uniform(.75, 1.35), r.choice(tones), r.choice(tones));
      if (season !== 'winter' && r.random() < .05) starFlower(g, r, [p[0] + n.x * .025, p[1] + n.y * .025, p[2] + n.z * .025], [n.x, n.y + .2, n.z], size * r.uniform(.45, .65), r.choice(['#fffaf0', '#fffaf0', '#f8b7c8']));
    }
  }
}
