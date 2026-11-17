// BD-227 GLBs replace their independent facility mounts at the current level.
import { Box3, Group, Mesh, MeshStandardMaterial, PointLight, Texture, Vector3, type Object3D } from 'three';
import type { Garden } from '../sim';
import { ISLAND_DESIGN, WORLD_PLAN } from '../islands';
import { VOLCANO, VOLCANO_LINE, MOORING, PORT_ANCHOR, FACILITIES, hasVolcano, producerDepot } from '../volcano-island';
import { loadModel } from '../loading';
import { Geo, P, barrel } from './artisan';
import { badge } from './props';

export const VOLCANO_PADS = { volcano: [-2, -3], mine: [-6, 3], oil: [0, 5], mooring: [6, 2], airship: [8, 6] } as const;
export const PORT_AIR_BERTH = new Vector3(WORLD_PLAN.volcano.dock.x - 1.4, 1.8, WORLD_PLAN.volcano.dock.z - 1.4);
function disposeModel(root: Object3D) {
  root.traverse(o => { if (o instanceof Mesh) {
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
      m.dispose();
    }
  } });
}
export class VolcanoIslandScene {
  readonly group = new Group();
  readonly airship = new Group();
  readonly pickables: Object3D[] = [];
  private detail = new Group();
  private anchor = new Group();
  private anchorKey = '';
  private distant = new Group();
  private shipShape = new Group();
  private shipCargo = new Group();
  private models: Object3D[] = [];
  private shipModels: Object3D[] = [];
  private siteLamps: PointLight[] = [];
  private revision = 0;
  private shipRevision = 0;
  private visited = false;
  private key = '';
  private shipKey = '';
  private garden?: Garden;
  private clock = 0;
  private heat = new MeshStandardMaterial({ color: '#d28a57', emissive: '#b65c29', emissiveIntensity: .7, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  private lamp = new PointLight('#ffae68', 0, 6, 1.8);
  constructor(scene: Group | import('three').Scene, private glow: MeshStandardMaterial) {
    const at = ISLAND_DESIGN[VOLCANO].at;
    this.group.position.set(at.x, at.y, at.z); this.group.name = 'volcano-island'; this.group.userData.volcano = 'show';
    this.airship.name = 'lava-airship'; this.airship.userData.volcano = 'show';
    this.group.add(this.detail, this.distant); this.airship.add(this.shipShape, this.shipCargo, this.lamp);
    scene.add(this.group, this.airship, this.anchor);
    this.anchor.position.set(WORLD_PLAN.volcano.dock.x, .45, WORLD_PLAN.volcano.dock.z); this.anchor.userData.volcano = 'show'; this.group.visible = false; this.airship.visible = false;
    const g = new Geo();
    g.ell(0, -4, 0, 10.8, 5.7, 11.8, '#8a7776', 10, 4);
    g.ell(0, -.1, 0, 10.7, .35, 11.7, '#746c70', 12, 3);
    g.ell(-2, 2, -3, 4, 4, 3.8, '#8f7270', 9, 4);
    g.ell(-2, 5, -3, 1.7, .25, 1.5, '#de8658', 9, 3);
    this.distant.add(g.toGroup({ glow, cast: false, receive: false }));
  }
  sync(g: Garden, now: number) {
    this.garden = g; this.clock = now - Date.now();
    this.group.visible = hasVolcano(g) || g.expansion.site?.project === VOLCANO;
    this.airship.visible = hasVolcano(g) && !!g.volcanoIsland.facilities.airship.level;
    this.anchor.visible = !!g.volcanoIsland.facilities.anchor.level;
    const anchorKey = `${g.volcanoIsland.facilities.anchor.level}`;
    if (anchorKey !== this.anchorKey) {
      this.anchorKey = anchorKey; this.anchor.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); this.anchor.clear();
      const level = g.volcanoIsland.facilities.anchor.level;
      if (level) {
        const geo = new Geo(); geo.box(0, 0, 0, 3.2, .2, 3, P.woodmid);
        for (const x of [-1.2, 1.2]) { geo.box(x, .2, -.8, .18, 1.4, .18, P.wood); geo.cyl([x, -1.1, .3], [x, -.1, -1.5], .12, P.stone2, 7); }
        geo.box(0, 1.6, -.8, 2.6, .18, .18, P.woodlight);
        for (let k = 0; k < level; k++) barrel(geo, -.8 + k * .65, .1, .65, .55);
        this.anchor.add(geo.toGroup({ glow: this.glow, cast: true }));
        const sign = badge('锚', '#aa795d', .6); sign.position.y = 2.1; this.anchor.add(sign);
      }
    }
    this.pickables.splice(0, this.pickables.length, ...(this.group.visible ? [this.group] : []), ...(this.airship.visible ? [this.airship] : []), ...(this.anchor.visible ? [this.anchor] : []));
  }
  private clear(root: Group, ship = false) {
    root.traverse(o => {
      if (o instanceof Mesh && !o.userData.volcanoModel) o.geometry.dispose();
      // Badge textures/materials belong to props.ts's shared cache.
    });
    for (const o of ship ? this.shipModels : this.models) disposeModel(o);
    if (ship) { this.shipModels = []; this.shipRevision++; } else { this.models = []; this.siteLamps = []; this.revision++; }
    root.clear();
  }
  private mount(file: string, parent: Group, low: boolean, width: number, ship = false, terrain = false) {
    const rev = ship ? this.shipRevision : this.revision;
    void loadModel(`${import.meta.env.BASE_URL}models/island/${file}${low ? '.lod' : ''}.glb`).then(({ scene }) => {
      if (rev !== (ship ? this.shipRevision : this.revision)) { disposeModel(scene); return; }
      const box = new Box3().setFromObject(scene), size = box.getSize(new Vector3());
      const scale = width / Math.max(size.x, size.z);
      scene.scale.setScalar(scale);
      // The supplied base origin is its bottom, not its usable deck. Calibrated deck offset is
      // separate from the building origins; source geometry and proportions stay untouched.
      scene.position.y = terrain ? -16.3 * scale : -box.min.y * scale;
      scene.traverse(o => { o.userData.volcanoModel = true; if (o instanceof Mesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (!o.geometry.getAttribute('normal')) o.geometry.computeVertexNormals();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof MeshStandardMaterial) { m.flatShading = true; m.needsUpdate = true; }
      } });
      for (const child of parent.children) child.visible = false;
      parent.add(scene); (ship ? this.shipModels : this.models).push(scene);
    }).catch(() => { /* Independent procedural fallback keeps the region and its actions usable. */ });
  }
  private build(low: boolean) {
    this.clear(this.detail); this.siteLamps = [];
    const base = this.distant.children[0].clone();
    // The distant geometry is shared with its own permanent silhouette.
    base.traverse(o => { o.userData.volcanoModel = true; });
    const baseMount = new Group(); baseMount.add(base); this.detail.add(baseMount);
    this.mount('island_base', baseMount, low, 24, false, true);
    const terrain = new Group(); terrain.position.set(-2, -4.7, -3);
    const mountain = new Geo(); mountain.ell(0, 2, 0, 3.8, 3.6, 3.5, '#8f7270', 9, 4); terrain.add(mountain.toGroup({ glow: this.glow, cast: true })); this.detail.add(terrain);
    this.mount('volcano', terrain, low, 10);
    const lava = new Geo(); lava.ell(-2, 3.1, -3, 1.1, .08, .8, '#d28a57', 9, 3);
    const core = lava.toGroup({ cast: false }); core.name = 'volcano-heat-core';
    core.traverse(o => { if (o instanceof Mesh) o.material = this.heat; }); this.detail.add(core);
    const g = this.garden!;
    for (const id of ['mine', 'oil', 'mooring'] as const) {
      const f = g.volcanoIsland.facilities[id], pad = VOLCANO_PADS[id], root = new Group();
      root.position.set(pad[0], id === 'oil' ? .38 : -.15, pad[1]); root.name = `volcano-${id}-mount`; this.detail.add(root);
      const geo = new Geo(); geo.box(0, -.05, 0, id === 'mine' ? 3.2 : 4.1, .15, 3.5, '#9e9290');
      if (id === 'oil') {
        const foundation = new Geo(); foundation.box(0, -.2, 0, 3.8, .45, 3.5, '#95898a'); root.add(foundation.toGroup({ cast: true, receive: true }));
      }
      const shape = new Group(); root.add(shape);
      if (f.level) {
        if (id === 'mine') {
          for (const x of [-1, 1]) geo.box(x, 0, 0, .18, 1.8, .18, P.wood);
          geo.box(0, 1.8, 0, 2.6, .2, 2.1, '#ab775d');
          for (let k = 0; k < f.level; k++) { geo.ell(-.8 + k * .7, .3, .8, .4, .35, .4, '#ae9291', 7, 3); geo.box(1.3, .5 + k * .35, -.7, .16, 1, .16, P.tin2); }
        } else { geo.box(0, .6, 0, 1.8, 1.2, 1.5, '#8e7165'); barrel(geo, 1, .05, 1, .7); }
      }
      shape.add(geo.toGroup({ glow: this.glow, cast: true, receive: true }));
      if (f.level) {
        const file = id === 'mine' ? `mine_lv${f.level}` : id === 'oil' ? `oil_rig_v${f.level}` : `mooring_lv${f.level}`;
        this.mount(file, shape, low, id === 'mine' ? 3.2 : id === 'oil' ? 3.8 : 4.2);
      }
      if (f.level) {
        const drive = new Group(), tool = new Geo(); drive.name = id === 'mine' ? 'mine-tool' : id === 'oil' ? 'pump-drive' : 'mooring-winch';
        drive.position.set(id === 'mine' ? 1.2 : -1.2, 1.15, 1); tool.box(0, 0, 0, .6, .12, .14, P.tin2); tool.cyl([0, -.35, 0], [0, .2, 0], .04, P.wood, 6);
        // The supplied mine includes its own tools; hide the procedural indicator
        // with the fallback only after the GLB has loaded successfully.
        drive.add(tool.toGroup({ cast: true })); (id === 'mine' ? shape : root).add(drive);
        const lamp = new PointLight('#ffd09b', 0, 5, 1.7); lamp.position.set(0, 2.2, 1.5); root.add(lamp); this.siteLamps.push(lamp);
      }
      const marker = badge(f.construction ? '工' : !f.level ? '建' : id === 'mine' ? '矿' : id === 'oil' ? '油' : '港', '#aa795d', .65);
      marker.position.set(0, 3.6, 0); marker.userData.volcanoBadge = true; root.add(marker);
      if (id === 'oil' && (g.freight.depots[producerDepot('oil')]?.stock.crude ?? 0) > 0 || id === 'mooring' && (g.freight.depots[MOORING]?.stock.crude ?? 0) > 0) {
        const props = new Group(); props.position.set(-1, .15, 2.2); root.add(props);
        const fallback = new Geo(); barrel(fallback, 0, 0, 0, .7); props.add(fallback.toGroup({ cast: true }));
        this.mount('barrel_props', props, low, 1.4);
      }
    }
  }
  update(t: number, camera: Vector3, target: Vector3, low: boolean, night: boolean) {
    const g = this.garden; if (!g) return;
    const anchorNear = target.distanceTo(this.anchor.position) < 18 || camera.distanceTo(this.anchor.position) < 25;
    this.anchor.visible = !!g.volcanoIsland.facilities.anchor.level && anchorNear;
    const near = this.group.visible && (target.distanceTo(this.group.position) < 26 || camera.distanceTo(this.group.position) < 40);
    const key = this.group.visible ? JSON.stringify([near, low, FACILITIES.map(id => [g.volcanoIsland.facilities[id].level, g.volcanoIsland.facilities[id].construction?.target]),
      !!g.freight.depots[producerDepot('oil')]?.stock.crude, !!g.freight.depots[MOORING]?.stock.crude]) : '';
    if (key !== this.key) { this.key = key; if (near) this.build(low); else this.clear(this.detail); }
    this.detail.visible = near;
    // Keep the large proxy out of the manor composition while retaining it around the transport routes.
    this.distant.visible = !near && (target.distanceTo(this.group.position) < 44 || camera.distanceTo(this.group.position) < 52);
    if (near) this.visited = true;
    const shipNear = this.visited && this.airship.visible && (near || target.distanceTo(this.airship.position) < 16);
    const shipKey = `${this.airship.visible}:${shipNear}:${low}:${g.volcanoIsland.facilities.airship.level}`;
    if (shipKey !== this.shipKey) {
      this.shipKey = shipKey; this.clear(this.shipShape, true);
      const oldExhaust = this.airship.getObjectByName('airship-exhaust');
      oldExhaust?.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); oldExhaust?.removeFromParent();
      if (this.airship.visible) {
        const geo = new Geo(); geo.ell(0, 1.4, 0, .9, 1, 2.5, '#b67f59', 9, 4); geo.box(0, .25, 0, 1, .45, 2.2, P.tin2);
        const jets = new Geo(); for (const x of [-.8, .8]) jets.ell(x, -.05, -1.4, .12, .3, .12, '#d28a57', 7, 3);
        const exhaust = jets.toGroup({ cast: false }); exhaust.name = 'airship-exhaust'; exhaust.traverse(o => { if (o instanceof Mesh) o.material = this.heat; });
        this.airship.add(exhaust);
        const fallback = geo.toGroup({ glow: this.glow, cast: true }); this.shipShape.add(fallback);
        if (shipNear) this.mount(`airship_lv${g.volcanoIsland.facilities.airship.level}`, this.shipShape, low, 5.2, true);
      }
    }
    for (const lamp of this.siteLamps) lamp.intensity = night ? 1.8 : 0;
    const tool = this.detail.getObjectByName('mine-tool'), drive = this.detail.getObjectByName('pump-drive');
    if (tool) tool.rotation.z = Math.sin(t * 1.7) * .35;
    if (drive) drive.rotation.x = Math.sin(t * 1.1) * .2;
    if (!this.airship.visible) return;
    const line = g.freight.lines?.[VOLCANO_LINE], v = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const pad = VOLCANO_PADS.airship, island = this.group.position.clone().add(new Vector3(pad[0], 1.5, pad[1]));
    if (v) {
      const k = Math.max(0, Math.min(1, (Date.now() + this.clock - v.departedAt) / (v.arrivesAt - v.departedAt)));
      const from = v.route.from === MOORING ? island : PORT_AIR_BERTH, to = v.route.to === PORT_ANCHOR ? PORT_AIR_BERTH : island;
      this.airship.position.lerpVectors(from, to, k); this.airship.position.y += Math.sin(k * Math.PI) * 5;
      this.airship.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    } else this.airship.position.copy(line?.leg === 1 ? PORT_AIR_BERTH : island);
    this.airship.position.y += Math.sin(t * 1.3) * .1;
    this.lamp.position.set(0, 1, 0); this.lamp.intensity = night ? 2 : .35;
    const cargoKey = JSON.stringify(v ? v.cargo : {});
    if (this.shipCargo.userData.key !== cargoKey) {
      this.shipCargo.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); this.shipCargo.clear(); this.shipCargo.userData.key = cargoKey;
      if (v && Object.values(v.cargo).some(n => n! > 0)) { const geo = new Geo(); barrel(geo, 0, -.2, .7, .65); this.shipCargo.add(geo.toGroup({ cast: true })); }
    }
    const exhaust = this.airship.getObjectByName('airship-exhaust');
    if (exhaust) exhaust.scale.y = .8 + Math.sin(t * 8) * .2;
    // Source GLBs contain no articulated pump rig; a separate drive indicator carries motion.

  }
}
