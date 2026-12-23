import { beachGrassRadius } from '../island-placement';
// Temporary, reusable artisan geometry. All terrain, facilities, upgrade pieces and cargo have
// independent named mounts; no production state depends on a model or on the active camera.
import { platformLevel } from '../harbor';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, Texture, Vector3, type Object3D } from 'three';
import type { Garden } from '../sim';
import { FACTORY, ISLAND_DESIGN } from '../islands';
import { FACILITIES, POINTS, RESOURCE_ISLAND, RESOURCE_LINE, PORT_DEPOT, pointDepot, hasResourceIsland } from '../resource-island';
import { stockSP, type Stock } from '../materials';
import { BEACH_PORT_LV3_MODEL, PORT_SAILBOAT_BERTH, PORT_SAILBOAT_PIER, RESOURCE_ASSETS, RESOURCE_PADS } from '../resource-island-assets';
import { loadModel } from '../loading';
import { cachedLodModel } from './model-cache';
import { Geo, P, Rand, barrel, lantern } from './artisan';
import * as art from './scenery';
import { badge } from './props';

const dispose = (root: Object3D) => root.traverse((o) => {
  if (!(o instanceof Mesh)) return;
  o.geometry.dispose();
  for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
    m.dispose();
  }
});
function geometry(g: Geo, glow?: MeshStandardMaterial) { return g.toGroup({ glow, cast: true, receive: true }); }
const PORT_AT = ISLAND_DESIGN[FACTORY].at;
/** Outward from the port's centre through its sailboat pier: the pier juts out along it. */
const PIER_OUT = new Vector3(PORT_SAILBOAT_PIER.x - PORT_AT.x, 0, PORT_SAILBOAT_PIER.z - PORT_AT.z).normalize();
/** The pier's local -z, away from the airport bridge's landing and the lantern: the boat lies alongside here. */
const PIER_SIDE = new Vector3(PIER_OUT.z, 0, -PIER_OUT.x);
const MOORING = new Vector3(PORT_SAILBOAT_BERTH.x, PORT_SAILBOAT_BERTH.y, PORT_SAILBOAT_BERTH.z);
/** Moored bow toward the port, the heading it arrives with from the beach. */
const MOORED_HEADING = Math.atan2(-PIER_OUT.x, -PIER_OUT.z);
function cargo(s: Stock, detailed: boolean) {
  const g = new Geo(); let x = -.6;
  for (const [id, n] of Object.entries(s)) {
    if (!n) continue;
    const count = detailed ? Math.min(4, Math.ceil(n / 2)) : 1;
    for (let k = 0; k < count; k++) {
      const y = .07 + Math.floor(k / 2) * .2, z = k % 2 * .26;
      if (id === 'wood') g.cyl([x - .1, y + .12, z], [x + .35, y + .12, z], .12, P.woodlight, 7);
      else if (id === 'stone') g.ell(x, y + .14, z, .24, .17, .18, P.stone, 6, 3);
      else g.ell(x, y + .14, z, .2, .16, .15, '#e4d1a0', 7, 3);
    }
    x += .55;
  }
  return geometry(g);
}
export class ResourceIslandScene {
  readonly group = new Group();
  readonly boat = new Group();
  private detail = new Group();
  private distant = new Group();
  private portBuilding = new Group();
  private portModel: Object3D | null = null;
  private pier = new Group();
  private boatCargo = new Group();
  private garden?: Garden;
  private clock = 0;
  private key = '';
  private detailed = false;
  private low = false;
  private revision = 0;
  private pendingDetail: Generator<void> | null = null;
  private terrainReady = false;
  private loaded: Object3D[] = [];
  private boatLoaded: Object3D[] = [];
  private boatRevision = 0;
  private boatKey = '';
  private boatLamp = new PointLight('#ffd49a', 0, 4, 1.6);
  readonly pickables: Object3D[] = [];
  constructor(scene: Group | import('three').Scene, private glow: MeshStandardMaterial) {
    const at = ISLAND_DESIGN[RESOURCE_ISLAND].at;
    this.group.position.set(at.x, at.y, at.z); this.group.name = 'resource-island';
    scene.add(this.group, this.boat, this.pier);
    this.group.visible = false; this.boat.visible = false; this.pier.visible = false;
    this.group.add(this.detail, this.distant);
    this.boat.name = 'sailboat-mount'; this.boat.userData.resource = 'show';
    const silhouette = new Geo();
    // what the manor sees of it: the same shore and turf, wooded hills and a jetty, in few faces
    const far = new Rand(226);
    art.island(silhouette, beachGrassRadius, 0, 0, 0, 4.8, 226, 'summer', { vines: 0, pillars: 0, stones: 0, rim: false, coarseCap: true });
    silhouette.ell(-.2, .01, 3.1, 5.2, .13, 2.5, '#d8c49a', 14, 3);
    const stone: art.Ramp = ['#7f8579', '#939a8a', '#a6ad9c', '#b8beab', '#cdd0bd'];
    for (const [x, z, q] of [[-1.2, -3, 1.1], [1.5, -3, 1], [0, -1.8, .65]]) art.lobe(silhouette, far, [x, 1.1 * q, z], [1.9 * q, 2.5 * q, 1.6 * q], stone, false, .12, .5, true);
    for (const [x, z, q] of [[-3.7, -1.6, .8], [-2.7, -.7, .6], [3.6, -1.7, .75], [2.8, -.6, .6], [-3.4, .4, .5], [4, .1, .5]]) {
      silhouette.cyl([x, 0, z], [x, q, z], .1, P.wood, 5, .07);
      art.lobe(silhouette, far, [x, q * 1.6, z], [q, q * .85, q], art.leafRamp(far.choice(['#6f9d48', '#7fae50', '#5f8f42'])), false, .08, .7, true);
    }
    const distant = silhouette.toGroup({ cast: false, receive: false });
    distant.traverse((object) => { object.userData.noAO = true; });
    this.distant.add(distant);
    const port = RESOURCE_PADS.port;
    this.portBuilding.position.set(port.x, port.y, port.z);
    this.portBuilding.userData.resource = 'show';
    this.group.add(this.portBuilding);
    // Built along local +x (outward from the port), then turned to face the beach island.
    const dock = new Geo();
    dock.box(1.1, -.08, 0, 2.6, .16, 1.4, P.woodmid);
    for (const x of [.5, 1.3, 2.1]) dock.box(x, -.05, 0, .12, .02, 1.42, P.wood);
    // Cantilevered off the port's rim: stringers run back into the turf and knee braces rise from the rock
    // tier below the rim (about .65 m inside it), so nothing hangs in the air.
    for (const z of [-.5, .5]) {
      dock.box(.5, -.24, z, 3.6, .16, .16, P.wood);
      dock.cyl([-.95, -1.35, z], [1.9, -.12, z], .075, P.wood, 6);
      dock.cyl([-1.05, -1.45, z], [-.7, -1.2, z], .16, P.rock2, 6);
    }
    for (const z of [-.62, .62]) dock.cyl([2.35, .08, z], [2.35, .5, z], .06, P.wooddark, 6);
    lantern(dock, 2.05, .55, .08, .65);
    this.pier.add(geometry(dock, glow)); this.pier.position.set(PORT_SAILBOAT_PIER.x, PORT_SAILBOAT_PIER.y, PORT_SAILBOAT_PIER.z);
    this.pier.rotation.y = Math.atan2(-PIER_OUT.z, PIER_OUT.x);
    this.pier.name = 'port-sailboat-pier-mount'; this.pier.userData.resource = 'show';
  }
  sync(g: Garden, now: number) {
    this.garden = g; this.clock = now - Date.now();
    this.group.visible = hasResourceIsland(g) || g.expansion.site?.project === RESOURCE_ISLAND;
    if (!this.group.visible && this.detailed) {
      this.clearDetail();
      this.detailed = false;
    }
    this.pier.visible = !!platformLevel(g, 'sailboat') || (hasResourceIsland(g) && !!g.resourceIsland.facilities.port.level);
    this.boat.visible = hasResourceIsland(g) && !!g.resourceIsland.facilities.sailboat.level;
    this.pickables.splice(0, this.pickables.length, ...(this.group.visible ? [this.group] : []), ...(this.boat.visible ? [this.boat] : []), ...(this.pier.visible ? [this.pier] : []));
    this.updatePortModel();
  }
  private updatePortModel = () => {
    const g = this.garden;
    this.portBuilding.visible = !!g && hasResourceIsland(g) && g.resourceIsland.facilities.port.level === 3;
    if (!this.portBuilding.visible) return;
    const model = cachedLodModel(BEACH_PORT_LV3_MODEL, this.detailed && !this.low, this.updatePortModel);
    if (model && model !== this.portModel) {
      this.portModel = model;
      this.portBuilding.clear();
      this.portBuilding.add(model.clone(true));
    }
  };
  private clearDetail() {
    this.pendingDetail = null;
    this.terrainReady = false;
    // Artisan palette/glow materials are shared by the world; only dispose owned geometries here.
    this.detail.traverse((o) => {
      if (o instanceof Mesh && !o.userData.resourceModel) { o.geometry.dispose(); if (o.userData.ownedMaterial) (o.material as MeshStandardMaterial).dispose(); }
    });
    this.detail.clear(); this.revision++;
    for (const o of this.loaded) dispose(o);
    this.loaded = [];
  }
  private mount(id: string, fallback: Object3D, parent: Group, levelReplacement = false, stock?: Stock) {
    const node = new Group(); node.name = `${id}-mount`; node.add(fallback); parent.add(node);
    let ancestor: Object3D | null = parent;
    while (ancestor && ancestor !== this.boat) ancestor = ancestor.parent;
    const boat = ancestor === this.boat;
    const asset = RESOURCE_ASSETS[id], url = this.low || boat && !this.detailed ? asset?.lodUrl : asset?.url;
    if (!url) return node;
    const revision = boat ? this.boatRevision : this.revision;
    void loadModel(url).then(({ scene }) => {
      if (revision !== (boat ? this.boatRevision : this.revision)) { dispose(scene); return; }
      if (stock) {
        // The shared prop file must expose separate ordinary-cargo nodes; otherwise keep the
        // truthful per-resource placeholder rather than displaying resources that are absent.
        if (!['wood', 'stone', 'sand'].every((item) => scene.getObjectByName(`cargo-${item}`))) { dispose(scene); return; }
        for (const item of ['wood', 'stone', 'sand'] as const) scene.getObjectByName(`cargo-${item}`)!.visible = !!stock[item];
      }
      (boat ? this.boatLoaded : this.loaded).push(scene); fallback.visible = false;
      scene.traverse((o) => { o.userData.resourceModel = true; });
      if (levelReplacement && asset.replacesBase) {
        const [kind, level] = id.split('-');
        for (const child of parent.children) {
          const [childKind, childLevel] = child.name.split('-');
          if (childKind === kind && Number(childLevel) < Number(level)) child.visible = false;
        }
      }
      node.add(scene);
    }).catch(() => { /* Missing GLBs retain the independent placeholder. */ });
    return node;
  }
  private *buildDetail(g: Garden): Generator<void> {
    // Pads are available for picking throughout construction, while the distant terrain stays visible.
    const pads = FACILITIES.filter(id => id !== 'sailboat').map(id => {
      const pad = RESOURCE_PADS[id], root = new Group();
      root.position.set(pad.x, pad.y, pad.z); root.userData.resource = 'show'; root.name = `${id}-pad`;
      const ground = new Geo(); ground.box(0, 0, 0, 1.8, .08, 1.6, id === 'sand' ? '#e5d2aa' : P.stone2);
      root.add(geometry(ground));
      this.detail.add(root);
      return [id, root] as const;
    });
    yield;
    const r = new Rand(226);
    const base = new Geo();
    yield* art.islandSteps(base, beachGrassRadius, 0, 0, 0, 4.8, 226, 'summer', { vines: 12, pillars: 9, stones: 12 });
    base.ell(-.2, .01, 3.1, 5.2, .13, 2.5, '#d8c49a', 18, 3);
    this.mount('base', geometry(base), this.detail);
    const mountain = new Geo();
    for (const [x, z, scale] of [[-1.2, -3, 1.1], [1.5, -3, 1], [0, -1.6, .65]]) {
      mountain.ell(x, 1.2 * scale, z, 2.4 * scale, 2.6 * scale, 1.9 * scale, '#a6ad9c', 9, 4);
      mountain.ell(x, 2.5 * scale, z, 1.4 * scale, 1.4 * scale, 1.1 * scale, P.stone2, 8, 4);
    }
    this.mount('mountain', geometry(mountain), this.detail);
    const water = new Mesh(new PlaneGeometry(13.8, 4.2, 1, 1), new MeshStandardMaterial({ color: '#82b9bd', roughness: .35, transparent: true, opacity: .82 }));
    water.userData.ownedMaterial = true;
    water.name = 'coastal-water-plane'; water.rotation.x = -Math.PI / 2; water.position.set(0, -.16, 5.2); water.raycast = () => {};
    this.detail.add(water);
    this.terrainReady = true;
    yield;
    const forest = new Geo();
    for (let k = 0; k < (this.low ? 6 : 16); k++) {
      if (k && k % 4 === 0) yield;
      const x = r.uniform(-4.8, 3.8), z = r.uniform(-4.2, -1.4);
      art.tree(forest, r, x, z, r.uniform(.3, .5), [P.leaf, P.leaf2, P.leaf3], false);
    }
    this.mount('forest', geometry(forest), this.detail);
    for (const [id, root] of pads) {
      yield;
      const f = g.resourceIsland.facilities[id];
      const level = Math.max(f.level, f.construction ? 1 : 0);
      if (!level) { const marker = badge('建', '#bc8653', .5); marker.position.y = .7; root.add(marker); continue; }
      const proceduralLevels = id === 'port' && f.level === 3 ? 0 : f.level;
      for (let lv = 1; lv <= proceduralLevels; lv++) {
        const part = new Geo();
        if (id === 'port') {
          part.box(0, .12 + (lv - 1) * .08, (lv - 1) * .45, 1.6 + lv * .35, .12, 2, P.woodmid);
          for (const x of [-.85, .85]) part.box(x, -.55, .5 + lv * .3, .14, 1, .14, P.woodlight);
          if (lv > 1) { part.box(-.7, .3, -.5, .14, lv * .8, .14, P.wood); part.box(0, lv * .8, -.5, 1.5, .14, .14, P.wood); }
        } else {
          if (lv === 1) {
            for (const x of [-.65, .65]) part.box(x, .08, -.3, .12, 1.25, .12, P.wood);
            part.box(0, 1.32, -.3, 1.65, .16, 1.1, id === 'logging' ? P.roof2 : P.shutter);
            barrel(part, .4, .1, .35, .5);
          } else {
            part.box(-.7 + (lv - 2) * 1.3, .12, .6, .15, .65 + lv * .15, .15, P.woodlight);
            part.box(0, .7 + lv * .12, .6, 1.6, .1, .1, P.wood);
          }
        }
        this.mount(`${id}-${lv}`, geometry(part), root, lv > 1);
      }
      const label = badge(f.construction ? '工' : { logging: '木', quarry: '石', sand: '沙', port: '港' }[id], '#78936a', .45);
      const labelHeight = id === 'port' && f.level === 3 ? 1.94 : f.construction ? 1.8 : 1.65;
      label.position.set(0, labelHeight, .2);
      root.add(label);
      if (f.construction) {
        const scaffolding = new Geo(); for (const x of [-.9, .9]) scaffolding.box(x, .1, .65, .09, 1.7, .09, P.woodlight);
        root.add(geometry(scaffolding));
      }
      const stock = id === 'port' ? g.freight.depots[PORT_DEPOT]?.stock : g.freight.depots[pointDepot(id)]?.stock;
      if (stockSP(stock ?? {})) {
        const props = cargo(stock!, !this.low); props.position.set(0, .13, 1.1);
        this.mount('cargo', props, root, false, stock);
      }
    }
  }
  private rebuildBoat() {
    this.boatRevision++;
    this.boat.traverse((o) => { if (o instanceof Mesh && !o.userData.resourceModel) o.geometry.dispose(); });
    for (const model of this.boatLoaded) dispose(model);
    this.boatLoaded = []; this.boat.clear();
    const level = this.garden!.resourceIsland.facilities.sailboat.level, geo = new Geo();
    geo.ell(0, .2, 0, .68, .35, 1.55, P.woodmid, 8, 4); geo.box(0, .3, 0, 1.1, .1, 2.3, P.woodlight);
    geo.cyl([0, .4, -.15], [0, 2.8, -.15], .065, P.wood, 7);
    // A shallow billow keeps the placeholder readable when the wind turns it side-on.
    for (const side of [-1, 1]) {
      geo.quad([side * .85, 2.55, -.15], [0, 2.55, .4], [0, 1, .55], [side * .65, 1, -.05], P.walls2);
    }
    lantern(geo, .35, 1.05, .38, .45);
    this.mount('sailboat-1', geometry(geo, this.glow), this.boat);
    for (let lv = 2; lv <= level; lv++) {
      const upgrade = new Geo();
      upgrade.box(0, .42 + (lv - 2) * .18, .65, 1.1, .16, .7, P.roof2);
      for (const x of [-.8, .8]) upgrade.ell(x, .3, (lv - 2) * .9 - .6, .22, .18, .45, P.tin2, 8, 3);
      this.mount(`sailboat-${lv}`, geometry(upgrade), this.boat, true);
    }
    this.boatCargo = new Group(); this.boatCargo.name = 'sailboat-cargo-mount'; this.boatCargo.position.set(0, .4, .4); this.boat.add(this.boatCargo);
    this.boatLamp.position.set(.35, .75, 1.05); this.boat.add(this.boatLamp);
  }
  update(t: number, camera: Vector3, target: Vector3, low: boolean, night: boolean) {
    if (!this.garden || !this.group.visible) return;
    const detailed = target.distanceTo(this.group.position) < 22 || camera.distanceTo(this.group.position) < 28;
    const wasDetailed = this.detailed, wasLow = this.low;
    this.detailed = detailed;
    const g = this.garden;
    if (detailed) {
      const present = (stock?: Stock) => Object.entries(stock ?? {}).filter(([, n]) => n! > 0).map(([id]) => id).sort();
      const key = JSON.stringify([FACILITIES.map((id) => [g.resourceIsland.facilities[id].level, g.resourceIsland.facilities[id].construction?.target]),
        POINTS.map((id) => present(g.freight.depots[pointDepot(id)]?.stock)), present(g.freight.depots[PORT_DEPOT]?.stock), low]);
      if (!wasDetailed || key !== this.key) {
        this.clearDetail();
        this.low = low;
        this.key = key;
        this.pendingDetail = this.buildDetail(g);
      }
      if (this.pendingDetail?.next().done) this.pendingDetail = null;
    }
    if (!detailed && wasDetailed) this.clearDetail();
    if (wasDetailed !== detailed || wasLow !== this.low) this.updatePortModel();
    this.detail.visible = detailed; this.distant.visible = !this.terrainReady;
    const water = this.detail.getObjectByName('coastal-water-plane');
    if (water) water.position.y = -.16 + Math.sin(t * .4) * .012;
    if (!this.boat.visible) return;
    this.boatLamp.intensity = night ? 1.8 : 0;
    const line = g.freight.lines?.[RESOURCE_LINE], v = line?.voyage && g.freight.voyages.find((v) => v.id === line.voyage);
    const boatKey = `${g.resourceIsland.facilities.sailboat.level}:${JSON.stringify(v ? v.cargo : {})}:${detailed}`;
    if (boatKey !== this.boatKey) {
      this.boatKey = boatKey; this.rebuildBoat();
      const stock = v ? v.cargo : {};
      this.mount('cargo', cargo(stock, detailed), this.boatCargo, false, stock);
    }
    const pad = RESOURCE_PADS.sailboat, at = this.group.position;
    const beach = new Vector3(at.x + pad.x, at.y + pad.y, at.z + pad.z), port = MOORING;
    if (v) {
      const k = Math.max(0, Math.min(1, (Date.now() + this.clock - v.departedAt) / (v.arrivesAt - v.departedAt)));
      const from = v.route.from === PORT_DEPOT ? beach : port, to = v.route.to === PORT_DEPOT ? beach : port;
      this.boat.position.lerpVectors(from, to, k); this.boat.position.y += Math.sin(k * Math.PI) * 4;
      this.boat.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    } else if (line?.leg === 1) { this.boat.position.copy(port); this.boat.rotation.y = MOORED_HEADING; }
    else this.boat.position.copy(beach);
    this.boat.position.y += Math.sin(t * 1.4) * .08;
  }
}
