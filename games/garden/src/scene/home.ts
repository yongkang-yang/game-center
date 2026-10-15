import {
  AmbientLight, Box3, BoxGeometry, PropertyBinding, Group, Mesh, MeshBasicMaterial, Object3D, PointLight,
  Raycaster, Vector3, type MeshStandardMaterial,
} from 'three';
import { loadModel } from '../loading';
import { Geo } from './artisan';
import { cottage } from './scenery';
import { InteriorInteractions, type InteriorInteraction } from './interior-interactions';
import { HomeNavigation, type WalkRoom } from './indoor-walk';

export const HOME_LAYER = 2;
export interface HomeRoom extends WalkRoom { node: string; floor: string; size?: [number, number] }
export interface HomeManifest {
  model: string;
  root: string;
  entry: string;
  rooms: Record<string, HomeRoom>;
  interactions: InteriorInteraction[];
  exterior_nodes: string[];
  cutaway_hide: string[];
  fixtures: { room: string; position: [number, number, number] }[];
  interior_root: string;
  furniture_groups?: string[];
  /** Production builds move the furniture into its own file, loaded after the first screen. */
  furniture_model?: string;
}

function visible(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

/** One physical home. Exterior and interior use the same window/door nodes. */
export class CottageHome {
  readonly group = new Group();
  manifest: HomeManifest | null = null;
  interactions: InteriorInteractions | null = null;
  navigation: HomeNavigation | null = null;
  private asset: Group | null = null;
  private fallback: Group;
  private pending: Promise<void> | null = null;
  private furnishing: Promise<void> | null = null;
  private lights: PointLight[] = [];
  private litNight: boolean | null = null;
  private indoorLight = new AmbientLight('#ffffff',1.3);

  constructor(glow: MeshStandardMaterial) {
    this.group.name = 'cottage_home_world';
    this.indoorLight.layers.set(HOME_LAYER);
    this.indoorLight.visible = false;
    this.group.add(this.indoorLight);
    const geo = new Geo();
    cottage(geo);
    this.fallback = geo.toGroup({ glow });
    const door = new Mesh(new BoxGeometry(.64,1.52,.1),new MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
    door.position.set(0,.96,1.3);
    door.userData.homeEntry = true;
    this.fallback.add(door);
    this.group.add(this.fallback);
  }

  ensureLoaded(): Promise<void> {
    if (this.asset) return Promise.resolve();
    if (this.pending) return this.pending;
    const prefix = './models/interior/';
    this.pending = (async () => {
      const response = await fetch(prefix+'home-manifest.json');
      if (!response.ok) throw new Error('小屋模型载入失败');
      const manifest = await response.json() as HomeManifest;
      const gltf = await loadModel(prefix+manifest.model, 'cottage');
      this.asset = gltf.scene;
      this.manifest = manifest;
      this.asset.traverse(object => {
        object.layers.enable(HOME_LAYER);
        if (object instanceof Mesh) { object.castShadow = true; object.receiveShadow = true; }
      });
      for (const name of manifest.exterior_nodes) this.asset.getObjectByName(name)?.traverse(object=>object.layers.disable(HOME_LAYER));
      this.interactions = new InteriorInteractions(this.asset,manifest.interactions);
      this.interactions.setOpen(manifest.entry,false,true);
      const interior = this.asset.getObjectByName(manifest.interior_root)!;
      this.navigation = new HomeNavigation(interior,manifest.rooms);
      for (const fixture of manifest.fixtures) {
        const light = new PointLight('#ffdf9d',0,3,2);
        light.position.set(fixture.position[0]-3.98,fixture.position[2],fixture.position[1]-3.10);
        light.layers.enable(HOME_LAYER);
        interior.add(light);
        this.lights.push(light);
      }
      this.group.remove(this.fallback);
      this.fallback.traverse(object=>{ if (object instanceof Mesh) object.geometry.dispose(); });
      this.group.add(this.asset);
      this.litNight = null;
    })().catch(error => { this.pending=null; throw error; });
    return this.pending;
  }

  /** Brings the furniture in (a separate file in production) and hangs each piece where it belongs. */
  ensureFurnished(): Promise<void> {
    if (this.furnishing) return this.furnishing;
    this.furnishing = (async () => {
      await this.ensureLoaded();
      const manifest = this.manifest!, asset = this.asset!;
      if (!manifest.furniture_model) return; // dev: the single file already has everything
      const gltf = await loadModel('./models/interior/' + manifest.furniture_model);
      for (const name of manifest.furniture_groups ?? []) {
        const piece = gltf.scene.getObjectByName(PropertyBinding.sanitizeNodeName(name)); // the loader drops '.' from names
        const parentName = piece?.parent?.name;
        const parent = parentName ? asset.getObjectByName(parentName) : null;
        if (!piece || !parent) continue;
        parent.add(piece); // same ancestors in both files: the local transform still fits
        piece.traverse((object) => {
          object.layers.enable(HOME_LAYER);
          if (object instanceof Mesh) { object.castShadow = true; object.receiveShadow = true; }
        });
      }
      // cabinets, fridge, drawers live in the furniture: rebuild the moving parts, keeping doors/windows as they were
      const before = this.interactions;
      this.interactions = new InteriorInteractions(asset, manifest.interactions);
      for (const part of manifest.interactions) if (before?.isOpen(part.id)) this.interactions.setOpen(part.id, true, true);
      this.navigation = new HomeNavigation(asset.getObjectByName(manifest.interior_root)!, manifest.rooms);
      this.litNight = null; // re-light the new lamps
    })().catch((error) => { this.furnishing = null; throw error; });
    return this.furnishing;
  }

  setIndoor(inside: boolean): void {
    if (!this.asset || !this.manifest) return;
    this.indoorLight.visible = inside;
    // Gameplay is a closed house. Cutaway visibility belongs to the review page.
    for (const name of this.manifest.cutaway_hide) {
      const object = this.asset.getObjectByName(name);
      if (object) object.visible = true;
    }
  }

  focus(room = 'all'): { target: Vector3; span: number } | null {
    if (!this.asset || !this.manifest) return null;
    this.group.updateMatrixWorld(true);
    const roomData = this.manifest.rooms[room];
    if (room!=='all' && !roomData) return null;
    const node = this.asset.getObjectByName(room==='all'?'home_floors':roomData.floor);
    if (!node) return null;
    const bounds = new Box3().setFromObject(node);
    const target = bounds.getCenter(new Vector3());
    target.y += .25;
    const size = bounds.getSize(new Vector3());
    return { target,span:Math.max(size.x,size.z,.7) };
  }

  pick(ray: Raycaster, inside: boolean): { id: string; distance: number } | null {
    const hit = ray.intersectObject(this.group,true).find(hit=>visible(hit.object));
    if (!hit) return null;
    if (hit.object.userData.homeEntry) return {id:'entry_front_hinge',distance:hit.distance};
    const id = this.interactions?.fromObject(hit.object);
    if (!id) return null;
    const part = this.manifest!.interactions.find(part=>part.id===id)!;
    if (!inside && part.kind!=='window' && id!==this.manifest!.entry) return null;
    if (inside && hit.distance>2.2*this.navigation!.scale) return null;
    return {id,distance:hit.distance};
  }

  toggle(id: string): string | null {
    const part = this.manifest?.interactions.find(part=>part.id===id);
    if (!part || !this.interactions) return null;
    this.interactions.toggle(id);
    return `${part.label}${this.interactions.isOpen(id)?'打开了':'关好了'}`;
  }

  update(seconds: number, night: boolean): void {
    this.interactions?.update(seconds);
    if (this.litNight===night) return;
    this.litNight = night;
    for (const light of this.lights) light.intensity = night ? 1.3 : .22;
    if (this.asset) this.asset.traverse(object=>{
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material)?object.material:[object.material];
      for (const material of materials) if (material.name.includes('bulb') && 'emissiveIntensity' in material) {
        (material as MeshStandardMaterial).emissiveIntensity = night ? 2 : .65;
      }
    });
  }
}
