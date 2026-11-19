import { CatmullRomCurve3, Group, Mesh, PointLight, Vector3 } from 'three';
import { deliveredShare, shownIslands, type Site } from '../expansion';
import { homeLv3Complete, homeTerrainLevel, inPond, manorLv3Project, pondPoint } from '../home-expansion';
import { AMENITIES, builtAmenities, type Amenity } from '../manor-amenities';
import { HOME, homeOutline, bridgeLanding, linkEnds, linksFor, manorGrassOutline } from '../islands';
import { COTTAGE_AT, cottagePoint, inCottage } from '../layout';
import { LANDSCAPE } from '../landscape';
import { inSecondaryCottage } from '../secondary-cottage';
import { originalPresent, type Garden } from '../sim';
import { Geo, GLOW_MAT, P, Rand, lantern, type V3 } from './artisan';
import { shrub } from './scenery';

const TAU = Math.PI * 2;
const PAVING = ['#c6b298', '#cbb8a0', '#cebaa0', '#c2ad92', '#c9b49a'];
const polar = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];

/** Follow the walkable lawn inside the actual grass cap, clear of its undulating edge. */
export function manorWalkRadius(a: number, level = 3) {
  const ring = (level - 1) * 1.5;
  const walkable = 1 / Math.hypot(Math.cos(a) / (8.2 + ring), Math.sin(a) / (7 + ring));
  return Math.min(walkable - .55, homeOutline(level)(a) * .92 - .45);
}

type Point = { x: number; z: number };
const pathPoint = (a: number): Point => {
  const r = manorWalkRadius(a) - .26 + .33 * Math.sin(a * 3 + .9) + .21 * Math.cos(a * 5 - .4);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
};

export function manorPathSegments(g: Garden) {
  const loop = Array.from({ length: 100 }, (_, i) => pathPoint(i * TAU / 100));
  const atCottage = (across: number, forward: number) => {
    const [x, z] = cottagePoint(across, forward);
    return { x, z };
  };
  const loopAnchors = [
    [pathPoint(3.11), { x: -7.85, z: .30 }, { x: -6.65, z: .45 }, atCottage(.05, 3.3), atCottage(.05, 2.16)],
    [pathPoint(1.78), { x: -1.69, z: 6.10 }, { x: -1.47, z: 4.75 }, { x: -.64, z: 4.02 }, { x: 0, z: 3.70 }],
  ];
  for (const bridge of linksFor(shownIslands(g), 'bridge')) {
    const { a } = linkEnds(bridge);
    const angle = Math.atan2(a.z, a.x);
    const landing = bridgeLanding(bridge);
    loopAnchors.push([pathPoint(angle + (angle > 0 ? .06 : .05)),
      { x: landing.x * .98, z: landing.z * .98 }, landing]);
  }
  const branches = loopAnchors.map(points => {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(p.x, 0, p.z)));
    return curve.getSpacedPoints(Math.ceil(curve.getLength() / .25));
  });
  const footprints = [
    ...g.decor.map(o => ({ ...o, radius: ['bench', 'swing', 'arch'].includes(o.kind) ? .85 : .50 })),
    ...g.trees.map(o => ({ ...o, radius: .75 })),
    ...(g.pet?.bed ? [{ ...g.pet.bed, radius: .5 }] : []),
  ].filter(o => (o.island ?? HOME) === HOME);
  const occupied = (x: number, z: number, width: number, route: number) => {
    const dx = x - COTTAGE_AT.x, dz = z - COTTAGE_AT.z;
    const across = dx * Math.cos(COTTAGE_AT.rot) - dz * Math.sin(COTTAGE_AT.rot);
    const forward = dx * Math.sin(COTTAGE_AT.rot) + dz * Math.cos(COTTAGE_AT.rot);
    const atSteps = route === 1 && Math.abs(across) < .45 && forward >= 2.14;
    return footprints.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + width)
      || inPond(x, z, 3, width + .12)
      || (!atSteps && inCottage(x, z, width - .25))
      || inSecondaryCottage(x, z, width)
      || Object.values(AMENITIES).some(a => Math.hypot(x - a.x, z - a.z) < a.radius + width);
  };

  return [[...loop, loop[0]], ...branches].flatMap((points, route) => points.slice(1).flatMap((b, i) => {
    const a = points[i], dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (length < .02) return [];
    const width = (j: number) => (route ? .24 : .31) + .098 * Math.sin(j * .24 + route) + .044 * Math.sin(j * 1.21);
    const wa = width(i), wb = width(route ? i + 1 : (i + 1) % loop.length);
    const reach = Math.max(wa, wb) + length / 2 + .12;
    if (occupied((a.x + b.x) / 2, (a.z + b.z) / 2, reach, route)) return [];
    return [{ a, b, nx: -dz / length, nz: dx / length, wa, wb, route }];
  }));
}

