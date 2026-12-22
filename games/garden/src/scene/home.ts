import { disposeManorMesh, finishManorFacade, loadManorModel } from './manor-model';
import {
  AmbientLight, Box3, BoxGeometry, CatmullRomCurve3, Float32BufferAttribute, PropertyBinding, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PointLight,
  Raycaster, Vector3, CanvasTexture, SRGBColorSpace,
} from 'three';
import { loadModel, loadProgress } from '../loading';
import { COTTAGE_UPGRADE_WIDTH_SCALE, COTTAGE_WIDE_LEFT_SCALE } from '../layout';
import { Geo, P, Rand } from './artisan';
import { cottage, cypress } from './scenery';
import { IVY, ivyLeaf, starFlower } from './island-mesh';
import { flowerClump, leafyBush, plantingSeason } from './planting';
import { growWallIvy } from './wall-ivy';
import { addCottageOpenings, frontDoor, LV2_OPENINGS, LV3_OPENINGS } from './cottage-openings';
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
export function glassMask(image: CanvasImageSource & { width: number; height: number }): CanvasTexture | null {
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
const widerX = (x: number, pivot: number) => pivot + (x - pivot) * (x < pivot ? COTTAGE_WIDE_LEFT_SCALE : COTTAGE_UPGRADE_WIDTH_SCALE);

/** Crisp low-poly windows, handcrafted arched double door, 3D ivy/blossoms, and rear cypresses for Lv2 cottage. */
function addLv2ArchitecturalDetails(shell: Group, glow: MeshStandardMaterial[], lv3 = false) {
  addCottageOpenings(shell, glow, LV2_OPENINGS, 'lv2');

  // Slender twining climbing vines tightly hugging the porch columns and arching over the porch eaves
  const foliageGeo = new Geo(), rand = new Rand(208);
  growWallIvy(foliageGeo, shell, 209, [
    { x: 0, z: 1, u: -1.62, half: .2, foot: .1, top: 1.02 }, { x: 0, z: 1, u: -.78, half: .19, foot: .1, top: 1.35 },
    { x: 0, z: 1, u: .74, half: .17, foot: .1, top: 1.2 }, { x: 0, z: 1, u: 1.6, half: .18, foot: .1, top: .95 },
    { x: -1, z: 0, u: .5, half: .32, foot: .1, top: 1.1 }, { x: 1, z: 0, u: .5, half: .3, foot: .1, top: 1.0 },
  ], LV2_OPENINGS);
  const vinePaths: Vector3[][] = [
    // Left column spiral climbing up and arching right over the porch gable
    [
      new Vector3(-.47, .20, 1.18), new Vector3(-.53, .36, 1.12), new Vector3(-.47, .52, 1.06),
      new Vector3(-.43, .68, 1.13), new Vector3(-.50, .84, 1.13), new Vector3(-.44, .98, 1.04),
      new Vector3(-.28, 1.08, .96), new Vector3(-.10, 1.13, .93), new Vector3(.08, 1.11, .94),
    ],
    // Right column spiral climbing up and arching left over the porch gable
    [
      new Vector3(.47, .20, 1.18), new Vector3(.53, .38, 1.12), new Vector3(.47, .54, 1.06),
      new Vector3(.43, .70, 1.13), new Vector3(.50, .85, 1.13), new Vector3(.44, .98, 1.04),
      new Vector3(.28, 1.08, .96), new Vector3(.10, 1.12, .93),
    ],
  ];
  for (const control of vinePaths) {
    const curve = new CatmullRomCurve3(control);
    const pts = curve.getSpacedPoints(Math.max(16, Math.ceil(curve.getLength() * 20)));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      foliageGeo.cyl([a.x, a.y, a.z], [b.x, b.y, b.z], .012, '#4a6b35', 5);
      // Lush small pointed ivy leaves alternating closely along the twining stem
      const dir = b.clone().sub(a).normalize();
      for (const side of [-1, 1]) {
        if (side === 1 && i % 2 === 0) continue;
        const out = new Vector3(-dir.y * side, dir.x * side * .5 + .22, .65).normalize();
        const leafLen = rand.uniform(.055, .082);
        ivyLeaf(foliageGeo, [b.x, b.y, b.z], [out.x, out.y, out.z], [0, .3, 1], leafLen * 1.15, rand.choice(IVY[plantingSeason()]), rand.choice(IVY[plantingSeason()]));
      }
      if (i % 4 === 0) {
        if (plantingSeason() !== 'winter') starFlower(foliageGeo, rand, [b.x, b.y + .02, b.z + .035], [0, .3, 1], .034, rand.choice([P.white, P.pink, '#fff3c4']));
      }
    }
  }
  for (const [x, z, s] of [
    [-2.05, -.30, .54], [-1.52, -.85, .62], [1.90, -.42, .56], [1.28, -.88, .48],
  ] as const) {
    cypress(foliageGeo, rand, x, z, s, false);
  }
  if (lv3) {
    // Richer blooming terrace flowerbeds along the Lv3 balustrade matching the Lv3 reference
    for (const [fx, fy, fz] of [
      [-1.42, .22, 1.56], [-1.06, .22, 1.58], [-.72, .22, 1.58],
      [.72, .22, 1.58], [1.06, .22, 1.58], [1.42, .22, 1.56],
      [-1.78, .18, 1.25], [1.78, .18, 1.25],
    ] as const) {
      flowerClump(foliageGeo, rand, fx, fz, fy - .06, .62);
    }
  }
  const foliage = foliageGeo.toGroup({ receive: true });
  foliage.name = 'lv2-cottage-foliage';
  shell.add(foliage);
}

