// The floating island: terrain, cottage, fence, lanterns, tree, sea, distant islets, sky and the
// time-of-day lighting. Plants and signs are added by the caller through plot anchors.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, Object3D, MeshStandardMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, Shape, ExtrudeGeometry, ConeGeometry, IcosahedronGeometry, DodecahedronGeometry, PlaneGeometry, SphereGeometry,
  OctahedronGeometry, BufferGeometry, Color, Vector3, DirectionalLight, HemisphereLight, PointLight, Fog,
  ShaderMaterial, BackSide, Points, PointsMaterial, Float32BufferAttribute, Raycaster, Vector2, DoubleSide,
  ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, CanvasTexture, MathUtils,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { paint, jitter, place, merge, rng, Rng } from './lowpoly';
import { ROWS, COLS, PLOTS } from '../sim';

export const PITCH = 1.23;             // distance between plot centres
export const PLOT = 1.05;              // plot size
export const GARDEN_Z = 0.7;           // garden centre z
export const plotCenter = (i: number) => new Vector3(((i % COLS) - (COLS - 1) / 2) * PITCH, 0.2, GARDEN_Z + (Math.floor(i / COLS) - (ROWS - 1) / 2) * PITCH);

const flat = (opts: Record<string, unknown> = {}) => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, ...opts });

// ---------- time of day ----------
interface Pal { skyTop: string; skyHorizon: string; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number; sea: string; glow: number; stars: number; exposure: number }
const KEYS: [number, Pal][] = [
  [0, { skyTop: '#0b1430', skyHorizon: '#24345e', sun: '#9fb4ff', sunI: 0.8, hemiSky: '#6a7fb8', hemiGround: '#262c48', hemiI: 0.95, sea: '#16284a', glow: 1, stars: 1, exposure: 1.05 }],
  [5, { skyTop: '#121c3e', skyHorizon: '#3a3f6e', sun: '#a9b8ff', sunI: 0.75, hemiSky: '#7383b8', hemiGround: '#2a2c44', hemiI: 0.95, sea: '#1b2c50', glow: 1, stars: 0.7, exposure: 1.05 }],
  [6.5, { skyTop: '#5a79b8', skyHorizon: '#f2a98a', sun: '#ffb38a', sunI: 1.6, hemiSky: '#c9b6d6', hemiGround: '#5a4a48', hemiI: 0.9, sea: '#4f6fa0', glow: 0.4, stars: 0, exposure: 1 }],
  [9, { skyTop: '#5ea2e6', skyHorizon: '#cfe6f5', sun: '#fff4dc', sunI: 2.6, hemiSky: '#cfe6ff', hemiGround: '#6b7a4f', hemiI: 1.1, sea: '#3f8ac2', glow: 0, stars: 0, exposure: 1 }],
  [15.5, { skyTop: '#5d9ee2', skyHorizon: '#d6e9f2', sun: '#fff0d0', sunI: 2.5, hemiSky: '#cfe3ff', hemiGround: '#6f7a50', hemiI: 1.05, sea: '#3d86bf', glow: 0, stars: 0, exposure: 1 }],
  [18, { skyTop: '#6f86c4', skyHorizon: '#ffb070', sun: '#ffb062', sunI: 2.4, hemiSky: '#f0c9a8', hemiGround: '#6a5040', hemiI: 0.95, sea: '#5577a8', glow: 0.25, stars: 0, exposure: 1.02 }],
  [19.5, { skyTop: '#3d3f78', skyHorizon: '#e07a6a', sun: '#ff8a5c', sunI: 1.1, hemiSky: '#a88aa8', hemiGround: '#3a3040', hemiI: 0.8, sea: '#34436e', glow: 0.8, stars: 0.2, exposure: 1.05 }],
  [21, { skyTop: '#0e1838', skyHorizon: '#2c3766', sun: '#9fb4ff', sunI: 0.8, hemiSky: '#6a7fb8', hemiGround: '#262c48', hemiI: 0.95, sea: '#16284a', glow: 1, stars: 1, exposure: 1.05 }],
  [24, { skyTop: '#0b1430', skyHorizon: '#24345e', sun: '#9fb4ff', sunI: 0.8, hemiSky: '#6a7fb8', hemiGround: '#262c48', hemiI: 0.95, sea: '#16284a', glow: 1, stars: 1, exposure: 1.05 }],
];
const ca = new Color(), cb = new Color();
function palette(hour: number): Pal {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= hour) i++;
  const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1];
  const t = MathUtils.clamp((hour - h0) / (h1 - h0), 0, 1);
  const mix = (x: string, y: string) => '#' + ca.set(x).lerp(cb.set(y), t).getHexString();
  const num = (x: number, y: number) => x + (y - x) * t;
  return {
    skyTop: mix(a.skyTop, b.skyTop), skyHorizon: mix(a.skyHorizon, b.skyHorizon), sun: mix(a.sun, b.sun), sunI: num(a.sunI, b.sunI),
    hemiSky: mix(a.hemiSky, b.hemiSky), hemiGround: mix(a.hemiGround, b.hemiGround), hemiI: num(a.hemiI, b.hemiI), sea: mix(a.sea, b.sea),
    glow: num(a.glow, b.glow), stars: num(a.stars, b.stars), exposure: num(a.exposure, b.exposure),
  };
}

