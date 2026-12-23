// The farm's grounds: a brook that rises among rocks behind the barn and runs between turf banks to a fall at the
// front, a railed footbridge, flagged paths to every door, fences, hay, sunflowers and planted borders.
// The brook's centre line, the crossing and the buildings come from the shared farm rules (farm.ts).
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { CREEK, creekDistance, FARM_BUILDINGS, FOOTBRIDGE } from '../farm';
import { farmOutline, nearGardenDock } from '../islands';
import { Geo, P, Rand, range, type V3 } from './artisan';
import { gpu, snowOnGround } from './grass';
import { footing, railFence, rimBorder, rimLine, sunflower } from './island-borders';
import { boulder, FIELD_STONE, grassTuft, mixHex } from './island-mesh';
import { BED, FOLIAGE, flowerClump, layPath, paveStones, plantingSeason, type PavingStone } from './planting';
import { cattails, iris, stoneGroup } from './pond-parts';
import { GRASS_BY_SEASON } from './scenery';

const WATER = .042, LAST = CREEK.length - 1;
/** Where the brook leaves the island. */
export const CREEK_MOUTH = CREEK[LAST];
/** Half the water's width: it breathes, narrows between the barn and the coop, and opens out before the fall. */
const half = (i: number) => { const z = CREEK[i][1]; return .235 + .025 * Math.sin(i * .83) + .16 * Math.max(0, Math.min(1, (z - 3) / 1.1)); };
const across = (i: number) => {
  const [ax, az] = CREEK[Math.max(0, i - 1)], [bx, bz] = CREEK[Math.min(LAST, i + 1)], l = Math.hypot(bx - ax, bz - az) || 1;
  return [-(bz - az) / l, (bx - ax) / l] as const;
};
/** A point beside the brook: `side` ±1, `q` from the water's edge outward. */
const beside = (i: number, side: number, q: number) => { const [nx, nz] = across(i), d = side * (half(i) + q); return { x: CREEK[i][0] + nx * d, z: CREEK[i][1] + nz * d }; };

