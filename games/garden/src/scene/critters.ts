// Bed problems in the storybook low-poly style: aphids, weeds, a snail and mildew are code-built; the rabbit and the
// squirrel use the pets' models.
// Everything is drawn with the artisan Geo kit (faceted, vertex-coloured, soft rounded lobes) so the markers sit
// with the flowers and trees instead of reading as loose primitives. Each model is centred on the bed it troubles
// (origin = bed centre, ground at y = 0) and keeps the footprint and height of the earlier marker so the plant,
// the badge above it and the tap target stay where they were.
import { Group } from 'three';
import { Geo, Rand, P, type V3 } from './artisan';
import { lobe, leafRamp } from './scenery';
import { petVisitor } from './seed-bird';
import type { ProblemKind } from '../sim';

const INK = '#2f2622';

/** Heights through the plant for `n` leaves: from just above the soil to a little under its top. */
function leafHeights(n: number, plant: number) {
  const top = Math.min(1, Math.max(0.32, plant - 0.12));
  return Array.from({ length: n }, (_, k) => 0.16 + (top - 0.16) * (n === 1 ? 0.5 : k / (n - 1)));
}

/** A leaf out on a short stalk from the plant's stem (the bed centre), curled up; returns the leaf's direction. */
function stalkLeaf(g: Geo, _r: Rand, angle: number, out: number, y: number, size: number, color: string, under: string) {
  const at: V3 = [Math.cos(angle) * out, y, Math.sin(angle) * out];
  g.cyl([0, y - 0.08, 0], at, 0.008, '#6d8f3c', 4, 0.006);
  // curled at the edges and drooping past its middle, the way a sick leaf hangs
  const c = Math.cos(angle), s = Math.sin(angle), rows: [number, number, number][] = [[0, 0, 0], [0.3, 0.3, 0.13], [0.62, 0.34, 0.17], [0.88, 0.17, 0.1], [1.08, 0, 0]];
  const p = (k: number, side: number): V3 => {
    const [t, w, h] = rows[k], q = side * w * size;
    return [at[0] + c * t * size - s * q, y + (h + (side ? 0.1 : 0)) * size, at[2] + s * t * size + c * q];
  };
  for (let k = 0; k < rows.length - 1; k++) for (const side of [-1, 1]) g.quad(p(k, 0), p(k + 1, 0), p(k + 1, side), p(k, side), (k + (side > 0 ? 1 : 0)) % 2 ? color : under);
  return at;
}

function aphids(g: Geo, r: Rand, plant: number) {
  // colonies of green aphids crowding yellowed, curled leaves through the plant, with an ant tending the lowest
  const hs = leafHeights(4, plant);
  hs.forEach((y, i) => {
    const a = i * 2.2 + r.uniform(-0.3, 0.3), out = r.uniform(0.1, 0.18);
    const at = stalkLeaf(g, r, a, out, y, 0.16, r.choice(['#d8c25a', '#cfae4c', '#dcc76a']), '#9a8a3a');
    const n = 7 + Math.floor(r.random() * 4);
    for (let k = 0; k < n; k++) {
      const t = r.uniform(0.05, 0.85), side = r.uniform(-0.04, 0.04);
      const x = at[0] + Math.cos(a) * 0.16 * t - Math.sin(a) * side, z = at[2] + Math.sin(a) * 0.16 * t + Math.cos(a) * side;
      const yy = y + 0.022 + 0.045 * t;
      g.ell(x, yy, z, 0.024, 0.019, 0.03, r.choice(['#7f9a3a', '#6d8a33', '#94ab48']), 6, 4);
      g.ell(x + Math.cos(a) * 0.026, yy, z + Math.sin(a) * 0.026, 0.012, 0.011, 0.012, '#4c5a26', 5, 3);
    }
    if (i === 0) {
      // an ant walking up the leaf: head, waist and abdomen in a row along it
      for (const [d, rad] of [[0.11, 0.017], [0.085, 0.012], [0.058, 0.02]] as const)
        g.ell(at[0] + Math.cos(a) * d, y + 0.02 + d * 0.3, at[2] + Math.sin(a) * d, rad, rad * 0.9, rad, INK, 6, 3);
    }
  });
}

