import { BufferGeometry, Group, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, Object3D, Vector3 } from 'three';
import { LANDSCAPE, GRASS_PATCH_SIZE, grassPatchId, landscapeBlocked, landscapeItem, type LandscapeItem } from '../landscape';
import { BASE_MAT, Geo, P, Rand } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';

interface Batch { mesh: InstancedMesh; items: readonly LandscapeItem[]; active: LandscapeItem[] }

/** A few instanced draw calls, while each flower, shrub and stone keeps an individual persistent ID. */
export class Landscape {
  readonly group = new Group();
  private batches: Batch[] = [];
  private trees = new Map<string, Group>();
  private cleared = new Set<string>();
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
    batch(LANDSCAPE.filter((x) => x.kind === 'stone'), (g) => g.ell(0, 0, 0, 1, 0.55, 0.8, P.stone2, 7, 4));
    batch(LANDSCAPE.filter((x) => x.kind === 'shrub'), (g) => art.shrub(g, new Rand(77), 0, 0));
    batch(LANDSCAPE.filter((x) => x.kind === 'mushroom'), (g) => art.mushroom(g, 0, 0, 0, 1));
    for (let color = 0; color < 4; color++) {
      batch(LANDSCAPE.filter((x) => x.kind === 'flower' && x.seed % 4 === color), (g) => {
        g.cyl([0, 0, 0], [0, 0.24, 0], 0.014, P.leaf, 4);
        g.ell(0, 0.27, 0, 0.075, 0.056, 0.075, [P.white, P.pink, P.purple, P.yellow][color], 6, 3);
      });
    }
    for (const item of LANDSCAPE.filter((x) => x.kind === 'tree')) {
      const geo = new Geo();
      art.tree(geo, new Rand(item.seed), 0, 0, item.size, leaves, season === 'winter');
      const tree = geo.toGroup();
      tree.position.set(item.x, item.y ?? 0, item.z);
      tree.userData.landscape = item.id;
      this.group.add(tree); this.trees.set(item.id, tree);
    }
    this.selection.visible = false;
    this.selection.renderOrder = 20;
    this.group.add(this.selection);
    this.refill();
  }

  setCleared(ids: readonly string[]) {
    const key = ids.join('|');
    if (key === this.key) return;
    this.key = key;
    this.cleared = new Set(ids);
    this.refill();
    if (this.selection.userData.id && this.cleared.has(this.selection.userData.id)) this.highlight(null);
  }

  private refill() {
    const transform = new Object3D();
    for (const batch of this.batches) {
      batch.active = batch.items.filter((x) => !this.cleared.has(x.id));
      batch.active.forEach((item, i) => {
        transform.position.set(item.x, item.y ?? (item.kind === 'stone' ? (item.id === 'native-rock:large' ? 0.15 : 0.04) : 0), item.z);
        transform.rotation.y = (item.seed % 628) / 100;
        transform.scale.setScalar(item.size);
        transform.updateMatrix();
        batch.mesh.setMatrixAt(i, transform.matrix);
      });
      batch.mesh.count = batch.active.length;
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.mesh.computeBoundingSphere();
    }
    for (const [id, tree] of this.trees) tree.visible = !this.cleared.has(id);
  }

  get pickables(): Object3D[] {
    return [...this.batches.filter((b) => b.mesh.count > 0).map((b) => b.mesh), ...[...this.trees.values()].filter((g) => g.visible)];
  }
  idForHit(object: Object3D, instanceId?: number) {
    if (object.userData.landscape) return object.userData.landscape as string;
    const batch = this.batches.find((b) => b.mesh === object);
    return instanceId === undefined ? undefined : batch?.active[instanceId]?.id;
  }
  grassAt(x: number, z: number) {
    const item = landscapeItem(grassPatchId(x, z));
    return !landscapeBlocked(x, z) && item && !this.cleared.has(item.id) ? item.id : undefined;
  }
  highlight(id: string | null) {
    const item = id ? landscapeItem(id) : undefined;
    this.selection.visible = !!item && !this.cleared.has(item.id);
    if (!item) return;
    this.selection.userData.id = item.id;
    const r = item.kind === 'grass' ? GRASS_PATCH_SIZE / 2 : Math.max(0.25, item.radius + 0.08);
    const points = item.kind === 'grass'
      ? [[-r, -r], [r, -r], [r, r], [-r, r]]
      : Array.from({ length: 48 }, (_, i) => [Math.cos(i * Math.PI / 24) * r, Math.sin(i * Math.PI / 24) * r]);
    this.selection.geometry.setFromPoints(points.map(([x, z]) => new Vector3(x, 0.045, z)));
    this.selection.geometry.computeBoundingSphere();
    this.selection.position.set(item.x, item.y ?? 0, item.z);
  }
}
