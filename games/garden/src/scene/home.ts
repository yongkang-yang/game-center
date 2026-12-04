import { disposeManorMesh, finishManorFacade, loadManorModel } from './manor-model';
import {
  AmbientLight, Box3, BoxGeometry, CatmullRomCurve3, Float32BufferAttribute, PropertyBinding, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PointLight,
  Raycaster, Vector3, CanvasTexture, SRGBColorSpace,
} from 'three';
import { loadModel, loadProgress } from '../loading';
import { COTTAGE_UPGRADE_WIDTH_SCALE, COTTAGE_WIDE_LEFT_SCALE } from '../layout';
import { Geo, P, Rand } from './artisan';
import { cottage, cypress } from './scenery';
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
  const paneMat = new MeshStandardMaterial({
    color: '#ffe699',
    emissive: '#ffbe55',
    emissiveIntensity: .42,
    roughness: .28,
    flatShading: true,
  });
  glow.push(paneMat);
  const frameGeo = new Geo();
  const windows: readonly [number, number, number, number, number][] = [
    [0.02, 1.35, 0.80, 0.25, 0.31],   // upper center gable arched window
    [-1.24, 0.56, 0.85, 0.26, 0.24],  // left wing arched window
    [1.24, 0.58, 0.81, 0.24, 0.24],   // right wing arched window
    [-0.55, 1.98, 0.17, 0.15, 0.17],  // tower window
  ];
  for (const [x, y, z, w, h] of windows) {
    const pane = new Mesh(new BoxGeometry(w, h, .016), paneMat);
    pane.position.set(x, y, z);
    pane.name = 'lv2-window-pane';
    shell.add(pane);
    const bar = .016, fz = z + .010;
    frameGeo.box(x, y - h / 2, fz, w + bar, bar, .016, P.wooddark);
    frameGeo.box(x, y, fz, bar * .8, h, .014, P.woodmid);
    frameGeo.box(x, y + h * .04, fz, w, bar * .8, .014, P.woodmid);
  }

  // Refined low-poly arched oak double door with stone voussoirs, glowing transom fanlight, hinges & brass rings
  const dz = 1.18, doorBase = .17, doorH = .64, doorW = .46, archY = doorBase + doorH - .10;
  // Curved stone arch surround with keystone
  frameGeo.box(-doorW / 2 - .042, doorBase + (doorH - .10) / 2, dz - .005, .072, doorH - .08, .065, '#e5dccb');
  frameGeo.box(doorW / 2 + .042, doorBase + (doorH - .10) / 2, dz - .005, .072, doorH - .08, .065, '#e5dccb');
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * i / 8, rx = doorW / 2 + .035, ry = .19;
    const vx = Math.cos(a) * rx, vy = archY + Math.sin(a) * ry;
    const keystone = i === 4;
    frameGeo.box(vx, vy, dz - .002 + (keystone ? .012 : 0), keystone ? .085 : .065, keystone ? .095 : .065, .072,
      keystone ? '#efe7d8' : (i % 2 ? '#e5dccb' : '#ddd3c0'), a - Math.PI / 2);
  }
  // Warm oak door leaves + beveled outer stiles/rails + recessed lower panels
  frameGeo.box(-.112, doorBase + (doorH - .12) / 2, dz + .018, .212, doorH - .12, .034, '#8b5532');
  frameGeo.box(.112, doorBase + (doorH - .12) / 2, dz + .018, .212, doorH - .12, .034, '#8b5532');
  for (const sx of [-.112, .112]) {
    frameGeo.box(sx, doorBase + .15, dz + .038, .135, .16, .012, '#704022');
    frameGeo.box(sx, doorBase + .36, dz + .038, .135, .15, .012, '#704022');
    frameGeo.box(sx, doorBase + .15, dz + .044, .095, .11, .008, '#834e2c');
    frameGeo.box(sx, doorBase + .36, dz + .044, .095, .10, .008, '#834e2c');
  }
  frameGeo.box(0, doorBase + (doorH - .12) / 2, dz + .039, .013, doorH - .12, .014, '#542e17');
  frameGeo.box(0, archY, dz + .034, doorW + .01, .026, .028, '#6b3d20');
  // Wrought-iron hinge straps
  for (const hy of [doorBase + .13, doorBase + .41]) {
    frameGeo.box(-.185, hy, dz + .040, .062, .016, .010, '#3e3a38');
    frameGeo.box(.185, hy, dz + .040, .062, .016, .010, '#3e3a38');
  }
  // Brass escutcheons & ring handles
  for (const sx of [-.036, .036]) {
    frameGeo.box(sx, doorBase + .30, dz + .042, .018, .052, .008, '#c99c3e');
    frameGeo.ell(sx, doorBase + .29, dz + .052, .017, .017, .012, '#f0cc6e', 6, 4);
  }
  // Glowing arched transom fanlight above the oak leaves + radial wooden muntins
  const fanlight = new Mesh(new BoxGeometry(doorW - .05, .14, .018), paneMat);
  fanlight.position.set(0, archY + .075, dz + .018);
  fanlight.name = 'lv2-door-fanlight';
  shell.add(fanlight);
  for (const angle of [-.65, 0, .65]) {
    frameGeo.cyl([0, archY + .01, dz + .034], [Math.sin(angle) * .17, archY + .01 + Math.cos(angle) * .14, dz + .034], .008, P.wooddark, 5);
  }

  // Slender twining climbing vines tightly hugging the porch columns and arching over the porch eaves
  const foliageGeo = new Geo(), rand = new Rand(208);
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
        foliageGeo.leaf([b.x, b.y, b.z],
          [b.x + out.x * leafLen, b.y + out.y * leafLen, b.z + out.z * leafLen],
          rand.uniform(.028, .042), rand.choice([P.leaf, P.leaf2, P.leaf3, '#638f47']));
      }
      if (i % 4 === 0) {
        foliageGeo.ell(b.x, b.y + .02, b.z + .035,
          .022, .022, .016, rand.choice([P.white, P.pink, '#fff3c4']), 5, 3);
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
      foliageGeo.ell(fx, fy, fz, .13, .09, .12, rand.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
      foliageGeo.ell(fx, fy + .07, fz, .055, .045, .055, rand.choice([P.pink, P.white, P.yellow, P.purple]), 5, 3);
    }
  }
  const frames = frameGeo.toGroup({ receive: true });
  frames.name = 'lv2-window-frames';
  const foliage = foliageGeo.toGroup({ receive: true });
  foliage.name = 'lv2-cottage-foliage';
  shell.add(frames, foliage);
}

