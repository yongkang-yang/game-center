import { beachGrassRadius } from '../island-placement';
// The beach island and its sailboat. All terrain, facilities and cargo have independent named mounts;
// no production state depends on a model or on the active camera.
import { platformLevel } from '../harbor';
import { Group, Mesh, type MeshStandardMaterial, PointLight, Texture, Vector3, type Object3D } from 'three';
import type { Garden } from '../sim';
import { ISLAND_DESIGN } from '../islands';
import { FACILITIES, POINTS, RESOURCE_ISLAND, RESOURCE_LINE, PORT_DEPOT, pointDepot, hasResourceIsland } from '../resource-island';
import { stockSP, type Stock } from '../materials';
import { BEACH_PORT_LV3_MODEL, PORT_SAILBOAT_PIER, RESOURCE_ASSETS, RESOURCE_PADS } from '../resource-island-assets';
import { loadModel } from '../loading';
import { cachedLodModel } from './model-cache';
import { PIER_OUT, SAILBOAT_LANE, lanePose, mooredPose } from '../vehicle-lanes';
import { Geo, P, Rand, lantern } from './artisan';
import * as art from './scenery';
import { badge } from './props';
import { JETTY_TURN, beachGreenery, beachMountain, beachSand, beachWater, beachYard, farBeach } from './beach-models';
import { boatPropeller, sailboatModel } from './sailboat-model';
import { goodsPile, mooringPost, plankDeck, scaffold, stakedPlot } from './yard-kit';

