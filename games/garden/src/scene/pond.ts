// The pond and its ornamental fish. A deep basin sunk into the island: stone rim, dark walls going down,
// fish under a see-through surface. Fish wander; hungry fish sink and barely move; feeding sends them to the food.
//
// The island cap is one coarse mesh, so the hole is cut with the stencil buffer instead of geometry: an
// invisible lid at ground level marks the opening (only where nothing nearer covers it), then the basin's
// inside faces draw there ignoring the ground's depth, then fish, reeds and food draw normally inside.
import { seasonProgress } from './seasons';
import { GLOW_MAT, Geo, P, Rand, type V3 } from './artisan';
import { flowerClump, plantingSeason } from './planting';
import { CHERRY, speciesTree } from './species-trees';
import { POND_CENTER, POND_FALL_ANGLE, pondCenter, pondPoint, type PondShape } from '../home-expansion';
import { manorBoardwalk, manorWaterfallShore, pondShorePoint } from './manor-landscape';
import { disposeManorMesh, loadManorModel, mountManorModel } from './manor-model';
import type { ManorModelSlot } from '../home-model-slots';
import { Object3D } from 'three';
import { boulder, FIELD_STONE } from './island-mesh';
import { fishGeometry, fishMaterial, FISH_SPECS, type SwimUniforms } from './fish-model';
import { bankPlanting, bedDepth, cattails, lilyRaft, pondBank, pondBasin, pondBed, pondLevel, pondMist, pondSurface, pondWaterMaterial, stoneGroup, waterline } from './pond-parts';
import { frostOnGround, snowOnGround } from './grass';
import { ivyLeaf, mixHex } from './island-mesh';
import { GRASS_BY_SEASON, WITHERED } from './scenery';
import {
  Group, Mesh, MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, CylinderGeometry, CircleGeometry, InstancedMesh,
  OctahedronGeometry, Vector3, DoubleSide, RingGeometry, MeshBasicMaterial,
  AlwaysStencilFunc, EqualStencilFunc, ReplaceStencilOp,
} from 'three';
import { paint, place, rng } from './lowpoly';
import type { FishKind } from '../sim';

export const POND_C = new Vector3(POND_CENTER.x, 0, POND_CENTER.z);
const FULL = 0.17; // where the bank is built to; in winter the water stands lower, see pondLevel
const WATER_INSET = .035;
const CLEAN_WATER = '#67bfd1', COLD_WATER = '#7fb4bd';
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
/** Size of a newly bought fish against its grown model. */
const FISH_BASE = .95;
/** Fish keep their top fin this far under the surface. */
const FIN_CLEARANCE = 0.03;
const LID_Y = 0.015; // just above the grass cap, under the rim stones
// render order inside the pond: lid (stencil) -> basin (ignores ground depth) -> everything in the water
const LID_ORDER = 1, BASIN_ORDER = 1.1, INSIDE_ORDER = 1.2;

const flat = () => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

interface Swimmer {
  mesh: Mesh; swim: SwimUniforms; kind: FishKind; x: number; z: number; heading: number; tx: number; tz: number; phase: number;
  /** Cruising speed, the speed right now, and how fast it is turning. */
  speed: number; pace: number; turn: number;
  /** Height with the top fin just under the surface, and how far below that it likes to swim. */
  y: number; low: number; dive: number; beat: number; kick: number; size: number;
}

const KOI = new Set<FishKind>(['kohaku', 'sanke', 'ogon']);
const SHADE = new Object3D();

