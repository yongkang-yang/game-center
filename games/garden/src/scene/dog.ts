// A low-poly golden retriever that lives on the island: wanders, sits, sniffs, sleeps on its cushion at night,
// lies by its bowl when hungry, chases critters away, fetches a ball and jumps for joy when petted.
// Blender clips animate the shared rig; procedural parts remain a loading fallback.
import {
  BufferGeometry, Group, Mesh, MeshStandardMaterial, IcosahedronGeometry, CylinderGeometry, ConeGeometry, BoxGeometry,
  OctahedronGeometry, TorusGeometry, Vector2, Vector3, Object3D, Line, LineBasicMaterial, RingGeometry, MeshBasicMaterial, DoubleSide,
} from 'three';
import { paint, place, merge, rng, jitter } from './lowpoly';
import { DEFAULT_PET_BED, PET_BOWL, PET_DOOR, defaultPetBed, petRules, petGround, bridgePaths, islandRing, wxz, Garden } from '../sim';
import { HOME, insideIsland, defaultIslands, reachable, linksFor, alongLink, type Island } from '../islands';
import { BALL_RADIUS, THROW_FROM, FETCH_RETURN, ballPoint, flightDuration } from './ball-flight';
import { DogAnimation, DogClip, dogPassage, dogPosture, loadDog } from './dog-animation';
import { DOG_MODEL_SCALE as SCALE, DOG_SCALE_FACTOR, dogArrived, dogGaitClip, dogIdleDuration, dogIdleMode, dogLookAngles, dogTravelSpeed, dogTurnDelta, dogTurnSpeed } from './dog-motion';
import { DogLife, type DogStoryCue, type HabitStore } from './dog-life';
import { DogClearance, dogScenery } from './dog-clearance';
import { PetNavigation } from './pet-navigation';
import { activeSites, shownIslands } from '../expansion';
import { cottageShift } from '../layout';
import { homePondShape, homeTerrainLevel, type PondShape } from '../home-expansion';
import { LANDSCAPE } from '../landscape';
import { regrown } from '../regrow';

const mat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
const GOLD = '#d9a441', LIGHT = '#f1cd86', DARK = '#b8812f', NOSE = '#2a1d17';

function part(geos: BufferGeometry[]): Mesh {
  const m = new Mesh(merge(geos), mat);
  m.castShadow = true;
  return m;
}

export const BED = new Vector3(DEFAULT_PET_BED.x, 0, DEFAULT_PET_BED.z);
const BOWL = new Vector3(PET_BOWL.x, 0, PET_BOWL.z);
/** Where the dog sits to see you off / welcome you home: on the grass in front of the cottage door, facing out. */
export const DOOR_WAIT = new Vector3(PET_DOOR.x, 0, PET_DOOR.z);
const DOOR_OUT = new Vector3(PET_DOOR.outX, 0, PET_DOOR.outZ);
const DOOR_IN = DOOR_WAIT.clone().multiplyScalar(2).sub(DOOR_OUT);
type Mode = 'idle' | 'walk' | 'sit' | 'wait' | 'sniff' | 'sleep' | 'rest' | 'sad' | 'chase' | 'fetch' | 'bring' | 'happy' | 'eat' | 'pet' | 'shake' | 'roll_over' | 'find_return';
const SPECIAL: Mode[] = ['chase', 'fetch', 'bring', 'happy', 'eat', 'pet', 'shake', 'roll_over', 'find_return'];

export class Dog {
  group = new Group();
  /** Camera position is used only for a brief glance, never as a navigation target. */
  observer: Vector3 | null = null;
  reducedMotion = false;
  private pointer = new Vector3();
  private pointerTime = 0;
  private look = new Vector2();
  private life = new DogLife('session');
  private lifeKey = '';
  private lifeEpoch = Date.now();
  private lifeUpdatedAt = Date.now();
  private get lifeNow() { return this.lifeEpoch + Date.now() - this.lifeUpdatedAt; }
  private interests: { id: string; point: Vector3 }[] = [];
  private lifeAction: { stage: 'approach' | 'sniff' | 'back' | 'look' | 'door' | 'greet'; story: boolean } | null = null;
  private storyTokens = new Set<string>();
  private observationUntil = 0;
  private observation = '';
  private body = new Group();
  private head = new Group();
  private earL = new Group(); private earR = new Group();
  private legs: Group[] = [];
  private tail = new Group();
  readonly props = new Group();
  private bed!: Mesh;
  private bedAt = BED.clone();
  private visitMovedBed = false;
  // The porch anchors move with the finished Lv3 cottage.
  private bowlAt = BOWL.clone();
  private doorWait = DOOR_WAIT.clone();
  private doorOut = DOOR_OUT.clone();
  private doorIn = DOOR_IN.clone();
  private bowlMesh: Object3D | null = null;
  private bedGhost: Mesh | null = null;
  private aim: Line | null = null;
  private landing: Mesh | null = null;
  private obstacles: Pick<Garden, 'decor' | 'trees' | 'cleared' | 'islands'> & Partial<Pick<Garden, 'expansion' | 'pet'>> = { decor: [], trees: [], cleared: [], islands: defaultIslands() };
  private rules = petRules(this.obstacles);
  private obstacleKey = '';
  private clearance = new DogClearance([], 1, false);
  private pondArt = false;
  private grown: ReadonlyMap<string, number> = new Map();
  private pondLevel: PondShape = 1;
  private homeLevel = 1;
  private giftObstacle: { x: number; z: number; radius: number } | null = null;
  private readonly routeBody = {
    center: (point: Vector3) => this.clearance.center(point, this.size),
    path: (a: Vector3, b: Vector3) => this.clearance.path(a, b, this.size),
  };
  private ball: Mesh;
  private ballTo = new Vector3();
  private ballElapsed = 0;
  private ballFlying = false;
  private mode: Mode = 'idle';
  private target = new Vector3();
  private timer = 2;
  private bridgeCooldown = 25;
  private bridgePause = 0;
  private bridgeId: string | null = null;
  /** Presentation only: no save data, rewards or personal knowledge. */
  get sniffingBridge() { return this.bridgePause > 0 && this.mode === 'walk' ? this.bridgeId : null; }
  private phase = 0;
  private heading = 0;
  private facing = 0;
  private stepPoint = new Vector3();
  private speed = 0;
  private turnSpeed = 0;
  private movedSpeed = 0;
  private reverseGait = false;
  private hop = 0;
  private bark = 0;
  private r = rng(4242);
  private size = 1;
  private headScale = 1;
  private stuck = 0;
  private animation: DogAnimation | null = null;
  private modelRequested = false;
  private loadVersion = 0;
  private lastMode: Mode | null = null;
  private feeding = false;
  private barking = false;
  private ballHideAt = Infinity;
  hungry = false;
  night = false;
  /** someone is about to leave or come home: sit at the cottage door */
  waiting = false;
  /** a cold or sulking: lies about more */
  mopey = false;
  visible = false;
  /** Called when the dog barks (for sound). */
  onBark: (() => void) | null = null;

  /** Ordinary scenery only; never a permanent story trigger. */
  onFindSniff: (() => void) | null = null;
  onFindTime: ((seconds: number) => void) | null = null;
  private findDone: (() => void) | null = null;

