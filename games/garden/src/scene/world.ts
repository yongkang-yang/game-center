// The floating island: terrain, cottage, fence, lanterns, tree, sea, distant islets, sky and the
// time-of-day lighting. Plants and signs are added by the caller through plot anchors.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, Object3D, MeshStandardMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, Shape, ExtrudeGeometry, ConeGeometry, IcosahedronGeometry, DodecahedronGeometry, PlaneGeometry, SphereGeometry,
  OctahedronGeometry, BufferGeometry, Color, Vector3, DirectionalLight, HemisphereLight, PointLight, Fog,
  ShaderMaterial, BackSide, Points, PointsMaterial, Float32BufferAttribute, Raycaster, Vector2, DoubleSide,
  ACESFilmicToneMapping, PCFSoftShadowMap, PCFShadowMap, SRGBColorSpace, CanvasTexture, MathUtils,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { paint, jitter, place, merge, rng, Rng } from './lowpoly';
import { ROWS, COLS, PLOTS, MAIN_PLOTS, DecorKind, ProblemKind, HappeningKind, FishKind, POND, ALL } from '../sim';
import { Pond, POND_C } from './pond';
import { Dog } from './dog';
import { WeatherFx } from './weatherfx';
import type { WeatherKind } from '../sim';
import { decorModel, problemModel, catModel, butterfly, flock, rainbow, fireflies, rain, bees, badge, sparkle } from './props';

export const PITCH = 1.23;             // distance between plot centres
export const PLOT = 1.05;              // plot size
export const GARDEN_Z = 0.7;           // garden centre z
export const ISLET_C = new Vector3(11.7, -0.75, 7.2);
export const plotCenter = (i: number) => i < MAIN_PLOTS
  ? new Vector3(((i % COLS) - (COLS - 1) / 2) * PITCH, 0.2, GARDEN_Z + (Math.floor(i / COLS) - (ROWS - 1) / 2) * PITCH)
  : new Vector3(ISLET_C.x + ((i - MAIN_PLOTS) % 2 - 0.5) * 0.98, ISLET_C.y + 0.2, ISLET_C.z + (Math.floor((i - MAIN_PLOTS) / 2) - 0.5) * 0.9);
export const plotSize = (i: number) => (i < MAIN_PLOTS ? PLOT : 0.8);

/** Where hidden notes can be tucked away (see SPOTS in sim.ts), with how close a click must land. */
export const SPOT_POS: Record<string, { p: Vector3; r: number }> = {
  rock: { p: new Vector3(2.4, 0.3, -5.4), r: 1.0 },
  tree: { p: new Vector3(5.2, 2.7, -3.5), r: 1.7 },
  pot: { p: new Vector3(-5.25, 0.45, -0.75), r: 0.7 },
  chimney: { p: new Vector3(-4.95, 3.9, -4.1), r: 0.8 },
  lantern: { p: new Vector3(-3.31, 1.6, -2.61), r: 0.7 },
  bush: { p: new Vector3(-6.9, 0.35, 0.8), r: 0.9 },
  bridge: { p: new Vector3(8.65, -0.85, 4.85), r: 1.0 },
  islet: { p: new Vector3(12.5, -0.3, 6.3), r: 1.2 },
  pondstone: { p: new Vector3(-4.7 + Math.cos(2.0) * 1.67, 0.15, 3.7 + Math.sin(2.0) * 1.32), r: 0.6 },
  fence: { p: new Vector3(-3.31, 0.55, 3.5), r: 0.6 },
  lighthouse: { p: new Vector3(-33, 0.6, -30.5), r: 3.5 },
};

