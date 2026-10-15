// Dev page: every species at every growth stage, for checking plant art. Open /garden/plants.html
import {
  Scene, PerspectiveCamera, WebGLRenderer, HemisphereLight, DirectionalLight, ACESFilmicToneMapping, SRGBColorSpace,
  Mesh, CylinderGeometry, MeshStandardMaterial, Color, PCFSoftShadowMap, Group,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildPlant } from './scene/plants';
import { SPECIES, STARLIGHT, Stage } from './sim';
import { Geo, P, barrel, pottery, wateringCan, wheelbarrow, mushroom, lantern } from './scene/artisan';

const host = document.getElementById('stage')!;
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
host.appendChild(renderer.domElement);
const scene = new Scene();
scene.background = new Color('#f1e6d2');
const camera = new PerspectiveCamera(30, 1, 0.1, 200);
const controls = new OrbitControls(camera, renderer.domElement);
scene.add(new HemisphereLight('#d9e8ff', '#756249', 1.7));
const sun = new DirectionalLight('#ffd2a0', 3);
sun.position.set(-8, 14, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
scene.add(sun);

const looks: { stage: Stage; t: number; thirsty: boolean }[] = [
  { stage: 0, t: 0.02, thirsty: false }, { stage: 1, t: 0.2, thirsty: false }, { stage: 2, t: 0.55, thirsty: false },
  { stage: 3, t: 0.88, thirsty: false }, { stage: 4, t: 1, thirsty: false }, { stage: 4, t: 1, thirsty: true },
];
const bed = new MeshStandardMaterial({ color: P.soil, flatShading: true });
[...SPECIES, STARLIGHT].forEach((sp, row) => {
  looks.forEach((l, col) => {
    const x = col * 1.5, z = row * 1.5;
    const soil = new Mesh(new CylinderGeometry(0.55, 0.6, 0.12, 8), bed);
    soil.position.set(x, -0.06, z);
    soil.receiveShadow = true;
    scene.add(soil);
    const { mesh } = buildPlant({ species: sp.id, seed: 1000 + row * 7 + col, ...l });
    mesh.position.set(x, 0, z);
    scene.add(mesh);
  });
});
// props row
const g = new Geo();
const pz = (SPECIES.length + 1) * 1.5 + 0.5;
pottery(g, 0, 0, pz); barrel(g, 1.5, 0, pz); wateringCan(g, 3, 0, pz); wheelbarrow(g, 4.5, 0, pz); mushroom(g, 6, 0, pz, 0.2); lantern(g, 7.5, pz);
const props: Group = g.toGroup();
scene.add(props);

const cx = 3.75, cz = (SPECIES.length * 1.5) / 2;
controls.target.set(cx, 0.4, cz);
camera.position.set(cx + 6, 9, cz + 14);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
(window as unknown as { cam: unknown }).cam = { camera, controls };
