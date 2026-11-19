import { disposeManorMesh, loadManorModel } from './manor-model';
import {
  AmbientLight, Box3, BoxGeometry, PropertyBinding, Group, Mesh, MeshBasicMaterial, Object3D, PointLight,
  Raycaster, Vector3, CanvasTexture, SRGBColorSpace, type MeshStandardMaterial,
} from 'three';
import { loadModel, loadProgress } from '../loading';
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

/**
 * A night-glow mask for the shell's painted texture: the pale, slightly blue window glass lights up,
 * the cream walls, white blossoms and everything else stay dark. Returns null without a DOM (tests).
 */
function glassMask(image: CanvasImageSource & { width: number; height: number }): CanvasTexture | null {
  if (typeof document === 'undefined' || !image?.width) return null;
  const size = Math.min(1024, image.width), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(image, 0, 0, size, size);
  const data = g.getImageData(0, 0, size, size), px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gr = px[i + 1], b = px[i + 2];
    const glass = b > 150 && b > r + 12 && gr > r + 2 && b - r < 90;
    const v = glass ? 255 : 0;
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  g.putImageData(data, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.flipY = false; // glTF textures are not flipped
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Centres of the vertex-painted panes in the shared Lv3 exterior and its LOD.
const FRONT_PANES = [[-.77, .54, .085, .12], [1.39, .53, .067, .12],
  [-.08, 1.37, .10, .15], [-.72, 1.66, .065, .084], [.55, 1.66, .062, .083]];
const BACK_PANES = [[-.77, .52, .064, .11], [-.06, 1.33, .093, .15],
  [.57, 1.66, .064, .081], [-.71, 1.66, .063, .082]];
const SIDE_PANES = [[.49, .53, .075, .12]];
function lightLv3Panes(mesh: Mesh, material: MeshStandardMaterial) {
  // The build may move and scale quantized model nodes. Measure windows in cottage space.
  const cottageFromMesh = mesh.matrixWorld.clone();
  material.emissive.set('#ffbf70');
  material.emissiveIntensity = 0;
  material.onBeforeCompile = shader => {
    shader.uniforms.cottageFromMesh = { value: cottageFromMesh };
    shader.vertexShader = 'uniform mat4 cottageFromMesh; varying vec3 cottagePosition;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncottagePosition = (cottageFromMesh * vec4(position, 1.0)).xyz;');
    const panes = (windows: number[][], across: string) => windows.map(([x, y, w, h]) =>
      `paneGlow = max(paneGlow, cottagePane(cottagePosition.${across}, vec2(${x}, ${y}), vec2(${w}, ${h})));`
    ).join('\n');
    shader.fragmentShader = `
      varying vec3 cottagePosition;
      float cottagePane(vec2 site, vec2 centre, vec2 radii) {
        return 1.0 - smoothstep(0.68, 1.0, length((site - centre) / radii));
      }
    ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float paneGlow = 0.0;
      if (cottagePosition.z > 0.12) { ${panes(FRONT_PANES, 'xy')} }
      if (cottagePosition.z < -0.30) { ${panes(BACK_PANES, 'xy')} }
      if (abs(cottagePosition.x) > 1.60) { ${panes(SIDE_PANES, 'zy')} }
      totalEmissiveRadiance *= paneGlow;
    `);
  };
}

