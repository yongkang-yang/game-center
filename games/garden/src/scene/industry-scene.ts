// Factory island: code terrain/warehouse/icons and the user's cleaned AI workshops.
// Model requests start only after the camera moves into the industry region. Main and
// LOD are cached separately; returning home swaps to LOD without a startup dependency.
import { PointLight, CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Box3, Group, Mesh, Object3D, Vector3, MeshBasicMaterial, MeshStandardMaterial, type Material } from 'three';
import type { Garden } from '../sim';
import { FACTORY, FACTORY_R, ISLAND_DESIGN } from '../islands';
import { FACTORIES, SAND_AT, WAREHOUSE_AT, factoryBuilt, hasIndustry, ordersFor, readyOrders, type FactoryId } from '../industry';
import { projectOf, type Site } from '../expansion';
import { Geo, P, lantern } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';
import { badge } from './props';
import { cachedModel } from './model-cache';

const outline = (a: number) => FACTORY_R + .22 * Math.sin(a * 3 + .8) + .14 * Math.sin(a * 5);
const HEIGHTS = new Map<string, number>();
export class IndustryScene {
  private root = new Group();
  private structures = new Group();
  private marks = new Group();
  private terrain = false;
  private structuresKey = '';
  private marksKey = '';
  private garden: Garden | null = null;
  private clock = 0;
  private resolution: 'main' | 'lod' | 'none' = 'none';
  private visited = false;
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
    if (!this.terrain) this.buildTerrain();
    const key = JSON.stringify([FACTORIES.map((f) => factoryBuilt(g, f.id)), site?.project, site?.startedAt, this.resolution]);
    if (key !== this.structuresKey) { this.structuresKey = key; this.buildStructures(g, site); this.marksKey = ''; }
    const mk = JSON.stringify(FACTORIES.map((f) => [f.id, ordersFor(g, f.id).length, readyOrders(g, f.id, now).map((o) => o.id)]));
    if (mk !== this.marksKey) { this.marksKey = mk; this.buildMarks(g, now); }
    this.pickables.splice(0, this.pickables.length, this.structures, this.marks);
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
    this.terrain = true; this.island().add(this.root); this.root.add(this.structures, this.marks);
    const geo = new Geo();
    art.island(geo, outline, 0, 0, 0, 4.6, 216, this.season, { vines: 12, pillars: 12, stones: 25 });
    const mesh = new Mesh(geo.geometry('all')!, this.ground); mesh.receiveShadow = true; mesh.castShadow = true; this.root.add(mesh);
    const sand = new Geo();
    sand.ell(SAND_AT.x, .025, SAND_AT.z, 2.05, .07, 1.4, '#e9d5aa', 16, 3);
    // Carry the sand right to the island rim: a beach, with no grass band outside it.
    for (let k = 0; k < 14; k++) {
      const a = 1.68 + k * .049, b = a + .05;
      const point = (angle: number, r: number): [number, number, number] => [Math.cos(angle) * r, .035, Math.sin(angle) * r];
      sand.quad(point(a, 3.65), point(a, outline(a) * 1.02), point(b, outline(b) * 1.02), point(b, 3.65), '#e9d5aa');
    }
    for (let k = 0; k < 7; k++) sand.ell(-3.7 + k * .45, .08, 4.4 + Math.sin(k) * .3, .15, .09, .1, P.white, 7, 3);
    this.root.add(this.geometry(sand));
    const path = new Geo();
    for (let k = 0; k < 9; k++) path.ell(-1 + Math.sin(k * .7) * .5, .02, -3.5 + k * .8, .48, .035, .45, '#c9b394', 7, 2);
    this.root.add(this.geometry(path));
  }
  private buildStructures(g: Garden, site: Site | null) {
    this.clear(this.structures); this.lights = [];
    if (hasIndustry(g)) {
      const geo = new Geo(), { x, z } = WAREHOUSE_AT;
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
    for (const f of FACTORIES) {
      if (!factoryBuilt(g, f.id)) {
        const geo = new Geo(); geo.box(f.x, .03, f.z, 2.4, .1, 2.1, P.stone);
        for (const dx of [-.9, .9]) geo.box(f.x + dx, .1, f.z, .1, .5, .1, P.wood);
        this.structures.add(this.geometry(geo, 'plan'));
        continue;
      }
      const light = new Geo(); lantern(light, f.x - 1.3, f.z + 1.2, 0, .9); this.structures.add(this.geometry(light, `factory:${f.id}`));
      const lamp = new PointLight('#ffca86', 0, 5.5, 1.5); lamp.position.set(f.x, 1.15, f.z + 1.65); this.structures.add(lamp); this.lights.push(lamp);
      const path = `industry/${f.id}${this.resolution === 'lod' ? '.lod' : ''}`;
      const model = this.resolution === 'none' ? null : cachedModel(path, () => { this.structuresKey = ''; this.marksKey = ''; }, (o) => {
        HEIGHTS.set(f.id, new Box3().setFromObject(o).max.y);
      });
      if (model) {
        const o = model.clone(true); o.position.set(f.x, .04, f.z);
        o.traverse((x) => { x.userData.industry = `factory:${f.id}`; }); this.structures.add(o);
      } else {
        // A labelled simple stand-in also keeps interaction available after a failed download.
        const geo = new Geo(); geo.box(f.x, .08, f.z, 1.8, 1, 1.6, P.walls);
        geo.box(f.x, 1.08, f.z, 2.0, .15, 1.8, P.roof);
        geo.box(f.x - .55, 1.2, f.z - .4, .26, .9, .26, P.terra);
        this.structures.add(this.geometry(geo, `factory:${f.id}`));
      }
    }
    if (site) {
      const f = FACTORIES.find((f) => f.id === site.project), x = f?.x ?? 0, z = f?.z ?? 0;
      const geo = new Geo();
      for (const dx of [-1.2, 1.2]) for (const dz of [-1, 1]) geo.box(x + dx, .08, z + dz, .09, 2, .09, P.wood);
      for (const y of [.8, 1.7]) geo.box(x, y, z - 1, 2.6, .12, .12, P.woodlight);
      this.structures.add(this.geometry(geo, 'plan'));
      const mark = badge(site.startedAt ? '工' : '建', '#bc8653', .65); mark.position.set(x, 2.5, z); mark.userData.industry = 'plan'; this.structures.add(mark);
    }
  }
  private buildMarks(g: Garden, now: number) {
    this.clear(this.marks); if (!hasIndustry(g)) return;
    for (const f of FACTORIES) {
      if (!factoryBuilt(g, f.id)) continue;
      const ready = readyOrders(g, f.id, now), height = Math.max(2.1, HEIGHTS.get(f.id) ?? 2.5) + .5;
      const sign = factoryLabel(f.name, `${ordersFor(g, f.id).length}/4`, ready.length > 0);
      // Put queue signs on empty ground outside each facade. Portrait framing
      // otherwise makes a readable billboard wider than the workshop's doorway.
      const signX = f.x + (f.id === 'brick_kiln' ? 2.3 : 0);
      const signZ = f.z + (f.id === 'brick_kiln' ? .9 : 3.0);
      sign.position.set(signX, .25, signZ); sign.userData.industry = ready.length ? `collect:${f.id}:${ready[0].id}` : `factory:${f.id}`;
      this.marks.add(sign);
      if (ready.length) {
        const object = materialIcon(ready[0].output); object.position.set(f.x, height + .55, f.z); object.userData.bob = height + .55; object.userData.materialIcon = true;
        object.traverse((o) => { o.userData.industry = `collect:${f.id}:${ready[0].id}`; }); this.marks.add(object);
      }
    }
    const sand = badge('沙', '#c3a675', .65); sand.position.set(SAND_AT.x, .7, SAND_AT.z); sand.userData.industry = 'sand'; this.marks.add(sand);
    const warehouse = badge('仓', '#78936a', .55); warehouse.position.set(WAREHOUSE_AT.x, 2.45, WAREHOUSE_AT.z); warehouse.userData.industry = 'warehouse'; this.marks.add(warehouse);
  }
  collectFx(id: FactoryId, material: string) {
    const f = FACTORIES.find((f) => f.id === id)!;
    const object = materialIcon(material), from = new Vector3(f.x, (HEIGHTS.get(id) ?? 2.5) + .5, f.z);
    object.position.copy(from); this.root.add(object); this.flights.push({ object, from, t: 0 });
  }
  update(dt: number, time: number, camera: Vector3, target: Vector3, low: boolean, night: boolean) {
    if (!this.root.visible || !this.garden) return;
    const at = ISLAND_DESIGN[FACTORY].at;
    const nearRegion = Math.hypot(target.x - at.x, target.z - at.z) < 22;
    this.visited ||= nearRegion;
    this.marks.visible = nearRegion; // distant islands keep their silhouettes instead of full-size UI labels
    for (const light of this.lights) { light.visible = nearRegion && night; light.intensity = night ? 3.2 : 0; }
    const distance = camera.distanceTo(new Vector3(at.x, at.y, at.z));
    const resolution = !this.visited ? 'none' : !low && nearRegion && distance < 45 ? 'main' : 'lod';
    if (resolution !== this.resolution) { this.resolution = resolution; this.structuresKey = ''; }
    // Order completion, including after tab suspension, needs no server timer.
    this.sync(this.garden, Date.now() + this.clock);
    for (const o of this.marks.children) {
      if (o.userData.bob) o.position.y = o.userData.bob + Math.sin(time * 2 + o.position.x) * .075;
      if ((o as Sprite).isSprite) {
        // Keep scene targets touchable when the portrait camera pulls back.
        const scale = Math.max(.18, camera.distanceTo(o.getWorldPosition(this.markWorld)) / 31);
        if (o.userData.label) o.scale.set(2.5 * scale, .76 * scale, 1);
        else o.scale.setScalar(.95 * scale);
      } else if (o.userData.materialIcon) {
        o.scale.setScalar(Math.max(.18, camera.distanceTo(o.getWorldPosition(this.markWorld)) / 31) * 1.25);
        iconLighting(o, night);
      }
    }
    for (const f of [...this.flights]) {
      iconLighting(f.object, night);
      f.t += dt; const t = Math.min(1, f.t / 1.15);
      f.object.position.lerpVectors(f.from, new Vector3(WAREHOUSE_AT.x, 1.1, WAREHOUSE_AT.z), t);
      f.object.position.y += Math.sin(t * Math.PI) * 1.4; f.object.scale.setScalar(1 - t * .5);
      if (t >= 1) { this.root.remove(f.object); f.object.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose(); }); this.flights.splice(this.flights.indexOf(f), 1); }
    }
  }
}
const ICON_DAY = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .9 });
// A UI affordance at night: retain the material's colours instead of losing it in the sky.
const ICON_NIGHT = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
function iconLighting(object: Object3D, night: boolean) {
  object.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).material = night ? ICON_NIGHT : ICON_DAY; });
}
function materialIcon(material: string) {
  const g = new Geo();
  if (material === 'plank') for (let i = 0; i < 3; i++) g.box(0, i * .1, 0, .65, .07, .24, i % 2 ? P.woodlight : P.woodmid, .12);
  else if (material === 'brick') for (let i = 0; i < 3; i++) g.box((i % 2) * .12, i * .1, 0, .4, .09, .24, i % 2 ? P.roof2 : P.terra);
  else { g.box(0, 0, 0, .4, .5, .06, P.blue); g.box(-.1, .15, .035, .04, .25, .01, P.white, -.4); }
  const object = g.toGroup({ cast: false, receive: false }); iconLighting(object, false); return object;
}

const labelMaterials = new Map<string, SpriteMaterial>();
function factoryLabel(name: string, count: string, ready: boolean) {
  const text = `${name} · ${ready ? '可收' : count}`;
  let material = labelMaterials.get(text);
  if (!material) {
    const c = document.createElement('canvas'); c.width = 384; c.height = 112;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff6e7'; g.strokeStyle = ready ? '#bd8b3b' : '#8a9d8b'; g.lineWidth = 6;
    g.beginPath(); g.roundRect(4, 4, 376, 104, 35); g.fill(); g.stroke();
    g.font = '700 48px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillStyle = '#624d36'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 192, 58);
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
    material = new SpriteMaterial({ map, depthTest: false, transparent: true }); labelMaterials.set(text, material);
  }
  const s = new Sprite(material); s.scale.set(2.05, .62, 1); s.renderOrder = 10; s.userData.label = true; return s;
}
