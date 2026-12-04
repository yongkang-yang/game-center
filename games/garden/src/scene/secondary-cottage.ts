import { Box3, Group, Mesh, MeshStandardMaterial, PointLight, Vector3 } from 'three';
import { Geo, GLOW_MAT, P, Rand, lantern } from './artisan';
import { cypress } from './scenery';
import { glassMask } from './home';
import { loadModel } from '../loading';
import { SECONDARY_COTTAGE, secondaryCottageVisible, type SecondaryCottageState } from '../secondary-cottage';

/** Exterior only; displays the original Lv1 cottage beside the upgraded Lv3 manor. */
export class SecondaryCottage {
 readonly group = new Group();
 private loaded = false;
 private revision = 0;
 private night = false;
 private porchLight: PointLight | null = null;
 private windowMats: MeshStandardMaterial[] = [];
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
 sync(g: SecondaryCottageState, _low: boolean) {
  this.group.visible = secondaryCottageVisible(g);
  if (!this.group.visible || this.loaded) return;
  this.loaded = true;
  const revision = ++this.revision;
  void loadModel('./models/interior/cottage-shell.glb').then(({ scene }) => {
   if (revision !== this.revision) return;
   const holder = new Group();
   const model = scene.clone(true);
   const glowMats: MeshStandardMaterial[] = [];
   model.traverse(o => {
    if (!(o instanceof Mesh)) return;
    o.castShadow = true; o.receiveShadow = true;
    const cloned = (o.material as MeshStandardMaterial).clone();
    const mask = cloned.map && glassMask(cloned.map.image as CanvasImageSource & { width: number; height: number });
    if (mask) {
      cloned.emissiveMap = mask;
      cloned.emissive.set('#ffc56e');
      cloned.emissiveIntensity = this.night ? 1.05 : 0;
      glowMats.push(cloned);
    }
    o.material = cloned;
   });
   // Fit the original Lv1 cottage cleanly inside the secondary yard fence with generous breathing room.
   model.scale.setScalar(.50);
   model.updateMatrixWorld(true);
   const box = new Box3().setFromObject(model);
   const center = box.getCenter(new Vector3());
   model.position.set(-center.x, -box.min.y, -center.z - .14);
   holder.add(model);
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
     detailGeo.ell(fx, .09, fz, .12, .085, .11, rand.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
     detailGeo.ell(fx, .16, fz, .052, .042, .052, rand.choice([P.pink, P.purple, P.white, P.yellow]), 5, 3);
   }
   holder.add(detailGeo.toGroup({ glow: this.glow, receive: true }));
   const light = new PointLight('#ffd08a', this.night ? 2.2 : 0, 5.2, 1.4);
   light.position.set(.12, .78, .92);
   holder.add(light);
   this.porchLight = light;
   this.windowMats = glowMats;
   this.group.clear(); this.group.add(holder);
  }).catch(() => { this.loaded = false; /* An optional exterior must not prevent opening the garden. */ });
 }
}