const dispose = (root: Object3D) => root.traverse((o) => {
  if (!(o instanceof Mesh)) return;
  o.geometry.dispose();
  for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
    m.dispose();
  }
});
function geometry(g: Geo, glow?: MeshStandardMaterial) { return g.toGroup({ glow, cast: true, receive: true }); }
function cargo(s: Stock, detailed: boolean) { const g = new Geo(); goodsPile(g, s, detailed); return geometry(g); }
/** Work badges float above the yard's tallest part. */
const BADGE_HEIGHT = { logging: 1.95, quarry: 2.05, sand: 1.65, port: 2.0 } as const;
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
  private propeller: Object3D | null = null;
  private boatLamp = new PointLight('#ffd49a', 0, 4, 1.6);
  readonly pickables: Object3D[] = [];
  constructor(scene: Group | import('three').Scene, private glow: MeshStandardMaterial) {
    const at = ISLAND_DESIGN[RESOURCE_ISLAND].at;
    this.group.position.set(at.x, at.y, at.z); this.group.name = 'resource-island';
    scene.add(this.group, this.boat, this.pier);
    this.group.visible = false; this.boat.visible = false; this.pier.visible = false;
    this.group.add(this.detail, this.distant);
    this.boat.name = 'sailboat-mount'; this.boat.userData.resource = 'show';
    const silhouette = farBeach();
    const distant = silhouette.toGroup({ cast: false, receive: false });
    distant.traverse((object) => { object.userData.noAO = true; });
    this.distant.add(distant);
    const port = RESOURCE_PADS.port;
    this.portBuilding.position.set(port.x, port.y, port.z);
    this.portBuilding.rotation.y = JETTY_TURN;
    this.portBuilding.userData.resource = 'show';
    this.group.add(this.portBuilding);
    // Built along local +x (outward from the port), then turned to face the beach island.
    const dock = new Geo();
    plankDeck(dock, new Rand(12), -.2, 2.4, -.7, .7, .08, .2);
    // Cantilevered off the port's rim: stringers run back into the turf and knee braces rise from the rock
    // tier below the rim (about .65 m inside it), so nothing hangs in the air.
    for (const z of [-.5, .5]) {
      dock.box(.5, -.24, z, 3.6, .16, .16, P.wood);
      dock.cyl([-.95, -1.35, z], [1.9, -.12, z], .075, P.wood, 6);
      dock.cyl([-1.05, -1.45, z], [-.7, -1.2, z], .16, P.rock2, 6);
    }
    for (const [x, z] of [[2.28, -.58], [2.28, .58], [.7, -.58]]) mooringPost(dock, x, z, .08, .36);
    for (const x of [1.15, 1.85]) dock.cyl([x, -.16, -.74], [x, .02, -.74], .055, P.rope, 7);
    lantern(dock, 2.05, .5, .08, .65);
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
      this.detail.add(root);
      return [id, root] as const;
    });
    yield;
    const base = new Geo();
    // The bay and the jetty take the seaward rim, so no turf cushions or flowers grow there.
    yield* art.islandSteps(base, beachGrassRadius, 0, 0, 0, 4.8, 226, 'summer', { vines: this.low ? 4 : 12, pillars: 9, stones: this.low ? 4 : 12, keepOut: (_x, z) => z > 1.9, coast: .6 });
    beachSand(base);
    this.mount('base', geometry(base), this.detail);
    yield;
    this.mount('mountain', geometry(beachMountain()), this.detail);
    this.detail.add(beachWater());
    this.terrainReady = true;
    yield;
    const greenery = new Geo();
    yield* beachGreenery(greenery, this.low);
    this.mount('forest', geometry(greenery), this.detail);
    for (const [id, root] of pads) {
      yield;
      const f = g.resourceIsland.facilities[id];
      if (f.level) this.mount(`${id}-${f.level}`, geometry(beachYard(id, f.level), this.glow), root);
      else if (!f.construction) { const plot = new Geo(); stakedPlot(plot); root.add(geometry(plot)); }
      if (f.construction) { const poles = new Geo(); scaffold(poles); root.add(geometry(poles)); }
      const label = badge(f.construction ? '工' : !f.level ? '建' : { logging: '木', quarry: '石', sand: '沙', port: '港' }[id], f.level ? '#78936a' : '#bc8653', .45);
      label.position.set(0, f.level ? BADGE_HEIGHT[id] : f.construction ? 1.8 : .7, id === 'port' || !f.level ? 0 : -.7);
      root.add(label);
      const stock = id === 'port' ? g.freight.depots[PORT_DEPOT]?.stock : g.freight.depots[pointDepot(id)]?.stock;
      if (stockSP(stock ?? {})) {
        // Goods wait at the front of the yard, or beside the jetty for the boat.
        const props = cargo(stock!, !this.low); props.position.set(...(id === 'port' ? [-1.35, -.03, .2] : [.1, -.03, 1.45]) as [number, number, number]);
        this.mount('cargo', props, root, false, stock);
      }
    }
  }
  private rebuildBoat() {
    this.boatRevision++;
    this.boat.traverse((o) => { if (o instanceof Mesh && !o.userData.resourceModel) o.geometry.dispose(); });
    for (const model of this.boatLoaded) dispose(model);
    this.boatLoaded = []; this.boat.clear();
    const level = this.garden!.resourceIsland.facilities.sailboat.level;
    this.mount(`sailboat-${level}`, geometry(sailboatModel(level, this.detailed), this.glow), this.boat);
    this.propeller = null;
    if (level >= 3) { this.propeller = geometry(boatPropeller()); this.propeller.position.set(0, .06, -1.7); this.boat.add(this.propeller); }
    this.boatCargo = new Group(); this.boatCargo.name = 'sailboat-cargo-mount'; this.boatCargo.scale.setScalar(.72); this.boatCargo.position.set(0, .27, level >= 3 ? .02 : -.32); this.boat.add(this.boatCargo);
    this.boatLamp.position.set(-.3, .75, 1.18); this.boat.add(this.boatLamp);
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
    if (water) water.position.y = Math.sin(t * .8) * .006;
    if (!this.boat.visible) return;
    this.boatLamp.intensity = night ? 1.8 : 0;
    const line = g.freight.lines?.[RESOURCE_LINE], v = line?.voyage && g.freight.voyages.find((v) => v.id === line.voyage);
    const boatKey = `${g.resourceIsland.facilities.sailboat.level}:${JSON.stringify(v ? v.cargo : {})}:${detailed}`;
    if (boatKey !== this.boatKey) {
      this.boatKey = boatKey; this.rebuildBoat();
      const stock = v ? v.cargo : {};
      this.mount('cargo', cargo(stock, detailed), this.boatCargo, false, stock);
    }
    const pose = v ? lanePose(SAILBOAT_LANE, v.route.from === PORT_DEPOT, Date.now() + this.clock - v.departedAt, v.arrivesAt - v.departedAt) : mooredPose(SAILBOAT_LANE, line?.leg === 1);
    this.boat.position.copy(pose.position); this.boat.position.y += Math.sin(t * 1.1) * .045;
    // It rides the air like a swell: more of a roll under way than at the jetty.
    this.boat.rotation.set(Math.sin(t * .8) * .012, pose.heading, Math.sin(t * .95) * (pose.moving ? .045 : .02));
    if (this.propeller) this.propeller.rotation.z = pose.moving ? t * 9 : t * .6;
  }
}
