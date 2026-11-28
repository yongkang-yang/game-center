// The pond and its ornamental fish. A deep basin sunk into the island: stone rim, dark walls going down,
// fish under a see-through surface. Fish wander; hungry fish sink and barely move; feeding sends them to the food.
//
// The island cap is one coarse mesh, so the hole is cut with the stencil buffer instead of geometry: an
// invisible lid at ground level marks the opening (only where nothing nearer covers it), then the basin's
// inside faces draw there ignoring the ground's depth, then fish, reeds and food draw normally inside.
import { Geo, P, Rand } from './artisan';
import { tree } from './scenery';
import { pondRadii } from '../home-expansion';
import { loadModel } from '../loading';
import { BOARDWALK_MOUNT, manorBoardwalk, manorWaterfallShore } from './manor-landscape';
import { disposeManorMesh, loadManorModel, mountManorModel } from './manor-model';
import type { ManorModelSlot } from '../home-model-slots';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AnimationMixer, Box3, Object3D } from 'three';
import { gpuPond } from './grass';
import {
  Group, Mesh, MeshStandardMaterial, BoxGeometry, BufferGeometry, Float32BufferAttribute, CylinderGeometry, SphereGeometry, ConeGeometry,
  OctahedronGeometry, Color, Vector3, DoubleSide, BackSide, RingGeometry, MeshBasicMaterial,
  AlwaysStencilFunc, EqualStencilFunc, ReplaceStencilOp, AlwaysDepth,
} from 'three';
import { paint, place, merge, rng, Rng } from './lowpoly';
import type { FishKind } from '../sim';

export const POND_C = new Vector3(-4.7, 0, 3.7);
export const POND_RX = 1.55, POND_RZ = 1.2;
const SURFACE = 0.17;
const LV3_BANK_SCALE = .88, LV3_BANK_OFFSET = -.29;
const LV3_WATER_INSET = .26;
const LV3_BOAT = { x: -.59, z: 1.17 };

function waterPoint(level: number, x: number, z: number) {
  const { rx, rz } = pondRadii(level, x, z);
  if (level < 3) return { x: x * rx, z: z * rz };
  return {
    x: LV3_BANK_OFFSET + x * (rx - LV3_WATER_INSET) * LV3_BANK_SCALE,
    z: z * (rz - LV3_WATER_INSET),
  };
}
/** Bottom of the basin: deep enough that the tallest fish model (~0.45 with fins at full size) stays underwater. */
export const POND_BOTTOM = -0.45;
/** Fish keep their top fin this far under the surface. */
const FIN_CLEARANCE = 0.03;
const LID_Y = 0.015; // just above the grass cap, under the rim stones
// render order inside the pond: lid (stencil) -> basin (ignores ground depth) -> everything in the water
const LID_ORDER = 1, BASIN_ORDER = 1.1, INSIDE_ORDER = 1.2;

const flat = () => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

/** Fish colour patterns: [colour, weight] per body face. */
const PATTERNS: Record<FishKind, { body: [string, number][]; fin: string; len: number; tall: number; tail: number }> = {
  ryukin: { body: [['#f05a2a', 5], ['#fff4e6', 2]], fin: '#ff8a5c', len: 0.2, tall: 0.11, tail: 0.13 },
  ranchu: { body: [['#ff6a1f', 4], ['#ffb347', 2]], fin: '#ff9a5a', len: 0.2, tall: 0.1, tail: 0.09 },
  guppy: { body: [['#9aa6b2', 3], ['#c7d0d9', 1]], fin: '#3f8cff', len: 0.12, tall: 0.05, tail: 0.11 },
  betta: { body: [['#3a3ad8', 3], ['#8a2ad8', 2]], fin: '#5a3af0', len: 0.15, tall: 0.07, tail: 0.16 },
  kohaku: { body: [['#fbfbf7', 4], ['#e0301e', 3]], fin: '#f5f5f0', len: 0.3, tall: 0.09, tail: 0.1 },
  ogon: { body: [['#ffcf3a', 4], ['#ffe27a', 2]], fin: '#ffd65a', len: 0.3, tall: 0.09, tail: 0.1 },
  angel: { body: [['#e8e8ee', 3], ['#2a2a30', 2]], fin: '#d8d8e0', len: 0.14, tall: 0.18, tail: 0.08 },
  sanke: { body: [['#fbfbf7', 4], ['#e0301e', 2], ['#1e1e22', 1]], fin: '#f5f5f0', len: 0.3, tall: 0.09, tail: 0.1 },
};

