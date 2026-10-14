// A handful of rock-and-grass chunks floating around the island.
import { Group, Material, Mesh } from 'three';
import { Geo, P, Rand } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';


/** Rock-and-grass chunks drifting around the island, slowly bobbing and turning. */
export class Debris {
  group = new Group();
  private chunks: { m: Mesh; y: number; phase: number; spin: number }[] = [];
  constructor(mat: Material, season: Season, avoid: number[]) {
    const r = new Rand(808);
    let placed = 0;
    for (let tries = 0; placed < 9 && tries < 60; tries++) {
      const a = r.uniform(0, Math.PI * 2);
      if (avoid.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.42)) continue;
      const rad = r.uniform(10.6, 14.5), s = r.uniform(0.32, 0.85);
      const g = new Geo();
      const wob = r.uniform(0, 6);
      art.island(g, (q) => s * (1 + 0.14 * Math.sin(q * 3 + wob)), 0, 0, 0, s * r.uniform(1.4, 2.1), 900 + placed, season, { vines: placed % 3 === 0 ? 2 : 0, pillars: 0, stones: 0 });
      if (s > 0.6 && placed % 2 === 0) g.ell(0.1 * s, 0.05, 0, 0.22 * s, 0.16 * s, 0.2 * s, P.leaf2, 6, 3);
      const m = new Mesh(g.geometry('all')!, mat);
      m.castShadow = true; m.receiveShadow = true;
      const y = r.uniform(-4.2, -0.6);
      m.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      m.rotation.y = r.uniform(0, 6);
      this.group.add(m);
      this.chunks.push({ m, y, phase: r.uniform(0, 6), spin: r.uniform(-0.05, 0.05) });
      placed++;
    }
  }
  update(t: number, dt: number) {
    for (const c of this.chunks) {
      c.m.position.y = c.y + Math.sin(t * 0.45 + c.phase) * 0.22;
      c.m.rotation.y += c.spin * dt;
      c.m.rotation.z = Math.sin(t * 0.3 + c.phase) * 0.03;
    }
  }
}