/** Bed, banks and everything that grows or lies on them. */
function banks(g: Geo, r: Rand) {
  const [grass, light, shade] = GRASS_BY_SEASON[plantingSeason()], season = plantingSeason();
  const rows: [number, number][] = [[.27, .003], [.15, .062], [.05, .076], [-.012, .05], [-.07, .016]];
  const tones = [[grass, grass, mixHex(grass, shade, .45)], [grass, mixHex(grass, light, .6)], ['#a8875c', '#b5946a', '#9b7c55'], ['#cbb583', '#d6c593']];
  for (const s of [-1, 1]) {
    const at = (i: number, k: number): V3 => { const [q, y] = rows[k], p = beside(i, s, q + (k && k < 4 ? .025 * Math.sin(i * 1.9 + s + k) : 0)); return [p.x, y, p.z]; };
    for (let i = 0; i < LAST; i++) for (let k = 0; k + 1 < rows.length; k++) { const a = at(i, k), b = at(i + 1, k), c = at(i + 1, k + 1), d = at(i, k + 1), tone = r.choice(tones[k]); if (s > 0) g.quad(a, b, c, d, tone); else g.quad(d, c, b, a, tone); }
  }
  // the bed, darker toward the middle
  for (let i = 0; i < LAST; i++) for (const [k, u] of [-1, -.45, .45].entries()) {
    const v = [-.45, .45, 1][k], p = (j: number, t: number): V3 => { const [nx, nz] = across(j), d = half(j) * t; return [CREEK[j][0] + nx * d, .014, CREEK[j][1] + nz * d]; };
    g.quad(p(i, v), p(i + 1, v), p(i + 1, u), p(i, u), k === 1 ? r.choice(['#4d98a6', '#559fab']) : r.choice(['#9dbfa9', '#a9c5a8']));
  }
  const bridge = (x: number, z: number, room: number) => Math.hypot(x - FOOTBRIDGE.x, z - FOOTBRIDGE.z) < room;
  for (let i = 1; i < LAST; i++) for (const s of [-1, 1]) {
    const p = beside(i, s, r.uniform(0, .07)); if (bridge(p.x, p.z, .62)) continue;
    const lush = Math.sin(i * .55 + s * 1.7);
    // pebbles at the edge all the way; stones, flags and flowers come and go in stretches
    for (const _ of range(2)) { const e = beside(i, s, r.uniform(-.075, .02)), q = r.uniform(.018, .04); g.ell(e.x + r.uniform(-.05, .05), WATER, e.z + r.uniform(-.05, .05), q, q * .6, q * .9, r.choice(['#cfc4ab', '#b7b3a2', '#e0d6bd', '#9ea49a']), 6, 3); }
    if (lush < -.45) { if (i % 2) stoneGroup(g, r, p.x, .07, p.z, r.uniform(.07, .125)); }
    else if (lush < .25) grassTuft(g, r, [p.x, .05, p.z], r.uniform(.1, .17), FOLIAGE[season]);
    else if (i % 4 === 0) iris(g, r, p.x, .05, p.z, r.choice(['#8d78d6', '#f2c744', '#7f96e6']), .85);
    else if (i % 4 === 2) flowerClump(g, r, p.x, p.z, .05, r.uniform(.55, .75), r.choice(BED[season]), r.choice(['star', 'daisy', 'cup'] as const));
    else grassTuft(g, r, [p.x, .05, p.z], r.uniform(.12, .2), FOLIAGE[season]);
  }
  for (const [i, s] of [[LAST - 3, -1], [LAST - 6, 1], [9, 1]] as const) if (i > 0) { const p = beside(i, s, .02); if (!bridge(p.x, p.z, .7)) cattails(g, r, p.x, p.z, .02, WATER, 5); }
  // stones midstream that the current parts round
  for (const [i, u, q] of MIDSTREAM) { const [nx, nz] = across(i), d = half(i) * u; boulder(g, r, [CREEK[i][0] + nx * d, WATER, CREEK[i][1] + nz * d], [q, q * .75, q * .85], FIELD_STONE, 11); }
  // the spring: a little outcrop the water slips down from
  const [sx, sz] = CREEK[0];
  for (const [dx, y, dz, q] of [[-.36, .14, .02, .24], [.36, .13, .05, .22], [-.2, .3, -.2, .22], [.22, .28, -.18, .21], [0, .2, -.24, .28], [-.5, .06, .26, .13], [.5, .06, .3, .12]] as const) boulder(g, r, [sx + dx, y, sz + dz + .12], [q, q * .85, q * .8], FIELD_STONE, 16);
  for (const [dx, dz] of [[-.5, -.02], [.52, 0], [-.32, .34], [.36, .36]]) grassTuft(g, r, [sx + dx, .05, sz + dz + .12], .17, FOLIAGE[season]);
}
const MIDSTREAM: readonly (readonly [number, number, number])[] = [[6, .35, .06], [12, -.3, .07], [LAST - 9, .3, .075], [LAST - 8, -.45, .05], [LAST - 2, .1, .08]].map(([i, u, q]) => [Math.max(1, i), u, q] as const);