export class Pond {
  group = new Group();
  /** Height of the water, and the winter waterline inside the bank. */
  readonly surface = pondLevel();
  private readonly winter = plantingSeason() === 'winter';
  private line: ((a: number) => number) | null = null;
  private icicles: Object3D | null = null;
  private water: Mesh;
  private waterMat: MeshStandardMaterial;
  private algae = new Group();
  private fish: Swimmer[] = [];
  private food: { mesh: Mesh; x: number; z: number; t: number }[] = [];
  private hungry = false;
  private ripples: { m: Mesh; t: number }[] = [];
  private rainRate = 0;
  private rippleMat = new MeshBasicMaterial({ color: '#eaf6ff', transparent: true, opacity: 0.6, depthWrite: false });
  /** Raindrops on the water: drops per second (0 = dry). */
  setRain(rate: number) { this.rainRate = rate; }
  private dirty = false;
  private t = 0;
  /** Soft shadows the fish cast on the bed. */
  private shades = new InstancedMesh(new CircleGeometry(1, 10).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#0d3947', transparent: true, opacity: .2, depthWrite: false }), 24);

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
    const shore = new Group(), walk = manorBoardwalk(this.shoreline, full ? 3 : 2, this.glow);
    shore.name = `home-pond-lv${this.level}`;
    walk.name = this.level === 3 ? 'home-boardwalk-lv3' : 'home-pond-dock';
    const geo = new Geo(), random = new Rand(341);
    // The bank itself belongs to the basin; here come the stones and planting in pockets, with open reaches between.
    const atDeck = (a: number) => { const t = (a % TAU + TAU) % TAU; return !full ? t >= .66 && t <= 1.28 : t >= .37 && t <= 2.03; };
    const atFall = (a: number) => full && Math.abs(Math.atan2(Math.sin(a - POND_FALL_ANGLE), Math.cos(a - POND_FALL_ANGLE))) < .46;
    const steps = full ? 58 : 44;
    for (let i = 0; i < steps; i++) {
      const a = TAU * i / steps + random.uniform(-.03, .03), mass = Math.cos(3 * a + .4) + .6 * Math.sin(7 * a);
      if (atDeck(a) || atFall(a) || mass < -.45) continue;
      const p = pondPoint(this.shoreline, a, random.uniform(-.12, .03));
      stoneGroup(geo, random, p.x, .13, p.z, random.uniform(.11, .17) + Math.max(0, mass) * .075);
    }
    bankPlanting(geo, random, (a, m) => pondPoint(this.shoreline, a, m), .2, a => !atDeck(a) && !atFall(a), full ? 74 : 54);
    const blossom = this.cherryIslet();
    const reach = this.small ? .3 : .5;
    boulder(geo, random, [blossom.x, this.small ? .02 : -.02, blossom.z], [reach, .26, reach * .9], FIELD_STONE, 20, this.small ? .2 : .28);
    if (this.winter) for (let i = 0; i < 7; i++) { const a = TAU * i / 7 + random.uniform(-.2, .2), s = random.uniform(.16, .24) * (this.small ? .7 : 1); boulder(geo, random, [blossom.x + Math.cos(a) * reach * .92, this.surface + .02, blossom.z + Math.sin(a) * reach * .84], [s, s * 1.1, s * .9], FIELD_STONE, 14); }
    if (!this.small) {
      geo.ell(blossom.x, .24, blossom.z, .44, .1, .39, mixHex(GRASS_BY_SEASON[plantingSeason()][0], '#6f9a46', .2), 11, 4);
      for (let i = 0; i < 9; i++) { const a = TAU * i / 9 + random.uniform(-.14, .14); stoneGroup(geo, random, blossom.x + Math.cos(a) * .52, .12, blossom.z + Math.sin(a) * .46, random.uniform(.1, .17)); }
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + .5; flowerClump(geo, random, blossom.x + Math.cos(a) * .3, blossom.z + Math.sin(a) * .26, .3, .5, random.choice(['#fff6ee', '#f7a9c0'])); }
    }
    speciesTree(geo, random, { kind: 'sakura', progress: seasonProgress(), season: plantingSeason(), leaves: CHERRY, stage: 2, size: full ? .68 : this.small ? .48 : .55, at: [blossom.x, this.small ? .17 : .28, blossom.z], bare: true });
    // blossom drifting on the water under the branches in spring, red leaves in autumn
    const fallen = { spring: ['#ffc6d6', '#ffdce6', '#f7a9c0'], autumn: ['#c9683c', '#dc9148', '#b9502f'], summer: null, winter: null }[plantingSeason()];
    if (fallen) for (let i = 0; i < (this.small ? 9 : 26); i++) {
      const a = random.uniform(0, TAU), q = reach + random.uniform(.12, this.small ? .5 : 1.1), x = blossom.x + Math.cos(a) * q, z = blossom.z + Math.sin(a) * q, w = random.uniform(.018, .032), b = random.uniform(0, TAU);
      if (!this.wet(x, z, .1)) continue;
      const c = Math.cos(b) * w, d = Math.sin(b) * w;
      geo.quad([x - c, this.surface + .012, z - d], [x + d * .6, this.surface + .015, z - c * .6], [x + c, this.surface + .012, z + d], [x - d * .6, this.surface + .015, z + c * .6], random.choice(fallen));
    }
    shore.add(geo.toGroup({ receive: true }));
    this.manorArt.add(shore, walk);

