import { Box3, Group, Mesh, MeshStandardMaterial, PointLight, Vector3, type Object3D } from 'three';
import { Geo, GLOW_MAT, P, Rand, lantern, lanternGlowY } from './artisan';
import { flowerClump, leafyBush } from './planting';
import { cypress } from './scenery';
import { glassMask } from './home';
import { finishManorFacade } from './manor-model';
import { cachedModel } from './model-cache';
import { SECONDARY_COTTAGE, secondaryCottageVisible, type SecondaryCottageState } from '../secondary-cottage';

/** Exterior only; the low tier reuses the original guest-cottage LOD. */
export class SecondaryCottage {
 readonly group = new Group();
 private low?: boolean;
 private mountedLow?: boolean;
 private model?: Object3D;
 private night = false;
 private porchLight: PointLight | null = null;
 private windowMats: MeshStandardMaterial[] = [];
 private shellMats: MeshStandardMaterial[] = [];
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
  for (const m of this.windowMats) m.emissiveIntensity = night ? 1.05 : 0;
 }
 sync(g: SecondaryCottageState, low: boolean) {
  this.group.visible = secondaryCottageVisible(g);
  this.low = low;
  this.mountModel();
 }
 private mountModel = () => {
   const low = this.low;
   if (!this.group.visible || low === this.mountedLow) return;
   const scene = cachedModel(low ? 'manor/cottage-guest.lod' : 'interior/cottage-shell', this.mountModel,
    low ? model => model.traverse(o => { if (o instanceof Mesh) finishManorFacade(o, true); }) : undefined);
   if (!scene) return;
   this.mountedLow = low;
   const model = scene.clone(true);
   for (const mat of this.windowMats) mat.emissiveMap?.dispose();
   for (const mat of this.shellMats) mat.dispose();
   this.windowMats = [];
   this.shellMats = [];
   model.traverse(o => {
    if (!(o instanceof Mesh)) return;
    if (low) return;
    const cloned = (o.material as MeshStandardMaterial).clone();
    this.shellMats.push(cloned);
    const mask = cloned.map && glassMask(cloned.map.image as CanvasImageSource & { width: number; height: number });
    if (mask) {
      cloned.emissiveMap = mask;
      cloned.emissive.set('#ffc56e');
      cloned.emissiveIntensity = this.night ? 1.05 : 0;
      this.windowMats.push(cloned);
    }
    o.material = cloned;
   });
   if (!low) {
    // Fit the original Lv1 cottage inside the secondary yard fence.
    model.scale.setScalar(.50);
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model);
    const center = box.getCenter(new Vector3());
    model.position.set(-center.x, -box.min.y, -center.z - .14);
   }
   this.model?.removeFromParent();
   this.model = model;
   this.group.add(model);
   if (!this.porchLight) this.buildYard();
 };
 private buildYard() {
   const detailGeo = new Geo(), rand = new Rand(309);
   lantern(detailGeo, 1.12, .90, 0, .42);
   // Rear framing cypresses
   cypress(detailGeo, rand, -1.20, -.55, .52, false);
   cypress(detailGeo, rand, 1.16, -.50, .46, false);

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
   // Colorful front & side flowerbeds framing the cottage's built-in vine porch
   for (const [fx, fz] of [
     [-1.24, .54], [-1.18, .88], [-.82, .98], [-.50, .98], [.50, .98], [.84, .98], [1.22, .52],
   ] as const) {
     flowerClump(detailGeo, rand, fx, fz, 0, .72);
     leafyBush(detailGeo, rand, [fx + .1, .07, fz - .08], [.11, .09, .1], undefined, ['#fffaf0', '#f28fae']);
   }
   this.group.add(detailGeo.toGroup({ glow: this.glow, receive: true }));
   const light = new PointLight('#ffd08a', this.night ? 2.2 : 0, 5.2, 1.4);
   light.position.set(1.12, lanternGlowY(.42), .90);
   this.group.add(light);
   this.porchLight = light;
 }
}
