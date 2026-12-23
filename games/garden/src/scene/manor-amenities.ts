import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight } from 'three';
import { AMENITIES, amenityPlot, builtAmenities, type Amenity } from '../manor-amenities';
import type { Garden } from '../sim';
import { Geo, GLOW_MAT, P, Rand, lantern, lanternGlowY } from './artisan';
import { climber } from './manor-landscape';
import { flowerClump, leafyBush, paveRings, pottedPlant, topiary } from './planting';
import { disposeManorMesh, loadManorModel, mountManorModel } from './manor-model';
import { addPanes } from './night-windows';

function placeholder(kind: Amenity) {
  const geo = new Geo();
  if (kind === 'fountain') {
    geo.cyl([0, 0, 0], [0, .24, 0], .62, P.stone, 12, .59);
    geo.cyl([0, .22, 0], [0, .29, 0], .60, P.stone2, 12);
    geo.cyl([0, .29, 0], [0, .72, 0], .15, P.rock2, 8, .1);
    geo.cyl([0, .68, 0], [0, .76, 0], .22, P.stone, 12, .31);
    geo.cyl([0, .74, 0], [0, .98, 0], .09, P.rock2, 8);
    geo.cyl([0, .96, 0], [0, 1.055, 0], .08, P.stone2, 10, .17);
  } else if (kind === 'observatory') {
    geo.cyl([0, 0, 0], [0, 1.0, 0], 1.5, P.walls, 14);
    geo.ell(0, 1.0, 0, 1.55, 1.5, 1.55, '#5b82b8', 14, 6);
  } else {
    geo.box(0, 0, 0, 1.92, .16, 1.62, P.stone);
    geo.box(0, .16, -.08, 1.75, 1.15, 1.42, P.walls);
    geo.quad([-1.05, 1.30, -.99], [1.05, 1.30, -.99], [1.05, 1.84, -.08], [-1.05, 1.84, -.08], P.roof2);
    geo.quad([-1.05, 1.84, -.08], [1.05, 1.84, -.08], [1.05, 1.30, .84], [-1.05, 1.30, .84], P.roof);
    for (const x of [-.88, .88]) geo.tri([x, 1.24, -.78], [x, 1.24, .63], [x, 1.81, -.08], P.woodmid);
    geo.box(0, .16, .647, .51, .88, .045, P.wooddark);
    geo.box(.58, .67, .65, .35, .32, .05, P.shutter2);
    geo.box(-.63, .30, .74, .44, .10, .40, P.woodmid);
  }
  return geo.toGroup({ receive: true });
}

