// The industrial port's landings. Each is drawn in its own frame, +x outward over the rim, and grows with its level:
// a planked apron, then sheltered goods, then a crane and a lamp. Positions stay on ground no decoration may use.
import { AIRSHIP_OUT, AIRSHIP_QUAY } from '../vehicle-lanes';
import { ISLAND_DESIGN, WORLD_PLAN } from '../islands';
import { Geo, P, Rand, barrel, lantern, range } from './artisan';
import { PLANKS, TILES, crate, gableRoof, jibCrane, mooringPost, placed, plankDeck, sack } from './yard-kit';

/** Goods waiting under a canvas lean-to; `z` is the side of the landing they stand on. */
function goodsShelter(g: Geo, r: Rand, x: number, z: number, level: number, cloth: string) {
  for (const sx of [-.48, .48]) { g.cyl([x + sx, 0, z - .3], [x + sx, .98, z - .3], .032, P.wood, 6); g.cyl([x + sx, 0, z + .32], [x + sx, .78, z + .32], .032, P.wood, 6); }
  if (level >= 3) gableRoof(g, r, x, .86, z, 1.2, .98, .32, TILES.clay, 3);
  else for (const i of range(6)) { const x0 = x - .57 + i * .19, c = i % 2 ? P.walls2 : cloth; g.quad([x0, 1.0, z - .37], [x0 + .19, 1.0, z - .37], [x0 + .19, .76, z + .42], [x0, .76, z + .42], c); g.tri([x0, .76, z + .42], [x0 + .19, .76, z + .42], [x0 + .095, .65, z + .44], c); }
  g.box(x, .02, z, 1.02, .05, .66, P.wooddark); crate(g, x - .26, .07, z - .06, .32, .08); crate(g, x + .12, .07, z - .1, .28, -.12); crate(g, x - .2, .39, z - .06, .24, .3);
  sack(g, r, x + .36, .07, z + .12, .8);
}
/** Where each landing's goods shelter stands, port-local. */
const shelter = (dock: { x: number; z: number }, along: number, side: number): [number, number] => { const x = dock.x - ISLAND_DESIGN.factory.at.x, z = dock.z - ISLAND_DESIGN.factory.at.z, d = Math.hypot(x, z); return [x + x / d * along - z / d * side, z + z / d * along + x / d * side]; };
const SHELTERS = { sailboat: shelter(WORLD_PLAN.beach.dock, .1, 1.35), cable: shelter(WORLD_PLAN.ice.dock, .05, -1.6), airport: shelter(WORLD_PLAN.airport.dock, .05, 1.55) };
export type Landing = 'sailboat' | 'cable' | 'airport';
export function landingGeometry(g: Geo, id: Landing, level: number, x: number, z: number, out: number) {
  const r = new Rand(id.length * 31), cloth = id === 'sailboat' ? '#7ba7a4' : id === 'cable' ? '#93b7e1' : '#d68351';
  placed(g, x, 0, z, out, () => {
    // the sailboat's pier belongs to the beach island's scene; the bridge and the cable land on an apron of their own
    if (id === 'airport') {
      plankDeck(g, r, -.75, .85, -.85, .85, .13);
      for (const s of [-1, 1]) { mooringPost(g, .72, s * .76, .1, .62); mooringPost(g, -.66, s * .76, .1, .42); g.cyl([.72, .62, s * .76], [-.66, .44, s * .76], .02, P.rope, 4); }
      g.cyl([.85, -1.15, -.4], [.5, .02, -.4], .08, P.wood, 6); g.cyl([.85, -1.15, .4], [.5, .02, .4], .08, P.wood, 6);
    }
    const side = id === 'airport' ? 1.55 : id === 'cable' ? -1.6 : 1.35;
    if (level >= 2) goodsShelter(g, r, id === 'sailboat' ? .1 : .05, side, level, cloth);
    if (level >= 3) {
      const cz = id === 'sailboat' ? -1.15 : id === 'cable' ? 1.6 : -1.45;
      if (id !== 'cable') { placed(g, .1, 0, cz, .5, () => { const hook = jibCrane(g, 0, 0, 1.35, .62, .6); crate(g, hook[0], hook[1] - .3, hook[2], .26, .4); }); }
      lantern(g, -1.0, side * .55, 0, .72);
    }
  });
}
/** The airship's mooring mast on its cantilevered quay, in the frame AIRSHIP_QUAY / AIRSHIP_OUT. */
export function mooringMast(level: number) {
  const g = new Geo(), r = new Rand(88), top = 2.5;
  placed(g, 0, 0, 0, Math.atan2(-AIRSHIP_OUT.z, AIRSHIP_OUT.x), () => {
    plankDeck(g, r, 0, 1.55, -.75, .75, .1);
    for (const z of [-.5, .5]) { g.box(.35, -.2, z, 2.3, .15, .15, P.wood); g.cyl([-.5, -1.5, z], [1.3, -.12, z], .075, P.wood, 6); g.cyl([-.6, -1.62, z], [-.3, -1.35, z], .15, P.rock2, 6); }
    // the mast: four raking legs, two rings, a ladder and the swivel cup the airship's nose is made fast to
    const leg = (sx: number, sz: number, y: number): [number, number, number] => { const q = .36 - .25 * y / top; return [.98 + sx * q, .1 + y, sz * q]; };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { g.cyl(leg(sx, sz, 0), leg(sx, sz, top), .045, P.wood, 6, .036); g.box(leg(sx, sz, 0)[0], .1, leg(sx, sz, 0)[2], .15, .06, .15, P.stone); }
    for (const y of [.75, 1.6]) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) { g.cyl(leg(a[0], a[1], y), leg(b[0], b[1], y), .024, P.woodmid, 5); g.cyl(leg(a[0], a[1], y), leg(b[0], b[1], y + .82 > top ? top : y + .82), .016, P.woodmid, 4); }
    for (const s of [-.08, .08]) g.cyl([.58, .1, s], [.86, 2.35, s], .014, P.woodlight, 4); for (const k of range(10)) g.cyl([.6 + k * .026, .3 + k * .21, -.08], [.6 + k * .026, .3 + k * .21, .08], .011, P.woodlight, 4);
    g.lathe(.98, .1 + top, 0, [[0, 0], [.2, 0], [.22, .06], [.1, .1], [.075, .2], [.05, .22], [0, .22]], P.metal2, 9);
    g.cyl([.98, top + .26, 0], [1.28, top + .26, 0], .04, P.metal, 7); g.cone(1.28, top + .2, 0, .09, .12, P.gold, 8, .09);
    for (const s of [-1, 1]) mooringPost(g, 1.42, s * .62, .1, .3);
    if (level >= 2) {
      // a hand winch and its rope, drums of crude waiting to be rolled ashore
      for (const s of [-.17, .17]) g.box(.32, .1, -.5 + s, .08, .3, .05, P.woodmid); g.cyl([.32, .32, -.66], [.32, .32, -.34], .09, P.rope, 9); g.cyl([.32, .32, -.34], [.32, .32, -.26], .02, P.metal, 5); g.box(.32, .3, -.26, .2, .025, .025, P.metal);
      barrel(g, .28, .1, .42, .5);
    }
    if (level >= 3) { barrel(g, .5, .1, .58, .44); g.lathe(.98, top + .32, 0, [[.05, 0], [.085, .02], [.085, .16], [.04, .2], [0, .24]], P.window, 8); lantern(g, 1.36, -.4, .1, .6); for (const i of range(3)) g.box(.98, .82 + i * .001, -.3 + i * .3, .74, .03, .27, PLANKS[i]); }
  });
  return g;
}
const PORT_AT = ISLAND_DESIGN.factory.at, near = (x: number, z: number, at: { x: number; z: number }, r: number) => Math.hypot(x + PORT_AT.x - at.x, z + PORT_AT.z - at.z) < r;
/** Port-local ground the landings stand on, whatever their level: nothing grows up through a deck. */
export const underLanding = (x: number, z: number) => near(x, z, WORLD_PLAN.airport.dock, 1.35) || near(x, z, AIRSHIP_QUAY, 1.25) || near(x, z, WORLD_PLAN.ice.dock, 1.3) || near(x, z, WORLD_PLAN.beach.dock, 1.2)
  || [...Object.values(SHELTERS)].some(([sx, sz]) => Math.hypot(x - sx, z - sz) < .85);
