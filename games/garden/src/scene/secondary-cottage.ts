import { Group, Mesh } from 'three';
import { loadModel } from '../loading';
import { SECONDARY_COTTAGE, secondaryCottageVisible, type SecondaryCottageState } from '../secondary-cottage';

/** Exterior only; the existing main cottage remains the interactive home. */
export class SecondaryCottage {
 readonly group = new Group();
 private key = '';
 private revision = 0;
 constructor() {
  this.group.name = 'secondary-cottage';
  this.group.position.set(SECONDARY_COTTAGE.x, 0, SECONDARY_COTTAGE.z);
  this.group.visible = false;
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
   model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
   // Geometry/materials are owned by loadModel's cache, including both quality tiers.
   this.group.clear(); this.group.add(model);
  }).catch(() => { /* An optional exterior must not prevent opening the garden. */ });
 }
}
