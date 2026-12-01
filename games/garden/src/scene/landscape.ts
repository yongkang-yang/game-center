import { inSecondaryCottage } from '../secondary-cottage';
import { COTTAGE_WIDE_FOOTPRINT, inCottage } from '../layout';
import { BufferGeometry, Group, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, Object3D, Vector3 } from 'three';
import { LANDSCAPE, GRASS_PATCH_SIZE, grassPatchId, landscapeBlocked, landscapeItem, landscapePosition, type LandscapeItem } from '../landscape';
import { inPond, type PondShape } from '../home-expansion';
import { BASE_MAT, Geo, P, Rand } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';

interface Batch { mesh: InstancedMesh; items: readonly LandscapeItem[]; active: LandscapeItem[] }

/** A few instanced draw calls, while each flower, shrub and stone keeps an individual persistent ID. */
export class Landscape {
  readonly group = new Group();
  private batches: Batch[] = [];
  /** Each original tree and the kinds that can grow back in its place (index = treeVariants value). */
  private trees = new Map<string, Group[]>();
  private variants = new Map<string, number>();
  /** Satellite islands that exist in this garden; scenery on the others stays hidden (main island + islet always). */
  private islands = new Set<string>(['home', 'flower-islet']);
  private cleared = new Set<string>();
  /** Cleared pieces that grew back → their size relative to the original (regrow.ts). */
  private back = new Map<string, number>();
  private onIsland = (id: string) => this.islands.has(landscapeItem(id)?.island ?? 'home');
  private homeLevel = 1;
  private pondLevel: PondShape = 1;
  private pondArt = false;
  private secondaryCottage = false;
  private wideCottage = false;
  setWideCottage(wide: boolean) {
    if (wide === this.wideCottage) return;
    this.wideCottage = wide;
    this.key = '';
    this.refill();
  }
  setSecondaryCottage(active: boolean) { if (active === this.secondaryCottage) return; this.secondaryCottage = active; this.key = ''; this.refill(); }
  setPondArt(loaded: boolean) { if (this.pondArt === loaded) return; this.pondArt = loaded; this.key = ''; this.refill(); }
  private shown = (id: string) => {
    const item = landscapeItem(id);
    if (!item || !this.onIsland(id) || (item.minHomeLevel ?? 1) > this.homeLevel) return false;
    if (item.island === 'home') {
      if (this.secondaryCottage && inSecondaryCottage(item.x, item.z, .1)) return false;
      if (id.startsWith('pond-stone:')) {
        if (this.pondArt && !item.spot) return false;
      } else if (!item.spot && this.pondLevel !== 1 && inPond(item.x, item.z, this.pondLevel, .08)) return false;
      if (!item.spot && this.homeLevel >= 2) {
        if (this.homeLevel === 3 && id === 'native-tree:small') return false;
        // Keep the expanded lawn tidy by thinning non-essential stones and bushes without altering saved IDs.
        if (id.startsWith('rim-stone:') && item.seed % 10 < 6) return false;
        if (id.startsWith('wild:') && item.kind === 'shrub' && item.seed % 10 < 5) return false;
        if (id.startsWith('home-lv2:') && (item.kind === 'stone' || item.kind === 'shrub') && item.seed % 10 < 6) return false;
        if (this.homeLevel === 2 && (item.kind === 'stone' || item.kind === 'shrub' || item.kind === 'flower')) {
          const inPlot = (Math.abs(item.x - 5.8) < 1.6 && Math.abs(item.z - .4) < 1.4)
            || (Math.abs(item.x - 3.9) < 1.7 && Math.abs(item.z - 4.2) < 1.4);
          if (inPlot) return false;
        }
      }
      if (this.homeLevel === 3 && id === 'native-tree:large') return false;
    }
    return !this.cleared.has(id) || this.back.has(id);
  };
  private scaleOf = (id: string) => this.cleared.has(id) ? this.back.get(id) ?? 0 : 1;
  private key = '';
  private selection = new LineLoop(new BufferGeometry(), new LineBasicMaterial({ color: '#ffde87', depthTest: false }));

