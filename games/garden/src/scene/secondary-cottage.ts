import { Group, Mesh, PointLight } from 'three';
import { Geo, GLOW_MAT, P, Rand, lantern } from './artisan';
import { cypress } from './scenery';
import { finishManorFacade } from './manor-model';
import { loadModel } from '../loading';
import { SECONDARY_COTTAGE, secondaryCottageVisible, type SecondaryCottageState } from '../secondary-cottage';

/** Exterior only; the existing main cottage remains the interactive home. */
export class SecondaryCottage {
 readonly group = new Group();
 private key = '';
 private revision = 0;
 private night = false;
 private porchLight: PointLight | null = null;
 constructor(private glow = GLOW_MAT) {
  this.group.name = 'secondary-cottage';
  this.group.position.set(SECONDARY_COTTAGE.x, 0, SECONDARY_COTTAGE.z);
  this.group.rotation.y = -.18;
  this.group.scale.setScalar(1.32);
  this.group.visible = false;
 }
 setNight(night: boolean) {
  this.night = night;
  if (this.porchLight) this.porchLight.intensity = night ? 2.2 : 0;
 }
 sync(g: SecondaryCottageState, low: boolean) {
  this.group.visible = secondaryCottageVisible(g);
  if (!this.group.visible) return;
  const key = low ? 'cottage-guest.lod' : 'cottage-guest';
  if (key === this.key) return;
  this.key = key;
  const revision = ++this.revision;
  void loadModel(`./models/manor/${key}.glb`).then(({scene}) => {
   if (revision !== this.revision) return;
   const model = scene.clone(true);
   model.traverse(o => { if (o instanceof Mesh) { finishManorFacade(o, true); o.castShadow = true; o.receiveShadow = true; } });
   const detailGeo = new Geo(), rand = new Rand(309);
   lantern(detailGeo, .82, .92, 0, .54);
   // Rear framing cypresses
   cypress(detailGeo, rand, -1.18, -.55, .52, false);
   cypress(detailGeo, rand, 1.15, -.50, .46, false);

   // Low wooden rail fence + stone curb enclosing the front yard (matching Lv3 reference)
   const fenceSegments: readonly [number, number, number, number][] = [
     [-1.38, .25, -1.38, 1.05], [-1.38, 1.05, -.38, 1.05],
     [.38, 1.05, 1.32, 1.05], [1.32, 1.05, 1.32, .25],
   ];
   for (const [x0, z0, x1, z1] of fenceSegments) {
     const len = Math.hypot(x1 - x0, z1 - z0);
     const steps = Math.max(2, Math.round(len / .42));
     for (let i = 0; i <= steps; i++) {
       const t = i / steps, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
       detailGeo.cyl([px, 0, pz], [px, .34, pz], .032, P.wooddark, 6);
       detailGeo.cyl([px, .34, pz], [px, .365, pz], .038, P.woodlight, 6);
     }
     detailGeo.cyl([x0, .25, z0], [x1, .25, z1], .022, P.woodmid, 5);
     detailGeo.cyl([x0, .13, z0], [x1, .13, z1], .020, P.woodmid, 5);
   }
   // Left-side wooden pergola draped with purple wisteria & green vines (Lv3 reference)
   const px0 = -1.28, px1 = -.58, pz0 = .22, pz1 = .86, ph = .96;
   for (const [px, pz] of [[px0, pz0], [px0, pz1], [px1, pz0], [px1, pz1]] as const) {
     detailGeo.cyl([px, 0, pz], [px, ph, pz], .034, P.wooddark, 6);
   }
   detailGeo.cyl([px0, ph, pz0], [px1, ph, pz0], .028, P.woodmid, 5);
   detailGeo.cyl([px0, ph, pz1], [px1, ph, pz1], .028, P.woodmid, 5);
   for (let k = 0; k <= 4; k++) {
     const x = px0 + (px1 - px0) * k / 4;
     detailGeo.cyl([x, ph + .02, pz0], [x, ph + .02, pz1], .022, P.woodlight, 5);
     detailGeo.ell(x, ph + .06, (pz0 + pz1) / 2, .12, .06, .34, rand.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
     // Hanging purple wisteria clusters
     for (let w = 0; w < 2; w++) {
       const wz = pz0 + .14 + w * .42 + rand.uniform(-.06, .06);
       detailGeo.ell(x, ph - .05, wz, .048, .10, .048, rand.choice(['#b888e0', '#9f6bd4', '#cfa8f0']), 5, 3);
     }
   }
   // Colorful front flowerbeds & planters along the fence
   for (const [fx, fz] of [
     [-1.12, .96], [-.76, .98], [-.48, .98], [.52, .98], [.86, .98], [1.16, .92], [1.24, .52],
   ] as const) {
     detailGeo.ell(fx, .09, fz, .12, .085, .11, rand.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
     detailGeo.ell(fx, .16, fz, .052, .042, .052, rand.choice([P.pink, P.purple, P.white, P.yellow]), 5, 3);
   }
   model.add(detailGeo.toGroup({ glow: this.glow, receive: true }));
   const light = new PointLight('#ffd08a', this.night ? 2.2 : 0, 5.2, 1.4);
   light.position.set(.12, .78, .92);
   model.add(light);
   this.porchLight = light;
   // Geometry/materials are owned by loadModel's cache, including both quality tiers.
   this.group.clear(); this.group.add(model);
  }).catch(() => { /* An optional exterior must not prevent opening the garden. */ });
 }
}