/** Crisp windows, handcrafted oak double door, twining flowering vines, and rear cypresses for cottage-lv3.glb. */
function addLv3ArchitecturalDetails(shell: Group, glow: MeshStandardMaterial[]) {
  addCottageOpenings(shell, glow, LV3_OPENINGS, 'lv3');
  const dx = -.081, vz = .06;

  // Twining flowering vines framing the front gable and doorway + terrace flowerbeds + rear cypresses
  const foliageGeo = new Geo(), rand = new Rand(312);
  growWallIvy(foliageGeo, shell, 313, [
    { x: 0, z: 1, u: -1.12, half: .19, foot: .1, top: 1.0 }, { x: 0, z: 1, u: -.42, half: .15, foot: .1, top: 1.3 },
    { x: 0, z: 1, u: .52, half: .2, foot: .1, top: 1.5 }, { x: 0, z: 1, u: 1.72, half: .15, foot: .1, top: .95 },
    { x: -1, z: 0, u: .1, half: .32, foot: .1, top: 1.05 }, { x: 1, z: 0, u: .05, half: .34, foot: .1, top: 1.1 },
  ], LV3_OPENINGS);
  const vinePaths: Vector3[][] = [
    [
      new Vector3(dx - .42, .22, 1.04 + vz), new Vector3(dx - .46, .48, 1.01 + vz), new Vector3(dx - .42, .74, 1.03 + vz),
      new Vector3(dx - .34, .96, 1.02 + vz), new Vector3(dx - .16, 1.06, 1.00 + vz), new Vector3(dx + .04, 1.05, 1.00 + vz),
    ],
    [
      new Vector3(dx + .42, .22, 1.04 + vz), new Vector3(dx + .46, .48, 1.01 + vz), new Vector3(dx + .42, .74, 1.03 + vz),
      new Vector3(dx + .34, .96, 1.02 + vz), new Vector3(dx + .16, 1.06, 1.00 + vz),
    ],
  ];
  for (const control of vinePaths) {
    const curve = new CatmullRomCurve3(control);
    const pts = curve.getSpacedPoints(Math.max(14, Math.ceil(curve.getLength() * 18)));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      foliageGeo.cyl([a.x, a.y, a.z], [b.x, b.y, b.z], .012, '#4a6b35', 5);
      const dir = b.clone().sub(a).normalize();
      for (const side of [-1, 1]) {
        if (side === 1 && i % 2 === 0) continue;
        const out = new Vector3(-dir.y * side, dir.x * side * .5 + .22, .65).normalize();
        const leafLen = rand.uniform(.052, .078);
        ivyLeaf(foliageGeo, [b.x, b.y, b.z], [out.x, out.y, out.z], [0, .3, 1], leafLen * 1.15, rand.choice(IVY[plantingSeason()]), rand.choice(IVY[plantingSeason()]));
      }
      if (i % 4 === 0) {
        if (plantingSeason() !== 'winter') starFlower(foliageGeo, rand, [b.x, b.y + .02, b.z + .032], [0, .3, 1], .034, rand.choice([P.white, P.pink, '#fff3c4']));
      }
    }
  }
  for (const [fx, fy, fz] of [
    [-1.35, .20, 1.48], [-.98, .20, 1.52], [-.66, .20, 1.52],
    [.76, .20, 1.52], [1.10, .20, 1.50], [1.44, .20, 1.46],
  ] as const) {
    leafyBush(foliageGeo, rand, [fx, fy, fz], [.13, .1, .11], undefined, ['#fffaf0', '#f28fae']);
    flowerClump(foliageGeo, rand, fx + .15, fz + .03, fy - .08, .62);
  }
  for (const [x, z, s] of [
    [-2.05, -.32, .56], [-1.50, -.86, .64], [1.92, -.42, .56], [1.30, -.88, .50],
  ] as const) {
    cypress(foliageGeo, rand, x, z, s, false);
  }
  const foliage = foliageGeo.toGroup({ receive: true });
  foliage.name = 'lv3-cottage-foliage';
  shell.add(foliage);
}

