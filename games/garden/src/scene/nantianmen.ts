// Nantianmen (BD-232): the main island's one gateway, where the train from the industrial port runs in. A code-built
// placeholder pailou until the authored GLB arrives: pale stone pillars, a jade-green roof with lifted eaves, a
// little gold, two warm lanterns and cloud steps at its feet. The track passes straight through the opening.
// Built in the gate's own frame (opening along +z, origin at the ground centre) and then placed on the rail.
import { CanvasTexture, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { Geo, P, type V3 } from './artisan';
import { cachedModel } from './model-cache';
import { loadProgress } from '../loading';
import { nanTianMenLevel, type GateLevel } from '../nantianmen';
import type { Garden } from '../sim';

const STONE = '#e9e1d2', STONE2 = '#d6cbb8', JADE = '#4f8f80', JADE2 = '#3d7468', JADE3 = '#6aa797', GOLD = '#d8b25a';
const PLAQUE = '#2f5a52', CLOUD = '#fffdf8', CLOUD2 = '#f4f1fb', LANTERN = '#c4523f';

/** Half the clear width of the opening; the train is about 1.2 m wide. */
export const GATE_HALF_OPENING = 1.2;

/** A pitched roof over [-hw, hw] × [-hd, hd] whose four corners turn up like a pailou's eaves. */
function roof(g: Geo, y: number, hw: number, hd: number, rise: number, lift: number, color: string, under: string) {
  const c = (sx: number, sz: number): V3 => [sx * hw, y + lift, sz * hd];
  const e = (sx: number, sz: number): V3 => [sx * hw * 0.82, y, sz * hd]; // eave line, lower than the corners
  const r = (sx: number): V3 => [sx * (hw - hd * 0.9), y + rise, 0];      // ridge
  for (const sz of [-1, 1]) {
    // a long slope, each half split so the corner can curl up
    g.poly([e(-1, sz), e(1, sz), r(1), r(-1)], color);
    g.tri(c(-1, sz), e(-1, sz), r(-1), color);
    g.tri(e(1, sz), c(1, sz), r(1), color);
  }
  for (const sx of [-1, 1]) g.tri(c(sx, -1), c(sx, 1), r(sx), color); // hip ends
  // underside so it reads from below
  g.poly([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)].map(([x, yy, z]) => [x, yy - 0.04, z] as V3), under);
  // ridge beam with little upturned ends
  g.cyl(r(-1), r(1), 0.06, JADE2, 6);
  for (const sx of [-1, 1]) g.cone(sx * (hw - hd * 0.9), y + rise, 0, 0.09, 0.22, GOLD, 5);
}

/** Lv1 single gate; Lv2 adds side bays and more lanterns; Lv3 a second roof tier and a soft halo. */
export function buildNanTianMen(g: Geo, level = 1) {
  const W = GATE_HALF_OPENING + 0.18, H = 2.55;
  // cloud steps: a few soft lobes around the feet and trailing off the outer side
  // (clusters of round, layered puffs so they read as cloud rather than boulders)
  for (const [x, y, z, s] of [[-2.1, 0.05, 0.4, 0.42], [2.0, 0.04, -0.3, 0.46], [-2.6, -0.02, -0.7, 0.32], [2.55, 0.0, 0.75, 0.34]] as const) {
    g.ell(x, y, z, s * 1.25, s * 0.55, s * 0.95, CLOUD, 10, 5);
    g.ell(x + s * 0.8, y - s * 0.05, z + s * 0.3, s * 0.8, s * 0.42, s * 0.7, CLOUD, 9, 4);
    g.ell(x - s * 0.75, y - s * 0.1, z - s * 0.2, s * 0.72, s * 0.38, s * 0.65, CLOUD2, 9, 4);
    g.ell(x + s * 0.15, y + s * 0.38, z - s * 0.1, s * 0.62, s * 0.4, s * 0.55, CLOUD, 9, 4);
  }
  // pillars on drum plinths
  for (const sx of [-1, 1]) {
    const x = sx * W;
    g.cyl([x, 0, 0], [x, 0.28, 0], 0.27, STONE2, 8);
    g.cyl([x, 0.28, 0], [x, H, 0], 0.15, STONE, 8);
    g.cyl([x, H - 0.25, 0], [x, H - 0.18, 0], 0.18, GOLD, 8);
  }
  // beams: a jade lintel with a gold band, a slimmer tie beam below, and the empty plaque
  g.box(0, H - 0.05, 0, 2 * W + 0.7, 0.26, 0.34, JADE);
  g.box(0, H - 0.07, 0.175, 2 * W + 0.7, 0.05, 0.01, GOLD);
  g.box(0, H - 0.07, -0.175, 2 * W + 0.7, 0.05, 0.01, GOLD);
  g.box(0, H - 0.5, 0, 2 * W, 0.12, 0.22, JADE2);
  g.box(0, H - 0.34, 0, 0.9, 0.36, 0.08, PLAQUE);
  g.box(0, H - 0.34, 0.045, 0.8, 0.27, 0.01, GOLD);
  // brackets and the roof
  for (const x of [-W, -W / 3, W / 3, W]) g.box(x, H + 0.15, 0, 0.18, 0.14, 0.4, JADE3);
  roof(g, H + 0.22, W + 0.95, 0.8, 0.55, 0.38, JADE, JADE2);
  // two hanging lanterns inside the opening, clear of the train
  for (const sx of [-1, 1]) {
    const x = sx * (W - 0.32);
    g.cyl([x, H - 0.56, 0], [x, H - 0.72, 0], 0.012, P.wooddark, 4);
    g.ell(x, H - 0.85, 0, 0.13, 0.15, 0.13, P.window, 8, 4);
    g.cyl([x, H - 0.72, 0], [x, H - 0.75, 0], 0.08, LANTERN, 6);
    g.cyl([x, H - 0.98, 0], [x, H - 1.0, 0], 0.08, LANTERN, 6);
  }
  if (level >= 2) {
    // side bays: shorter posts with small roofs and a lantern each
    for (const sx of [-1, 1]) {
      const x = sx * (W + 1.0);
      g.cyl([x, 0, 0], [x, 0.22, 0], 0.2, STONE2, 8);
      g.cyl([x, 0.22, 0], [x, 1.75, 0], 0.11, STONE, 8);
      g.box(sx * (W + 0.5), 1.7, 0, 1.1, 0.16, 0.24, JADE);
      const m = g.mark();
      roof(g, 1.86, 0.62, 0.42, 0.32, 0.12, JADE, JADE2);
      g.transformSince(m, ([px, py, pz]) => [px + sx * (W + 0.5), py, pz]);
      g.ell(x, 1.35, 0.16, 0.1, 0.12, 0.1, P.window, 7, 3);
    }
  }
  if (level >= 3) {
    // a second, smaller roof tier and a faint gold halo above the ridge
    g.box(0, H + 0.95, 0, 1.3, 0.3, 0.3, JADE2);
    roof(g, H + 1.12, 0.95, 0.42, 0.38, 0.14, JADE, JADE2);
    const ring: V3[] = Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [Math.cos(a) * 0.5, H + 2.05 + Math.sin(a) * 0.5, -0.05]; });
    g.tube(ring, 0.025, P.window2, 5);
  }
}