  constructor(season: Season, leaves: string[]) {
    const batch = (items: readonly LandscapeItem[], build: (g: Geo) => void) => {
      if (!items.length) return;
      const geo = new Geo(); build(geo);
      const mesh = new InstancedMesh(geo.geometry('all')!, BASE_MAT, items.length);
      mesh.castShadow = mesh.receiveShadow = true;
      this.batches.push({ mesh, items, active: [] });
      this.group.add(mesh);
    };
    // rounded boulders after the reference art: a main lobe and a smaller one leaning on it, warm grey,
    // within the same footprint as the old single stone (tap radius unchanged)
    const STONE: art.Ramp = ['#8f857b', '#a39889', '#b5aa9a', '#c6bcac', '#d6cdbd'];
    batch(LANDSCAPE.filter((x) => x.kind === 'stone'), (g) => {
      const r = new Rand(31);
      art.lobe(g, r, [0, 0.02, 0], [0.92, 0.58, 0.76], STONE, false, 0.07, 0.5);
      art.lobe(g, r, [0.5, -0.04, 0.32], [0.46, 0.36, 0.42], STONE, false, 0.07, 0.5);
    });
    batch(LANDSCAPE.filter((x) => x.kind === 'shrub'), (g) => art.shrub(g, new Rand(77), 0, 0));
    batch(LANDSCAPE.filter((x) => x.kind === 'mushroom'), (g) => art.mushroom(g, 0, 0, 0, 1));
    for (let color = 0; color < 4; color++) {
      batch(LANDSCAPE.filter((x) => x.kind === 'flower' && x.seed % 4 === color), (g) => {
        // three flowers growing straight out of the grass, with a few slim leaves at their feet
        // (no moss ball under them: green cushions are separate scenery)
        const r = new Rand(11 + color), petal = [P.white, P.pink, P.purple, P.yellow][color];
        for (let k = 0; k < 4; k++) { const a = k * 1.57 + r.uniform(-0.3, 0.3); g.leaf([0, 0, 0], [Math.cos(a) * 0.09, 0.07, Math.sin(a) * 0.09], 0.03, r.choice([P.leaf, P.leaf2, P.leaf3])); }
        for (const [dx, dz, h] of [[0, 0, 0.27], [0.08, 0.05, 0.21], [-0.07, 0.06, 0.18]] as const) {
          g.cyl([dx * 0.4, 0.05, dz * 0.4], [dx, h, dz], 0.012, P.leaf, 4);
          for (let p = 0; p < 5; p++) { const a = p * 1.2566; g.ell(dx + Math.cos(a) * 0.035, h + 0.01, dz + Math.sin(a) * 0.035, 0.03, 0.012, 0.03, petal, 5, 2); }
          g.ell(dx, h + 0.02, dz, 0.016, 0.012, 0.016, P.gold, 5, 2);
        }
      });
    }
    const winter = season === 'winter';
    const BLOSSOM = ['#f2b8c6', '#f6c9d3', '#eaa3b6', '#f9dbe1'], GOLDEN = ['#e7b545', '#f0c862', '#d99d34', '#f4d88a'];
    for (const item of LANDSCAPE.filter((x) => x.kind === 'tree')) {
      const kinds: Group[] = [];
      for (let v = 0; v < 4; v++) {
        const geo = new Geo(), r = new Rand(item.seed + v);
        if (v === 1) art.cypress(geo, r, 0, 0, item.size * 1.1, winter);
        else art.tree(geo, r, 0, 0, item.size * (v ? 0.9 : 1), v === 2 ? BLOSSOM : v === 3 ? GOLDEN : leaves, winter);
        const tree = geo.toGroup();
        tree.position.set(item.x, item.y ?? 0, item.z);
        tree.userData.landscape = item.id;
        tree.visible = v === 0;
        this.group.add(tree); kinds.push(tree);
      }
      this.trees.set(item.id, kinds);
    }
    this.selection.visible = false;
    this.selection.renderOrder = 20;
    this.group.add(this.selection);
    this.refill();
  }

