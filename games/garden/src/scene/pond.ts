// The pond and its ornamental fish. A deep basin sunk into the island: stone rim, dark walls going down,
// fish under a see-through surface. Fish wander; hungry fish sink and barely move; feeding sends them to the food.
//
// The island cap is one coarse mesh, so the hole is cut with the stencil buffer instead of geometry: an
// invisible lid at ground level marks the opening (only where nothing nearer covers it), then the basin's
// inside faces draw there ignoring the ground's depth, then fish, reeds and food draw normally inside.
import { Geo, P, Rand, type V3 } from './artisan';
import { plantingSeason } from './planting';
import { CHERRY, speciesTree } from './species-trees';
import { POND_CENTER, POND_FALL_ANGLE, pondCenter, pondPoint, type PondShape } from '../home-expansion';
import { loadModel } from '../loading';
import { manorBoardwalk, manorWaterfallShore, pondShorePoint } from './manor-landscape';
import { disposeManorMesh, loadManorModel, mountManorModel } from './manor-model';
import type { ManorModelSlot } from '../home-model-slots';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AnimationMixer, Box3, Object3D } from 'three';
import { gpuPond } from './grass';
import {
  Group, Mesh, MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, CylinderGeometry, SphereGeometry, ConeGeometry,
  OctahedronGeometry, Color, Vector3, DoubleSide, BackSide, RingGeometry, MeshBasicMaterial,
  AlwaysStencilFunc, EqualStencilFunc, ReplaceStencilOp, AlwaysDepth,
} from 'three';
import { paint, place, merge, rng, Rng } from './lowpoly';
import type { FishKind } from '../sim';

export const POND_C = new Vector3(POND_CENTER.x, 0, POND_CENTER.z);
const SURFACE = 0.17;
const WATER_INSET = .035;
const CLEAN_WATER = '#67bfd1';
const TAU = Math.PI * 2;

/** Expanded basins reach out from near their north bank, so spread things over the open side. */
const openAngle = (shape: PondShape, t: number) => shape === 2 || shape === 3 ? .15 + t * 2.85 : t * TAU;

function waterPoint(shape: PondShape, x: number, z: number) {
  const distance = Math.hypot(x, z);
  const p = pondPoint(shape, Math.atan2(z, x), shape === 1 || shape === 'legacy' ? 0 : -WATER_INSET);
  return { x: p.x * distance, z: p.z * distance };
}

