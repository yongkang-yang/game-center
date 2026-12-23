// What the pond is made of: a sandy shelf falling away to a deep bed with moving light on it, clear water that lifts
// toward the sky at a low angle, a turf bank with wet gravel at its foot, and the plants of a pond's edge.
import { BackSide, BufferGeometry, Color, DoubleSide, EqualStencilFunc, AlwaysDepth, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { pondPoint, type PondShape } from '../home-expansion';
import { Geo, P, Rand, range, type V3 } from './artisan';
import { frostOnGround, gpu, snowOnGround } from './grass';
import { boulder, FIELD_STONE, grassTuft, mixHex } from './island-mesh';
import { BED, FOLIAGE, flowerClump, plantingSeason } from './planting';
import { GRASS_BY_SEASON, type Ramp } from './scenery';
import { surface } from './surface';
import { limb } from './wood';

const TAU = Math.PI * 2;
export type ToWater = (x: number, z: number) => { x: number; z: number };

/** Depth of the bed below the opening, by share of the radius: a shallow shelf, a slope, then the deep middle. */
const BED_PROFILE: [number, number][] = [[1, 0], [.95, .16], [.86, .3], [.77, .38], [.66, .58], [.55, .82], [.42, .95], [.26, 1], [0, .97]];
export function bedDepth(t: number) {
  for (let i = 1; i < BED_PROFILE.length; i++) {
    const [a, da] = BED_PROFILE[i - 1], [b, db] = BED_PROFILE[i];
    if (t >= b) return da + (db - da) * (a - t) / (a - b);
  }
  return 1;
}

/** Slow nets of sunlight, shared by the bed and the surface. */
const CAUSTIC = `
  float pondNet(vec2 p, float t) {
    vec2 i = p; float c = 1.0;
    for (int n = 0; n < 3; n++) {
      float s = t * (1.0 - 1.6 / float(n + 2));
      i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + s) * 200.0), p.y / (cos(i.y + s) * 200.0)));
    }
    return pow(abs(1.18 - pow(c / 3.0, 1.35)), 7.0);
  }`;
const worldVarying = (vertex: string) => 'varying vec3 vPondW;\n' + vertex.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPondW = (modelMatrix * vec4(transformed, 1.0)).xyz;');

/** The water stands lower in winter and leaves a belt of the bed dry. */
export const pondLevel = () => plantingSeason() === 'winter' ? -.185 : .17;
/** The sloping bed as rings of points, bank first; shared by the basin and by the winter waterline. */
function contours(to: ToWater, top: number, bottom: number, steps: number) {
  // the deeper contours round off the bays of the bank, so the slope has no hard folds
  const reach = range(steps).map(k => { const p = to(Math.cos(k / steps * TAU), Math.sin(k / steps * TAU)); return Math.hypot(p.x, p.z); });
  const soft = reach.map((own, k) => { let sum = 0, all = 0; for (let j = -Math.round(steps * .12); j <= steps * .12; j++) { const w = Math.cos(j / (steps * .12) * 1.4) + .02; sum += Math.log(reach[(k + j + steps) % steps]) * w; all += w; } return Math.min(own * 1.25, Math.exp(sum / all)); });
  const bed = (k: number, q: number) => { const i = k % steps, a = i / steps * TAU, own = reach[i] * q, w = Math.max(0, Math.min(1, (q - .72) / .28)), d = Math.min(own * w + soft[i] * q * (1 - w), reach[i] * (.55 + .45 * q)); return { x: Math.cos(a) * d, z: Math.sin(a) * d }; };
  return BED_PROFILE.map(([t], i) => range(steps + 1).map(k => {
    const a = k / steps * TAU, wave = t > .3 && t < .98 ? .035 * Math.sin(a * 3 + i) + .025 * Math.sin(a * 7 + i * 2) : 0, q = t + wave * .6;
    const p = bed(k, q), d = Math.min(1, BED_PROFILE[i][1] + (i && t ? .03 * Math.sin(a * 5 + i * 1.7) * Math.min(1, t * 2) : 0));
    return { x: p.x, y: top - Math.max(0, d) * (top - bottom), z: p.z, a, t, d };
  }));
}
/** Where the bed comes out of the water, from the middle at angle `a` (pond-local metres). */
export function waterline(to: ToWater, top: number, bottom: number, water: number, steps = 84) {
  const rings = contours(to, top, bottom, steps), reach = range(steps).map(k => {
    const i = Math.max(1, rings.findIndex(ring => ring[k].y <= water)), p = rings[i - 1][k], q = rings[i][k], u = Math.max(0, Math.min(1, (p.y - water) / (p.y - q.y || 1)));
    return Math.hypot(p.x + (q.x - p.x) * u, p.z + (q.z - p.z) * u);
  });
  // the basins reach far out from a centre near their north bank, so round the line off where the reach changes fast
  const near = (k: number, j: number) => Math.min(reach[(k + j + steps) % steps], reach[k] * 1.3), full = reach.map((_, k) => Math.max(near(k, -1), reach[k], near(k, 1)));
  const eased = full.map((_, k) => Math.exp([-3, -2, -1, 0, 1, 2, 3].reduce((sum, j) => sum + Math.log(full[(k + j + steps) % steps]) * (4 - Math.abs(j)), 0) / 16));
  return (a: number) => { const at = ((a / TAU % 1 + 1) % 1) * steps, k = Math.floor(at), f = at - k; return eased[k % steps] * (1 - f) + eased[(k + 1) % steps] * f; };
}

/** The inside of the basin, drawn through the opening the lid cuts. */
export function pondBasin(to: ToWater, top: number, bottom: number, steps: number): Mesh {
  const pos: number[] = [], col: number[] = [], index: number[] = [], c = new Color(), winter = plantingSeason() === 'winter';
  const tones: [number, Color][] = (winter ? [[0, '#c9b489'], [.17, '#bba377'], [.32, '#a8966c'], [.42, '#8fa391'], [.62, '#5f9298'], [.85, '#437c8b'], [1, '#386f80']]
    : [[0, '#d9c79a'], [.17, '#e3d6ac'], [.32, '#b9d8b8'], [.42, '#85cdc0'], [.62, '#4aaeb6'], [.85, '#2c869f'], [1, '#246f8d']]).map(([d, tone]) => [d as number, new Color(tone as string)]);
  for (const [i, ring] of contours(to, top, bottom, steps).entries()) for (const [k, { x, y, z, a, t, d }] of ring.entries()) {
    pos.push(x, y, z);
    const j = Math.max(1, tones.findIndex(([at]) => at >= d)), [d0, c0] = tones[j - 1], [d1, c1] = tones[j];
    c.lerpColors(c0, c1, Math.max(0, Math.min(1, (d - d0) / (d1 - d0)))).multiplyScalar(1 + .035 * Math.sin(a * 11 + i * 3) * Math.min(1, t * 1.5)); col.push(c.r, c.g, c.b);
    if (i && k) { const n = i * (steps + 1) + k; index.push(n - steps - 2, n, n - 1, n - steps - 2, n - steps - 1, n); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: .92, side: g.getAttribute('normal').getY(steps * 4) > 0 ? undefined : BackSide, depthFunc: AlwaysDepth, stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = gpu.time; sh.uniforms.uDay = gpu.day; sh.uniforms.uSnow = snowOnGround; sh.uniforms.uLevel = { value: pondLevel() };
    sh.vertexShader = worldVarying(sh.vertexShader);
    sh.fragmentShader = `uniform float uTime, uDay, uSnow, uLevel; varying vec3 vPondW;${CAUSTIC}\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float net = clamp(pondNet(vPondW.xz * 2.1 + 40.0, uTime * .42), 0.0, 1.0);
      diffuseColor.rgb *= 1.0 + net * .5 * uDay * smoothstep(-.62, -.05, vPondW.y - .06) * (1.0 - smoothstep(-.02, .01, vPondW.y - uLevel));
      // the dry belt: wet mud by the water, with the lines the falling water left, and paler silt above
      float dry = vPondW.y - uLevel, grit = .5 + .5 * sin(vPondW.x * 23.0 + 3.0 * sin(vPondW.z * 17.0)) * sin(vPondW.z * 29.0 + 2.0 * sin(vPondW.x * 13.0));
      float bare = smoothstep(-.012, .004, dry);
      diffuseColor.rgb *= 1.0 - bare * (.42 * (1.0 - smoothstep(.0, .075, dry + grit * .02)) + .16 * smoothstep(.55, .95, sin(dry * 95.0 + grit * 1.4)) + .07 * grit);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .95), smoothstep(.03, .07, dry + grit * .03) * smoothstep(.3, .55, uSnow));`);
  };
  const mesh = new Mesh(g, m); mesh.receiveShadow = true;
  return mesh;
}

/** The surface: `shore` runs from 1 at the edge to 0 about half a metre out. */
export function pondSurface(to: ToWater, steps: number, edge?: (a: number) => number): BufferGeometry {
  const pos: number[] = [], shore: number[] = [], index: number[] = [], rings = [1, .97, .93, .87, .78, .6, .3, 0];
  for (const [i, t] of rings.entries()) for (const k of range(steps + 1)) {
    const a = k / steps * TAU, e = to(Math.cos(a), Math.sin(a)); let p = to(Math.cos(a) * t, Math.sin(a) * t);
    if (edge) { const q = Math.min(edge(a), Math.hypot(e.x, e.z) * .985); e.x = Math.cos(a) * q; e.z = Math.sin(a) * q; p = { x: e.x * t, z: e.z * t }; }
    pos.push(p.x, 0, p.z); shore.push(Math.max(0, 1 - Math.hypot(e.x - p.x, e.z - p.z) / .55));
    if (i && k) { const n = i * (steps + 1) + k; index.push(n - steps - 2, n - 1, n, n - steps - 2, n, n - steps - 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('shore', new Float32BufferAttribute(shore, 1)); g.setIndex(index); g.computeVertexNormals();
  if (g.getAttribute('normal').getY(steps * 3) < 0) { for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]; g.setIndex(index); g.computeVertexNormals(); }
  return g;
}
export function pondWaterMaterial(color: string): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, transparent: true, opacity: .24, roughness: .16, metalness: .05, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = gpu.time; sh.uniforms.uDay = gpu.day; sh.uniforms.uSnow = snowOnGround; sh.uniforms.uFrost = frostOnGround; sh.uniforms.uSkyTone = surface.sky;
    sh.vertexShader = 'attribute float shore; varying float vShore;\n' + worldVarying(sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\n vShore = shore;');
    sh.fragmentShader = `uniform float uTime; uniform float uDay; uniform float uSnow; uniform float uFrost; uniform vec3 uSkyTone; varying vec3 vPondW; varying float vShore;${CAUSTIC}\n` + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec2 q = vPondW.xz;
        vec2 slope = vec2(cos(q.x * 5.1 + q.y * 2.3 + uTime * 1.1) + .6 * cos(q.x * 9.7 - q.y * 6.1 - uTime * 1.6), cos(q.y * 5.6 - q.x * 2.9 - uTime * .9) + .6 * cos(q.y * 8.9 + q.x * 7.3 + uTime * 1.4));
        normal = normalize(normal + (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz * .035);
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 eye = normalize(cameraPosition - vPondW);
        float low = pow(1.0 - clamp(eye.y, 0.0, 1.0), 2.2), wob = .5 + .5 * sin(vPondW.x * 7.0 + 1.7 * sin(vPondW.z * 4.0 + uTime * .5) + uTime * .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSkyTone, low * .62);
        diffuseColor.a = clamp(diffuseColor.a + low * .42, 0.0, .9);
        // the water laps the bank in two thin, uneven lines
        float lap = vShore + .035 * wob, breathe = .03 * sin(uTime * .8 + vPondW.x * 1.3 + vPondW.z);
        float foam = smoothstep(.93 + breathe, .985 + breathe, lap) * .75 + smoothstep(.05, .0, abs(lap - .80 - breathe * 2.0)) * .22 * wob;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .98, .97), foam);
        diffuseColor.a = max(diffuseColor.a, foam * .8);
        totalEmissiveRadiance += vec3(.9, .97, 1.0) * clamp(pondNet(vPondW.xz * 1.5 + 11.0, uTime * .33), 0.0, 1.0) * .07 * uDay;
        // in snow, and on a freezing morning, a pale shelf of ice reaches out from the bank
        float cold = max(uSnow, uFrost * .8), ice = smoothstep(.0, .06, vShore + .12 * wob - (1.12 - cold * .62)) * step(.12, cold);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .94, .98), ice * .9);
        diffuseColor.a = max(diffuseColor.a, ice * .78);
      }`);
  };
  return m;
}

/** Breath of the water on a freezing morning: soft banks of vapour that drift and thin out towards the edge. */
export function pondMist(surfaceShape: BufferGeometry): Mesh {
  const m = new MeshBasicMaterial({ color: '#f1f4f6', transparent: true, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = gpu.time; sh.uniforms.uDay = gpu.day; sh.uniforms.uFrost = frostOnGround;
    sh.vertexShader = 'attribute float shore; varying float vShore;\n' + worldVarying(sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\n vShore = shore;');
    sh.fragmentShader = `uniform float uTime, uDay, uFrost; varying vec3 vPondW; varying float vShore;\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vPondW.xz * 1.5 + vec2(uTime * .06, uTime * .035) + vPondW.y * 9.0;
      float puff = .5 + .25 * sin(q.x * 2.1 + 1.4 * sin(q.y * 1.7 + uTime * .11)) + .25 * sin(q.y * 2.7 + 1.6 * sin(q.x * 1.3 - uTime * .09));
      diffuseColor.rgb *= .5 + .5 * uDay;
      diffuseColor.a = smoothstep(.22, .85, puff) * (1.0 - smoothstep(.1, .95, vShore)) * uFrost * .5;`);
  };
  const mist = new Mesh(surfaceShape, m); mist.name = 'pond-mist'; mist.renderOrder = 3.5; mist.raycast = () => {};
  return mist;
}

const WARM_STONE: Ramp = ['#7f7667', '#9a907c', '#b5a98f', '#cabfa2', '#dbd2b8'], MOSSY: Ramp = ['#6f7560', '#8a8e74', '#a3a585', '#a9b277', '#b7c284'];
const pondStone = (r: Rand) => r.choice([FIELD_STONE, WARM_STONE, WARM_STONE, MOSSY]);
/** A big stone with one or two small ones leaning on it. */
export function stoneGroup(g: Geo, r: Rand, x: number, y: number, z: number, size: number) {
  boulder(g, r, [x, y, z], [size, size * r.uniform(.55, .8), size * r.uniform(.78, 1)], pondStone(r), size > .24 ? 16 : 11);
  for (const k of range(size > .2 ? 2 : 1)) { const a = r.uniform(0, TAU), s = size * r.uniform(.32, .5); boulder(g, r, [x + Math.cos(a) * (size + s * .5), y - size * .22, z + Math.sin(a) * (size * .9 + s * .5)], [s, s * .7, s * .9], pondStone(r), 9 + k); }
}

/** Turf rolling over a pebbly wet foot into the water, all the way round. */
export function pondBank(g: Geo, shape: PondShape, water: number, seed = 341) {
  const r = new Rand(seed), n = shape === 1 ? 44 : 84, big = shape === 2 || shape === 3, wide = big ? 1 : .8;
  const [grass, light, shade] = GRASS_BY_SEASON[plantingSeason()];
  const wob = (a: number) => .05 * Math.sin(a * 5 + 1) + .035 * Math.sin(a * 9);
  const rows: [number, number][] = [[.36, .006], [.18, .10], [.06, .215], [-.02, .205], [-.075, water + .005], [-.12, water - .14]];
  const tones = [[grass, grass, mixHex(grass, shade, .5)], [grass, mixHex(grass, light, .6)], ['#a8875c', '#b5946a', '#9b7c55'], ['#8f7250', '#a08259'], ['#d2bd8a', '#dcc998']];
  const at = (k: number, i: number): V3 => {
    const a = k / n * TAU, [m, y] = rows[i], p = pondPoint(shape, a, (m + (i > 0 ? wob(a) : 0)) * wide);
    return [p.x, i && i < 4 ? y + .02 * Math.sin(k * 2.3 + i) : y, p.z];
  };
  for (const k of range(n)) for (let i = 0; i + 1 < rows.length; i++) g.quad(at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1), r.choice(tones[i]));
  // loose gravel at the water's edge
  for (const _ of range(n)) { const a = r.uniform(0, TAU), p = pondPoint(shape, a, (r.uniform(-.2, -.03) + wob(a)) * wide), s = r.uniform(.022, .05); g.ell(p.x, water + r.uniform(-.01, .05), p.z, s, s * .7, s * .9, r.choice(['#cfc4a6', '#a99f8b', '#8f938a', '#dcd3bb']), 5, 3); }
  return (a: number, m: number) => pondPoint(shape, a, m + wob(a));
}

/** A curved blade from the ground: narrowing panels and a rounded tip, lit as one soft strap. */
export function blade(g: Geo, base: V3, tip: V3, bow: V3, width: number, tone: string, dark: string) {
  const at = (t: number): V3 => [0, 1, 2].map(i => (1 - t) ** 2 * base[i] + 2 * t * (1 - t) * bow[i] + t * t * tip[i]) as V3;
  const dx = tip[0] - base[0], dz = tip[2] - base[2], len = Math.hypot(dx, dz) || 1, s = [-dz / len, dx / len], w = [width, width, width * .78], n: V3 = [dx / len * .5, 1, dz / len * .5];
  const edge = (t: number, q: number, side: number): V3 => { const p = at(t); return [p[0] + s[0] * q * side, p[1], p[2] + s[1] * q * side]; };
  for (const k of range(2)) g.softPoly([edge(k * .38, w[k], -1), edge(k * .38, w[k], 1), edge((k + 1) * .38, w[k + 1], 1), edge((k + 1) * .38, w[k + 1], -1)], k ? tone : dark, n);
  g.softPoly([edge(.76, w[2], -1), edge(.76, w[2], 1), edge(.94, width * .42, 1), at(1), edge(.94, width * .42, -1)], tone, n);
}
const reedTones = { spring: ['#7fa84a', '#5f8c3c'], summer: ['#6d9a42', '#4f7d38'], autumn: ['#b9a04c', '#8f8440'], winter: ['#b7a878', '#94865f'] } as const;
/** A stand of cattails: arching leaves with a few brown heads above them. */
export function cattails(g: Geo, r: Rand, x: number, z: number, foot: number, water: number, n = 5) {
  const [light, dark] = reedTones[plantingSeason()];
  for (const i of range(n)) {
    const a = r.uniform(0, TAU), q = r.uniform(.01, .13), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q, h = r.uniform(.42, .72);
    for (const k of range(2)) { const b = a + k * 2.6 + r.uniform(-.5, .5), reach = r.uniform(.1, .26), top = water + h * r.uniform(.55, .9); blade(g, [px, foot, pz], [px + Math.cos(b) * reach, top, pz + Math.sin(b) * reach], [px + Math.cos(b) * reach * .1, top * .85, pz + Math.sin(b) * reach * .1], .017, light, dark); }
    if (i % 2 && n > 3) continue;
    const lean = r.uniform(-.05, .05), tx = px + lean, ty = water + h;
    g.cyl([px, foot, pz], [tx, ty, pz + lean], .009, dark, 4); g.cyl([tx, ty - .02, pz + lean], [tx, ty + .1, pz + lean], .026, '#7b4a28', 6); g.cone(tx, ty + .1, pz + lean, .007, .06, '#c9b27a', 4);
  }
}
/** Flag irises: a fan of sword leaves with a few drooping-petalled flowers. */
export function iris(g: Geo, r: Rand, x: number, y: number, z: number, tone: string, s = 1) {
  const season = plantingSeason(), [light, dark] = reedTones[season];
  for (const k of range(7)) { const a = k * 2.4 + r.uniform(-.3, .3), h = r.uniform(.2, .36) * s, q = r.uniform(.04, .12) * s; blade(g, [x + Math.cos(a) * .02, y - .02, z + Math.sin(a) * .02], [x + Math.cos(a) * q, y + h, z + Math.sin(a) * q], [x + Math.cos(a) * q * .3, y + h * .7, z + Math.sin(a) * q * .3], .019 * s, light, dark); }
  if (season === 'winter' || season === 'autumn') return;
  for (const k of range(3)) {
    const a = k * 2.1 + r.uniform(-.4, .4), px = x + Math.cos(a) * .06 * s, pz = z + Math.sin(a) * .06 * s, h = y + r.uniform(.3, .42) * s, w = .058 * s;
    g.cyl([x, y, z], [px, h, pz], .008, dark, 4);
    for (const j of range(3)) {
      const b = a + j * TAU / 3, c = Math.cos(b), d = Math.sin(b), at = (u: number, v: number, up: number): V3 => [px + c * u - d * v, h + up, pz + d * u + c * v];
      g.quad(at(0, 0, .01), at(w * .75, w * .42, .012), at(w * 1.25, 0, -.045 * s), at(w * .75, -w * .42, .012), tone); g.tri(at(w * .1, w * .16, .012), at(w * .1, -w * .16, .012), at(w * .8, 0, .014), P.gold);
      const e = b + TAU / 6, u = Math.cos(e), v = Math.sin(e); g.quad([px, h, pz], [px + u * w * .4 - v * w * .3, h + .05 * s, pz + v * w * .4 + u * w * .3], [px + u * w * .16, h + .1 * s, pz + v * w * .16], [px + u * w * .4 + v * w * .3, h + .05 * s, pz + v * w * .4 - u * w * .3], mixHex(tone, '#ffffff', .28));
    }
  }
}

/** One lily pad: a notched disc with pale veins and a lifted, darker rim. */
function lilyPad(g: Geo, r: Rand, x: number, y: number, z: number, s: number) {
  const season = plantingSeason(), base = season === 'winter' ? r.choice(['#8b7440', '#7d7c46', '#a07a45']) : r.random() < .1 || season === 'autumn' && r.random() < .5 ? '#8d9a48' : r.choice(['#5f9a4a', '#6ea853', '#558f47']), n = 14, turn = r.uniform(0, TAU), gap = .34;
  const pt = (k: number, q: number, up: number): V3 => { const a = turn + gap + (TAU - gap * 2) * k / n; return [x + Math.cos(a) * s * q, y + up, z + Math.sin(a) * s * q * .96]; };
  for (const k of range(n)) {
    const tone = k % 2 ? base : mixHex(base, season === 'winter' ? '#c9a868' : '#c8dc82', .22);
    g.tri([x, y, z], pt(k + 1, .82, .004), pt(k, .82, .004), tone);
    g.quad(pt(k, .82, .004), pt(k + 1, .82, .004), pt(k + 1, 1, .018 + (k + 1) % 3 * .006), pt(k, 1, .018 + k % 3 * .006), mixHex(base, season === 'winter' ? '#5a4026' : '#2f5f35', season === 'winter' ? .4 : .2));
  }
}
/** An open water lily: three rings of pointed petals round a gold heart. */
function waterLily(g: Geo, r: Rand, x: number, y: number, z: number, s: number, tone: string) {
  const turn = r.uniform(0, TAU);
  for (const [ring, n, reach, rise] of [[0, 9, 1, .34], [1, 7, .74, .62], [2, 5, .44, .8]] as const) for (const k of range(n)) {
    const a = turn + ring * .4 + k * TAU / n, c = Math.cos(a), d = Math.sin(a), at = (u: number, v: number, up: number): V3 => [x + (c * u - d * v) * s, y + up * s, z + (d * u + c * v) * s];
    g.quad(at(.06, 0, .05), at(reach * .55, .2 * (1 - ring * .18), rise * .4), at(reach, 0, rise), at(reach * .55, -.2 * (1 - ring * .18), rise * .4), mixHex(tone, '#ffffff', [.12, .4, .66][ring]));
  }
  g.ell(x, y + .3 * s, z, .16 * s, .13 * s, .16 * s, P.gold, 7, 4);
}
/** What a lotus leaves standing: stems that have bent over, a crumpled leaf hanging from some, a seed head on others. */
export function lotusRemains(g: Geo, r: Rand, x: number, z: number, water: number, n: number, ok: (x: number, z: number) => boolean) {
  for (let k = 0, tries = 0; k < n && tries < 40; tries++) {
    const a = r.uniform(0, TAU), q = r.uniform(.05, .42), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (!ok(px, pz)) continue;
    const h = r.uniform(.2, .44), b = r.uniform(0, TAU), c = Math.cos(b), d = Math.sin(b), stem = r.choice(['#7d6238', '#8d7042', '#6b5533']), out = r.uniform(.07, .15), pod = k % 3 === 1;
    const line: V3[] = [[px, water - .16, pz], [px + c * .015, water + h * .55, pz + d * .015], [px + c * out * .45, water + h, pz + d * out * .45], [px + c * out, water + h * (pod ? .97 : .74), pz + d * out]];
    limb(g, r, line, .0085, .006, [stem, stem, stem], 4, 0, 3);
    const [ex, ey, ez] = line[3]; k++;
    if (pod) { g.cyl([ex, ey - .012, ez], [ex + c * .012, ey - .066, ez + d * .012], .012, '#6f5433', 8, .036); g.ell(ex + c * .013, ey - .068, ez + d * .013, .035, .008, .035, '#8c6c43', 8, 3); continue; }
    // the leaf folds down round its stalk like a closed umbrella
    const size = r.uniform(.075, .12), tone = r.choice(['#8f6b3d', '#a57f49', '#7c6040', '#8a7a48']), m = 9, turn = r.uniform(0, TAU);
    const pt = (i: number, u: number): V3 => { const w = turn + i / m * TAU, pleat = i % 2 ? 1 : .68, fall = i % 3 ? 1 : .8; return [ex + Math.cos(w) * size * u * pleat * .72, ey - size * u * u * 1.15 * fall, ez + Math.sin(w) * size * u * pleat * .72]; };
    for (const i of range(m)) { g.soft([ex, ey + .004, ez], pt(i + 1, .55), pt(i, .55), mixHex(tone, '#d2ab6c', .25), [0, 1, 0]); const lit = i % 2 ? tone : mixHex(tone, '#4f3a22', .3), w = turn + (i + .5) / m * TAU, n: V3 = [Math.cos(w) * .8, .6, Math.sin(w) * .8]; g.soft(pt(i, .55), pt(i + 1, .55), pt(i + 1, 1), lit, n); g.soft(pt(i, .55), pt(i + 1, 1), pt(i, 1), lit, n); }
  }
}
/** Rafts of pads, larger outside and smaller at their edge, in flower in summer, with a bud or two in spring. */
export function lilyRaft(g: Geo, r: Rand, x: number, z: number, water: number, n: number, ok: (x: number, z: number) => boolean, tone: string) {
  const placed: [number, number, number][] = [], season = plantingSeason();
  if (season === 'winter') { lotusRemains(g, r, x, z, water, n, ok); n = 2; }
  for (let tries = 0; placed.length < n && tries < 60; tries++) {
    const a = r.uniform(0, TAU), s = placed.length ? r.uniform(.075, .16) : .18, q = placed.length ? r.uniform(.2, .2 + n * .055) : 0, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
    if (!ok(px, pz) || placed.some(p => Math.hypot(p[0] - px, p[1] - pz) < p[2] + s * .82)) continue;
    placed.push([px, pz, s]); lilyPad(g, r, px, water + .006, pz, s);
  }
  if (season === 'winter' || season === 'autumn' || !placed.length) return;
  const [px, pz, s] = placed[0]; if (season === 'summer') waterLily(g, r, px + s * .2, water + .02, pz, .125, tone);
  if (placed.length > 4) { const [bx, bz] = placed[3]; g.cyl([bx, water, bz], [bx, water + .1, bz], .008, '#6d9a42', 4); g.ell(bx, water + .13, bz, .026, .045, .026, tone, 6, 4); }
}

/** Clumps for the bank: grass, irises and low flowers, thicker in some reaches than in others. */
export function bankPlanting(g: Geo, r: Rand, at: (a: number, m: number) => { x: number; z: number }, y: number, clear: (a: number) => boolean, n: number) {
  const season = plantingSeason();
  for (const k of range(n)) {
    const a = k / n * TAU + r.uniform(-.08, .08); if (!clear(a)) continue;
    const lush = .5 + .5 * Math.sin(a * 3 + .6), p = at(a, r.uniform(.02, .16));
    if (lush < .3) { grassTuft(g, r, [p.x, y - .04, p.z], .13, FOLIAGE[season]); continue; }
    if (k % 5 === 1) iris(g, r, p.x, y - .03, p.z, r.choice(['#8d78d6', '#f2c744', '#7f96e6']));
    else if (k % 5 === 3) flowerClump(g, r, p.x, p.z, y - .04, r.uniform(.62, .85), r.choice(BED[season]), r.choice(['star', 'daisy', 'cup'] as const));
    else grassTuft(g, r, [p.x, y - .04, p.z], r.uniform(.12, .22), FOLIAGE[season]);
  }
}

/** The bed: rounded stones gathered in drifts, a little gravel, and ribbons of waterweed. Drawn through the opening. */
export function pondBed(to: ToWater, open: (t: number) => number, top: number, bottom: number, big: boolean): Geo {
  const g = new Geo(), r = new Rand(419), y = (d: number) => top - bedDepth(d) * (top - bottom), ramps: Ramp[] = [['#5f8587', '#7da09d', '#9dbab0', '#b6cbbb', '#cbd8c4'], ['#7b7f70', '#989a85', '#b4b299', '#cac6aa', '#dcd7bc'], ['#4f747c', '#688d93', '#84a7a8', '#9dbbb7', '#b4cbc3']];
  for (const _ of range(big ? 9 : 5)) {
    const a = open(r.random()), d = r.uniform(.3, .84), c = to(Math.cos(a) * d, Math.sin(a) * d);
    for (const k of range(4)) { const s = (k ? r.uniform(.045, .11) : r.uniform(.13, .22)) * (big ? 1 : .72), b = r.uniform(0, TAU), q = k ? .2 + .05 * k : 0; boulder(g, r, [c.x + Math.cos(b) * q, y(d) + s * .22, c.z + Math.sin(b) * q], [s, s * .6, s * .86], r.choice(ramps), k ? 9 : 14); }
  }
  for (const _ of range(big ? 34 : 14)) { const a = r.uniform(0, TAU), d = r.uniform(.62, .95), p = to(Math.cos(a) * d, Math.sin(a) * d), s = r.uniform(.022, .045); g.ell(p.x, y(d) + s * .08, p.z, s, s * .4, s * .9, r.choice(['#d8cda8', '#b7b795', '#a7b7a2', '#c7a98a']), 5, 3); }
  for (const _ of range(big ? 11 : 5)) {
    const a = open(r.random()), d = r.uniform(.35, .72), c = to(Math.cos(a) * d, Math.sin(a) * d), base = y(d) - .01;
    for (const k of range(6)) { const b = k * 1.05 + r.uniform(-.3, .3), h = r.uniform(.16, .38), q = r.uniform(.05, .14); blade(g, [c.x + Math.cos(b) * .03, base, c.z + Math.sin(b) * .03], [c.x + Math.cos(b) * q, base + h, c.z + Math.sin(b) * q], [c.x + Math.cos(b + .8) * q * .9, base + h * .5, c.z + Math.sin(b + .8) * q * .9], .016, plantingSeason() === 'winter' ? r.choice(['#6f8a5e', '#7d8453']) : r.choice(['#5fa673', '#4f9169']), plantingSeason() === 'winter' ? '#4d6348' : '#357457'); }
  }
  return g;
}
