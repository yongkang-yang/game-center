// The farm island (BD-201) and building sites (BD-211) in the scene. Built in the farm island's own coordinates
// inside its group (see World.islandGroup); rebuilt only when what is built changes. The animals are Yongkang's
// AI models (models/farm/*.glb, loaded once there is a farm) wandering about with a little code animation.
import { Group, Mesh, MeshStandardMaterial, Object3D, Sprite, Vector3, type Material } from 'three';
import { Geo, Rand, P } from './artisan';
import * as art from './scenery';
import { badge } from './props';
import { loadModel } from '../loading';
import { FARM, FARM_R, farmOutline, nearGardenDock } from '../islands';
import {
  FARM_BUILDINGS, CREEK, CREEK_HALF, FOOTBRIDGE, henNextSpot, coopDoor, animalState, farmNight, canMilk, hensOut, farmHas, hasFarm, projectOf, buildProgress, deliveredShare,
  type Garden, type Animal, type AnimalKind, type Site,
} from '../sim';
import type { Season } from './scenery';

type Building = typeof FARM_BUILDINGS[number];
const B = (id: Building['id']) => FARM_BUILDINGS.find((b) => b.id === id)!;
const built = (g: Garden) => FARM_BUILDINGS.filter((b) => farmHas(g, b.id)).map((b) => b.id);
const MODEL: Record<AnimalKind, string> = { hen: 'hen', pig: 'pig', cow: 'cow' };
/** Yongkang's building models; until one has loaded (or if it can't), the code-built stand-in shows. */
const BUILDING_MODEL: Record<Building['id'], string> = { coop: 'coop', pen: 'pigsty', barn: 'barn' };

/** Where each kind roams (island-local): pigs inside their pen, the cow in front of the barn (hens: henNextSpot). */
function roam(kind: AnimalKind, r: () => number, index = 0) {
  // the pigs are ~1.1 long: each keeps to its own half of the pen so they don't walk through each other
  if (kind === 'pig') { const p = B('pen'), side = index % 2 ? 1 : -1; return { x: p.x + side * p.hx * 0.45 + (r() - 0.5) * 0.4, z: p.z + (r() - 0.5) * (p.hz * 2 - 1.6) }; }
  if (kind === 'cow') return { x: -2.0 + (r() - 0.5) * 1.2, z: -0.2 + (r() - 0.5) * 0.6 };
  // hens: the yard in front of the coop, on their side of the creek
  const c = B('coop');
  return { x: c.x + (r() - 0.5) * 1.8, z: c.z + 1.45 + (r() - 0.5) * 0.7 };
}

interface Walker { a: Animal; o: Object3D; from: Vector3; to: Vector3; t: number; dur: number; wait: number; phase: number }

export class FarmScene {
  /** Things to click: animals, eggs, manure, the milk and feeding badges, the building site. */
  readonly pickables: Object3D[] = [];
  private root = new Group();
  private terrainKey = '';
  private buildKey = '';
  private stateKey = '';
  private walkers: Walker[] = [];
  private models: Partial<Record<AnimalKind, Object3D>> = {};
  private buildings: Partial<Record<Building['id'], Object3D>> = {};
  private loading = false;
  private r = new Rand(77);
  private eggs = new Group();
  private marks = new Group();
  private garden: Garden | null = null;
  private preview = false;

  constructor(private island: () => Group, private ground: Material, private glow: MeshStandardMaterial, private season: Season, private leaves: string[]) {}