// ---------- terrain helpers ----------
/** A cylinder whose outline follows radius(angle); top at y0+h. */
function blobRing(R: (a: number) => number, rTop: number, rBot: number, y0: number, h: number, segs: number, hSegs = 1): BufferGeometry {
  const g = new CylinderGeometry(rTop, rBot, h, segs, hSegs);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), d = Math.hypot(x, z);
    if (d > 1e-4) { const k = R(Math.atan2(z, x)); pos.setX(i, x * k); pos.setZ(i, z * k); }
    pos.setY(i, pos.getY(i) + y0 + h / 2);
  }
  return g;
}

function islandOutline(r: Rng, rx: number, rz: number) {
  const bumps = Array.from({ length: 5 }, () => [r() * Math.PI * 2, 0.04 + r() * 0.06, 2 + Math.floor(r() * 4)]);
  return (a: number) => {
    let k = 1;
    for (const [ph, amp, f] of bumps) k += amp * Math.sin(a * f + ph);
    return k * Math.hypot(rx * Math.cos(a), rz * Math.sin(a)) / Math.max(rx, rz) * Math.max(rx, rz) / 1;
  };
}

/** A whole floating island chunk, merged; `size` scales everything. */
function islandGeometry(r: Rng, rx: number, rz: number, depth: number): BufferGeometry {
  const R = islandOutline(r, rx, rz);
  const parts: BufferGeometry[] = [];
  parts.push(paint(blobRing(R, 1, 1, -0.32, 0.32, 22), '#7fbf54', 0.05, r));                    // grass cap
  parts.push(paint(blobRing((a) => R(a) * 1.0, 1.0, 0.985, -0.42, 0.1, 22), '#6aa646', 0.05, r)); // grass lip
  parts.push(paint(jitter(blobRing(R, 0.985, 0.95, -1.0, 0.58, 20), 0.08, r, true), '#8b6a46', 0.08, r)); // soil band
  parts.push(paint(jitter(blobRing(R, 0.95, 0.8, -1.0 - depth * 0.45, depth * 0.45, 16, 2), 0.25, r), '#b3a892', 0.1, r)); // cliff
  // Underside: a few hanging cones of rock
  const under = (ox: number, oz: number, rad: number, len: number, col: string) => {
    const c = jitter(new ConeGeometry(rad, len, 7, 2), rad * 0.18, r);
    place(c, [ox, -1.0 - depth * 0.45 - len / 2 + 0.2, oz], [Math.PI, r() * 3, 0]);
    parts.push(paint(c, col, 0.1, r));
  };
  const big = Math.min(rx, rz);
  under(0, 0, big * 0.82, depth * 1.1, '#9d9384');
  for (let k = 0; k < 4; k++) {
    const a = r() * Math.PI * 2, d = big * (0.35 + r() * 0.3);
    under(Math.cos(a) * d, Math.sin(a) * d, big * (0.2 + r() * 0.15), depth * (0.5 + r() * 0.5), '#8f8678');
  }
  return merge(parts);
}

function tree(r: Rng, scale = 1): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const trunk = place(jitter(new CylinderGeometry(0.16, 0.26, 2.0, 6, 2), 0.04, r), [0, 1.0, 0]);
  parts.push(paint(trunk, '#7a5434', 0.08, r));
  const greens = ['#4f9a3f', '#5aa846', '#468a38', '#64b04c'];
  for (let k = 0; k < 6; k++) {
    const a = r() * Math.PI * 2, d = k === 0 ? 0 : 0.5 + r() * 0.45;
    const blob = jitter(new IcosahedronGeometry(0.75 + r() * 0.35, 0), 0.08, r);
    place(blob, [Math.cos(a) * d, 2.2 + r() * 0.7 + (k === 0 ? 0.45 : 0), Math.sin(a) * d], [r(), r(), r()]);
    parts.push(paint(blob, greens[k % greens.length], 0.08, r));
  }
  const g = merge(parts);
  g.scale(scale, scale, scale);
  return g;
}

function bush(r: Rng, s = 1, col = '#5aa846'): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const b = jitter(new IcosahedronGeometry(0.28 + r() * 0.12, 0), 0.04, r);
    place(b, [(r() - 0.5) * 0.4, 0.2 + r() * 0.1, (r() - 0.5) * 0.4], [r(), r(), r()]);
    parts.push(paint(b, col, 0.1, r));
  }
  const g = merge(parts); g.scale(s, s, s); return g;
}

// ---------- the world ----------
export interface Pick { kind: 'plot' | 'sign'; plot: number; id?: string }

