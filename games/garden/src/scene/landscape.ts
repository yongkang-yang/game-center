import { seasonProgress } from './seasons';
import { inSecondaryCottage } from '../secondary-cottage';
import { CHERRY, speciesTree } from './species-trees';
import { COTTAGE_WIDE_FOOTPRINT, inCottage } from '../layout';
import { BufferGeometry, Group, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, Object3D, Vector3 } from 'three';
import { LANDSCAPE, GRASS_PATCH_SIZE, grassPatchId, landscapeBlocked, landscapeItem, landscapePosition, sceneryThinned, type LandscapeItem } from '../landscape';
import { inPond, type PondShape } from '../home-expansion';
import { BASE_MAT, Geo, Rand } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';
import { boulder, FIELD_STONE } from './island-mesh';
import { flowerClump } from './planting';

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
  private finished = false;
  setFinished(finished: boolean) { if (finished === this.finished) return; this.finished = finished; this.key = ''; this.refill(); }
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
      if (sceneryThinned(item, this.homeLevel, this.finished)) return false;
    }
    if ((item.island === 'farm' || item.island === 'factory') && sceneryThinned(item, this.homeLevel, this.finished)) return false;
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
    // weathered field stones: a large faceted one with two smaller ones leaning on it, within the same footprint as
    // the original single stone (tap radius unchanged)
    batch(LANDSCAPE.filter((x) => x.kind === 'stone'), (g) => {
      const r = new Rand(31);
      boulder(g, r, [-0.08, 0.06, -0.04], [0.68, 0.56, 0.58], FIELD_STONE, 20);
      boulder(g, r, [0.56, -0.02, 0.3], [0.32, 0.34, 0.3], FIELD_STONE, 15);
      boulder(g, r, [-0.5, -0.06, 0.5], [0.24, 0.24, 0.22], FIELD_STONE, 13);
    });
    // three in five drop their leaves for the winter, the others are evergreen
    LANDSCAPE.filter((x) => x.kind === 'shrub').reduce<LandscapeItem[][]>((sets, x, i) => { sets[i % 5 < 3 ? 0 : 1].push(x); return sets; }, [[], []])
      .forEach((items, evergreen) => batch(items, (g) => art.shrub(g, new Rand(77), 0, 0, 1, 0, !!evergreen)));
    batch(LANDSCAPE.filter((x) => x.kind === 'mushroom'), (g) => art.mushroom(g, 0, 0, 0, 1));
    for (let color = 0; color < 4; color++) {
      batch(LANDSCAPE.filter((x) => x.kind === 'flower' && x.seed % 4 === color), (g) =>
        flowerClump(g, new Rand(11 + color), 0, 0, 0, 1, ['#fffaf0', '#f28fae', '#a98adb', '#ffd257'][color], (['daisy', 'cup', 'spire', 'star'] as const)[color]));
    }
    const winter = season === 'winter';
    const GOLDEN = ['#e7b545', '#f0c862', '#d99d34', '#f4d88a'];
    for (const item of LANDSCAPE.filter((x) => x.kind === 'tree')) {
      const kinds: Group[] = [];
      for (let v = 0; v < 4; v++) {
        const geo = new Geo(), r = new Rand(item.seed + v);
        if (v === 1) art.cypress(geo, r, 0, 0, item.size * 1.1);
        else if (v === 2) speciesTree(geo, r, { kind: 'sakura', progress: seasonProgress(), season, leaves: CHERRY, stage: 2, size: item.size * 1.5 });
        else art.tree(geo, r, 0, 0, item.size * (v ? 0.9 : 1), v === 3 ? GOLDEN : leaves, winter);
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
        // the two old trees keep their trunks' footprint but no longer tower over the expanded house
        tree.scale.setScalar((this.scaleOf(id) || 1) * (item.island === 'home' && this.homeLevel >= 2 ? .72 : 1));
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