function perimeter(g: Garden) {
  const geo = new Geo(), random = new Rand(214);
  for (const { a, b, nx, nz, wa, wb, route } of manorPathSegments(g)) {
    if (route > 0) {
      geo.ell((a.x + b.x) / 2, .021, (a.z + b.z) / 2,
        .18 + (wa + wb) * .18, .029, .14 + (wa + wb) * .16,
        random.choice(PAVING), 7, 3);
      continue;
    }
    const point = (p: Point, offset: number, y: number): V3 => [p.x + nx * offset, y, p.z + nz * offset];
    const inner = (p: Point, width: number) => point(p, width, .029);
    geo.quad(inner(a, wa), inner(b, wb), inner(b, -wb), inner(a, -wa), random.choice(PAVING));
    for (const side of [-1, 1]) {
      const aw = side * wa, bw = side * wb, edging = random.uniform(.05, .11) * side;
      const edge = [inner(a, aw), inner(b, bw), point(b, bw + edging, .016), point(a, aw + edging, .016)] as const;
      geo.quad(...(side > 0 ? edge : [edge[3], edge[2], edge[1], edge[0]] as const), random.choice(['#a99c71', '#afa177', '#b5a17d']));
    }
  }
  // Edge groups stay beyond the placeable lawn. Low plants leave the sky and the two-person estate open.
  for (const a of [.4, 1.35, 2.05, 3.14, 4.1, 4.78, 5.9]) {
    const r = manorGrassOutline(a) * .92;
    const [x, , z] = polar(a, r, 0);
    const placeable = (x / 10.9) ** 2 + (z / 9.9) ** 2;
    if (placeable < 1.12) continue;
    shrub(geo, random, x, z, .42);
    geo.ell(x + .15, .055, z - .17, .22, .12, .18, P.rock2, 7, 3);
    geo.ell(x - .17, .05, z + .12, .12, .10, .12, P.rock1, 7, 3);
  }
  return geo.toGroup({ receive: true });
}

function lotMarkers(kind: Amenity) {
  const a = AMENITIES[kind], g = new Geo();
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12;
    g.box(Math.cos(angle) * a.radius, .018, Math.sin(angle) * a.radius, .15, .018, .085, P.stone2, -angle - Math.PI / 2);
  }
  const group = g.toGroup({ cast: false, receive: true });
  group.name = `manor-${kind}-plot`;
  group.position.set(a.x, 0, a.z);
  return group;
}

/** Exact pond-local origins shared by placeholders and future models. */
export const BOARDWALK_MOUNT = { x: -1.13, y: .31, z: .52, rotationY: .12 };
export function manorBoardwalk() {
  const geo = new Geo(), rand = new Rand(8);
  const a0 = .12 * Math.PI, a1 = .87 * Math.PI;
  for (let i = 0; i < 26; i++) {
    const a = a0 + (a1 - a0) * i / 26, b = a + (a1 - a0) / 26 * .94;
    const at = (angle: number, inset: number): V3 => {
      const p = pondPoint(3, angle, inset);
      return [p.x, .235, p.z];
    };
    geo.quad(at(a, -.53), at(b, -.53), at(b, .14), at(a, .14), rand.choice([P.woodlight, P.woodmid, '#c18d61']));
    if (i % 5 === 0) {
      const p = pondPoint(3, a, -.43);
      geo.box(p.x, -.09, p.z, .095, .49, .095, P.wooddark);
      geo.box(p.x, .38, p.z, .13, .045, .13, P.woodmid);
    }
  }
  for (let i = 0; i < 6; i++) {
    geo.box(-.27, .19, .64 + i * .15, .68, .05, .14, i % 2 ? P.woodlight : P.woodmid);
  }
  for (const x of [-.57, .03]) geo.box(x, -.08, .69, .1, .40, .1, P.wooddark);
  return geo.toGroup({ receive: true });
}

export function manorWaterfallShore() {
  const geo = new Geo();
  for (const [x, y, z, w, h] of [
    [-.5, .05, -.91, .46, .28], [-.06, .06, -1.00, .51, .32], [.40, .03, -.91, .44, .23],
    [-.24, .23, -1.08, .36, .31], [.10, .26, -1.10, .35, .29],
  ]) geo.ell(x, y, z, w, h, .19, P.rock2, 7, 4);
  geo.quad([-.24, .18, -.77], [.13, .18, -.77], [.08, .47, -.91], [-.20, .48, -.91], '#9cced0');
  geo.ell(-.06, .19, -.75, .28, .016, .115, '#daede7', 9, 3);
  return geo.toGroup({ receive: true });
}