export class World {
  renderer: WebGLRenderer;
  scene = new Scene();
  camera: PerspectiveCamera;
  controls: OrbitControls;
  private sun = new DirectionalLight('#ffffff', 2);
  private hemi = new HemisphereLight('#cfe6ff', '#6b7a4f', 1);
  private lampLights: PointLight[] = [];
  private glowMat = new MeshStandardMaterial({ color: '#2a2418', emissive: '#ffcf7a', emissiveIntensity: 0, flatShading: true });
  private windowMat = new MeshStandardMaterial({ color: '#3a3226', emissive: '#ffc66e', emissiveIntensity: 0, flatShading: true });
  private skyMat: ShaderMaterial;
  private stars: Points;
  private sea: Mesh;
  private seaBase: Float32Array;
  private clouds = new Group();
  private soil: Mesh[] = [];
  private soilMats: MeshStandardMaterial[] = [];
  plants: (Object3D | null)[] = Array(PLOTS).fill(null);
  private plantSway: { obj: Object3D; phase: number; amp: number }[] = [];
  private signs = new Group();
  private hover = -1;
  private ray = new Raycaster();
  private lighthouseLamp!: Mesh;
  private fx: { obj: Object3D; t: number; life: number; vy: number[] }[] = [];
  hourOverride: number | null = null;

  constructor(private canvasParent: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    canvasParent.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(32, 1, 0.5, 900);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0.6, 0.4, 0.8);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 11;
    this.controls.maxDistance = 46;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.32;
    this.controls.rotateSpeed = 0.6;
    this.camera.position.set(12, 8.8, 17);

    this.scene.fog = new Fog('#cfe6f5', 110, 480);
    this.skyMat = this.makeSky();
    this.stars = this.makeStars();
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 80;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;

