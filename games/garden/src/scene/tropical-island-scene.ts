import { Group, Mesh, MeshStandardMaterial, PointLight, Texture, Vector3, type Object3D, type Scene } from 'three';
import type { Garden } from '../sim';
import { AIRPORT_AT, ISLAND_DESIGN } from '../islands';
import { TROPICAL, TROPICAL_LINE, AIRPORT_CARGO, STATION_DEPOT, BRIDGE_MS, hasTropical, hasFreighter } from '../tropical-island';
import { AIRPORT_FREIGHT_BRIDGE } from '../harbor-routes';
import { isBuilt } from '../expansion';
import { TROPICAL_DECK, TROPICAL_PADS, TROPICAL_STRIP_Z, CARGO_APRON, CARGO_CONNECTOR, CARGO_DOCK, CARGO_STAND, TROPICAL_STAND } from '../tropical-island-assets';
import { tropicalFlight } from '../tropical-flight';
import { loadModel } from '../loading';
import { Geo, P, Rand, range } from './artisan';
import { farTropical } from './far-isles';
import { goodsPile, scaffold, stakedPlot } from './yard-kit';
import { badge } from './props';

interface ModelRegion { root: Group; revision: number; key: string }
const region = (): ModelRegion => ({ root: new Group(), revision: 0, key: '' });
const point = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
/** Geo uses shared artisan materials by default; these meshes belong to one disposable region. */
/** The strip rests on a shelf of rock growing out of the island, with turf along its foot and lamps on its edge. */
function flightLedge(g: Geo) {
  const r = new Rand(226), rock = ['#a07a5e', '#8f6c55', '#b08a6a'], turf = ['#6fae3f', '#7dbb49'];
  for (const k of range(13)) { const x = -4.6 + k * .77, depth = 1.15 * (1 - Math.abs(x) / 9) + r.uniform(-.1, .15); g.ell(x, -.12 - depth * .62, TROPICAL_STRIP_Z - .15 + r.uniform(-.12, .12), .62, depth * .7, .98 - Math.abs(x) * .03, r.choice(rock), 7, 4); }
  for (const k of range(8)) { const x = -3.6 + k * 1.03; g.ell(x, -.5 - r.uniform(0, .2), 4.75 + r.uniform(-.15, .15), .75, .62, .8, r.choice(rock), 7, 4); }
  for (const k of range(16)) { const x = -4.7 + k * .63; g.ell(x, -.02, TROPICAL_STRIP_Z - 1.12 + r.uniform(-.06, .06), .42, .12, .3, r.choice(turf), 7, 3); g.ell(x, -.05, TROPICAL_STRIP_Z + 1.1, .4, .1, .16, r.choice(turf), 7, 3); }
  for (const s of [-1, 1]) for (const k of range(7)) { const x = -4.65 + k * 1.55, z = TROPICAL_STRIP_Z + s * 1.0; g.cyl([x, .12, z], [x, .2, z], .045, '#6c6a60', 6); g.ell(x, .235, z, .05, .05, .05, P.window, 6, 4); }
}
function ownedGeo(geo: Geo) {
  const group = geo.toGroup({ cast: true, receive: true });
  group.traverse(o => { if (o instanceof Mesh) { o.material = (o.material as MeshStandardMaterial).clone(); (o.material as MeshStandardMaterial).fog = false; } });
  return group;
}
function dispose(root: Object3D) {
  root.traverse(o => { if (o instanceof Mesh) {
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
      m.dispose();
    }
  } }); // Badge sprites use the shared application cache and remain untouched.
}
/** Owned terrain/aircraft/dock models have separate loading and revision guards. */
export class TropicalIslandScene {
  readonly group = new Group();
  readonly plane = new Group();
  readonly cargoDock = new Group();
  readonly bridgeCrate = new Group();
  readonly loadingCrate = new Group();
  readonly pickables: Object3D[] = [];
  private terrain = region();
  private aircraft = region();
  private dock = region();
  readonly detail = this.terrain.root;
  private lamps: PointLight[] = [];
  private dockLamp?: PointLight;
  private garden?: Garden;
  private clock = 0;
  /** Frozen visual-clock acceptance only; it never changes server state. */
  previewNow: number | null = null;
  constructor(scene: Scene) {
    this.group.name = 'tropical-island'; this.group.position.copy(point(ISLAND_DESIGN[TROPICAL].at)); this.group.userData.tropical = 'show';
    this.plane.name = 'tropical-freighter'; this.plane.userData.tropical = 'show'; this.plane.add(this.aircraft.root);
    this.cargoDock.name = 'tropical-airport-dock'; this.cargoDock.userData.tropical = 'show'; this.cargoDock.position.copy(point(CARGO_DOCK)); this.cargoDock.add(this.dock.root);
    this.group.add(this.detail);
    const crate = new Geo(); goodsPile(crate, { seed: 1 }, false); this.bridgeCrate.add(ownedGeo(crate));
    const handling = new Geo(); goodsPile(handling, { herb: 1 }, false); this.loadingCrate.add(ownedGeo(handling));
    scene.add(this.group, this.plane, this.cargoDock, this.bridgeCrate, this.loadingCrate);
    this.group.visible = this.plane.visible = this.cargoDock.visible = this.bridgeCrate.visible = false;
    this.loadingCrate.visible = false;
  }
  sync(g: Garden, now: number) { this.garden = g; this.clock = now - Date.now(); }
  private clear(r: ModelRegion) { r.revision++; dispose(r.root); r.root.clear(); }
  private mount(name: string, parent: Group, r: ModelRegion, low: boolean) {
    const revision = r.revision;
    void loadModel(`${import.meta.env.BASE_URL}models/tropical/${name}${low ? '.lod' : ''}.glb`).then(({ scene }) => {
      if (revision !== r.revision) { dispose(scene); return; }
      scene.traverse(o => { if (o instanceof Mesh) {
        o.castShadow = o.receiveShadow = true;
        if (!o.geometry.getAttribute('normal')) o.geometry.computeVertexNormals();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof MeshStandardMaterial) { m.flatShading = true; m.fog = false; m.needsUpdate = true; }
      } });
      for (const child of parent.children) child.visible = false;
      parent.add(scene);
    }).catch(() => { /* A missing model leaves the existing region/panel interaction usable. */ });
  }
  private buildIsland(low: boolean) {
    const r = this.terrain; this.clear(r); this.lamps = [];
    const base = new Group(); base.position.y = -TROPICAL_DECK; r.root.add(base);
    base.add(ownedGeo(farTropical(TROPICAL_DECK))); this.mount('island_base', base, r, low);
    const jungle = new Group(); jungle.position.copy(point(TROPICAL_PADS.jungle)); r.root.add(jungle); this.mount('jungle_hill', jungle, r, low);
    for (const id of ['seed', 'herb', 'depot'] as const) {
      const f = this.garden!.tropicalIsland.facilities[id], pad = TROPICAL_PADS[id], root = new Group(); root.name = `tropical-${id}-mount`; root.position.copy(point(pad)); r.root.add(root);
      const marker = badge(f.construction ? '工' : !f.level ? '建' : id === 'seed' ? '种' : id === 'herb' ? '草' : '站', '#899c6d', .55); marker.position.y = 1.9; marker.userData.tropical = 'show'; root.add(marker);
      if (!f.level) { const plot = new Geo(); if (f.construction) scaffold(plot, .95, -.75, .75, 1.3); else stakedPlot(plot, pad.width / 2 - .1, pad.depth / 2 - .1); root.add(ownedGeo(plot)); }
      if (f.level) {
        const foundation = new Geo();
        foundation.plinth(pad.width, pad.depth, pad.footing, '#bdb28e');
        const model = new Group(); model.scale.setScalar(pad.scale);
        root.add(ownedGeo(foundation), model);
        this.mount(`${id}_lv${f.level}`, model, r, low);
        const lamp = new PointLight('#ffe0ad', 0, 4, 1.8); lamp.position.set(.4, 1.2, 1); root.add(lamp); this.lamps.push(lamp);
      }
    }
    if (this.garden!.tropicalIsland.facilities.depot.level) {
      // Reuse the approved runway's pavement/stripe language on a short cantilever flight deck.
      const deck = new Geo(); deck.box(0, -.08, TROPICAL_STRIP_Z, 10, .2, 2.2, '#bcb8a6'); deck.box(0, .12, TROPICAL_STRIP_Z, 9.6, .03, 1.8, '#85928a');
      for (const x of [-4, -2, 0, 2, 4]) deck.box(x, .15, TROPICAL_STRIP_Z, .65, .008, .1, '#eee6d2');
      flightLedge(deck);
      r.root.add(ownedGeo(deck));
    }
  }
  private buildCargoDock(low: boolean) {
    const root = this.dock.root;
    const model = new Group(); root.add(model); this.mount('cargo_dock', model, this.dock, low);
    const apron = new Geo(), x = AIRPORT_AT.x + CARGO_APRON.x - CARGO_DOCK.x;
    apron.box(x, -.24, 0, CARGO_APRON.width, .18, CARGO_APRON.depth, '#bcb8a6');
    apron.box(x, -.06, 0, CARGO_APRON.width, .06, CARGO_APRON.depth, '#85928a');
    // The connector meets the runway edge without overlapping the marked pavement.
    apron.box(x, -.12, CARGO_CONNECTOR.zOffset, CARGO_APRON.width, .12, CARGO_CONNECTOR.depth, '#85928a');
    for (const brace of [x - 3.5, x + 3.5]) apron.cyl([brace, -1.1, 2.1], [brace, -.24, -.8], .1, '#a8a392', 6);
    root.add(ownedGeo(apron));
    const lamp = new PointLight('#ffe0ad', 0, 9, 1.8);
    lamp.position.set(x, 2.4, 0.2);
    root.add(lamp);
    this.dockLamp = lamp;
  }
  update(_time: number, camera: Vector3, target: Vector3, low: boolean, night: boolean) {
    const g = this.garden; if (!g) return;
    const now = this.previewNow ?? Date.now() + this.clock, known = hasTropical(g) || g.expansion.site?.project === TROPICAL;
    const islandNear = target.distanceTo(this.group.position) < 17 || camera.distanceTo(this.group.position) < 24;
    const airportNear = target.distanceTo(point(AIRPORT_AT)) < 23 || camera.distanceTo(point(AIRPORT_AT)) < 32;
    this.group.visible = known && (islandNear || airportNear);
    const terrainLow = low || !islandNear;
    const islandKey = this.group.visible ? JSON.stringify([terrainLow, (['seed', 'herb', 'depot'] as const).map(id => { const f = g.tropicalIsland.facilities[id]; return [f.level, f.construction?.target]; })]) : '';
    if (islandKey !== this.terrain.key) { this.terrain.key = islandKey; if (islandKey) this.buildIsland(terrainLow); else { this.clear(this.terrain); this.lamps = []; } }
    for (const lamp of this.lamps) { lamp.visible = islandNear; lamp.intensity = night ? 1.1 : 0; }
    const line = g.freight.lines?.[TROPICAL_LINE], voyage = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const atAirport = !line || line.leg === 1;
    const flight = tropicalFlight(voyage || undefined, now, atAirport); this.plane.position.copy(flight.at); this.plane.lookAt(flight.ahead); this.plane.rotateZ(flight.bank);
    const planeMoving = flight.phase !== 'parked';
    const planeNear = hasFreighter(g) && (planeMoving || islandNear || airportNear || camera.distanceTo(this.plane.position) < 22 || target.distanceTo(this.plane.position) < 18);
    this.plane.visible = planeNear;
    const planeLow = low || (!islandNear && !airportNear);
    const planeKey = planeNear ? `${planeLow}:${g.tropicalIsland.facilities.plane.level}` : '';
    if (planeKey !== this.aircraft.key) {
      this.aircraft.key = planeKey; this.clear(this.aircraft);
      if (planeKey) {
        const base = new Group(); this.aircraft.root.add(base); this.mount('plane_base', base, this.aircraft, planeLow);
        const level = g.tropicalIsland.facilities.plane.level;
        if (level >= 2) { const pod = new Group(); pod.position.set(0, .12, -.15); this.aircraft.root.add(pod); this.mount('plane_cargopod', pod, this.aircraft, planeLow); }
        if (level >= 3) { const engines = new Group(); engines.position.set(0, .15, .05); this.aircraft.root.add(engines); this.mount('plane_engine', engines, this.aircraft, planeLow); }
      }
    }
    const dockKey = hasFreighter(g) && airportNear ? String(low) : '';
    this.cargoDock.visible = !!dockKey;
    if (dockKey !== this.dock.key) {
      this.dock.key = dockKey; this.clear(this.dock); this.dockLamp = undefined;
      if (dockKey) this.buildCargoDock(low);
    }
    if (this.dockLamp) { this.dockLamp.visible = !!dockKey; this.dockLamp.intensity = night ? 1.5 : 0; }
    const job = g.tropicalIsland.bridge;
    this.bridgeCrate.visible = !!job && isBuilt(g, 'airport_platform_1');
    if (this.bridgeCrate.visible && job) {
      const k = Math.max(0, Math.min(1, (now - job.readyAt + BRIDGE_MS) / BRIDGE_MS));
      const [from, to] = AIRPORT_FREIGHT_BRIDGE;
      const a = point(from);
      // The first leg crosses from the cargo apron to the west end of the runway.
      this.bridgeCrate.position.copy(k < .15 ? point(CARGO_DOCK).lerp(a, k / .15) : a.lerp(point(to), (k - .15) / .85));
    }
    let arrival;
    for (let n = g.freight.voyages.length - 1; n >= 0; n--) {
      const v = g.freight.voyages[n];
      if (v.route.id === TROPICAL_LINE && v.settledAt !== undefined && now >= v.arrivesAt && now < v.arrivesAt + 60_000) { arrival = v; break; }
    }
    const airportUnload = arrival?.route.to === AIRPORT_CARGO && Object.values(arrival.unloaded).some(n => n! > 0);
    const islandLoad = arrival?.route.to === STATION_DEPOT && Object.values(g.freight.depots[STATION_DEPOT]?.stock ?? {}).some(n => n! > 0);
    this.loadingCrate.visible = planeNear && !!arrival && (airportUnload || islandLoad);
    if (this.loadingCrate.visible) {
      const k = Math.max(0, Math.min(1, (now - arrival!.arrivesAt) / 60_000));
      const start = airportUnload ? point(CARGO_STAND).add(new Vector3(.5, .3, .6)) : this.group.position.clone().add(point(TROPICAL_PADS.depot));
      const end = airportUnload ? point(CARGO_DOCK) : point(TROPICAL_STAND).add(new Vector3(.5, .3, .6));
      this.loadingCrate.position.copy(start.lerp(end, k)); this.loadingCrate.position.y += Math.sin(k * Math.PI) * .25;
    }
    this.pickables.splice(0, this.pickables.length, ...(this.group.visible ? [this.group] : []), ...(this.plane.visible ? [this.plane] : []), ...(this.cargoDock.visible ? [this.cargoDock] : []));
  }
}
