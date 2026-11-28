// Shared visibility-graph navigation. Ground pets use the same obstacles and bridge rules.
import { Vector3 } from 'three';
import { petPathClear, petWalkable, bridgePaths, islandRing, type Garden } from '../sim';
import { HOME, ISLAND_DESIGN, reachable } from '../islands';
export type PetObstacles = Pick<Garden, 'decor' | 'trees' | 'cleared' | 'islands'> & Partial<Pick<Garden, 'expansion'>>;
export class PetNavigation {
  private grid: Vector3[] | null = null;
  reset() { this.grid = null; }
  plan(g: PetObstacles, a: Vector3, b: Vector3, body: {
    center: (point: Vector3) => boolean;
    path: (a: Vector3, b: Vector3) => boolean;
  }): Vector3[] {
    const clear = (a: Vector3, b: Vector3) => body.path(a, b) && petPathClear(g, a, b);
    const walkable = (x: number, z: number) => petWalkable(g, x, z) && body.center(new Vector3(x, 0, z));
    a = a.clone().setY(0); b = b.clone().setY(0);
    if (clear(a, b)) return [b];
    if (!this.grid) {
      const points: Vector3[] = [];
      // The denser home grid preserves routes through gaps between scenery.
      for (let x = -8; x <= 8; x += 0.25) for (let z = -7; z <= 7; z += 0.25) if (walkable(x, z)) points.push(new Vector3(x, 0, z));
      const home = g.islands.find(i => i.id === HOME);
      if (g.expansion?.built.some(b => b.project === 'home_land') || (home?.level ?? 1) >= 2) {
        for (let x = -9.5; x <= 9.5; x += .5) for (let z = -8.5; z <= 8.5; z += .5)
          if ((Math.abs(x) > 8 || Math.abs(z) > 7) && walkable(x,z)) points.push(new Vector3(x,0,z));
      }
      // the narrow bridge decks and each reachable island's grass ring
      const ok = new Set(reachable(g.islands, HOME, 'bridge'));
      const sats = g.islands.filter((i) => i.id !== HOME && ok.has(i.id));
      for (const p of [...bridgePaths(g.islands), ...sats.flatMap((i) => islandRing(i.id))]) if (walkable(p.x, p.z)) points.push(new Vector3(p.x, 0, p.z));
      for (const i of sats) { const at = ISLAND_DESIGN[i.id].at; for (let k = 0; k < 20; k++) { const a = k * Math.PI / 10, x = at.x + Math.cos(a) * 1.45, z = at.z + Math.sin(a) * 1.45; if (walkable(x, z)) points.push(new Vector3(x, 0, z)); } }
      this.grid = points;
    }
    const nodes = [a, ...this.grid, b];
    const n = nodes.length, dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
    dist[0] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === n - 1) break;
      done[u] = true;
      for (let v = 0; v < n; v++) {
        if (done[v]) continue;
        const d = nodes[u].distanceTo(nodes[v]);
        if (d > 2.6 || dist[u] + d >= dist[v]) continue;
        if (!clear(nodes[u], nodes[v])) continue;
        dist[v] = dist[u] + d; prev[v] = u;
      }
    }
    if (dist[n - 1] === Infinity) return []; // unreachable: never pretend the dog picked up a distant ball
    const out: Vector3[] = [];
    for (let v = n - 1; v > 0; v = prev[v]) out.unshift(nodes[v].clone());
    // skip waypoints we can see past
    const smooth: Vector3[] = [];
    let from = a;
    for (let i = 0; i < out.length; i++) {
      if (i < out.length - 1 && clear(from, out[i + 1])) continue;
      smooth.push(out[i]); from = out[i];
    }
    return smooth;
  }

}