let plaqueMaterial: MeshStandardMaterial | null = null;
/** The gold name on the plaque (both faces), in the gate's frame; level is unused for now. */
export function nanTianMenPlaque(): Group {
  if (!plaqueMaterial) {
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 88;
    const c = canvas.getContext('2d')!;
    c.fillStyle = PLAQUE; c.fillRect(0, 0, 256, 88);
    c.strokeStyle = GOLD; c.lineWidth = 6; c.strokeRect(6, 6, 244, 76);
    c.fillStyle = '#f1d27a'; c.font = '700 54px "Noto Serif SC", "Songti SC", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('南天门', 128, 47);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
    plaqueMaterial = new MeshStandardMaterial({ map: texture, roughness: 0.6, emissive: '#5a4a20', emissiveIntensity: 0.25, side: DoubleSide });
  }
  const H = 2.55, group = new Group();
  for (const side of [1, -1]) {
    const m = new Mesh(new PlaneGeometry(0.84, 0.29), plaqueMaterial);
    m.position.set(0, H - 0.34, side * 0.047); if (side < 0) m.rotation.y = Math.PI;
    group.add(m);
  }
  return group;
}

/** Only the body changes: its parent remains at the fixed railway opening for every tier and LOD. */
export class NanTianMenScene {
  readonly group = new Group();
  /** Local review fixture; never persisted or accepted by an API. */
  previewLevel: GateLevel | null = null;
  private key = '';
  private fallback?: Group;
  private model?: Object3D;
  private sceneReady = false;
  private level: GateLevel = 1;

  constructor(private glow: MeshStandardMaterial) {
    void loadProgress.when('scene').then(() => { this.sceneReady = true; });
  }

  sync(g: Garden) { this.level = nanTianMenLevel(g); }

  update(camera: PerspectiveCamera, target: Vector3, low: boolean) {
    const level = this.previewLevel ?? this.level;
    const detailed = !low && camera.position.distanceTo(this.group.position) < 24 && target.distanceTo(this.group.position) < 12;
    const path = `gate/nantianmen-lv${level}`;
    const prepare = (o: Object3D) => o.traverse((x) => {
      if (!(x instanceof Mesh)) return;
      // The colour pass uses flat derivatives, but GTAO's normal override requires a real attribute.
      if (!x.geometry.getAttribute('normal')) x.geometry.computeVertexNormals();
      // Build output omits redundant split normals; derivative normals preserve the authored facets.
      for (const material of Array.isArray(x.material) ? x.material : [x.material]) {
        (material as MeshStandardMaterial).flatShading = true;
        material.needsUpdate = true;
      }
    });
    const ready = () => { this.key = ''; };
    const full = this.sceneReady && detailed ? cachedModel(path, ready, prepare) : null;
    const lod = this.sceneReady && !full ? cachedModel(`${path}.lod`, ready, prepare) : null;
    const source = full ?? lod;
    const key = `${level}:${full ? 'full' : lod ? 'lod' : 'fallback'}`;
    if (key === this.key) return;
    this.key = key;
    if (this.model) this.group.remove(this.model);
    if (this.fallback) {
      this.group.remove(this.fallback);
      this.fallback.traverse((x) => { if (x instanceof Mesh) x.geometry.dispose(); });
      this.fallback = undefined;
    }
    this.model = undefined;
    if (source) { this.model = source.clone(true); this.group.add(this.model); }
    else {
      const geo = new Geo(); buildNanTianMen(geo, level);
      this.fallback = geo.toGroup({ glow: this.glow, cast: true, receive: true });
      this.fallback.add(nanTianMenPlaque());
      this.group.add(this.fallback);
    }
    this.group.traverse((x) => { x.userData.industry = 'railway'; });
    this.group.userData.level = level;
    this.group.userData.detail = full ? 'full' : lod ? 'lod' : 'fallback';
  }
}