function weeds(g: Geo, r: Rand) {
  // a weed in each corner of the bed: a toothed rosette, grass blades and a dandelion or clock on a stalk
  for (const [cx, cz] of [[-0.38, -0.36], [0.36, 0.34], [0.34, -0.38], [-0.3, 0.3]] as const) {
    const ramp = leafRamp(r.choice(['#86a83f', '#93b347', '#7b9e3a']));
    const n = 6 + Math.floor(r.random() * 3), turn = r.uniform(0, 1);
    for (let k = 0; k < n; k++) {
      const a = ((k + turn) / n) * Math.PI * 2, len = r.uniform(0.13, 0.19);
      g.leaf([cx, 0.01, cz], [cx + Math.cos(a) * len, 0.04 + r.uniform(0, 0.05), cz + Math.sin(a) * len], 0.045, r.choice([ramp[2], ramp[3]]), ramp[0], ramp[1]);
      // a tooth halfway along each leaf, like a dandelion's
      const m: V3 = [cx + Math.cos(a) * len * 0.5, 0.035, cz + Math.sin(a) * len * 0.5], b = a + (k % 2 ? 0.9 : -0.9);
      g.leaf(m, [m[0] + Math.cos(b) * 0.05, 0.05, m[2] + Math.sin(b) * 0.05], 0.018, ramp[2], ramp[0], ramp[1]);
    }
    for (let k = 0; k < 3; k++) {
      const a = r.uniform(0, Math.PI * 2), h = r.uniform(0.18, 0.28);
      g.leaf([cx, 0, cz], [cx + Math.cos(a) * 0.05, h, cz + Math.sin(a) * 0.05], 0.018, ramp[3], ramp[1], ramp[1]);
    }
    const h = r.uniform(0.26, 0.38), lean = r.uniform(-0.04, 0.04), top: V3 = [cx + lean, h, cz - lean];
    g.cyl([cx, 0, cz], top, 0.008, ramp[1], 4, 0.006);
    if (r.random() < 0.55) {
      // a yellow dandelion head: two rings of short petals round a gold centre
      for (let k = 0; k < 10; k++) g.petal(top, (k / 10) * Math.PI * 2, 0.05, 0.013, k % 2 ? '#f6c63a' : '#ffd451', 0.02, 0.01);
      g.ell(top[0], top[1] + 0.012, top[2], 0.025, 0.016, 0.025, '#e9a92a', 6, 3);
    } else {
      // a seed clock: a pale faceted ball with a few seeds drifting off
      g.ell(top[0], top[1] + 0.03, top[2], 0.05, 0.048, 0.05, '#f6f2e6', 10, 7);
      for (let k = 0; k < 3; k++) g.ell(top[0] + r.uniform(0.07, 0.16), top[1] + r.uniform(0.04, 0.14), top[2] + r.uniform(-0.06, 0.06), 0.008, 0.008, 0.008, '#fbf8ee', 4, 2);
    }
  }
}

/** Runs `build` in a local frame, then turns it by `rot` about y and moves it to (x, z). */
function placed(g: Geo, x: number, z: number, rot: number, build: () => void) {
  const m = g.mark(), c = Math.cos(rot), s = Math.sin(rot);
  build();
  g.transformSince(m, ([px, py, pz]) => [x + px * c + pz * s, py, z - px * s + pz * c]);
}

function snail(g: Geo, r: Rand) {
  // beside the bed's front corner, sliding toward the plant over a faint shiny trail (built facing +x)
  placed(g, 0.32, 0.3, 2.4, () => {
    for (let k = 0; k < 7; k++) g.ell(-0.14 - k * 0.05, 0.004, Math.sin(k * 1.3) * 0.012, 0.034, 0.002, 0.016 - k * 0.0012, '#dfe5cf', 7, 2);
    // a long soft foot that rises into the neck, with a pale sole
    const body = leafRamp('#cfae80'), sole = '#ead9b8';
    g.ell(0, 0.012, 0, 0.165, 0.012, 0.045, sole, 12, 3);
    lobe(g, r, [-0.02, 0.026, 0], [0.145, 0.03, 0.042], body, false, 0.03, 0.6, true);
    g.cyl([0.07, 0.03, 0], [0.135, 0.085, 0], 0.036, body[2], 8, 0.027);
    lobe(g, r, [0.145, 0.1, 0], [0.036, 0.032, 0.031], body, false, 0.02, 0.9, true);
    for (const side of [-1, 1]) {
      const tip: V3 = [0.178, 0.178, side * 0.034];
      g.cyl([0.155, 0.115, side * 0.013], tip, 0.0065, body[1], 5, 0.005);
      g.ell(tip[0], tip[1], tip[2], 0.013, 0.013, 0.013, INK, 6, 4);
      g.cyl([0.17, 0.09, side * 0.012], [0.196, 0.083, side * 0.022], 0.005, body[1], 4, 0.003); // feelers
    }
    // the shell: one tube coiling up and out toward the viewer's side, thinning to its heart
    const turns = 2.35, n = 34, coil = (t: number): [V3, number] => {
      const a = -0.75 - t * turns * Math.PI * 2, tube = 0.047 * (1 - t) ** 0.85 + 0.007, rad = 0.074 * (1 - t) ** 0.95;
      return [[-0.03 + Math.cos(a) * rad, 0.123 + Math.sin(a) * rad, 0.034 * t], tube];
    };
    const bands = ['#c2743c', '#d58a4a', '#c2743c', '#efc78c'];
    for (let k = 0; k < n; k++) {
      const [p, rad] = coil(k / n), [q, rad2] = coil((k + 1) / n);
      g.cyl(p, q, rad, bands[k % 4], 8, rad2);
    }
    const [mouth, wide] = coil(0);
    g.ell(mouth[0], mouth[1], mouth[2], wide * 1.06, wide * 0.5, wide * 1.06, '#f3dcb2', 9, 4);
  });
}