    const boat = new Group();
    if (full) {
      shore.add(manorWaterfallShore(this.shoreline));
      this.addCascade(shore);
      const berth = 1.34;
      const at = pondShorePoint(this.shoreline, berth, -1.24);
      const ahead = pondShorePoint(this.shoreline, berth + .02, -1.24);
      const yaw = Math.atan2(ahead.x - at.x, ahead.z - at.z);
      this.boatPoint = at;
      boat.name = 'home-pond-boat';
      boat.position.set(at.x, this.surface - .048, at.z);
      boat.scale.setScalar(1.42);
      boat.rotation.y = yaw;
      const postAt = pondShorePoint(this.shoreline, 1.31, -.56);
      const post: V3 = [postAt.x, .49, postAt.z];
      const bow: V3 = [at.x + .58 * Math.sin(yaw), this.surface + .19, at.z + .58 * Math.cos(yaw)];
      const slack: V3 = [(post[0] + bow[0]) / 2, this.surface + .13, (post[2] + bow[2]) / 2];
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
      [-.62, Math.min(.28, this.surface + .11), .62], [-.67, this.surface + .032, .66], [-.89, this.surface + .018, .74],
    ].map(([out, y, width]) => [out, y, width * (this.winter ? .6 : 1)]); // a thinner spring in winter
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
      const side = random.uniform(-.68, .68) * (this.winter ? .62 : 1);
      const at = pondPoint(this.shoreline, angle, random.uniform(-.96, -.68));
      foam.ell(at.x - Math.sin(angle) * side, this.surface + .026, at.z + Math.cos(angle) * side,
        random.uniform(.044, .11), random.uniform(.016, .050), .064, '#d7eee4', 7, 3);
    }
    shore.add(foam.toGroup({ receive: true }));
    if (!this.winter) return;
    // ice hangs from the ledge on both sides of the fall while it freezes
    const ice = new Geo();
    for (let k = 0; k < 26; k++) {
      const side = (k % 2 ? 1 : -1) * random.uniform(.3, .66), at = pondPoint(this.shoreline, angle, random.uniform(-.5, -.4)), long = random.uniform(.1, .34) * (1.25 - Math.abs(side)), x = at.x - Math.sin(angle) * side, z = at.z + Math.cos(angle) * side;
      ice.cyl([x, .7 - long, z], [x, .72, z], .004, random.choice(['#dcecf4', '#c7e0ec', '#eef7fa']), 5, random.uniform(.018, .034));
    }
    this.icicles = ice.toGroup({ receive: true }); this.icicles.name = 'pond-icicles';
    shore.add(this.icicles);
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
  /** Lamp glass on the deck; the world swaps in its own so it follows the night. */
  glow = GLOW_MAT;
  constructor(level = 1, loadArt = true, shoreline: PondShape = level >= 3 ? 3 : level >= 2 ? 2 : 1) {
    this.level = level;
    this.shoreline = shoreline;
    // Removable rim stones are rendered by the shared landscape batch.
    const geo = new Geo(), r = new Rand(404), big = shoreline === 2 || shoreline === 3;
    const to = (x: number, z: number) => waterPoint(shoreline, x, z), free = (x: number, z: number) => this.wet(x, z, .16) && this.clearOfIslet(x, z, .62);
    if (this.winter) this.line = waterline(to, LID_Y, POND_BOTTOM, this.surface); // before anything asks whether it is on the water
    pondBank(geo, shoreline, FULL);
    // Cattails and pads follow the tier's shoreline and leave the centre free for fish.
    for (const [start, n] of (level === 1 ? [[-2.2, 6], [-1.85, 4]] : [[-1.7, 6], [-1.45, 5], [2.72, 6], [2.93, 5], [.2, 5]]) as [number, number][]) {
      const p = to(Math.cos(start) * .9, Math.sin(start) * .9); cattails(geo, r, p.x, p.z, -.12, this.surface, n);
    }
    for (const [i, [px, pz, n]] of (level === 1 ? [[.42, -.34, 5], [-.5, .42, 4]] : [[.45, -.4, 6], [-.63, -.12, 5], [-.36, .66, 6], [.12, .7, 4], [.24, -.66, 4]]).entries()) {
      const p = to(px, pz); lilyRaft(geo, r, p.x, p.z, this.surface, big ? n : n - 1, free, ['#f7a3c1', '#fff1ea', '#f9c56f'][i % 3]);
    }
    if (this.line) {
      // the last leaves of autumn float in by the bank, and some lie on the mud
      for (let i = 0; i < (big ? 46 : 20); i++) {
        const a = r.uniform(0, TAU), edge = this.line(a), afloat = i % 3 > 0, q = edge * (afloat ? 1 - r.uniform(.04, .5) ** 1.4 : 1.05), x = Math.cos(a) * q, z = Math.sin(a) * q, t = r.uniform(0, TAU), tone = r.choice(WITHERED);
        const y = afloat ? this.surface + .012 : LID_Y - bedDepth(this.along(x, z)) * (LID_Y - POND_BOTTOM) + .03;
        if (this.clearOfIslet(x, z, .62)) ivyLeaf(geo, [x, y, z], [Math.cos(t), 0, Math.sin(t)], [0, 1, 0], r.uniform(.045, .075), tone, tone);
      }
    }
    const base = geo.toGroup({ receive: true });
    base.traverse(o => { o.renderOrder = INSIDE_ORDER; });
    this.group.add(base, ...this.hole());

    this.waterMat = pondWaterMaterial(this.winter ? COLD_WATER : CLEAN_WATER);
    this.water = new Mesh(pondSurface(to, level === 1 ? 48 : 96, this.line ?? undefined), this.waterMat);
    this.water.position.y = this.surface;
    this.water.name = 'pond-water';
    this.water.renderOrder = 2;
    this.water.receiveShadow = true;
    this.shades.count = 0; this.shades.frustumCulled = false; this.shades.renderOrder = INSIDE_ORDER - .05;
    this.group.add(this.water, this.algae, this.shades);
    if (this.winter) for (const up of [.07, .15]) { const mist = pondMist(this.water.geometry); mist.position.y = this.surface + up; this.group.add(mist); }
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
      if (this.fish.some(f => f.mesh === child) || child === this.shades) continue;
      this.group.remove(child);
      child.traverse(disposeManorMesh);
    }
    replacement.group.remove(replacement.shades); replacement.shades.geometry.dispose(); replacement.shades.dispose();
    this.group.add(...[...replacement.group.children]);
    replacement.rippleMat.dispose();
    this.water = replacement.water; this.waterMat = replacement.waterMat; this.line = replacement.line;
    this.manorArt = replacement.manorArt; this.boatPoint = null;
    void this.loadManorArt();
    this.algae = replacement.algae;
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
    const to = (x: number, z: number) => waterPoint(this.shoreline, x, z);
    const inside = pondBasin(to, LID_Y, POND_BOTTOM, this.level === 1 ? 40 : 84);
    inside.renderOrder = BASIN_ORDER;
    const bed = new Mesh(pondBed(to, t => openAngle(this.shoreline, t), LID_Y, POND_BOTTOM, this.level > 1).geometry('all')!, new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.9, side: DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc,
    }));
    bed.receiveShadow = true;
    bed.renderOrder = BASIN_ORDER + .05;
    return [lid, inside, bed];
  }

  /** Whether a pond-local point is on the water, `margin` in from the bank. */
  private wet(x: number, z: number, margin = 0) { if (this.line) return Math.hypot(x, z) < this.line(Math.atan2(z, x)) - margin; const p = pondPoint(this.shoreline, Math.atan2(z, x), -margin); return Math.hypot(x, z) < Math.hypot(p.x, p.z); }
  private clearOfIslet(x: number, z: number, gap: number) { if (this.level < 2) return true; const rock = this.cherryIslet(); return Math.hypot(x - rock.x, z - rock.z) > gap; }

  setFish(list: { id: string; kind: FishKind; at: number }[], now: number) {
    const want = list.map((f) => f.id + f.kind).join(',');
    if (this.group.userData.fishKey === want) return;
    this.group.userData.fishKey = want;
    for (const f of this.fish) { this.group.remove(f.mesh); disposeManorMesh(f.mesh); }
    this.fish = list.map((f, i) => {
      const r = rng(i * 97 + f.kind.length * 13 + 1), { material, swim } = fishMaterial(f.kind);
      const mesh = new Mesh(fishGeometry(f.kind), material);
      // a new fish is small and fills out over its first fortnight
      const size = FISH_BASE + Math.min(.38, Math.max(0, (now - f.at) / 86400000) * .027);
      mesh.scale.setScalar(size); mesh.renderOrder = INSIDE_ORDER; mesh.userData.pond = true;
      mesh.geometry.computeBoundingBox();
      this.group.add(mesh);
      return { mesh, swim, kind: f.kind, size: size * FISH_SPECS[f.kind].length, ...this.startPoint(openAngle(this.shoreline, r()), r()), heading: r() * 6, tx: 0, tz: 0, phase: r() * 6,
        speed: (.13 + r() * .07) * (FISH_SPECS[f.kind].length > .25 ? 1.35 : 1), pace: .1, turn: 0, y: this.surface - FIN_CLEARANCE - mesh.geometry.boundingBox!.max.y * size, low: .02 + r() * .14, dive: .1, beat: r() * 6, kick: r() * 2 };
    });
    for (const f of this.fish) this.newTarget(f);
  }

  setState(hungry: boolean, dirty: boolean, algae: boolean) {
    this.hungry = hungry; this.dirty = dirty;
    this.waterMat.color.set(dirty ? '#7a8a52' : this.winter ? COLD_WATER : CLEAN_WATER);
    this.waterMat.opacity = dirty ? 0.72 : 0.24;
    if (algae && !this.algae.children.length) {
      const r = rng(9);
      for (let k = 0; k < 9; k++) {
        const size = 0.12 + r() * 0.12, at = this.clampToWater((r() - 0.5) * 2, (r() - 0.5) * 1.4, 1, size);
        const b = new Mesh(paint(place(new CylinderGeometry(size, 0.12, 0.01, 7), [at.x, this.surface + 0.012, at.z]), '#4d8a2e', 0.12, r), flat());
        b.renderOrder = INSIDE_ORDER;
        this.algae.add(b);
      }
    } else if (!algae) this.algae.clear();
  }

  /** Drop food at a point (world coords); fish rush to it. */
  feed(at?: Vector3) {
    const r = rng(Math.floor(this.t * 1000));
    for (let k = 0; k < 10; k++) {
      const { x, z } = this.clampToWater((at ? at.x - this.group.position.x : 0) + (r() - .5) * .5,
        (at ? at.z - this.group.position.z : 0) + (r() - .5) * .4, this.winter ? .6 : .68);
      const m = new Mesh(new OctahedronGeometry(0.018, 0), new MeshStandardMaterial({ color: '#b5793a', flatShading: true }));
      m.position.set(x, this.surface + 0.3, z);
      m.renderOrder = INSIDE_ORDER;
      this.group.add(m);
      this.food.push({ mesh: m, x, z, t: 0 });
    }
  }

  /**
   * Lays something afloat near a world position: on the water even when winter has drawn it back from the bank, clear of
   * the full basin's front deck, and drawn after the basin.
   */
  float(o: Object3D, x: number, z: number, margin = .3) {
    let at = { x: x - this.group.position.x, z: z - this.group.position.z };
    if (this.shoreline === 3 && at.z > 0 && this.along(at.x, at.z) > .7) at = { x: -1.35, z: 1.6 }; // the deck hides that stretch of bank
    if (this.line) at = this.clampToWater(at.x, at.z, 1, margin);
    o.position.set(at.x + this.group.position.x, this.surface - .04, at.z + this.group.position.z);
    o.traverse(c => { c.renderOrder = Math.max(c.renderOrder, INSIDE_ORDER); });
  }

  /** The nearest point within `limit` of the way to the bank, and at least `margin` inside the winter waterline. */
  private clampToWater(x: number, z: number, limit: number, margin = 0) {
    const a = Math.atan2(z, x), distance = Math.hypot(x, z);
    const edge = waterPoint(this.shoreline, Math.cos(a), Math.sin(a));
    const reach = Math.min(Math.hypot(edge.x, edge.z) * limit, this.line ? this.line(a) - margin : Infinity);
    return distance <= reach ? { x, z } : { x: x * reach / distance, z: z * reach / distance };
  }

  /** Fish start spread over the open water instead of in one corner. */
  private startPoint(angle: number, along: number) {
    const reach = .25 + along * (this.winter ? .32 : .42);
    return waterPoint(this.shoreline, Math.cos(angle) * reach, Math.sin(angle) * reach);
  }

  private newTarget(f: Swimmer) {
    const a = openAngle(this.shoreline, Math.random()), d = Math.sqrt(.06 + Math.random() * .94) * (this.winter ? .56 : .72); // the walls slope in, keep clear of them
    let point = waterPoint(this.shoreline, Math.cos(a) * d, Math.sin(a) * d);
    // koi like company: now and then one sets off after another
    const friend = KOI.has(f.kind) && Math.random() < .45 ? this.fish.filter(o => o !== f && KOI.has(o.kind))[Math.floor(Math.random() * 3)] : undefined;
    if (friend) point = this.clampToWater(friend.tx + (Math.random() - .5) * .7, friend.tz + (Math.random() - .5) * .7, this.winter ? .58 : .72);
    const rock = this.level > 1 && !this.small ? this.cherryIslet() : null;
    const near = rock ? Math.hypot(point.x - rock.x, point.z - rock.z) : 1;
    // swim beside the cherry islet rather than under it
    if (rock && near < .95) { point.x = rock.x + (point.x - rock.x) / (near || 1) * .95; point.z = rock.z + (point.z - rock.z) / (near || 1) * .95; }
    f.tx = point.x; f.tz = point.z;
  }

  update(dt: number) {
    this.t += dt;
    this.cascadeTime.value = this.t;
    if (this.icicles) this.icicles.visible = Math.max(snowOnGround.value, frostOnGround.value) > .12;
    const lazy = this.hungry || this.dirty;
    this.water.position.y = this.surface + Math.sin(this.t * 1.3) * 0.004;
    // rain: little rings that spread and fade
    if (this.rainRate > 0 && Math.random() < this.rainRate * dt) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (this.winter ? .74 : .85);
      const point = waterPoint(this.shoreline, Math.cos(a) * d, Math.sin(a) * d);
      if (this.wet(point.x, point.z, .1)) this.ripple(point.x, point.z);
    }
    for (const r of this.ripples) {
      r.t += dt;
      r.m.scale.setScalar(1 + r.t * 5);
      (r.m.material as MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - r.t / 0.9));
    }
    for (const r of this.ripples.filter((x) => x.t > 0.9)) { this.group.remove(r.m); r.m.geometry.dispose(); (r.m.material as MeshBasicMaterial).dispose(); }
    this.ripples = this.ripples.filter((x) => x.t <= 0.9);
    // food sinks slowly and disappears after a while
    for (const fd of this.food) { fd.t += dt; fd.mesh.position.y = Math.max(this.surface - 0.08, fd.mesh.position.y - dt * 0.25); }
    const eaten = this.food.filter((fd) => fd.t > 8);
    for (const fd of eaten) { this.group.remove(fd.mesh); disposeManorMesh(fd.mesh); }
    this.food = this.food.filter((fd) => fd.t <= 8);
    this.fish.forEach((f, i) => {
      const feeding = this.food.length > 0;
      let tx = f.tx, tz = f.tz, want = f.speed * (lazy ? .25 : this.winter ? .6 : 1); // the cold makes them slow
      if (feeding) {
        const fd = this.food[Math.floor(f.phase * 10) % this.food.length];
        tx = fd.x; tz = fd.z; want = f.speed * 2.9;
        if (Math.hypot(fd.x - f.x, fd.z - f.z) < .06 + f.size * .4 && fd.t < 7.9) { fd.t = 7.9; this.ripple(fd.x, fd.z); }
      } else {
        // a few strokes, then a glide
        f.kick -= dt; if (f.kick < -1.1 - f.phase * .25) f.kick = .7 + (f.phase % 1) * .8;
        want *= f.kick > 0 ? 1.45 : .55;
      }
      f.pace += (want - f.pace) * Math.min(1, dt * (want > f.pace ? 3.2 : .9));
      // give way to neighbours instead of swimming through them
      let ax = tx - f.x, az = tz - f.z; const far = Math.hypot(ax, az) || 1; ax /= far; az /= far;
      for (const o of this.fish) {
        if (o === f) continue;
        const dx = f.x - o.x, dz = f.z - o.z, gap = Math.hypot(dx, dz) || .01, room = (f.size + o.size) * .72;
        if (gap < room) { const push = (1 - gap / room) * (feeding ? .9 : 2.2); ax += dx / gap * push; az += dz / gap * push; }
      }
      const d = Math.atan2(az, ax) - f.heading, off = Math.atan2(Math.sin(d), Math.cos(d)), limit = lazy ? .8 : feeding ? 4 : 1.9;
      f.turn += (Math.max(-limit, Math.min(limit, off * 2.6)) - f.turn) * Math.min(1, dt * 5);
      f.heading += f.turn * dt;
      f.x += Math.cos(f.heading) * f.pace * dt; f.z += Math.sin(f.heading) * f.pace * dt;
      const point = this.clampToWater(f.x, f.z, this.winter ? .62 : .75);
      if (point.x !== f.x || point.z !== f.z) { f.x = point.x; f.z = point.z; this.newTarget(f); }
      const boat = this.boatPoint;
      if (boat && Math.hypot(f.x - boat.x, f.z - boat.z) < .5) this.newTarget(f);
      if (far < .12 + f.size * .3 && !feeding) this.newTarget(f);
      // each keeps its own depth, comes up to eat, and drifts down when it is unwell
      const depth = feeding ? 0 : f.low * (1 + .7 * Math.sin(this.t * .23 + f.phase)) + (lazy ? .08 : 0) + (this.winter ? .05 : 0);
      f.dive += (depth - f.dive) * Math.min(1, dt * .9);
      f.beat = (f.beat + dt * (3 + f.pace / f.size * 6.5)) % 4000;
      f.swim.uBeat.value = f.beat; f.swim.uSwing.value = .45 + Math.min(1.1, f.pace / f.speed * .5); f.swim.uTurn.value = Math.max(-1, Math.min(1, f.turn * .45));
      const bed = LID_Y - bedDepth(Math.min(1, this.along(f.x, f.z))) * (LID_Y - POND_BOTTOM), y = Math.max(bed + f.size * .3, f.y - f.dive);
      f.mesh.position.set(f.x, Math.min(f.y - Math.abs(f.turn) * .034, y), f.z); // banking lifts a fin, so sink a little with it
      f.mesh.rotation.set(-f.turn * .16, -f.heading, 0);
      SHADE.position.set(f.x + .07, bed + .035, f.z - .05); SHADE.rotation.set(0, -f.heading, 0); SHADE.scale.set(f.size * .62, 1, f.size * .17); SHADE.updateMatrix(); this.shades.setMatrixAt(i, SHADE.matrix);
    });
    this.shades.count = Math.min(24, this.fish.length); this.shades.instanceMatrix.needsUpdate = true;
  }
  /** Share of the way from the middle to the bank. */
  private along(x: number, z: number) { const p = pondPoint(this.shoreline, Math.atan2(z, x)); return Math.hypot(x, z) / Math.hypot(p.x, p.z); }
  private ripple(x: number, z: number) {
    const g = new RingGeometry(0.03, 0.05, 16, 1); g.rotateX(-Math.PI / 2);
    const m = new Mesh(g, this.rippleMat.clone());
    m.position.set(x, this.surface + 0.008, z); m.renderOrder = 3;
    this.group.add(m); this.ripples.push({ m, t: 0 });
  }
}