interface ShellInfo { porch?: { door: { x: number; z: number; width: number; height: number }; floorY: number } }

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
  /**
   * The detailed exterior (the user's refined cottage, cottage-shell.glb). Outside it replaces the walk-in
   * model's own walls and roof; going in swaps back to the interior. A transparent box on its front door
   * keeps the door tappable.
   */
  private shell: Group | null = null;
  private shellPending: Promise<void> | null = null;
  private exteriorLevel = 1;
  private lowExterior = false;
  private shellRevision = 0;
  private displayedShell: 'base' | 'lv2' | 'lv3' | 'lv3-lod' | null = null;
  get hasLv3Exterior() { return this.displayedShell === 'lv3' || this.displayedShell === 'lv3-lod'; }
  onExteriorChanged: (() => void) | null = null;

  setExteriorLevel(level: number, low = false) {
    const next = Math.min(3, Math.max(1, level));
    const lowExterior = next === 3 && low;
    if (next === this.exteriorLevel && lowExterior === this.lowExterior) return;
    this.exteriorLevel = next;
    this.lowExterior = lowExterior;
    this.shellPending = null;
    void this.ensureShell();
  }
  private shellGlow: MeshStandardMaterial[] = [];
  private inside = false;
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

  /** Loads the detailed exterior. Failing is fine: the walk-in model's own exterior stays. */
  ensureShell(): Promise<void> {
    if (this.shellPending) return this.shellPending;
    const revision = ++this.shellRevision;
    const level = this.exteriorLevel, low = this.lowExterior, upgraded = level >= 2;
    this.shellPending = (async () => {
      const preferred = level === 3 ? await loadManorModel('home-cottage-lv3', low, 'cottage') : null;
      if (revision !== this.shellRevision) return;
      const variant = preferred ? (low ? 'lv3-lod' : 'lv3') : upgraded ? 'lv2' : 'base';
      if (this.shell && variant === this.displayedShell) return;
      const gltf = preferred ?? await loadModel(upgraded ? './models/manor/cottage-lv2.glb' : './models/interior/cottage-shell.glb', 'cottage');
      if (revision !== this.shellRevision) return;
      const shell = gltf.scene;
      const glow: MeshStandardMaterial[] = [];
      shell.name = 'cottage_shell';
      shell.updateMatrixWorld(true);
      shell.traverse(object => {
        if (!(object instanceof Mesh)) return;
        object.castShadow = true; object.receiveShadow = true;
        object.material = (object.material as MeshStandardMaterial).clone();
        const material = object.material as MeshStandardMaterial;
        if (preferred) {
          lightLv3Panes(object, material);
          glow.push(material);
          return;
        }
        const mask = material.map && glassMask(material.map.image as CanvasImageSource & { width: number; height: number });
        if (mask) { material.emissiveMap = mask; material.emissive.set('#ffc56e'); material.emissiveIntensity = 0; glow.push(material); }
      });
      // The porch as measured by cottage_shell_from_ai.py (door plane, porch floor). Taps never test the
      // 150k-triangle mesh: a cheap invisible collider stands for the house and a box for the door.
      const info: ShellInfo | null = upgraded ? { porch: { door: { x: preferred ? .07 : 0, z: 1.29, width: .66, height: 1.15 }, floorY: .17 } } : await fetch('./models/interior/cottage-shell.json').then(r => r.ok ? r.json() : null).catch(() => null);
      if (revision !== this.shellRevision) return;
      shell.updateMatrixWorld(true);
      const box = new Box3().setFromObject(shell);
      const d = info?.porch?.door ?? { x: (box.min.x + box.max.x) / 2, z: box.max.z - 1.4, width: .7, height: 1.5 };
      const floor = info?.porch?.floorY ?? .19;
      shell.traverse(object => { if (object instanceof Mesh) object.raycast = () => {}; });
      const ghost = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const body = new Mesh(new BoxGeometry(box.max.x - box.min.x - .2, box.max.y - .2, d.z - box.min.z), ghost);
      body.position.set((box.min.x + box.max.x) / 2, (box.max.y - .2) / 2, (box.min.z + d.z) / 2);
      body.visible = true; body.userData.homeShell = true;
      const door = new Mesh(new BoxGeometry(d.width, d.height, .16), ghost);
      door.position.set(d.x, floor + d.height / 2, d.z + .09);
      door.userData.homeEntry = true;
      shell.add(body, door);
      this.porch = { door: new Vector3(d.x, floor, d.z), floorY: floor };
      this.shell?.removeFromParent();
      this.shell?.traverse(disposeManorMesh);
      this.shellGlow = !upgraded || preferred ? glow : [];
      this.shell = shell;
      this.displayedShell = variant;
      this.group.add(shell);
      if (this.fallback.parent) { this.group.remove(this.fallback); }
      this.applyVisibility();
      this.litNight = null; // apply day/night to the new glass
      this.onExteriorChanged?.();
    })().catch(error => { console.warn('cottage shell could not load', error); loadProgress.set('cottage', 1); });
    return this.shellPending;
  }

  /** The detailed exterior's porch in the home's local space, once loaded (porch props line up with it). */
  porch: { door: Vector3; floorY: number } | null = null;
  /** Keeps the shell hidden while the camera flies out through it after leaving the house. */
  private leaving = false;
  set shellHeld(on: boolean) { this.leaving = on; this.applyVisibility(); }

  private applyVisibility() {
    if (this.shell) this.shell.visible = !this.inside && !this.leaving;
    // Outside, the shell is the house: the walk-in model is only needed once the door opens. It is
    // detached rather than hidden, because raycasts (taps, the ball, note spots) ignore `visible`.
    if (this.asset) {
      const show = this.inside || this.leaving || !this.shell;
      if (show && this.asset.parent !== this.group) { this.group.add(this.asset); this.group.updateMatrixWorld(true); }
      if (!show && this.asset.parent) this.asset.removeFromParent();
    }
  }

  ensureLoaded(): Promise<void> {
    if (this.asset) return Promise.resolve();
    if (this.pending) return this.pending;
    const prefix = './models/interior/';
    this.pending = (async () => {
      const response = await fetch(prefix+'home-manifest.json');
      if (!response.ok) throw new Error('小屋模型载入失败');
      const manifest = await response.json() as HomeManifest;
      // The first screen waits on the detailed exterior (ensureShell); the walk-in model follows quietly.
      const gltf = await loadModel(prefix+manifest.model);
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
      this.applyVisibility();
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
    this.inside = inside;
    this.applyVisibility();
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
    // the detailed exterior's window glass glows warm at night, like the walk-in model's windows did
    for (const material of this.shellGlow) material.emissiveIntensity = night ? 1.6 : 0;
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