/** Season from the viewer's month: tree colours, grass tint, snow. */
const MONTH = new Date().getMonth() + 1;
export const SEASON: 'spring' | 'summer' | 'autumn' | 'winter' = MONTH <= 2 || MONTH === 12 ? 'winter' : MONTH <= 5 ? 'spring' : MONTH <= 8 ? 'summer' : 'autumn';
const LEAVES: Record<typeof SEASON, string[]> = {
  spring: ['#5aa846', '#f4b6c8', '#64b04c', '#f7c6d4'],
  summer: ['#4f9a3f', '#5aa846', '#468a38', '#64b04c'],
  autumn: ['#d9822b', '#e8a33a', '#c4542a', '#7f9a38', '#e0b040'],
  winter: ['#4c7a52', '#5a8a5e', '#466e4a'],
};
const GRASS = { spring: '#80c454', summer: '#7fbf54', autumn: '#97b84e', winter: '#a9c49a' }[SEASON];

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
  parts.push(paint(blobRing(R, 1, 1, -0.32, 0.32, 22), GRASS, 0.05, r));                    // grass cap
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
  const greens = LEAVES[SEASON];
  for (let k = 0; k < 6; k++) {
    const a = r() * Math.PI * 2, d = k === 0 ? 0 : 0.5 + r() * 0.45;
    const blob = jitter(new IcosahedronGeometry(0.75 + r() * 0.35, 0), 0.08, r);
    place(blob, [Math.cos(a) * d, 2.2 + r() * 0.7 + (k === 0 ? 0.45 : 0), Math.sin(a) * d], [r(), r(), r()]);
    parts.push(paint(blob, greens[k % greens.length], 0.08, r));
    if (SEASON === 'winter' && k < 3) parts.push(paint(place(new IcosahedronGeometry(0.5, 0), [Math.cos(a) * d, 2.75 + r() * 0.5 + (k === 0 ? 0.45 : 0), Math.sin(a) * d], [r(), r(), r()], [1, 0.45, 1]), '#f4f7fb', 0.03, r));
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
export interface Pick { kind: 'plot' | 'sign' | 'problem' | 'happening' | 'decor' | 'spot' | 'islet' | 'pond' | 'gift' | 'dog'; plot: number; id?: string }

/** How grey the sky gets, 0 clear .. 1 storm. */
const OVERCAST: Record<WeatherKind, number> = { clear: 0, partly: 0.22, cloudy: 0.62, fog: 0.55, drizzle: 0.6, rain: 0.72, heavy: 0.85, thunder: 0.95, snow: 0.6, sleet: 0.75, hail: 0.8 };
const FOG: Partial<Record<WeatherKind, [number, number]>> = { fog: [10, 70], heavy: [40, 220], thunder: [45, 240], snow: [28, 190], sleet: [45, 240], rain: [70, 330], hail: [50, 260] };
function weatherPal(p: Pal, o: number, night: boolean): Pal {
  if (o <= 0.001) return p;
  const mix = (a: string, b: string, k: number) => '#' + new Color(a).lerp(new Color(b), k).getHexString();
  const grey = night ? '#1c212c' : '#8a939e', greyH = night ? '#2c3240' : '#b4bcc4';
  return { ...p, skyTop: mix(p.skyTop, grey, o * 0.85), skyHorizon: mix(p.skyHorizon, greyH, o * 0.8), sun: mix(p.sun, '#e6e9ee', o * 0.6),
    sunI: p.sunI * (1 - 0.72 * o), hemiSky: mix(p.hemiSky, '#c4cad2', o * 0.5), hemiI: p.hemiI * (1 - 0.1 * o), sea: mix(p.sea, night ? '#141b26' : '#4f6474', o * 0.7),
    stars: p.stars * (1 - o), exposure: p.exposure * (1 - 0.06 * o), glow: Math.max(p.glow, o > 0.7 && !night ? 0.25 : 0) };
}

function giftBox(): Group {
  const g = new Group();
  const box = new Mesh(new BoxGeometry(0.42, 0.34, 0.42), new MeshStandardMaterial({ color: '#e8607a', flatShading: true, roughness: 0.6 }));
  box.position.y = 0.17;
  const lid = new Mesh(new BoxGeometry(0.48, 0.1, 0.48), new MeshStandardMaterial({ color: '#f07a92', flatShading: true, roughness: 0.6 }));
  lid.position.y = 0.38;
  const ribbonMat = new MeshStandardMaterial({ color: '#ffd54f', emissive: '#a07a10', emissiveIntensity: 0.3, flatShading: true });
  const r1 = new Mesh(new BoxGeometry(0.08, 0.45, 0.44), ribbonMat); r1.position.y = 0.22;
  const r2 = new Mesh(new BoxGeometry(0.44, 0.45, 0.08), ribbonMat); r2.position.y = 0.22;
  const bow1 = new Mesh(new OctahedronGeometry(0.09, 0), ribbonMat); bow1.position.set(-0.08, 0.47, 0); bow1.scale.set(1, 0.6, 0.6);
  const bow2 = bow1.clone(); bow2.position.x = 0.08;
  g.add(box, lid, r1, r2, bow1, bow2);
  g.traverse((o) => { o.castShadow = true; o.userData.gift = true; });
  return g;
}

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
  pond = new Pond();
  private problems = new Group();
  private visitors = new Group();
  private decor = new Group();
  private spots = new Group();
  private flies: { obj: Group; from: Vector3; to: Vector3; t: number; dur: number }[] = [];
  private spotsShown = false;
  private isletBadge = badge('扩', '#e8a33a', 0.7);
  private frost = false;
  private plantTilt: number[] = Array(PLOTS).fill(0);
  private soilMats: MeshStandardMaterial[] = [];
  plants: (Object3D | null)[] = Array(PLOTS).fill(null);
  private plantSway: { obj: Object3D; phase: number; amp: number }[] = [];
  private signs = new Group();
  private hover = -1;
  private ray = new Raycaster();
  private lighthouseLamp!: Mesh;
  private fx: { obj: Object3D; t: number; life: number; vy: number[] }[] = [];
  hourOverride: number | null = null;
  private giftObj = giftBox();
  dog = new Dog();
  wfx = new WeatherFx();
  private weatherKind: WeatherKind | null = null;
  private wind = 0;
  private overcast = 0;          // smoothed toward OVERCAST[weatherKind]
  private stormClouds = new Group();
  private stormMat = new MeshStandardMaterial({ color: '#9aa1aa', flatShading: true, roughness: 1, transparent: true, opacity: 0 });
  private groundMat = flat();
  private snowCover = 0;
  private hemiBase = 1;
  private low = false;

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
    this.scene.add(this.pond.group, this.problems, this.visitors, this.decor, this.spots);
    this.pond.group.traverse((o) => { o.userData.pond = true; });
    this.isletBadge.position.set(ISLET_C.x, ISLET_C.y + 1.6, ISLET_C.z);
    this.isletBadge.userData.islet = true;
    this.giftObj.position.set(-4.0, 0, 0.6);
    this.giftObj.visible = false;
    this.scene.add(this.giftObj);
    this.scene.add(this.isletBadge);
    this.sea = this.makeSea();
    this.seaBase = (this.sea.geometry.getAttribute('position').array as Float32Array).slice();
    this.buildDistant();
    this.scene.add(this.clouds, this.signs);
    this.buildClouds();
    this.buildStormClouds();
    this.dog.addTo(this.scene);
    this.scene.add(this.wfx.group);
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
    this.add(ground, this.groundMat, false, true);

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
        if (Math.hypot(x + 5.4, z + 3.3) < 2.6 || Math.hypot(x - 5.0, z + 3.6) < 1.2 || Math.hypot(x - POND_C.x, z - POND_C.z) < 2.3) continue;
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
    // a big rock and a bush that hide notes
    parts.push(paint(place(jitter(new DodecahedronGeometry(0.7, 0), 0.08, r), [2.4, 0.25, -5.4], [0.3, 0.6, 0], [1.2, 0.7, 1]), '#b8b0a0', 0.07, r));
    parts.push(place(bush(r, 1.4, '#4f9a3f'), [-6.9, 0, 0.8]));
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
    parts.push(place(tree(r, 0.55), [12.6, -0.75, 6.1]));
    parts.push(place(bush(r, 0.7), [10.4, -0.75, 6.6]));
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

  private buildStormClouds() {
    const r = rng(77);
    for (let k = 0; k < 16; k++) {
      const parts: BufferGeometry[] = [];
      for (let b = 0; b < 5; b++) parts.push(place(new IcosahedronGeometry(1.6 + r() * 1.6, 0), [b * 1.8 + r(), r() * 0.7, r() * 1.6], [0, 0, 0], [1, 0.6, 1]));
      const c = new Mesh(merge(parts.map((g) => paint(g, '#ffffff', 0.05, r))), this.stormMat);
      const a = (k / 16) * Math.PI * 2 + r() * 0.3, d = 13 + r() * 22;
      c.position.set(Math.cos(a) * d, 12 + r() * 5, Math.sin(a) * d);
      c.scale.setScalar(1 + r() * 0.8);
      this.stormClouds.add(c);
    }
    this.stormClouds.visible = false;
    this.scene.add(this.stormClouds);
  }

  /** Real weather (or null for none): particles, sky, fog, wind. */
  private weatherSet = false;
  setWeather(kind: WeatherKind | null, wind = 0) {
    this.weatherKind = kind;
    if (!this.weatherSet) {
      // first weather after opening the page: show it right away instead of fading in
      this.weatherSet = true;
      this.overcast = kind ? OVERCAST[kind] : 0;
      this.snowCover = kind === 'snow' ? 0.42 : 0;
    }
    this.wind = wind;
    this.wfx.set(kind, wind, this.low);
    this.applyTime(true);
  }
  get weather() { return this.weatherKind; }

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
      const sz = plotSize(i);
      const g = jitter(new BoxGeometry(sz, 0.2, sz, 2, 1, 2), 0.02, rng(i + 1), true);
      const m = new Mesh(g, mat);
      const c = plotCenter(i);
      m.position.set(c.x, c.y - 0.1, c.z);
      if (i >= MAIN_PLOTS) m.visible = false;
      m.receiveShadow = true;
      m.userData.plot = i;
      this.scene.add(m);
      this.soil.push(m);
      this.soilMats.push(mat);
    }
  }

  // ---------- plots, plants, signs ----------
  setSoil(i: number, state: 'dry' | 'wet' | 'empty') {
    let c = state === 'wet' ? '#4f3726' : state === 'dry' ? '#87664a' : '#7a5a40';
    if (this.frost && state !== 'empty') c = '#c9d7e4';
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

  setIsletOpen(open: boolean) {
    for (let i = MAIN_PLOTS; i < PLOTS; i++) this.soil[i].visible = open;
    this.isletBadge.visible = !open;
  }

  setFrost(on: boolean) { this.frost = on; }

  setPlant(i: number, obj: Object3D | null, height = 0.5, tilt = 0) {
    this.plantTilt[i] = tilt;
    const old = this.plants[i];
    if (old) {
      this.scene.remove(old);
      old.traverse((o) => { if ((o as Mesh).geometry) (o as Mesh).geometry.dispose(); });
      this.plantSway = this.plantSway.filter((s) => s.obj !== old);
    }
    this.plants[i] = obj;
    if (!obj) return;
    const c = plotCenter(i);
    obj.position.set(c.x, c.y, c.z);
    if (i >= MAIN_PLOTS) obj.scale.multiplyScalar(0.8);
    obj.userData.plot = i;
    this.scene.add(obj);
    this.plantSway.push({ obj, phase: i * 1.7, amp: 0.02 + Math.min(0.03, height * 0.02), tilt } as never);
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
      const c = plotCenter(s.plot), sz = plotSize(s.plot);
      g.position.set(c.x + sz * 0.42, c.y, c.z + sz * 0.42);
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
    g.position.set(c.x, c.y, c.z);
    this.scene.add(g);
    this.fx.push({ obj: g, t: 0, life: 0.9, vy });
  }

  // ---------- pond, problems, visitors, decorations, hiding spots ----------
  setFish(list: { id: string; kind: FishKind; at: number }[], now: number, hungry: boolean, dirty: boolean, algae: boolean) {
    this.pond.setFish(list, now);
    this.pond.setState(hungry, dirty, algae);
  }

  setProblems(list: { id: string; kind: ProblemKind; target: number }[], plantHeight: (i: number) => number) {
    const key = list.map((p) => p.id).join(',');
    if (this.problems.userData.key === key) return;
    this.problems.userData.key = key;
    this.clearGroup(this.problems);
    for (const p of list) {
      const g = new Group();
      let pos: Vector3;
      if (p.target === POND) pos = POND_C.clone().setY(0.9);
      else if (p.target === ALL) pos = new Vector3(0, 2.6, GARDEN_Z);
      else {
        const c = plotCenter(p.target);
        const m = problemModel(p.kind, p.id.length * 31 + p.target);
        m.position.copy(c);
        g.add(m);
        pos = c.clone().setY(c.y + Math.max(0.7, plantHeight(p.target) + 0.25));
      }
      const b = badge(({ aphids: '虫', weeds: '草', snail: '蜗', mildew: '病', bird: '鸟', rabbit: '兔', squirrel: '鼠', frost: '霜', fallen: '倒', dirty: '浊', algae: '藻' } as Record<string, string>)[p.kind], '#e0613f');
      b.position.copy(pos);
      b.userData.bob = pos.y;
      g.add(b);
      g.traverse((o) => { o.userData.problem = p.id; });
      this.problems.add(g);
    }
  }

  setHappenings(list: { id: string; kind: HappeningKind; claimable: boolean }[], bloomPlots: number[], night: boolean) {
    const key = list.map((h) => h.id + (h.claimable ? '+' : '')).join(',') + '|' + bloomPlots.join('.') + (night ? 'n' : 'd');
    if (this.visitors.userData.key === key) return;
    this.visitors.userData.key = key;
    this.clearGroup(this.visitors);
    for (const h of list) {
      let o: Object3D | null = null;
      switch (h.kind) {
        case 'cat': {
          const spots = [[2.6, 5.4], [-6.3, -0.3], [4.4, -1.2], [-2.2, 5.6]];
          const [x, z] = spots[h.id.length % spots.length];
          o = catModel(); o.position.set(x, 0, z); o.rotation.y = 2.4;
          if (h.claimable) { const b = badge('猫', '#e8a33a', 0.45); b.position.set(0, 1.0, 0); o.add(b); }
          break;
        }
        case 'rainbow': o = rainbow(); o.position.set(-4, -6, -38); o.rotation.y = 0.25; break;
        case 'fireflies': if (night) o = fireflies(); break;
        case 'migrants': o = flock(7); o.userData.orbit = 9; break;
        case 'bees': o = bees(); o.userData.bees = true; break;
        case 'dig': if (h.claimable) {
          o = giftBox(); o.scale.setScalar(0.6); o.traverse((c) => { delete c.userData.gift; });
          const spots = [[5.4, 1.6], [-1.8, 5.8], [3.6, -4.6], [-6.2, 1.8]];
          const [x, z] = spots[h.id.length % spots.length];
          o.position.set(x, 0, z);
          const b = badge('宝', '#e8a33a', 0.4); b.position.set(0, 0.95, 0); o.add(b);
        } break;
        case 'rain': case 'storm': o = rain(h.kind === 'storm' ? 900 : 450); o.userData.rain = true; break;
      }
      if (!o) continue;
      o.traverse((c) => { c.userData.happening = h.id; });
      this.visitors.add(o);
    }
    // butterflies dance over open flowers during the day
    if (!night) {
      const cols = ['#ffd24a', '#ffffff', '#ff9ac0', '#9fd0ff'];
      bloomPlots.slice(0, 5).forEach((i, k) => {
        const b = butterfly(cols[k % cols.length]);
        b.userData.flutter = i;
        b.userData.phase = k * 1.9;
        this.visitors.add(b);
      });
    }
  }

  setDecor(list: { id: string; kind: DecorKind; x: number; z: number; rot: number }[]) {
    const key = list.map((d) => `${d.id}${d.x}${d.z}${d.rot}`).join(',');
    if (this.decor.userData.key === key) return;
    this.decor.userData.key = key;
    this.clearGroup(this.decor);
    for (const d of list) {
      const m = decorModel(d.kind, d.id.length * 13 + 1, this.glowMat);
      m.position.set(d.x, 0, d.z);
      m.rotation.y = d.rot;
      m.traverse((o) => { o.userData.decor = d.id; });
      this.decor.add(m);
    }
  }

  private ghost: Object3D | null = null;
  previewDecor(kind: DecorKind | null, x = 0, z = 0, rot = 0, ok = true) {
    if (this.ghost && (!kind || this.ghost.userData.kind !== kind)) { this.scene.remove(this.ghost); this.ghost = null; }
    if (!kind) return;
    if (!this.ghost) {
      this.ghost = decorModel(kind, 1, this.glowMat);
      this.ghost.userData.kind = kind;
      this.ghost.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.material = (m.material as MeshStandardMaterial).clone(); (m.material as MeshStandardMaterial).transparent = true; (m.material as MeshStandardMaterial).opacity = 0.6; m.castShadow = false; } });
      this.scene.add(this.ghost);
    }
    this.ghost.position.set(x, 0, z);
    this.ghost.rotation.y = rot;
    this.ghost.traverse((o) => { const m = o as Mesh; if (m.isMesh) (m.material as MeshStandardMaterial).emissive?.set(ok ? '#1a4010' : '#601010'); });
  }

  /** Hiding spots: markers to pick from (when hiding), or faint sparkles as hints for notes nobody has found. */
  showSpots(ids: string[], mode: 'pick' | 'hint') {
    const key = mode + ids.join(',');
    if (this.spots.userData.key === key) return;
    this.spots.userData.key = key;
    this.clearGroup(this.spots);
    this.spotsShown = mode === 'pick';
    for (const id of ids) {
      const sp = SPOT_POS[id];
      if (!sp) continue;
      const o = mode === 'pick' ? badge('纸', '#5fa646', id === 'lighthouse' ? 1.6 : 0.5) : sparkle();
      o.position.copy(sp.p).add(new Vector3(0, mode === 'pick' ? 0.35 : 0, 0));
      o.userData.spot = id;
      o.userData.bob = o.position.y;
      o.userData.hint = mode === 'hint';
      this.spots.add(o);
    }
  }

  /** The spot a click landed on (within its radius), if any. */
  spotAt(clientX: number, clientY: number, among: string[]): string | null {
    const pt = this.pickPoint(clientX, clientY);
    if (!pt) return null;
    let best: string | null = null, bestD = Infinity;
    for (const id of among) {
      const sp = SPOT_POS[id];
      if (!sp) continue;
      const d = pt.distanceTo(sp.p);
      if (d <= sp.r && d < bestD) { best = id; bestD = d; }
    }
    return best;
  }

  private setRay(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
  }

  /** First solid surface under the pointer. */
  pickPoint(clientX: number, clientY: number): Vector3 | null {
    this.setRay(clientX, clientY);
    const hits = this.ray.intersectObjects(this.scene.children, true).filter((h) => (h.object as Mesh).isMesh && !(h.object as Mesh).material.hasOwnProperty('uniforms') && h.object !== this.sea && !h.object.userData.spot);
    return hits[0]?.point ?? null;
  }

  /** Where the pointer meets the island's grass level. */
  pickGround(clientX: number, clientY: number): Vector3 | null {
    this.setRay(clientX, clientY);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const t = -o.y / d.y;
    return t > 0 ? o.clone().addScaledVector(d, t) : null;
  }

  feedFx(at?: Vector3) { this.pond.feed(at); }

  setGift(on: boolean) { this.giftObj.visible = on; }

  /** Local hour of day as shown (respects ?h= override). */
  get hour() { const d = new Date(); return this.hourOverride ?? d.getHours() + d.getMinutes() / 60; }
  get night() { const h = this.hour; return h >= 20 || h < 6; }

  /** Low-end mode: lower resolution, smaller shadows, cheaper sea. */
  setQuality(low: boolean) {
    if (this.low === low) return;
    this.low = low;
    this.renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.type = low ? PCFShadowMap : PCFSoftShadowMap;
    this.sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    this.sun.shadow.map?.dispose();
    (this.sun.shadow as { map: unknown }).map = null;
    this.wfx.set(this.weatherKind, this.wind, low);
    this.resize();
  }
  get lowQuality() { return this.low; }

  private clearGroup(g: Group) {
    for (const c of [...g.children]) { g.remove(c); c.traverse((o) => { const m = o as Mesh; if (m.geometry && !(o as unknown as { isSprite?: boolean }).isSprite) m.geometry.dispose(); }); }
  }

  pick(clientX: number, clientY: number): Pick | null {
    this.setRay(clientX, clientY);
    const targets: Object3D[] = [
      ...this.problems.children, ...this.spots.children, this.isletBadge, ...this.signs.children, ...this.visitors.children,
      this.giftObj, ...(this.dog.visible ? [this.dog.group] : []), ...this.decor.children, ...this.soil.filter((s) => s.visible), ...this.plants.filter(Boolean) as Object3D[], this.pond.group,
    ];
    const hits = this.ray.intersectObjects(targets.filter((t) => t.visible), true);
    for (const h of hits) {
      let o: Object3D | null = h.object;
      while (o) {
        const u = o.userData;
        if (u.gift) return { kind: 'gift', plot: -1 };
        if (u.dog) return { kind: 'dog', plot: -1 };
        if (u.problem) return { kind: 'problem', plot: -1, id: u.problem };
        if (u.spot && !u.hint) return { kind: 'spot', plot: -1, id: u.spot };
        if (u.islet) return { kind: 'islet', plot: -1 };
        if (u.sign) return { kind: 'sign', plot: u.plot, id: u.sign };
        if (u.happening) return { kind: 'happening', plot: -1, id: u.happening };
        if (u.decor) return { kind: 'decor', plot: -1, id: u.decor };
        if (u.plot !== undefined) return { kind: 'plot', plot: u.plot };
        if (u.pond) return { kind: 'pond', plot: -1 };
        o = o.parent;
      }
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
    const night = hour >= 20 || hour < 6;
    const p = weatherPal(palette(hour), this.overcast, night);
    const fog = this.weatherKind ? FOG[this.weatherKind] : undefined;
    const fogTo: [number, number] = fog ? [fog[0] + (110 - fog[0]) * (1 - this.overcast / Math.max(0.01, OVERCAST[this.weatherKind!])), fog[1]] : [110, 480];
    (this.scene.fog as Fog).near = fogTo[0]; (this.scene.fog as Fog).far = fogTo[1];
    this.stormMat.color.set(night ? '#3a404c' : '#9aa1aa').lerp(new Color(night ? '#22262e' : '#6b727c'), Math.max(0, this.overcast - 0.6) * 2);
    this.stormMat.opacity = Math.min(0.95, this.overcast * 1.15);
    this.stormClouds.visible = this.overcast > 0.15;
    const wet = this.weatherKind && ['drizzle', 'rain', 'heavy', 'thunder', 'sleet', 'hail'].includes(this.weatherKind);
    this.groundMat.roughness = wet ? 0.62 : 0.92;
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
    this.hemiBase = p.hemiI;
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
  private frameNo = 0;
  update(dt: number) {
    this.t += dt;
    const t = this.t;
    this.controls.update();
    // sea waves
    const pos = this.sea.geometry.getAttribute('position');
    const base = this.seaBase;
    this.frameNo++;
    if (!this.low || this.frameNo % 3 === 0) for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], z = base[i * 3 + 2];
      pos.setY(i, Math.sin(x * 0.045 + t * 0.6) * 0.9 + Math.cos(z * 0.05 + t * 0.45) * 0.8);
    }
    if (!this.low || this.frameNo % 3 === 0) { pos.needsUpdate = true; this.sea.geometry.computeVertexNormals(); }
    this.pond.update(dt);
    this.animateExtras(t, dt);
    for (const s of this.plantSway) {
      const gust = 1 + Math.min(2.2, this.wind / 5) * (0.7 + 0.3 * Math.sin(t * 0.4 + s.phase));
      s.obj.rotation.z = Math.sin(t * (1.3 + this.wind * 0.08) + s.phase) * s.amp * gust + ((s as unknown as { tilt: number }).tilt ?? 0);
      s.obj.rotation.x = Math.cos(t * 1.05 + s.phase * 0.7) * s.amp * 0.6;
    }
    this.clouds.rotation.y = t * (0.004 + this.wind * 0.0008);
    this.stormClouds.rotation.y = t * (0.006 + this.wind * 0.001);
    // weather: smooth sky changes, particles, lightning flash, snow settling on the ground
    const wantO = this.weatherKind ? OVERCAST[this.weatherKind] : 0;
    if (Math.abs(wantO - this.overcast) > 0.002) { this.overcast += (wantO - this.overcast) * Math.min(1, dt * 0.6); if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) this.applyTime(true); }
    this.wfx.update(dt, t);
    this.hemi.intensity = this.hemiBase + this.wfx.flash * 2.5;
    const wantSnow = this.weatherKind === 'snow' ? 0.42 : this.weatherKind === 'sleet' || this.weatherKind === 'hail' ? 0.12 : 0;
    this.snowCover += (wantSnow - this.snowCover) * Math.min(1, dt * (wantSnow > this.snowCover ? 0.03 : 0.08));
    this.groundMat.emissive.setScalar(this.snowCover);
    this.dog.update(dt, t);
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

  private animateExtras(t: number, dt: number) {
    const bob = (o: Object3D) => { if (typeof o.userData.bob === 'number') o.position.y = o.userData.bob + Math.sin(t * 2.6 + o.position.x) * 0.06; };
    this.problems.traverse(bob);
    this.spots.children.forEach((o) => {
      bob(o);
      if (o.userData.hint) { o.rotation.y = t * 2; ((o as Mesh).material as MeshBasicMaterial).opacity = 0.25 + 0.65 * Math.max(0, Math.sin(t * 1.7 + o.position.x)); }
    });
    for (const o of this.visitors.children) {
      const u = o.userData;
      if (u.orbit) { const a = t * 0.12; o.position.set(Math.cos(a) * u.orbit, 7 + Math.sin(t * 0.5), Math.sin(a) * u.orbit); o.rotation.y = -a - Math.PI / 2; o.children.forEach((b) => { b.scale.y = 0.6 + 0.4 * Math.abs(Math.sin(t * 6 + b.userData.flap)); }); }
      if (u.rain) { o.position.y = -((t * 14) % 7); }
      if (u.bees) o.children.forEach((b, k) => { const c = plotCenter(k % 6); b.position.set(c.x + Math.cos(t * 3 + b.userData.phase) * b.userData.rad, 0.9 + Math.sin(t * 5 + k) * 0.2, c.z + Math.sin(t * 2.4 + b.userData.phase) * b.userData.rad); });
      if (u.flutter !== undefined) {
        const c = plotCenter(u.flutter);
        o.position.set(c.x + Math.sin(t * 0.7 + u.phase) * 0.6, c.y + 1.3 + Math.sin(t * 1.9 + u.phase) * 0.25, c.z + Math.cos(t * 0.5 + u.phase) * 0.5);
        o.rotation.y = t * 0.7 + u.phase;
        o.children.forEach((w) => { if (w.userData.wing) w.rotation.z = w.userData.wing * (0.2 + Math.abs(Math.sin(t * 14 + u.phase)) * 1.0); });
      }
      if ((o as Points).isPoints && o.userData.base) {
        const pos = (o as Points).geometry.getAttribute('position'), base = o.userData.base as number[];
        for (let i = 0; i < pos.count; i++) pos.setXYZ(i, base[i * 3] + Math.sin(t * 0.6 + i) * 0.4, base[i * 3 + 1] + Math.sin(t * 0.9 + i * 1.3) * 0.25, base[i * 3 + 2] + Math.cos(t * 0.5 + i) * 0.4);
        pos.needsUpdate = true;
        ((o as Points).material as PointsMaterial).opacity = 0.5 + 0.5 * Math.abs(Math.sin(t * 2));
      }
    }
    this.decor.traverse((o) => {
      if (o.userData.spin) o.rotation.z = t * 0.9;
      if (o.userData.swing) o.rotation.x = Math.sin(t * 1.4) * 0.25;
    });
    this.isletBadge.position.y = ISLET_C.y + 1.6 + Math.sin(t * 2) * 0.08;
    if (this.giftObj.visible) { this.giftObj.position.y = Math.abs(Math.sin(t * 2.2)) * 0.12; this.giftObj.rotation.y = Math.sin(t * 0.8) * 0.4; }
    void dt; void this.spotsShown; void this.flies;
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
