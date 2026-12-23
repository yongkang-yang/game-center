import { Box3, Group, Mesh, MeshStandardMaterial, PointLight, Texture, TorusGeometry, TubeGeometry, Vector3, type Object3D } from 'three';
import type { Garden } from '../sim';
import { ISLAND_DESIGN } from '../islands';
import { SNOW, SNOW_LINE, STATION_DEPOT, FACILITIES, HANDLING_RATE, hasSnow } from '../snow-island';
import { SP } from '../materials';
import { SNOW_PADS, SNOW_DECK, SNOW_CABLE_FROM, SNOW_CABLE_TO, SNOW_GROUND_Y, PORT_GROUND_Y } from '../snow-island-assets';
import { loadModel } from '../loading';
import { Geo } from './artisan';
import { farSnow } from './far-isles';
import { goodsPile, scaffold, stakedPlot } from './yard-kit';
import { CABLE_LANE, cableCurve, lanePose } from '../vehicle-lanes';
import { badge } from './props';

const vec = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
export const snowCableYaw = (direction: Vector3) => Math.atan2(-direction.z, direction.x);
/** The manor's close view does not show the snow island or its suspended cable. */
export function snowRegionVisible(target: Vector3, camera: Vector3) {
  const snow = ISLAND_DESIGN[SNOW].at, port = ISLAND_DESIGN.factory.at;
  const distance = (a: Vector3, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return distance(target, snow) < 30 || distance(target, port) < 18 || distance(camera, snow) < 36 || distance(camera, SNOW_CABLE_TO) < 24;
}
export const snowCableCurve = cableCurve;
type Point = { x: number; y: number; z: number };
/** Hanger length of the placeholder gondola shown before (or instead of) the supplied model. */
const FALLBACK_HANG = 1.05;
/** The cable car before its detailed model has loaded: a planked open car on a hanger bow. */
function gondola(g: Geo) {
  g.box(0, .02, 0, 1.08, .07, .82, '#7d6a58');
  for (const y of [.12, .25, .38]) for (const s of [-1, 1]) { g.box(0, y, s * .39, 1.04, .1, .04, y === .25 ? '#dce9ee' : '#8fb2c2'); g.box(s * .52, y, 0, .04, .1, .76, y === .25 ? '#dce9ee' : '#8fb2c2'); }
  for (const x of [-.52, .52]) for (const z of [-.39, .39]) { g.box(x, .02, z, .07, .56, .07, '#8a6b50'); g.cyl([x * .95, .56, z * .95], [x * .2, FALLBACK_HANG - .1, 0], .022, '#91aab8', 5); }
  g.box(0, FALLBACK_HANG - .13, 0, .34, .09, .12, '#6f8794'); for (const x of [-.1, .1]) g.cyl([x, FALLBACK_HANG, -.05], [x, FALLBACK_HANG, .05], .06, '#6f8794', 8);
}
const level = (t: Vector3) => new Vector3(t.x, 0, t.z).normalize();
/** A storybook timber portal at a cable end: legs on stone footings straddle the gondola path. */
function cablePortal(geo: Geo, end: Point, ground: number, along: Vector3) {
  const side = new Vector3(-along.z, 0, along.x);
  const at = (s: number, y: number): [number, number, number] => [end.x + side.x * s, y, end.z + side.z * s];
  const top = end.y + .34;
  for (const s of [-1, 1]) {
    geo.ell(...at(s * .98, ground + .05), .27, .2, .27, '#9fb3c2', 6, 3);
    geo.cyl(at(s * .98, ground), at(s * .8, top + .06), .12, '#8a6a50', 6, .085);
    // Knee braces give the frame the same joinery as the station's timber.
    geo.cyl(at(s * .84, top - .5), at(s * .42, top), .045, '#7a5c44', 5);
  }
  const brace = ground + (top - ground) * .45;
  geo.cyl(at(-.92, brace), at(.92, brace), .05, '#7a5c44', 5);
  geo.cyl(at(-1.08, top), at(1.08, top), .1, '#6f533d', 6);
  // A continuous snow ridge resting on the beam (not loose caps).
  geo.cyl(at(-1.02, top + .1), at(1.02, top + .1), .07, '#eef3f6', 5);
  geo.cyl([end.x, top, end.z], [end.x, end.y + .19, end.z], .035, '#5f6f7a', 5);
}
/** Timber landing under the docked gondola at the island end; its deck meets the gondola floor. */
function cableLanding(geo: Geo, end: Point, ground: number, along: Vector3, deck: number) {
  const side = new Vector3(-along.z, 0, along.x), yaw = snowCableYaw(along);
  const at = (a: number, s: number): [number, number] => [end.x + along.x * a + side.x * s, end.z + along.z * a + side.z * s];
  const p3 = (a: number, s: number, y: number): [number, number, number] => { const [px, pz] = at(a, s); return [px, y, pz]; };
  const [x, z] = at(0, 0);
  geo.box(x, deck - .12, z, 2, .12, 1.3, '#a5805c', yaw);
  for (let a = -.66; a < .7; a += .33) { const [sx, sz] = at(a, 0); geo.box(sx, deck - .004, sz, .025, .01, 1.26, '#8a6a4c', yaw); }
  for (const s of [-.62, .62]) {
    const [ex, ez] = at(0, s); geo.box(ex, deck, ez, 2, .05, .08, '#7c5d43', yaw);
    // Low railings along both long sides; the ends stay open for the station path and the steps.
    for (const a of [-.9, -.3, .3, .9]) geo.cyl(p3(a, s, deck), p3(a, s, deck + .32), .028, '#7c5d43', 5);
    geo.cyl(p3(-.95, s, deck + .32), p3(.95, s, deck + .32), .03, '#8a6a50', 5);
  }
  for (const a of [-.85, .85]) for (const s of [-.52, .52]) {
    geo.ell(...p3(a, s, ground + .02), .11, .08, .11, '#9fb3c2', 6, 3);
    geo.cyl(p3(a, s, ground - .05), p3(a, s, deck - .12), .06, '#7a5c44', 5);
  }
  // Plank treads on two stringers down the port-facing end, clear of the portal legs and the station.
  const steps = Math.max(1, Math.round((deck - ground) / .2)), rise = (deck - ground) / (steps + 1);
  for (const s of [-.42, .42]) geo.cyl(p3(1, s, deck - .1), p3(1 + (steps + .3) * .3, s, ground - .02), .045, '#7a5c44', 5);
  for (let i = 1; i <= steps; i++) { const [sx, sz] = at(1 + (i - .5) * .3, 0); geo.box(sx, deck - i * rise - .05, sz, .28, .05, .9, '#a5805c', yaw); }
}
/** A continuous low-poly snowbank ring whose inner edge tucks under a sunk station deck. */
function snowbank(geo: Geo, ground: number) {
  const n = 28, ring = (k: number, rx: number, rz: number, y: (j: number) => number) => Array.from({ length: n }, (_, j) => {
    const a = j / n * Math.PI * 2, w = 1 + .05 * Math.sin(j * 2.7 + k);
    return [Math.cos(a) * rx * w, y(j), Math.sin(a) * rz * w] as [number, number, number];
  });
  const inner = ring(1, 1.5, 1.4, () => ground + .18), crest = ring(2, 1.9, 1.78, j => ground + .3 + .07 * Math.sin(j * 1.9)), outer = ring(3, 2.4, 2.25, () => ground - .04);
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    geo.quad(inner[j], inner[k], crest[k], crest[j], j % 2 ? '#e9eef3' : '#e2eaf0');
    geo.quad(crest[j], crest[k], outer[k], outer[j], j % 3 ? '#e6edf2' : '#dbe5ed');
  }
}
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
  private fallbackTerrain: Group;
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
  private cableHeight = FALLBACK_HANG;
  private curve = snowCableCurve();
  private landing = new Group();
  private landingKey = '';
  private cargoKey = '';
  constructor(scene: Group | import('three').Scene, private glow: MeshStandardMaterial) {
    this.group.name = 'snow-island'; this.group.userData.snow = 'show';
    const at = ISLAND_DESIGN[SNOW].at; this.group.position.set(at.x, at.y, at.z);
    this.cable.name = 'snow-cable-car'; this.cable.userData.snow = 'show';
    this.group.add(this.detail, this.handlingStone); this.cable.add(this.cableShape, this.cargo);
    this.handlingStone.add(this.blockModel('ice')); this.handlingStone.visible = false;
    this.drive.name = 'snow-line-drive';
    scene.add(this.group, this.cable, this.connectors);
    // Keep a lightweight fallback while the terrain loads or if the model fails.
    this.fallbackTerrain = farSnow().toGroup({ cast: false, receive: false });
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
      cablePortal(support, SNOW_CABLE_FROM, SNOW_GROUND_Y, level(this.curve.getTangentAt(0)));
      cablePortal(support, SNOW_CABLE_TO, PORT_GROUND_Y, level(this.curve.getTangentAt(1)));
      this.connectors.add(support.toGroup({ cast: true }), this.landing);
      const holder = new Group(); holder.position.copy(vec(SNOW_CABLE_FROM));
      holder.rotation.y = snowCableYaw(this.curve.getTangentAt(0)); holder.add(this.drive);
      this.drive.add(new Mesh(new TorusGeometry(.18, .035, 4, 12), new MeshStandardMaterial({ color: '#7799b1', roughness: .85 })));
      const spokes = new Geo();
      for (let n = 0; n < 3; n++) { const a = n / 3 * Math.PI; spokes.cyl([-.16 * Math.cos(a), -.16 * Math.sin(a), 0], [.16 * Math.cos(a), .16 * Math.sin(a), 0], .02, '#b6ccd8', 5); }
      this.drive.add(spokes.toGroup({ cast: true })); this.connectors.add(holder);
    }
    this.pickables.splice(0, this.pickables.length, ...(this.group.visible ? [this.group] : []), ...(this.cable.visible ? [this.cable] : []));
  }
  private blockModel(item: 'ice' | 'jade') { const g = new Geo(); goodsPile(g, { [item]: 1 }, false); return g.toGroup({ cast: true }); }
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
    const fallback = this.fallbackTerrain.clone(); fallback.position.y = SNOW_DECK;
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
        // The sunk rocky base meets the snow under a continuous snowbank instead of a flat slab.
        const drifts = new Geo(); snowbank(drifts, SNOW_GROUND_Y - ISLAND_DESIGN[SNOW].at.y - pad.y);
        root.add(drifts.toGroup({ cast: false, receive: true }));
        shape.scale.setScalar(.96);
      }
      if (f.level) this.mount(`${id}_lv${f.level}`, shape, low);
      if (!f.level) { const plot = new Geo(); (f.construction ? scaffold : stakedPlot)(plot); const mark = plot.toGroup({ cast: true }); mark.position.y = SNOW_GROUND_Y - ISLAND_DESIGN[SNOW].at.y - pad.y + .02; mark.scale.setScalar(1.3); root.add(mark); }
      const marker = badge(f.construction ? '工' : !f.level ? '建' : id === 'mine' ? '矿' : '站', '#6f9cae', .6);
      marker.position.y = f.level ? 3.4 : f.construction ? 2.6 : 1.4; marker.userData.snow = 'show'; root.add(marker);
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
    const terrainLow = low || !near;
    const key = this.group.visible ? JSON.stringify([terrainLow, FACILITIES.map(id => [g.snowIsland.facilities[id].level, g.snowIsland.facilities[id].construction?.target])]) : '';
    if (key !== this.key) { this.key = key; if (key) this.build(terrainLow); else this.clear(this.detail); }
    for (const lamp of this.lamps) { lamp.visible = near; lamp.intensity = night ? 1.5 : 0; }
    const line = g.freight.lines?.[SNOW_LINE], voyage = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const pose = voyage ? lanePose(CABLE_LANE, voyage.route.from === STATION_DEPOT, Date.now() + this.clock - voyage.departedAt, voyage.arrivesAt - voyage.departedAt) : null;
    const position = voyage ? voyage.route.from === STATION_DEPOT ? pose!.progress : 1 - pose!.progress : line?.leg === 1 ? 1 : 0;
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
        const geo = new Geo(); gondola(geo);
        this.cableShape.add(geo.toGroup({ cast: true })); this.cableHeight = FALLBACK_HANG;
        if (vehicleNear) this.mount(`gondola_lv${g.snowIsland.facilities.cable.level}`, this.cableShape, low, true);
      }
    }
    // Both landing decks follow the docked gondola's floor (the three gondolas differ in height).
    const landingKey = this.cable.visible ? this.cableHeight.toFixed(2) : '';
    if (landingKey !== this.landingKey) {
      this.landingKey = landingKey; this.landing.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); this.landing.clear();
      if (landingKey) {
        const geo = new Geo(), deck = Math.max(SNOW_GROUND_Y + .22, SNOW_CABLE_FROM.y - this.cableHeight - .02);
        cableLanding(geo, SNOW_CABLE_FROM, SNOW_GROUND_Y, level(this.curve.getTangentAt(0)), deck);
        cableLanding(geo, SNOW_CABLE_TO, PORT_GROUND_Y, level(this.curve.getTangentAt(1)), Math.max(PORT_GROUND_Y + .22, SNOW_CABLE_TO.y - this.cableHeight - .02));
        this.landing.add(geo.toGroup({ cast: true, receive: true }));
      }
    }
    const cargoKey = JSON.stringify([this.cable.visible, voyage ? voyage.cargo : null]);
    if (cargoKey !== this.cargoKey) {
      this.cargoKey = cargoKey; this.cargo.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); this.cargo.clear();
      if (this.cable.visible && voyage && Object.values(voyage.cargo).some(n => n! > 0)) {
        const geo = new Geo(); goodsPile(geo, voyage.cargo, true); const load = geo.toGroup({ cast: true }); load.scale.setScalar(.62); load.position.y = .2; this.cargo.add(load);
      }
    }
    this.cargo.position.y = !voyage ? Math.sin(time * 2) * .025 : 0;
  }
}
