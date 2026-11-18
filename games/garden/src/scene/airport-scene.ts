import { Group, Mesh, MeshStandardMaterial, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { Garden } from '../sim';
import { RUNWAYS, RUNWAY_LENGTH, ISLAND_DESIGN, WORLD_PLAN } from '../islands';
import { airportOpened, isBuilt, projectOf } from '../expansion';
import { inauguralFlight, FLIGHT_SECONDS } from '../airport-flight';
import { Geo, P, BASE_MAT, METAL_MAT, GLOW_MAT } from './artisan';
import { cachedModel } from './model-cache';
import { island, type Season } from './scenery';
import { AirportBuildings } from './airport-buildings';
import { petModel, type AnimalModelKind } from './pet-model';
import { passengerFlight, PASSENGER_STAND } from '../airport-passenger-flight';
import { hasFreighter } from '../tropical-island';
import { CARGO_APRON } from '../tropical-island-assets';

const CENTRE = ISLAND_DESIGN['runway-2'].at;
/** The cargo end of the third segment and the port-rim berth it bridges to (WORLD_PLAN.airport), airport-local. */
const CARGO_END = { x: WORLD_PLAN.airport.cargoEnd.x - CENTRE.x, y: .02, z: WORLD_PLAN.airport.cargoEnd.z - CENTRE.z };
const PORT_BERTH = { x: WORLD_PLAN.airport.dock.x - CENTRE.x, y: ISLAND_DESIGN.factory.at.y - .05, z: WORLD_PLAN.airport.dock.z - CENTRE.z };
/** Target distance from the middle segment that counts as visiting; stays short of the port and the beach island. */
const VISIT_RADIUS = 22;
/**
 * Airport-local: the deck strip (runway, shoulders, taxiway) and the middle segment's apron, kept clear of rim
 * cushions. The apron zone stops short of the middle island's south tip (z = 8) so that lip keeps its cushions.
 */
export const underDeck = (x: number, z: number) => z > -2.7 && z < 4 || Math.abs(x) < 5.2 && z > 0 && z < 7.4;
/** A runway segment's footprint: a rounded rectangle under its 12 m deck, wider to the south (+z) under the apron. */
const segmentOutline = (south: number) => (a: number) => {
  const c = Math.cos(a) / 5.7, s = Math.sin(a) / (Math.sin(a) > 0 ? south : 4.1);
  return (c ** 4 + s ** 4) ** -.25;
};
/** Island bodies for the present segments, airport-local. */
export function runwayGround(present: boolean[], season: Season, cargo = false) {
  const geo = new Geo();
  const keepOut = (x: number, z: number) => underDeck(x, z) || cargo &&
    Math.abs(x - CARGO_APRON.x) <= CARGO_APRON.width / 2 + .7 &&
    z > CARGO_APRON.z - CARGO_APRON.depth / 2 - .7 && z <= -1.9;
  present.forEach((here, i) => {
    if (!here) return;
    // No rim stones, and no rim cushions under the deck, which overhangs each segment's ends.
    island(geo, segmentOutline(i === 1 ? 8 : 4.1), (i - 1) * RUNWAY_LENGTH, 0, 0, 4.2, 2190 + i * 17, season, { vines: 6, pillars: 6, stones: 0, rim: 1.8, keepOut });
  });
  return geo;
}
/** A readable satellite LOD; detailed accessories and aircraft requests wait for a visit. */
export class AirportScene {
  readonly root = new Group();
  readonly distant = new Group();
  readonly detailed = new Group();
  /** Island bodies (grass lip, rock tiers, vines) shared by both detail levels. */
  private ground = new Group();
  readonly aircraft = new Group();
  readonly buildings: AirportBuildings;
  readonly arrival = new Group();
  readonly pickables: Object3D[] = [this.root];
  private g: Garden | null = null;
  private key = '';
  private resolution = '';
  private lights = new MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffad4d', roughness: .7, fog: false });
  private socks: Group[] = [];
  private seconds = FLIGHT_SECONDS;
  private played = '';
  private ready = false;
  private body: Object3D | null = null;
  private near = false;
  private clock = 0;
  private arrivalKey = '';
  private replaying = false;
  /** Local frozen-frame evidence, never persisted. */
  previewSeconds: number | null = null;
  previewNow: number | null = null;
  constructor(scene: Scene, private season: Season) {
    scene.add(this.root, this.aircraft);
    this.root.position.set(CENTRE.x, CENTRE.y, CENTRE.z);
    this.root.add(this.ground, this.distant, this.detailed);
    this.buildings = new AirportBuildings(this.root); this.root.add(this.arrival);
    this.root.userData.industry = 'airport';
    this.aircraft.userData.industry = 'airport';
    this.root.visible = false;
    this.aircraft.visible = false;
    this.detailed.visible = false;
  }
  sync(g: Garden, now = Date.now()) {
    this.g = g; this.clock = now - Date.now();
    const site = g.expansion.site && projectOf(g.expansion.site.project)?.island;
    const built = RUNWAYS.map((_, i) => isBuilt(g, `runway_${i + 1}` as 'runway_1'));
    const key = JSON.stringify([built, site, hasFreighter(g)]);
    this.root.visible = built.some(Boolean) || RUNWAYS.some(id => id === site);
    if (!this.root.visible) { this.aircraft.visible = false; this.near = false; this.seconds = FLIGHT_SECONDS; this.played = ''; }
    if (key !== this.key) { this.key = key; this.clear(this.ground); this.clear(this.distant); this.clear(this.detailed); this.ready = false; this.socks = []; this.buildGround(); this.buildDistant(); }
  }
  private clear(group: Group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse(o => {
        if ((o as Mesh).isMesh && !o.userData.shared) {
          const mesh = o as Mesh;
          mesh.geometry.dispose();
          for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (![this.lights, BASE_MAT, METAL_MAT, GLOW_MAT].includes(mat as MeshStandardMaterial)) mat.dispose();
        }
      });
    }
  }
  private present(index: number) {
    return !!this.g && (isBuilt(this.g, `runway_${index + 1}` as 'runway_1') || projectOf(this.g.expansion.site?.project ?? '')?.island === RUNWAYS[index]);
  }
  private built(index: number) { return !!this.g && isBuilt(this.g, `runway_${index + 1}` as 'runway_1'); }
  private mesh(geo: Geo) {
    const group = geo.toGroup({ cast: true, receive: true });
    group.traverse(o => {
      if (!(o as Mesh).isMesh) return;
      const mesh = o as Mesh, material = (mesh.material as MeshStandardMaterial).clone();
      // Portrait framing is farther away; local details must not disappear into manor distance fog.
      material.fog = false; mesh.material = material;
    });
    return group;
  }
  private buildGround() {
    this.ground.add(this.mesh(runwayGround(RUNWAYS.map((_, i) => this.present(i)), this.season, hasFreighter(this.g ?? {}))));
  }
  private buildDistant() {
    const geo = new Geo(), bulbs = new Geo();
    RUNWAYS.forEach((_, i) => {
      if (!this.present(i)) return;
      const x = (i - 1) * RUNWAY_LENGTH;
      geo.box(x, .01, 0, 12, .05, 3.2, this.built(i) ? '#7b8b88' : '#b6b4a3');
      if (this.built(i)) {
        for (let dx = -5; dx <= 5; dx += 2) geo.box(x + dx, .065, 0, 1, .015, .11, '#eee6d2');
        for (const z of [-1.5, 1.5]) {
          geo.box(x, .065, z, 12, .015, .05, '#eee6d2');
          for (const dx of [-5, 0, 5]) bulbs.ell(x + dx, .12, z, .095, .07, .095, '#ffe3af', 4, 2);
        }
      }
    });
    if (this.built(2)) this.bridge(geo, bulbs, false);
    const object = geo.toGroup();
    object.traverse(o => { if ((o as Mesh).isMesh) { const mesh = o as Mesh; const mat = (mesh.material as MeshStandardMaterial).clone(); mat.fog = false; mesh.material = mat; mesh.castShadow = false; mesh.receiveShadow = false; mesh.userData.noAO = true; } });
    this.distant.add(object);
    const geometry = bulbs.geometry();
    if (geometry) this.distant.add(new Mesh(geometry, this.lights));
  }
  private buildDetailed() {
    this.ready = true;
    const geo = new Geo(), bulbs = new Geo();
    RUNWAYS.forEach((_, i) => {
      if (!this.present(i)) return;
      const x = (i - 1) * RUNWAY_LENGTH, built = this.built(i);
      geo.box(x, -.12, 0, 12, .16, 4.4, '#bcb8a6');
      geo.box(x, .04, 0, 12, .12, 3.8, built ? '#74817c' : '#aa9e87');
      if (!built) {
        for (const z of [-2.1, 2.1]) for (const dx of [-4, 0, 4]) {
          geo.box(x + dx, .16, z, .12, .48, .12, P.wood);
          geo.box(x + dx, .43, z, .75, .09, .09, P.woodlight);
        }
        return;
      }
      geo.box(x, .04, 3, 12, .12, 1.1, '#85928a');
      for (const z of [-1.7, 1.7]) geo.box(x, .165, z, 12, .015, .065, '#f2e9d3');
      for (let dx = -5; dx <= 5; dx += 2) geo.box(x + dx, .166, 0, .95, .018, .12, '#f2e9d3');
      for (const z of [-2.08, 2.08]) for (const dx of [-5, -2.5, 0, 2.5, 5]) {
        geo.cyl([x + dx, .12, z], [x + dx, .29, z], .06, P.metal, 6);
        bulbs.ell(x + dx, .32, z, .095, .07, .095, '#ffe3af', 6, 3);
      }
      // Each segment joins its predecessor with a short, level paved bridge.
      if (i && this.built(i - 1)) { geo.box(x - 6, -.1, 0, .45, .26, 4.4, '#74817c'); geo.box(x - 6, -.1, 3, .45, .26, 1.1, '#85928a'); }
      const sock = new Group(), fabric = new Geo();
      geo.cyl([x + 3.8, 0, -3], [x + 3.8, 1.8, -3], .04, P.woodlight, 6);
      for (let k = 0; k < 5; k++) fabric.cyl([k * .17, 0, 0], [(k + 1) * .17, -.02, 0], .15 - k * .018, k % 2 ? '#f2e9d3' : '#d89a79', 8, .132 - k * .018);
      sock.add(this.mesh(fabric)); sock.position.set(x + 3.8, 1.72, -3); this.socks.push(sock); this.detailed.add(sock);
    });
    if (this.built(0)) for (const dx of [-.55, -.25, .25, .55]) geo.box(-17, .17, dx, .8, .02, .12, '#f2e9d3');
    if (this.built(2)) for (const dz of [-.55, -.25, .25, .55]) geo.box(17, .17, dz, .8, .02, .12, '#f2e9d3');
    // Keep a clear apron for BD-220 terminal/tower/hangar and the future cargo handoff.
    if (this.built(1)) { geo.box(0, -.1, 5.2, 8.6, .22, 4, '#b6baa5'); geo.box(0, .12, 4.6, 7.4, .03, 2.6, '#85928a'); }
    if (this.built(2)) this.bridge(geo, bulbs, true);
    this.detailed.add(this.mesh(geo));
    const geometry = bulbs.geometry();
    if (geometry) this.detailed.add(new Mesh(geometry, this.lights));
  }
  /** The cargo sky bridge from the runway's east end to the industrial port's rim berth (layout D). */
  private bridge(geo: Geo, bulbs: Geo, detailed: boolean) {
    const a = CARGO_END, b = PORT_BERTH, dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, nx = -uz, nz = ux, ang = Math.atan2(-uz, ux);
    const at = (t: number) => ({ x: a.x + dx * t, y: a.y + (b.y - a.y) * t, z: a.z + dz * t });
    const rows = detailed ? Math.round(len / 1.1) : 4;
    for (let i = 0; i < rows; i++) {
      const p = at((i + .5) / rows);
      geo.box(p.x, p.y - .12, p.z, len / rows * (detailed ? .94 : 1.01), .14, 1.7, detailed ? [P.woodmid, P.woodlight, P.wood][i % 3] : P.woodmid, ang);
      if (detailed) geo.box(p.x, p.y - .3, p.z, .16, .18, 1.9, P.wood, ang);
    }
    for (const side of [-1, 1]) {
      const r0 = { x: a.x + nx * side * .8, z: a.z + nz * side * .8 }, r1 = { x: b.x + nx * side * .8, z: b.z + nz * side * .8 };
      geo.cyl([r0.x, a.y + .55, r0.z], [r1.x, b.y + .55, r1.z], detailed ? .035 : .05, P.woodlight, 5);
      if (!detailed) continue;
      for (let k = 0; k <= 5; k++) {
        const p = at(k / 5), x = p.x + nx * side * .8, z = p.z + nz * side * .8;
        geo.cyl([x, p.y - .08, z], [x, p.y + .62, z], .06, P.wooddark, 6);
        if (k % 2 === 0) bulbs.ell(x, p.y + .7, z, .08, .06, .08, '#ffe3af', 6, 3);
      }
    }
    // The berth on the port's rim: a short landing where cargo hands over to the port.
    geo.box(b.x + ux * .5, b.y - .14, b.z + uz * .5, 2, .18, 2.2, '#9a9f92', ang);
    if (detailed) for (const side of [-1, 1]) bulbs.ell(b.x + nx * side * 1.05, b.y + .2, b.z + nz * side * 1.05, .1, .07, .1, '#ffe3af', 6, 3);
  }
  /** Replay is always available after completion, including for the member who was absent. */
  replay() { if (this.g && airportOpened(this.g)) { this.seconds = 0; this.replaying = true; } }
  update(dt: number, time: number, camera: PerspectiveCamera, target: Vector3, low: boolean, night: boolean) {
    if (!this.g) return;
    if (!this.root.visible) { this.buildings.update(this.g, false, low, night); this.clear(this.arrival); this.arrivalKey = ''; return; }
    const close = target.distanceTo(this.root.position) < VISIT_RADIUS && camera.position.distanceTo(this.root.position) < 200;
    this.near = close;
    if (close && !this.ready) this.buildDetailed();
    if (!close && this.ready) { this.clear(this.detailed); this.socks = []; this.ready = false; }
    this.detailed.visible = close; this.distant.visible = !close;
    this.buildings.update(this.g, close, low, night);
    const now = this.previewNow ?? Date.now() + this.clock, received = this.g.airport?.reception;
    const receptionVisible = close && !!received && now >= received.at && now < received.at + 20_000;
    const arrivalKey = receptionVisible ? String(received!.id) : '';
    if (arrivalKey !== this.arrivalKey) {
      this.arrivalKey = arrivalKey; this.clear(this.arrival);
      if (receptionVisible) {
        const [type, kind] = received!.item.split(':');
        if (type === 'pet') this.arrival.add(petModel(kind as AnimalModelKind));
        else { const parcel = new Geo(); parcel.box(0, .25, 0, .5, .5, .5, '#a8c8ba'); this.arrival.add(parcel.toGroup({ cast: true })); }
      }
    }
    if (receptionVisible) {
      const p = Math.min(1, (now - received!.at) / 20_000);
      this.arrival.position.set(-11 + p * 28, .2 + Math.abs(Math.sin(p * Math.PI * 18)) * .14, 3.7 - p * 2.7);
      this.arrival.rotation.y = Math.PI / 2;
    }
    this.lights.emissiveIntensity = night ? 1.1 : .1;
    for (const [i, sock] of this.socks.entries()) { sock.rotation.y = -.3 + Math.sin(time * .9 + i) * .16; sock.rotation.z = Math.sin(time * 2 + i) * .06; }
    const opening = airportOpened(this.g);
    if (close && opening && this.played !== `${this.g.createdAt}:${opening.at}`) {
      this.played = `${this.g.createdAt}:${opening.at}`;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.seconds = 0;
    }
    this.seconds = Math.min(FLIGHT_SECONDS, this.seconds + dt);
    if (this.seconds >= FLIGHT_SECONDS) this.replaying = false;
    const seconds = this.previewSeconds ?? this.seconds;
    const mission = this.g.airport?.mission, latest = this.g.airport?.lastArrival;
    const operational = !!mission || !!latest;
    const active = (!operational || this.replaying) && !!opening && seconds < FLIGHT_SECONDS;
    const passenger = operational && !active ? passengerFlight(mission, latest, now) : undefined;
    const showParked = !!opening && close && !active && (!passenger || passenger.phase === 'parked');
    this.aircraft.visible = active || close && (showParked || !!passenger?.visible);
    if (!this.aircraft.visible) return;
    const lod = low || camera.position.distanceTo(this.aircraft.position) > 65;
    const resolution = lod ? 'lod' : 'main';
    // Start requests only after the region is visited (or an explicit replay starts).
    if (resolution !== this.resolution || !this.body) {
      const model = cachedModel(`airport/passenger${lod ? '.lod' : ''}`, () => { this.resolution = ''; }, object => {
        object.traverse(o => { if ((o as Mesh).isMesh) for (const mat of Array.isArray((o as Mesh).material) ? (o as Mesh).material as MeshStandardMaterial[] : [(o as Mesh).material as MeshStandardMaterial]) mat.fog = false; });
      });
      if (model) { this.aircraft.clear(); this.body = model.clone(true); this.aircraft.add(this.body); this.resolution = resolution; }
    }
    if (!this.body) { this.aircraft.visible = false; return; } // model failure omits the decoration; garden still works
    if (showParked) { this.aircraft.position.set(CENTRE.x + PASSENGER_STAND.x, CENTRE.y + PASSENGER_STAND.y, CENTRE.z + PASSENGER_STAND.z); this.aircraft.rotation.set(0, Math.PI / 2, 0); return; }
    if (passenger) { this.aircraft.position.copy(passenger.at); this.aircraft.lookAt(passenger.ahead); return; }
    const flight = inauguralFlight(seconds);
    this.aircraft.position.set(flight.at.x, flight.at.y, flight.at.z);
    this.aircraft.lookAt(flight.ahead.x, flight.ahead.y, flight.ahead.z);
  }
  get focused() { return this.near; }
}
