// The volcano island's works as drawn before their detailed models have loaded, and whenever those are unavailable:
// the same trades in the same places, from the shared yard kit.
import { Geo, P, Rand, barrel, range } from './artisan';
import { CUT_STONE, PLANKS, crate, gableRoof, jibCrane, logPile, openShed, placed, plankDeck } from './yard-kit';

const BASALT = ['#5a4650', '#6b5560', '#4d3d47'] as const, SLATE = ['#7a5a58', '#8c6660', '#6b4f50'] as const;
export function volcanoYard(id: 'mine' | 'oil' | 'mooring', level: number) {
  const g = new Geo(), r = new Rand(id.length * 17);
  g.plinth(id === 'mine' ? 3 : 3.8, 3.2, .22, '#8d7f80');
  for (const _ of range(9)) g.box(r.uniform(-1.3, 1.3), -.005, r.uniform(-1.3, 1.3), .42, .015, .3, r.choice(['#9e9290', '#857879']), r.uniform(0, 3));
  if (id === 'mine') {
    // a timbered adit in a basalt shoulder, with a cart of ore
    for (const [x, z, s] of [[-.75, -.85, .75], [.75, -.9, .8], [0, -1.15, 1.05], [-1.15, -.3, .42], [1.15, -.35, .45]] as const) g.ell(x, s * .6, z, s, s * 1.05, s * .8, r.choice(BASALT), 7, 4);
    for (const x of [-.42, .42]) g.box(x, 0, -.12, .14, 1.05, .14, P.wood); g.box(0, 1.02, -.12, 1.15, .15, .2, P.woodmid); g.box(0, .02, -.2, .7, .98, .05, '#2f2730');
    for (const s of [-1, 1]) g.box(s * .16, .01, .55, .035, .04, 1.5, P.metal2); for (const k of range(6)) g.box(0, 0, -.05 + k * .26, .5, .03, .08, P.wooddark);
    g.box(0, .12, .75, .46, .3, .58, P.tin); for (const x of [-.2, .2]) for (const z of [.55, .95]) g.cyl([x - .03, .09, z], [x + .03, .09, z], .08, P.metal, 8);
    for (const [x, z] of [[-.1, .6], [.1, .75], [-.05, .9]] as const) g.ell(x, .45, z, .13, .11, .13, r.choice(['#a5776a', '#b98c79']), 6, 3);
    openShed(g, r, -.95, .85, .9, .8, .8, .36, SLATE); if (level >= 2) jibCrane(g, 1.05, .5, 1.45, -.7, .6); if (level >= 3) logPile(g, r, .95, 1.25, 2, .8, .1);
  } else if (id === 'oil') {
    // a wooden derrick over the well, its walking beam and a tank
    const top = 2.3 + level * .25, leg = (sx: number, sz: number, t: number): [number, number, number] => [-.4 + sx * (.62 - .5 * t), t * top, -.35 + sz * (.62 - .5 * t)], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [i, [a, b]] of c.entries()) { const [p, q] = c[(i + 1) % 4]; g.cyl(leg(a, b, 0), leg(a, b, 1), .06, P.wood, 6, .045); for (const t of [.25, .5, .75]) { g.cyl(leg(a, b, t), leg(p, q, t), .03, P.woodmid, 5); g.cyl(leg(a, b, t), leg(p, q, t + .25), .02, P.woodmid, 4); } }
    g.box(-.4, top, -.35, .42, .1, .42, P.metal2); g.cyl([-.4, 0, -.35], [-.4, top, -.35], .03, P.metal, 6); g.cyl([-.4, 0, -.35], [-.4, .35, -.35], .13, P.metal2, 9);
    g.cyl([1.05, .06, -.5], [1.05, .95, -.5], .48, P.tin2, 12); g.cone(1.05, .95, -.5, .5, .2, P.tin, 12); g.tube([[-.27, .2, -.35], [.3, .2, -.35], [.58, .3, -.45]], .045, '#c07a4d', 7);
    for (const k of range(level + 1)) barrel(g, -1.2 + k * .48, 0, 1.05, .7); if (level >= 3) openShed(g, r, .95, .85, 1.1, .9, .9, .4, SLATE);
  } else {
    plankDeck(g, r, -1.7, 1.7, -1.3, 1.3, .16);
    openShed(g, r, -.75, -.55, 1.5, 1.1, 1, .44, SLATE); crate(g, -1, .16, -.5, .42, .1); crate(g, -.5, .16, -.6, .36, -.2); barrel(g, .1, .16, -.8, .7);
    placed(g, 1.05, .16, .1, -.6, () => jibCrane(g, 0, 0, 1.8, .9, .8)); if (level >= 2) for (const k of range(3)) g.box(-1.1 + k * .42, .16, .85, .36, .3, .36, r.choice(CUT_STONE)); if (level >= 3) { g.box(.95, .16, -.85, .8, .7, .6, PLANKS[1]); gableRoof(g, r, .95, .86, -.85, 1, .85, .3, SLATE, 3); }
  }
  return g;
}