    this.buildIsland();
    this.sea = this.makeSea();
    this.seaBase = (this.sea.geometry.getAttribute('position').array as Float32Array).slice();
    this.buildDistant();
    this.scene.add(this.clouds, this.signs);
    this.buildClouds();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.applyTime(true);
  }

  // ---------- construction ----------
  private makeSky() {
    const mat = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new Color() }, horizon: { value: new Color() }, sunDir: { value: new Vector3(0, 1, 0) }, sunCol: { value: new Color() }, glow: { value: 0 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, -0.2, 1.0); vec3 c = mix(horizon, top, pow(max(h,0.0), 0.55));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          c += sunCol * (pow(s, 600.0) * 1.6 + pow(s, 12.0) * 0.35 * (1.0 - glow*0.6));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new Mesh(new SphereGeometry(400, 32, 16), mat);
    dome.renderOrder = -1;
    this.scene.add(dome);
    return mat;
  }

  private makeStars() {
    const r = rng(99), pts: number[] = [];
    for (let i = 0; i < 700; i++) {
      const a = r() * Math.PI * 2, y = 0.08 + r() * 0.92, d = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * d * 380, y * 380, Math.sin(a) * d * 380);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    const s = new Points(g, new PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.scene.add(s);
    return s;
  }

  private makeSea() {
    const g = new PlaneGeometry(900, 900, 70, 70);
    g.rotateX(-Math.PI / 2);
    const geo = g.toNonIndexed(); g.dispose();
    const m = new Mesh(geo, new MeshStandardMaterial({ color: '#3f8ac2', emissive: '#3f8ac2', emissiveIntensity: 0.35, flatShading: true, roughness: 0.35, metalness: 0.1 }));
    m.position.y = -17;
    this.scene.add(m);
    return m;
  }

  private add(geo: BufferGeometry, mat = flat(), cast = true, receive = true) {
    const m = new Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = receive;
    this.scene.add(m);
    return m;
  }

  private buildIsland() {
    const r = rng(2026);
    const ground = islandGeometry(r, 9.2, 8.0, 5.5);
    this.add(ground, flat(), false, true);

    const parts: BufferGeometry[] = [];
    // Garden bed: a tan dirt yard under the plots
    const yard = place(new BoxGeometry(COLS * PITCH + 0.5, 0.06, ROWS * PITCH + 0.5), [0, 0.03, GARDEN_Z]);
    parts.push(paint(yard, '#b89a6e', 0.04, r));
    // Fence around the garden with a gap at the front for the path
    const hx = (COLS * PITCH) / 2 + 0.55, hz = (ROWS * PITCH) / 2 + 0.55, wood = '#a0703f';
    const post = (x: number, z: number) => parts.push(paint(place(new BoxGeometry(0.16, 0.8, 0.16), [x, 0.4, z]), wood, 0.1, r)),
      rail = (x0: number, z0: number, x1: number, z1: number) => {
        const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0);
        for (const y of [0.32, 0.62]) parts.push(paint(place(new BoxGeometry(len, 0.08, 0.06), [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, -ang, 0]), '#b5824b', 0.08, r));
      };
    const corners: [number, number][] = [[-hx, GARDEN_Z - hz], [hx, GARDEN_Z - hz], [hx, GARDEN_Z + hz], [-hx, GARDEN_Z + hz]];
    const edge = (a: [number, number], b: [number, number], gap = false) => {
      const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.15);
      const at = (k: number): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      for (let k = 0; k <= n; k++) {
        const [x, z] = at(k);
        if (!(gap && Math.abs(x) < 0.5)) post(x, z);
        if (k === n) continue;
        const [x2, z2] = at(k + 1);
        if (gap && Math.min(Math.abs(x), Math.abs(x2)) < 0.62) continue; // leave the gate open
        rail(x, z, x2, z2);
      }
    };
    edge(corners[0], corners[1]); edge(corners[1], corners[2]); edge(corners[2], corners[3], true); edge(corners[3], corners[0]);
    // Stepping stones from the gate toward the front edge
    for (let k = 0; k < 4; k++) {
      const st = jitter(new CylinderGeometry(0.34, 0.38, 0.12, 7), 0.03, r);
      place(st, [(r() - 0.5) * 0.3, 0.06, GARDEN_Z + hz + 0.7 + k * 0.85], [0, r() * 3, 0]);
      parts.push(paint(st, '#c9c4b8', 0.06, r));
    }
    // Stones along the path to the cottage
    for (let k = 0; k < 5; k++) {
      const st = jitter(new CylinderGeometry(0.3, 0.34, 0.1, 6), 0.03, r);
      place(st, [-hx - 0.6 - k * 0.5, 0.05, GARDEN_Z - hz + 0.4 - k * 0.55], [0, r() * 3, 0]);
      parts.push(paint(st, '#c9c4b8', 0.06, r));
    }
    // Rocks, bushes and grass tufts around the island
    const scatter = (n: number, minR: number, maxR: number, fn: (x: number, z: number) => void) => {
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2, d = minR + r() * (maxR - minR), x = Math.cos(a) * d * 1.1, z = Math.sin(a) * d * 0.95;
        if (Math.abs(x) < hx + 0.6 && Math.abs(z - GARDEN_Z) < hz + 0.6) continue;
        if (Math.hypot(x + 5.4, z + 3.3) < 2.6 || Math.hypot(x - 5.0, z + 3.6) < 1.2) continue;
        fn(x, z);
      }
    };
    scatter(16, 5.0, 7.8, (x, z) => parts.push(place(bush(r, 0.8 + r() * 0.6, ['#5aa846', '#4f9a3f', '#6db552'][Math.floor(r() * 3)]), [x, 0, z])));
    scatter(14, 6.5, 8.2, (x, z) => {
      const rock = jitter(new DodecahedronGeometry(0.3 + r() * 0.35, 0), 0.06, r);
      parts.push(paint(place(rock, [x, 0.1, z], [r(), r(), r()], [1, 0.6, 1]), '#b3ab9c', 0.08, r));
    });
    scatter(40, 4.6, 8.0, (x, z) => {
      for (let b = 0; b < 3; b++) {
        const blade = new ConeGeometry(0.05, 0.3 + r() * 0.2, 3);
        parts.push(paint(place(blade, [x + (r() - 0.5) * 0.2, 0.15, z + (r() - 0.5) * 0.2], [(r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5]), '#69ad48', 0.12, r));
      }
    });
    // little wild flowers in the grass
    scatter(30, 4.8, 8.2, (x, z) => {
      const f = new OctahedronGeometry(0.07, 0);
      parts.push(paint(place(f, [x, 0.16, z]), ['#fff5d6', '#ffd1e0', '#ffe066', '#c9b8ff'][Math.floor(r() * 4)], 0.05, r));
      parts.push(paint(place(new CylinderGeometry(0.012, 0.012, 0.16, 3), [x, 0.08, z]), '#5c9a3c', 0, r));
    });
    // Stone blocks along the rim
    const R = islandOutline(rng(2026), 9.2, 8.0);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2 + r() * 0.1;
      if (r() < 0.3) continue;
      const d = R(a) * 0.97;
      const st = jitter(new BoxGeometry(0.7 + r() * 0.5, 0.45 + r() * 0.3, 0.6 + r() * 0.3), 0.06, r);
      parts.push(paint(place(st, [Math.cos(a) * d, -0.05, Math.sin(a) * d], [r() * 0.2, -a, r() * 0.2]), ['#b8b0a0', '#a8a090', '#c4bcab'][k % 3], 0.07, r));
    }
    // Tree, back right
    parts.push(place(tree(r, 1.15), [5.2, 0, -3.5]));
    parts.push(place(tree(r, 0.8), [6.6, 0, -1.4]));
    this.add(merge(parts));

    this.buildCottage(r);
    this.buildLanterns(r);
    this.buildBridge(r);
    this.buildPlots();
  }

  private buildCottage(r: Rng) {
    const parts: BufferGeometry[] = [];
    const w = 3.2, d = 2.6, h = 2.0;
    parts.push(paint(place(new BoxGeometry(w, h, d), [0, h / 2 + 0.2, 0]), '#efe2c8', 0.04, r));        // walls
    parts.push(paint(place(new BoxGeometry(w + 0.2, 0.22, d + 0.2), [0, 0.11, 0]), '#b9b2a2', 0.05, r)); // stone base
    // gable roof: a triangular prism with overhang, and cream gable ends under it
    const gable = (half: number, rise: number, len: number) => {
      const sh = new Shape();
      sh.moveTo(-half, 0); sh.lineTo(half, 0); sh.lineTo(0, rise); sh.lineTo(-half, 0);
      const g = new ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
      g.translate(0, 0, -len / 2);
      g.rotateY(Math.PI / 2);
      return g;
    };
    parts.push(paint(place(gable(d / 2, 1.0, w), [0, h + 0.2, 0]), '#efe2c8', 0.03, r));
    const roofL = new BoxGeometry(w + 0.5, 0.14, Math.hypot(d / 2 + 0.35, 1.25));
    const pitch = Math.atan2(1.25, d / 2 + 0.35);
    parts.push(paint(place(roofL.clone(), [0, h + 0.2 + 0.62, (d / 2 + 0.35) / 2 - 0.02], [pitch, 0, 0]), '#c85a3a', 0.08, r));
    parts.push(paint(place(roofL, [0, h + 0.2 + 0.62, -(d / 2 + 0.35) / 2 + 0.02], [-pitch, 0, 0]), '#b94f32', 0.08, r));
    parts.push(paint(place(new BoxGeometry(0.4, 1.1, 0.4), [0.8, h + 1.35, -0.45]), '#b9b2a2', 0.06, r)); // chimney
    parts.push(paint(place(new BoxGeometry(0.62, 1.15, 0.08), [0.5, 0.78, d / 2 + 0.02]), '#8a5a34', 0.05, r)); // door
    // porch deck and two little steps
    parts.push(paint(place(new BoxGeometry(w + 0.2, 0.12, 1.2), [0, 0.18, d / 2 + 0.65]), '#b07c48', 0.08, r));
    for (const x of [-1.5, 1.5]) parts.push(paint(place(new BoxGeometry(0.12, 1.9, 0.12), [x, 1.1, d / 2 + 1.15]), '#9a6a3c', 0.06, r));
    parts.push(paint(place(new BoxGeometry(w + 0.3, 0.08, 1.3), [0, 2.0, d / 2 + 0.75], [0.25, 0, 0]), '#d9b98a', 0.05, r)); // awning
    // flower pots on the porch
    for (const x of [-1.2, -0.4]) {
      parts.push(paint(place(new CylinderGeometry(0.16, 0.12, 0.24, 6), [x, 0.36, d / 2 + 0.95]), '#c0703e', 0.05, r));
      parts.push(place(bush(r, 0.5, '#5aa846'), [x, 0.4, d / 2 + 0.95]));
    }
    const g = merge(parts);
    const house = new Mesh(g, flat());
    house.castShadow = true; house.receiveShadow = true;
    const grp = new Group();
    grp.add(house);
    // windows glow at night
    for (const [x, z, ry] of [[-0.8, d / 2 + 0.03, 0], [w / 2 + 0.03, 0, Math.PI / 2], [-w / 2 - 0.03, -0.3, Math.PI / 2]] as const) {
      const win = new Mesh(new BoxGeometry(0.62, 0.62, 0.06), this.windowMat);
      win.position.set(x, 1.35, z); win.rotation.y = ry;
      const frame = new Mesh(paint(new BoxGeometry(0.76, 0.76, 0.04), '#8a5a34', 0.03, r), flat());
      frame.position.copy(win.position); frame.rotation.y = ry; frame.position.add(new Vector3(0, 0, 0).set(ry ? -Math.sign(x) * 0.01 : 0, 0, ry ? 0 : -0.01));
      grp.add(frame, win);
    }
    grp.position.set(-5.4, 0, -3.3);
    grp.rotation.y = 0.55;
    this.scene.add(grp);
    const lamp = new PointLight('#ffb760', 0, 7, 1.6);
    lamp.position.set(-4.6, 1.6, -1.9);
    this.scene.add(lamp);
    this.lampLights.push(lamp);
  }

  private buildLanterns(r: Rng) {
    const hx = (COLS * PITCH) / 2 + 0.85, hz = (ROWS * PITCH) / 2 + 0.85;
    const spots: [number, number][] = [[-hx, GARDEN_Z - hz], [hx, GARDEN_Z - hz], [hx, GARDEN_Z + hz], [-hx, GARDEN_Z + hz]];
    const parts: BufferGeometry[] = [];
    for (const [x, z] of spots) {
      parts.push(paint(place(new BoxGeometry(0.14, 1.3, 0.14), [x, 0.65, z]), '#6b4a2c', 0.06, r));
      parts.push(paint(place(new BoxGeometry(0.42, 0.08, 0.42), [x, 1.36, z]), '#3a3530', 0.05, r));
      parts.push(paint(place(new ConeGeometry(0.3, 0.22, 4), [x, 1.84, z], [0, Math.PI / 4, 0]), '#3a3530', 0.05, r));
      const glass = new Mesh(new BoxGeometry(0.3, 0.38, 0.3), this.glowMat);
      glass.position.set(x, 1.6, z);
      this.scene.add(glass);
    }
    const posts = new Mesh(merge(parts), flat());
    posts.castShadow = true;
    this.scene.add(posts);
    for (const [x, z] of [spots[2], spots[0]]) {
      const l = new PointLight('#ffc070', 0, 8, 1.5);
      l.position.set(x, 1.6, z);
      this.scene.add(l);
      this.lampLights.push(l);
    }
  }

  private buildBridge(r: Rng) {
    // a little rope bridge off the front-right edge to a tiny islet
    const parts: BufferGeometry[] = [];
    const a = new Vector3(6.9, 0.0, 3.6), b = new Vector3(10.4, -0.7, 6.1);
    const n = 9, dir = b.clone().sub(a), ang = Math.atan2(dir.z, dir.x);
    for (let k = 0; k <= n; k++) {
      const t = k / n, p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * 0.55;
      parts.push(paint(place(new BoxGeometry(0.22, 0.06, 0.9), [p.x, p.y, p.z], [0, -ang, (r() - 0.5) * 0.08]), '#b07c48', 0.12, r));
    }
    const islet = islandGeometry(r, 1.9, 1.6, 2.0);
    islet.translate(11.7, -0.75, 7.2);
    parts.push(islet);
    parts.push(place(tree(r, 0.55), [12.2, -0.75, 7.4]));
    parts.push(place(bush(r, 0.8), [11.1, -0.75, 7.9]));
    const m = new Mesh(merge(parts), flat());
    m.castShadow = true; m.receiveShadow = true;
    this.scene.add(m);
  }

  private buildDistant() {
    const r = rng(77);
    const parts: BufferGeometry[] = [];
    const isl = (x: number, y: number, z: number, s: number, deco: (p: BufferGeometry[]) => void) => {
      const g = islandGeometry(r, 4 * s, 3.4 * s, 3 * s);
      g.translate(x, y, z);
      parts.push(g);
      deco(parts);
    };
    isl(-34, -3, -30, 1.1, (p) => {
      // lighthouse
      p.push(paint(place(new CylinderGeometry(0.55, 0.85, 4.2, 8), [-33, -0.9, -30.5]), '#f2efe8', 0.04, r));
      for (const y of [-1.8, 0.0]) p.push(paint(place(new CylinderGeometry(0.66, 0.72, 0.45, 8), [-33, y, -30.5]), '#c6463a', 0.04, r));
      p.push(paint(place(new ConeGeometry(0.8, 0.9, 8), [-33, 2.25, -30.5]), '#c6463a', 0.04, r));
      p.push(paint(place(new BoxGeometry(2.4, 1.4, 1.8), [-35.2, -2.3, -29.4]), '#e8dcc4', 0.04, r));
      p.push(paint(place(new ConeGeometry(1.7, 1.0, 4), [-35.2, -1.1, -29.4], [0, Math.PI / 4, 0]), '#c85a3a', 0.05, r));
    });
    isl(31, -6, -33, 0.9, (p) => { p.push(place(tree(r, 1.0), [31, -6, -33])); p.push(place(tree(r, 0.7), [33, -6, -32])); });
    isl(38, -4, 8, 0.7, (p) => p.push(place(tree(r, 0.8), [38, -4, 8])));
    isl(-38, -8, 16, 0.8, (p) => p.push(place(bush(r, 2), [-38, -8, 16])));
    this.add(merge(parts), flat(), false, false);
    this.lighthouseLamp = new Mesh(new SphereGeometry(0.42, 8, 6), new MeshBasicMaterial({ color: '#fff3c0', fog: false }));
    this.lighthouseLamp.position.set(-33, 1.55, -30.5);
    this.scene.add(this.lighthouseLamp);
  }

  private buildClouds() {
    const r = rng(5);
    const mat = new MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, transparent: true, opacity: 0.92 });
    for (let k = 0; k < 9; k++) {
      const parts: BufferGeometry[] = [];
      for (let b = 0; b < 4; b++) parts.push(place(new IcosahedronGeometry(1.4 + r() * 1.4, 0), [b * 1.6 + r(), r() * 0.8, r() * 1.2]));
      const geo = merge(parts.map((g) => paint(g, '#ffffff', 0.03, r)));
      const c = new Mesh(geo, mat);
      const a = r() * Math.PI * 2, d = 45 + r() * 50;
      c.position.set(Math.cos(a) * d, 6 + r() * 14, Math.sin(a) * d);
      c.scale.setScalar(0.8 + r());
      this.clouds.add(c);
    }
  }

  private buildPlots() {
    for (let i = 0; i < PLOTS; i++) {
      const mat = new MeshStandardMaterial({ color: '#7a5a40', flatShading: true, roughness: 1 });
      const g = jitter(new BoxGeometry(PLOT, 0.2, PLOT, 2, 1, 2), 0.02, rng(i + 1), true);
      const m = new Mesh(g, mat);
      const c = plotCenter(i);
      m.position.set(c.x, 0.1, c.z);
      m.receiveShadow = true;
      m.userData.plot = i;
      this.scene.add(m);
      this.soil.push(m);
      this.soilMats.push(mat);
    }
  }

  // ---------- plots, plants, signs ----------
  setSoil(i: number, state: 'dry' | 'wet' | 'empty') {
    const c = state === 'wet' ? '#4f3726' : state === 'dry' ? '#87664a' : '#7a5a40';
    this.soilMats[i].color.set(c);
    this.soilMats[i].emissive.set(i === this.hover ? '#3a2a10' : '#000000');
  }

  highlight(i: number) {
    if (this.hover === i) return;
    const old = this.hover;
    this.hover = i;
    if (old >= 0) this.soilMats[old].emissive.set('#000000');
    if (i >= 0) this.soilMats[i].emissive.set('#4a3510');
  }

  setPlant(i: number, obj: Object3D | null, height = 0.5) {
    const old = this.plants[i];
    if (old) {
      this.scene.remove(old);
      old.traverse((o) => { if ((o as Mesh).geometry) (o as Mesh).geometry.dispose(); });
      this.plantSway = this.plantSway.filter((s) => s.obj !== old);
    }
    this.plants[i] = obj;
    if (!obj) return;
    const c = plotCenter(i);
    obj.position.set(c.x, 0.2, c.z);
    this.scene.add(obj);
    this.plantSway.push({ obj, phase: i * 1.7, amp: 0.02 + Math.min(0.03, height * 0.02) });
  }

  setSigns(list: { id: string; plot: number; text: string; unread: boolean }[]) {
    for (const c of [...this.signs.children]) { this.signs.remove(c); c.traverse((o) => { const m = o as Mesh; if (m.geometry) m.geometry.dispose(); }); }
    for (const s of list) {
      const g = new Group();
      const wood = new MeshStandardMaterial({ color: '#a8743f', flatShading: true, roughness: 0.9 });
      const post = new Mesh(new BoxGeometry(0.06, 0.5, 0.06), wood);
      post.position.y = 0.25;
      const tex = signTexture(s.text);
      const board = new Mesh(new BoxGeometry(0.62, 0.42, 0.05), [wood, wood, wood, wood, new MeshStandardMaterial({ map: tex, roughness: 0.9 }), wood]);
      board.position.y = 0.6;
      board.rotation.x = -0.12;
      post.castShadow = board.castShadow = true;
      g.add(post, board);
      if (s.unread) {
        const heart = new Mesh(new OctahedronGeometry(0.09, 0), new MeshStandardMaterial({ color: '#ff6b8a', emissive: '#ff3d6a', emissiveIntensity: 0.6, flatShading: true }));
        heart.position.y = 0.98;
        heart.userData.bob = true;
        g.add(heart);
      }
      const c = plotCenter(s.plot);
      g.position.set(c.x + PLOT * 0.42, 0.2, c.z + PLOT * 0.42);
      g.rotation.y = -0.35;
      g.userData.sign = s.id; g.userData.plot = s.plot;
      g.traverse((o) => { o.userData.sign = s.id; o.userData.plot = s.plot; });
      this.signs.add(g);
    }
  }

  splash(i: number) {
    const c = plotCenter(i);
    const g = new Group();
    const mat = new MeshStandardMaterial({ color: '#8fd3ff', emissive: '#4aa8e8', emissiveIntensity: 0.5, transparent: true, opacity: 0.9 });
    const vy: number[] = [];
    for (let k = 0; k < 14; k++) {
      const d = new Mesh(new OctahedronGeometry(0.045, 0), mat);
      d.position.set((Math.random() - 0.5) * 0.7, 1.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.7);
      vy.push(-1.5 - Math.random() * 2);
      g.add(d);
    }
    g.position.set(c.x, 0.2, c.z);
    this.scene.add(g);
    this.fx.push({ obj: g, t: 0, life: 0.9, vy });
  }

  pick(clientX: number, clientY: number): Pick | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const targets: Object3D[] = [...this.signs.children, ...this.soil, ...this.plants.filter(Boolean) as Object3D[]];
    const hits = this.ray.intersectObjects(targets, true);
    for (const h of hits) {
      let o: Object3D | null = h.object;
      while (o && o.userData.plot === undefined && o.userData.sign === undefined) o = o.parent;
      if (!o) continue;
      if (o.userData.sign) return { kind: 'sign', plot: o.userData.plot, id: o.userData.sign };
      return { kind: 'plot', plot: o.userData.plot };
    }
    return null;
  }

  // ---------- frame ----------
  resize() {
    const w = this.canvasParent.clientWidth, h = this.canvasParent.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // keep roughly the same slice of island in view on any screen shape: portrait screens move the camera back
    this.camera.fov = w < h ? 40 : 32;
    this.camera.updateProjectionMatrix();
    const hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(this.camera.fov) / 2) * this.camera.aspect);
    const halfW = w < h ? 6.8 : 10;
    const dist = MathUtils.clamp(halfW / Math.tan(hfov / 2), 18, 52);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
    this.controls.maxDistance = Math.max(46, dist + 8);
  }

  private lastPal = -1;
  applyTime(force = false) {
    const d = new Date();
    const hour = this.hourOverride ?? d.getHours() + d.getMinutes() / 60;
    if (!force && Math.abs(hour - this.lastPal) < 0.02) return;
    this.lastPal = hour;
    const p = palette(hour);
    this.skyMat.uniforms.top.value.set(p.skyTop);
    this.skyMat.uniforms.horizon.value.set(p.skyHorizon);
    (this.scene.fog as Fog).color.set(p.skyHorizon);
    // sun path: rises in the east (+x), sets in the west; at night the "sun" is the moon, high and cool
    const day = hour >= 6 && hour <= 20;
    const t = day ? (hour - 6) / 14 : ((hour + 4) % 24) / 10;
    const elev = Math.sin(t * Math.PI) * (day ? 1.05 : 0.9) + 0.12;
    const az = (day ? 1 - t : t) * Math.PI - Math.PI / 2;
    const dir = new Vector3(Math.cos(az) * Math.cos(elev) * 0.9, Math.sin(elev), -0.55 + Math.sin(az) * 0.4).normalize();
    this.sun.position.copy(dir).multiplyScalar(40);
    this.sun.target.position.set(0, 0, 0);
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunI;
    this.skyMat.uniforms.sunDir.value.copy(dir);
    this.skyMat.uniforms.sunCol.value.set(day ? p.sun : '#2a3360');
    this.skyMat.uniforms.glow.value = p.glow;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiI;
    (this.sea.material as MeshStandardMaterial).color.set(p.sea);
    (this.sea.material as MeshStandardMaterial).emissive.set(p.sea);
    (this.stars.material as PointsMaterial).opacity = p.stars;
    this.glowMat.emissiveIntensity = 0.3 + p.glow * 2.2;
    this.windowMat.emissiveIntensity = p.glow * 1.6;
    for (const l of this.lampLights) l.intensity = p.glow * 6;
    this.renderer.toneMappingExposure = p.exposure;
    this.lighthouseLamp.visible = p.glow > 0.3;
  }

  private t = 0;
  update(dt: number) {
    this.t += dt;
    const t = this.t;
    this.controls.update();
    // sea waves
    const pos = this.sea.geometry.getAttribute('position');
    const base = this.seaBase;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], z = base[i * 3 + 2];
      pos.setY(i, Math.sin(x * 0.045 + t * 0.6) * 0.9 + Math.cos(z * 0.05 + t * 0.45) * 0.8);
    }
    pos.needsUpdate = true;
    this.sea.geometry.computeVertexNormals();
    for (const s of this.plantSway) {
      s.obj.rotation.z = Math.sin(t * 1.3 + s.phase) * s.amp;
      s.obj.rotation.x = Math.cos(t * 1.05 + s.phase * 0.7) * s.amp * 0.6;
    }
    this.clouds.rotation.y = t * 0.004;
    this.signs.traverse((o) => { if (o.userData.bob) { o.position.y = 0.98 + Math.sin(t * 3) * 0.05; o.rotation.y = t * 2; } });
    this.glowMat.emissiveIntensity *= 0.98 + Math.random() * 0.04;
    if (this.lighthouseLamp.visible) (this.lighthouseLamp.material as MeshBasicMaterial).color.setScalar(0.6 + 0.4 * Math.max(0, Math.sin(t * 2)));
    for (const f of this.fx) {
      f.t += dt;
      f.obj.children.forEach((c, k) => { c.position.y = Math.max(0.05, c.position.y + f.vy[k] * dt); f.vy[k] -= 6 * dt; });
      ((f.obj.children[0] as Mesh).material as MeshStandardMaterial).opacity = Math.max(0, 1 - f.t / f.life);
    }
    for (const f of this.fx.filter((x) => x.t >= x.life)) { this.scene.remove(f.obj); f.obj.traverse((o) => { const m = o as Mesh; if (m.geometry) m.geometry.dispose(); }); }
    this.fx = this.fx.filter((x) => x.t < x.life);
    if (Math.floor(t) !== Math.floor(t - dt)) this.applyTime();
    this.renderer.render(this.scene, this.camera);
  }
}

function signTexture(text: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 172;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3e3c3'; g.fillRect(0, 0, 256, 172);
  g.strokeStyle = '#c9a877'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 164);
  g.fillStyle = '#5a3b22';
  g.font = '600 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text];
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) { if (g.measureText(cur + ch).width > 220) { lines.push(cur); cur = ch; } else cur += ch; if (lines.length === 3) break; }
  if (lines.length < 3 && cur) lines.push(cur);
  if (chars.join('').length > lines.join('').length) lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + '…';
  lines.forEach((l, k) => g.fillText(l, 128, 86 + (k - (lines.length - 1) / 2) * 40));
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
void DoubleSide;
