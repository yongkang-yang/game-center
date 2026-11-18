import { Box3, CatmullRomCurve3, Group, Mesh, MeshStandardMaterial, PointLight, Texture, TorusGeometry, TubeGeometry, Vector3, type Object3D } from 'three';
import type { Garden } from '../sim';
import { ISLAND_DESIGN } from '../islands';
import { SNOW, SNOW_LINE, STATION_DEPOT, FACILITIES, HANDLING_RATE, hasSnow } from '../snow-island';
import { SP } from '../materials';
import { SNOW_PADS, SNOW_DECK, SNOW_CABLE_FROM, SNOW_CABLE_TO } from '../snow-island-assets';
import { loadModel } from '../loading';
import { Geo, P } from './artisan';
import { badge } from './props';

const vec = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
export const snowCableYaw = (direction: Vector3) => Math.atan2(-direction.z, direction.x);
/** The manor's close view does not show industrial proxy islands or their suspended lines. */
export function snowRegionVisible(target: Vector3, camera: Vector3) {
  const snow = ISLAND_DESIGN[SNOW].at, port = ISLAND_DESIGN.factory.at;
  const distance = (a: Vector3, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return distance(target, snow) < 30 || distance(target, port) < 18 || distance(camera, snow) < 36 || distance(camera, SNOW_CABLE_TO) < 24;
}
export const snowCableCurve = () => {
  const a = vec(SNOW_CABLE_FROM), b = vec(SNOW_CABLE_TO), middle = a.clone().lerp(b, .5);
  middle.y -= .45;
  return new CatmullRomCurve3([a, middle, b]);
};
function disposeModel(root: Object3D) {
  root.traverse(o => { if (o instanceof Mesh) {
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
      m.dispose();
    }
  } });
}
/** Source GLBs only load inside this region; the scheduler never depends on the renderer. */
export class SnowIslandScene {
  readonly group = new Group();
  readonly cable = new Group();
  readonly pickables: Object3D[] = [];
  private detail = new Group();
  private distant = new Group();
  private connectors = new Group();
  private cableShape = new Group();
  private cargo = new Group();
  private drive = new Group();
  private handlingStone = new Group();
  private models: Object3D[] = [];
  private vehicleModels: Object3D[] = [];
  private lamps: PointLight[] = [];
  private revision = 0;
  private vehicleRevision = 0;
  private key = '';
  private vehicleKey = '';
  private garden?: Garden;
  private clock = 0;
  private cableHeight = 2;
  private curve = snowCableCurve();
  private cargoKey = '';
  constructor(scene: Group | import('three').Scene, private glow: MeshStandardMaterial) {
    this.group.name = 'snow-island'; this.group.userData.snow = 'show';
    const at = ISLAND_DESIGN[SNOW].at; this.group.position.set(at.x, at.y, at.z);
    this.cable.name = 'snow-cable-car'; this.cable.userData.snow = 'show';
    this.group.add(this.detail, this.distant, this.handlingStone); this.cable.add(this.cableShape, this.cargo);
    const stone = new Geo(); stone.ell(0, 0, 0, .22, .2, .2, '#b1d6e9', 6, 3);
    this.handlingStone.add(stone.toGroup({ cast: true })); this.handlingStone.visible = false;
    this.drive.name = 'snow-line-drive';
    scene.add(this.group, this.cable, this.connectors);
    // A small geometry-only distant silhouette is also the failed-model fallback.
    const geo = new Geo();
    geo.ell(0, -3.5, 0, 9.7, 4.2, 9.8, '#a5b9c9', 10, 4);
    geo.ell(0, -.1, 0, 9.6, .3, 9.7, '#e0edf1', 12, 3);
    geo.ell(-1, 2, -3, 4.6, 3.7, 4, '#c9dfe9', 8, 4);
    this.distant.add(geo.toGroup({ cast: false, receive: false }));
    this.group.visible = this.cable.visible = this.connectors.visible = false;
  }
  sync(g: Garden, now: number) {
    this.garden = g; this.clock = now - Date.now();
    this.group.visible = hasSnow(g) || g.expansion.site?.project === SNOW;
    this.cable.visible = hasSnow(g) && !!g.snowIsland.facilities.cable.level;
    this.connectors.visible = this.cable.visible;
    if (this.connectors.visible && !this.connectors.children.length) {
      const wire = new Mesh(new TubeGeometry(this.curve, 48, .035, 5, false), new MeshStandardMaterial({ color: '#7d94a2', roughness: .9 }));
      wire.name = 'snow-fixed-cable'; this.connectors.add(wire);
      // Independent line supports meet the fixed cable; the supplied station mesh stays unchanged.
      const support = new Geo();
      // The island pylon feet sit slightly into the snow deck (world y ≈ -0.45) instead of above it.
      for (const [end, bottom] of [[SNOW_CABLE_FROM, -.6], [SNOW_CABLE_TO, 1.8]] as const) {
        for (const side of [-.45, .45]) support.cyl([end.x + side, bottom, end.z], [end.x + side, end.y, end.z], .085, '#adc6d5', 7);
        support.cyl([end.x - .6, end.y, end.z], [end.x + .6, end.y, end.z], .1, '#c4dce7', 7);
      }
      this.connectors.add(support.toGroup({ cast: true }));
      const holder = new Group(); holder.position.copy(vec(SNOW_CABLE_FROM));
      holder.rotation.y = snowCableYaw(this.curve.getTangentAt(0)); holder.add(this.drive);
      this.drive.add(new Mesh(new TorusGeometry(.18, .035, 4, 12), new MeshStandardMaterial({ color: '#7799b1', roughness: .85 })));
      const spokes = new Geo();
      for (let n = 0; n < 3; n++) { const a = n / 3 * Math.PI; spokes.cyl([-.16 * Math.cos(a), -.16 * Math.sin(a), 0], [.16 * Math.cos(a), .16 * Math.sin(a), 0], .02, '#b6ccd8', 5); }
      this.drive.add(spokes.toGroup({ cast: true })); this.connectors.add(holder);
    }
    this.pickables.splice(0, this.pickables.length, ...(this.group.visible ? [this.group] : []), ...(this.cable.visible ? [this.cable] : []));
  }
  private clear(root: Group, vehicle = false) {
    root.traverse(o => { if (o instanceof Mesh && !o.userData.snowModel) o.geometry.dispose(); });
    for (const model of vehicle ? this.vehicleModels : this.models) disposeModel(model);
    if (vehicle) { this.vehicleModels = []; this.vehicleRevision++; } else { this.models = []; this.lamps = []; this.revision++; }
    root.clear();
  }
  private mount(file: string, root: Group, low: boolean, vehicle = false) {
    const revision = vehicle ? this.vehicleRevision : this.revision;
    void loadModel(`${import.meta.env.BASE_URL}models/snow/${file}${low ? '.lod' : ''}.glb`).then(({ scene }) => {
      if (revision !== (vehicle ? this.vehicleRevision : this.revision)) { disposeModel(scene); return; }
      scene.traverse(o => { o.userData.snowModel = true; if (o instanceof Mesh) {
        o.castShadow = o.receiveShadow = true;
        if (!o.geometry.getAttribute('normal')) o.geometry.computeVertexNormals();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof MeshStandardMaterial) { m.flatShading = true; m.needsUpdate = true; }
      } });
      for (const child of root.children) child.visible = false;
      root.add(scene); (vehicle ? this.vehicleModels : this.models).push(scene);
      if (vehicle) this.cableHeight = new Box3().setFromObject(scene).getSize(new Vector3()).y * .975;
    }).catch(() => { /* The independent silhouette and markers keep this region usable. */ });
  }
  private build(low: boolean) {
    this.clear(this.detail);
    const base = new Group(); base.position.y = -SNOW_DECK;
    const fallback = this.distant.children[0].clone(); fallback.position.y = SNOW_DECK;
    fallback.traverse(o => { o.userData.snowModel = true; }); base.add(fallback); this.detail.add(base);
    this.mount('island_base', base, low);
    const mountain = new Group(); mountain.position.set(SNOW_PADS.mountain.x, SNOW_PADS.mountain.y, SNOW_PADS.mountain.z); this.detail.add(mountain);
    this.mount('mountain', mountain, low);
    const g = this.garden!;
    for (const id of ['mine', 'station'] as const) {
      const f = g.snowIsland.facilities[id], pad = SNOW_PADS[id], root = new Group();
      root.name = `snow-${id}-mount`; root.position.set(pad.x, pad.y, pad.z); this.detail.add(root);
      const shape = new Group(); root.add(shape);
      if (id === 'station' && f.level) {
        const foundation = new Geo();
        foundation.plinth(3.62, 3.42, .13, '#d2dde5');
        root.add(foundation.toGroup({ cast: true, receive: true }));
        shape.scale.setScalar(.96);
      }
      if (f.level) this.mount(`${id}_lv${f.level}`, shape, low);
      const marker = badge(f.construction ? '工' : !f.level ? '建' : id === 'mine' ? '矿' : '站', '#6f9cae', .6);
      marker.position.y = 3.4; marker.userData.snow = 'show'; root.add(marker);
      if (f.level) { const lamp = new PointLight('#ffddb0', 0, 5, 1.8); lamp.position.set(.6, 1.6, 1.4); root.add(lamp); this.lamps.push(lamp); }
    }
  }
  update(time: number, camera: Vector3, target: Vector3, low: boolean, night: boolean) {
    const g = this.garden; if (!g) return;
    const regional = snowRegionVisible(target, camera);
    this.group.visible = regional && (hasSnow(g) || g.expansion.site?.project === SNOW);
    this.cable.visible = regional && hasSnow(g) && !!g.snowIsland.facilities.cable.level;
    this.connectors.visible = this.cable.visible;
    this.pickables.splice(0, this.pickables.length, ...(this.group.visible ? [this.group] : []), ...(this.cable.visible ? [this.cable] : []));
    const near = this.group.visible && (target.distanceTo(this.group.position) < 24 || camera.distanceTo(this.group.position) < 36);
    const key = this.group.visible ? JSON.stringify([near, low, FACILITIES.map(id => [g.snowIsland.facilities[id].level, g.snowIsland.facilities[id].construction?.target])]) : '';
    if (key !== this.key) { this.key = key; if (near) this.build(low); else this.clear(this.detail); }
    this.detail.visible = near; this.distant.visible = !near;
    for (const lamp of this.lamps) lamp.intensity = night ? 1.5 : 0;
    const line = g.freight.lines?.[SNOW_LINE], voyage = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const progress = voyage ? Math.max(0, Math.min(1, (Date.now() + this.clock - voyage.departedAt) / (voyage.arrivesAt - voyage.departedAt))) : 0;
    const position = voyage ? voyage.route.from === STATION_DEPOT ? progress : 1 - progress : line?.leg === 1 ? 1 : 0;
    this.cable.position.copy(this.curve.getPointAt(position)); this.cable.position.y -= this.cableHeight;
    const direction = this.curve.getTangentAt(position);
    this.cable.rotation.y = snowCableYaw(direction);
    this.drive.rotation.z = -position * this.curve.getLength() / .18;
    const job = g.snowIsland.handling;
    this.handlingStone.visible = near && !!job;
    if (job) {
      const duration = SP[job.item] * 3600_000 / HANDLING_RATE[g.snowIsland.facilities.station.level - 1];
      const k = Math.max(0, Math.min(1, 1 - (job.readyAt - Date.now() - this.clock) / duration));
      // This shared point clears all three supplied platform surfaces (maximum measured height 1.411 m).
      this.handlingStone.position.set(SNOW_PADS.station.x, SNOW_PADS.station.y + 1.65 + .3 * k, SNOW_PADS.station.z + .4);
    }
    const vehicleNear = this.cable.visible && (near || camera.distanceTo(this.cable.position) < 22 || target.distanceTo(this.cable.position) < 14);
    const vehicleKey = `${vehicleNear}:${low}:${g.snowIsland.facilities.cable.level}`;
    if (vehicleKey !== this.vehicleKey) {
      this.vehicleKey = vehicleKey; this.clear(this.cableShape, true);
      if (this.cable.visible) {
        const geo = new Geo(); geo.box(0, 0, 0, 1.1, .7, 1.1, '#a7cadb');
        for (const x of [-.5, .5]) geo.cyl([x, .6, 0], [0, 2, 0], .04, '#91aab8', 5);
        this.cableShape.add(geo.toGroup({ cast: true })); this.cableHeight = 2;
        if (vehicleNear) this.mount(`gondola_lv${g.snowIsland.facilities.cable.level}`, this.cableShape, low, true);
      }
    }
    const cargoKey = JSON.stringify([this.cable.visible, !!voyage && Object.values(voyage.cargo).some(n => n! > 0)]);
    if (cargoKey !== this.cargoKey) {
      this.cargoKey = cargoKey; this.cargo.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); this.cargo.clear();
      if (this.cable.visible && voyage && Object.values(voyage.cargo).some(n => n! > 0)) {
        const geo = new Geo(); geo.ell(0, .35, 0, .32, .28, .3, '#c3e1ef', 6, 3); this.cargo.add(geo.toGroup({ cast: true }));
      }
    }
    this.cargo.position.y = !voyage ? Math.sin(time * 2) * .025 : 0;
  }
}
