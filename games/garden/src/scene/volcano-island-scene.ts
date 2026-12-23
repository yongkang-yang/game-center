import { VOLCANO_PADS } from '../island-placement';
// BD-227 GLBs replace their independent facility mounts at the current level.
import { Box3, Group, Mesh, MeshStandardMaterial, PointLight, Texture, Vector3, type Object3D } from 'three';
import type { Garden } from '../sim';
import { ISLAND_DESIGN } from '../islands';
import { VOLCANO, VOLCANO_LINE, MOORING, FACILITIES, hasVolcano, producerDepot } from '../volcano-island';
import { loadModel } from '../loading';
import { Geo, Rand, barrel, range } from './artisan';
import { farVolcano } from './far-isles';
import { goodsPile, scaffold, stakedPlot } from './yard-kit';
import { airshipModel } from './airship-model';
import { volcanoYard } from './volcano-yards';
import { mooringMast } from './port-docks';
import { AIRSHIP_LANE, AIRSHIP_OUT, AIRSHIP_QUAY, lanePose, mooredPose } from '../vehicle-lanes';
import { badge } from './props';

export { VOLCANO_PADS } from '../island-placement';
function disposeModel(root: Object3D) {
  root.traverse(o => { if (o instanceof Mesh) {
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
      m.dispose();
    }
  } });
}
/** The oil works stand on a footing of basalt blocks, broken along its edge, instead of one slab. */
function basaltFooting(g: Geo) {
  const r = new Rand(227), tones = ['#6d5c62', '#7a686c', '#5f5058'];
  g.box(0, -.2, 0, 3.6, .44, 3.3, '#8d7f80');
  for (const s of [-1, 1]) for (const [n, w, d, side] of [[7, 3.9, 1.66, 0], [6, 3.4, 1.82, 1]] as const) for (const k of range(n)) for (const c of range(2)) {
    const t = ((k + .5 + c * .3) / n - .5) * w * .97, off = s * (d + r.uniform(-.03, .06)), len = w / n * .95, h = r.uniform(.2, .235);
    if (side) g.box(off, -.22 + c * .235, t, .26, h, len, r.choice(tones)); else g.box(t, -.22 + c * .235, off, len, h, .26, r.choice(tones));
  }
}
export class VolcanoIslandScene {
  readonly group = new Group();
  readonly airship = new Group();
  readonly pickables: Object3D[] = [];
  private detail = new Group();
  private anchor = new Group();
  private anchorKey = '';
  private fallbackTerrain: Group;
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
    this.group.add(this.detail); this.airship.add(this.shipShape, this.shipCargo, this.lamp);
    scene.add(this.group, this.airship, this.anchor);
    this.anchor.position.copy(AIRSHIP_QUAY); this.anchor.userData.volcano = 'show'; this.group.visible = false; this.airship.visible = false;
    this.fallbackTerrain = farVolcano().toGroup({ glow, cast: false, receive: false });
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
        this.anchor.add(mooringMast(level).toGroup({ glow: this.glow, cast: true, receive: true }));
        const sign = badge('锚', '#aa795d', .6); sign.position.set(AIRSHIP_OUT.x * .5, 3.35, AIRSHIP_OUT.z * .5); this.anchor.add(sign);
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
    const base = this.fallbackTerrain.clone();
    // Keep the shared fallback geometry intact when unmounting the regional models.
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
      if (!f.level) { const plot = new Geo(); (f.construction ? scaffold : stakedPlot)(plot); const mark = plot.toGroup({ cast: true }); mark.scale.setScalar(1.7); mark.position.y = id === 'oil' ? .3 : .1; root.add(mark); }
      if (id === 'oil' && f.level) {
        const foundation = new Geo(); basaltFooting(foundation); root.add(foundation.toGroup({ cast: true, receive: true }));
      }
      const shape = new Group(); root.add(shape);
      if (f.level) { const yard = volcanoYard(id, f.level).toGroup({ glow: this.glow, cast: true, receive: true }); yard.position.y = id === 'oil' ? .27 : .12; shape.add(yard); }
      if (f.level) {
        const file = id === 'mine' ? `mine_lv${f.level}` : id === 'oil' ? `oil_rig_v${f.level}` : `mooring_lv${f.level}`;
        this.mount(file, shape, low, id === 'mine' ? 3.2 : id === 'oil' ? 3.8 : 4.2);
      }
      if (f.level) {
        const lamp = new PointLight('#ffd09b', 0, 5, 1.7); lamp.position.set(0, 2.2, 1.5); root.add(lamp); this.siteLamps.push(lamp);
      }
      const marker = badge(f.construction ? '工' : !f.level ? '建' : id === 'mine' ? '矿' : id === 'oil' ? '油' : '港', '#aa795d', .65);
      marker.position.set(0, f.level ? 3.6 : f.construction ? 3 : 1.6, 0); marker.userData.volcanoBadge = true; root.add(marker);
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
    const targetDistance = target.distanceTo(this.group.position), cameraDistance = camera.distanceTo(this.group.position);
    const near = this.group.visible && (targetDistance < 26 || cameraDistance < 40);
    const regional = this.group.visible && (targetDistance < 44 || cameraDistance < 52);
    const terrainLow = low || !near;
    const key = regional ? JSON.stringify([terrainLow, FACILITIES.map(id => [g.volcanoIsland.facilities[id].level, g.volcanoIsland.facilities[id].construction?.target]),
      !!g.freight.depots[producerDepot('oil')]?.stock.crude, !!g.freight.depots[MOORING]?.stock.crude]) : '';
    if (key !== this.key) { this.key = key; if (key) this.build(terrainLow); else this.clear(this.detail); }
    if (near) this.visited = true;
    const shipNear = this.visited && this.airship.visible && (near || target.distanceTo(this.airship.position) < 16);
    const shipKey = `${this.airship.visible}:${shipNear}:${low}:${g.volcanoIsland.facilities.airship.level}`;
    if (shipKey !== this.shipKey) {
      this.shipKey = shipKey; this.clear(this.shipShape, true);
      if (this.airship.visible) {
        // the detailed ship has engines and burners of its own
        this.shipShape.add(airshipModel(g.volcanoIsland.facilities.airship.level).toGroup({ glow: this.glow, cast: true }));
        if (shipNear) this.mount(`airship_lv${g.volcanoIsland.facilities.airship.level}`, this.shipShape, low, 5.2, true);
      }
    }
    for (const lamp of this.siteLamps) { lamp.visible = near; lamp.intensity = night ? 1.8 : 0; }
    if (!this.airship.visible) return;
    const line = g.freight.lines?.[VOLCANO_LINE], v = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const pose = v ? lanePose(AIRSHIP_LANE, v.route.from === MOORING, Date.now() + this.clock - v.departedAt, v.arrivesAt - v.departedAt) : mooredPose(AIRSHIP_LANE, line?.leg === 1);
    this.airship.position.copy(pose.position); this.airship.position.y += Math.sin(t * .9) * .07;
    this.airship.rotation.set(Math.sin(t * .6) * .012, pose.heading, Math.sin(t * .75) * .018);
    this.lamp.position.set(0, 1, 0); this.lamp.intensity = night ? 2 : .35;
    const cargoKey = JSON.stringify(v ? v.cargo : {});
    if (this.shipCargo.userData.key !== cargoKey) {
      this.shipCargo.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); this.shipCargo.clear(); this.shipCargo.userData.key = cargoKey;
      if (v && Object.values(v.cargo).some(n => n! > 0)) { const geo = new Geo(); goodsPile(geo, v.cargo, true); const load = geo.toGroup({ cast: true }); load.scale.setScalar(.6); load.position.set(0, .12, .2); this.shipCargo.add(load); }
    }
      }
}