  /** Bring the scene in line with the garden (cheap when nothing changed). */
  sync(g: Garden, now: number, preview = false) {
    this.garden = g;
    this.preview = preview;
    this.marks.visible = !preview;
    const level = g.islands.find((i) => i.id === FARM)?.level ?? 0;
    const site = g.expansion.site && projectOf(g.expansion.site.project)?.island === FARM ? g.expansion.site : null;
    const terrain = level ? 'farm' : site ? 'site' : '';
    if (terrain !== this.terrainKey) { this.terrainKey = terrain; this.buildTerrain(terrain); }
    const bkey = `${level}|${site ? [site.project, Object.keys(site.stones).length, Math.round(deliveredShare(site) * 6), site.startedAt ? Math.floor(buildProgress(site, now) * 5) : -1].join(':') : ''}`;
    if (bkey !== this.buildKey) { this.buildKey = bkey; this.buildStructures(g, level, site, now); }
    if (level && !this.loading) this.loadAnimals();
    this.syncAnimals(g);
    const skey = JSON.stringify([g.farm.eggs.map((e) => e.id), g.farm.manure, canMilk(g, now), hensOut(g, now),
      g.farm.animals.map((a) => [a.id, animalState(a, now).hungry, animalState(a, now).sleepy])]);
    if (skey !== this.stateKey) { this.stateKey = skey; this.buildMarks(g, now); }
  }

  private clear(o: Group) { for (const c of [...o.children]) { o.remove(c); c.traverse((x) => { if ((x as Mesh).isMesh && x.userData.own) (x as Mesh).geometry.dispose(); }); } }

  private buildTerrain(kind: string) {
    const host = this.island();
    if (!this.root.parent) host.add(this.root);
    this.clear(this.root);
    this.walkers = [];
    if (!kind) return;
    const g = new Geo();
    // the farm: a grassy island; the site: a smaller rocky platform waiting for its grass
    // the site already has the island's full shape (the bridge lands on it); the buildings come with the work
    art.island(g, farmOutline, 0, 0, 0, 3.8, 1201, this.season, { vines: kind === 'farm' ? 16 : 6, pillars: 14, stones: 36,
      ...(kind === 'farm' ? { keepOut: (x: number, z: number) => nearGardenDock(x, z, 1) } : {}) });
    const m = new Mesh(g.geometry('all')!, this.ground);
    m.castShadow = true; m.receiveShadow = true; m.userData.own = true;
    m.userData.farmGround = true;
    this.root.add(m, this.eggs, this.marks);
  }

  private structures = new Group();
  private buildStructures(g: Garden, level: number, site: Site | null, now: number) {
    this.clear(this.structures);
    if (!this.structures.parent) this.root.add(this.structures);
    const geo = new Geo(), r = new Rand(9);
    if (level) {
      // a dirt path from the bridge to the middle of the farm
      for (let k = 0; k < 8; k++) { const t = k / 7; geo.ell(-3.9 + t * 3.6, 0.006, 1.1 - t * 0.9, 0.36, 0.012, 0.3, k % 2 ? P.soilrim : P.soil2, 7, 2); }
      for (let k = 0; k < 3; k++) geo.ell(0.15 + k * 0.38, 0.006, 0.2 - k * 0.32, 0.3, 0.012, 0.26, k % 2 ? P.soilrim : P.soil2, 7, 2); // on over the bridge
      creek(geo, r);
      for (const b of FARM_BUILDINGS) {
        if (level < b.level) continue;
        const model = this.buildings[b.id];
        if (model) { const o = model.clone(true); o.position.set(b.x, 0.004, b.z); this.structures.add(o); continue; }
        if (b.id === 'coop') coop(geo, b); else if (b.id === 'pen') pen(geo, b, r); else barn(geo, b, r);
      }
      // the farm's two trees are tidy-able landscape items now (island-scenery.ts: farm-tree:0/1)
      lanterns(geo, level);
    }
    if (site) siteProps(geo, site, g.members.map((m) => m.id), level, now);
    const grp = geo.toGroup({ glow: this.glow, cast: true, receive: true });
    grp.traverse((o) => { o.userData.own = true; if (site && (o as Mesh).isMesh) o.userData.site = true; });
    this.structures.add(grp);
    if (site) {
      // a sign over the site: tap it to open the building plan
      const s = badge(site.startedAt ? '工' : '建', '#e8a33a', 0.6);
      const at = sitePlace(site, level);
      s.position.set(at.x, 1.9, at.z); s.userData.farm = 'site'; s.userData.bob = 1.9;
      this.structures.add(s);
    }
    this.refreshPickables();
  }