  returnFind(done: () => void) {
    if (!this.visible || this.hungry || this.night || this.waiting || this.mopey || SPECIAL.includes(this.mode)) return;
    if (!this.plan(this.position, FETCH_RETURN).length) return;
    this.lifeAction = null; // BD-284's interest walk yields to bringing something back
    this.findDone = done; this.goTo(FETCH_RETURN); this.mode = 'find_return'; this.timer = 40;
  }

  cancelFind() {
    this.findDone = null;
    if (this.mode === 'find_return') this.decide();
  }

  constructor() {
    const r = rng(11);
    // body: barrel + chest fluff + rump
    this.body.add(part([
      paint(place(jitter(new IcosahedronGeometry(0.2, 1), 0.012, r), [0, 0, 0], [0, 0, 0], [0.9, 0.85, 1.55]), GOLD, 0.05, r),
      paint(place(new IcosahedronGeometry(0.15, 0), [0, -0.02, 0.22], [0, 0, 0], [0.95, 1, 0.8]), LIGHT, 0.05, r),
      paint(place(new IcosahedronGeometry(0.16, 0), [0, 0.01, -0.2], [0, 0, 0], [1, 0.95, 1]), GOLD, 0.05, r),
    ]));
    // head: skull, muzzle, nose, eyes, brows
    this.head.add(part([
      paint(place(jitter(new IcosahedronGeometry(0.13, 1), 0.008, r), [0, 0.06, 0.04], [0, 0, 0], [0.95, 0.95, 1]), GOLD, 0.05, r),
      paint(place(new BoxGeometry(0.11, 0.085, 0.14), [0, 0.0, 0.16]), LIGHT, 0.05, r),
      paint(place(new OctahedronGeometry(0.03, 0), [0, 0.03, 0.24], [0, 0, 0], [1.2, 0.8, 0.8]), NOSE, 0, r),
      paint(place(new OctahedronGeometry(0.022, 0), [-0.055, 0.1, 0.13]), NOSE, 0, r),
      paint(place(new OctahedronGeometry(0.022, 0), [0.055, 0.1, 0.13]), NOSE, 0, r),
      paint(place(new BoxGeometry(0.03, 0.012, 0.05), [0, -0.05, 0.19], [0.2, 0, 0]), '#e0757e', 0, r), // tongue
    ]));
    for (const [ear, s] of [[this.earL, -1], [this.earR, 1]] as const) {
      ear.add(part([paint(place(new ConeGeometry(0.075, 0.19, 5), [0, -0.09, 0], [0, 0, Math.PI], [1, 1, 0.42]), DARK, 0.06, r)]));
      ear.position.set(s * 0.125, 0.11, 0.02);
      ear.rotation.z = s * 0.35;
      this.head.add(ear);
    }
    this.head.position.set(0, 0.16, 0.3);
    this.body.add(this.head);
    // legs: pivot at the hip/shoulder, paw at the bottom
    const legPos: [number, number][] = [[-0.1, 0.2], [0.1, 0.2], [-0.1, -0.2], [0.1, -0.2]];
    for (const [x, z] of legPos) {
      const leg = new Group();
      leg.add(part([
        paint(place(new CylinderGeometry(0.045, 0.04, 0.24, 5), [0, -0.12, 0]), GOLD, 0.05, r),
        paint(place(new CylinderGeometry(0.048, 0.05, 0.04, 6), [0, -0.24, 0.015]), LIGHT, 0.05, r),
      ]));
      leg.position.set(x, -0.06, z);
      this.body.add(leg);
      this.legs.push(leg);
    }
    // feathery tail
    this.tail.add(part([
      paint(place(new ConeGeometry(0.045, 0.24, 5), [0, 0.12, 0]), GOLD, 0.06, r),
      paint(place(new ConeGeometry(0.04, 0.17, 4), [0, 0.1, -0.025], [0.35, 0, 0], [1, 1, 0.6]), LIGHT, 0.06, r),
    ]));
    this.tail.position.set(0, 0.06, -0.32);
    this.tail.rotation.x = -0.9;
    this.body.add(this.tail);
    this.body.position.y = 0.3;
    this.group.add(this.body);
    this.group.traverse((o) => { o.userData.dog = true; });

    // cushion and bowl next to the cottage
    const b = rng(3);
    const bed = part([
      paint(place(new CylinderGeometry(0.42, 0.45, 0.1, 9), [0, 0.05, 0], [0, 0, 0], [1, 1, 0.8]), '#c75a5a', 0.06, b),
      paint(place(new CylinderGeometry(0.3, 0.32, 0.06, 9), [0, 0.09, 0], [0, 0, 0], [1, 1, 0.8]), '#f3dcc0', 0.04, b),
    ]);
    bed.position.copy(BED);
    bed.userData.petBed = true;
    this.bed = bed;
    // The bowl must not read as a second, smaller bed (a flat octagon with a filling looked just like the
    // cushion): a classic pet bowl flares out at the foot, has a rolled rim and a darker well, and the food
    // is a little heap of kibble. When the dog is hungry the kibble goes and the empty well shows.
    const bowl = new Group();
    bowl.add(part([
      paint(place(new CylinderGeometry(0.13, 0.17, 0.07, 14), [0, 0.035, 0]), '#5f8fd0', 0.04, b),
      paint(place(new TorusGeometry(0.128, 0.02, 6, 14), [0, 0.07, 0], [Math.PI / 2, 0, 0]), '#86aee3', 0.03, b),
      paint(place(new CylinderGeometry(0.108, 0.1, 0.012, 14), [0, 0.068, 0]), '#3c5f94', 0.03, b),
    ]));
    const kibble: BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = i === 0 ? 0 : 0.035 + (i % 3) * 0.022;
      kibble.push(paint(place(new IcosahedronGeometry(0.019, 0), [Math.cos(a) * r, 0.083 + (i < 4 ? 0.014 : 0), Math.sin(a) * r], [a, i, 0]), i % 2 ? '#9a6436' : '#7d4f2a', 0.08, b));
    }
    const food = part(kibble);
    food.name = 'food';
    bowl.add(food);
    bowl.position.copy(this.bowlAt);
    this.bowlMesh = bowl;
    bowl.userData.dog = true;
    this.props.add(bed, bowl);

    this.ball = new Mesh(new IcosahedronGeometry(BALL_RADIUS, 1), new MeshStandardMaterial({ color: '#c8e04a', flatShading: true, roughness: 0.7 }));
    this.ball.castShadow = true;
    this.ball.visible = false;

