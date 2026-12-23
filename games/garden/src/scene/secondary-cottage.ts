import { Group, PointLight } from 'three';
import { Geo, GLOW_MAT, P, Rand, lantern, lanternGlowY } from './artisan';
import { guestCottageModel } from './manor-buildings';
import { cypress } from './scenery';
import { SECONDARY_COTTAGE, secondaryCottageVisible, type SecondaryCottageState } from '../secondary-cottage';

/** The guest cottage with its yard: exterior only. */
export class SecondaryCottage {
 readonly group = new Group();
 private porchLight: PointLight | null = null;
 constructor(private glow = GLOW_MAT) {
  this.group.name = 'secondary-cottage';
  this.group.position.set(SECONDARY_COTTAGE.x, 0, SECONDARY_COTTAGE.z);
  this.group.rotation.y = -.18;
  this.group.scale.setScalar(1.32);
  this.group.visible = false;
 }
 setNight(night: boolean) {
  if (this.porchLight) this.porchLight.intensity = night ? 2.2 : 0;
 }
 sync(g: SecondaryCottageState) {
  this.group.visible = secondaryCottageVisible(g);
  if (this.group.visible && !this.porchLight) this.buildYard();
 }
 private buildYard() {
   const detailGeo = new Geo(), rand = new Rand(309);
   guestCottageModel(detailGeo);
   lantern(detailGeo, 1.16, .78, 0, .42);
   // Rear framing cypresses
   cypress(detailGeo, rand, -1.20, -.55, .52);
   cypress(detailGeo, rand, 1.16, -.50, .46);

   // Low rail fences close the yard at the sides; the stone wall in front belongs to the cottage
   const fenceSegments: readonly [number, number, number, number][] = [
     [-1.38, -.5, -1.38, .62], [1.32, .55, 1.32, -.5],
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
   this.group.add(detailGeo.toGroup({ glow: this.glow, receive: true }));
   const light = new PointLight('#ffd08a', 0, 5.2, 1.4);
   light.position.set(1.16, lanternGlowY(.42), .78);
   this.group.add(light);
   this.porchLight = light;
 }
}