function mildew(g: Geo, r: Rand, plant: number) {
  // greyed, curled leaves through the plant, each dusted with white powder
  leafHeights(6, plant).forEach((y, k) => {
    const a = k * 2.4 + r.uniform(-0.3, 0.3);
    const at = stalkLeaf(g, r, a, r.uniform(0.08, 0.16), y, 0.14, r.choice(['#9aa98a', '#a7b394', '#8e9f80']), '#6f7f60');
    for (let j = 0; j < 5; j++) {
      const t = r.uniform(0.05, 0.7), w = r.uniform(-0.03, 0.03);
      g.ell(at[0] + Math.cos(a) * 0.14 * t - Math.sin(a) * w, y + 0.02 + 0.04 * t, at[2] + Math.sin(a) * 0.14 * t + Math.cos(a) * w,
        r.uniform(0.022, 0.034), 0.01, r.uniform(0.022, 0.034), r.choice(['#f4f3ec', '#ffffff', '#e9eae2']), 6, 2);
    }
  });
  // a few spores in the air, below the badge
  const top = Math.min(1, Math.max(0.4, plant));
  for (let k = 0; k < 6; k++) g.ell(r.uniform(-0.25, 0.25), r.uniform(0.3, top), r.uniform(-0.25, 0.25), 0.012, 0.012, 0.012, '#f6f6f0', 4, 2);
}

/** Stands in until the rabbit's model has arrived. */
function rabbit(g: Geo, r: Rand) {
  // a round brown rabbit sitting beside the bed, nibbling a leaf it pulled out
  const x = 0.3, z = 0.28, fur = leafRamp('#c3a888'), light = '#f1e8da', pink = '#e9a6a6';
  lobe(g, r, [x, 0.13, z - 0.03], [0.13, 0.12, 0.15], fur, false, 0.03, 0.9); // body
  for (const sx of [-1, 1]) lobe(g, r, [x + sx * 0.085, 0.08, z - 0.08], [0.055, 0.07, 0.085], fur, false, 0.03, 0.9); // haunches
  lobe(g, r, [x, 0.27, z + 0.1], [0.085, 0.08, 0.085], fur, false, 0.03, 0.9); // head
  g.ell(x, 0.13, z + 0.06, 0.07, 0.08, 0.05, light, 9, 6); // chest
  for (const sx of [-1, 1]) {
    g.ell(x + sx * 0.036, 0.25, z + 0.165, 0.035, 0.03, 0.03, light, 8, 5); // cheeks
    // tall rounded ears, tipped back a little, with pink insides
    placed(g, x + sx * 0.04, z + 0.06, sx * 0.25, () => {
      const m = g.mark();
      g.ell(0, 0.43, 0, 0.032, 0.11, 0.018, fur[2], 7, 5);
      g.ell(0, 0.43, 0.014, 0.018, 0.085, 0.008, pink, 6, 4);
      g.transformSince(m, ([px, py, pz]) => { const dy = py - 0.33; return [px, 0.33 + dy * Math.cos(0.3) + pz * Math.sin(0.3), -dy * Math.sin(0.3) + pz * Math.cos(0.3)]; });
    });
    g.ell(x + sx * 0.048, 0.29, z + 0.165, 0.012, 0.014, 0.01, INK, 5, 3); // eyes
    g.ell(x + sx * 0.04, 0.025, z + 0.07, 0.028, 0.025, 0.045, fur[3], 6, 4); // front paws
  }
  g.ell(x, 0.255, z + 0.182, 0.012, 0.009, 0.008, pink, 5, 3); // nose
  g.ell(x, 0.15, z - 0.18, 0.04, 0.04, 0.035, '#fbf7ef', 6, 4); // cotton tail
  g.cyl([x - 0.03, 0.235, z + 0.18], [x + 0.03, 0.2, z + 0.22], 0.006, P.leaf, 4); // the stolen leaf on its stalk
  g.leaf([x + 0.03, 0.2, z + 0.22], [x + 0.1, 0.17, z + 0.3], 0.04, P.leaf3, P.leaf, P.leaf2);
}

