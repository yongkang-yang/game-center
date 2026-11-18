import { Group, Mesh } from 'three';
import { deliveredShare, type Site } from '../expansion';
import { homeLv3Complete, homeTerrainLevel, inPond, manorLv3Project, pondPoint } from '../home-expansion';
import { AMENITIES, builtAmenities, type Amenity } from '../manor-amenities';
import { HOME, homeOutline } from '../islands';
import { inCottage } from '../layout';
import { LANDSCAPE } from '../landscape';
import { inSecondaryCottage } from '../secondary-cottage';
import { originalPresent, type Garden } from '../sim';
import { Geo, P, Rand, type V3 } from './artisan';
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

function perimeter() {
  const geo = new Geo(), random = new Rand(214);
  for (let i = 0; i < 100; i++) {
    const a = i * TAU / 100, b = (i + 1) * TAU / 100;
    const r = manorWalkRadius(a), next = manorWalkRadius(b);
    geo.quad(polar(a, r - .34, .025), polar(b, next - .34, .025),
      polar(b, next + .34, .025), polar(a, r + .34, .025), random.choice(PAVING));
  }
  // Edge groups stay beyond the placeable lawn. Low plants leave the sky and the two-person estate open.
  for (const a of [.4, 1.35, 2.05, 3.14, 4.1, 4.78, 5.9]) {
    const r = homeOutline(3)(a) * .92;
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
export const BOARDWALK_MOUNT = { x: -1.05, y: .31, z: .14, rotationY: .12 };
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

  sync(g: Garden) {
    const complete = homeLv3Complete(g);
    if (complete && !this.grounds) {
      this.grounds = perimeter();
      this.grounds.name = 'manor-perimeter-path';
      this.group.add(this.grounds);
      for (const kind of Object.keys(AMENITIES) as Amenity[]) {
        const lot = lotMarkers(kind);
        this.lots.set(kind, lot);
        this.group.add(lot);
      }
    }
    if (this.grounds) this.grounds.visible = complete;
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
