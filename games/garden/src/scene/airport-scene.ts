import { runwayGrassRadius } from '../island-placement';
import { CatmullRomCurve3, Group, Mesh, MeshStandardMaterial, TubeGeometry, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { Garden } from '../sim';
import { HOME, RUNWAYS, RUNWAY_LENGTH, ISLAND_DESIGN, homeOutline, manorGrassOutline } from '../islands';
import { airportOpened, isBuilt, projectOf } from '../expansion';
import { inauguralFlight, FLIGHT_SECONDS } from '../airport-flight';
import { Geo, P, BASE_MAT, METAL_MAT, GLOW_MAT } from './artisan';
import { cachedModel } from './model-cache';
import { island, type Season } from './scenery';
import { AIRPORT_BUILDING_PADS, AirportBuildings } from './airport-buildings';
import { AIRPORT_FREIGHT_BRIDGE } from '../harbor-routes';
import { airportFreightBridge } from './harbor';
import { replayReadyAt } from '../airport-traffic';
import { passengerFlight } from '../airport-passenger-flight';
import { hasFreighter } from '../tropical-island';
import { CARGO_APRON } from '../tropical-island-assets';
import { HANGAR, HANGAR_APRON, hangarGround } from '../airport-hangar';
import { hangarModel, tugModel } from './hangar-model';
import { placed, scaffold } from './yard-kit';

const CENTRE = ISLAND_DESIGN['runway-2'].at;
const TERMINAL = AIRPORT_BUILDING_PADS.terminal;
// Leave space past the terminal pad for the gondola's 1.06 m half-length and a 14 cm gap.
const TERMINAL_DOCK: { x: number; y: number; z: number } = {
  x: TERMINAL.x, y: .04, z: TERMINAL.z + TERMINAL.depth / 2 + 1.06 + .14,
};
const SHUTTLE_CABLE_Y = 1.85;
const SHUTTLE_CYCLE_S = 24;
/** Airport-local north-rim boarding dock on the main island, following Lv1–Lv3 lawn expansion. */
function manorShuttleDock(terrainLevel: number) {
  const worldX = CENTRE.x + TERMINAL_DOCK.x;
  const approxR = terrainLevel >= 3 ? 11 : terrainLevel === 2 ? 9.5 : 8;
  const angle = Math.atan2(-approxR, worldX);
  const rim = terrainLevel >= 3 ? manorGrassOutline(angle) : homeOutline(terrainLevel)(angle);
  const worldZ = Math.sin(angle) * (rim + .35);
  return { x: worldX - CENTRE.x, y: -CENTRE.y + .02, z: worldZ - CENTRE.z };
}
function shuttleCurveFor(terrainLevel: number) {
  const manor = manorShuttleDock(terrainLevel);
  const a = new Vector3(TERMINAL_DOCK.x, TERMINAL_DOCK.y + SHUTTLE_CABLE_Y, TERMINAL_DOCK.z);
  const b = new Vector3(manor.x, manor.y + SHUTTLE_CABLE_Y, manor.z);
  const mid = a.clone().lerp(b, .5);
  mid.y -= .30;
  return new CatmullRomCurve3([a, mid, b]);
}
/** Flight paths run this far above the paving; the drawn wheels touch it. */
const WHEELS = .05;
/** Target distance from the middle segment that counts as visiting; stays short of the port and the beach island. */
const VISIT_RADIUS = 22;
/**
 * Airport-local: the deck strip (runway, shoulders, taxiway) and the middle segment's apron, kept clear of rim
 * cushions. The apron zone stops short of the middle island's south tip (z = 8) so that lip keeps its cushions.
 */
export const underDeck = (x: number, z: number) => z > -2.7 && z < 4 || Math.abs(x) < 5.2 && z > 0 && z < 7.4;
/** A runway segment's footprint: a rounded rectangle under its 12 m deck, wider to the south (+z) under the apron. */
/** Island bodies for the present segments, airport-local. */
export function runwayGround(present: boolean[], season: Season, cargo = false, distant = false, hangar = false) {
  const geo = new Geo();
  const keepOut = (x: number, z: number) => underDeck(x, z)
    || Math.abs(x - TERMINAL_DOCK.x) < 1.5 && Math.abs(z - TERMINAL_DOCK.z + .26) < 1.25
    || cargo && Math.abs(x - CARGO_APRON.x) <= CARGO_APRON.width / 2 + .7
      && z > CARGO_APRON.z - CARGO_APRON.depth / 2 - .7 && z <= -1.9
    || hangar && x > 6.4 && z > 3 && (Math.abs(x - HANGAR_APRON.x) < HANGAR_APRON.width / 2 + .3 && z < 5.7 || Math.abs(x - HANGAR.x) < 5.2 && z < 12.5);
  present.forEach((here, i) => {
    if (!here) return;
    // No rim stones, and no rim cushions under the deck, which overhangs each segment's ends.
    island(geo, i === 2 && hangar ? hangarGround : angle => runwayGrassRadius(angle, i === 1), (i - 1) * RUNWAY_LENGTH, 0, 0, 4.2, 2190 + i * 17, season, {
      vines: distant ? 0 : 6, pillars: distant ? 0 : 6, stones: 0, rim: distant ? false : 1.8, coarseCap: distant, keepOut,
      // the segments meet end to end: only their long sides grow a shore
      calm: (x, z) => Math.abs(z) < 3 && Math.abs(x - (i - 1) * RUNWAY_LENGTH) > RUNWAY_LENGTH / 2 - 1.2,
    });
  });
  return geo;
}
/** A readable satellite LOD; detailed accessories and aircraft requests wait for a visit. */
export class AirportScene {
  readonly root = new Group();
  readonly distant = new Group();
  readonly detailed = new Group();
  /** Detailed island bodies are created for a visit and released with the runway accessories. */
  private ground = new Group();
  private distantGround = new Group();
  private groundSegment = 0;
  readonly aircraft = new Group();
  readonly buildings: AirportBuildings;
  readonly arrival = new Group();
  readonly shuttle = new Group();
  private freightBridge?: Group;
  /** Mount point for an underslung shuttle model (y = 0 at overhead cable clamp; hangs down along -Y). */
  readonly shuttleMount = new Group();
  private manorTerrainLevel = 1;
  private shuttleCurve = shuttleCurveFor(1);
  private shuttleLineMat = new MeshStandardMaterial({ color: '#7e9098', roughness: .85, fog: false });
  private shuttleGlowMat = new MeshStandardMaterial({ color: '#a8dbe4', emissive: '#78c5d6', emissiveIntensity: .35, roughness: .5, fog: false });
  private shuttleWindowMat = new MeshStandardMaterial({ color: '#6b8e9c', emissive: '#ffd596', emissiveIntensity: .08, roughness: .4, fog: false });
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
  private tug: Group | null = null;
  private clock = 0;
  private arrivalKey = '';
  private replaying = false;
  /** Local frozen-frame evidence, never persisted. */
  previewSeconds: number | null = null;
  previewNow: number | null = null;
  constructor(scene: Scene, private season: Season) {
    scene.add(this.root, this.aircraft);
    this.root.position.set(CENTRE.x, CENTRE.y, CENTRE.z);
    this.root.add(this.distantGround, this.ground, this.distant, this.detailed);
    this.buildings = new AirportBuildings(this.root); this.root.add(this.arrival, this.shuttle);
    this.buildShuttle();
    this.root.userData.industry = 'airport';
    this.aircraft.userData.industry = 'airport';
    this.root.visible = false;
    this.aircraft.visible = false;
    this.shuttle.visible = false;
    this.detailed.visible = false;
  }
  sync(g: Garden, now = Date.now()) {
    this.g = g; this.clock = now - Date.now();
    const home = g.islands.find(i => i.id === HOME);
    const terrainLevel = home?.terrainLevel ?? home?.level ?? 1;
    if (terrainLevel !== this.manorTerrainLevel) {
      this.manorTerrainLevel = terrainLevel;
      this.shuttleCurve = shuttleCurveFor(terrainLevel);
    }
    const site = g.expansion.site && projectOf(g.expansion.site.project)?.island;
    const built = RUNWAYS.map((_, i) => isBuilt(g, `runway_${i + 1}` as 'runway_1'));
    const buildings = (['terminal', 'tower', 'hangar'] as const).map(id => isBuilt(g, `airport_${id}`)), hangarSite = g.expansion.site?.project === 'airport_hangar';
    const key = JSON.stringify([built, site, hasFreighter(g), buildings, hangarSite, terrainLevel]);
    this.root.visible = built.some(Boolean) || RUNWAYS.some(id => id === site);
    const freightOpen = isBuilt(g, 'airport_platform_1');
    if (freightOpen && !this.freightBridge) {
      const [a, b] = AIRPORT_FREIGHT_BRIDGE;
      this.freightBridge = this.mesh(airportFreightBridge());
      this.freightBridge.name = 'airport-bridge-mount';
      this.freightBridge.position.set(a.x - CENTRE.x, a.y - CENTRE.y, a.z - CENTRE.z);
      this.freightBridge.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      this.root.add(this.freightBridge);
    }
    if (this.freightBridge) this.freightBridge.visible = freightOpen;
    if (!this.root.visible) { this.aircraft.visible = false; this.near = false; this.seconds = FLIGHT_SECONDS; this.played = ''; }
    if (key !== this.key) {
      this.key = key;
      this.releaseDetailed();
      this.clear(this.distantGround);
      this.clear(this.distant);
      this.buildDistant();
    }
  }
  private clear(group: Group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse(o => {
        if ((o as Mesh).isMesh && !o.userData.shared) {
          const mesh = o as Mesh;
          mesh.geometry.dispose();
          for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
            if (![this.lights, this.shuttleLineMat, this.shuttleGlowMat, this.shuttleWindowMat, BASE_MAT, METAL_MAT, GLOW_MAT].includes(mat as MeshStandardMaterial)) mat.dispose();
        }
      });
    }
  }
  private present(index: number) {
    return !!this.g && (isBuilt(this.g, `runway_${index + 1}` as 'runway_1') || projectOf(this.g.expansion.site?.project ?? '')?.island === RUNWAYS[index]);
  }
  /** The hangar's ground is there from the day its site opens. */
  private hangarLot() { return !!this.g && this.present(2) && (isBuilt(this.g, 'airport_hangar') || this.g.expansion.site?.project === 'airport_hangar'); }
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
  private distantMesh(geo: Geo) {
    const object = this.mesh(geo);
    object.traverse(o => {
      if (!(o as Mesh).isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.noAO = true;
    });
    return object;
  }
  private buildDistant() {
    if (!this.root.visible) return;
    this.distantGround.add(this.distantMesh(runwayGround(RUNWAYS.map((_, i) => this.present(i)), this.season, hasFreighter(this.g ?? {}), true, this.hangarLot())));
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
    // Lightweight procedural building silhouettes keep the distant airport readable from the manor without GLB loads.
    if (this.g && this.built(1)) {
      if (isBuilt(this.g, 'airport_terminal')) {
        geo.box(-1.4, .08, TERMINAL.z, 4.3, 1.2, 1.9, '#d98a5a');
        geo.box(-1.4, .3, TERMINAL.z, 3.5, .84, 1.98, '#6fa3b4');
        for (let k = 0; k < 6; k++) geo.box(-3.15 + k * .7, .08, TERMINAL.z, .09, 1.2, 2.08, '#5b6470');
        geo.box(-1.4, 1.28, TERMINAL.z, 4.8, .2, 2.4, P.walls2);
        geo.box(-.6, 1.48, TERMINAL.z - .15, .7, .16, .5, '#7b8794');
        for (const wx of [-2.4, -1.4, -.4]) bulbs.box(wx, .52, TERMINAL.z + .98, .48, .34, .06, '#ffe3af');
      }
      if (isBuilt(this.g, 'airport_tower')) {
        geo.box(2.2, .08, 6.25, 1.2, .8, 1.2, '#d98a5a');
        geo.box(2.2, .88, 6.25, 1.3, .12, 1.3, P.walls2);
        geo.cyl([2.2, 1, 6.25], [2.2, 2.3, 6.25], .46, '#c9bfae', 8, .38);
        geo.cyl([2.2, 2.3, 6.25], [2.2, 2.45, 6.25], .5, P.walls2, 8, .74);
        geo.cyl([2.2, 2.45, 6.25], [2.2, 2.95, 6.25], .6, '#5f9fae', 8, .74);
        geo.cyl([2.2, 2.95, 6.25], [2.2, 3.06, 6.25], .84, P.walls2, 8, .84);
        geo.cyl([2.2, 3.06, 6.25], [2.2, 3.26, 6.25], .74, '#7b8794', 8, .4);
        geo.cyl([2.2, 3.26, 6.25], [2.2, 3.75, 6.25], .03, '#c9563a', 5);
        bulbs.box(2.2, 2.6, 6.9, .52, .22, .06, '#ffe3af');
      }
      if (isBuilt(this.g, 'airport_hangar')) {
        placed(geo, HANGAR.x, HANGAR.floor, HANGAR.z, 0, () => {
          geo.box(0, -.2, 0, HANGAR.halfWidth * 2 + .3, .2, HANGAR.halfDepth * 2 + .2, '#b6baa5');
          geo.box(HANGAR_APRON.x - HANGAR.x, -.2, HANGAR_APRON.z - HANGAR.z, HANGAR_APRON.width, .19, HANGAR_APRON.depth, '#b6baa5');
          const shape = hangarModel(false); geo.merge(shape.outside); geo.merge(shape.gables);
        });
      }
    }
    if (this.built(2)) this.shuttleLine(geo, bulbs, this.distant, false);
    this.distant.add(this.distantMesh(geo));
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
      // wide enough for the airliner's wheels, which stand 1.5 m apart
      geo.box(x, .04, 3.05, 12, .12, 1.66, '#85928a'); geo.box(x, .162, 3, 12, .006, .05, '#e9bc4a');
      for (const z of [-1.7, 1.7]) geo.box(x, .165, z, 12, .015, .065, '#f2e9d3');
      for (let dx = -5; dx <= 5; dx += 2) geo.box(x + dx, .166, 0, .95, .018, .12, '#f2e9d3');
      const freighter = hasFreighter(this.g ?? {});
      for (const z of [-2.08, 2.08]) for (const dx of [-5, -2.5, 0, 2.5, 5]) {
        const wx = x + dx;
        if (freighter && z < 0 && wx >= CARGO_APRON.x - CARGO_APRON.width / 2 - .5 && wx <= CARGO_APRON.x + CARGO_APRON.width / 2 + .5) continue;
        // the tug swings across the edge of the runway here, so the lights are set into the paving
        if (this.hangarLot() && z > 0 && wx > 11 && wx < 16) { geo.cyl([wx, .15, z], [wx, .168, z], .1, P.metal, 8); bulbs.ell(wx, .168, z, .07, .014, .07, '#ffe3af', 8, 3); continue; }
        geo.cyl([wx, .12, z], [wx, .29, z], .06, P.metal, 6);
        bulbs.ell(wx, .32, z, .095, .07, .095, '#ffe3af', 6, 3);
      }
      // Each segment joins its predecessor with a short, level paved bridge.
      if (i && this.built(i - 1)) { geo.box(x - 6, -.1, 0, .45, .26, 4.4, '#74817c'); geo.box(x - 6, -.1, 3.05, .45, .26, 1.66, '#85928a'); }
      // Keep the north-west cargo apron clear of poles; segments 2 and 3 carry the runway windsocks.
      if (i > 0) {
        const sock = new Group(), fabric = new Geo();
        geo.cyl([x + 3.8, 0, -3], [x + 3.8, 1.8, -3], .04, P.woodlight, 6);
        for (let k = 0; k < 5; k++) fabric.cyl([k * .17, 0, 0], [(k + 1) * .17, -.02, 0], .15 - k * .018, k % 2 ? '#f2e9d3' : '#d89a79', 8, .132 - k * .018);
        sock.add(this.mesh(fabric)); sock.position.set(x + 3.8, 1.72, -3); this.socks.push(sock); this.detailed.add(sock);
      }
    });
    if (this.built(0)) for (const dx of [-.55, -.25, .25, .55]) geo.box(-17, .17, dx, .8, .02, .12, '#f2e9d3');
    if (this.built(2)) for (const dz of [-.55, -.25, .25, .55]) geo.box(17, .17, dz, .8, .02, .12, '#f2e9d3');
    // Keep a clear apron for BD-220 terminal/tower/hangar and the future cargo handoff.
    if (this.built(1)) { geo.box(0, -.1, 5.2, 8.6, .22, 4, '#b6baa5'); geo.box(0, .12, 4.6, 7.4, .03, 2.6, '#85928a'); }
    if (this.hangarLot()) geo.box(13.5, .03, 2.06, 4.6, .128, .4, '#85928a');
    if (this.hangarLot() && this.g && !isBuilt(this.g, 'airport_hangar')) placed(geo, HANGAR.x, .02, HANGAR.z, 0, () => {
      geo.box(0, -.06, 0, HANGAR.halfWidth * 2, .08, HANGAR.halfDepth * 2, '#b6baa5'); scaffold(geo, HANGAR.halfWidth, -HANGAR.halfDepth, HANGAR.halfDepth, 1.7);
    });
    if (this.built(2)) this.shuttleLine(geo, bulbs, this.detailed, true);
    this.detailed.add(this.mesh(geo));
    const geometry = bulbs.geometry();
    if (geometry) this.detailed.add(new Mesh(geometry, this.lights));
  }
  private releaseDetailed() {
    this.clear(this.ground);
    this.clear(this.detailed);
    this.groundSegment = 0;
    this.ready = false;
    this.socks = [];
  }
  /** Compact futuristic underslung sky-shuttle pod hanging below the overhead guide-line (fallback until GLB arrives). */
  private buildShuttle() {
    this.shuttleMount.name = 'airport-shuttle-mount';
    this.shuttle.add(this.shuttleMount);
    const hull = new Geo(), windows = new Geo(), glow = new Geo();
    // Overhead magnetic cable-glider clamp at y = 0 and twin sculpted suspension struts descending to the cabin roof.
    hull.box(0, -.05, 0, .24, .12, .96, '#5d6b72');
    glow.box(0, -.08, 0, .30, .04, .76, '#a8dbe4');
    for (const end of [-.24, .24]) {
      hull.cyl([0, -.05, end], [0, -.40, end * 1.35], .045, '#6f7f85', 6);
    }
    // Streamlined double-ended futuristic teardrop cabin hanging cleanly below the cable (y ∈ [-1.18, -0.38]).
    hull.box(0, -.47, 0, .64, .09, 1.18, '#789c94');
    hull.box(0, -.79, 0, .78, .32, 1.36, '#f2ede2');
    hull.box(0, -1.03, 0, .84, .24, 1.54, '#5b8c85');
    for (const end of [-1, 1]) {
      hull.ell(0, -.63, end * .66, .35, .17, .26, '#f2ede2', 8, 4);
      hull.ell(0, -.91, end * .76, .40, .15, .30, '#5b8c85', 8, 4);
      glow.ell(0, -.86, end * .98, .13, .06, .06, '#ffe3af', 6, 3);
    }
    // Subtle pastel ice-cyan underbelly maglev trim + compact lower stabilizing fins.
    glow.box(0, -1.07, 0, .44, .05, 1.16, '#a8dbe4');
    for (const side of [-1, 1]) {
      hull.box(side * .43, -.96, 0, .06, .08, .72, '#6f7f85');
      windows.box(side * .40, -.73, 0, .04, .18, 1.04, '#6b8e9c');
    }
    for (const end of [-1, 1]) windows.box(0, -.73, end * .80, .50, .16, .05, '#6b8e9c');
    this.shuttleMount.add(this.mesh(hull));
    const winGeo = windows.geometry();
    if (winGeo) this.shuttleMount.add(new Mesh(winGeo, this.shuttleWindowMat));
    const glowGeo = glow.geometry();
    if (glowGeo) this.shuttleMount.add(new Mesh(glowGeo, this.shuttleGlowMat));
  }
  /** Slender overhead aerial guide-line between the manor's north rim and the airport terminal dock. */
  private shuttleLine(geo: Geo, bulbs: Geo, container: Group, detailed: boolean) {
    const a = TERMINAL_DOCK, b = manorShuttleDock(this.manorTerrainLevel);
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, nx = -uz, nz = ux, ang = Math.atan2(-uz, ux);
    // Whisper-thin overhead rope-like guide-line (similar visual lightness to the snow island cable).
    const wire = new Mesh(new TubeGeometry(this.shuttleCurve, detailed ? 40 : 20, detailed ? .032 : .038, 5, false), this.shuttleLineMat);
    wire.castShadow = false; wire.receiveShadow = false; wire.userData.noAO = true;
    container.add(wire);
    // Compact end-docks with overhead cable portals at the airport terminal and the manor's north rim.
    const buildDock = (end: typeof a, inward: number) => {
      const cx = end.x + ux * inward * .26, cz = end.z + uz * inward * .26;
      geo.box(cx, end.y - .12, cz, 1.35, .18, 1.85, '#9a9f92', ang);
      geo.box(cx, end.y + .01, cz, 1.12, .05, 1.60, '#bcb8a6', ang);
      const top = end.y + SHUTTLE_CABLE_Y + .18;
      for (const side of [-1, 1]) {
        const px = end.x + nx * side * .84, pz = end.z + nz * side * .84;
        geo.cyl([px, end.y - .05, pz], [px, top, pz], detailed ? .055 : .065, '#6f7f85', 6);
        bulbs.ell(px, top + .06, pz, .08, .06, .08, '#ffe3af', 5, 3);
      }
      // Overhead suspension portal beam and short hanger meeting the overhead cable cleanly.
      geo.cyl([end.x - nx * .88, top - .04, end.z - nz * .88], [end.x + nx * .88, top - .04, end.z + nz * .88], detailed ? .05 : .06, '#5b8c85', 6);
      geo.cyl([end.x, top - .04, end.z], [end.x, end.y + SHUTTLE_CABLE_Y, end.z], .035, '#5d6b72', 5);
      // Raked struts: the platform overhangs the rim, so the posts lean back into the island rock.
      const ix = ux * inward, iz = uz * inward;
      for (const side of [-.65, .65]) {
        const sx = cx + nx * side, sz = cz + nz * side;
        geo.cyl([sx + ix * .75, end.y - .85, sz + iz * .75], [sx, end.y - .12, sz], .07, P.wood, 6);
      }
    };
    buildDock(a, -1);
    buildDock(b, 1);
  }
  /** Replay is always available after completion, including for the member who was absent. */
  replay() { if (this.g && airportOpened(this.g)) { this.seconds = 0; this.replaying = true; } }
  update(dt: number, time: number, camera: PerspectiveCamera, target: Vector3, low: boolean, night: boolean) {
    if (!this.g) return;
    if (!this.root.visible) { this.buildings.update(this.g, false, low, night); this.clear(this.arrival); this.arrivalKey = ''; return; }
    const close = target.distanceTo(this.root.position) < VISIT_RADIUS + (this.near ? 3 : 0) && camera.position.distanceTo(this.root.position) < 200;
    this.near = close;
    if (close && !this.ready) this.buildDetailed();
    else if (close && this.groundSegment < RUNWAYS.length) {
      // Keep the coarse ground until all detailed segments are ready, building at most one per frame.
      const segment = this.groundSegment++;
      if (this.present(segment)) {
        this.ground.add(this.mesh(runwayGround(RUNWAYS.map((_, i) => i === segment), this.season, hasFreighter(this.g), false, this.hangarLot())));
      }
    } else if (!close && this.ready) this.releaseDetailed();
    this.ground.visible = close && this.groundSegment === RUNWAYS.length;
    this.distantGround.visible = !this.ground.visible;
    this.detailed.visible = close; this.distant.visible = !close;
    this.buildings.update(this.g, close, low, night);
    const now = this.previewNow ?? Date.now() + this.clock, received = this.g.airport?.reception;
    const receptionVisible = close && !!received && !received.item.startsWith('pet:') && now >= received.at && now < received.at + 20_000;
    const arrivalKey = receptionVisible ? String(received!.id) : '';
    if (arrivalKey !== this.arrivalKey) {
      this.arrivalKey = arrivalKey; this.clear(this.arrival);
      if (receptionVisible) {
        const parcel = new Geo();
        parcel.box(0, .25, 0, .5, .5, .5, '#a8c8ba');
        this.arrival.add(parcel.toGroup({ cast: true }));
      }
    }
    if (receptionVisible) {
      const p = Math.min(1, (now - received!.at) / 20_000);
      this.arrival.position.set(11 - p * 28, .2 + Math.abs(Math.sin(p * Math.PI * 18)) * .14, 3.7 - p * 2.7);
      this.arrival.rotation.y = -Math.PI / 2;
    }
    this.lights.emissiveIntensity = night ? 1.1 : .1;
    this.shuttleWindowMat.emissiveIntensity = night ? .85 : .05;
    this.shuttleGlowMat.emissiveIntensity = night ? .75 : .25;
    const shuttleOn = this.built(2);
    this.shuttle.visible = shuttleOn;
    if (shuttleOn) {
      let t = .42;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const c = ((this.previewNow ?? time * 1000) / 1000) % SHUTTLE_CYCLE_S;
        const smooth = (u: number) => u * u * (3 - 2 * u);
        t = c < 4 ? 0 : c < 12 ? smooth((c - 4) / 8) : c < 16 ? 1 : 1 - smooth((c - 16) / 8);
      }
      const pos = this.shuttleCurve.getPointAt(t);
      const tan = this.shuttleCurve.getTangentAt(t);
      this.shuttle.position.copy(pos);
      // Keep an underslung gondola level horizontally (yaw along the cable) instead of pitching into the wire.
      this.shuttle.lookAt(CENTRE.x + pos.x + tan.x, CENTRE.y + pos.y, CENTRE.z + pos.z + tan.z);
    }
    for (const [i, sock] of this.socks.entries()) { sock.rotation.y = -.3 + Math.sin(time * .9 + i) * .16; sock.rotation.z = Math.sin(time * 2 + i) * .06; }
    const opening = airportOpened(this.g);
    // The first flight starts by itself, but like a replay it waits while a real aircraft needs the runway.
    if (close && opening && this.played !== `${this.g.createdAt}:${opening.at}` && replayReadyAt(this.g, now) <= now) {
      this.played = `${this.g.createdAt}:${opening.at}`;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.seconds = 0;
    }
    this.seconds = Math.min(FLIGHT_SECONDS, this.seconds + dt);
    if (this.seconds >= FLIGHT_SECONDS) this.replaying = false;
    const seconds = this.previewSeconds ?? this.seconds;
    const mission = this.g.airport?.mission, latest = this.g.airport?.lastArrival;
    const operational = !!mission || !!latest;
    const active = (!operational || this.replaying) && !!opening && seconds < FLIGHT_SECONDS;
    const housed = isBuilt(this.g, 'airport_hangar');
    const passenger = operational && !active ? passengerFlight(mission, latest, now, housed) : undefined;
    const passengerMoving = !!passenger && passenger.visible && passenger.phase !== 'parked';
    // The open hangar faces the garden, so its airliner is part of the view from home (the lightweight model).
    const showParked = !!opening && (close || housed) && !active && (!passenger || passenger.phase === 'parked');
    this.placeTug(housed && close && !!opening, (operational && !active ? passenger : undefined) ?? passengerFlight(undefined, undefined, now, housed));
    // Keep active takeoffs and landings visible from the main island using the lightweight distant LOD.
    this.aircraft.visible = active || passengerMoving || showParked;
    if (!this.aircraft.visible) return;
    const lod = low || !close || camera.position.distanceTo(this.aircraft.position) > 65;
    const resolution = lod ? 'lod' : 'main';
    // Start requests only when visited, housed in the hangar, replaying, or actively taking off / landing in view.
    if (resolution !== this.resolution || !this.body) {
      const model = cachedModel(`airport/passenger${lod ? '.lod' : ''}`, () => { this.resolution = ''; }, object => {
        object.traverse(o => { if ((o as Mesh).isMesh) for (const mat of Array.isArray((o as Mesh).material) ? (o as Mesh).material as MeshStandardMaterial[] : [(o as Mesh).material as MeshStandardMaterial]) mat.fog = false; });
      });
      if (model) { this.aircraft.clear(); this.body = model.clone(true); this.body.position.y -= WHEELS; this.aircraft.add(this.body); this.resolution = resolution; }
    }
    if (!this.body) { this.aircraft.visible = false; return; } // model failure omits the decoration; garden still works
    if (showParked) { const { at, ahead } = passengerFlight(undefined, undefined, now, housed); this.aircraft.position.copy(at); this.aircraft.lookAt(ahead); return; }
    if (passenger) { this.aircraft.position.copy(passenger.at); this.aircraft.lookAt(passenger.ahead); return; }
    const flight = inauguralFlight(seconds);
    this.aircraft.position.set(flight.at.x, flight.at.y, flight.at.z);
    this.aircraft.lookAt(flight.ahead.x, flight.ahead.y, flight.ahead.z);
  }
  /** The tow tractor waits behind the parked airliner and draws it out before a trip. */
  private placeTug(shown: boolean, flight: ReturnType<typeof passengerFlight>) {
    if (shown && !this.tug) { this.tug = this.mesh(tugModel()); this.tug.name = 'airport-tug'; this.root.add(this.tug); }
    if (!this.tug) return;
    this.tug.visible = shown && !!flight.tug;
    if (!flight.tug) return;
    this.tug.position.set(flight.tug.x, HANGAR.floor - .005, flight.tug.z); this.tug.rotation.y = Math.atan2(flight.tug.hx, flight.tug.hz);
  }
  get focused() { return this.near; }
}