/** Stands in until the squirrel's model has arrived. */
function squirrel(g: Geo, r: Rand) {
  // a red squirrel upright with an acorn, its bushy tail curling up behind, next to the hole it dug
  const x = 0.32, z = 0.3, fur = leafRamp('#c06a2c'), tail = leafRamp('#d07f3c'), light = '#f3dcc0';
  lobe(g, r, [x, 0.12, z], [0.07, 0.11, 0.065], fur, false, 0.03, 0.9);
  lobe(g, r, [x, 0.25, z + 0.03], [0.058, 0.055, 0.06], fur, false, 0.03, 0.9);
  g.ell(x, 0.12, z + 0.045, 0.045, 0.075, 0.03, light, 6, 4); // belly
  for (const sx of [-1, 1]) {
    g.cone(x + sx * 0.032, 0.285, z + 0.02, 0.02, 0.06, fur[1], 5); // ears
    g.ell(x + sx * 0.03, 0.27, z + 0.08, 0.01, 0.012, 0.008, INK, 5, 3);
    g.ell(x + sx * 0.04, 0.02, z + 0.04, 0.03, 0.018, 0.05, fur[1], 6, 3); // feet
  }
  g.ell(x, 0.24, z + 0.09, 0.012, 0.01, 0.01, INK, 5, 3); // nose
  // the acorn in its paws
  g.ell(x, 0.17, z + 0.08, 0.026, 0.032, 0.026, '#a8743f', 7, 4);
  g.ell(x, 0.195, z + 0.08, 0.03, 0.014, 0.03, '#6b4a2e', 7, 3);
  g.cyl([x, 0.205, z + 0.08], [x, 0.225, z + 0.08], 0.005, '#6b4a2e', 4);
  // tail: three big overlapping lobes rising and curling forward, fuller at the top, with a pale tip
  const tailPath: [number, number, number][] = [[0.07, -0.1, 0.06], [0.18, -0.15, 0.085], [0.3, -0.11, 0.09]];
  for (const [y, dz, sz] of tailPath) lobe(g, r, [x, y, z + dz], [sz * 0.8, sz * 1.05, sz], tail, false, 0.07, 0.9);
  lobe(g, r, [x, 0.36, z - 0.04], [0.05, 0.045, 0.05], leafRamp('#e9b27a'), false, 0.07, 0.9);
}

function squirrelHole(g: Geo, r: Rand) {
  // the hole: a dark pit with a ring of turned soil
  const hx = 0.15, hz = 0.36;
  g.ell(hx, 0.012, hz, 0.075, 0.006, 0.07, '#3e2b1f', 8, 2);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + r.uniform(-0.2, 0.2);
    g.ell(hx + Math.cos(a) * 0.095, 0.012, hz + Math.sin(a) * 0.09, r.uniform(0.03, 0.045), r.uniform(0.018, 0.03), r.uniform(0.03, 0.04), r.choice([P.soil, P.soil2, P.soilrim]), 7, 4);
  }
}

const BUILD: Partial<Record<ProblemKind, (g: Geo, r: Rand, plant: number) => void>> = { aphids, weeds, snail, mildew };

/**
 * The model for a bed problem, or null for kinds drawn elsewhere (the seed bird) or not drawn at a bed.
 * `plant` is the height of what grows in the bed, so pests on its leaves stay inside it and under the badge.
 */
export function critterModel(kind: ProblemKind, seed: number, plant = 0.8): Group | null {
  if (kind === 'rabbit' || kind === 'squirrel') {
    // the stand-ins are built at their own spot in the bed; the model turns there toward the plant it is after
    const at = kind === 'rabbit' ? { x: 0.3, z: 0.28 } : { x: 0.27, z: 0.27 }, stand = new Geo(), rand = new Rand(Math.imul(seed, 2654435761));
    (kind === 'rabbit' ? rabbit : squirrel)(stand, rand);
    const fallback = stand.toGroup({ cast: false, receive: true });
    fallback.position.set(kind === 'rabbit' ? -0.3 : -0.32, 0, kind === 'rabbit' ? -0.28 : -0.3);
    const holder = new Group(), animal = petVisitor(kind, fallback, undefined, kind === 'rabbit' ? 0.46 : 0.36);
    animal.position.set(at.x, 0, at.z); animal.rotation.y = -0.55;
    holder.add(animal);
    if (kind === 'squirrel') { const dug = new Geo(); squirrelHole(dug, rand); holder.add(...dug.toGroup({ cast: false, receive: true }).children); }
    return holder;
  }
  const build = BUILD[kind];
  if (!build) return null;
  const g = new Geo();
  build(g, new Rand(Math.imul(seed, 2654435761)), plant);
  return g.toGroup({ cast: false, receive: true });
}