  private async loadAnimals() {
    this.loading = true;
    const base = `${import.meta.env.BASE_URL}models/farm/`;
    void Promise.all((Object.keys(BUILDING_MODEL) as Building['id'][]).map(async (id) => {
      try {
        const o = (await loadModel(`${base}${BUILDING_MODEL[id]}.glb`)).scene;
        o.traverse((x) => { if ((x as Mesh).isMesh) { x.castShadow = true; x.receiveShadow = true; } });
        this.buildings[id] = o;
      } catch (e) { console.warn(`farm: ${id} model could not load`, e); }
    })).then(() => { if (this.garden) { this.buildKey = ''; this.sync(this.garden, Date.now(), this.preview); } });
    await Promise.all((Object.keys(MODEL) as AnimalKind[]).map(async (k) => {
      try { this.models[k] = (await loadModel(`${base}${MODEL[k]}.glb`)).scene; }
      catch (e) { console.warn(`farm: ${k} model could not load`, e); } // no model: that animal just isn't shown
    }));
    if (this.garden) this.syncAnimals(this.garden, true);
  }

  private syncAnimals(g: Garden, force = false) {
    const want = g.farm.animals.filter((a) => this.models[a.kind]);
    if (!force && want.length === this.walkers.length && want.every((a, i) => this.walkers[i].a.id === a.id)) { want.forEach((a, i) => { this.walkers[i].a = a; }); return; }
    for (const w of this.walkers) this.root.remove(w.o);
    const rr = () => this.r.random();
    this.walkers = want.map((a) => {
      const o = this.models[a.kind]!.clone(true);
      o.traverse((x) => { x.userData.farm = `animal:${a.id}`; if ((x as Mesh).isMesh) { x.castShadow = true; x.receiveShadow = true; } });
      // hens start somewhere on the open grass (a few steps from the yard in front of the coop)
      const p = a.kind === 'hen' ? henNextSpot(coopDoor().x, coopDoor().z, built(g), false, rr) : roam(a.kind, rr, Number(a.id.slice(-1)) || 0);
      o.position.set(p.x, 0, p.z);
      o.rotation.y = rr() * Math.PI * 2;
      this.root.add(o);
      return { a, o, from: o.position.clone(), to: o.position.clone(), t: 1, dur: 1, wait: rr() * 3, phase: rr() * 6 };
    });
    this.refreshPickables();
  }

