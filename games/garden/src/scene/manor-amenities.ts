import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight } from 'three';
import { AMENITIES, builtAmenities, type Amenity } from '../manor-amenities';
import type { Garden } from '../sim';
import { Geo, GLOW_MAT, P, lantern } from './artisan';
import { disposeManorMesh, loadManorModel, mountManorModel } from './manor-model';

function placeholder(kind: Amenity) {
  const geo = new Geo();
  if (kind === 'fountain') {
    geo.cyl([0, 0, 0], [0, .24, 0], .62, P.stone, 12, .59);
    geo.cyl([0, .22, 0], [0, .29, 0], .60, P.stone2, 12);
    geo.cyl([0, .29, 0], [0, .72, 0], .15, P.rock2, 8, .1);
    geo.cyl([0, .68, 0], [0, .76, 0], .22, P.stone, 12, .31);
    geo.cyl([0, .74, 0], [0, .98, 0], .09, P.rock2, 8);
    geo.cyl([0, .96, 0], [0, 1.055, 0], .08, P.stone2, 10, .17);
  } else if (kind === 'woodshop') {
    geo.box(0, 0, 0, 1.92, .16, 1.62, P.stone);
    geo.box(0, .16, -.08, 1.75, 1.15, 1.42, P.walls);
    geo.quad([-1.05, 1.30, -.99], [1.05, 1.30, -.99], [1.05, 1.84, -.08], [-1.05, 1.84, -.08], P.roof2);
    geo.quad([-1.05, 1.84, -.08], [1.05, 1.84, -.08], [1.05, 1.30, .84], [-1.05, 1.30, .84], P.roof);
    for (const x of [-.88, .88]) geo.tri([x, 1.24, -.78], [x, 1.24, .63], [x, 1.81, -.08], P.woodmid);
    geo.box(0, .16, .647, .51, .88, .045, P.wooddark);
    geo.box(.58, .67, .65, .35, .32, .05, P.shutter2);
    geo.box(-.63, .30, .74, .44, .10, .40, P.woodmid);
  } else {
    geo.cyl([0, 0, 0], [0, .20, 0], .91, P.stone, 10);
    geo.cyl([0, .20, 0], [0, 1.09, 0], .76, P.walls, 10);
    geo.ell(0, 1.11, 0, .86, .65, .86, P.tin, 12, 5);
    geo.box(0, .19, .722, .40, .79, .055, P.wooddark);
    geo.cyl([0, 1.69, 0], [0, 1.84, 0], .055, P.woodmid, 6);
  }
  return geo.toGroup({ receive: true });
}

export class ManorAmenities {
  readonly group = new Group();
  private active = new Map<Amenity, Group>();
  private lowDetail = false;
  private water: Mesh[] = [];
  private running = true;

  constructor(private glow = GLOW_MAT) {}

  setNight(night: boolean) {
    for (const root of this.active.values()) {
      const light = root.getObjectByName('amenity-light') as PointLight | undefined;
      if (light) light.intensity = night ? 1.4 : 0;
    }
  }

  get fountainRunning() { return this.running; }
  toggleFountain() {
    this.running = !this.running;
    for (const water of this.water) water.visible = this.running;
  }

  sync(g: Garden, low: boolean) {
    const built = builtAmenities(g);
    const detailChanged = low !== this.lowDetail;
    this.lowDetail = low;
    for (const kind of Object.keys(AMENITIES) as Amenity[]) {
      const active = this.active.get(kind);
      const present = built.includes(kind);
      if (active && (!present || detailChanged)) {
        if (kind === 'fountain') this.clearWater();
        active.removeFromParent();
        active.traverse(disposeManorMesh);
        this.active.delete(kind);
      }
      if (!present || this.active.has(kind)) continue;
      const a = AMENITIES[kind], root = new Group(), anchor = new Group();
      root.position.set(a.x, 0, a.z);
      root.userData.amenity = kind;
      const slot = `manor-${kind}` as const;
      anchor.name = slot;
      anchor.add(placeholder(kind));
      root.add(anchor);
      if (kind === 'fountain' || kind === 'woodshop') {
        const [x, z, scale] = kind === 'fountain' ? [-.90, .37, .77] : [1.11, .85, .99];
        const geo = new Geo();
        lantern(geo, x, z, 0, scale);
        const light = new PointLight('#ffcd8b', 0, 3, 1.6);
        light.name = 'amenity-light';
        light.position.set(x, scale - .20, z);
        root.add(geo.toGroup({ glow: this.glow, receive: true }), light);
      }
      if (kind === 'fountain') this.addWater(root, false);
      this.active.set(kind, root);
      this.group.add(root);
      void loadManorModel(slot, low).then(model => {
        if (!model) return;
        if (this.active.get(kind) !== root) { model.scene.traverse(disposeManorMesh); return; }
        mountManorModel(anchor, model.scene);
        if (kind === 'fountain') {
          this.clearWater();
          this.addWater(root, true);
        }
      });
    }
  }

  private clearWater() {
    if (!this.water.length) return;
    for (const water of this.water) {
      water.removeFromParent();
      water.geometry.dispose();
    }
    (this.water[0].material as MeshStandardMaterial).dispose();
    this.water = [];
  }

  private addWater(root: Group, imported: boolean) {
    const material = new MeshStandardMaterial({ color: '#8acbdc', transparent: true, opacity: .73, roughness: .18 });
    const levels = imported ? [[.24, .49, .018], [.72, .27, .018], [1.03, .14, .018], [1.17, .014, .28]]
      : [[.30, .52, .02], [.77, .27, .02], [1.06, .14, .02], [1.17, .014, .22]];
    for (const [y, radius, height] of levels) {
      const water = new Mesh(new CylinderGeometry(radius, radius, height, 12), material);
      water.name = 'fountain-water';
      water.position.y = y;
      water.visible = this.running;
      root.add(water);
      this.water.push(water);
    }
  }
}
