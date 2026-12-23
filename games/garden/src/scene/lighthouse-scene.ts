import { AdditiveBlending, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, SphereGeometry } from 'three';
import { loadModel, loadProgress } from '../loading';
import { lighthouseStatus, type Lighthouse } from '../lighthouse';
import { Geo, P, GLOW_MAT } from './artisan';
import { addPanes } from './night-windows';
import { keeperHut } from './scenery';

/** Tower and keeper's cottage: the island and tree continue to belong to World.buildDistant(). */
export class LighthouseScene {
  readonly group = new Group();
  readonly lighthouseLamp = new Mesh(new SphereGeometry(.28, 8, 6), new MeshBasicMaterial({ color: P.window2, fog: false }));
  private fallback: Group;
  private tower?: Group;
  private keeper = new Group();
  private keeperFallback: Group;
  private keeperLod?: Group;
  private keeperFull?: Group;
  private keeperLight = new PointLight('#ffd08a', 0, 4.5, 1.6);
  private tank = new Group();
  private lenses = new Group();
  private beam = new Mesh(new ConeGeometry(2, 1, 12, 1, true).translate(0, -.5, 0).rotateX(Math.PI / 2),
    // warm, additive and outside the fog so it never reads as a grey cone
    new MeshBasicMaterial({ color: '#ffd896', transparent: true, opacity: .055, side: DoubleSide, depthWrite: false, blending: AdditiveBlending, fog: false, toneMapped: false }));
  private key = '';
  private state?: Lighthouse;
  private offset = 0;
  private detailed = false;
  private highRequested = false;
  private lod?: Group;
  private modelLampMaterials = new Set<MeshStandardMaterial>();
  private propMaterials: { material: MeshStandardMaterial; part: 'tank' | 'lens' }[] = [];
  constructor() {
    this.group.position.set(-33, -3, -30.5);
    this.group.userData.lighthouse = true;
    this.beam.raycast = () => {}; // a translucent beam must never intercept a garden click
    const g = new Geo();
    g.cyl([0, 0, 0], [0, 4.3, 0], .85, P.walls2, 8, .55);
    for (const y of [1.2, 3]) g.cyl([0, y, 0], [0, y + .45, 0], .72, P.roof3, 8, .66);
    g.cone(0, 4.8, 0, .8, .9, P.roof2, 8);
    this.fallback = g.toGroup({ cast: false, receive: false });
    this.lighthouseLamp.position.set(0, 4.55, 0);
    this.beam.position.copy(this.lighthouseLamp.position);
    // Keeper's cottage at world (-35.4, -3, -29.2), using the guest cottage model with procedural fallback.
    this.keeper.name = 'lighthouse-keeper-cottage';
    this.keeper.position.set(-2.4, 0, 1.3);
    this.keeper.rotation.y = .42;
    const kg = new Geo();
    keeperHut(kg, 0, 0, 0, .55);
    this.keeperFallback = kg.toGroup({ cast: false, receive: false });
    this.keeperLight.position.set(0, .9, 1.15);
    this.keeper.add(this.keeperFallback, this.keeperLight);
    this.group.add(this.fallback, this.keeper, this.lighthouseLamp, this.tank, this.lenses, this.beam);
    // Never add the distant tower or keeper's cottage to startup's required model set.
    void loadProgress.when('scene').then(async () => {
      try {
        const gltf = await loadModel(`${import.meta.env.BASE_URL}models/lighthouse/lighthouse-lod.glb`);
        this.lod = gltf.scene; this.prepareTower(gltf.scene); this.group.add(gltf.scene);
        this.showTower();
        this.anchor(gltf.scene);
      } catch { /* Keep the existing silhouette if download/decode fails. */ }
      try {
        const gltf = await loadModel(`${import.meta.env.BASE_URL}models/manor/cottage-guest.lod.glb`);
        this.keeperLod = this.prepareKeeper(gltf.scene);
        this.keeper.add(this.keeperLod);
        this.showTower();
      } catch { /* Keep the fallback keeper hut if download/decode fails. */ }
    });
  }
  /** Window glass of the tower and the keeper's cottage. */
  private windows = GLOW_MAT.clone();
  private prepareKeeper(scene: Group) {
    const model = scene.clone(true);
    model.scale.setScalar(.96);
    model.traverse(o => {
      o.userData.lighthouse = true;
      if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    addPanes(model, 'cottage-guest', this.windows).traverse(o => { o.userData.lighthouse = true; });
    return model;
  }
  private prepareTower(model: Group) {
    addPanes(model, 'lighthouse', this.windows);
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const prepare = (material: MeshStandardMaterial) => {
        if (material.name !== 'lighthouse-lantern-colour') return material;
        const lamp = material.clone();
        lamp.emissive.set(P.window2); lamp.emissiveIntensity = 0;
        this.modelLampMaterials.add(lamp);
        return lamp;
      };
      o.material = Array.isArray(o.material) ? o.material.map(prepare) : prepare(o.material);
    });
  }
  private showTower() {
    const full = !!this.tower && this.detailed;
    if (this.tower) this.tower.visible = full;
    if (this.lod) this.lod.visible = !full;
    this.fallback.visible = !full && !this.lod;
    const fullKeeper = !!this.keeperFull && this.detailed;
    if (this.keeperFull) this.keeperFull.visible = fullKeeper;
    if (this.keeperLod) this.keeperLod.visible = !fullKeeper;
    this.keeperFallback.visible = !fullKeeper && !this.keeperLod;
  }
  private anchor(model: Group) {
    const marker = model.getObjectByName('lighthouse-lamp-anchor');
    if (marker) { model.updateMatrixWorld(true); marker.getWorldPosition(this.lighthouseLamp.position); this.group.worldToLocal(this.lighthouseLamp.position); }
    this.beam.position.copy(this.lighthouseLamp.position);
    this.lenses.position.copy(this.lighthouseLamp.position);
  }
  setDetailed(on: boolean) {
    this.detailed = on;
    this.showTower();
    if (!on || this.highRequested) return;
    this.highRequested = true;
    void loadModel(`${import.meta.env.BASE_URL}models/lighthouse/lighthouse.glb`).then((gltf) => {
      this.tower = gltf.scene; this.prepareTower(gltf.scene); this.group.add(gltf.scene);
      this.showTower(); this.anchor(gltf.scene);
    }).catch(() => { /* LOD or procedural silhouette stays available. */ });
    void loadModel(`${import.meta.env.BASE_URL}models/manor/cottage-guest.glb`).then((gltf) => {
      this.keeperFull = this.prepareKeeper(gltf.scene);
      this.keeper.add(this.keeperFull);
      this.showTower();
    }).catch(() => { /* LOD or fallback keeper hut stays available. */ });
  }
  sync(l: Lighthouse, now: number) {
    this.state = l; this.offset = now - Date.now();
    const key = `${l.tank}:${l.power}`;
    if (key === this.key) return;
    this.key = key;
    for (const { material } of this.propMaterials) material.dispose();
    this.propMaterials = [];
    const clear = (group: Group) => { for (const c of [...group.children]) { group.remove(c); c.traverse((o) => { const m = o as Mesh; m.geometry?.dispose(); }); } };
    clear(this.tank); clear(this.lenses);
    const tank = new Geo(), height = .75 + .2 * l.tank;
    tank.box(1.75, .02, .5, 1.4, .2, 1.25, P.stone);
    tank.cyl([1.75, .22, .5], [1.75, .22 + height, .5], .58, P.tin2, 10);
    for (const y of [.3, height]) tank.cyl([1.75, y, .5], [1.75, y + .07, .5], .6, P.metal2, 10);
    tank.cyl([1.75, height + .22, .5], [1.75, height + .35, .5], .16, P.roof3, 8);
    tank.cyl([1.2, .38, .5], [.85, .38, .5], .065, P.metal, 6);
    tank.cyl([.85, .38, .5], [.85, .1, .5], .065, P.metal, 6);
    this.tank.add(tank.toGroup({ cast: false, receive: false }));
    const lens = new Geo();
    for (let k = 0; k < l.power; k++) lens.cyl([0, -.2 + k * .14, 0], [0, -.15 + k * .14, 0], .42 + l.power * .05, P.gold, 12);
    this.lenses.add(lens.toGroup({ cast: false, receive: false }));
    this.lenses.position.copy(this.lighthouseLamp.position);
    // A little local colour remains readable in the distant island's night lighting. Clone only these
    // prop materials; never brighten the shared artisan palette or the island/cottage/tree materials.
    for (const [group, part] of [[this.tank, 'tank'], [this.lenses, 'lens']] as const) group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const material = (o.material as MeshStandardMaterial).clone();
      material.emissive.set(part === 'tank' ? P.tin2 : P.gold);
      material.emissiveIntensity = 0;
      o.material = material;
      this.propMaterials.push({ material, part });
    });
  }
  update(t: number, night: boolean, badWeather: boolean) {
    const s = this.state && lighthouseStatus(this.state, Date.now() + this.offset);
    const visible = !!s?.lit && (night || badWeather);
    this.lighthouseLamp.visible = visible; this.beam.visible = visible;
    const weak = s && s.fuel < 6 ? .25 : 1;
    for (const material of this.modelLampMaterials) material.emissiveIntensity = visible ? weak * (.9 + .1 * Math.sin(t * 2)) : 0;
    (this.lighthouseLamp.material as MeshBasicMaterial).color.set(P.window2).multiplyScalar((.6 + .4 * Math.max(0, Math.sin(t * 2))) * weak);
    for (const { material, part } of this.propMaterials) material.emissiveIntensity = night ? part === 'tank' ? .055 : visible ? .12 * weak : .035 : 0;
    this.beam.scale.set(1 + (this.state?.power ?? 1) * .3, 1, s?.range ?? 45);
    this.beam.rotation.y = t * .32;
    (this.beam.material as MeshBasicMaterial).opacity = .045 * weak;
    this.keeperLight.intensity = night ? 1.4 : 0;
    this.windows.emissiveIntensity = night ? 1.1 : .2;
  }
}