export function fishGeometry(kind: FishKind, r: Rng): BufferGeometry {
  const P = PATTERNS[kind];
  const body = new SphereGeometry(1, 7, 5).toNonIndexed();
  body.scale(P.len / 2, P.tall / 2, P.len / 7);
  // paint each face from the pattern palette
  const n = body.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  const total = P.body.reduce((s, b) => s + b[1], 0);
  const c = new Color();
  for (let f = 0; f < n; f += 3) {
    let x = r() * total, col = P.body[0][0];
    for (const [cc, w] of P.body) { if ((x -= w) < 0) { col = cc; break; } }
    c.set(col).multiplyScalar(0.94 + r() * 0.12);
    for (let v = 0; v < 3; v++) cols.set([c.r, c.g, c.b], (f + v) * 3);
  }
  body.setAttribute('color', new Float32BufferAttribute(cols, 3));
  body.deleteAttribute('uv');
  // tail: a flat fan behind (fish faces +x)
  const tail = new BufferGeometry();
  const L = P.len / 2, T = P.tail;
  tail.setAttribute('position', new Float32BufferAttribute([-L * 0.9, 0, 0, -L - T, T * 0.55, 0, -L - T * 0.8, 0, 0, -L * 0.9, 0, 0, -L - T * 0.8, 0, 0, -L - T, -T * 0.55, 0], 3));
  const dorsal = new BufferGeometry();
  dorsal.setAttribute('position', new Float32BufferAttribute([L * 0.3, P.tall * 0.45, 0, -L * 0.4, P.tall * 0.45, 0, -L * 0.1, P.tall * 0.45 + (kind === 'betta' || kind === 'angel' ? 0.07 : 0.035), 0], 3));
  const parts = [body, paint(tail, P.fin, 0.05, r), paint(dorsal, P.fin, 0.05, r)];
  if (kind === 'ranchu') parts.push(paint(place(new SphereGeometry(0.035, 5, 4), [L * 0.75, P.tall * 0.25, 0]), '#ff8a3a', 0.08, r));
  if (kind === 'betta' || kind === 'angel') {
    const belly = new BufferGeometry();
    belly.setAttribute('position', new Float32BufferAttribute([L * 0.2, -P.tall * 0.45, 0, -L * 0.5, -P.tall * 0.45, 0, -L * 0.3, -P.tall * 0.45 - 0.07, 0], 3));
    parts.push(paint(belly, P.fin, 0.05, r));
  }
  // eyes
  for (const s of [-1, 1]) parts.push(paint(place(new OctahedronGeometry(0.012, 0), [L * 0.7, P.tall * 0.12, s * P.len / 7.5]), '#111111', 0, r));
  return merge(parts);
}

interface Swimmer { mesh: Group; fallback: Mesh; mixer?: AnimationMixer; kind: FishKind; x: number; z: number; heading: number; tx: number; tz: number; phase: number; speed: number; y: number }

