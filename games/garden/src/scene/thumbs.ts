// Little studio portraits of shop items (flowers, fish, decor, the puppy, the islet), rendered once
// with a tiny offscreen renderer and cached as data URLs so the shop and tool bars can show what
// each thing actually looks like.
import {
  ACESFilmicToneMapping, Box3, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, DoubleSide,
  Object3D, PerspectiveCamera, Scene, SRGBColorSpace, Sphere, Vector3, WebGLRenderer,
} from 'three';
import type { DecorKind, FishKind, SpeciesId, TreeKind } from '../sim';
import { BEST_SEASON, treeModel } from './trees';
import { SEASON } from './world';
import { buildPlant } from './plants';
import { decorModel } from './props';
import { fishGeometry } from './fish-model';
import { Dog } from './dog';
import { Geo, GLOW_MAT, BASE_MAT, Rand } from './artisan';
import { withoutWeather } from './surface';
import * as art from './scenery';
import { rng } from './lowpoly';

const SIZE = 192;
const cache = new Map<string, string>();
let renderer: WebGLRenderer | null = null;
let scene: Scene, camera: PerspectiveCamera;
let idle = 0;

function setup() {
  if (renderer) return renderer;
  renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new Scene();
  scene.add(new HemisphereLight('#fff1dc', '#9c8a7a', 1.5));
  const key = new DirectionalLight('#ffe2bd', 2.4);
  key.position.set(3, 5, 4);
  scene.add(key);
  const rim = new DirectionalLight('#b8c8f0', 0.9);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  camera = new PerspectiveCamera(28, 1, 0.01, 200);
  return renderer;
}

/** Drop the extra WebGL context a while after the last portrait (phones have few to spare). */
function scheduleDispose() {
  clearTimeout(idle);
  idle = window.setTimeout(() => {
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = null;
  }, 15_000);
}

function shoot(obj: Object3D, elev = 0.32, azim = 0.55, pad = 1.08): string {
  const r = setup();
  const holder = new Group();
  holder.add(obj);
  scene.add(holder);
  obj.updateMatrixWorld(true);
  const box = new Box3().setFromObject(obj);
  const s = box.getBoundingSphere(new Sphere());
  const dist = (s.radius * pad) / Math.sin(((camera.fov / 2) * Math.PI) / 180);
  const dir = new Vector3(Math.sin(azim) * Math.cos(elev), Math.sin(elev), Math.cos(azim) * Math.cos(elev));
  camera.position.copy(s.center).addScaledVector(dir, dist);
  camera.near = dist / 50; camera.far = dist * 4;
  camera.updateProjectionMatrix();
  camera.lookAt(s.center);
  withoutWeather(() => r.render(scene, camera));
  const url = r.domElement.toDataURL('image/png');
  scene.remove(holder);
  scheduleDispose();
  return url;
}

function cached(key: string, make: () => string): string {
  let u = cache.get(key);
  if (u) return u;
  try { u = make(); } catch (e) { console.warn('[garden] thumb failed', key, e); u = ''; }
  cache.set(key, u);
  return u;
}

const fishMat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, side: DoubleSide });

export const flowerThumb = (id: SpeciesId) => cached(`f:${id}`, () =>
  shoot(buildPlant({ species: id, seed: 7, t: 1, stage: 4, thirsty: false }).mesh, 0.28, 0.4, 1.0));

export const fishThumb = (kind: FishKind) => cached(`fish:${kind}`, () => {
  const m = new Mesh(fishGeometry(kind), fishMat);
  m.rotation.set(0.15, -0.35, 0);
  return shoot(m, 0.35, 0.1, 1.0);
});

export const decorThumb = (kind: DecorKind) => cached(`d:${kind}`, () => shoot(decorModel(kind, 1, GLOW_MAT), 0.34, 0.6));

export const dogThumb = () => cached('dog', () => {
  const d = new Dog() as unknown as { body: Group };
  const body = d.body;
  body.removeFromParent();
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  body.visible = true;
  return shoot(body, 0.22, 0.75, 1.0);
});

export const isletThumb = () => cached('islet', () => {
  const g = new Geo();
  const ir = new Rand(5);
  art.island(g, (a) => 1.95 + 0.12 * Math.sin(a * 3 + 1) + 0.25 * Math.abs(Math.cos(a)), 0, 0, 0, 2.6, 990, 'summer', { vines: 10, pillars: 9, stones: 28 });
  art.tree(g, ir, 0.1, -0.2, 0.55, art.TREE_BY_SEASON.summer, false, 0);
  art.bed(g, ir, -0.7, 0.6, 1.0, 0);
  art.bed(g, ir, 0.7, 0.7, 1.0, 0);
  return shoot(new Mesh(g.geometry('all')!, BASE_MAT), 0.42, 0.5, 0.98);
});

export const treeThumb = (kind: TreeKind, stage: 0 | 1 | 2) => cached(`t:${kind}:${stage}`, () => shoot(treeModel(kind, stage, 7, BEST_SEASON[kind], 1), 0.3, 0.5, 1.0));

export const img = (src: string, alt = '') => (src ? `<img class="thumb" src="${src}" alt="${alt}" loading="lazy" decoding="async">` : '');