  setCleared(ids: readonly string[], back: ReadonlyMap<string, number> = new Map(), variants: ReadonlyMap<string, number> = new Map()) {
    const key = ids.join('|') + '#' + [...back].join('|') + '#' + [...variants].join('|') + '#' + [...this.islands].join('|');
    if (key === this.key) return;
    this.key = key;
    this.cleared = new Set(ids);
    this.back = new Map(back);
    this.variants = new Map(variants);
    this.refill();
    const sel = this.selection.userData.id as string | undefined;
    if (sel) this.highlight(this.shown(sel) ? sel : null);
  }

  private refill() {
    const transform = new Object3D();
    for (const batch of this.batches) {
      batch.active = batch.items.filter((x) => this.shown(x.id));
      batch.active.forEach((item, i) => {
        const { x, z } = landscapePosition(item, this.pondLevel, this.homeLevel);
        transform.position.set(x, item.y ?? (item.kind === 'stone' ? (item.id === 'native-rock:large' ? 0.15 : 0.04) : 0), z);
        transform.rotation.y = (item.seed % 628) / 100;
        transform.scale.setScalar(item.size * this.scaleOf(item.id));
        transform.updateMatrix();
        batch.mesh.setMatrixAt(i, transform.matrix);
      });
      batch.mesh.count = batch.active.length;
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.mesh.computeBoundingSphere();
    }
    for (const [id, kinds] of this.trees) {
      const v = this.cleared.has(id) ? this.variants.get(id) ?? 0 : 0;
      const item = landscapeItem(id)!;
      const { x, z } = landscapePosition(item, this.pondLevel, this.homeLevel);
      kinds.forEach((tree, i) => {
        tree.visible = i === v && this.shown(id);
        tree.scale.setScalar(this.scaleOf(id) || 1);
        tree.position.set(x, item.y ?? 0, z);
      });
    }
  }
  /** Which islands exist: scenery appears on a satellite island once it is built. */
  setIslands(ids: readonly string[]) {
    const next = new Set(['home', 'flower-islet', ...ids]);
    if ([...next].sort().join() === [...this.islands].sort().join()) return;
    this.islands = next; this.key = ''; this.refill();
  }

  setHomeLevels(home: number, pond: PondShape) {
    if (home === this.homeLevel && pond === this.pondLevel) return;
    this.homeLevel = home; this.pondLevel = pond; this.key = ''; this.refill(); this.highlight(null);
  }

  get pickables(): Object3D[] {
    return [...this.batches.filter((b) => b.mesh.count > 0).map((b) => b.mesh), ...[...this.trees.values()].flat().filter((g) => g.visible)];
  }
  idForHit(object: Object3D, instanceId?: number) {
    if (object.userData.landscape) return object.userData.landscape as string;
    const batch = this.batches.find((b) => b.mesh === object);
    return instanceId === undefined ? undefined : batch?.active[instanceId]?.id;
  }
  grassAt(x: number, z: number) {
    const item = landscapeItem(grassPatchId(x, z));
    return !landscapeBlocked(x, z) && item && this.shown(item.id) ? item.id : undefined;
  }
  highlight(id: string | null) {
    const item = id ? landscapeItem(id) : undefined;
    this.selection.visible = !!item && this.shown(item.id);
    if (!item) return;
    this.selection.userData.id = item.id;
    const r = item.kind === 'grass' ? GRASS_PATCH_SIZE / 2 : Math.max(0.25, item.radius * (this.scaleOf(item.id) || 1) + 0.08);
    const points = item.kind === 'grass'
      ? [[-r, -r], [r, -r], [r, r], [-r, r]]
      : Array.from({ length: 48 }, (_, i) => [Math.cos(i * Math.PI / 24) * r, Math.sin(i * Math.PI / 24) * r]);
    this.selection.geometry.setFromPoints(points.map(([x, z]) => new Vector3(x, 0.045, z)));
    this.selection.geometry.computeBoundingSphere();
    const { x, z } = landscapePosition(item, this.pondLevel, this.homeLevel);
    this.selection.position.set(x, item.y ?? 0, z);
  }
}