export class Pond {
  group = new Group();
  private water: Mesh;
  private waterMat: MeshStandardMaterial;
  private algae = new Group();
  private fish: Swimmer[] = [];
  private food: { mesh: Mesh; x: number; z: number; t: number }[] = [];
  private hungry = false;
  private foam!: Mesh;
  private foamMat!: MeshBasicMaterial;
  private ripples: { m: Mesh; t: number }[] = [];
  private rainRate = 0;
  private rippleMat = new MeshBasicMaterial({ color: '#eaf6ff', transparent: true, opacity: 0.6, depthWrite: false });
  /** Raindrops on the water: drops per second (0 = dry). */
  setRain(rate: number) { this.rainRate = rate; }
  private dirty = false;
  private t = 0;
  private fishMat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, side: DoubleSide });

  private level = 1;
  private lowDetail = false;
  private manorArt = new Group();
  private artGeneration = 0;
  private cascade: Mesh | null = null;
  onArtChanged: ((loaded: boolean) => void) | null = null;
  get hasManorArt() { return this.manorArt.children.length > 0; }

  private async loadManorArt() {
    const generation = ++this.artGeneration;
    if (this.level < 2) return;
    if (this.level === 3) {
      const shore = new Group(), boardwalk = new Group(), boat = new Group();
      const { x, y, z, rotationY } = BOARDWALK_MOUNT;
      boardwalk.position.set(x, y, z);
      boardwalk.rotation.y = rotationY;
      // The procedural deck follows the actual waterline in pond-local coordinates.
      const walk = manorBoardwalk();
      boardwalk.updateMatrix();
      walk.applyMatrix4(boardwalk.matrix.clone().invert());
      shore.position.x = LV3_BANK_OFFSET;
      shore.scale.x = LV3_BANK_SCALE;
      shore.add(manorWaterfallShore());
      boardwalk.add(walk);
      boat.position.set(LV3_BOAT.x, .18, LV3_BOAT.z);
      boat.scale.setScalar(.7);
      boat.rotation.y = .45;
      const hull = new Geo();
      hull.ell(0, .075, 0, .28, .10, .47, P.woodmid, 8, 3);
      hull.box(0, .15, -.06, .37, .035, .12, P.woodlight);
      boat.add(hull.toGroup({ receive: true }));
      this.manorArt.add(shore, boardwalk, boat);
      this.manorArt.traverse(node => { node.userData.pond = true; if (node instanceof Mesh) node.renderOrder = 1.4; });
      const mount = async (slot: ManorModelSlot, anchor: Group, scale = 1) => {
        anchor.name = slot;
        const model = await loadManorModel(slot, this.lowDetail);
        if (!model) return;
        if (generation !== this.artGeneration) { model.scene.traverse(disposeManorMesh); return; }
        model.scene.scale.setScalar(scale);
        mountManorModel(anchor, model.scene);
        anchor.traverse(o => { o.userData.pond = true; if (o instanceof Mesh) o.renderOrder = 1.4; });
        if (anchor === shore) {
          this.onArtChanged?.(true);
          this.addCascade();
        }
      };
      await Promise.all([
        mount('home-pond-lv3', shore), mount('home-boardwalk-lv3', boardwalk, 1.23), mount('home-pond-boat', boat),
      ]);
      return;
    }
    try {
      const [shore, bridge] = await Promise.all([loadModel('./models/manor/pond-lv2.glb'), loadModel('./models/manor/pond-bridge.glb')]);
      if (generation !== this.artGeneration) return;
      const bank = shore.scene, crossing = bridge.scene;
      crossing.position.set(-1.12, .20, .05);
      crossing.rotation.y = Math.PI / 2;
      this.manorArt.add(bank, crossing);
      const islandTree = new Geo();
      tree(islandTree, new Rand(341), 0, 0, .31, ['#f2b8c6','#f6c9d3','#eaa3b6','#f9dbe1'], false);
      const blossom = islandTree.toGroup();
      blossom.position.y = .28;
      this.manorArt.add(blossom);
      this.manorArt.traverse(o => {
        o.userData.pond = true;
        if (o instanceof Mesh) {
          o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
          o.castShadow = o.receiveShadow = true;
          o.renderOrder = 1.4;
        }
      });
      this.onArtChanged?.(true);
      this.addCascade();
    } catch { /* Preserve the functional basin and removable stones on load failure. */ }
  }
  private addCascade() {
    // Animated water ribbon from the high back ledge into the existing live basin.
    const ribbon = new Mesh(new BoxGeometry(.15,.25,.035), new MeshStandardMaterial({color:'#8ed7e5',transparent:true,opacity:.75,roughness:.2}));
    ribbon.position.set(this.level === 3 ? LV3_BANK_OFFSET - .08 * LV3_BANK_SCALE : -.08, .38, -1.01);
    ribbon.userData.pond = true;
    this.manorArt.add(ribbon);
    this.cascade = ribbon;
  }
  get currentLevel() { return this.level; }
  constructor(level = 1, loadArt = true) {
    this.level = level;
    const r = rng(404);
    const parts: BufferGeometry[] = [];
    // Removable rim stones are rendered by the shared landscape batch.
    // reeds at the back edge, rooted on the bottom
    for (let k = 0; k < 7; k++) {
      const a = -2.2 + k * 0.12;
      const h = 0.5 + r() * 0.35, stem = h + 0.05 - POND_BOTTOM;
      parts.push(paint(place(new ConeGeometry(0.025, stem, 3), [Math.cos(a) * POND_RX * 0.76, POND_BOTTOM + stem / 2, Math.sin(a) * POND_RZ * 0.76], [(r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.05]), '#6f9a46', 0.1, r));
      if (k % 2) parts.push(paint(place(new CylinderGeometry(0.03, 0.03, 0.12, 5), [Math.cos(a) * POND_RX * 0.76, h * 0.8, Math.sin(a) * POND_RZ * 0.76]), '#7a4f2c', 0.06, r));
    }
    // lily pads with one flower
    for (const [x, z, s] of [[0.6, -0.3, 1], [-0.5, 0.45, 0.8], [0.15, 0.55, 0.65]]) {
      const pad = new CylinderGeometry(0.2 * s, 0.2 * s, 0.015, 9, 1, false, 0.3, Math.PI * 2 - 0.6);
      parts.push(paint(place(pad, [x, SURFACE + 0.008, z], [0, r() * 6, 0]), '#5fa34a', 0.06, r));
    }
    for (let k = 0; k < 6; k++) {
      const pet = new ConeGeometry(0.035, 0.09, 3);
      parts.push(paint(place(pet, [0.6 + Math.cos(k) * 0.03, SURFACE + 0.05, -0.3 + Math.sin(k) * 0.03], [0.5, k, 0]), '#f7b6cf', 0.05, r));
    }
    const base = new Mesh(merge(parts), flat());
    base.castShadow = true; base.receiveShadow = true;
    base.renderOrder = INSIDE_ORDER;
    this.group.add(base, ...this.hole());

    const wg = new CylinderGeometry(1, 1, 0.02, level === 3 ? 48 : 24, 1);
    this.shape(wg);
    this.waterMat = new MeshStandardMaterial({ color: '#5fb4d8', transparent: true, opacity: 0.38, roughness: 0.08, metalness: 0.2, depthWrite: false });
    gpuPond(this.waterMat);
    this.water = new Mesh(wg, this.waterMat);
    this.water.position.y = SURFACE;
    this.water.name = 'pond-water';
    this.water.renderOrder = 2;
    // a soft white foam line along the rim, breathing slowly
    const fg = new RingGeometry(level === 3 ? .97 : .90, 1, 48, 1);
    fg.rotateX(-Math.PI / 2);
    this.shape(fg);
    this.foamMat = new MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.4, depthWrite: false });
    this.foam = new Mesh(fg, this.foamMat);
    this.foam.position.y = SURFACE + 0.006;
    this.foam.renderOrder = 3;
    this.group.add(this.water, this.algae, this.foam);
    this.group.position.copy(POND_C);
    this.group.add(this.manorArt);
    if (loadArt) void this.loadManorArt();
  }

  private shape(geometry: BufferGeometry) {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const { x, z } = waterPoint(this.level, p.getX(i), p.getZ(i));
      p.setXYZ(i, x, p.getY(i), z);
    }
    geometry.computeVertexNormals();
  }

  setLevel(level: number, low = false) {
    const lowDetail = level === 3 && low;
    if (level === this.level) {
      if (lowDetail === this.lowDetail) return;
      this.lowDetail = lowDetail;
      this.manorArt.traverse(disposeManorMesh);
      this.manorArt.clear();
      this.cascade = null;
      this.onArtChanged?.(false);
      void this.loadManorArt();
      return;
    }
    // Keep the public group and all fish objects. Replace the basin, lid and surface only.
    this.level = level; this.lowDetail = lowDetail; this.onArtChanged?.(false);
    const replacement = new Pond(level, false);
    for (const child of [...this.group.children]) {
      if (this.fish.some(f => f.mesh === child)) continue;
      this.group.remove(child);
      child.traverse(disposeManorMesh);
    }
    this.group.add(...[...replacement.group.children]);
    replacement.fishMat.dispose(); replacement.rippleMat.dispose();
    this.water = replacement.water; this.waterMat = replacement.waterMat;
    this.manorArt = replacement.manorArt; this.cascade = null;
    void this.loadManorArt();
    this.algae = replacement.algae; this.foam = replacement.foam; this.foamMat = replacement.foamMat;
    this.food = []; this.ripples = [];
    this.group.traverse(o => { o.userData.pond = true; });
    for (const f of this.fish) this.newTarget(f);
  }

  /** The invisible lid that marks the opening, and the basin's inside walls and bottom. */
  private hole(): Mesh[] {
    const lidGeo = new CylinderGeometry(1, 1, 0.001, 32);
    this.shape(lidGeo);
    const lid = new Mesh(lidGeo, new MeshBasicMaterial({
      colorWrite: false, depthWrite: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp,
    }));
    lid.position.y = LID_Y;
    lid.renderOrder = LID_ORDER;
    // sloping walls (visible from the usual high camera) that darken with depth: pale stone at the lip,
    // mossy earth, then deep blue-green at the bottom
    const depth = LID_Y - POND_BOTTOM;
    const basin = new CylinderGeometry(1, 0.72, depth, 32, 5).toNonIndexed();
    this.shape(basin);
    basin.translate(0, LID_Y - depth / 2, 0);
    basin.deleteAttribute('uv');
    const pos = basin.getAttribute('position'), cols = new Float32Array(pos.count * 3);
    const lip = new Color('#b8ab8c'), top = new Color('#7d8a5a'), deep = new Color('#1b3446'), c = new Color(), r = rng(77);
    for (let f = 0; f < pos.count; f += 3) {
      const y = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3;
      const k = Math.max(0, Math.min(1, (y - POND_BOTTOM) / depth));
      if (k > 0.85) c.lerpColors(top, lip, (k - 0.85) / 0.15); else c.lerpColors(deep, top, (k / 0.85) ** 1.4);
      c.multiplyScalar(0.94 + r() * 0.12);
      for (let v = 0; v < 3; v++) cols.set([c.r, c.g, c.b], (f + v) * 3);
    }
    basin.setAttribute('color', new Float32BufferAttribute(cols, 3));
    const inside = new Mesh(basin, new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.95, side: BackSide,
      depthFunc: AlwaysDepth, stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc,
    }));
    inside.receiveShadow = true;
    inside.renderOrder = BASIN_ORDER;
    return [lid, inside];
  }

  /** Swim height for a fish so its top fin stays under the surface (y of the fish's origin). */
  private swimY(mesh: Object3D) {
    const box = new Box3().setFromObject(mesh);
    return SURFACE - FIN_CLEARANCE - (box.max.y - mesh.getWorldPosition(new Vector3()).y);
  }

  setFish(list: { id: string; kind: FishKind; at: number }[], now: number) {
    const want = list.map((f) => f.id + f.kind).join(',');
    if (this.group.userData.fishKey === want) return;
    this.group.userData.fishKey = want;
    for (const f of this.fish) { this.group.remove(f.mesh); f.mixer?.stopAllAction(); f.fallback.geometry.dispose(); }
    this.fish = list.map((f, i) => {
      const r = rng(i * 97 + f.kind.length * 13 + 1);
      const mesh = new Group();
      const fallback = new Mesh(fishGeometry(f.kind, r), this.fishMat); fallback.renderOrder = INSIDE_ORDER; mesh.add(fallback);
      const age = Math.max(0, (now - f.at) / 86400000);
      mesh.scale.setScalar(0.85 + Math.min(0.55, age * 0.04)); // they grow a little over the weeks
      mesh.renderOrder = INSIDE_ORDER;
      this.group.add(mesh);
      const a = r() * Math.PI * 2;
      return { mesh, fallback, kind: f.kind, x: Math.cos(a) * 0.5, z: Math.sin(a) * 0.4, heading: r() * 6, tx: 0, tz: 0, phase: r() * 6, speed: 0.18 + r() * 0.1, y: this.swimY(mesh) };
    });
    for (const f of this.fish) { this.newTarget(f); void this.attachModel(f); }
  }

  private async attachModel(f: Swimmer) {
    try {
      const source = await fishModel(f.kind);
      if (!this.fish.includes(f)) return;
      const model = clone(source.scene);
      model.rotation.y = Math.PI / 2; // authored +Z becomes the swimmer's +X
      model.traverse(o => { o.renderOrder = INSIDE_ORDER; o.userData.pond = true; });
      f.fallback.visible = false; f.mesh.add(model);
      f.mixer = new AnimationMixer(model);
      const clip = source.animations.find(a => a.name === 'swim') ?? source.animations[0];
      if (clip) f.mixer.clipAction(clip).play();
      f.y = this.swimY(f.mesh);
    } catch { /* A failed model retains the existing procedural fish. */ }
  }

  setState(hungry: boolean, dirty: boolean, algae: boolean) {
    this.hungry = hungry; this.dirty = dirty;
    this.waterMat.color.set(dirty ? '#7a8a52' : '#5fb4d8');
    this.waterMat.opacity = dirty ? 0.72 : 0.38;
    if (algae && !this.algae.children.length) {
      const r = rng(9);
      for (let k = 0; k < 9; k++) {
        const b = new Mesh(paint(place(new CylinderGeometry(0.12 + r() * 0.12, 0.12, 0.01, 7), [(r() - 0.5) * 2, SURFACE + 0.012, (r() - 0.5) * 1.4]), '#4d8a2e', 0.12, r), flat());
        this.algae.add(b);
      }
    } else if (!algae) this.algae.clear();
  }

  /** Drop food at a point (world coords); fish rush to it. */
  feed(at?: Vector3) {
    const r = rng(Math.floor(this.t * 1000));
    for (let k = 0; k < 10; k++) {
      const x = (at ? at.x - POND_C.x : 0) + (r() - 0.5) * 0.5, z = (at ? at.z - POND_C.z : 0) + (r() - 0.5) * 0.4;
      const m = new Mesh(new OctahedronGeometry(0.018, 0), new MeshStandardMaterial({ color: '#b5793a', flatShading: true }));
      m.position.set(x, SURFACE + 0.3, z);
      m.renderOrder = INSIDE_ORDER;
      this.group.add(m);
      this.food.push({ mesh: m, x, z, t: 0 });
    }
  }

  private newTarget(f: Swimmer) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.72; // the walls slope in, keep clear of them
    const fraction = Math.max(this.level >= 2 ? .37 : 0, d);
    const point = waterPoint(this.level, Math.cos(a) * fraction, Math.sin(a) * fraction);
    f.tx = point.x; f.tz = point.z;
  }

  update(dt: number) {
    this.t += dt;
    if (this.cascade) this.cascade.scale.x = .92 + Math.sin(this.t * 7) * .08;
    const lazy = this.hungry || this.dirty;
    this.water.position.y = SURFACE + Math.sin(this.t * 1.3) * 0.004;
    this.foamMat.opacity = (this.level === 3 ? .16 : .32) + Math.sin(this.t * .9) * (this.level === 3 ? .045 : .10);
    this.foam.scale.setScalar((this.level >= 3 ? .92 : 1) * (1 + Math.sin(this.t * 0.9) * 0.012));
    // rain: little rings that spread and fade
    if (this.rainRate > 0 && Math.random() < this.rainRate * dt) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.85;
      const g = new RingGeometry(0.03, 0.05, 16, 1); g.rotateX(-Math.PI / 2);
      const m = new Mesh(g, this.rippleMat.clone());
      const point = waterPoint(this.level, Math.cos(a) * d, Math.sin(a) * d);
      m.position.set(point.x, SURFACE + 0.008, point.z);
      m.renderOrder = 3;
      this.group.add(m);
      this.ripples.push({ m, t: 0 });
    }
    for (const r of this.ripples) {
      r.t += dt;
      r.m.scale.setScalar(1 + r.t * 5);
      (r.m.material as MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - r.t / 0.9));
    }
    for (const r of this.ripples.filter((x) => x.t > 0.9)) { this.group.remove(r.m); r.m.geometry.dispose(); (r.m.material as MeshBasicMaterial).dispose(); }
    this.ripples = this.ripples.filter((x) => x.t <= 0.9);
    // food sinks slowly and disappears after a while
    for (const fd of this.food) { fd.t += dt; fd.mesh.position.y = Math.max(SURFACE - 0.08, fd.mesh.position.y - dt * 0.25); }
    const eaten = this.food.filter((fd) => fd.t > 8);
    for (const fd of eaten) { this.group.remove(fd.mesh); fd.mesh.geometry.dispose(); }
    this.food = this.food.filter((fd) => fd.t <= 8);
    for (const f of this.fish) {
      f.mixer?.update(dt * (lazy ? .3 : 1));
      let tx = f.tx, tz = f.tz, speed = f.speed * (lazy ? 0.18 : 1);
      if (this.food.length) {
        const fd = this.food[Math.floor(f.phase * 10) % this.food.length];
        tx = fd.x; tz = fd.z; speed = f.speed * 2.6;
        if (Math.hypot(fd.x - f.x, fd.z - f.z) < 0.06) fd.t = Math.max(fd.t, 7.9);
      }
      const want = Math.atan2(tz - f.z, tx - f.x);
      let d = want - f.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      f.heading += Math.max(-2.5 * dt, Math.min(2.5 * dt, d));
      f.x += Math.cos(f.heading) * speed * dt;
      f.z += Math.sin(f.heading) * speed * dt;
      // stay inside the ellipse
      const offset = this.level === 3 ? LV3_BANK_OFFSET : 0;
      const localX = f.x - offset;
      const edge = waterPoint(this.level, Math.sign(localX) || 1, Math.sign(f.z) || 1);
      const e = (localX / ((edge.x - offset) * .78)) ** 2 + (f.z / (edge.z * .78)) ** 2;
      if (this.level === 3 && Math.hypot(f.x - LV3_BOAT.x, f.z - LV3_BOAT.z) < .42) { f.x += .45; this.newTarget(f); }
      if (this.level >= 2 && Math.hypot(f.x,f.z) < .38) { const a = Math.atan2(f.z,f.x); f.x = Math.cos(a)*.39; f.z = Math.sin(a)*.39; this.newTarget(f); }
      if (e > 1) { f.x = offset + (f.x - offset) / Math.sqrt(e); f.z /= Math.sqrt(e); this.newTarget(f); }
      if (Math.hypot(tx - f.x, tz - f.z) < 0.1 && !this.food.length) this.newTarget(f);
      const wig = Math.sin(this.t * (lazy ? 3 : 9) + f.phase) * (lazy ? 0.08 : 0.25);
      // bob only downward so the fins never break the surface; lazy fish sink a little
      f.mesh.position.set(f.x, f.y - (lazy ? 0.06 : 0) - (1 + Math.sin(this.t * 0.7 + f.phase)) * 0.008, f.z);
      f.mesh.rotation.set(0, -f.heading + wig, 0);
    }
  }
}

// BD-188 reserve files are copied byte-for-byte by the build; decode each kind only once.
const fishModels = new Map<string, ReturnType<typeof loadModel>>();
function fishModel(kind: FishKind) {
  const id = kind === 'ranchu' ? 'ryukin' : kind;
  let promise = fishModels.get(id);
  if (!promise) { promise = loadModel(`${import.meta.env.BASE_URL}models/fish/${id}.glb`); fishModels.set(id, promise); }
  return promise;
}
