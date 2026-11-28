// Factory island: code terrain/icons and the user's cleaned AI warehouse/workshops.
// Model requests start only after the camera moves into the industry region. Main and
// LOD are cached separately; returning home swaps to LOD without a startup dependency.
import { harborGeometry, disposeHarbor } from './harbor';
import { PointLight, CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Box3, Group, Mesh, Object3D, Vector3, MeshStandardMaterial, MathUtils, Ray, type Material, type PerspectiveCamera } from 'three';
import type { Garden } from '../sim';
import { FACTORY, FACTORY_R, ISLAND_DESIGN } from '../islands';
import { FACTORIES, WAREHOUSE_AT, factoryBuilt, factoryClosed, factoryLevel, factoryVisible, hasIndustry, ordersFor, readyOrders, type FactoryId } from '../industry';
import { projectOf, type Site } from '../expansion';
import { Geo, Rand, P, lantern } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';
import { badge } from './props';
import { cachedModel } from './model-cache';

export const factoryIslandOutline = (a: number) => FACTORY_R + .22 * Math.sin(a * 3 + .8) + .14 * Math.sin(a * 5);
const outline = factoryIslandOutline;
const HEIGHTS = new Map<string, number>();
// The sawmill faces front like the other workshops (waterwheel at its side); scale and base as supplied.
const SAWMILL_TURN = 0;
type Point = readonly [number, number];
// Branches meet on open ground, reaching each entrance without crossing another workshop.
export const WALKS: readonly (readonly Point[])[] = [
  [[-.8, 1.8], [-2.6, 2.6], [-4.5, 2.6]],
  [[-.8, 1.8], [-.8, .1], [-1.55, -1.15]],
  [[-.8, .1], [-.55, -.7], [2, -.8]],
  [[-.8, 1.8], [.4, 3.3], [2.6, 3.15]],
];
const WORKSHOP_WALKS: readonly (readonly Point[])[] = [
  [[-1.55, -1.15], [-.65, -2.8], [-.85, -3.55], [-2.7, -3.45], [-4.20, -3.04]],
  [[2.6, 3.15], [3.08, 4.78], [4.1, 5.05], [4.95, 4.85]],
];
function pathDistance(x: number, z: number, walks: readonly (readonly [Point, Point])[]) {
  return Math.min(...walks.map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
  }));
}
export class IndustryScene {
  private root = new Group();
  private structures = new Group();
  private marks = new Group();
  private terrain = false;
  // Reuse the BD-227 level-aware terrain adapter verbatim; no second expansion shell.
  private terrainLevel = 0;
  private terrainRoot = new Group();
  private harbor = new Group();
  private harborKey = '';
  private syncHarbor(g: Garden) {
    const key = this.resolution === 'none' ? '' : JSON.stringify([g.expansion.built, g.islands.find(i => i.id === FACTORY)?.level]);
    if (key === this.harborKey) return;
    this.harborKey = key; disposeHarbor(this.harbor); this.root.remove(this.harbor);
    this.harbor = key ? harborGeometry(g, this.glow) : new Group(); this.root.add(this.harbor);
  }
  private structuresKey = '';
  private marksKey = '';
  private garden: Garden | null = null;
  private clock = 0;
  private resolution: 'main' | 'lod' | 'none' = 'none';
  private visited = false;
  private showFactoryLabels = true;
  private markWorld = new Vector3();
  private lights: PointLight[] = [];
  private flights: { object: Object3D; from: Vector3; t: number }[] = [];
  readonly pickables: Object3D[] = [];
  constructor(private island: () => Group, private ground: Material, private glow: MeshStandardMaterial, private season: Season) {}
  sync(g: Garden, now: number) {
    this.garden = g; this.clock = now - Date.now();
    const site = g.expansion.site && projectOf(g.expansion.site.project)?.island === FACTORY ? g.expansion.site : null;
    const visible = hasIndustry(g) || !!site;
    this.root.visible = visible;
    if (!visible) { this.pickables.length = 0; this.structuresKey = ''; this.marksKey = ''; return; }
    const level = g.islands.find(i => i.id === FACTORY)?.level ?? 1;
    if (!this.terrain || this.terrainLevel !== level) { this.terrainLevel = level; this.buildTerrain(); }
    this.syncHarbor(g);
    const key = JSON.stringify([FACTORIES.map((f) => factoryLevel(g, f.id)), site?.project, site?.startedAt, this.resolution]);
    if (key !== this.structuresKey) { this.structuresKey = key; this.buildStructures(g, site); this.marksKey = ''; }
    const mk = JSON.stringify(FACTORIES.map((f) => [f.id, ordersFor(g, f.id).length, readyOrders(g, f.id, now).map((o) => o.id)]));
    if (mk !== this.marksKey) { this.marksKey = mk; this.buildMarks(g, now); }
    this.pickables.splice(0, this.pickables.length, this.structures, this.marks, this.harbor);
  }
  private clear(group: Group) {
    for (const c of [...group.children]) { group.remove(c); c.traverse((o) => {
      if ((o as Mesh).isMesh && !o.userData.shared) (o as Mesh).geometry.dispose();
    }); }
  }
  private geometry(geo: Geo, id?: string) {
    const o = geo.toGroup({ glow: this.glow, cast: true, receive: true });
    if (id) o.traverse((x) => { x.userData.industry = id; });
    return o;
  }
  private buildTerrain() {
    this.terrain = true; this.island().add(this.root); this.root.add(this.structures, this.marks, this.terrainRoot);
    this.clear(this.terrainRoot);
    const outline = this.terrainLevel >= 2 ? (a: number) => 7.8 + .2 * Math.sin(a * 3) : factoryIslandOutline;
    const geo = new Geo();
    art.island(geo, outline, 0, 0, 0, 4.6, 216, this.season, { vines: 32, pillars: 12, stones: 25 });
    const mesh = new Mesh(geo.geometry('all')!, this.ground); mesh.receiveShadow = true; mesh.castShadow = true; this.terrainRoot.add(mesh);
    const paths = this.terrainLevel >= 2 ? [...WALKS, ...WORKSHOP_WALKS] : WALKS;
    const walks = paths.flatMap(points => points.slice(1).map((b, i) => [points[i], b] as const));
    const path = new Geo(), r = new Rand(2164);
    for (const [a, b] of walks) {
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .48);
      for (let k = 0; k <= count; k++) {
        const t = k / count, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        path.ell(x + r.uniform(-.05, .05), .045, z + r.uniform(-.05, .05), .34, .035, .28, r.choice([P.stone, P.stone2, '#c9c2aa']), 7, 3);
      }
    }
    this.terrainRoot.add(this.geometry(path));
    const planting = new Geo();
    // the island's three trees are tidy-able landscape items now (island-scenery.ts: factory-tree:0..2)
    // Low borders separate workshops without screening their entrances or waterwheel.
    for (const [x, z] of [[-.2, -2.3], [.1, -3.1], [4.5, -.6], [4.5, .2], [-4.4, -3.9], [-1, 4.7], [.1, 4.7], [3.8, 4.2]]) {
      const workshopLot = (x === -4.4 && z === -3.9) || (x === 3.8 && z === 4.2);
      if (this.terrainLevel < 2 || !workshopLot) art.shrub(planting, r, x, z, .85);
    }
    art.groundCover(planting, r, outline, 150, (x, z) =>
      pathDistance(x, z, walks) < .55 ||
      (Math.abs(x - WAREHOUSE_AT.x) < 1.25 && Math.abs(z - WAREHOUSE_AT.z) < 1.2) ||
      FACTORIES.some((f) => f.id !== 'refinery' && (this.terrainLevel >= 2 || f.id !== 'blacksmith' && f.id !== 'mixer') && Math.abs(x - f.x) < (f.id === 'sawmill' ? 2.1 : 1.85) && Math.abs(z - f.z) < 1.9));
    this.terrainRoot.add(this.geometry(planting));
  }
  private builds = 0;
  private buildStructures(g: Garden, site: Site | null) {
    this.builds++; // a model arriving rebuilds with the same key: measure the buildings again
    this.clear(this.structures); this.lights = [];
    if (hasIndustry(g)) {
      const { x, z } = WAREHOUSE_AT;
      const path = `industry/warehouse${this.resolution === 'lod' ? '.lod' : ''}`;
      const model = this.resolution === 'none' ? null : cachedModel(path, () => { this.structuresKey = ''; this.marksKey = ''; });
      if (model) {
        const bounds = new Box3().setFromObject(model);
        const floor = .02 - bounds.min.y;
        HEIGHTS.set('warehouse', bounds.max.y + floor);
        const o = model.clone(true); o.position.set(x, floor, z);
        o.traverse((node) => { node.userData.industry = 'warehouse'; }); this.structures.add(o);
        // A tiny core beneath the supplied porch lamp uses the world's separate night-glow material.
        const core = new Geo(); core.ell(x, floor + .79, z + 1.025, .055, .025, .045, P.window2, 7, 3);
        this.structures.add(this.geometry(core, 'warehouse'));
        const lamp = new PointLight('#ffca86', 0, 3, 1.5);
        lamp.position.set(x, floor + .76, z + 1.18); lamp.userData.nightIntensity = 1.6;
        this.structures.add(lamp); this.lights.push(lamp);
      } else {
        // Keep the existing warehouse interactive while loading or after a failed download.
        HEIGHTS.set('warehouse', 2.02);
        const geo = new Geo();
        geo.box(x, .02, z, 2.0, .18, 1.65, P.stone);
        geo.box(x, .2, z, 1.8, 1.25, 1.5, P.woodlight);
        geo.box(x, .22, z + .76, .82, 1.1, .05, '#886344');
        geo.box(x - .72, .2, z + .9, .08, 1.4, .08, P.wood);
        geo.box(x + .72, .2, z + .9, .08, 1.4, .08, P.wood);
        geo.tri([x-1,1.4,z+.78], [x+1,1.4,z+.78], [x,1.95,z+.78], P.woodlight);
        geo.tri([x+1,1.4,z-.78], [x-1,1.4,z-.78], [x,1.95,z-.78], P.woodlight);
        geo.quad([x-1.1,1.42,z-.95], [x-1.1,1.42,z+.95], [x,2.02,z+.95], [x,2.02,z-.95], P.roof2);
        geo.quad([x,2.02,z-.95], [x,2.02,z+.95], [x+1.1,1.42,z+.95], [x+1.1,1.42,z-.95], P.roof4);
        geo.cyl([x+.7,.2,z+1.0], [x+.7,.64,z+1.0], .22, P.woodmid, 8);
        for (const dx of [-.55, .55]) geo.box(x + dx, .5, z + .8, .32, .45, .05, P.window);
        for (let k = 0; k < 3; k++) geo.box(x - .9 + k * .38, .2, z + 1.0, .32, .32, .32, P.woodmid);
        this.structures.add(this.geometry(geo, 'warehouse'));
      }
    }
    for (const f of FACTORIES) {
      if (!factoryVisible(g, f.id) || f.id === 'refinery') continue;
      if (!factoryBuilt(g, f.id)) {
        const geo = new Geo(); geo.box(f.x, .03, f.z, 2.4, .1, 2.1, P.stone);
        for (const dx of [-.9, .9]) geo.box(f.x + dx, .1, f.z, .1, .5, .1, P.wood);
        // a lot that can't be started yet stays as scenery and doesn't send you to the plan board
        this.structures.add(this.geometry(geo, factoryClosed(f.id) ? undefined : 'plan'));
        continue;
      }
      const light = new Geo(); lantern(light, f.x - 1.3, f.z + 1.2, 0, .9); this.structures.add(this.geometry(light, `factory:${f.id}`));
      const lamp = new PointLight('#ffca86', 0, 5.5, 1.5); lamp.position.set(f.x, 1.15, f.z + 1.65); this.structures.add(lamp); this.lights.push(lamp);
      const path = `industry/${f.id}${this.resolution === 'lod' ? '.lod' : ''}`;
      const workshop = f.id === 'blacksmith' || f.id === 'mixer';
      const model = this.resolution === 'none' ? null : cachedModel(path, () => { this.structuresKey = ''; this.marksKey = ''; }, workshop ? object => {
        object.traverse(node => {
          if (!(node instanceof Mesh)) return;
          if (!node.geometry.getAttribute('normal')) node.geometry.computeVertexNormals();
          (node.material as MeshStandardMaterial).flatShading = true;
        });
      } : undefined);
      if (model) {
        const bounds = new Box3().setFromObject(model);
        const floor = .02 - bounds.min.y;
        HEIGHTS.set(f.id, bounds.max.y + floor);
        const o = model.clone(true); o.position.set(f.x, floor, f.z);
        if (f.id === 'sawmill') o.rotation.y = SAWMILL_TURN;
        o.traverse((x) => { x.userData.industry = `factory:${f.id}`; }); this.structures.add(o);
      } else {
        // A labelled simple stand-in also keeps interaction available after a failed download.
        const geo = new Geo(); geo.box(f.x, .08, f.z, 1.8, 1, 1.6, P.walls);
        geo.box(f.x, 1.08, f.z, 2.0, .15, 1.8, P.roof);
        geo.box(f.x - .55, 1.2, f.z - .4, .26, .9, .26, P.terra);
        HEIGHTS.set(f.id, f.height);
        this.structures.add(this.geometry(geo, `factory:${f.id}`));
      }
      const level = factoryLevel(g, f.id);
      if (workshop && level > 1) {
        const gear = new Geo();
        const x = f.x + (f.id === 'mixer' ? .88 : -1.60), z = f.z + (f.id === 'mixer' ? 1.40 : .45);
        gear.box(x, .025, z, .56, .065, .41, P.woodmid);
        if (f.id === 'blacksmith') {
          for (const offset of [-.14, 0, .14]) gear.box(x + offset, .09, z, .085, .075, .37, P.metal);
          if (level === 3) gear.box(x, .165, z, .4, .07, .28, P.tin2);
        } else {
          gear.ell(x, .17, z, .27, .13, .18, P.stone2, 8, 4);
          if (level === 3) gear.ell(x + .09, .36, z, .23, .12, .15, P.walls, 8, 4);
        }
        this.structures.add(this.geometry(gear, `factory:${f.id}`));
      }
    }
    if (factoryBuilt(g, 'refinery')) {
      const geo = new Geo(); geo.cyl([3.4, .15, -1.6], [3.4, 1.1, -1.6], .24, P.tin2, 8);
      geo.cyl([3.4, .35, -1.6], [2.9, .35, -1.6], .07, P.woodmid, 6);
      this.structures.add(this.geometry(geo, 'factory:refinery'));
      const sign = badge('油', '#aa795d', .5); sign.position.set(3.4, 1.55, -1.6); sign.userData.industry = 'factory:refinery'; this.structures.add(sign);
    }
    if (site && !site.project.startsWith('refinery_')) {
      const f = FACTORIES.find(f => f.id === site.project || site.project === `${f.id}_2` || site.project === `${f.id}_3`);
      const upgrade = f && f.id !== site.project;
      const x = f?.x ?? 0, z = f?.z ?? 0;
      if (!upgrade) {
        const geo = new Geo();
        for (const dx of [-1.2, 1.2]) for (const dz of [-1, 1]) geo.box(x + dx, .08, z + dz, .09, 2, .09, P.wood);
        for (const y of [.8, 1.7]) geo.box(x, y, z - 1, 2.6, .12, .12, P.woodlight);
        this.structures.add(this.geometry(geo, 'plan'));
      }
      const mark = badge(site.startedAt ? '工' : '建', '#bc8653', .65);
      mark.position.set(x, upgrade ? (HEIGHTS.get(f.id) ?? f.height) + .55 : 2.5, z);
      mark.userData.industry = 'plan'; this.structures.add(mark);
    }
  }
  private buildMarks(g: Garden, now: number) {
    this.clear(this.marks); if (!hasIndustry(g)) return;
    for (const f of FACTORIES) {
      if (!factoryVisible(g, f.id) || f.id === 'refinery') continue;
      if (!factoryBuilt(g, f.id)) continue;
      const ready = readyOrders(g, f.id, now), height = (HEIGHTS.get(f.id) ?? f.height) + .55;
      if (this.showFactoryLabels) {
        const sign = factoryLabel(f.name, `${ordersFor(g, f.id).length}/4`, ready.length > 0);
        // Put queue signs on empty ground outside each facade.
        const signX = f.x + (f.id === 'brick_kiln' ? 2.3 : 0);
        const signZ = f.z + (f.id === 'brick_kiln' ? .9 : f.id === 'blacksmith' || f.id === 'mixer' ? 1.88 : 3.0);
        sign.position.set(signX, .25, signZ); sign.userData.industry = ready.length ? `collect:${f.id}:${ready[0].id}` : `factory:${f.id}`;
        this.marks.add(sign);
      }
      if (ready.length) {
        const object = collectionBadge(ready[0].output, ready.reduce((sum, o) => sum + o.amount, 0));
        object.position.set(f.x, height, f.z); object.userData.bob = height; object.userData.collectionBadge = true;
        object.userData.industry = `collect:${f.id}:${ready[0].id}`; this.marks.add(object);
      }
    }
    const warehouse = badge('仓', '#78936a', .55); warehouse.position.set(WAREHOUSE_AT.x, (HEIGHTS.get('warehouse') ?? 2.02) + .43, WAREHOUSE_AT.z); warehouse.userData.industry = 'warehouse'; this.marks.add(warehouse);
  }
  private boxes: { id: string; box: Box3 }[] = [];
  private boxesKey = '';
  private ray = new Ray();
  private hitPoint = new Vector3();
  /** Which building an industry id belongs to: 'factory:sawmill' / 'collect:sawmill:order-3' → 'sawmill'. */
  private static owner = (id: string) => id === 'warehouse' ? 'warehouse' : id.split(':')[1] ?? id;
  /**
   * Ground signs are drawn on top (so trees and flowers never cover them), which also let a sign behind
   * another building float over that building's eaves. A sign whose line of sight crosses a different
   * building is put on a layer that is neither drawn nor picked; trees and planting don't count.
   */
  private hideSignsBehindBuildings(camera: Vector3) {
    const key = String(this.builds);
    if (key !== this.boxesKey) {
      this.boxesKey = key;
      // the island may have just been attached: settle the whole parent chain before measuring in world space
      this.root.updateWorldMatrix(true, true);
      const byId = new Map<string, Box3>();
      for (const o of this.structures.children) {
        const id = o.userData.industry as string | undefined;
        if (!id || id === 'plan') continue;
        const owner = IndustryScene.owner(id), box = new Box3().setFromObject(o);
        if (!box.isEmpty()) byId.set(owner, (byId.get(owner) ?? new Box3()).union(box));
      }
      this.boxes = [...byId].map(([id, box]) => ({ id, box }));
    }
    for (const o of this.marks.children) {
      if (!o.userData.label) continue;
      const own = IndustryScene.owner(o.userData.industry), at = o.getWorldPosition(this.markWorld), d = camera.distanceTo(at);
      this.ray.origin.copy(camera); this.ray.direction.copy(at).sub(camera).normalize();
      const hidden = this.boxes.some(({ id, box }) => id !== own && !!this.ray.intersectBox(box, this.hitPoint) && camera.distanceTo(this.hitPoint) < d - .3);
      o.layers.set(hidden ? 31 : 0);
    }
  }
  private screen = new Vector3();
  /**
   * Roof bubbles are drawn on top of everything, so from some angles a bubble on a far roof lands on a
   * near one. The nearest keep their place; a farther bubble that would overlap one already placed is
   * lifted until it clears it. Runs after the bob, so nothing accumulates between frames.
   */
  private declutter(view: PerspectiveCamera) {
    const bubbles = this.marks.children.filter((o) => o.userData.collectionBadge && o.visible)
      .map((o) => ({ o, d: view.position.distanceTo(o.position.clone().applyMatrix4(o.parent!.matrixWorld)) }))
      .sort((a, b) => a.d - b.d);
    if (bubbles.length < 2) return;
    const tan = Math.tan(MathUtils.degToRad(view.fov) / 2), pad = .02;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const { o, d } of bubbles) {
      // size in normalized device coordinates (both axes span 2)
      const h = o.scale.y / (tan * d), w = o.scale.x / (tan * d * view.aspect);
      let lift = 0;
      for (let i = 0; i < 6; i++) {
        this.screen.copy(o.position).setY(o.position.y + lift).applyMatrix4(o.parent!.matrixWorld).project(view);
        const { x, y } = this.screen;
        const hit = placed.find((r) => Math.abs(x - r.x) < (w + r.w) / 2 + pad && Math.abs(y - r.y) < (h + r.h) / 2 + pad);
        if (!hit) { placed.push({ x, y, w, h }); break; }
        // world units per NDC unit at this distance is tan * d
        lift += (hit.y + (hit.h + h) / 2 + pad - y) * tan * d;
      }
      o.position.y += lift;
    }
  }
  collectFx(id: FactoryId, material: string) {
    const f = FACTORIES.find((f) => f.id === id)!;
    const object = collectionBadge(material, 1), from = new Vector3(f.x, (HEIGHTS.get(id) ?? f.height) + .55, f.z);
    object.position.copy(from); this.root.add(object); this.flights.push({ object, from, t: 0 });
  }
  update(dt: number, time: number, view: PerspectiveCamera, target: Vector3, low: boolean, night: boolean, portrait: boolean) {
    const camera = view.position;
    if (!this.root.visible || !this.garden) return;
    const at = ISLAND_DESIGN[FACTORY].at;
    const nearRegion = Math.hypot(target.x - at.x, target.z - at.z) < FACTORY_R + 5; // the gate and the main island stay outside
    this.visited ||= nearRegion;
    this.marks.visible = nearRegion; // distant islands keep their silhouettes instead of full-size UI labels
    for (const light of this.lights) { light.visible = nearRegion && night; light.intensity = night ? (light.userData.nightIntensity ?? 3.2) : 0; }
    const distance = camera.distanceTo(new Vector3(at.x, at.y, at.z));
    // At the portrait overview the roof bubbles already communicate the job.
    // Rebuild without redundant ground signs (and their hit targets); close-ups retain names.
    const showLabels = !portrait || distance < 35;
    if (showLabels !== this.showFactoryLabels) { this.showFactoryLabels = showLabels; this.marksKey = ''; }
    const resolution = !this.visited ? 'none' : !low && nearRegion && distance < 45 ? 'main' : 'lod';
    if (resolution !== this.resolution) { this.resolution = resolution; this.structuresKey = ''; }
    // Order completion, including after tab suspension, needs no server timer.
    this.sync(this.garden, Date.now() + this.clock);
    for (const o of this.marks.children) {
      if (o.userData.bob) o.position.y = o.userData.bob + Math.sin(time * 2.4 + o.position.x * 1.7) * .05;
      if ((o as Sprite).isSprite) {
        // Keep scene targets touchable when the portrait camera pulls back.
        const scale = Math.max(.18, camera.distanceTo(o.getWorldPosition(this.markWorld)) / 31);
        // ground signs stand on the grass: lift them by half their height so a far camera never sinks them
        if (o.userData.label) { o.scale.set(2.5 * scale, .76 * scale, 1); o.position.y = .12 + .38 * scale; }
        else if (o.userData.collectionBadge) o.scale.set(1.95 * scale, 1.1556 * scale, 1);
        else o.scale.setScalar(.95 * scale);
      }
    }
    this.declutter(view);
    this.hideSignsBehindBuildings(camera);
    for (const f of [...this.flights]) {
      f.t += dt; const t = Math.min(1, f.t / 1.15);
      f.object.position.lerpVectors(f.from, new Vector3(WAREHOUSE_AT.x, 1.1, WAREHOUSE_AT.z), t);
      f.object.position.y += Math.sin(t * Math.PI) * 1.4; f.object.scale.set(1.95 * (1 - t * .5), 1.1556 * (1 - t * .5), 1);
      if (t >= 1) { this.root.remove(f.object); f.object.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose(); }); this.flights.splice(this.flights.indexOf(f), 1); }
    }
  }
}
// A dedicated collection bubble with a hand-drawn material symbol and ready quantity.
const collectionMaterials = new Map<string, SpriteMaterial>();
function collectionBadge(material: string, amount: number) {
  const key = `${material}:${amount}`;
  let paint = collectionMaterials.get(key);
  if (!paint) {
    // A dedicated collection capsule: its own canvas, material, aspect and three icons.
    // Only the warm palette / soft border language is inspired by the plant hint.
    // drawn at 3x so the sprite stays sharp when the camera zooms in
    const canvas = document.createElement('canvas'); canvas.width = 216 * 3; canvas.height = 128 * 3;
    const g = canvas.getContext('2d')!; g.scale(3, 3);
    g.fillStyle = 'rgba(40,30,20,.22)'; g.beginPath(); g.roundRect(14, 20, 188, 100, 50); g.fill();
    g.fillStyle = '#fff8ec'; g.beginPath(); g.roundRect(14, 14, 188, 100, 50); g.fill();
    g.lineWidth = 7; g.strokeStyle = '#9bb681'; g.stroke();
    g.lineWidth = 3; g.lineJoin = 'round';
    if (material === 'plank') {
      for (let k = 2; k >= 0; k--) {
        const x = 37 + k * 4, y = 43 + k * 12;
        g.fillStyle = k % 2 ? '#d6ac73' : '#bc8b56'; g.strokeStyle = '#92663f';
        g.beginPath(); g.roundRect(x, y, 58, 17, 4); g.fill(); g.stroke();
        g.strokeStyle = '#a47747'; g.beginPath(); g.moveTo(x + 11, y + 8); g.lineTo(x + 43, y + 8); g.stroke();
      }
    } else if (material === 'brick') {
      for (const [x, y] of [[35, 68], [66, 68], [49, 46]]) {
        g.fillStyle = '#cf8d72'; g.strokeStyle = '#ab6b57';
        g.beginPath(); g.roundRect(x, y, 31, 20, 4); g.fill(); g.stroke();
        g.strokeStyle = '#e7b49b'; g.beginPath(); g.moveTo(x + 6, y + 6); g.lineTo(x + 24, y + 6); g.stroke();
      }
    } else {
      g.fillStyle = '#9ccbd8'; g.strokeStyle = '#6c9fac';
      g.beginPath(); g.roundRect(45, 37, 44, 55, 7); g.fill(); g.stroke();
      g.strokeStyle = '#f1fbfa'; g.lineWidth = 5; g.beginPath(); g.moveTo(55, 69); g.lineTo(72, 47); g.moveTo(68, 80); g.lineTo(79, 64); g.stroke();
    }
    g.fillStyle = '#624d36'; g.font = '700 46px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`×${amount}`, 149, 67);
    const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace;
    paint = new SpriteMaterial({ map, depthTest: false, transparent: true, toneMapped: false });
    collectionMaterials.set(key, paint);
  }
  const icon = new Sprite(paint); icon.scale.set(1.95, 1.1556, 1); icon.renderOrder = 11;
  return icon;
}

const labelMaterials = new Map<string, SpriteMaterial>();
function factoryLabel(name: string, count: string, ready: boolean) {
  const text = `${name} · ${ready ? '可收' : count}`;
  let material = labelMaterials.get(text);
  if (!material) {
    // drawn at 3x so the label stays sharp when the camera zooms in
    const c = document.createElement('canvas'); c.width = 384 * 3; c.height = 112 * 3;
    const g = c.getContext('2d')!; g.scale(3, 3);
    g.fillStyle = '#fff6e7'; g.strokeStyle = ready ? '#bd8b3b' : '#8a9d8b'; g.lineWidth = 6;
    g.beginPath(); g.roundRect(4, 4, 376, 104, 35); g.fill(); g.stroke();
    g.font = '700 48px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillStyle = '#624d36'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 192, 58);
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    material = new SpriteMaterial({ map, depthTest: false, transparent: true, toneMapped: false }); labelMaterials.set(text, material);
  }
  const s = new Sprite(material); s.scale.set(2.05, .62, 1); s.renderOrder = 10; s.userData.label = true; return s;
}
