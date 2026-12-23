// Shared visibility-graph navigation. Ground pets use the same obstacles and bridge rules.
import { Vector3 } from 'three';
import { petRules, bridgePaths, islandRing, ISLET_WIDE_RING, type Garden } from '../sim';
import { FARM, FARM_GARDEN_WALK, GARDEN_ISLET, HOME, isletScale, reachable, toWorld } from '../islands';
export type PetObstacles = Pick<Garden, 'decor' | 'trees' | 'cleared' | 'islands'> & Partial<Pick<Garden, 'expansion'>>;
const REACH = 2.6;
const cell = (x: number, z: number) => `${x}:${z}`;
export class PetNavigation {
  private grid: Vector3[] | null = null;
  private bins = new Map<string, number[]>();
  private edges = new Map<number, boolean>();
  reset() {
    this.grid = null;
    this.bins.clear();
    this.edges.clear();
  }
  plan(g: PetObstacles, a: Vector3, b: Vector3, body: {
    center: (point: Vector3) => boolean;
    path: (a: Vector3, b: Vector3) => boolean;
  }): Vector3[] {
    const rules = petRules(g);
    const clear = (a: Vector3, b: Vector3) => body.path(a, b) && rules.pathClear(a, b);
    const walkable = (x: number, z: number) => rules.walkable(x, z) && body.center(new Vector3(x, 0, z));
    a = a.clone().setY(0); b = b.clone().setY(0);
    if (!walkable(a.x, a.z) || !walkable(b.x, b.z)) return [];
    if (clear(a, b)) return [b];
    if (!this.grid) {
      const points: Vector3[] = [];
      // The denser home grid preserves routes through gaps between scenery.
      for (let x = -8; x <= 8; x += 0.25) for (let z = -7; z <= 7; z += 0.25) if (walkable(x, z)) points.push(new Vector3(x, 0, z));
      const home = g.islands.find(i => i.id === HOME);
      const terrain = home?.terrainLevel ?? home?.level ?? 1;
      if (terrain >= 2 || g.expansion?.built.some(b => b.project === 'home_land')) {
        const ring = terrain >= 3 ? 3 : 1.5;
        for (let x = -8 - ring; x <= 8 + ring; x += .5) for (let z = -7 - ring; z <= 7 + ring; z += .5)
          if ((Math.abs(x) > 8 || Math.abs(z) > 7) && walkable(x,z)) points.push(new Vector3(x,0,z));
      }
      // the narrow bridge decks and each reachable island's grass ring
      const ok = new Set(reachable(g.islands, HOME, 'bridge'));
      const sats = g.islands.filter((i) => i.id !== HOME && ok.has(i.id));
      for (const p of [...bridgePaths(g.islands), ...sats.flatMap((i) => islandRing(i))]) if (walkable(p.x, p.z)) points.push(new Vector3(p.x, 0, p.z));
      for (const i of sats) { const at = i.at, wide = i.theme === 'flower-islet' && isletScale(i.terrainLevel) > 1; for (const p of islandRing({ ...i, at }, wide ? 24 : 20, wide ? ISLET_WIDE_RING : 1.45)) if (walkable(p.x, p.z)) points.push(new Vector3(p.x, 0, p.z)); }
      const farm = sats.find(i => i.id === FARM);
      if (farm && ok.has(GARDEN_ISLET)) for (const [lx, lz] of FARM_GARDEN_WALK) {
        const p = toWorld(farm, lx, lz);
        if (walkable(p.x, p.z)) points.push(new Vector3(p.x, 0, p.z));
      }
      this.grid = points;
      points.forEach((point, index) => {
        const key = cell(Math.floor(point.x / REACH), Math.floor(point.z / REACH));
        const bin = this.bins.get(key);
        if (bin) bin.push(index + 1);
        else this.bins.set(key, [index + 1]);
      });
    }
    const nodes = [a, ...this.grid, b];
    const goal = nodes.length - 1;
    const dist = new Float64Array(nodes.length).fill(Infinity);
    const prev = new Int32Array(nodes.length).fill(-1);
    const closed = new Uint8Array(nodes.length);
    const open = new Set([0]);
    const estimate = nodes.map(point => point.distanceTo(b));
    dist[0] = 0;
    while (open.size) {
      let u = -1, best = Infinity;
      for (const index of open) {
        const score = dist[index] + estimate[index];
        if (score < best) { u = index; best = score; }
      }
      if (u === goal) break;
      open.delete(u);
      closed[u] = 1;
      const from = nodes[u];
      const visit = (v: number) => {
        if (closed[v]) return;
        const d = from.distanceTo(nodes[v]);
        if (d > REACH || dist[u] + d >= dist[v]) return;
        const fixed = u !== 0 && v !== goal;
        const key = u * goal + v;
        let allowed = fixed ? this.edges.get(key) : undefined;
        if (allowed === undefined) {
          allowed = clear(from, nodes[v]);
          if (fixed) this.edges.set(key, allowed);
        }
        if (!allowed) return;
        dist[v] = dist[u] + d;
        prev[v] = u;
        open.add(v);
      };
      visit(goal);
      const ix = Math.floor(from.x / REACH), iz = Math.floor(from.z / REACH);
      for (let x = ix - 1; x <= ix + 1; x++) for (let z = iz - 1; z <= iz + 1; z++) {
        const bin = this.bins.get(cell(x, z));
        if (bin) for (const index of bin) visit(index);
      }
    }
    if (!Number.isFinite(dist[goal])) return [];
    const out: Vector3[] = [];
    for (let v = goal; v > 0; v = prev[v]) out.unshift(nodes[v].clone());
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