/** The running water: along the brook, down from the spring and over the front edge. */
function waterMesh(): Mesh {
  const pos: number[] = [], flow: number[] = [], fall: number[] = [], index: number[] = [], N = 6;
  const strip = (rows: { at: (u: number) => V3; v: number; fall: number; fade?: number }[]) => {
    const start = pos.length / 3;
    rows.forEach((row, j) => { for (const k of range(N + 1)) { const u = k / N * 2 - 1; pos.push(...row.at(u)); flow.push(u, row.v, row.fade ?? 1); fall.push(row.fall); if (j && k) { const n = start + j * (N + 1) + k; index.push(n - N - 2, n - N - 1, n, n - N - 2, n, n - 1); } } });
  };
  let v = 0;
  strip(CREEK.map(([x, z], i) => { if (i) v += Math.hypot(x - CREEK[i - 1][0], z - CREEK[i - 1][1]); const [nx, nz] = across(i), h = half(i) + .015; return { at: (u: number): V3 => [x + nx * u * h, WATER, z + nz * u * h], v, fall: 0 }; }));
  const [sx, sz] = CREEK[0], [ex, ez] = CREEK[LAST], [nx, nz] = across(LAST), h = half(LAST) + .015, dx = nz, dz = -nx, s = dx * ex + dz * ez > 0 ? 1 : -1;
  strip([[-.16, .37], [-.04, .36], [.03, .3], [.09, .16], [.16, WATER + .004]].map(([d, y], i) => ({ at: (u: number): V3 => [sx + u * (.12 + i * .02), y, sz + .1 + d], v: -.6 + i * .14, fall: i ? .8 : .3 })));
  strip(range(11).map(i => { const t = i / 10; return { at: (u: number): V3 => { const w = h * (1 - .28 * t), out = .34 * Math.sqrt(t) + .06 * t; return [ex + nx * u * w + dx * s * out, WATER - 2.5 * t ** 1.45, ez + nz * u * w + dz * s * out]; }, v: v + t * 2.7, fall: Math.min(1, t * 4), fade: 1 - Math.max(0, (t - .55) / .45) }; }));
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('flow', new Float32BufferAttribute(flow, 3)); g.setAttribute('fall', new Float32BufferAttribute(fall, 1)); g.setIndex(index); g.computeVertexNormals();
  const mesh = new Mesh(g, streamMaterial()); mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.name = 'farm-brook'; mesh.userData.own = true;
  return mesh;
}
let water: MeshStandardMaterial | null = null;
function streamMaterial() {
  if (water) return water;
  const m = water = new MeshStandardMaterial({ color: '#6fc3d2', transparent: true, opacity: .5, roughness: .2, metalness: 0, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = gpu.time; sh.uniforms.uSnow = snowOnGround;
    sh.vertexShader = 'attribute vec3 flow; attribute float fall; varying vec3 vFlow; varying float vFall;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFlow = flow; vFall = fall;');
    sh.fragmentShader = `uniform float uTime; uniform float uSnow; varying vec3 vFlow; varying float vFall;
      float bh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
      float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
    ` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float u = vFlow.x, v = vFlow.y, run = uTime * mix(.55, 2.3, vFall), meander = .35 * sin(v * 1.7 + uTime * .2);
        // long threads of light drawn out by the current, finer and whiter where it falls
        float thread = bn(vec2(u * mix(3.2, 7.0, vFall) + meander, (v - run) * mix(2.1, 1.5, vFall)));
        float fine = bn(vec2(u * 7.0 - meander, (v - run * 1.25) * 3.6));
        float glint = smoothstep(.66, .86, thread * .7 + fine * .4);
        float edge = smoothstep(.76, .98, abs(u) + .2 * bn(vec2(v * 5.0 - run * .6, uTime * .25)) - .06);
        float white = clamp(glint * mix(.5, .85, vFall) + edge * .55 + vFall * .3, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, .82, fine * .6), vec3(.94, .985, .98), white);
        diffuseColor.a = clamp(max(diffuseColor.a + vFall * .2, white * .92), 0.0, .95) * smoothstep(0.0, .5, vFlow.z);
        // snow: ice shelves from both banks, the middle keeps running
        float ice = smoothstep(.0, .08, abs(u) + .2 * bn(vec2(v * 3.0, 4.0)) - (1.25 - uSnow * .72)) * step(.12, uSnow) * (1.0 - vFall);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.87, .945, .98), ice * .92); diffuseColor.a = max(diffuseColor.a, ice * .85);
      }`);
  };
  return m;
}

/** How high the footbridge lifts whoever walks over it. */
export function bridgeLift(x: number, z: number) {
  const d = Math.abs(x - FOOTBRIDGE.x);
  return Math.abs(z - FOOTBRIDGE.z) < .36 && d < .56 ? .15 * Math.cos(d / .56 * Math.PI / 2) ** .7 : 0;
}
function footbridge(g: Geo, r: Rand) {
  const { x, z } = FOOTBRIDGE, L = .56, y = (t: number) => .02 + .12 * Math.sqrt(Math.max(0, 1 - t * t));
  for (const s of [-1, 1]) for (const k of range(4)) boulder(g, r, [x + s * (L - .03), .03, z + (k - 1.5) * .19], [.09, .08, .1], FIELD_STONE, 11);
  const n = 11;
  for (const k of range(n)) { const t = (k + .5) / n * 2 - 1, m = g.mark(); g.box(0, 0, 0, L * 2 / n - .012, .03, .62, r.choice([P.woodlight, '#c79461', P.woodmid])); const a = Math.atan2(y(t + .1) - y(t - .1), .2 * L); g.transformSince(m, ([px, py, pz]) => [x + t * L + px * Math.cos(a) - py * Math.sin(a), y(t) + px * Math.sin(a) + py * Math.cos(a), z + pz]); }
  for (const s of [-1, 1]) {
    const q = z + s * .29, top = (t: number): V3 => [x + t * L, y(t) + .27, q], foot = (t: number): V3 => [x + t * L, y(t) - .035, q];
    for (const k of range(8)) { const a = k / 4 - 1, b = (k + 1) / 4 - 1; g.cyl(foot(a), foot(b), .03, P.wood, 5); g.cyl(top(a), top(b), .021, P.woodlight, 5); }
    for (const t of [-1, -.5, 0, .5, 1]) { const f = foot(t), h = top(t); g.cyl([f[0], f[1] - .03, f[2]], [h[0], h[1] + (Math.abs(t) === 1 ? .05 : 0), h[2]], Math.abs(t) === 1 ? .03 : .018, P.wood, 6); if (Math.abs(t) === 1) g.ell(h[0], h[1] + .07, h[2], .036, .036, .036, P.woodlight, 6, 4); }
  }
}
function hayRoll(g: Geo, x: number, z: number, q: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), w = q * .72, end = (d: number): V3 => [x + c * d, q, z + s * d];
  g.cyl(end(-w), end(w), q, '#e0bd5c', 14); for (const d of [-.45, .1, .55]) g.cyl(end(w * d - .012), end(w * d + .012), q * 1.012, '#c79d43', 14);
  for (const e of [-1, 1]) for (const [k, tone] of ['#edd07a', '#d3ab4c', '#efd685', '#cfa648'].entries()) g.cyl(end(e * (w - .002)), end(e * (w + .006 + k * .004)), q * (.94 - k * .23), tone, 14);
}

/** Everything on the ground for the buildings standing so far. `taken` keeps the players' own things clear. */
export function farmGrounds(level: number, taken: (x: number, z: number, radius: number) => boolean) {
  const g = new Geo(), r = new Rand(907), standing = FARM_BUILDINGS.filter(b => level >= b.level);
  banks(g, r); footbridge(g, r);
  const walk: PavingStone[] = [], lay = (points: [number, number][], w = .25) => layPath(walk, r, points.map(([x, z]) => ({ x, z })), w, (x, z) => creekDistance(x, z) < .46);
  lay([[-4.05, 1.2], [-3.3, .98], [-2.4, .72], [-1.6, .42], [-1.05, .3]]);
  lay([[-.2, .3], [.05, -.05], [.55, -.33], [1.4, -.37], [2.3, -.37], [3.2, -.37], [4.05, -.43]]);
  lay([[2.35, -.55], [2.35, -.95]], .2);
  if (level >= 3) lay([[-1.2, .15], [-1.2, -.4], [-1.2, -1.15]], .27);
  paveStones(g, r, walk);
  const paved = (x: number, z: number, q: number) => walk.some(s => Math.hypot(s.x - x, s.z - z) < s.r + q * .8);
  const free = (x: number, z: number, q: number) => !taken(x, z, q) && !paved(x, z, q) && creekDistance(x, z) > .5 + q * .6
    && Math.hypot(x + 4.15, z - 1.2) > .72 + q && !nearGardenDock(x, z, .72 + q)
    && !FARM_BUILDINGS.some(b => Math.abs(x - b.x) < b.hx + q + .04 && Math.abs(z - b.z) < b.hz + q + .04);
  rimBorder(g, farmOutline, free, 41, { inset: .62, scale: .72 });
  // rails along the open rim, broken at the bridges and the fall
  for (const [from, to] of [[1.86, 2.68], [.2, 1.42], [-2.95, -2.35]]) {
    let line: [number, number][] = [];
    for (const p of [...rimLine(farmOutline, .27, from, to), null]) { if (p && !taken(p[0], p[1], .12) && creekDistance(...p) > .5) line.push(p); else { if (line.length > 1) railFence(g, r, line); line = []; } }
  }
  for (const [x, z, h, yaw] of [[3.35, 1.0, .95, .5], [3.5, 1.35, .8, .7], [3.3, 1.7, 1.02, .4], [3.45, 2.1, .85, .6], [-3.25, -1.75, 1.0, -.2], [-3.35, -1.35, .85, .1], [-3.2, -2.15, .92, .2]] as const) if (free(x, z, .08)) sunflower(g, r, x, z, h, yaw);
  for (const [x, z, q, yaw] of [[-3.2, -.72, .25, .5], [-3.42, -.2, .22, -.3]] as const) if (!taken(x, z, .3)) hayRoll(g, x, z, q, yaw);
  // low planting settles each building into the lawn
  for (const [id, x, z, color] of [['coop', 3.35, -.72, '#ffcf4d'], ['pen', .2, 3.2, '#ee93b8'], ['pen', 1.5, 3.25, '#fff6ec'], ['pen', 2.7, 3.05, '#a886e6'], ['barn', -2.75, -1.12, '#f4869f'], ['barn', .22, -1.12, '#fff6ec']] as const) if (standing.some(b => b.id === id) && !taken(x, z, .25)) footing(g, r, x, z, .72, color);
  return { detail: g, water: waterMesh() };
}