function workPosition(g: Garden, site: Site) {
  const amenity = Object.values(AMENITIES).find(a => a.project === site.project);
  if (amenity) return amenity;
  const level = homeTerrainLevel(g);
  const placed = [...g.decor, ...g.trees, ...(g.pet?.bed ? [g.pet.bed] : [])].filter(o => (o.island ?? HOME) === HOME);
  const original = LANDSCAPE.filter(o => o.island === HOME && o.kind !== 'grass' && (o.minHomeLevel ?? 1) <= level && originalPresent(g, o.id));
  const preferred = site.project === 'home_final_land' ? [.1, -.27, 1.7, 4.4, 2.95] : [1.72, 1.48, .17, 4.4, 2.95];
  const angles = [...preferred, ...Array.from({ length: 32 }, (_, i) => i * TAU / 32)];
  for (const a of angles) {
    const [x, , z] = polar(a, manorWalkRadius(a, level) - .12, 0);
    if (inPond(x, z, 2, .9) || inCottage(x, z, .9) || inSecondaryCottage(x, z, .9)) continue;
    if (placed.some(o => Math.hypot(x - o.x, z - o.z) < 1.45)) continue;
    if (original.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + .8)) continue;
    return { x, z };
  }
  return null;
}

function workDetails(site: Site) {
  const geo = new Geo();
  geo.box(0, .018, 0, 1.26, .027, .92, '#b29a79');
  for (const x of [-.56, .56]) {
    geo.box(x, .025, -.32, .08, .80, .10, P.wooddark);
    geo.box(x, .83, -.32, .125, .06, .135, P.woodlight);
  }
  geo.box(0, .45, -.32, 1.16, .10, .07, P.woodmid);
  if (site.startedAt !== null) geo.box(0, .27, -.32, 1.16, .10, .07, P.woodlight);
  const stones = Object.keys(site.stones).length;
  for (let i = 0; i < Math.min(2, stones); i++) geo.ell(-.4 + i * .30, .13, .22, .135, .12, .12, P.stone, 7, 4);
  for (let i = 0; i < Math.ceil(deliveredShare(site) * 3); i++) geo.box(.28, .04 + i * .09, .10, .47, .08, .41, i % 2 ? P.woodmid : P.woodlight);
  if (site.project === 'home_final_land' && stones > 1) {
    geo.tri([-.52, .81, -.32], [-.16, .81, -.32], [-.36, .57, -.32], P.pink);
    geo.tri([.16, .81, -.32], [.52, .81, -.32], [.36, .57, -.32], P.terra);
  }
  return geo.toGroup({ receive: true });
}

export class ManorLandscape {
  readonly group = new Group();
  readonly site = new Group();
  private grounds: Group | null = null;
  private lots = new Map<Amenity, Group>();
  private siteKey = '';
  private groundsKey = '';
  private pondLamp: PointLight | null = null;

  constructor(private glow = GLOW_MAT) {}

  setNight(night: boolean) {
    if (this.pondLamp) this.pondLamp.intensity = night ? 1.1 : 0;
  }

  sync(g: Garden) {
    const complete = homeLv3Complete(g);
    if (complete && !this.lots.size) {
      const geometry = new Geo();
      lantern(geometry, -6.7, 5.28, 0, .88);
      this.group.add(geometry.toGroup({ glow: this.glow, receive: true }));
      this.pondLamp = new PointLight('#ffd294', 0, 2.9, 1.6);
      this.pondLamp.position.set(-6.7, .82, 5.28);
      this.group.add(this.pondLamp);
      for (const kind of Object.keys(AMENITIES) as Amenity[]) {
        const lot = lotMarkers(kind);
        this.lots.set(kind, lot);
        this.group.add(lot);
      }
    }
    this.group.visible = complete;
    if (complete) {
      const key = JSON.stringify([g.decor.map(o => [o.id, o.kind, o.island, o.x, o.z]),
        g.trees.map(o => [o.id, o.island, o.x, o.z]), g.pet?.bed, shownIslands(g).some(i => i.id === 'farm')]);
      if (key !== this.groundsKey) {
        this.groundsKey = key;
        this.grounds?.removeFromParent();
        this.grounds?.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); });
        this.grounds = perimeter(g);
        this.grounds.name = 'manor-perimeter-path';
        this.group.add(this.grounds);
      }
    }
    const built = builtAmenities(g);
    const site = g.expansion.site;
    for (const [kind, marker] of this.lots) marker.visible = complete && !built.includes(kind) && site?.project !== AMENITIES[kind].project;

    const pos = site && manorLv3Project(site.project) ? workPosition(g, site) : null;
    const key = site && pos ? [site.project, pos.x, pos.z, Object.keys(site.stones).length, site.startedAt, Math.ceil(deliveredShare(site) * 3)].join(':') : '';
    if (key === this.siteKey) return;
    this.siteKey = key;
    this.site.traverse(node => { if (node instanceof Mesh) node.geometry.dispose(); });
    this.site.clear();
    if (!site || !pos) return;
    this.site.position.set(pos.x, 0, pos.z);
    this.site.userData.manorSite = true;
    this.site.add(workDetails(site));
  }
}