const OBSERVATORY_BASE = .12;
/** Low circular stone courtyard, garden rail, flowers and lantern framing the full-tower observatory. */
function observatoryTerrace() {
  const geo = new Geo(), r = new Rand(347), TAU = Math.PI * 2;
  geo.cyl([0, 0, 0], [0, .12, 0], 2.08, '#d4cab4', 24);
  geo.cyl([0, .12, 0], [0, .14, 0], 1.9, '#cdb288', 28);
  paveRings(geo, r, 0, 0, .14, [[1.3, 1.62, 19], [1.62, 1.9, 24]]);
  for (let i = 0; i < 26; i++) { // the retaining wall's own stones
    const a = i * TAU / 26, c = ['#ddd2bc', '#cfc3ab', '#e4dac6'][i % 3];
    geo.box(Math.cos(a) * 2.04, .0, Math.sin(a) * 2.04, .13, .15 + (i % 2) * .012, .45, c, -a);
  }
  const door = 1.98; // faces the front steps toward the lawn
  const out = (a: number, d: number): [number, number] => [Math.cos(a) * d, Math.sin(a) * d];
  for (let i = 0; i < 18; i++) {
    const a = door + .58 + i * (TAU - 1.16) / 17, [x, z] = out(a, 1.99);
    geo.cyl([x, .10, z], [x, .44, z], .032, P.wooddark, 6);
    if (i) {
      const [px, pz] = out(a - (TAU - 1.16) / 17, 1.99);
      for (const y of [.24, .37]) geo.cyl([px, y, pz], [x, y, z], .02, P.woodmid, 5);
    }
    if (i % 2) continue;
    const [fx, fz] = out(a + .08, 1.80);
    if (i % 4 === 0) leafyBush(geo, r, [fx, .26, fz], [.17, .13, .17], undefined, ['#fffaf0', '#f28fae']);
    else flowerClump(geo, r, fx, fz, .16, .95);
  }
  const [lx, lz] = out(door + .78, 1.72);
  lantern(geo, lx, lz, .14, .52);
  for (const side of [-.5, .5]) { const [x, z] = out(door + side, 1.74); pottedPlant(geo, r, x, .16, z, .5, true); }
  return geo;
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
      if (active && (!present || detailChanged || active.position.x !== amenityPlot(g, kind).x)) {
        if (kind === 'fountain') this.clearWater();
        active.removeFromParent();
        active.traverse(disposeManorMesh);
        this.active.delete(kind);
      }
      if (!present || this.active.has(kind)) continue;
      const a = amenityPlot(g, kind), root = new Group(), anchor = new Group();
      root.position.set(a.x, 0, a.z);
      root.userData.amenity = kind;
      const slot = `manor-${kind}` as const;
      anchor.name = slot;
      if (kind === 'woodshop') {
        root.rotation.y = -.32;
        anchor.scale.setScalar(.84);
      }
      anchor.add(placeholder(kind));
      root.add(anchor);
      if (kind === 'observatory') {
        // Everything scales with the plot, so a facility kept on its earlier, smaller plot stays inside it.
        const k = a.radius / AMENITIES.observatory.radius;
        root.scale.setScalar(k);
        anchor.position.y = OBSERVATORY_BASE;
        anchor.rotation.y = -.42;
        const light = new PointLight('#ffd08a', 0, 5.2, 1.5);
        light.name = 'amenity-light';
        light.position.set(-.65, 1.35, 1.65);
        root.add(observatoryTerrace().toGroup({ glow: this.glow, receive: true }), light);
      }
      if (kind === 'fountain' || kind === 'woodshop') {
        const [x, z, scale] = kind === 'fountain' ? [1.38, .35, .72] : [1.08, .85, .74];
        const geo = new Geo();
        lantern(geo, x, z, 0, scale);
        if (kind === 'fountain') {
          // Wide circular paved courtyard with radial stone blocks & 4 curved floral borders (Lv3 reference)
          const r = new Rand(311);
          lantern(geo, -1.32, -.25, 0, .70);
          const wide = a === AMENITIES.fountain ? 1.9 : 1.2; // the earlier plot has less room
          geo.cyl([0, 0, 0], [0, .02, 0], wide, '#cdb288', 40);
          paveRings(geo, r, 0, 0, .02, wide > 1.5 ? [[.6, .92, 12], [.92, 1.24, 17], [1.24, 1.55, 22], [1.55, 1.88, 27]] : [[.6, .9, 12], [.9, 1.18, 17]]);
          // four curved beds round the basin, with walks between them
          for (let q = 0; q < 4; q++) for (let k = -2; k <= 2; k++) {
            const ang = q * Math.PI / 2 + Math.PI / 4 + k * .2, fx = Math.cos(ang) * .86, fz = Math.sin(ang) * .86;
            geo.box(Math.cos(ang) * 1.02, .02, Math.sin(ang) * 1.02, .07, .1, .19, k % 2 ? '#ddd2bc' : '#cfc3ab', -ang);
            if (k === 0) topiary(geo, r, fx, .05, fz, .12);
            else if (k % 2) leafyBush(geo, r, [fx, .11, fz], [.12, .1, .12], undefined, ['#fffaf0', '#f28fae', '#ffd257']);
            else flowerClump(geo, r, fx, fz, .05, .7);
          }
        } else {
          // Woodshop: compact left vine pergola trellis + low wooden courtyard fences + flower clusters (Lv3 reference)
          const r = new Rand(317);
          const px0 = -1.52, px1 = -.88, pz0 = -.38, pz1 = .52, ph = 1.12;
          for (const [px, pz] of [[px0, pz0], [px0, pz1], [px1, pz0], [px1, pz1]] as const) {
            geo.cyl([px, 0, pz], [px, ph, pz], .036, P.wooddark, 6);
          }
          geo.cyl([px0, ph, pz0], [px1, ph, pz0], .028, P.woodmid, 5);
          geo.cyl([px0, ph, pz1], [px1, ph, pz1], .028, P.woodmid, 5);
          for (let k = 0; k <= 3; k++) {
            const px = px0 + (px1 - px0) * k / 3;
            geo.cyl([px, ph + .025, pz0], [px, ph + .025, pz1], .024, P.woodlight, 5);
            climber(geo, r, [px, ph + .05, pz0], [px, ph + .05, pz1], .14);
          }
          // Low wooden courtyard rail segments in front of the woodshop
          for (const [x0, z0, x1, z1] of [[-1.45, .92, -.42, 1.02], [.48, 1.0, 1.32, .80]] as const) {
            for (let i = 0; i <= 3; i++) {
              const t = i / 3, fx = x0 + (x1 - x0) * t, fz = z0 + (z1 - z0) * t;
              geo.cyl([fx, 0, fz], [fx, .36, fz], .030, P.wooddark, 6);
            }
            geo.cyl([x0, .27, z0], [x1, .27, z1], .020, P.woodmid, 5);
            geo.cyl([x0, .14, z0], [x1, .14, z1], .018, P.woodmid, 5);
          }
          for (const [fx, fz] of [[-1.30, .86], [-.82, .96], [.76, .92], [1.24, .65]] as const) {
            leafyBush(geo, r, [fx, .1, fz], [.16, .13, .15], undefined, ['#fffaf0', '#a98adb', '#ffd257']);
            flowerClump(geo, r, fx + .16, fz + .06, 0, .85);
          }
        }
        const light = new PointLight('#ffcd8b', 0, 3, 1.6);
        light.name = 'amenity-light';
        light.position.set(x, lanternGlowY(scale), z);
        root.add(geo.toGroup({ glow: this.glow, receive: true }), light);
      }
      if (kind === 'fountain') this.addWater(root, false, anchor.scale.x);
      this.active.set(kind, root);
      this.group.add(root);
      void loadManorModel(slot, low).then(model => {
        if (!model) return;
        if (this.active.get(kind) !== root) { model.scene.traverse(disposeManorMesh); return; }
        mountManorModel(anchor, model.scene);
        if (kind === 'observatory') { anchor.scale.setScalar(1); addPanes(model.scene, 'observatory', this.glow); }
        if (kind === 'woodshop') {
          const scale = a === AMENITIES.woodshop ? 1.04 : .96;
          anchor.scale.set(scale, scale * 1.04, scale);
        }
        if (kind === 'fountain') {
          this.clearWater();
          this.addWater(root, true, anchor.scale.x);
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

  private addWater(root: Group, imported: boolean, scale: number) {
    const material = new MeshStandardMaterial({ color: '#8acbdc', transparent: true, opacity: .73, roughness: .18 });
    const levels = imported ? [[.24, .49, .018], [.72, .27, .018], [1.03, .14, .018], [1.17, .014, .28]]
      : [[.30, .52, .02], [.77, .27, .02], [1.06, .14, .02], [1.17, .014, .22]];
    for (const [y, radius, height] of levels) {
      const water = new Mesh(new CylinderGeometry(radius, radius, height, 12), material);
      water.name = 'fountain-water';
      water.position.y = y * scale;
      water.scale.setScalar(scale);
      water.visible = this.running;
      root.add(water);
      this.water.push(water);
    }
  }
}