  /** Eggs in the grass, manure in the pen, and badges for what wants doing (milk ready, hungry animals). */
  private buildMarks(g: Garden, now: number) {
    this.clear(this.eggs); this.clear(this.marks);
    for (const e of g.farm.eggs) {
      const egg = new Geo(); egg.ell(0, 0.09, 0, 0.07, 0.095, 0.07, '#fbf1dc', 8, 5); egg.ell(0, 0.014, 0, 0.16, 0.018, 0.14, P.grass3, 7, 2);
      const m = egg.toGroup({ glow: this.glow, cast: true, receive: true });
      m.position.set(e.x, 0, e.z); m.traverse((o) => { o.userData.farm = `egg:${e.id}`; o.userData.own = true; });
      this.eggs.add(m);
    }
    if (farmHas(g, 'pen')) {
      const p = B('pen'), gm = new Geo(), r = new Rand(31);
      for (let k = 0; k < g.farm.manure; k++) gm.ell(p.x - 0.8 + (k % 3) * 0.4 + r.uniform(-0.06, 0.06), 0.04, p.z + 0.55 - Math.floor(k / 3) * 0.4, 0.12, 0.08, 0.1, '#6b4a2b', 6, 3);
      const m = gm.toGroup({ glow: this.glow, cast: true, receive: true });
      m.traverse((o) => { o.userData.farm = 'manure'; o.userData.own = true; });
      this.marks.add(m);
    }
    const mark = (char: string, color: string, id: string, b: Building) => { const y = b.id === 'barn' ? 2.6 : 1.5, s = badge(char, color, 0.6); s.position.set(b.x, y, b.z); s.userData.farm = id; s.userData.bob = y; this.marks.add(s); };
    if (canMilk(g, now)) mark('奶', '#7fb0d8', 'milk', { ...B('barn'), id: 'barn', x: -2.0, z: -0.2 });
    if (farmHas(g, 'pen') && g.farm.manure >= 3) mark('扫', '#a07a52', 'manure', { ...B('pen'), x: B('pen').x - 0.5 });
    const hungry = (k: AnimalKind) => g.farm.animals.some((a) => a.kind === k && animalState(a, now).hungry);
    if (hungry('hen')) mark('喂', '#e8a33a', 'feed:hen', B('coop'));
    if (hungry('pig')) mark('喂', '#e8a33a', 'feed:pig', { ...B('pen'), x: B('pen').x + 0.6 });
    if (hungry('cow') && !canMilk(g, now)) mark('喂', '#e8a33a', 'feed:cow', { ...B('barn'), x: -2.0, z: -0.2 });
    if (hensOut(g, now)) mark('窝', '#9482cb', 'herd', { ...B('coop'), x: B('coop').x - 0.7 });
    this.refreshPickables();
  }

  private refreshPickables() {
    this.pickables.length = 0;
    this.pickables.push(...this.eggs.children, ...this.marks.children, ...this.walkers.map((w) => w.o));
    this.structures.traverse((o) => { if ((o as Sprite).isSprite && o.userData.farm) this.pickables.push(o); });
  }

  /** Wandering, bobbing animals; hens hide in the coop at night once they're herded; hungry ones mope. */
  update(dt: number, t: number, now: number) {
    const g = this.garden;
    if (!g) return;
    const inCoop = !this.preview && farmHas(g, 'coop') && !hensOut(g, now) && farmNight(g, now);
    for (const w of this.walkers) {
      const s = animalState(w.a, now), slow = s.sleepy ? 0.45 : 1;
      w.o.visible = !(w.a.kind === 'hen' && inCoop);
      if (w.t >= 1) {
        w.wait -= dt;
        if (w.wait <= 0) {
          w.from.copy(w.o.position);
          // hens roam the whole island by day; after dark the un-herded ones wait at the coop door
          const p = w.a.kind === 'hen' ? henNextSpot(w.o.position.x, w.o.position.z, built(g), !this.preview && hensOut(g, now), () => this.r.random())
            : roam(w.a.kind, () => this.r.random(), Number(w.a.id.slice(-1)) || 0);
          w.to.set(p.x, 0, p.z);
          w.t = 0; w.dur = Math.max(1.2, w.from.distanceTo(w.to) / ((w.a.kind === 'hen' ? 0.45 : 0.3) * slow)); w.wait = 2 + this.r.random() * (s.sleepy ? 9 : 5);
        }
      } else {
        w.t = Math.min(1, w.t + dt / w.dur);
        const k = w.t * w.t * (3 - 2 * w.t);
        w.o.position.lerpVectors(w.from, w.to, k);
        const want = Math.atan2(w.to.x - w.from.x, w.to.z - w.from.z); // models face +Z
        let d = want - w.o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        w.o.rotation.y += d * Math.min(1, dt * 5);
      }
      const walking = w.t < 1;
      const hop = w.a.kind === 'hen' ? 0.04 : 0.02;
      w.o.position.y = walking ? Math.abs(Math.sin(t * (w.a.kind === 'hen' ? 14 : 8) + w.phase)) * hop : 0;
      w.o.rotation.x = s.sleepy && !walking ? 0.08 : walking ? Math.sin(t * 8 + w.phase) * 0.03 : Math.sin(t * 1.3 + w.phase) * 0.02;
    }
    for (const s of this.marks.children) if (s.userData.bob) s.position.y = s.userData.bob + Math.sin(t * 2 + s.position.x) * 0.06;
    this.structures.traverse((s) => { if (s.userData.bob) s.position.y = s.userData.bob + Math.sin(t * 2) * 0.06; });
  }