    this.group.position.set(BED.x + 0.7, 0, BED.z + 0.6);
    this.group.visible = this.props.visible = false;
  }

  /** Adds the dog and its things to a scene. */
  private scene: Object3D | null = null;
  addTo(scene: Object3D) { this.scene = scene; scene.add(this.group, this.props, this.ball); }

  private patrol = false;

  /** Age 0..1 (puppy → grown); puppies have bigger heads and shorter legs. */
  setState(opts: { visible: boolean; age: number; hungry: boolean; night: boolean; waiting: boolean; mopey: boolean; patrol?: boolean }) {
    if (!opts.visible || opts.hungry || opts.night || opts.waiting || opts.mopey) this.cancelFind();
    this.visible = opts.visible;
    if (!opts.visible) this.speed = this.movedSpeed = this.pointerTime = 0;
    this.group.visible = opts.visible;
    this.props.visible = opts.visible && !opts.patrol;
    const size = 0.55 + 0.45 * opts.age;
    if (size !== this.size) {
      this.size = size;
      this.resetNavigation();
      if (this.visible && this.recoverGrass() && this.path.length) this.goTo(this.target.clone());
    }
    this.headScale = 1.3 - 0.3 * opts.age;
    this.group.scale.setScalar(this.size * SCALE);
    this.head.scale.setScalar(this.headScale);
    if (opts.visible) this.loadModel();
    const food = this.props.getObjectByName('food');
    if (food) food.visible = !opts.hungry;
    const patrol = opts.patrol ?? false;
    if (patrol && !this.patrol) this.position.copy(FETCH_RETURN);
    const changed = this.patrol !== patrol || this.hungry !== opts.hungry || this.night !== opts.night || this.waiting !== opts.waiting || this.mopey !== opts.mopey;
    this.patrol = patrol;
    this.hungry = opts.hungry; this.night = opts.night; this.waiting = opts.waiting; this.mopey = opts.mopey;
    if (!opts.visible || opts.hungry || opts.night || opts.mopey || changed) this.lifeAction = null;
    if (changed && !SPECIAL.includes(this.mode)) this.decide();
  }

  private loadModel() {
    if (this.modelRequested) return;
    this.modelRequested = true;
    const version = ++this.loadVersion;
    void loadDog().then((animation) => {
      if (version !== this.loadVersion) { animation.dispose(); return; }
      const carrying = this.mode === 'bring';
      if (carrying) this.scene?.attach(this.ball);
      this.animation?.dispose();
      this.animation = animation;
      this.group.add(animation.group);
      this.body.visible = false;
      this.lastMode = null;
      if (carrying) this.pickUpBall();
    }).catch((error: unknown) => {
      if (version === this.loadVersion) this.modelRequested = false;
      console.warn('Golden retriever model could not load; keeping the fallback.', error);
    });
  }

  get position() { return this.group.position; }

  pointAt(x: number, y: number, z: number) {
    this.pointer.set(x, y, z);
    this.pointerTime = 3.2;
  }

  clearPointer() { this.pointerTime = 0; }

  /** Isolated local habits; switching a garden/player never carries a cue across. */
  setLifeContext(key: string, now: number, store?: HabitStore) {
    this.lifeEpoch = now; this.lifeUpdatedAt = Date.now();
    if (key === this.lifeKey) return;
    this.lifeKey = key; this.life = new DogLife(`garden:dog-life:v1:${key}`, store);
    this.lifeAction = null; this.storyTokens.clear(); this.observation = ''; this.path = []; this.timer = 0; this.speed = 0;
    this.clearPointer();
  }

  /** Placeholder for BD-283: no caller until server validation is available. */
  playStoryCue(cue: DogStoryCue): boolean {
    if (!cue.token || this.storyTokens.has(cue.token) || !this.canObserve() || this.waiting || this.lifeAction) return false;
    const point = new Vector3(cue.point.x, 0, cue.point.z);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.z) || !this.walkable(point.x, point.z) || !this.canReach(point)) return false;
    this.storyTokens.add(cue.token);
    this.beginLife(point, true); return true;
  }

  /** Only an active click offers this ephemeral, neutral observation. */
  observe(): string | null {
    if (!this.canObserve()) return null;
    if (this.mode === 'wait' && this.life.available('greeting', this.lifeNow)) {
      this.life.visit('greeting', this.lifeNow);
      this.lifeAction = { stage: 'door', story: false };
      this.mode = 'idle'; this.timer = 1.2 + Math.random() * .8;
      this.faceToward(this.doorIn);
      this.observation = '它先望了一眼门，又转过头来看你。'; this.observationUntil = this.lifeNow + 8000;
    }
    return this.lifeNow < this.observationUntil ? this.observation : null;
  }
  private canObserve() { return this.visible && !this.hungry && !this.night && !this.mopey && !this.feeding && !SPECIAL.includes(this.mode); }
  private beginLife(point: Vector3, story = false) {
    this.lifeAction = { stage: 'approach', story };
    this.goTo(point); this.mode = 'walk'; this.timer = 12;
  }
  private tryInterest() {
    if (!this.canObserve() || this.waiting || !this.life.ready(this.lifeNow)) return false;
    const old = this.life.oldBed(this.lifeNow);
    const candidates = [...this.interests, ...(old ? [{ id: 'old-bed', point: new Vector3(old.x, 0, old.z) }] : [])]
      .filter(p => this.life.available(p.id, this.lifeNow) && Math.hypot(p.point.x - this.position.x, p.point.z - this.position.z) < 3
        && this.walkable(p.point.x, p.point.z) && this.clearPath(this.position, p.point));
    const candidate = candidates[Math.floor(Math.random() * candidates.length)];
    if (!candidate) return false;
    this.life.visit(candidate.id, this.lifeNow); this.beginLife(candidate.point); return true;
  }
  private updateLife(dt: number) {
    const action = this.lifeAction!;
    if (this.mode === 'walk') {
      const arrived = this.moveToward(dt, .7, action.stage === 'back');
      if (this.timer <= 0 || !this.walkable(this.target.x, this.target.z) || (arrived && Math.hypot(this.position.x - this.target.x, this.position.z - this.target.z) > .2)) {
        this.lifeAction = null; this.decide(); return;
      }
      if (!arrived) return;
      if (action.stage === 'approach') { action.stage = 'sniff'; this.mode = 'sniff'; this.timer = 2.5; }
      else if (action.stage === 'back') { action.stage = 'look'; this.mode = 'idle'; this.timer = 1.5; this.faceToward(this.observer ?? FETCH_RETURN); }
      else { this.lifeAction = null; this.decide(); }
    } else if (this.timer <= 0) {
      if (action.stage === 'door') {
        this.faceToward(this.observer ?? FETCH_RETURN);
        if (this.walkable(FETCH_RETURN.x, FETCH_RETURN.z) && this.canReach(FETCH_RETURN)) {
          action.stage = 'greet'; this.goTo(FETCH_RETURN); this.mode = 'walk'; this.timer = 8;
        } else { this.lifeAction = null; this.decide(); }
      } else if (action.stage === 'sniff' && action.story) {
        // A short retreat along a checked segment; blocked retreats simply skip.
        const back = this.position.clone().add(new Vector3(-Math.sin(this.heading) * .55, 0, -Math.cos(this.heading) * .55));
        if (this.walkable(back.x, back.z) && this.clearPath(this.position, back)) {
          action.stage = 'back'; this.goTo(back); this.mode = 'walk'; this.timer = 2;
        } else { action.stage = 'look'; this.mode = 'idle'; this.timer = 1.5; this.faceToward(this.observer ?? FETCH_RETURN); }
      } else if (action.stage === 'sniff' && Math.random() < .25) {
        action.stage = 'look'; this.mode = 'idle'; this.timer = 1; this.faceToward(this.observer ?? FETCH_RETURN);
      } else { this.lifeAction = null; this.decide(); }
    }
  }

  setGarden(g: Garden) {
    const terrainLevel = homeTerrainLevel(g);
    const shift = cottageShift(g);
    const porch: [Vector3, Vector3][] = [[this.bowlAt, BOWL], [this.doorWait, DOOR_WAIT], [this.doorOut, DOOR_OUT], [this.doorIn, DOOR_IN]];
    for (const [at, base] of porch) at.set(base.x + shift.x, 0, base.z + shift.z);
    this.bowlMesh?.position.set(this.bowlAt.x, this.bowlMesh.position.y, this.bowlAt.z);
    const bed = wxz(g.pet?.bed ?? defaultPetBed(g), terrainLevel);
    this.life.bed(bed, this.lifeNow);
    const grown = regrown(g, this.lifeNow);
    const islands = shownIslands(g);
    this.interests = LANDSCAPE.filter(p => p.kind === 'mushroom' && (!g.cleared.includes(p.id) || grown.has(p.id)))
      .map(p => {
        const { x, z } = wxz({ island: p.island, x: p.lx, z: p.lz }, terrainLevel);
        return { id: p.id, point: new Vector3(x + .35, 0, z) };
      });
    this.interests.push({ id: 'door', point: this.doorWait.clone() });
    bridgePaths(islands).forEach((p, i) => this.interests.push({ id: `bridge:${i}`, point: new Vector3(p.x, 0, p.z) }));
    const key = JSON.stringify([g.decor, g.trees.map((t) => [t.island, t.x, t.z]), g.cleared, [...grown],
      g.expansion.built, activeSites(g.expansion).map(site => site.project), g.pet?.bed, islands.map((i) => [i.id, i.level, i.terrainLevel])]);
    if (key !== this.obstacleKey) {
      this.obstacleKey = key;
      if (this.lifeAction) { this.lifeAction = null; this.timer = 0; }
      const occupied = this.obstacles.islands.find(i => i.id !== HOME && insideIsland(i, this.position.x, this.position.z));
      const moved = occupied && islands.find(i => i.id === occupied.id);
      if (occupied && moved) {
        this.position.x += moved.at.x - occupied.at.x;
        this.position.z += moved.at.z - occupied.at.z;
      }
      this.obstacles = { decor: structuredClone(g.decor), trees: structuredClone(g.trees), cleared: [...g.cleared], islands: structuredClone(islands), expansion: structuredClone(g.expansion), pet: g.pet ? structuredClone(g.pet) : undefined };
      this.grown = grown;
      this.homeLevel = terrainLevel;
      this.pondLevel = homePondShape(g);
      this.refreshClearance();
    }
    for (const island of this.satellites()) {
      const point = islandRing(island)[0];
      if (point) this.interests.push({ id: `grass:${island.id}`, point: new Vector3(point.x, 0, point.z) });
    }
    if (bed.x === this.bedAt.x && bed.z === this.bedAt.z) return;
    this.bedAt.set(bed.x, 0, bed.z);
    this.bed.position.copy(this.bedAt);
    this.visitMovedBed = true;
    if (this.visible && !SPECIAL.includes(this.mode)) this.decide();
  }

  setPondArt(loaded: boolean) {
    if (this.pondArt === loaded) return;
    this.pondArt = loaded;
    this.refreshClearance();
  }

  setGiftObstacle(gift: typeof this.giftObstacle) {
    if (gift?.x === this.giftObstacle?.x && gift?.z === this.giftObstacle?.z) return;
    this.giftObstacle = gift;
    this.refreshClearance();
  }

  private refreshClearance() {
    const scenery = dogScenery(this.obstacles, this.grown, this.obstacles.islands, this.homeLevel, this.pondLevel, this.pondArt);
    if (this.giftObstacle) scenery.push(this.giftObstacle);
    this.clearance = new DogClearance(scenery, this.pondLevel, this.pondArt);
    this.rules = petRules(this.obstacles);
    this.resetNavigation();
    this.recoverGrass();
    if (this.path.length) this.goTo(this.target.clone());
  }

  private walkable(x: number, z: number) {
    return this.rules.walkable(x, z) && this.clearance.center({ x, z }, this.size);
  }

  private get lying() {
    return this.mode === 'rest' || this.mode === 'sad' || this.mode === 'sleep' || this.mode === 'roll_over'
      || this.animation?.hasExtendedPose === true;
  }

  private recoverGrass() {
    const from = this.position;
    if (this.walkable(from.x, from.z) && this.clearance.pose(from, this.heading, this.size, from, this.lying)) return false;
    // Reorient in place if possible. A newly placed prop may require a nearby grass spot.
    for (let ring = 0; ring <= 20; ring++) {
      const radius = ring * .1;
      for (let i = 0; i < (ring ? 24 : 1); i++) {
        const angle = i * Math.PI / 12;
        const x = from.x + Math.cos(angle) * radius, z = from.z + Math.sin(angle) * radius;
        if (!this.walkable(x, z)) continue;
        for (let j = 0; j < 12; j++) {
          const heading = this.heading + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI / 6;
          const point = { x, z };
          if (!this.clearance.pose(point, heading, this.size, point, this.lying)) continue;
          this.heading = this.facing = this.group.rotation.y = heading;
          this.position.set(x, petGround(x, z, this.obstacles.islands), z);
          return true;
        }
      }
    }
    return false;
  }

  previewBed(at: Vector3 | null, ok = true) {
    if (!at) { if (this.bedGhost) this.bedGhost.visible = false; return; }
    if (!this.bedGhost) {
      this.bedGhost = new Mesh(this.bed.geometry, new MeshStandardMaterial({ color: '#80cc80', transparent: true, opacity: 0.65, depthWrite: false }));
      this.scene?.add(this.bedGhost);
    }
    this.bedGhost.visible = true;
    this.bedGhost.position.copy(at).setY(0.02);
    (this.bedGhost.material as MeshStandardMaterial).color.set(ok ? '#80cc80' : '#e45e5e');
  }

  previewBall(at: Vector3 | null, ok = true) {
    if (!at) { if (this.aim) this.aim.visible = false; if (this.landing) this.landing.visible = false; return; }
    if (!this.aim) {
      this.aim = new Line(new BufferGeometry(), new LineBasicMaterial({ depthTest: false, transparent: true, opacity: 0.85 }));
      this.landing = new Mesh(new RingGeometry(0.2, 0.3, 32), new MeshBasicMaterial({ side: DoubleSide, depthTest: false }));
      this.landing.rotation.x = -Math.PI / 2;
      this.aim.renderOrder = this.landing.renderOrder = 10;
      this.scene?.add(this.aim, this.landing);
    }
    const points = Array.from({ length: 41 }, (_, i) => ballPoint(at, flightDuration(at) * i / 40));
    this.aim.geometry.setFromPoints(points);
    this.aim.geometry.computeBoundingSphere();
    this.aim.visible = this.landing!.visible = true;
    const color = ok ? '#d7ed70' : '#e45e5e';
    (this.aim.material as LineBasicMaterial).color.set(color);
    (this.landing!.material as MeshBasicMaterial).color.set(color);
    this.landing!.position.copy(at).setY(0.025);
  }

  canReach(at: Vector3) { return this.plan(this.position, at).length > 0; }

  canFetch(at: Vector3) {
    if (this.preparedFetch?.landing.x === at.x && this.preparedFetch.landing.z === at.z
      && this.canFollow(this.preparedFetch.outbound)) return true;
    this.preparedFetch = null;
    const outbound = this.plan(this.position, at);
    if (!outbound.length) return false;
    const homeward = this.planFetchReturn(at);
    if (!homeward.length) return false;
    this.preparedFetch = { landing: at.clone(), outbound, homeward };
    return true;
  }

  private canFollow(path: readonly Vector3[]) {
    return path.length > 0 && this.clearPath(this.position, path[0]);
  }

  private planFetchReturn(from: Vector3) {
    const direct = this.plan(from, FETCH_RETURN);
    if (direct.length) return direct;
    // A placed object can block the usual drop-off spot. Look for nearby grass.
    const candidates: Vector3[] = [];
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const at = new Vector3(FETCH_RETURN.x + Math.cos(angle), 0, FETCH_RETURN.z + Math.sin(angle));
      if (this.walkable(at.x, at.z)) candidates.push(at);
    }
    candidates.sort((a, b) => a.distanceToSquared(from) - b.distanceToSquared(from));
    for (const at of candidates.slice(0, 3)) {
      const route = this.plan(from, at);
      if (route.length) return route;
    }
    return [];
  }

  // ---------- commands ----------
  happy() { this.lifeAction = null; this.mode = 'happy'; this.timer = 1.6; this.hop = 0; this.barkOnce(); }

  /** A disposable local micro-action; never reports a persistent story fact. */
  observeNearby(kind: 'sniff', at: { x: number; z: number }): boolean {
    if (!this.visible || this.night || this.hungry || this.mopey || this.feeding || SPECIAL.includes(this.mode)) return false;
    if (Math.hypot(this.group.position.x - at.x, this.group.position.z - at.z) > 1.4) return false;
    // Never interrupt a walk (especially on the narrow bridge) or scheduled waiting.
    if (this.mode === 'walk' || this.waiting) return false;
    this.lifeAction = null; // BD-284's own interest walk yields to the player's tap
    this.mode = kind; this.timer = 1.4; this.lastMode = null;
    return true;
  }

  pet() { this.lifeAction = null; this.mode = 'pet'; this.timer = 2; this.lastMode = null; }
  shake() {
    if (this.reducedMotion || !this.visible || this.night || this.hungry || SPECIAL.includes(this.mode)) return;
    this.lifeAction = null; this.mode = 'shake'; this.timer = 1.5; this.lastMode = null;
  }
  rollOver() { this.lifeAction = null; this.mode = 'roll_over'; this.timer = 3.5; this.lastMode = null; }
  feed() { this.lifeAction = null;
    this.feeding = true;
    this.goTo(this.bowlSpot()); this.mode = 'walk'; this.timer = 30;
  }

  private bowlSpot() { return this.bowlAt.clone().add(new Vector3(0, 0, 0.41 * SCALE * this.size)); } // snout over the bowl when eating

  private pickUpBall() {
    const socket = this.animation?.socket ?? this.head;
    socket.add(this.ball);
    this.ball.position.set(0, this.animation ? 0 : -0.03, this.animation ? 0 : 0.27);
    this.ball.scale.setScalar(1 / (this.size * SCALE * (this.animation ? 1 : this.headScale)));
  }

  /** Satellite islands the dog can reach over bridges (never rails: those are for trains). */
  private satellites(): Island[] {
    const islands = this.obstacles.islands, ok = new Set(reachable(islands, HOME, 'bridge'));
    return islands.filter((i) => i.id !== HOME && ok.has(i.id));
  }
  /** The satellite island near a point (within `r` of its centre), if any. */
  private satelliteNear(p: { x: number; z: number }, r: number) {
    return this.satellites().find((i) => Math.hypot(p.x - i.at.x, p.z - i.at.z) < r) ?? null;
  }

  /** Run off to scare critters away; `near` is the bed they were raiding (beds on another island get a run over the bridge). */
  chase(near?: { x: number; z: number }) { this.lifeAction = null;
    if (!this.visible) return;
    const there = near ? this.satelliteNear(near, 2.5) : null;
    if (near && there) {
      const spot = islandRing(there).reduce((b, p) => Math.hypot(p.x - near.x, p.z - near.z) < Math.hypot(b.x - near.x, b.z - near.z) ? p : b);
      this.goTo(new Vector3(spot.x, 0, spot.z));
    } else this.goTo(this.randomSpot(4));
    this.mode = 'chase';
    this.timer = 6;
    this.barkOnce();
  }

  throwBall(at: Vector3) {
    if (!this.visible) return;
    if (!this.canFetch(at) || !this.preparedFetch) return;
    const { outbound, homeward } = this.preparedFetch;
    this.preparedFetch = null;
    this.fetchHomeward = homeward;
    this.lifeAction = null;
    const to = at.clone().setY(petGround(at.x, at.z, this.obstacles.islands));
    this.scene?.attach(this.ball);
    this.ball.scale.setScalar(1);
    this.ball.visible = true;
    this.ball.position.copy(THROW_FROM);
    this.ballTo.copy(to);
    this.ballElapsed = 0;
    this.ballFlying = true;
    this.ballHideAt = Infinity;
    this.goTo(to, outbound);
    this.mode = 'fetch';
    this.timer = 40;
    this.barkOnce();
  }

  private barkOnce() { this.bark = 0.75; this.onBark?.(); }

  // ---------- behaviour ----------
  private randomSpot(minDist = 0): Vector3 {
    const from = this.group.position;
    // now and then a trip over a bridge to patrol another island (or back home from it)
    const here = this.patrol ? null : this.satelliteNear(from, 2), away = this.patrol ? [] : this.satellites();
    if (here ? this.r() < 0.6 : away.length && this.r() < 0.12) {
      if (here) { for (let k = 0; k < 20; k++) { const a = this.r() * Math.PI * 2, d = Math.sqrt(this.r()); const p = new Vector3(Math.cos(a) * d * 6, 0, Math.sin(a) * d * 5); if (this.walkable(p.x, p.z) && p.distanceTo(from) > minDist) return p; } }
      else {
        const to = away.length > 1 ? away[Math.floor(this.r() * away.length)] : away[0], ring = islandRing(to);
        const p = ring[Math.floor(this.r() * ring.length)]; if (this.walkable(p.x, p.z)) return new Vector3(p.x, 0, p.z);
      }
    } else if (here) {
      const ring = islandRing(here), p = ring[Math.floor(this.r() * ring.length)];
      if (this.walkable(p.x, p.z)) return new Vector3(p.x, 0, p.z);
    }
    for (let k = 0; k < 40; k++) {
      const a = this.r() * Math.PI * 2, d = Math.sqrt(this.r());
      const p = new Vector3(Math.cos(a) * d * 7.0, 0, Math.sin(a) * d * 6.0);
      if (!this.walkable(p.x, p.z) || p.distanceTo(from) < minDist) continue;
      if (this.clearPath(from, p)) return p;
    }
    return this.patrol ? FETCH_RETURN : this.bedAt.clone().add(new Vector3(0.5, 0, 0.7));
  }

  private clearPath(a: Vector3, b: Vector3) {
    return this.routeBody.path(a, b) && this.rules.pathClear(a, b);
  }

  // ---------- path finding: shortest route through a visibility graph over the open grass ----------
  private navigation = new PetNavigation();
  private path: Vector3[] = [];
  private preparedFetch: { landing: Vector3; outbound: Vector3[]; homeward: Vector3[] } | null = null;
  private fetchHomeward: Vector3[] = [];
  private resetNavigation() {
    this.navigation.reset();
    this.preparedFetch = null;
    this.fetchHomeward = [];
  }
  private goTo(p: Vector3, route?: Vector3[]) {
    this.target.copy(p).setY(0);
    this.path = route ?? this.plan(this.position, this.target);
    this.stuck = 0;
  }
  private plan(a: Vector3, b: Vector3): Vector3[] {
    return this.navigation.plan(this.obstacles, a, b, this.routeBody);
  }

  private decide() {
    if (this.patrol) { this.goTo(this.randomSpot(1.5)); this.mode = 'walk'; this.timer = 25; return; }
    if (this.feeding) { this.goTo(this.bowlSpot()); this.mode = 'walk'; this.timer = 30; return; }
    // Seeing someone off / welcoming them home keeps its old priority (commutes can be early or late).
    if (this.waiting) { this.goTo(this.doorWait); this.mode = 'walk'; this.timer = 30; return; }
    if (this.hungry) { this.goTo(this.bowlSpot()); this.mode = 'walk'; this.timer = 30; return; }
    if (this.visitMovedBed) {
      this.visitMovedBed = false;
      this.goTo(this.bedAt);
      if (this.path.length) { this.mode = 'walk'; this.timer = 35; return; }
    }
    if (this.mopey && this.r() < 0.5) { this.mode = 'sad'; this.timer = 6 + this.r() * 6; return; }
    if (this.night) { this.goTo(this.bedAt); this.mode = 'walk'; this.timer = 35; return; }
    if (this.tryInterest()) return;
    const rolled = dogIdleMode(this.r());
    const choice = rolled === 'rest' && !this.clearance.pose(this.position, this.heading, this.size, this.position, true) ? 'idle' : rolled;
    this.mode = this.reducedMotion && choice === 'shake' ? 'idle' : choice;
    this.timer = dogIdleDuration(this.mode, this.r());
    if (this.mode === 'walk') this.goTo(this.randomSpot(1.5));
  }

  /** Sitting, lying, or still on the way up: the dog finds its feet before it goes anywhere. */
  private get down() {
    const animation = this.animation;
    return !!animation && !this.reducedMotion && (dogPosture(animation.clip) !== 'stand' || this.rising);
  }
  private get rising() {
    const animation = this.animation;
    return !!animation && (animation.clip === 'stand_up' || animation.clip === 'get_up') && !animation.finished;
  }

  private moveToward(dt: number, speed: number, backwards = false): boolean {
    if (this.down) { this.speed = 0; return false; }
    const p = this.group.position;
    let wp = this.path[0] ?? this.target;
    if (this.path.length > 1 && Math.hypot(wp.x - p.x, wp.z - p.z) < 0.12 && this.clearPath(p,this.path[1])) { this.path.shift(); wp = this.path[0]; }
    const dx = wp.x - p.x, dz = wp.z - p.z, d = Math.hypot(dx, dz);
    if (d === 0 && this.path.length > 1) { this.path.shift(); return false; }
    if (dogArrived(d) && this.path.length <= 1) return true;
    const direction = Math.atan2(dx, dz);
    let reverse = backwards;
    let turnBlocked = false;
    if (!backwards) {
      this.facing = direction;
      const turn = dogTurnDelta(this.heading, direction);
      // A dog facing out of a tight space can back out before it turns around.
      reverse = Math.abs(turn) > Math.PI / 2 && !this.clearance.turn(p, this.heading, turn, this.size, this.lying);
      turnBlocked = !this.turn(dt, direction + (reverse ? Math.PI : 0));
    }
    const alignment = reverse ? direction + Math.PI - this.heading : direction - this.heading;
    const canStep = backwards || turnBlocked;
    this.speed = dogTravelSpeed(this.speed, speed * this.size, d, canStep ? 0 : alignment, dt, this.path.length <= 1);
    let step = Math.min(d, this.speed * dt, turnBlocked ? .35 * this.size * dt : Infinity);
    if (step === 0) return false;
    // Follow the validated segment exactly; only the displayed heading eases.
    // Steering away from a waypoint cuts pond corners and jams in narrow gaps.
    for (let attempt = 0; attempt < 3; attempt++, step /= 2) {
      const next = step === d ? this.stepPoint.copy(wp) : this.stepPoint.set(p.x + dx / d * step, p.y, p.z + dz / d * step);
      if (this.clearance.pose(p, this.heading, this.size, next, this.lying) && this.rules.pathClear(p, next)) {
        p.copy(next);
        p.y = petGround(p.x, p.z, this.obstacles.islands);
        this.movedSpeed = step / dt;
        this.reverseGait = reverse;
        this.stuck = 0;
        return false;
      }
    }
    this.speed = 0;
    this.stuck += dt;
    if (this.stuck - dt < .2 && this.stuck >= .2) this.path = this.plan(p, this.target);
    return this.stuck > 1.5; // boxed in: give up on this target
  }

  update(dt: number, t: number) {
    if (t >= this.ballHideAt) { this.ball.visible = false; this.ballHideAt = Infinity; }
    if (this.ballFlying) {
      this.ballElapsed += dt;
      ballPoint(this.ballTo, this.ballElapsed, this.ball.position);
      this.ball.rotation.x += dt * 8;
      if (this.ballElapsed >= flightDuration(this.ballTo)) this.ballFlying = false;
    }
    if (!this.visible) return;
    if (this.recoverGrass() && this.path.length) this.goTo(this.target.clone());
    const previousHeading = this.heading;
    if (this.reducedMotion && this.mode === 'shake') { this.mode = 'idle'; this.timer = 4; }
    this.pointerTime = Math.max(0, this.pointerTime - dt);
    this.movedSpeed = 0;
    this.reverseGait = false;
    if (!this.patrol) this.onFindTime?.(dt);
    if (this.mode !== 'find_return') this.findDone = null;
    // A bark briefly plants the dog before the chase resumes. Ball-carrying and
    // other one-shot reactions retain their own mouth/pose animation.
    const canBark = this.mode === 'idle' || this.mode === 'walk' || this.mode === 'sniff' || this.mode === 'chase' || this.mode === 'fetch';
    if (this.animation && this.bark > 0 && canBark && this.speed === 0 && !this.reducedMotion && !this.down) {
      if (!this.barking) this.animation.play('bark', true, true);
      this.barking = true;
      this.turn(dt);
      this.animation.update(dt, 0, this.size, null, .75);
      this.bark = Math.max(0, this.bark - dt);
      return;
    }
    this.barking = false;
    this.bridgeCooldown = Math.max(0, this.bridgeCooldown - dt);
    if (this.mode !== 'walk' || this.hungry || this.waiting || this.night || this.feeding) this.bridgePause = 0;
    if (!this.rising) this.timer -= dt;
    let gait = 0;           // 0 still, 1 walk, 2 run
    let pose: 'stand' | 'sit' | 'lie' | 'curl' = 'stand';
    let wag = 4, tailUp = 0.55, headDown = 0;

    if (this.lifeAction) {
      this.updateLife(dt);
      gait = this.mode === 'walk' ? 1 : 0;
      headDown = this.mode === 'sniff' ? .7 : 0;
    } else switch (this.mode) {
      case 'walk': {
        // Try once near the middle of an existing bridge, with a session-local cooldown.
        // Keep the validated path and extend its timeout: the dog resumes crossing afterwards.
        if (!this.hungry && !this.waiting && !this.night && !this.feeding && this.bridgeCooldown <= 0) {
          const bridge = linksFor(this.obstacles.islands ?? defaultIslands(), 'bridge').find(l => {
            const b = alongLink(l, this.position.x, this.position.z);
            return b.t > .42 && b.t < .58 && b.d < .25;
          });
          if (bridge) {
            this.bridgeCooldown = 90 + this.r() * 90;
            if (this.r() < .35) { this.bridgeId = bridge.id; this.bridgePause = 3; this.timer += 3; }
          }
        }
        if (this.bridgePause > 0) {
          this.bridgePause = Math.max(0, this.bridgePause - dt);
          headDown = .7; wag = 6;
          break;
        }
        gait = 1;
        if (this.moveToward(dt, 0.9) || this.timer < 0) {
          if (this.waiting && !this.feeding && this.group.position.distanceTo(this.doorWait) < 0.4) { this.mode = 'wait'; this.timer = 20; this.faceToward(this.doorOut); }
          else if (this.feeding && this.group.position.distanceTo(this.bowlSpot()) < 0.35) { this.mode = 'eat'; this.timer = 4; this.faceToward(this.bowlAt); }
          else if (this.hungry && this.group.position.distanceTo(this.bowlAt) < 1.3) { this.mode = 'sad'; this.timer = 30; this.faceToward(this.bowlAt); }
          else if (this.target.distanceToSquared(this.bedAt) < .01 && this.group.position.distanceTo(this.bedAt) < .3) {
            this.mode = this.night ? 'sleep' : 'sit';
            this.timer = this.night ? 60 : 5;
          }
          else this.decide();
        }
        break;
      }
      case 'sit': pose = 'sit'; wag = 3; if (this.timer < 0) this.decide(); break;
      case 'wait': pose = 'sit'; wag = 6; if (this.timer < 0) { if (this.waiting) { this.timer = 20; this.faceToward(this.r() < .3 ? this.doorIn : this.doorOut); } else this.decide(); } break;
      case 'sniff':
        headDown = 0.7; wag = 6;
        if (this.timer < 0) {
          if (!this.hungry && !this.night && !this.waiting && !this.mopey) this.onFindSniff?.();
          if (this.mode === 'sniff') this.decide();
        }
        break;
      case 'find_return':
        gait = 1; wag = 6;
        if (this.moveToward(dt, 0.9) || this.timer < 0) {
          const done = this.findDone; this.findDone = null;
          const arrived = this.position.distanceTo(FETCH_RETURN) < 0.35;
          this.decide();
          if (arrived) done?.();
        }
        break;
      case 'idle': if (this.timer < 0) this.decide(); break;
      case 'sleep': case 'rest':
        pose = 'curl'; wag = 0; tailUp = -0.2;
        if (this.timer < 0) { if (this.mode === 'sleep' && this.night) this.timer = 60; else this.decide(); }
        break;
      case 'sad': pose = 'lie'; wag = 0.6; tailUp = -0.3; headDown = 0.35; if (this.timer < 0) { if (this.hungry) this.timer = 30; else this.decide(); } break;
      case 'chase':
        gait = 2; wag = 10;
        if (this.moveToward(dt, 2.8) || this.timer < 0) { this.mode = 'happy'; this.timer = 1.6; this.barkOnce(); }
        else if (Math.floor(t * 1.5) !== Math.floor((t - dt) * 1.5) && this.r() < 0.5) this.onBark?.();
        break;
      case 'fetch':
        gait = this.ballFlying ? 1 : 2; wag = 10;
        if (this.timer < 0) { this.ball.visible = false; this.decide(); break; }
        const stopped = this.moveToward(dt, 2.6);
        if (!this.ballFlying && this.position.distanceTo(this.ballTo) < 0.3) {
          // pick it up in the mouth
          this.ballFlying = false;
          const route = this.canFollow(this.fetchHomeward) ? this.fetchHomeward : this.planFetchReturn(this.position);
          this.fetchHomeward = [];
          if (!route.length) { this.ball.visible = false; this.decide(); break; }
          this.pickUpBall();
          this.mode = 'bring'; this.goTo(route[route.length - 1], route); this.timer = 40;
        } else if (!this.ballFlying && stopped) {
          this.ball.visible = false;
          this.decide();
        }
        break;
      case 'bring': {
        gait = 2; wag = 12;
        if (this.moveToward(dt, 2.2) || this.timer < 0) {
          // drop it at your feet
          this.scene?.attach(this.ball);
          this.ball.scale.setScalar(1);
          this.ball.position.y = petGround(this.ball.position.x, this.ball.position.z, this.obstacles.islands) + 0.07;
          this.mode = 'happy'; this.timer = 1.6; this.barkOnce();
          this.ballHideAt = t + 4;
        }
        break;
      }
      case 'happy':
        wag = 16; pose = 'stand';
        this.hop += dt;
        if (this.timer < 0) this.decide();
        break;
      case 'eat':
        headDown = 0.8;
        if (this.timer < 0) { this.feeding = false; this.happy(); }
        break;
      case 'pet': case 'shake': case 'roll_over':
        wag = this.mode === 'pet' ? 16 : 4;
        if (this.timer < 0) {
          if (this.mode === 'pet' && !this.reducedMotion && this.r() < 0.15 && !this.hungry && !this.night) this.rollOver();
          else this.decide();
        }
        break;
    }

    if (!this.movedSpeed) {
      this.speed = 0;
      if (!gait) this.turn(dt);
    }
    const look = this.attention();
    if (this.animation) {
      this.animateAsset(dt, look, dt > 0 ? dogTurnDelta(previousHeading, this.heading) / dt : 0);
      this.bark = Math.max(0, this.bark - dt);
      return;
    }

    // ---------- animate ----------
    const gaitSpeed = this.reverseGait ? -this.movedSpeed : this.movedSpeed;
    this.phase += dt * gaitSpeed * 7 / this.size;
    const amp = Math.min(.9, this.movedSpeed * .5 / this.size);
    const s = Math.sin(this.phase);
    let frontRest = 0, hindRest = 0;
    let bodyY = 0.3, bodyPitch = 0, bodyRoll = 0;
    if (pose === 'sit') { hindRest = -1.25; bodyY = 0.24; bodyPitch = -0.55; }
    if (pose === 'lie') { frontRest = -1.35; hindRest = 1.35; bodyY = 0.11; }
    if (pose === 'curl') { frontRest = -1.4; hindRest = 1.4; bodyY = 0.1; bodyRoll = 0.35; }
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const diag = i === 0 || i === 3 ? 1 : -1;
      const target = (i < 2 ? frontRest : hindRest) + diag * s * amp;
      leg.rotation.x += (target - leg.rotation.x) * Math.min(1, dt * 12);
    }
    const jump = this.mode === 'happy' && !this.reducedMotion ? Math.max(0, Math.sin(this.hop * 9)) * 0.22 : 0;
    const bob = this.reducedMotion ? 0 : this.movedSpeed ? Math.abs(Math.cos(this.phase)) * 0.03 * amp : Math.sin(t * 2) * 0.004;
    this.body.position.y += (bodyY + bob + jump - this.body.position.y) * Math.min(1, dt * 10);
    this.body.rotation.x += (bodyPitch - this.body.rotation.x) * Math.min(1, dt * 6);
    this.body.rotation.z += (bodyRoll - this.body.rotation.z) * Math.min(1, dt * 4);
    // head looks around a little, lowers to sniff, rests when lying
    const yaw = look?.x ?? (!this.reducedMotion && this.mode === 'idle' ? Math.sin(t * 0.7) * 0.3 : 0);
    this.head.rotation.y += (yaw - this.head.rotation.y) * Math.min(1, dt * 3);
    const hd = (look?.y ?? headDown) + (pose === 'curl' ? 0.6 : 0) - (this.bark > 0 && !this.reducedMotion ? 0.25 : 0);
    this.head.rotation.x += (hd - this.head.rotation.x) * Math.min(1, dt * 6);
    this.bark = Math.max(0, this.bark - dt);
    // ears flop with the gait, tail wags
    const flop = this.reducedMotion ? 0 : Math.sin(this.phase * 2) * amp * 0.25;
    this.earL.rotation.x = flop; this.earR.rotation.x = -flop;
    this.tail.rotation.y = this.reducedMotion ? 0 : Math.sin(t * wag) * (wag > 1 ? 0.6 : 0.15);
    this.tail.rotation.x += (-tailUp - this.tail.rotation.x) * Math.min(1, dt * 4);
  }

  private attention() {
    const mode = this.mode;
    if (this.reducedMotion || (mode !== 'idle' && mode !== 'sit' && mode !== 'wait' && mode !== 'walk' && mode !== 'pet' && mode !== 'sad')) return null;
    const { x, y, z } = this.position;
    const pointerNear = this.pointerTime > 0 && Math.hypot(this.pointer.x - x, this.pointer.z - z) < 3;
    const observerNear = this.observer && this.observer.distanceToSquared(this.position) < 12;
    const target = (mode === 'sad' && this.hungry) || (mode === 'walk' && this.feeding) ? this.bowlAt :
      this.lifeAction?.stage === 'approach' ? this.target :
      this.lifeAction?.stage === 'door' ? this.doorIn :
      pointerNear ? this.pointer :
      mode === 'wait' ? this.doorOut :
      mode === 'pet' || this.lifeAction?.stage === 'look' ? (observerNear ? this.observer : FETCH_RETURN) :
      observerNear ? this.observer : null;
    if (!target) return null;
    const dx = target.x - x, dz = target.z - z;
    if (dx * dx + dz * dz < .07 || dx * Math.sin(this.heading) + dz * Math.cos(this.heading) < -.6 * Math.hypot(dx, dz)) return null;
    const eye = this.mode === 'sad' ? .48 : .92;
    const lift = target === this.observer ? 0 : target === this.pointer || target === this.bowlAt ? .18 : .48;
    return dogLookAngles(dx, target.y + lift - y - eye * DOG_SCALE_FACTOR * this.size, dz, this.heading, this.look);
  }

  private animateAsset(dt: number, look: Vector2 | null, turnRate: number) {
    const animation = this.animation!;
    const changed = this.lastMode !== this.mode;
    this.lastMode = this.mode;
    const sitting = this.mode === 'sit' || this.mode === 'wait';
    let pace = this.reverseGait ? -this.movedSpeed : this.movedSpeed;
    const passing = animation.clip === 'lie_down' ? !animation.finished : this.rising;
    if (passing && !this.reducedMotion) { /* finish getting up or lying down first */ }
    else if (this.passTo(sitting ? 'sit' : this.mode === 'rest' || this.mode === 'sleep' || this.mode === 'sad' ? 'lie' : 'stand')) { /* started one */ }
    else if (sitting) {
      if ((changed || dogPosture(animation.clip) !== 'sit') && animation.clip !== 'sit_idle') animation.play('sit', true, true);
      else if (animation.clip === 'sit' && animation.finished) animation.play('sit_idle');
    } else {
      let clip: DogClip;
      switch (this.mode) {
        case 'walk': case 'chase': case 'fetch': case 'bring': case 'find_return': {
          const mayRun = this.mode === 'chase' || this.mode === 'fetch' || this.mode === 'bring';
          const carrying = this.mode === 'bring' || this.mode === 'find_return';
          const wasRunning = animation.clip === 'run' || animation.clip === 'carry_run';
          if (this.sniffingBridge) clip = 'sniff';
          else if (this.movedSpeed || carrying) clip = dogGaitClip(carrying, mayRun, wasRunning, this.movedSpeed, this.size);
          else clip = this.stepping(turnRate) ? 'walk' : 'idle';
          break;
        }
        case 'rest': clip = 'sleep'; break;
        case 'idle': clip = this.stepping(turnRate) ? 'walk' : 'idle'; break;
        case 'sit': case 'wait': clip = 'idle'; break;
        default: clip = this.mode;
      }
      // Turning on the spot, the paws walk the circle they describe.
      if (clip === 'walk' && !this.movedSpeed) pace = Math.min(.8, Math.abs(turnRate) * .34) * this.size;
      const once = clip === 'happy' || clip === 'pet' || clip === 'shake' || clip === 'roll_over';
      animation.play(clip, once, once && changed);
    }
    const mood = this.mode === 'sleep' || this.mode === 'rest' ? 0 :
      this.mode === 'pet' || this.mode === 'happy' || this.mode === 'bring' || this.mode === 'fetch' ? 1 :
      this.hungry || this.mopey ? .10 : look || this.mode === 'wait' ? .58 : .32;
    // Keep the bed lift in world units as the dog grows. A daytime nap starts at grass level.
    const cushion = this.mode === 'sleep' ? .13 / (this.size * SCALE) : this.mode === 'rest' ? 0 : undefined;
    animation.update(dt, pace, this.size, look, mood, this.reducedMotion, cushion, turnRate);
  }

  private stepping(turnRate: number) { return !this.reducedMotion && Math.abs(turnRate) > (this.animation?.clip === 'walk' ? .35 : .8); }

  /** Plays the movement between two postures, if there is one. */
  private passTo(posture: ReturnType<typeof dogPosture>) {
    const passage = this.reducedMotion ? null : dogPassage(dogPosture(this.animation!.clip), posture);
    if (passage) this.animation!.play(passage, true);
    return !!passage;
  }

  private faceToward(p: Vector3) {
    this.facing = Math.atan2(p.x - this.position.x, p.z - this.position.z);
  }

  private turn(dt: number, facing = this.facing) {
    if (dt <= 0) return true;
    this.turnSpeed = dogTurnSpeed(this.turnSpeed, dogTurnDelta(this.heading, facing), dt);
    const heading = this.heading + this.turnSpeed * dt;
    if (!this.clearance.turn(this.position, this.heading, heading - this.heading, this.size, this.lying)) { this.turnSpeed = 0; return false; }
    this.heading = heading;
    this.group.rotation.y = this.heading;
    return true;
  }
}