/** Crisp windows, handcrafted oak double door, twining flowering vines, and rear cypresses for cottage-lv3.glb. */
function addLv3ArchitecturalDetails(shell: Group, glow: MeshStandardMaterial[]) {
  const paneMat = new MeshStandardMaterial({
    color: '#ffe699',
    emissive: '#ffbe55',
    emissiveIntensity: .42,
    roughness: .28,
    flatShading: true,
  });
  glow.push(paneMat);
  const frameGeo = new Geo();
  const windows: readonly [number, number, number, number, number][] = [
    [-.08, 1.37, .96, .24, .30],   // upper center gable arched window
    [-.77, .55, .92, .22, .26],    // left wing window
    [1.39, .54, .84, .19, .24],    // right wing window
    [-.72, 1.66, .79, .15, .17],   // left dormer window
    [.55, 1.66, .81, .15, .17],    // right dormer window
  ];
  for (const [x, y, z, w, h] of windows) {
    const pane = new Mesh(new BoxGeometry(w, h, .016), paneMat);
    pane.position.set(x, y, z);
    pane.name = 'lv3-window-pane';
    shell.add(pane);
    const bar = .015, fz = z + .010;
    frameGeo.box(x, y - h / 2, fz, w + bar, bar, .016, P.wooddark);
    frameGeo.box(x, y, fz, bar * .8, h, .014, P.woodmid);
    frameGeo.box(x, y + h * .04, fz, w, bar * .8, .014, P.woodmid);
  }

  // Handcrafted arched oak double door at cottage-lv3 doorway (x = 0.07, z = 0.98)
  const dx = .07, dz = .98, doorBase = .17, doorH = .64, doorW = .44, archY = doorBase + doorH - .10;
  frameGeo.box(dx - doorW / 2 - .038, doorBase + (doorH - .10) / 2, dz - .004, .064, doorH - .08, .06, '#e5dccb');
  frameGeo.box(dx + doorW / 2 + .038, doorBase + (doorH - .10) / 2, dz - .004, .064, doorH - .08, .06, '#e5dccb');
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * i / 8, rx = doorW / 2 + .032, ry = .18;
    const vx = dx + Math.cos(a) * rx, vy = archY + Math.sin(a) * ry;
    const keystone = i === 4;
    frameGeo.box(vx, vy, dz + (keystone ? .012 : 0), keystone ? .08 : .06, keystone ? .09 : .06, .066,
      keystone ? '#efe7d8' : (i % 2 ? '#e5dccb' : '#ddd3c0'), a - Math.PI / 2);
  }
  frameGeo.box(dx - .106, doorBase + (doorH - .12) / 2, dz + .018, .202, doorH - .12, .032, '#8b5532');
  frameGeo.box(dx + .106, doorBase + (doorH - .12) / 2, dz + .018, .202, doorH - .12, .032, '#8b5532');
  for (const sx of [dx - .106, dx + .106]) {
    frameGeo.box(sx, doorBase + .15, dz + .036, .128, .15, .012, '#704022');
    frameGeo.box(sx, doorBase + .35, dz + .036, .128, .14, .012, '#704022');
  }
  frameGeo.box(dx, doorBase + (doorH - .12) / 2, dz + .038, .013, doorH - .12, .014, '#542e17');
  frameGeo.box(dx, archY, dz + .034, doorW + .01, .024, .026, '#6b3d20');
  for (const sx of [dx - .034, dx + .034]) {
    frameGeo.box(sx, doorBase + .29, dz + .040, .016, .048, .008, '#c99c3e');
    frameGeo.ell(sx, doorBase + .28, dz + .050, .016, .016, .012, '#f0cc6e', 6, 4);
  }
  const fanlight = new Mesh(new BoxGeometry(doorW - .05, .13, .016), paneMat);
  fanlight.position.set(dx, archY + .07, dz + .018);
  fanlight.name = 'lv3-door-fanlight';
  shell.add(fanlight);

  // Twining flowering vines framing the front gable and doorway + terrace flowerbeds + rear cypresses
  const foliageGeo = new Geo(), rand = new Rand(312);
  const vinePaths: Vector3[][] = [
    [
      new Vector3(dx - .42, .22, 1.04), new Vector3(dx - .46, .48, 1.01), new Vector3(dx - .42, .74, 1.03),
      new Vector3(dx - .34, .96, 1.02), new Vector3(dx - .16, 1.06, 1.00), new Vector3(dx + .04, 1.05, 1.00),
    ],
    [
      new Vector3(dx + .42, .22, 1.04), new Vector3(dx + .46, .48, 1.01), new Vector3(dx + .42, .74, 1.03),
      new Vector3(dx + .34, .96, 1.02), new Vector3(dx + .16, 1.06, 1.00),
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
        foliageGeo.leaf([b.x, b.y, b.z],
          [b.x + out.x * leafLen, b.y + out.y * leafLen, b.z + out.z * leafLen],
          rand.uniform(.026, .038), rand.choice([P.leaf, P.leaf2, P.leaf3, '#638f47']));
      }
      if (i % 4 === 0) {
        foliageGeo.ell(b.x, b.y + .02, b.z + .032, .022, .022, .016,
          rand.choice([P.white, P.pink, '#fff3c4']), 5, 3);
      }
    }
  }
  for (const [fx, fy, fz] of [
    [-1.35, .20, 1.48], [-.98, .20, 1.52], [-.66, .20, 1.52],
    [.76, .20, 1.52], [1.10, .20, 1.50], [1.44, .20, 1.46],
  ] as const) {
    foliageGeo.ell(fx, fy, fz, .13, .09, .12, rand.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
    foliageGeo.ell(fx, fy + .07, fz, .055, .045, .055, rand.choice([P.pink, P.white, P.yellow, P.purple]), 5, 3);
  }
  for (const [x, z, s] of [
    [-2.05, -.32, .56], [-1.50, -.86, .64], [1.92, -.42, .56], [1.30, -.88, .50],
  ] as const) {
    cypress(foliageGeo, rand, x, z, s, false);
  }
  const frames = frameGeo.toGroup({ receive: true });
  frames.name = 'lv3-window-frames';
  const foliage = foliageGeo.toGroup({ receive: true });
  foliage.name = 'lv3-cottage-foliage';
  shell.add(frames, foliage);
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
  material.onBeforeCompile = shader => {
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
          if (low) material.flatShading = true;
          lightLv3Panes(object, material, wide && low ? doorX : undefined);
          glow.push(material);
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
      const body = new Mesh(new BoxGeometry(box.max.x - box.min.x - .2, box.max.y - .2, d.z - box.min.z), ghost);
      body.position.set((box.min.x + box.max.x) / 2, (box.max.y - .2) / 2, (box.min.z + d.z) / 2);
      body.visible = true; body.userData.homeShell = true;
      const door = new Mesh(new BoxGeometry(d.width, d.height, .16), ghost);
      door.position.set(d.x, floor + d.height / 2, d.z + .09);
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
    for (const material of this.shellGlow) material.emissiveIntensity = night ? 1.6 : (this.displayedShell === 'lv2' || this.displayedShell === 'lv3' ? .42 : 0);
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