  get hasFarm() { return !!this.garden && hasFarm(this.garden); }
}

// ---------- the buildings (island-local, code-modelled: route A) ----------
/** A box by its centre (Geo.box takes the bottom). */
const cbox = (g: Geo, x: number, y: number, z: number, w: number, h: number, d: number, c: string, rot = 0) => g.box(x, y - h / 2, z, w, h, d, c, rot);
/** Lanterns by the coop and barn doors and on the pen post: they light up at night (glass uses the glow material). */
function lanterns(g: Geo, level: number) {
  const lamp = (x: number, z: number, h: number) => {
    g.cyl([x, 0, z], [x, h, z], 0.025, P.wooddark, 5);
    cbox(g, x, h + 0.07, z, 0.11, 0.13, 0.11, P.window);
    cbox(g, x, h + 0.16, z, 0.15, 0.04, 0.15, P.wooddark);
  };
  for (const b of FARM_BUILDINGS) {
    if (level < b.level) continue;
    if (b.id === 'coop') lamp(b.x - 0.55, b.z + b.hz + 0.1, 0.55);
    if (b.id === 'barn') lamp(b.x + 0.75, b.z + b.hz + 0.15, 0.85);
    if (b.id === 'pen') lamp(b.x - b.hx - 0.12, b.z - b.hz + 0.2, 0.7);
  }
}
/** The creek: a muddy bank, the water on top, pebbles, a plank bridge where the path crosses, and a little fall at each edge. */
function creek(g: Geo, r: Rand) {
  const ribbon = (half: number, y: number, color: string) => {
    for (let i = 0; i < CREEK.length - 1; i++) {
      const side = (k: number) => {
        const [ax, az] = CREEK[Math.max(0, k - 1)], [bx, bz] = CREEK[Math.min(CREEK.length - 1, k + 1)], l = Math.hypot(bx - ax, bz - az) || 1;
        const w = half * (1 + 0.18 * Math.sin(k * 0.9)); // the creek breathes a little wider and narrower
        return [-(bz - az) / l * w, (bx - ax) / l * w];
      };
      const [px, pz] = CREEK[i], [qx, qz] = CREEK[i + 1], [sx, sz] = side(i), [tx, tz] = side(i + 1);
      const a: [number, number, number] = [px - sx, y, pz - sz], b: [number, number, number] = [px + sx, y, pz + sz];
      const c: [number, number, number] = [qx + tx, y, qz + tz], d: [number, number, number] = [qx - tx, y, qz - tz];
      g.quad(a, b, c, d, color); g.quad(d, c, b, a, color);
    }
  };
  ribbon(CREEK_HALF + 0.09, 0.008, P.soil2);
  ribbon(CREEK_HALF, 0.016, '#8cc4d4');
  ribbon(CREEK_HALF * 0.35, 0.018, '#b5dde6'); // a paler current down the middle
  for (let i = 2; i < CREEK.length - 2; i += 3) {
    const [x, z] = CREEK[i], s = i % 2 ? 1 : -1;
    g.ell(x + s * (CREEK_HALF + 0.08) + r.uniform(-0.04, 0.04), 0.02, z + r.uniform(-0.1, 0.1), 0.07, 0.04, 0.06, P.stone2, 6, 3);
  }
  for (const end of [CREEK[0], CREEK[CREEK.length - 1]]) { // over the edge
    const [x, z] = end, l = Math.hypot(x, z), ox = x / l, oz = z / l, tx = -oz * CREEK_HALF, tz = ox * CREEK_HALF;
    const a: [number, number, number] = [x - tx, 0.016, z - tz], b: [number, number, number] = [x + tx, 0.016, z + tz];
    // two steps down the cliff, narrowing and paling as it falls
    const at = (f: number, w: number, y: number): [[number, number, number], [number, number, number]] =>
      [[x - tx * w + ox * f, y, z - tz * w + oz * f], [x + tx * w + ox * f, y, z + tz * w + oz * f]];
    const [m0, m1] = at(0.22, 0.85, -0.6), [e0, e1] = at(0.34, 0.55, -1.3);
    for (const [p, q, rr, s, col] of [[a, b, m1, m0, '#9ccfdd'], [m0, m1, e1, e0, '#c3e4ec']] as [[number, number, number], [number, number, number], [number, number, number], [number, number, number], string][]) { g.quad(p, q, rr, s, col); g.quad(s, rr, q, p, col); }
    g.ell(e0[0] / 2 + e1[0] / 2, -1.32, e0[2] / 2 + e1[2] / 2, 0.18, 0.08, 0.14, '#e4f2f5', 6, 3); // a puff of spray
  }
  // the plank bridge (the creek runs north-south here, the path east-west)
  const { x, z } = FOOTBRIDGE;
  for (let k = 0; k < 5; k++) cbox(g, x, 0.07 + Math.sin((k / 4) * Math.PI) * 0.03, z - 0.24 + k * 0.12, 0.8, 0.04, 0.1, k % 2 ? P.woodlight : P.wood);
  for (const s of [-1, 1]) { cbox(g, x - 0.38, 0.06, z + s * 0.3, 0.06, 0.12, 0.06, P.wooddark); cbox(g, x + 0.38, 0.06, z + s * 0.3, 0.06, 0.12, 0.06, P.wooddark); }
}
function gable(g: Geo, x: number, y: number, z: number, w: number, d: number, h: number, color: string, over = 0.12, gableWall: string = P.walls2) {
  const hw = w / 2 + over, hd = d / 2 + over;
  for (const [a, b, c, d] of [[[x - hw, y, z - hd], [x, y + h, z - hd], [x, y + h, z + hd], [x - hw, y, z + hd]], [[x + hw, y, z + hd], [x, y + h, z + hd], [x, y + h, z - hd], [x + hw, y, z - hd]]] as [number, number, number][][]) {
    g.quad(a, b, c, d, color); g.quad(d, c, b, a, color); // both sides: the roof reads from every angle
  }
  for (const s of [1, -1]) {
    const a: [number, number, number] = [x - w / 2, y, z + s * d / 2], b: [number, number, number] = [x + w / 2, y, z + s * d / 2], c: [number, number, number] = [x, y + h, z + s * d / 2];
    g.tri(a, b, c, gableWall); g.tri(b, a, c, gableWall);
  }
}
function coop(g: Geo, b: Building) {
  const { x, z } = b, w = b.hx * 2 - 0.1, d = b.hz * 2 - 0.1;
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cbox(g, x + dx * (w / 2 - 0.06), 0.15, z + dz * (d / 2 - 0.06), 0.08, 0.3, 0.08, P.wooddark);
  cbox(g, x, 0.7, z, w, 0.8, d, P.walls);
  for (let k = 0; k < 5; k++) cbox(g, x - w / 2 + 0.12 + k * (w - 0.24) / 4, 0.7, z + d / 2 + 0.005, 0.035, 0.8, 0.02, P.woodlight);
  gable(g, x, 1.1, z, w, d, 0.5, P.roof2);
  cbox(g, x + 0.25, 0.6, z + d / 2 + 0.02, 0.34, 0.42, 0.03, P.wooddark); // the hens' door
  cbox(g, x - 0.3, 0.8, z + d / 2 + 0.02, 0.24, 0.2, 0.03, P.window);
  // the ramp down to the yard
  const r0: [number, number, number] = [x + 0.25, 0.4, z + d / 2 + 0.04], r1: [number, number, number] = [x + 0.25, 0.01, z + d / 2 + 0.75];
  g.quad([r0[0] - 0.16, r0[1], r0[2]], [r0[0] + 0.16, r0[1], r0[2]], [r1[0] + 0.16, r1[1], r1[2]], [r1[0] - 0.16, r1[1], r1[2]], P.woodlight);
  cbox(g, x - 0.95, 0.13, z + 1.0, 0.5, 0.14, 0.2, P.wood); cbox(g, x - 0.95, 0.21, z + 1.0, 0.42, 0.03, 0.13, '#e8c87a'); // grain trough
}
function pen(g: Geo, b: Building, r: Rand) {
  const { x, z, hx, hz } = b;
  const post = (px: number, pz: number) => cbox(g, px, 0.3, pz, 0.08, 0.6, 0.08, P.wooddark);
  const rail = (ax: number, az: number, bx: number, bz: number) => { for (const y of [0.22, 0.46]) g.cyl([ax, y, az], [bx, y, bz], 0.03, P.wood, 5); };
  const pts: [number, number][] = [[x - hx, z - hz], [x + hx, z - hz], [x + hx, z + hz], [x - hx, z + hz]];
  for (let k = 0; k < 4; k++) { const [ax, az] = pts[k], [bx, bz] = pts[(k + 1) % 4]; post(ax, az); rail(ax, az, bx, bz); post((ax + bx) / 2, (az + bz) / 2); }
  g.ell(x + 0.35, 0.008, z - 0.25, 0.6, 0.012, 0.42, '#7a5536', 9, 2); // the mud puddle
  g.ell(x + 0.25, 0.016, z - 0.3, 0.28, 0.01, 0.16, '#8d6440', 7, 2);
  cbox(g, x - 0.75, 0.12, z + hz - 0.25, 0.7, 0.18, 0.22, P.wood); cbox(g, x - 0.75, 0.21, z + hz - 0.25, 0.6, 0.03, 0.14, '#a7c46a'); // trough
  for (let k = 0; k < 3; k++) g.ell(x + r.uniform(-0.6, 0.6), 0.02, z + r.uniform(-0.5, 0.5), 0.06, 0.02, 0.05, P.grass3, 5, 2);
}
function barn(g: Geo, b: Building, r: Rand) {
  const { x, z } = b, w = b.hx * 2, d = b.hz * 2, red = '#c0574a';
  cbox(g, x, 0.95, z, w, 1.9, d, red);
  gable(g, x, 1.9, z, w, d, 0.85, P.roof3, 0.16, red);
  // the big door with its white cross, facing the farm (+Z)
  cbox(g, x, 0.7, z + d / 2 + 0.01, 1.1, 1.4, 0.03, '#a8473c');
  for (const s of [-1, 1]) g.cyl([x - s * 0.52, 0.04, z + d / 2 + 0.03], [x + s * 0.52, 1.36, z + d / 2 + 0.03], 0.035, P.white, 4);
  cbox(g, x, 0.7, z + d / 2 + 0.03, 1.1, 0.06, 0.03, P.white);
  cbox(g, x, 1.7, z + d / 2 + 0.01, 0.34, 0.3, 0.03, P.window);
  // hay bales and a milk bucket
  for (const [hx2, hz2] of [[x + w / 2 + 0.35, z + 0.0], [x + w / 2 + 0.35, z + 0.55]]) cbox(g, hx2, 0.18, hz2, 0.5, 0.36, 0.36, '#e3c66b', r.uniform(-0.2, 0.2));
  g.cyl([x - w / 2 - 0.3, 0, z + d / 2 + 0.2], [x - w / 2 - 0.3, 0.26, z + d / 2 + 0.2], 0.12, P.tin2, 8, 0.14);
}
/** Where a site's props go: the middle of a new island, or the building's own spot on the farm. */
function sitePlace(site: Site, level: number) {
  if (site.project === 'farm' || !level) return { x: 0.2, z: -0.1 };
  const b = site.project === 'pigsty' ? B('pen') : B('barn');
  return { x: b.x, z: b.z };
}
function siteProps(g: Geo, site: Site, members: string[], level: number, now: number) {
  const { x, z } = sitePlace(site, level), r = new Rand(12);
  // the foundation stones, one per member (a faint outline where the missing one goes)
  members.forEach((id, k) => {
    const sx = x - 0.35 + k * 0.7, sz = z + 0.75;
    if (site.stones[id]) { cbox(g, sx, 0.09, sz, 0.36, 0.18, 0.26, P.stone2, 0.15 * (k ? 1 : -1)); cbox(g, sx, 0.185, sz, 0.2, 0.01, 0.12, P.stone); }
    else g.ell(sx, 0.006, sz, 0.22, 0.006, 0.16, P.soilrim, 8, 2);
  });
  // stacked logs and stones grow as deliveries come in
  const share = deliveredShare(site);
  for (let k = 0; k < Math.round(share * 6); k++) g.cyl([x + 0.55, 0.07 + Math.floor(k / 3) * 0.13, z - 0.45 + (k % 3) * 0.14], [x + 1.05, 0.07 + Math.floor(k / 3) * 0.13, z - 0.45 + (k % 3) * 0.14], 0.065, k % 2 ? P.wood : P.woodmid, 6);
  for (let k = 0; k < Math.round(share * 5); k++) g.ell(x - 0.85 + r.uniform(-0.15, 0.15), 0.07 + Math.floor(k / 3) * 0.1, z - 0.3 + r.uniform(-0.2, 0.2), 0.14, 0.09, 0.12, r.choice([P.stone, P.stone2, P.rock2]), 6, 3);
  // pegs and string mark out the footprint; scaffolding with crossed braces rises while the work goes on
  const hx = 0.95, hz = 0.75;
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cbox(g, x + dx * hx, 0.08, z + dz * hz, 0.04, 0.16, 0.04, P.woodlight);
  for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) g.cyl([x + ax * hx, 0.12, z + az * hz], [x + bx * hx, 0.12, z + bz * hz], 0.008, P.white, 3);
  if (site.startedAt) {
    const p = buildProgress(site, now), h = 0.6 + 1.6 * p;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) cbox(g, x + dx * hx, h / 2, z + dz * hz, 0.07, h, 0.07, P.woodlight);
    for (let y = 0.45; y < h; y += 0.5) for (const s2 of [-1, 1]) {
      cbox(g, x, y, z + s2 * hz, hx * 2 + 0.1, 0.05, 0.1, P.wood);
      cbox(g, x + s2 * hx, y, z, 0.1, 0.05, hz * 2 + 0.1, P.wood);
    }
    for (const s2 of [-1, 1]) g.cyl([x - hx, 0.05, z + s2 * (hz + 0.04)], [x + hx, Math.min(h, 1.4), z + s2 * (hz + 0.04)], 0.025, P.woodmid, 4); // braces
    cbox(g, x, h * 0.42, z, (hx * 2 - 0.3) * (0.3 + 0.7 * p), h * 0.84, hz * 2 - 0.3, P.walls2);
    cbox(g, x + 0.3, 0.5, z + hz + 0.3, 0.12, 1.0, 0.12, P.wooddark); g.cyl([x + 0.3, 1.0, z + hz + 0.3], [x - 0.4, 1.0, z + hz + 0.3], 0.02, P.wooddark, 4); // a little crane
  }
  // a little progress board on a post
  cbox(g, x - 0.95, 0.35, z + 0.6, 0.05, 0.7, 0.05, P.wooddark);
  cbox(g, x - 0.95, 0.66, z + 0.62, 0.42, 0.24, 0.03, P.woodlight);
  cbox(g, x - 0.95 - 0.17 + 0.17 * share, 0.62, z + 0.64, 0.34 * Math.max(0.05, share), 0.05, 0.01, '#8fd06a');
}
export const FARM_SITE_R = FARM_R;