/** Bottom of the basin: deep enough that the tallest fish model (~0.45 with fins at full size) stays underwater. */
export const POND_BOTTOM = -0.58;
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

  private level: number;
  private shoreline: PondShape;
  private lowDetail = false;
  private manorArt = new Group();
  private artGeneration = 0;
  private cascadeTime = { value: 0 };
  private boatPoint: { x: number; z: number } | null = null;
  onArtChanged: ((loaded: boolean) => void) | null = null;
  get hasManorArt() { return this.manorArt.children.length > 0; }
  get currentShape() { return this.shoreline; }

  private async loadManorArt() {
    const generation = ++this.artGeneration;
    if (this.level === 1) return;
    // Only the full basin reserves ground for the waterfall, long deck, boat and pergola.
    const full = this.level === 3 && this.shoreline === 3;
    const shore = new Group(), walk = manorBoardwalk(this.shoreline, full ? 3 : 2);
    shore.name = `home-pond-lv${this.level}`;
    walk.name = this.level === 3 ? 'home-boardwalk-lv3' : 'home-pond-dock';
    const geo = new Geo(), random = new Rand(341);
    // A continuous low bank joins the water to the lawn. Raised stones and
    // planting occur in pockets, leaving gaps where the wet gravel shows.
    const bank = (angle: number, inset: number, y: number): V3 => {
      const p = pondPoint(this.shoreline, angle, inset);
      return [p.x, y, p.z];
    };
    const shoreSteps = full ? 84 : 64;
    for (let i = 0; i < shoreSteps; i++) {
      const a = TAU * i / shoreSteps, b = TAU * (i + 1) / shoreSteps;
      const shelf = (t: number) => -.20 - .09 * Math.cos(3 * t + .5);
      geo.quad(bank(a, shelf(a), .085), bank(b, shelf(b), .085), bank(b, .04, .195),
        bank(a, .04, .195), random.choice(['#aab49b', '#a7b49e', '#b9bca1']));
      geo.quad(bank(a, .04, .195), bank(b, .04, .195), bank(b, .19, .035),
        bank(a, .19, .035), '#9eae77');
      const atDeck = !full ? a >= .70 && a <= 1.24
        : a >= .39 && a <= 2.01;
      if (atDeck || Math.cos(4 * a + .4) + .55 * Math.sin(7 * a) < -.72) continue;
      const p = pondPoint(this.shoreline, a, random.uniform(-.13, .02));
      const w = random.uniform(.17, .33);
      geo.ell(p.x, .14, p.z, w, random.uniform(.08, .17), w * .81,
        random.choice(['#bfba9f', '#cdc6aa', '#9d9e8f', '#abb49c']), 7, 3);
      if (i % 5 === 0) {
        const [x, y, z] = bank(a, .10, .12);
        for (let j = 0; j < 5; j++) {
          const t = TAU * j / 5 + a;
          geo.leaf([x, y, z], [x + Math.cos(t) * .18, y + random.uniform(.23, .44), z + Math.sin(t) * .18],
            .052, random.choice([P.leaf2, P.leaf3]));
        }
        geo.ell(x + .09, .27, z, .054, .035, .052, P.yellow, 6, 3);
      }
    }
    // Low drifts follow the wet bank. The open reaches between them frame the koi.
    for (const [angle, color] of [[2.10, P.white], [2.83, P.pink], [3.36, P.purple],
      [4.57, P.white], [5.13, P.yellow], [5.85, P.pink]] as const) {
      for (let j = 0; j < 9; j++) {
        const [x, y, z] = bank(angle + random.uniform(-.13, .13), random.uniform(-.06, .12), .15);
        const h = random.uniform(.09, .24);
        geo.ell(x, y, z, .12, .09, .105, random.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
        geo.cyl([x, y, z], [x, y + h, z], .011, P.leaf2, 4);
        for (let k = 0; k < 5; k++) {
          const t = TAU * k / 5;
          geo.ell(x + .037 * Math.cos(t), y + h, z + .037 * Math.sin(t), .039, .026, .037, color, 5, 2);
        }
        geo.ell(x, y + h + .013, z, .023, .017, .023, P.gold, 5, 2);
      }
    }
    const blossom = this.cherryIslet();
    if (this.small) geo.ell(blossom.x, .095, blossom.z, .34, .16, .28, P.rock2, 8, 4);
    else {
    geo.ell(blossom.x, .05, blossom.z, .56, .24, .50, P.rock2, 9, 4);
    geo.ell(blossom.x, .20, blossom.z, .46, .12, .41, '#93b262', 9, 4);
    for (let i = 0; i < 9; i++) {
      const a = TAU * i / 9 + random.uniform(-.12, .12), w = random.uniform(.11, .17);
      geo.ell(blossom.x + Math.cos(a) * .55, .15, blossom.z + Math.sin(a) * .49, w, w * .75, w * .9, random.choice(['#bfba9f', '#cdc6aa', '#abb49c']), 7, 3);
      if (i % 3 === 0) geo.ell(blossom.x + Math.cos(a) * .32, .33, blossom.z + Math.sin(a) * .28, .06, .05, .06, random.choice([P.white, P.pink]), 6, 3);
    }
    }
    speciesTree(geo, random, { kind: 'sakura', season: plantingSeason(), leaves: CHERRY, stage: 2, size: full ? .68 : this.small ? .48 : .55, at: [blossom.x, this.small ? .17 : .28, blossom.z], bare: true });
    shore.add(geo.toGroup({ receive: true }));
    this.manorArt.add(shore, walk);

    const boat = new Group();
    if (full) {
      shore.add(manorWaterfallShore(this.shoreline));
      this.addCascade(shore);
      const berth = 1.34;
      const at = pondShorePoint(this.shoreline, berth, -1.16);
      const ahead = pondShorePoint(this.shoreline, berth + .02, -1.16);
      const yaw = Math.atan2(ahead.x - at.x, ahead.z - at.z);
      this.boatPoint = at;
      boat.name = 'home-pond-boat';
      boat.position.set(at.x, SURFACE - .048, at.z);
      boat.scale.setScalar(1.13);
      boat.rotation.y = yaw;
      const postAt = pondShorePoint(this.shoreline, 1.31, -.56);
      const post: V3 = [postAt.x, .49, postAt.z];
      const bow: V3 = [at.x + .46 * Math.sin(yaw), .32, at.z + .46 * Math.cos(yaw)];
      const slack: V3 = [(post[0] + bow[0]) / 2, .30, (post[2] + bow[2]) / 2];
      const line = new Geo();
      line.cyl(post, slack, .014, P.rope, 6);
      line.cyl(slack, bow, .014, P.rope, 6);
      shore.add(line.toGroup({ receive: true }));
      const hull = new Geo();
      hull.ell(0, .075, 0, .28, .10, .47, P.woodmid, 8, 3);
      hull.box(0, .15, -.06, .37, .035, .12, P.woodlight);
      boat.add(hull.toGroup({ receive: true }));
      this.manorArt.add(boat);
    }
    this.markArt(this.manorArt);
    this.onArtChanged?.(true);
    if (full) {
      const model = await loadManorModel('home-pond-boat', this.lowDetail);
      if (!model) return;
      if (generation !== this.artGeneration) { model.scene.traverse(disposeManorMesh); return; }
      mountManorModel(boat, model.scene);
      this.markArt(boat);
    }
  }

  /** The small rock island with the cherry tree, in open water (pond-local). */
  private get small() { return this.shoreline === 'legacy'; }
  private cherryIslet() {
    if (this.small) return pondPoint(this.shoreline, 2.25, -.13);
    // in the full basin it stands forward, leaving the waterfall in view
    return this.shoreline === 3 ? { x: -.25, z: 1.95 } : pondPoint(this.shoreline, 2.62, -1.25);
  }

  private markArt(group: Group) {
    group.traverse(node => {
      node.userData.pond = true;
      if (node instanceof Mesh) node.renderOrder = 1.4;
    });
  }

  private addCascade(shore: Group) {
    const angle = POND_FALL_ANGLE;
    const vertices: number[] = [], uvs: number[] = [], indices: number[] = [];
    // Outward distance, elevation and half-width from the spring to the splash pool.
    const sections = [
      [.70, .83, .20], [.48, .83, .46], [.14, .82, .64], [-.16, .80, .62],
      [-.33, .76, .59], [-.44, .68, .58], [-.55, .50, .59],
      [-.62, .28, .62], [-.67, SURFACE + .032, .66], [-.89, SURFACE + .018, .74],
    ];
    const lanes = 18;
    for (const [row, [out, y, width]] of sections.entries()) {
      for (let j = 0; j <= lanes; j++) {
        const u = j / lanes, side = (u * 2 - 1) * width;
        const lip = .048 * Math.sin(u * 15) + .022 * Math.sin(u * 27);
        const at = pondPoint(this.shoreline, angle, out + lip);
        vertices.push(at.x - Math.sin(angle) * side, y + .009 * Math.cos(u * 25),
          at.z + Math.cos(angle) * side);
        uvs.push(u, row / (sections.length - 1));
        if (row && j) {
          const n = row * (lanes + 1) + j;
          indices.push(n - lanes - 2, n - 1, n, n - lanes - 2, n, n - lanes - 1);
        }
      }
    }
    const sheet = new BufferGeometry();
    sheet.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    sheet.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    sheet.setIndex(indices);
    sheet.computeVertexNormals();
    const water = new MeshStandardMaterial({ color: '#78c6ce', side: DoubleSide, roughness: .36 });
    water.onBeforeCompile = shader => {
      shader.uniforms.uFlowTime = this.cascadeTime;
      shader.vertexShader = 'varying vec2 vFall;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvFall = uv;');
      shader.fragmentShader = 'varying vec2 vFall; uniform float uFlowTime;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        float lane = vFall.x * 47.0 + 1.0 * sin(vFall.x * 22.0) + .4 * sin(vFall.y * 11.0 - uFlowTime * 2.4);
        float crest = smoothstep(.34, .56, vFall.y);
        float streak = smoothstep(.18, .93, sin(lane)) * (.65 + .35 * sin(vFall.y * 27.0 - uFlowTime * 7.0 + lane));
        float splash = smoothstep(.78, .93, vFall.y) * (.5 + .5 * sin(lane * 1.7 + vFall.y * 40.0 - uFlowTime * 5.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .95, .91), .13 + crest * streak * .72 + splash * .25);`);
    };
    const fall = new Mesh(sheet, water);
    fall.name = 'pond-spring-cascade';
    shore.add(fall);
    const foam = new Geo(), random = new Rand(733);
    for (let k = 0; k < 27; k++) {
      const side = random.uniform(-.68, .68);
      const at = pondPoint(this.shoreline, angle, random.uniform(-.96, -.68));
      foam.ell(at.x - Math.sin(angle) * side, SURFACE + .026, at.z + Math.cos(angle) * side,
        random.uniform(.044, .11), random.uniform(.016, .050), .064, '#d7eee4', 7, 3);
    }
    shore.add(foam.toGroup({ receive: true }));
  }

  frame(aspect: number, fov: number) {
    const points = Array.from({ length: 48 }, (_, i) => {
      const bank = pondPoint(this.shoreline, i * TAU / 48, .29);
      return new Vector3(bank.x, .03, bank.z);
    });
    const tree = this.cherryIslet();
    points.push(new Vector3(tree.x - .3, 1.3, tree.z));
    const direction = new Vector3(.35, .63, 1).normalize();
    const right = new Vector3(direction.z, 0, -direction.x).normalize();
    const up = direction.clone().cross(right);
    const mid = (axis: Vector3) => {
      const dots = points.map(p => p.dot(axis));
      return (Math.min(...dots) + Math.max(...dots)) * .5;
    };
    const center = right.clone().multiplyScalar(mid(right)).addScaledVector(up, mid(up))
      .addScaledVector(direction, mid(direction));
    const vertical = Math.tan(fov * Math.PI / 360) * .78;
    const horizontal = vertical * aspect;
    const depth = Math.max(...points.map(point => {
      const p = point.clone().sub(center);
      return p.dot(direction) + Math.max(Math.abs(p.dot(right)) / horizontal, Math.abs(p.dot(up)) / vertical);
    }));
    const at = pondCenter(this.shoreline);
    return { target: center.add(new Vector3(at.x, 0, at.z)), offset: direction.multiplyScalar(depth) };
  }

  get currentLevel() { return this.level; }
  constructor(level = 1, loadArt = true, shoreline: PondShape = level >= 3 ? 3 : level >= 2 ? 2 : 1) {
    this.level = level;
    this.shoreline = shoreline;
    const r = rng(404);
    const parts: BufferGeometry[] = [];
    // Removable rim stones are rendered by the shared landscape batch.
    // Cattails and pads follow the tier's shoreline and leave the centre free for fish.
    for (const start of level === 1 ? [-2.2] : [-1.65, 2.72, .24]) {
      for (let k = 0; k < 7; k++) {
        const a = start + k * .075;
        const { x, z } = waterPoint(shoreline, Math.cos(a) * .87, Math.sin(a) * .87);
        const h = .38 + r() * .30, stem = h + .05 - POND_BOTTOM;
        parts.push(paint(place(new ConeGeometry(.021, stem, 3), [x, POND_BOTTOM + stem / 2, z],
          [(r() - .5) * .13, 0, (r() - .5) * .13]), '#6f9a46', .10, r));
        if (k % 2) parts.push(paint(place(new CylinderGeometry(.027, .027, .102, 5), [x, h * .81, z]), '#7a4f2c', .06, r));
      }
    }
    const pads = level === 1 ? [[.38, -.26], [-.32, .39], [.12, .47]]
      : [[.42, -.37], [-.61, -.15], [-.33, .59], [.07, .64], [-.68, .37], [.24, -.63]];
    for (const [i, [px, pz]] of pads.entries()) {
      const { x, z } = waterPoint(shoreline, px, pz);
      const s = .72 + r() * .37;
      const pad = new CylinderGeometry(.19 * s, .19 * s, .015, 9, 1, false, .3, TAU - .6);
      parts.push(paint(place(pad, [x, SURFACE + .008, z], [0, r() * 6, 0]), '#73a64c', .1, r));
      if (i % 3 !== 0) continue;
      for (let k = 0; k < 6; k++) {
        const a = k * TAU / 6;
        parts.push(paint(place(new ConeGeometry(.036, .088, 3), [x + Math.cos(a) * .031, SURFACE + .048, z + Math.sin(a) * .031],
          [.57, a, 0]), '#f7b6cf', .06, r));
      }
    }
    const base = new Mesh(merge(parts), flat());
    base.castShadow = true; base.receiveShadow = true;
    base.renderOrder = INSIDE_ORDER;
    this.group.add(base, ...this.hole());

    const wg = new CylinderGeometry(1, 1, 0.02, level === 1 ? 32 : 64, 1);
    this.shape(wg);
    this.waterMat = new MeshStandardMaterial({ color: CLEAN_WATER, transparent: true, opacity: 0.28, roughness: 0.14, metalness: 0.12, depthWrite: false });
    gpuPond(this.waterMat);
    this.water = new Mesh(wg, this.waterMat);
    this.water.position.y = SURFACE;
    this.water.name = 'pond-water';
    this.water.renderOrder = 2;
    // a soft white foam line along the rim, breathing slowly
    const fg = new RingGeometry(level === 1 ? .96 : .987, 1, level === 1 ? 32 : 64, 1);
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
      const { x, z } = waterPoint(this.shoreline, p.getX(i), p.getZ(i));
      p.setXYZ(i, x, p.getY(i), z);
    }
    geometry.computeVertexNormals();
  }

  setLevel(level: number, low = false, shoreline: PondShape = level >= 3 ? 3 : level >= 2 ? 2 : 1) {
    const lowDetail = level === 3 && low;
    if (level === this.level && shoreline === this.shoreline) {
      if (lowDetail === this.lowDetail) return;
      this.lowDetail = lowDetail;
      this.manorArt.traverse(disposeManorMesh);
      this.manorArt.clear();
      this.boatPoint = null;
      this.onArtChanged?.(false);
      void this.loadManorArt();
      return;
    }
    // Keep the public group and all fish objects. Replace the basin, lid and surface only.
    this.level = level; this.shoreline = shoreline; this.lowDetail = lowDetail; this.onArtChanged?.(false);
    const replacement = new Pond(level, false, shoreline);
    for (const child of [...this.group.children]) {
      if (this.fish.some(f => f.mesh === child)) continue;
      this.group.remove(child);
      child.traverse(disposeManorMesh);
    }
    this.group.add(...[...replacement.group.children]);
    replacement.fishMat.dispose(); replacement.rippleMat.dispose();
    this.water = replacement.water; this.waterMat = replacement.waterMat;
    this.manorArt = replacement.manorArt; this.boatPoint = null;
    void this.loadManorArt();
    this.algae = replacement.algae; this.foam = replacement.foam; this.foamMat = replacement.foamMat;
    this.food = []; this.ripples = [];
    this.group.traverse(o => { o.userData.pond = true; });
    for (const f of this.fish) this.newTarget(f);
  }

  /** The invisible lid that marks the opening, and the basin's inside walls and bottom. */
  private hole(): Mesh[] {
    const lidGeo = new CylinderGeometry(1, 1, 0.001, this.level === 1 ? 32 : 64);
    this.shape(lidGeo);
    const lid = new Mesh(lidGeo, new MeshBasicMaterial({
      colorWrite: false, depthWrite: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp,
    }));
    lid.position.y = LID_Y;
    lid.renderOrder = LID_ORDER;
    // Sloping walls and sunlit basin floor with clear shallow-to-deep color layering:
    // warm sandy rim -> bright aqua shelf -> deep clear turquoise bed.
    const depth = LID_Y - POND_BOTTOM;
    const basin = new CylinderGeometry(1, 0.70, depth, this.level === 1 ? 32 : 64, 6).toNonIndexed();
    this.shape(basin);
    basin.translate(0, LID_Y - depth / 2, 0);
    basin.deleteAttribute('uv');
    const pos = basin.getAttribute('position'), cols = new Float32Array(pos.count * 3);
    const lip = new Color('#dfd1ab'), shallow = new Color('#84cfc5'), deep = new Color('#246a82'), c = new Color(), r = rng(77);
    for (let f = 0; f < pos.count; f += 3) {
      const y = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3;
      const k = Math.max(0, Math.min(1, (y - POND_BOTTOM) / depth));
      if (k > 0.78) c.lerpColors(shallow, lip, (k - 0.78) / 0.22);
      else c.lerpColors(deep, shallow, (k / 0.78) ** 1.35);
      c.multiplyScalar(0.93 + r() * 0.14);
      for (let v = 0; v < 3; v++) cols.set([c.r, c.g, c.b], (f + v) * 3);
    }
    basin.setAttribute('color', new Float32BufferAttribute(cols, 3));
    const inside = new Mesh(basin, new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.92, side: BackSide,
      depthFunc: AlwaysDepth, stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc,
    }));
    inside.receiveShadow = true;
    inside.renderOrder = BASIN_ORDER;

    // Underwater riverbed pebbles, flat stepping stones, and aquatic weed tufts visible through clear water.
    const bedGeo = new Geo(), bedRand = new Rand(419);
    const pebbleCount = this.level === 1 ? 18 : 34;
    for (let i = 0; i < pebbleCount; i++) {
      const a = openAngle(this.shoreline, bedRand.uniform(0, 1)), d = Math.sqrt(bedRand.uniform(.06, .74));
      const pt = waterPoint(this.shoreline, Math.cos(a) * d, Math.sin(a) * d);
      const y = POND_BOTTOM + .03 + Math.max(0, d - .55) * .35;
      const w = bedRand.uniform(.09, .24);
      bedGeo.ell(pt.x, y, pt.z, w, w * bedRand.uniform(.32, .52), w * bedRand.uniform(.75, 1.1),
        bedRand.choice(['#c9be9e', '#9fb5aa', '#7fa19c', '#b7ae94', '#6d8f92']), 6, 3);
    }
    const weedCount = this.level === 1 ? 6 : 12;
    for (let i = 0; i < weedCount; i++) {
      const a = openAngle(this.shoreline, bedRand.uniform(0, 1)), d = bedRand.uniform(.32, .68);
      const pt = waterPoint(this.shoreline, Math.cos(a) * d, Math.sin(a) * d);
      const base = POND_BOTTOM + .04 + Math.max(0, d - .55) * .30;
      for (let k = 0; k < 4; k++) {
        const ba = a + k * 1.5 + bedRand.uniform(-.3, .3);
        bedGeo.leaf([pt.x, base, pt.z],
          [pt.x + Math.cos(ba) * .12, base + bedRand.uniform(.18, .32), pt.z + Math.sin(ba) * .12],
          .04, bedRand.choice(['#3e7d5e', '#4f9169', '#2f6a54']));
      }
    }
    const bedMesh = new Mesh(bedGeo.geometry('all')!, new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.9,
      stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc,
    }));
    bedMesh.renderOrder = BASIN_ORDER + .05;
    return [lid, inside, bedMesh];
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
      mesh.scale.setScalar(1.12 + Math.min(0.55, age * 0.04)); // vivid, readable koi silhouette
      mesh.renderOrder = INSIDE_ORDER;
      this.group.add(mesh);
      const a = openAngle(this.shoreline, r());
      return { mesh, fallback, kind: f.kind, ...this.startPoint(a, r()), heading: r() * 6, tx: 0, tz: 0, phase: r() * 6, speed: 0.18 + r() * 0.1, y: this.swimY(mesh) };
    });
    for (const f of this.fish) { this.newTarget(f); void this.attachModel(f); }
  }

  private async attachModel(f: Swimmer) {
    try {
      const source = await fishModel(f.kind);
      if (!this.fish.includes(f)) return;
      const model = clone(source.scene);
      model.rotation.y = Math.PI / 2; // authored +Z becomes the swimmer's +X
      model.traverse(o => {
        o.renderOrder = INSIDE_ORDER;
        o.userData.pond = true;
        if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
          o.material = o.material.clone();
          o.material.roughness = 0.34;
          o.material.metalness = 0.04;
        }
      });
      f.fallback.visible = false; f.mesh.add(model);
      f.mixer = new AnimationMixer(model);
      const clip = source.animations.find(a => a.name === 'swim') ?? source.animations[0];
      if (clip) f.mixer.clipAction(clip).play();
      f.y = this.swimY(f.mesh);
    } catch { /* A failed model retains the existing procedural fish. */ }
  }

  setState(hungry: boolean, dirty: boolean, algae: boolean) {
    this.hungry = hungry; this.dirty = dirty;
    this.waterMat.color.set(dirty ? '#7a8a52' : CLEAN_WATER);
    this.waterMat.opacity = dirty ? 0.72 : 0.28;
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
      const { x, z } = this.clampToWater((at ? at.x - this.group.position.x : 0) + (r() - .5) * .5,
        (at ? at.z - this.group.position.z : 0) + (r() - .5) * .4, .68);
      const m = new Mesh(new OctahedronGeometry(0.018, 0), new MeshStandardMaterial({ color: '#b5793a', flatShading: true }));
      m.position.set(x, SURFACE + 0.3, z);
      m.renderOrder = INSIDE_ORDER;
      this.group.add(m);
      this.food.push({ mesh: m, x, z, t: 0 });
    }
  }

  private clampToWater(x: number, z: number, limit: number) {
    const a = Math.atan2(z, x), distance = Math.hypot(x, z);
    const edge = waterPoint(this.shoreline, Math.cos(a), Math.sin(a));
    const reach = Math.hypot(edge.x, edge.z) * limit;
    return distance <= reach ? { x, z } : { x: x * reach / distance, z: z * reach / distance };
  }

  /** Fish start spread over the open water instead of in one corner. */
  private startPoint(angle: number, along: number) {
    const reach = .25 + along * .42;
    return waterPoint(this.shoreline, Math.cos(angle) * reach, Math.sin(angle) * reach);
  }

  private newTarget(f: Swimmer) {
    const a = openAngle(this.shoreline, Math.random()), d = Math.sqrt(.06 + Math.random() * .94) * 0.72; // the walls slope in, keep clear of them
    const point = waterPoint(this.shoreline, Math.cos(a) * d, Math.sin(a) * d);
    const rock = this.level > 1 && !this.small ? this.cherryIslet() : null;
    const near = rock ? Math.hypot(point.x - rock.x, point.z - rock.z) : 1;
    // swim beside the cherry islet rather than under it
    if (rock && near < .95) { point.x = rock.x + (point.x - rock.x) / (near || 1) * .95; point.z = rock.z + (point.z - rock.z) / (near || 1) * .95; }
    f.tx = point.x; f.tz = point.z;
  }

  update(dt: number) {
    this.t += dt;
    this.cascadeTime.value = this.t;
    const lazy = this.hungry || this.dirty;
    this.water.position.y = SURFACE + Math.sin(this.t * 1.3) * 0.004;
    this.foamMat.opacity = (this.level === 3 ? .16 : .32) + Math.sin(this.t * .9) * (this.level === 3 ? .045 : .10);

    // rain: little rings that spread and fade
    if (this.rainRate > 0 && Math.random() < this.rainRate * dt) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.85;
      const g = new RingGeometry(0.03, 0.05, 16, 1); g.rotateX(-Math.PI / 2);
      const m = new Mesh(g, this.rippleMat.clone());
      const point = waterPoint(this.shoreline, Math.cos(a) * d, Math.sin(a) * d);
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
    for (const fd of eaten) { this.group.remove(fd.mesh); disposeManorMesh(fd.mesh); }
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
      const point = this.clampToWater(f.x, f.z, .75);
      if (point.x !== f.x || point.z !== f.z) {
        f.x = point.x; f.z = point.z;
        this.newTarget(f);
      }
      const boat = this.boatPoint;
      if (boat && Math.hypot(f.x - boat.x, f.z - boat.z) < .35) this.newTarget(f);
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
