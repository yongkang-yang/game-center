// 南天门 (BD-232): the main island's one gateway, where the train from the industrial port runs in. A code-built
// placeholder pailou until the authored GLB arrives: pale stone pillars, a jade-green roof with lifted eaves, a
// little gold, two warm lanterns and cloud steps at its feet. The track passes straight through the opening.
// Built in the gate's own frame (opening along +z, origin at the ground centre) and then placed on the rail.
import { Geo, P, type V3 } from './artisan';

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
  // (flat, wide puffs so they read as cloud rather than boulders)
  for (const [x, y, z, s] of [[-2.1, 0.02, 0.4, 0.5], [2.0, 0.0, -0.3, 0.55], [-2.6, -0.06, -0.6, 0.38], [2.5, -0.05, 0.7, 0.4]] as const) {
    g.ell(x, y, z, s * 1.6, s * 0.28, s * 1.1, CLOUD, 10, 3);
    g.ell(x + s * 0.55, y + s * 0.16, z - s * 0.25, s * 0.9, s * 0.22, s * 0.75, CLOUD2, 9, 3);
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
  roof(g, H + 0.22, W + 0.75, 0.62, 0.52, 0.2, JADE, JADE2);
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