/** Stretch the rear-left wing around the fixed door coordinate in cottage space. */
function widenMesh(mesh: Mesh, pivot: number) {
  const toCottage = mesh.matrixWorld;
  const toMesh = toCottage.clone().invert();
  const positions = mesh.geometry.getAttribute('position');
  const stretched = new Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
  const point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(toCottage);
    point.x = widerX(point.x, pivot);
    point.applyMatrix4(toMesh);
    stretched.setXYZ(i, point.x, point.y, point.z);
  }
  mesh.geometry.setAttribute('position', stretched);
  mesh.geometry.deleteAttribute('normal');
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
}

function lightLv3Panes(mesh: Mesh, material: MeshStandardMaterial, widePivot: number | undefined) {
  // The build may move and scale quantized model nodes. Measure windows in cottage space.
  const cottageFromMesh = mesh.matrixWorld.clone();
  material.emissive.set('#ffbf70');
  material.emissiveIntensity = 0;
  const settle = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'lv3-panes';
  material.onBeforeCompile = (shader, renderer) => {
    settle.call(material, shader, renderer);
    shader.uniforms.cottageFromMesh = { value: cottageFromMesh };
    shader.uniforms.cottageWidth = { value: widePivot === undefined
      ? new Vector3(0, 1, 1)
      : new Vector3(widePivot, COTTAGE_WIDE_LEFT_SCALE, COTTAGE_UPGRADE_WIDTH_SCALE) };
    shader.vertexShader = 'uniform mat4 cottageFromMesh; uniform vec3 cottageWidth; varying vec3 cottagePosition;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        cottagePosition = (cottageFromMesh * vec4(position, 1.0)).xyz;
        cottagePosition.x = cottageWidth.x + (cottagePosition.x - cottageWidth.x) /
          (cottagePosition.x < cottageWidth.x ? cottageWidth.y : cottageWidth.z);`);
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
  private wideExterior = false;
  private displayedWide = false;
  private shellRevision = 0;
  private displayedShell: 'base' | 'lv2' | 'lv3' | 'lv3-lod' | null = null;
  get hasLv2Exterior() { return this.displayedShell === 'lv2'; }
  get hasLv3Exterior() { return this.displayedShell === 'lv3' || this.displayedShell === 'lv3-lod'; }
  onExteriorChanged: (() => void) | null = null;

  setExteriorLevel(level: number, low = false, wide = false) {
    const next = Math.min(3, Math.max(1, level));
    const lowExterior = next === 3 && low;
    const wideExterior = next >= 2 && wide;
    if (next === this.exteriorLevel && lowExterior === this.lowExterior && wideExterior === this.wideExterior) return;
    this.exteriorLevel = next;
    this.lowExterior = lowExterior;
    this.wideExterior = wideExterior;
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
    const level = this.exteriorLevel, low = this.lowExterior, wide = this.wideExterior, upgraded = level >= 2;
    this.shellPending = (async () => {
      const preferred = level === 3 ? await loadManorModel('home-cottage-lv3', low, 'cottage') : null;
      if (revision !== this.shellRevision) return;
      const variant = preferred ? (low ? 'lv3-lod' : 'lv3') : upgraded ? 'lv2' : 'base';
      if (this.shell && variant === this.displayedShell && wide === this.displayedWide) return;
      const gltf = preferred ?? await loadModel(upgraded ? './models/manor/cottage-lv2.glb' : './models/interior/cottage-shell.glb', 'cottage');
      if (revision !== this.shellRevision) return;
      const shell = gltf.scene;
      const glow: MeshStandardMaterial[] = [];
      shell.name = 'cottage_shell';
      shell.updateMatrixWorld(true);
      const doorX = preferred ? .07 : 0;
      shell.traverse(object => {
        if (!(object instanceof Mesh)) return;
        object.castShadow = true; object.receiveShadow = true;
        if (upgraded) finishManorFacade(object, true);
        if (wide && preferred && low) widenMesh(object, doorX);
        object.material = (object.material as MeshStandardMaterial).clone();
        const material = object.material as MeshStandardMaterial;
        if (preferred) {
          // Up close the opening kits carry the glass; only the distant LOD keeps the painted-pane glow.
          if (low) {
            material.flatShading = true;
            lightLv3Panes(object, material, wide ? doorX : undefined);
            glow.push(material);
          }
          return;
        }
        const mask = material.map && glassMask(material.map.image as CanvasImageSource & { width: number; height: number });
        if (mask) { material.emissiveMap = mask; material.emissive.set('#ffc56e'); material.emissiveIntensity = 0; glow.push(material); }
      });
      if (upgraded) {
        if (preferred && !low) addLv3ArchitecturalDetails(shell, glow);
        else if (!preferred) addLv2ArchitecturalDetails(shell, glow);
      }
      // The porch as measured by cottage_shell_from_ai.py (door plane, porch floor). Taps never test the
      // 150k-triangle mesh: a cheap invisible collider stands for the house and a box for the door.
      const info: ShellInfo | null = upgraded ? { porch: { door: { x: doorX, z: 1.29, width: .66, height: 1.15 }, floorY: .17 } } : await fetch('./models/interior/cottage-shell.json').then(r => r.ok ? r.json() : null).catch(() => null);
      if (revision !== this.shellRevision) return;
      shell.updateMatrixWorld(true);
      const box = new Box3().setFromObject(shell);
      const d = info?.porch?.door ?? { x: (box.min.x + box.max.x) / 2, z: box.max.z - 1.4, width: .7, height: 1.5 };
      const floor = info?.porch?.floorY ?? .19;
      shell.traverse(object => { if (object instanceof Mesh) object.raycast = () => {}; });
      const ghost = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      // With the opening kits the visible door sits on the facade behind the porch line. The house collider
      // then stops at that facade and the entry box hugs the door leaves and their stone surround, so taps on
      // the door reach it from any angle and taps on the walls beside it never pass through an entry box that
      // juts into the porch. The porch coordinates stay unchanged for walking and fixtures.
      const kitDoor = upgraded && !(preferred && low) ? frontDoor(preferred ? LV3_OPENINGS : LV2_OPENINGS) : null;
      const entry = kitDoor
        ? { x: kitDoor.u, y0: kitDoor.y0, width: kitDoor.w + .12, height: kitDoor.h + .08, z0: kitDoor.wall - .03, z1: kitDoor.wall + .07 }
        : { x: d.x, y0: floor, width: d.width, height: d.height, z0: d.z + .01, z1: d.z + .17 };
      const bodyFront = kitDoor ? Math.min(d.z, entry.z0) : d.z;
      const body = new Mesh(new BoxGeometry(box.max.x - box.min.x - .2, box.max.y - .2, bodyFront - box.min.z), ghost);
      body.position.set((box.min.x + box.max.x) / 2, (box.max.y - .2) / 2, (box.min.z + bodyFront) / 2);
      body.visible = true; body.userData.homeShell = true;
      const door = new Mesh(new BoxGeometry(entry.width, entry.height, entry.z1 - entry.z0), ghost);
      door.position.set(entry.x, entry.y0 + entry.height / 2, (entry.z0 + entry.z1) / 2);
      door.userData.homeEntry = true;
      shell.add(body, door);
      if (upgraded) {
        if (preferred && low) {
          const height = 1.67, depth = 1.40, width = wide ? 1 : COTTAGE_UPGRADE_WIDTH_SCALE;
          shell.scale.multiply(new Vector3(width, height, depth));
          shell.position.x += d.x * (1 - width);
          shell.position.y += floor * (1 - height);
          shell.position.z += d.z * (1 - depth);
        } else {
          // Uniform scale preserves the manor's crisp proportions without horizontal warping.
          const uniform = wide ? (preferred ? 1.58 : 1.56) : 1.32;
          shell.scale.multiplyScalar(uniform);
          shell.position.x += d.x * (1 - uniform) - (wide ? (preferred ? .16 : .34) : 0);
          shell.position.y += floor * (1 - uniform);
          shell.position.z += d.z * (1 - uniform) - (wide ? (preferred ? .52 : .24) : 0);
        }
      }
      shell.updateMatrix();
      this.porch = { door: new Vector3(d.x, floor, d.z), floorY: floor };
      this.shell?.removeFromParent();
      this.shell?.traverse(disposeManorMesh);
      this.shellGlow = glow;
      this.shell = shell;
      this.displayedShell = variant;
      this.displayedWide = wide;
      this.group.add(shell);
      if (this.fallback.parent) { this.group.remove(this.fallback); }
      this.applyVisibility();
      this.litNight = null; // apply day/night to the new glass
      this.onExteriorChanged?.();
    })().catch(error => { console.warn('cottage shell could not load', error); loadProgress.set('cottage', 1); });
    return this.shellPending;
  }

  /** Move an exterior fixture with the shell, keeping the interactive home in its original frame. */
  exteriorPoint(x: number, y: number, z: number) {
    const point = new Vector3(x, y, z);
    if (this.displayedWide && this.displayedShell === 'lv3-lod' && this.porch) point.x = widerX(x, this.porch.door.x);
    return this.shell ? point.applyMatrix4(this.shell.matrix) : point;
  }

  /** The detailed exterior's threshold in the home's local space. */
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
    for (const material of this.shellGlow) material.emissiveIntensity = night ? 1.6 : (material.userData.dayGlow ?? (this.displayedShell === 'lv2' || this.displayedShell === 'lv3' ? .42 : 0));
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
