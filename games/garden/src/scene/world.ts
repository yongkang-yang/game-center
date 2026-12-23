import { islandPlacementSurface, lighthouseGrassRadius, placementElevation, placementIslandAt, placementIslands } from '../island-placement';
import { ManorLandscape } from './manor-landscape';
import { manorLv3Frame } from './manor-camera';
import { TropicalIslandScene } from './tropical-island-scene';
import { ManorAmenities } from './manor-amenities';
import { SecondaryCottage } from './secondary-cottage';
import { secondaryCottageVisible } from '../secondary-cottage';
import { cottageCanWiden, cottageShift } from '../layout';
import { GARDEN_Z, PITCH, plotPlace } from '../plot-layout';
import { gardenIslet } from './garden-islet';
import { flowerDrift, leafyBush, paveStones, setPlantingSeason, type PavingStone } from './planting';
import { HOME_MODEL_SLOTS } from '../home-model-slots';
import { seedBird } from './seed-bird';
import { AirportScene } from './airport-scene';
import type { IslandPoint } from '../islands';
import type { QuestMark } from '../mysteries';
import { questObjectModel } from './decor-quest';
import { RailwayScene } from './railway-scene';
import { homeTerrainLevel, homePondLevel, homePondShape, homeDone, homeLv3Complete, inPond, pondCenter, pondPoint, type PondShape } from '../home-expansion';
import { projectOf, shownIslands } from '../expansion';
import { LighthouseScene } from './lighthouse-scene';
import { IndustryScene } from './industry-scene';
import { SnowIslandScene } from './snow-island-scene';
import { VolcanoIslandScene } from './volcano-island-scene';
import { ResourceIslandScene } from './resource-island-scene';
// The floating island: terrain, cottage, fence, lanterns, tree, sea, distant islets, sky and the
// time-of-day lighting. Plants and signs are added by the caller through plot anchors.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, Object3D, MeshStandardMaterial, MeshBasicMaterial, CircleGeometry,
  BoxGeometry, CylinderGeometry, Shape, ExtrudeGeometry, ConeGeometry, IcosahedronGeometry, DodecahedronGeometry, PlaneGeometry, SphereGeometry,
  OctahedronGeometry, BufferGeometry, Color, Vector3, DirectionalLight, HemisphereLight, PointLight, Fog,
  ShaderMaterial, BackSide, Points, PointsMaterial, Float32BufferAttribute, Raycaster, Vector2, DoubleSide,
  MOUSE, TOUCH, NeutralToneMapping, PCFShadowMap, SRGBColorSpace, CanvasTexture, MathUtils, Sprite, SpriteMaterial, AdditiveBlending,
} from 'three';
import { pixelRatioFor, RES_STEP } from '../pacing';
import { solarTimes } from '../solar';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { paint, jitter, place, merge, rng } from './lowpoly';
import { ROWS, COLS, PLOTS, MAIN_PLOTS, DecorKind, ProblemKind, HappeningKind, FishKind, POND, ALL, COTTAGE_AT, cottagePoint } from '../sim';
import { Pond, POND_C } from './pond';
import { Geo, lanternGlowY, Rand, P } from './artisan';
import * as art from './scenery';
import { TREE_BY_SEASON } from './scenery';
import { HOME, FLOWER_ISLET, FARM, FACTORY_R, ISLAND_DESIGN, LINKS, linksFor, homeOutline, manorGrassOutline, BRIDGE_BOARD_HEIGHT, bridgeLanding, linkDeckY, isletOutline, manorIslandPose, toLocal, toWorld, isletScale, ISLET_BEDS_LV3, GARDEN_ISLET, linkEnds, pointWorld, islandDisc, defaultIslands, type Island, type IslandId } from '../islands';
import { Landscape } from './landscape';
import { landscapeBlocked, landscapeItem, landscapePosition, LANDSCAPE_GRASS_COUNT } from '../landscape';
import { Dog } from './dog';
import { DogObservation, type DogObservationSuggestion } from './dog-observation';
import { safeDogCamera } from './dog-camera-safety';
import { Post } from './post';
import { Debris } from './debris';
import { treeModel, treeTop, TREE_MODEL_SCALE, prepareTreeModel } from './trees';
import { cachedModel } from './model-cache';
import { Blackboard, Fireworks } from './blackboard';
import { Mailbox } from './mailbox';
import { BOARD_AT, type Garden } from '../sim';
import { FarmScene } from './farm-scene';

import { porchFacade } from './decor-fancy';
import { CottageHome, HOME_LAYER } from './home';
import { IndoorWalk } from './indoor-walk';
import { grassField, setGrassCleared, gpuSea, gpu } from './grass';
import { surface, weathered } from './surface';
import { seasonAt, blendPalette, SeasonFx } from './seasons';
import { BASE_MAT } from './artisan';
import { GRASS_BY_SEASON } from './scenery';
import type { TreeKind } from '../sim';
import { WeatherFx } from './weatherfx';
import { withLightPools, lightPools, POOL_COUNT } from './light-pools';
import { shadowFrame, wetnessStep, particleLight, moonStrength, frostCover, lampFlicker, poolStrength, poolRadius, moonlight, RAIN_STRENGTH, SHADOW_HALF_MAX, type ShadowFrame } from './sky-light';
import type { WeatherKind } from '../sim';
import { NoteHints } from './note-hints';
import { decorModel, problemModel, butterfly, flock, rainbow, fireflies, rain, bees, badge, sparkle } from './props';

export { GARDEN_Z, PITCH };
export const PLOT = 1.16;              // plot area in the continuous sand field (not drawn as a square)
export const PLOT_PICK = 1.16;
/** Top of the main garden's sand field. */
const MAIN_SOIL_TOP = 0.1;         // tap area of a main plot, unchanged from the old 1.05 bed plus its border
const ISLET_AT_ = ISLAND_DESIGN[FLOWER_ISLET].at;
export const ISLET_C = new Vector3(ISLET_AT_.x, ISLET_AT_.y, ISLET_AT_.z);
/** How far the view can be panned from the main island when only it and the flower islet exist. */
const PAN_RADIUS = 13.5;
/** The overview's focus and viewing direction; it was tuned for the main island with the flower islet. */
const OVERVIEW_TARGET = new Vector3(0.6, 0.4, 0.8), OVERVIEW_DIR = new Vector3(12, 8.8, 17).normalize();
/** Bounding box (centre and half sizes) of some islands, seen from above. */
/**
 * How far the islands reach across the overview picture and into it: their discs measured along the camera's
 * right-hand direction and along its (level) view direction, so an island off to the side is really in frame.
 */
function bounds(list: Island[]) {
  const back = new Vector3(OVERVIEW_DIR.x, 0, OVERVIEW_DIR.z).normalize(), right = new Vector3(back.z, 0, -back.x);
  const ds = list.map(islandDisc), across = ds.map((d) => d.x * right.x + d.z * right.z), along = ds.map((d) => d.x * back.x + d.z * back.z);
  const r0 = Math.min(...across.map((a, k) => a - ds[k].r)), r1 = Math.max(...across.map((a, k) => a + ds[k].r));
  const f0 = Math.min(...along.map((a, k) => a - ds[k].r)), f1 = Math.max(...along.map((a, k) => a + ds[k].r));
  const c = right.clone().multiplyScalar((r0 + r1) / 2).addScaledVector(back, (f0 + f1) / 2);
  return { cx: c.x, cz: c.z, hx: (r1 - r0) / 2, hz: (f1 - f0) / 2 };
}
export const plotCenter = (i: number, terrainLevel = 1, finished = false) => {
  const { x, y, z } = plotPlace(i, terrainLevel, finished);
  return new Vector3(x, y, z);
};
export const plotSize = (i: number) => (i < MAIN_PLOTS ? PLOT : 0.68);
/** Plants scale with the smaller beds (BD-294). */
const PLANT_SCALE = 0.82;

/** Where hidden notes can be tucked away (see SPOTS in sim.ts), with how close a click must land. */
export const SPOT_POS: Record<string, { p: Vector3; r: number }> = {
  rock: { p: new Vector3(2.4, 0.3, -5.4), r: 1.0 },
  tree: { p: new Vector3(5.2, 2.7, -3.5), r: 1.7 },
  pot: { p: new Vector3(cottagePoint(-1.22, 2.53)[0], 0.5, cottagePoint(-1.22, 2.53)[1]), r: 0.7 },
  chimney: { p: new Vector3(cottagePoint(-1.38, -0.1)[0], 3.72, cottagePoint(-1.38, -0.1)[1]), r: 0.8 }, // the detailed cottage's chimney top
  lantern: { p: new Vector3(-3.31, 1.6, -2.61), r: 0.7 },
  bush: { p: new Vector3(-7.6, 0.35, 3.5), r: 0.9 },
  bridge: { p: new Vector3(8.65, -0.85, 4.85), r: 1.0 },
  islet: { p: new Vector3(12.5, -0.3, 6.3), r: 1.2 },
  pondstone: { p: new Vector3(-4.7 + Math.cos(2.0) * 1.67, 0.15, 3.7 + Math.sin(2.0) * 1.32), r: 0.6 },
  fence: { p: new Vector3(-3.31, 0.55, 3.5), r: 0.6 },
  lighthouse: { p: new Vector3(-33, 0.6, -30.5), r: 3.5 },
};

/** Season from the viewer's month: tree colours, grass tint, snow. */
/** Top of the cottage's stone porch deck (where the coffee table stands). */
const PORCH_Y = 0.19; // the detailed cottage's porch floor (cottage-shell.json porch.floorY)
/** Decorations drawn from Yongkang's models (models/decor/<kind>.glb); the rest stay code-built. */
const MODEL_DECOR = new Set<DecorKind>(['arch', 'swing', 'windmill', 'scarecrow']);
export const SEASON: 'spring' | 'summer' | 'autumn' | 'winter' = seasonAt().season;
const flat = (opts: Record<string, unknown> = {}) => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, ...opts });

// ---------- time of day ----------
interface Pal { skyTop: string; skyHorizon: string; /** Air under the islands, what the overview mostly sees. */ skyBelow: string; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number; sea: string; glow: number; stars: number; exposure: number }
const NIGHT: Pal = { skyTop: '#131d47', skyHorizon: '#5562a3', skyBelow: '#27356c', sun: '#a9c0ff', sunI: 1.9, hemiSky: '#7f97e0', hemiGround: '#454c7c', hemiI: 1.25, sea: '#16284a', glow: 1, stars: 1, exposure: 1 };
const KEYS: [number, Pal][] = [
  [0, NIGHT],
  [5, { ...NIGHT, skyHorizon: '#6d62a0', skyBelow: '#303b76', stars: 0.7 }],
  [6.5, { skyTop: '#7f93cf', skyHorizon: '#ffc4a3', skyBelow: '#a7aed8', sun: '#ffb98a', sunI: 2.1, hemiSky: '#dccbe8', hemiGround: '#8a6f62', hemiI: 1.25, sea: '#6c84ae', glow: 0.4, stars: 0, exposure: 1 }],
  [9, { skyTop: '#86acdf', skyHorizon: '#f6e3d2', skyBelow: '#a6c4e8', sun: '#fff0d8', sunI: 2.7, hemiSky: '#d9e6ff', hemiGround: '#b3a48c', hemiI: 1.4, sea: '#7f9dbd', glow: 0, stars: 0, exposure: 1 }],
  [15.5, { skyTop: '#86a8dc', skyHorizon: '#f8dfc8', skyBelow: '#a8c0e6', sun: '#ffeac8', sunI: 2.7, hemiSky: '#d9e4fb', hemiGround: '#b3a28a', hemiI: 1.35, sea: '#8099b8', glow: 0, stars: 0, exposure: 1 }],
  [18, { skyTop: '#9a90cc', skyHorizon: '#ffcf9f', skyBelow: '#c3b0d6', sun: '#ffc386', sunI: 3.7, hemiSky: '#f4dcd8', hemiGround: '#b89878', hemiI: 1.85, sea: '#7f8fb2', glow: 0.25, stars: 0, exposure: 1 }],
  [19.5, { skyTop: '#4d528f', skyHorizon: '#f39a86', skyBelow: '#6a639f', sun: '#ff9a6a', sunI: 1.5, hemiSky: '#a596cf', hemiGround: '#56425c', hemiI: 1.0, sea: '#46557e', glow: 0.8, stars: 0.2, exposure: 1 }],
  [21, { ...NIGHT, skyTop: '#121b42' }],
  [24, NIGHT],
];
const ca = new Color(), cb = new Color();
/**
 * The fixed keyframe looks retimed to the garden's real sun: dawn at sunrise, full day from two hours
 * after sunrise until two hours before sunset, the sunset key at sunset, dusk ninety minutes later.
 * Keyframe times stay strictly increasing inside (0, 24) however short or long the day is.
 */
function keysFor(sr: number, ss: number): [number, Pal][] {
  const t = [0, sr - 1.5, sr, sr + 2, ss - 2, ss, ss + 1.5, ss + 3, 24];
  for (let i = 1; i < t.length - 1; i++) t[i] = Math.min(Math.max(t[i], t[i - 1] + 0.05), 24 - (t.length - 1 - i) * 0.1);
  return KEYS.map(([, p], i) => [t[i], p] as [number, Pal]);
}
function palette(hour: number, keys: [number, Pal][] = KEYS): Pal {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= hour) i++;
  const [h0, a] = keys[i], [h1, b] = keys[i + 1];
  const t = MathUtils.clamp((hour - h0) / (h1 - h0), 0, 1);
  const mix = (x: string, y: string) => '#' + ca.set(x).lerp(cb.set(y), t).getHexString();
  const num = (x: number, y: number) => x + (y - x) * t;
  return {
    skyTop: mix(a.skyTop, b.skyTop), skyHorizon: mix(a.skyHorizon, b.skyHorizon), skyBelow: mix(a.skyBelow, b.skyBelow), sun: mix(a.sun, b.sun), sunI: num(a.sunI, b.sunI),
    hemiSky: mix(a.hemiSky, b.hemiSky), hemiGround: mix(a.hemiGround, b.hemiGround), hemiI: num(a.hemiI, b.hemiI), sea: mix(a.sea, b.sea),
    glow: num(a.glow, b.glow), stars: num(a.stars, b.stars), exposure: num(a.exposure, b.exposure),
  };
}

// ---------- terrain helpers ----------
// ---------- the world ----------
/** Preset views; `island:<id>` flies to one island (the camera panel has a button per island). */
export type CamView = 'overview' | 'garden' | 'pond' | 'cottage' | 'lighthouse' | `island:${string}`;
export type PlotMark = 'water' | 'thirsty' | 'harvest' | 'hungry';
const markCache = new Map<PlotMark, SpriteMaterial>();
/** A round cream badge with a drawn icon: a water drop (blue; orange ring when it's been dry a while), a flower,
 *  or a fish over the pond (orange ring: the fish are hungry). */
function markMaterial(kind: PlotMark): SpriteMaterial {
  let m = markCache.get(kind);
  if (m) return m;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(40,30,20,.22)'; g.beginPath(); g.arc(64, 70, 50, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff8ec'; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.fill();
  g.lineWidth = 7; g.strokeStyle = kind === 'thirsty' || kind === 'hungry' ? '#e0893a' : kind === 'water' ? '#7fb6dc' : '#e8a33a'; g.stroke();
  if (kind === 'harvest') {
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5 - Math.PI / 2; g.fillStyle = '#f49ba0'; g.beginPath(); g.ellipse(64 + Math.cos(a) * 18, 64 + Math.sin(a) * 18, 15, 10, a, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffd25e'; g.beginPath(); g.arc(64, 64, 10, 0, Math.PI * 2); g.fill();
  } else if (kind === 'hungry') {
    g.fillStyle = '#f08a4b';
    g.beginPath(); g.ellipse(58, 64, 24, 15, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(78, 64); g.lineTo(98, 48); g.lineTo(98, 80); g.closePath(); g.fill();
    g.fillStyle = '#3a2a20'; g.beginPath(); g.arc(46, 60, 3.5, 0, Math.PI * 2); g.fill();
  } else {
    g.fillStyle = kind === 'thirsty' ? '#4f9fd6' : '#6fb7e8';
    g.beginPath(); g.moveTo(64, 26); g.bezierCurveTo(78, 48, 92, 62, 92, 76); g.arc(64, 76, 28, 0, Math.PI, false); g.bezierCurveTo(36, 62, 50, 48, 64, 26); g.fill();
    g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.ellipse(54, 74, 6, 10, -0.4, 0, Math.PI * 2); g.fill();
  }
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
  m = new SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  markCache.set(kind, m);
  return m;
}

export interface Pick { kind: 'construction' | 'amenity' | 'tropical' | 'snow' | 'volcano' | 'resource' | 'lighthouse' | 'industry' | 'farm' | 'mark' | 'questChest' | 'questMark' | 'home' | 'landscape' | 'petBed' | 'chalk' | 'board' | 'mailbox' | 'tree' | 'plot' | 'sign' | 'problem' | 'happening' | 'decor' | 'spot' | 'islet' | 'pond' | 'gift' | 'dog'; plot: number; id?: string }

/** How grey the sky gets, 0 clear .. 1 storm. */
// BD-334: partly (0.22) and cloudy (0.62) are switched off; restore them here with the WeatherKind members.
const OVERCAST: Record<WeatherKind, number> = { clear: 0, fog: 0.55, drizzle: 0.6, rain: 0.72, heavy: 0.85, thunder: 0.95, snow: 0.6, sleet: 0.75, hail: 0.8 };
const FOG: Partial<Record<WeatherKind, [number, number]>> = { fog: [10, 70], heavy: [40, 220], thunder: [45, 240], snow: [28, 190], sleet: [45, 240], rain: [70, 330], hail: [50, 260] };
function weatherPal(p: Pal, o: number, night: boolean): Pal {
  if (o <= 0.001) return p;
  const mix = (a: string, b: string, k: number) => '#' + new Color(a).lerp(new Color(b), k).getHexString();
  // Pearl and slate blues rather than putty: a rainy day reads as weather, and the lamps have something to glow against.
  const grey = night ? '#1c2136' : '#8d9bb0', greyH = night ? '#343a56' : '#d9dce0', greyB = night ? '#1b2036' : '#a3b1c4';
  return { ...p, skyTop: mix(p.skyTop, grey, o * 0.9), skyHorizon: mix(p.skyHorizon, greyH, o * 0.85), skyBelow: mix(p.skyBelow, greyB, o * 0.92),
    sun: mix(p.sun, '#e6ebf2', o * 0.7), sunI: p.sunI * (1 - 0.72 * o), hemiSky: mix(p.hemiSky, '#c9d6e8', o * 0.6), hemiGround: mix(p.hemiGround, '#8b8d92', o * 0.4),
    hemiI: p.hemiI * (1 + (night ? 0 : 0.22) * o), sea: mix(p.sea, night ? '#171b26' : '#6d727a', o * 0.7),
    stars: p.stars * (1 - o), exposure: p.exposure, glow: Math.max(p.glow, o > 0.7 && !night ? 0.35 : 0) };
}

/**
 * Winter light: a paler, cooler blue sky over a soft rosy horizon, a warm low sun, cool bright fill (as if
 * light bounces off frost), and a deeper blue night. Applied before the weather greys, so a grey day stays grey.
 */
function winterPal(p: Pal, night: boolean): Pal {
  const mix = (a: string, b: string, k: number) => '#' + new Color(a).lerp(new Color(b), k).getHexString();
  if (night) return { ...p, skyTop: mix(p.skyTop, '#0c1838', 0.35), skyHorizon: mix(p.skyHorizon, '#2a3d6e', 0.3), hemiSky: mix(p.hemiSky, '#8098cc', 0.3) };
  return { ...p, skyTop: mix(p.skyTop, '#8fb3e2', 0.35), skyHorizon: mix(p.skyHorizon, '#f7e4e4', 0.5), skyBelow: mix(p.skyBelow, '#bcd3ec', 0.5), sun: mix(p.sun, '#ffdcb0', 0.4),
    hemiSky: mix(p.hemiSky, '#e3edff', 0.35), hemiGround: mix(p.hemiGround, '#aab2c2', 0.5) };
}

/**
 * BD-336: clear daytime only. 0 under any real overcast, 1 through the day (easing in after sunrise,
 * easing out into sunset). Weights the clear-weather palette so rain, fog, snow, dusk and night
 * keep their palettes. Anchors are the garden's real solar times when it has a location (BD-338).
 */
function clearDay(hour: number, overcast: number, sr: number, ss: number): number {
  const ramp = (a: number, b: number, x: number) => MathUtils.smoothstep(x, a, b);
  const dayW = ramp(sr + 0.75, sr + 2.25, hour) * (1 - ramp(ss - 1.5, ss + 0.5, hour));
  return dayW * Math.max(0, 1 - overcast / 0.2);
}
/** Clear daylight: a warm key and soft sky fill without washing out material colours. */
function clearPal(p: Pal, k: number): Pal {
  if (k <= 0.001) return p;
  const mix = (a: string, b: string, t: number) => '#' + new Color(a).lerp(new Color(b), t).getHexString();
  // The reference painting: a peach-cream horizon over clear periwinkle air, a warm key and a cool sky fill.
  return { ...p, skyTop: mix(p.skyTop, '#6d9fe0', k * 0.6), skyHorizon: mix(p.skyHorizon, '#fbe4cf', k * 0.6), skyBelow: mix(p.skyBelow, '#9cc0ec', k * 0.7),
    sun: mix(p.sun, '#fff4e2', k * 0.5), hemiSky: mix(p.hemiSky, '#cfe2ff', k * 0.6), hemiGround: mix(p.hemiGround, '#bcae94', k * 0.5),
    sea: mix(p.sea, '#4a7cb0', k * 0.62) };
}

function giftBox(): Group {
  const g = new Group();
  const box = new Mesh(new BoxGeometry(0.42, 0.34, 0.42), new MeshStandardMaterial({ color: '#e8607a', flatShading: true, roughness: 0.6 }));
  box.position.y = 0.17;
  const lid = new Mesh(new BoxGeometry(0.48, 0.1, 0.48), new MeshStandardMaterial({ color: '#f07a92', flatShading: true, roughness: 0.6 }));
  lid.position.y = 0.38;
  const ribbonMat = new MeshStandardMaterial({ color: '#ffd54f', emissive: '#a07a10', emissiveIntensity: 0.3, flatShading: true });
  const r1 = new Mesh(new BoxGeometry(0.08, 0.45, 0.44), ribbonMat); r1.position.y = 0.22;
  const r2 = new Mesh(new BoxGeometry(0.44, 0.45, 0.08), ribbonMat); r2.position.y = 0.22;
  const bow1 = new Mesh(new OctahedronGeometry(0.09, 0), ribbonMat); bow1.position.set(-0.08, 0.47, 0); bow1.scale.set(1, 0.6, 0.6);
  const bow2 = bow1.clone(); bow2.position.x = 0.08;
  g.add(box, lid, r1, r2, bow1, bow2);
  g.traverse((o) => { o.castShadow = true; o.userData.gift = true; });
  return g;
}

/** Raycasts still hit meshes whose material is not drawn. */
const PICK_MAT = new MeshBasicMaterial({ visible: false });
/** Radial fade for the damp patch under a watered plant: solid in the middle, soft edge. */
const DAMP_ALPHA = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, gr = x.createRadialGradient(32, 32, 6, 32, 32, 32);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, '#ddd'); gr.addColorStop(1, '#000');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
})();

export class World {
  home!: CottageHome;
  insideHome = false;
  indoorWalk: IndoorWalk | null = null;
  onHomeChange: ((inside: boolean) => void) | null = null;
  private outdoorCamera: { position: Vector3; target: Vector3; cursor: Vector3; near: number; fov: number; min: number; max: number; radius: number; background: Scene['background']; view: CamView } | null = null;
  renderer: WebGLRenderer;
  scene = new Scene();
  camera: PerspectiveCamera;
  controls: OrbitControls;
  private sun = new DirectionalLight('#ffffff', 2);
  private hemi = new HemisphereLight('#cfe6ff', '#6b7a4f', 1);
  private back = new DirectionalLight('#a6beef', 0.6);
  /** Warm light bounced up from below: keeps island undersides warm brown instead of black. */
  private under = new DirectionalLight('#d8b48c', 0.55);
  private lampLights: PointLight[] = [];
  private glowMat = new MeshStandardMaterial({ color: '#2a2418', emissive: '#ffcf7a', emissiveIntensity: 0, flatShading: true });
  private windowMat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: 0.9, emissive: '#ffc477', emissiveIntensity: 0.35 });
  private lanternMat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: 0.9, emissive: '#ffcf7a', emissiveIntensity: 0.3 });
  private skyMat: ShaderMaterial;
  private stars: Points;
  private sea: Mesh;
  private soil: Mesh[] = [];
  pond = new Pond();
  readonly amenities = new ManorAmenities(this.lanternMat);
  readonly manorLandscape = new ManorLandscape(this.lanternMat);
  /** Empty replacement sockets. Existing cottage and pond remain the fallback. */
  readonly homeModelSlots = new Group();
  private problems = new Group();
  /** Floating hints over beds: needs water, ready to pick. Tap one to do it. */
  private plotMarks = new Group();
  private visitors = new Group();
  private decor = new Group();
  facade!: ReturnType<typeof porchFacade>;
  /** Mystery marks: the glinting mound over the buried chest, then the dug-up chest itself. */
  private questMarks = new Group();
  /** Hint circles for notes hidden at a picked point (see note-hints.ts). */
  readonly noteHints = new NoteHints();
  private questKey = '';
  /** Quest objects lying in the garden (the dog's envelope, the rainbow after rain, a drifting bottle...). */
  private questObjects = new Group();
  private spots = new Group();
  private flies: { obj: Group; from: Vector3; to: Vector3; t: number; dur: number }[] = [];
  private spotsShown = false;
  private isletBadge = badge('扩', '#e8a33a', 0.7);
  private frost = false;
  private plantTilt: number[] = Array(PLOTS).fill(0);
  private soilMats: MeshStandardMaterial[] = [];
  private soilTarget: Color[] = [];
  private soilWet: boolean[] = [];
  private plotHints = false;
  /** The sand field shows no plot grid; a plot's soft patch shows when watered, hovered, or while a planting tool is out. */
  private plotOpacity(i: number) { return this.soilWet[i] ? 0.75 : i === this.hover ? 0.45 : this.plotHints ? 0.28 : 0; }
  /** Called by the UI when the plant / water / harvest tool is chosen or put away. */
  setPlotHints(on: boolean) {
    if (this.plotHints === on) return;
    this.plotHints = on;
    for (let i = 0; i < MAIN_PLOTS; i++) if (this.soilMats[i]) this.soilMats[i].opacity = this.plotOpacity(i);
  }
  private soilInit: boolean[] = [];
  plants: (Object3D | null)[] = Array(PLOTS).fill(null);
  private plantSway: { obj: Object3D; phase: number; amp: number }[] = [];
  private signs = new Group();
  private hover = -1;
  private ray = new Raycaster();
  readonly lighthouse = new LighthouseScene();
  private lighthouseIsle: Group | null = null;
  private fx: { obj: Object3D; t: number; life: number; vy: number[] }[] = [];
  hourOverride: number | null = null;
  /** `?month=` also previews that month's sunrise/sunset, matching the season preview. */
  solarMonthOverride: number | null = null;
  /** Garden weather location; sunrise/sunset drive the daylight when set (BD-338). */
  private loc: { lat: number; lon: number } | null = null;
  private locKey = '';
  /** Called when the player drags the view (to stop a slow spin etc.). */
  onUserMove: (() => void) | null = null;
  private giftObj = giftBox();
  dog = new Dog();
  private birdFlights = new Group();
  dogObservation!: DogObservation;
  onDogObservationChange: ((active: boolean) => void) | null = null;
  onDogObservationDetail: ((text: string) => void) | null = null;
  /** Reserved for BD-283 validation. Never writes local/server story state. */
  onDogObservationSuggestion: ((suggestion: DogObservationSuggestion) => void) | null = null;
  private observedBridge: string | null = null;
  private observationGarden: Garden | null = null;

  followDog() {
    if (this.insideHome || !this.dog.visible) return false;
    this.tween = null;
    this.dogObservation.enter(this.dog.position, this.dog.group.rotation.y, matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.onDogObservationChange?.(true);
    this.updateDogObservation();
    return this.dogObservation.active;
  }

  stopFollowingDog() {
    if (!this.dogObservation.active) return;
    this.dogObservation.exit();
    this.observedBridge = null;
    this.onDogObservationDetail?.('');
    this.onDogObservationChange?.(false);
  }

  private updateDogObservation(dt = 0) {
    if (!this.dogObservation.active) return;
    if (!this.dog.visible || this.insideHome || !this.observationGarden) { this.stopFollowingDog(); return; }
    this.dogObservation.update(this.dog.position, (target, desired) =>
      safeDogCamera(this.scene, this.dog.group, this.dog.props, this.sea, this.observationGarden!, target, desired), dt);
    if (!this.dogObservation.active) {
      this.observedBridge = null; this.onDogObservationDetail?.(''); this.onDogObservationChange?.(false); return;
    }
    const id = this.dog.sniffingBridge;
    if (id !== this.observedBridge) {
      this.observedBridge = id;
      this.onDogObservationDetail?.(id ? '小狗低头嗅着桥板间的缝隙，绳结贴在木柱上。' : '');
      if (id && document.visibilityState === 'visible') this.onDogObservationSuggestion?.({ source: 'dog-follow', bridgeId: id });
    }
  }
  wfx = new WeatherFx();
  private weatherKind: WeatherKind | null = null;
  private wind = 0;
  private overcast = 0;          // smoothed toward OVERCAST[weatherKind]
  private viewDist = { value: 30 }; // camera-to-target distance, for fog scaling
  /** Fog distances for a close view; a wider view pushes them out so far views are not washed out. */
  private fogBase: [number, number] = [45, 230];
  private groundMat = flat({ side: DoubleSide });
  private wetness = 0;
  /** Winter frost target (snow-cover units), set in applyTime from the hour; see frostCover. */
  private frostWant = 0;
  private initSnow() {
    weathered(BASE_MAT);
    weathered(this.groundMat, true);
  }
  private snowCover = 0;
  private oldSnow = 0;
  private hemiBase = 1;
  private low = false;

  readonly season: art.Season;
  private readonly leaves: string[];

  constructor(private canvasParent: HTMLElement, season?: art.Season) {
    const current = seasonAt();
    this.season = season ?? current.season;
    setPlantingSeason(this.season);
    this.leaves = blendPalette(TREE_BY_SEASON[this.season], TREE_BY_SEASON[current.next], season ? 0 : current.w);
    this.landscape = new Landscape(this.season, this.leaves);
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: true });
    this.renderer.setPixelRatio(this.pixelRatio(innerWidth, innerHeight));
    // Neutral keeps the painted vertex colours as authored; ACES greyed the lawn, the roofs and the sky.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    canvasParent.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(32, 1, 0.5, 900);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.dogObservation = new DogObservation(this.camera, this.controls);
    this.controls.target.set(0.6, 0.4, 0.8);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    // free look: zoom toward whatever is under the cursor / pinch, pan with right-drag or two fingers,
    // but keep the focus point near the island so you can't lose it
    this.controls.enablePan = true;
    // drag to move the view across the island like a map; right-drag (or two fingers) turns it around
    // whatever you're looking at, scroll / pinch zooms toward the pointer
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
    this.controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
    this.controls.panSpeed = 1;
    this.controls.zoomToCursor = true;
    this.controls.cursor.set(0.6, 0.2, 0.8);
    this.controls.maxTargetRadius = PAN_RADIUS;
    this.controls.minDistance = 2.2;
    this.controls.addEventListener('start', () => { this.tween = null; this.userMoved = true; this.trainRide=null; this.onUserMove?.(); });
    this.controls.maxDistance = 46;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.32;
    this.controls.rotateSpeed = 0.6;
    this.camera.position.set(12, 8.8, 17);

    this.scene.fog = new Fog('#e8cfc0', 34, 210);
    this.skyMat = this.makeSky();
    this.stars = this.makeStars();
    this.scene.add(this.hemi, this.sun, this.sun.target, this.back, this.under);
    this.under.position.set(-4, -12, 6);
    this.back.position.set(9, 12, -15);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    const sc = this.sun.shadow.camera;
    sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 80;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    // A wide percentage-closer filter: soft edges that still ground every post and pot, without light bleeding.
    this.sun.shadow.radius = SHADOW_SOFTNESS;

    { const [gx, gz] = cottagePoint(1.25, 3.4); this.giftObj.position.set(gx, 0, gz); }
    // the chalkboard by the door, angled toward the garden path
    { const [bx, bz] = cottagePoint(-0.92, 1.98); /* BOARD_AT, nudged clear of the new door jamb */ this.board.group.position.set(bx, PORCH_Y, bz); this.board.group.rotation.y = COTTAGE_AT.rot + 0.15; this.board.group.scale.setScalar(0.72); } // on the porch, lower than the door
    // Beside the porch, on the lawn left of the path; the door and slate stay clear.
    { const [x, z] = cottagePoint(-1.55, 3.65); this.mailbox.group.position.set(x, .04, z); this.mailbox.group.rotation.y = COTTAGE_AT.rot; }
    this.scene.add(this.board.group, this.mailbox.group, this.fireworks.group);
    this.buildIsland();
    this.scene.add(this.amenities.group,this.pond.group, this.problems, this.plotMarks, this.visitors, this.decor, this.spots, this.trees, this.noteHints.group);
    this.pond.group.traverse((o) => { o.userData.pond = true; });
    this.isletBadge.position.set(ISLET_C.x, ISLET_C.y + 1.6, ISLET_C.z);
    this.isletBadge.userData.islet = true;
    this.giftObj.visible = false;
    this.scene.add(this.giftObj);
    this.scene.add(this.isletBadge);
    this.sea = this.makeSea();
    this.buildDistant();
    this.railway = new RailwayScene(this.scene, this.lanternMat);
    this.airport = new AirportScene(this.scene, this.season);
    this.industry = new IndustryScene(() => this.islandGroup('factory'), this.groundMat, this.lanternMat, this.season);
    this.resourceIsland = new ResourceIslandScene(this.scene, this.lanternMat);
    this.volcanoIsland = new VolcanoIslandScene(this.scene, this.lanternMat);
    this.snowIsland = new SnowIslandScene(this.scene, this.lanternMat);
    this.tropicalIsland = new TropicalIslandScene(this.scene);
    this.farm = new FarmScene(() => this.islandGroup(FARM), this.groundMat, this.lanternMat, this.season, this.leaves);
    this.buildMilkCup();
    // No clouds (BD-294 follow-up): weather reads through the sky, fog, light and particles.
    this.scene.add(this.signs);
    this.dog.addTo(this.scene);
    this.scene.add(this.birdFlights);
    this.scene.add(this.wfx.group);
    this.initSnow();
    this.seasonFx = new SeasonFx(this.season, SPOT_POS.chimney.p.clone(), [{ x: 5.2, y: 3.4, z: -3.5, r: 1.1, kind: 'tree', id: 'native-tree:large' }, { x: 6.6, y: 2.2, z: -1.2, r: 0.7, kind: 'tree', id: 'native-tree:small' }]);
    this.scene.add(this.seasonFx.group);
    this.post = new Post(this.renderer, this.scene, this.camera);
    this.resize();
    addEventListener('resize', () => this.resize());
    this.applyTime(true);
  }
  private post: Post;
  board = new Blackboard();
  mailbox = new Mailbox();
  fireworks = new Fireworks();
  private seasonFx!: SeasonFx;
  private grass!: import('three').InstancedMesh;
  private lawnDetail: Group | null = null;
  readonly landscape: Landscape;
  private clearedLandscape: readonly string[] = [];
  private regrownLandscape: ReadonlyMap<string, number> = new Map();
  private landscapeKey = '';

  /** `back`: cleared pieces that grew back, with their size relative to the original. */
  setLandscape(ids: readonly string[], back: ReadonlyMap<string, number> = new Map(), treeKinds: ReadonlyMap<string, number> = new Map()) {
    const key = ids.join('|') + '#' + [...back].join('|');
    if (this.landscapeKey === key) return;
    this.landscapeKey = key;
    this.clearedLandscape = [...ids]; this.regrownLandscape = new Map(back);
    this.landscape.setCleared(ids, back, treeKinds);
    setGrassCleared(this.grass, ids, this.low, back, this.pond.currentShape, this.manorLandscape.covers);
    this.seasonFx?.setGone(ids.filter((id) => !back.has(id))); // a cleared original tree stops dropping leaves
  }
  private debris!: Debris;
  /** One frame: through the warm post chain in high quality, straight to screen in low. */
  private draw() {
    if (this.low) this.renderer.render(this.scene, this.camera);
    else this.post.render();
  }

  // ---------- construction ----------
  private makeSky() {
    const mat = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, toneMapped: false, // the sky shows its palette colours as authored
      uniforms: { top: { value: new Color() }, below: { value: new Color() }, horizon: { value: new Color() }, sunDir: { value: new Vector3(0, 1, 0) }, sunCol: { value: new Color() }, glow: { value: 0 }, flash: { value: 0 }, moon: { value: 0 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 below; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow; uniform float flash; uniform float moon; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, -0.2, 1.0); vec3 c = mix(horizon, top, pow(max(h,0.0), 0.55));
          // The garden is usually seen from above, so most of the picture is this lower half: the warm horizon
          // glow eases into open blue air under the islands, a painted gradient instead of one flat tone.
          c = mix(c, below, smoothstep(0.08, 0.62, -vDir.y));
          c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // no banding
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          c += sunCol * (pow(s, 600.0) * 1.6 + pow(s, 12.0) * 0.35 * (1.0 - glow*0.6));
          // at night the "sun" direction is the moon: a soft pale disc with a faint halo
          c += vec3(0.98, 0.95, 0.86) * moon * (smoothstep(0.99962, 0.99978, s) * 0.95 + pow(s, 220.0) * 0.12);
          // lightning lights the whole cloud deck for a moment, a little brighter overhead
          c += vec3(0.62, 0.66, 0.86) * min(flash, 1.0) * (0.3 + 0.25 * max(h, 0.0));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new Mesh(new SphereGeometry(400, 32, 16), mat);
    dome.renderOrder = -1;
    this.scene.add(dome);
    return mat;
  }

  private makeStars() {
    const r = rng(99), pts: number[] = [];
    for (let i = 0; i < 700; i++) {
      const a = r() * Math.PI * 2, y = 0.08 + r() * 0.92, d = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * d * 380, y * 380, Math.sin(a) * d * 380);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    const s = new Points(g, new PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.scene.add(s);
    return s;
  }

  private makeSea() {
    const g = new PlaneGeometry(900, 900, 70, 70);
    g.rotateX(-Math.PI / 2);
    const geo = g.toNonIndexed(); g.dispose();
    const sm = new MeshStandardMaterial({ color: '#3f8ac2', emissive: '#3f8ac2', emissiveIntensity: 0.35, flatShading: true, roughness: 0.35, metalness: 0.1 });
    gpuSea(sm);
    const m = new Mesh(geo, sm);
    m.position.y = -17;
    m.userData.noAO = true;
    // Not drawn: its glossy facets made a bright geometric patch under the island at night (user feedback).
    // The sky dome's haze fills the view below; the mesh stays for the dog camera's ground check.
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  /**
   * The detailed cottage brings its own lanterns, flowers and wall touches: the code-built facade steps back,
   * only the garden's name sign stays, re-hung from the pergola's front beam over the porch steps.
   */
  private porchLight: PointLight | null = null;
  private fitPorch() {
    const porch = this.home.porch;
    if (!porch) return;
    this.facade.decorations.visible = false;
    const lv3 = this.home.hasLv3Exterior;
    const [signY, signOut] = lv3 ? [1.03, -.14] : this.home.hasLv2Exterior ? [1.18, -.09] : [1.56, .95]; // Lv2: under the gable window, over the porch
    this.facade.sign.position.copy(this.home.exteriorPoint(lv3 ? -.075 : porch.door.x, signY, porch.door.z + signOut));
    const light = lv3 ? this.home.exteriorPoint(-.44, 1.35, 1.75) : this.home.exteriorPoint(0, 1.6, 2.3);
    this.porchLight?.position.copy(this.home.group.localToWorld(light));
    const board = this.home.exteriorPoint(-.92, porch.floorY, 1.98);
    this.board.group.position.copy(this.home.group.localToWorld(board));
    this.cup.position.copy(this.home.group.localToWorld(this.home.exteriorPoint(.42, porch.floorY, 2.02)));
    this.seasonFx.setChimney(this.spotPosition('chimney').p);
    this.spots.userData.key = '';
    if (this.porchLight) this.applyTime(true);

  }

  private add(geo: BufferGeometry, mat = flat(), cast = true, receive = true) {
    const m = new Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = receive;
    this.scene.add(m);
    return m;
  }

  /** One group per island, placed at the island's pose; its terrain and beds are built in its own coordinates. */
  readonly islandGroups = new Map<IslandId, Group>();
  private islandGroup(id: IslandId) {
    let g = this.islandGroups.get(id);
    if (!g) {
      const d = manorIslandPose(id, this.homeTerrainLevel);
      g = new Group(); g.name = `island:${id}`;
      g.position.set(d.at.x, d.at.y, d.at.z); g.rotation.y = d.rot;
      this.islandGroups.set(id, g); this.scene.add(g);
    }
    return g;
  }

  private homeTerrain!: Mesh;
  readonly secondaryCottage = new SecondaryCottage(this.lanternMat);
  private homeTerrainLevel = 1;
  private buildIsland() {
    const ar = new Rand(2026);
    const R = homeOutline(1);
    // the island itself (its own material so snow can settle on it)
    const ground = new Geo();
    art.island(ground, R, 0, 0, 0, 6.4, 89, this.season, { vines: 36, pillars: 34, stones: 0 });
    const gm = new Mesh(ground.geometry('all')!, this.groundMat);
    gm.receiveShadow = true; this.homeTerrain = gm;
    this.islandGroup(HOME).add(gm);

    // rock-and-grass chunks floating around the island
    this.debris = new Debris(this.groundMat, this.season, [Math.atan2(ISLET_C.z, ISLET_C.x), Math.atan2(12, 9)]);
    this.scene.add(this.debris.group);

    const g = new Geo();
    // fence around the garden with a gate at the front, raised beds, leafy tufts between them
    const hx = (COLS * PITCH) / 2 + 0.55, hz = (ROWS * PITCH) / 2 + 0.55;
    art.fence(g, [[-hx, GARDEN_Z - hz], [hx, GARDEN_Z - hz], [hx, GARDEN_Z + hz], [-hx, GARDEN_Z + hz]], 0);
    // one continuous patch of garden soil inside the fence (the reference's open garden plot);
    // the 16 plots are drawn on it as soft patches that only darken when watered
    art.sandField(g, ar, (COLS * PITCH) / 2 + 0.22, (ROWS * PITCH) / 2 + 0.22, 0, GARDEN_Z);
    for (const [cx, cz] of [[-hx, GARDEN_Z + hz], [hx, GARDEN_Z + hz], [hx, GARDEN_Z - hz], [-hx, GARDEN_Z - hz]] as const) art.shrub(g, ar, cx + Math.sign(cx) * 0.35, cz + Math.sign(cz - GARDEN_Z) * 0.3, 0.75);
    this.mainGardenGroup.name = 'main-garden-bed';
    this.addGeo(g, this.lanternMat, this.mainGardenGroup);
    this.scene.add(this.mainGardenGroup);
    // the cottage, turned to face the garden
    this.home = new CottageHome(this.windowMat);
    const hg = this.home.group;
    hg.position.set(COTTAGE_AT.x, 0, COTTAGE_AT.z);
    hg.rotation.y = COTTAGE_AT.rot;
    this.scene.add(hg, this.secondaryCottage.group, this.manorLandscape.group, this.manorLandscape.site);
    this.homeModelSlots.name = 'home-model-slots';
    for (const slot of HOME_MODEL_SLOTS) {
      const anchor = new Group();
      anchor.name = slot.id;
      anchor.position.set(slot.x, slot.y, slot.z);
      anchor.rotation.y = slot.rotationY;
      anchor.userData = { assetId: slot.asset, tier: slot.level, kind: slot.kind, status: slot.level === 2 ? 'delivered' : 'awaiting-model' };
      this.homeModelSlots.add(anchor);
    }
    this.scene.add(this.homeModelSlots);
    // the front wall's little touches: name sign, lanterns, wreath, herb shelf, ivy, doormat
    this.facade = porchFacade(this.windowMat);
    hg.add(this.facade.group);
    this.home.onExteriorChanged = () => this.fitPorch();
    void this.home.ensureShell().then(() => { this.fitPorch(); return this.home.ensureLoaded(); })
      // the furniture follows a moment after the first screen (it's only seen inside)
      .then(() => new Promise((r) => setTimeout(r, 2500))).then(() => this.home.ensureFurnished())
      .catch(()=>{ /* The visible cottage remains usable; entering retries. */ });
    const [px, pz] = cottagePoint(0, 2.3);
    const porchLight = new PointLight('#ffcb89', 0, 6, 2);
    porchLight.position.set(px, 1.6, pz);
    this.scene.add(porchLight);
    this.porchLight = porchLight;

    // Individually removable scenery is batched separately from the island and functional props.
    this.scene.add(this.landscape.group);
    const barrels = new Geo();
    for (const [lx, lz] of [[-2.35, .8], [2.25, -.4]]) { const [x, z] = cottagePoint(lx, lz); art.plantedBarrel(barrels, ar, x, z); }
    this.addGeo(barrels, this.lanternMat, this.porchBarrels);
    this.scene.add(this.porchBarrels);
    // the wheelbarrow, barrel and watering can on the lawn are ordinary decorations now (sim.ts STARTER_DECOR)
    const blocked = landscapeBlocked;
    // swaying grass blades (GPU); fewer on slow devices
    const [g1, g2, g3] = GRASS_BY_SEASON[this.season];
    this.grass = grassField(R, blocked, LANDSCAPE_GRASS_COUNT, [g2, g3, '#a7bf66', g2, '#86a44f']);
    this.scene.add(this.grass);
    this.rebuildLawnDetail(1);

    // the old main-island garden geometry was already added to this.mainGardenGroup above.
    this.buildLanterns();
    this.buildBridge();
    this.buildPlots();
  }

  private porchBarrels = new Group();
  private mainGardenGroup = new Group();
  private lawnStale = false;
  /** Rebuild only terrain geometry; saved objects, cottage and navigation origins are untouched. */
  setHomeExpansion(g: Garden) {
    const low = this.low;
    this.amenities.sync(g, low);
    if (this.manorLandscape.sync(g)) this.lawnStale = true;
    const level = homeTerrainLevel(g), pondLevel = homePondLevel(g);
    const lv3Complete = homeLv3Complete(g);
    this.mainGardenGroup.visible = !lv3Complete;
    if (this.isletBedsLv3) {
      this.isletBedsLv3.visible = lv3Complete;
      if (lv3Complete && this.isletBeds) this.isletBeds.visible = false;
    }
    this.secondaryCottage.sync(g, low);
    this.landscape.setSecondaryCottage(secondaryCottageVisible(g));
    this.pond.onArtChanged = loaded => {
      this.landscape.setPondArt(loaded);
      this.dog.setPondArt(loaded);
    };
    const pondShape = homePondShape(g);
    const shapeChanged = pondShape !== this.pond.currentShape;
    this.pond.setLevel(pondLevel, low, pondShape);
    const water = pondCenter(pondShape);
    this.pond.group.position.set(water.x, 0, water.z);
    const cottageLevel = lv3Complete ? 3 : homeDone(g, 'home_cottage') ? 2 : 1;
    const wideCottage = cottageLevel >= 2 && cottageCanWiden(g);
    const shift = cottageShift(g), homeX = COTTAGE_AT.x + shift.x, homeZ = COTTAGE_AT.z + shift.z;
    if (this.home.group.position.x !== homeX || this.home.group.position.z !== homeZ) {
      this.home.group.position.set(homeX, 0, homeZ);
      this.home.group.updateMatrixWorld(true);
      const place = (o: Object3D, lx: number, lz: number) => {
        const [x, z] = cottagePoint(lx, lz);
        o.position.set(x + shift.x, o.position.y, z + shift.z);
      };
      place(this.mailbox.group, -1.55, 3.65);
      place(this.giftObj, 1.25, 3.4);
      place(this.board.group, -.92, 1.98);
      this.porchBarrels.position.set(shift.x, 0, shift.z);
      this.fitPorch();
    }
    this.home.setExteriorLevel(cottageLevel, low, wideCottage);
    this.landscape.setWideCottage(wideCottage);
    this.landscape.setFinished(lv3Complete);
    this.landscape.setHomeLevels(level, pondShape);
    if (level !== this.homeTerrainLevel) {
      this.homeTerrainLevel = level;
      this.lawnStale = true;
      const ground = new Geo();
      art.island(ground, level === 3 ? manorGrassOutline : homeOutline(level), 0, 0, 0, 6.4, 89, this.season, { vines: 36, pillars: 34, stones: 0 });
      this.homeTerrain.geometry.dispose(); this.homeTerrain.geometry = ground.geometry('all')!;
    }
    if (shapeChanged || this.lawnStale) {
      // grass and daisies keep off the water, the paths and the earth lots
      this.lawnStale = false;
      setGrassCleared(this.grass, this.clearedLandscape, this.low, this.regrownLandscape, pondShape, this.manorLandscape.covers);
      this.rebuildLawnDetail(pondShape);
    }
    const isletK = isletScale(level);
    if (isletK !== this.isletK) {
      this.isletK = isletK;
      const islet = this.isletGround(isletK);
      this.isletTerrain.geometry.dispose(); this.isletTerrain.geometry = islet;
    }
    const plotKey = `${level}:${lv3Complete}`;
    if (plotKey !== this.plotKey) {
      this.plotKey = plotKey;
      this.plotsFinished = lv3Complete;
      for (let i = 0; i < PLOTS; i++) this.placePlot(i);
      const { x, y, z } = manorIslandPose(FLOWER_ISLET, level).at;
      this.isletBadge.position.add(new Vector3(x, y, z).sub(this.isletAt));
      this.isletAt.set(x, y, z);
      // marks and problems stand on the beds: rebuild them at the new places (signs are rebuilt on every render)
      this.plotMarks.userData.key = this.problems.userData.key = '';
    }
  }

  private isletK = 1;
  private isletAt = ISLET_C.clone();
  private plotKey = '1:false';
  private plotsFinished = false;
  /** The only place that positions a plot's soil and plant, so they cannot drift apart. */
  private placePlot(i: number) {
    const at = plotPlace(i, this.homeTerrainLevel, this.plotsFinished);
    const soil = this.soil[i], plant = this.plants[i];
    if (soil) {
      soil.position.set(at.x, at.field ? 0.104 : at.y - (i < MAIN_PLOTS ? .02 : 0.1), at.z);
      // smaller tap targets keep neighbours apart in the shared raised beds
      soil.scale.setScalar(this.plotsFinished ? (i < MAIN_PLOTS ? .38 : .46) : 1);
      if (this.plotsFinished && i >= MAIN_PLOTS) soil.scale.y = .9;
    }
    if (plant) {
      plant.position.set(at.x, at.field ? MAIN_SOIL_TOP : at.y, at.z);
      if (plant.userData.ownScale) plant.scale.setScalar(plant.userData.ownScale * this.plantScale(i));
    }
  }
  /** Plants fit the bed they grow in. */
  private plantScale(i: number) {
    return this.plotsFinished ? .5 : i >= MAIN_PLOTS ? 0.8 * PLANT_SCALE : PLANT_SCALE;
  }

  private rebuildLawnDetail(pondShape: PondShape) {
    this.lawnDetail?.removeFromParent();
    this.lawnDetail?.traverse(node => { if (node instanceof Mesh) node.geometry.dispose(); });
    const details = new Geo();
    const level = this.homeTerrainLevel, R = level === 3 ? manorGrassOutline : homeOutline(level);
    art.lawnDetail(details, new Rand(4242), R, (x, z) =>
      (level < 3 && landscapeBlocked(x, z)) || this.manorLandscape.covers(x, z) || (pondShape === 1 ? Math.hypot(x - POND_C.x, z - POND_C.z) < 2.3 : inPond(x, z, pondShape, .16)),
    0, this.season);
    this.lawnDetail = this.addGeo(details);
  }

  /** Base / metal / glow parts of a Geo as shadowed meshes. */
  private addGeo(g: Geo, glow: MeshStandardMaterial = this.lanternMat, parent: Object3D = this.scene) {
    const grp = g.toGroup({ glow });
    parent.add(grp);
    return grp;
  }

  private glowSprites: Sprite[] = [];
  private buildLanterns() {
    const hx = (COLS * PITCH) / 2 + 0.48, hz = (ROWS * PITCH) / 2 + 0.48;
    const spots: [number, number][] = [
      [-hx + 0.16, GARDEN_Z - hz + 0.12],
      [hx, GARDEN_Z - hz],
      [hx, GARDEN_Z + hz],
      [-hx, GARDEN_Z + hz],
    ];
    const g = new Geo();
    for (const [x, z] of spots) art.lantern(g, x, z, 0, 0.86);
    this.addGeo(g, this.lanternMat, this.mainGardenGroup);
    const tex = glowTexture();
    for (const [x, z] of spots) {
      const sp = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 }));
      sp.position.set(x, lanternGlowY(0.86), z);
      sp.scale.set(1.2, 1.2, 1);
      this.mainGardenGroup.add(sp);
      this.glowSprites.push(sp);
    }
    for (const [x, z] of [spots[2], spots[0]]) {
      const l = new PointLight('#ffc070', 0, 8, 1.5);
      l.position.set(x, lanternGlowY(0.86), z);
      this.mainGardenGroup.add(l);
      this.lampLights.push(l);
    }
  }

  /** Rope bridges between islands that exist (and to a site where a new island is being built). */
  private bridges = new Group();
  private bridgesKey = '';
  private syncBridges(islands: Island[], building: IslandId | null) {
    const existing = [...islands];
    if (building && !existing.some(i => i.id === building)) existing.push({ ...ISLAND_DESIGN[building], level: 0 });
    const links = linksFor(existing, 'bridge');
    const key = links.map((l) => `${l.id}:${l.manorTerrainLevel ?? 1}`).join(',');
    if (key === this.bridgesKey) return;
    this.bridgesKey = key;
    this.clearGroup(this.bridges);
    const g = new Geo();
    for (const link of links) {
      const { a, b } = linkEnds(link);
      const rows = Math.max(8, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / .55));
      art.ropeBridge(g, [a.x, a.y, a.z], [b.x, b.y, b.z], rows, link.sag,
        t => linkDeckY(link, t), link.raisedLanding ? bridgeLanding(link) : undefined);
    }
    this.addGeo(g, this.lanternMat, this.bridges);
    if (!this.bridges.parent) this.scene.add(this.bridges);
  }
  private buildBridge() {
    // rope bridges between islands (the first one runs off the front-right edge to the little islet)
    this.syncBridges(defaultIslands(), null);
    // the flower islet, built around its own origin inside its group
    const isletGroup = this.islandGroup(FLOWER_ISLET);
    const ir = new Rand(5);
    const m = this.isletTerrain = new Mesh(this.isletGround(1), this.groundMat);
    m.castShadow = true; m.receiveShadow = true;
    isletGroup.add(m);
    // islet beds: 2x2 once islet is opened; expanded 5x4 garden grid when Lv3 moves all beds to the flower islet
    const beds = new Geo();
    for (let i = MAIN_PLOTS; i < PLOTS; i++) { const at = plotPlace(i), c = { x: at.x - ISLET_C.x, z: at.z - ISLET_C.z }; art.bed(beds, ir, c.x, c.z, plotSize(i), 0); }
    this.isletBeds = this.addGeo(beds, this.lanternMat, isletGroup);
    this.isletBeds.visible = false;
    // Lv3 flower islet: 4 separate wooden raised beds (each holding 2x2 plots), cross stone walkway,
    // scarecrow, potting bench, vegetable vine trellis, and stone-post rope rim fence (matching Image 2).
    const lv3Beds = new Geo(), fRand = new Rand(505);
    const { centers, half } = ISLET_BEDS_LV3;
    for (const [bx, bz] of centers) {
      lv3Beds.box(bx, 0, bz, half * 2 - .06, .17, half * 2 - .06, '#6b4630');
      for (const side of [-1, 1]) {
        lv3Beds.box(bx, 0, bz + side * (half - .04), half * 2, .24, .08, fRand.choice([P.woodlight, P.woodmid]));
        lv3Beds.box(bx + side * (half - .04), 0, bz, .08, .24, half * 2 - .16, fRand.choice([P.woodlight, P.woodmid]));
        for (const s2 of [-1, 1]) lv3Beds.box(bx + side * (half - .03), 0, bz + s2 * (half - .03), .12, .29, .12, P.wooddark);
      }
      for (let k = 0; k < 5; k++) {
        const fz = bz + (k - 2) * .24;
        lv3Beds.cyl([bx - half + .14, .175, fz], [bx + half - .14, .175, fz], .025, '#5a3a27', 5);
      }
    }
    // Cross-shaped pale stone walkway between the four beds
    const walk: PavingStone[] = [];
    for (let k = -5; k <= 5; k++) {
      for (const [sx, sz] of k ? [[0, k * .4], [k * .4, 0]] : [[0, 0]]) {
        walk.push({ x: sx + fRand.uniform(-.03, .03), z: sz + fRand.uniform(-.03, .03), r: .2 });
      }
    }
    paveStones(lv3Beds, fRand, walk);
    // Everything else stands on the rim, outside the dog's ring around the beds.
    const rim = (a: number, inset = .34): [number, number] => {
      const d = isletOutline(a) * 1.4 - inset;
      return [Math.cos(a) * d, Math.sin(a) * d];
    };
    const [sx, sz] = rim(-1.75);
    lv3Beds.cyl([sx, 0, sz], [sx, .92, sz], .042, P.wooddark, 6);
    lv3Beds.cyl([sx - .34, .66, sz], [sx + .34, .66, sz], .032, P.woodmid, 6);
    lv3Beds.box(sx, .42, sz, .26, .32, .14, '#c89b5e');
    lv3Beds.ell(sx, .86, sz, .12, .12, .12, '#e8cfa2', 7, 4);
    lv3Beds.cyl([sx, .93, sz], [sx, .96, sz], .22, '#b98f4c', 9);
    lv3Beds.cyl([sx, .96, sz], [sx, 1.08, sz], .12, '#c79d58', 8);
    const [kx, kz] = rim(-2.98, .38);
    lv3Beds.box(kx, .30, kz, .30, .05, .62, P.woodlight, .16);
    for (const s of [-.24, .24]) lv3Beds.box(kx, 0, kz + s, .24, .30, .06, P.wooddark);
    lv3Beds.cyl([kx, .35, kz - .12], [kx, .48, kz - .12], .07, P.terra, 7, .09);
    // Climbing trellis along the back rim
    const [tx0, tz0] = rim(-1.42, .30), [tx1, tz1] = rim(-1.02, .30);
    for (const [x, z] of [[tx0, tz0], [tx1, tz1]]) lv3Beds.cyl([x, 0, z], [x, 1.05, z], .04, P.wooddark, 6);
    for (const y of [.35, .68, 1.0]) lv3Beds.cyl([tx0, y, tz0], [tx1, y, tz1], .022, P.woodmid, 5);
    for (let k = 0; k < 9; k++) {
      const t = (k + .5) / 9, x = tx0 + (tx1 - tx0) * t, z = tz0 + (tz1 - tz0) * t;
      const y = .28 + (k * 37 % 10) * .07;
      leafyBush(lv3Beds, fRand, [x, y, z], [.13, .16, .09]);
      lv3Beds.ell(x, y + .08, z + .11, .05, .05, .04, k % 2 ? P.yellow : '#e8873f', 6, 3);
    }
    // Stone bollards, rope and flowers around the open front
    let last: [number, number] | null = null;
    for (let i = 0; i < 9; i++) {
      const a = -.28 + i * .35, [x, z] = rim(a, .30);
      lv3Beds.box(x, 0, z, .16, .36, .16, '#dfd7c5');
      lv3Beds.box(x, .36, z, .20, .06, .20, '#ebe4d5');
      if (last) lv3Beds.cyl([last[0], .30, last[1]], [x, .30, z], .02, P.rope, 5);
      last = [x, z];
      const [fx, fz] = rim(a + .17, .36);
      if (i < 8) flowerDrift(lv3Beds, fRand, fx, fz, 3, .11);
    }
    const [lx, lz] = rim(-.52);
    art.lantern(lv3Beds, lx, lz, 0, .72);
    this.isletBedsLv3 = this.addGeo(lv3Beds, this.lanternMat, isletGroup);
    this.isletBedsLv3.visible = false;
    this.isletLantern = new PointLight('#ffcf95', 0, 4.2, 2);
    this.isletLantern.position.set(lx, lanternGlowY(.72), lz);
    this.isletBedsLv3.add(this.isletLantern);
  }
  private isletTerrain!: Mesh;
  private isletGround(k: number) {
    const islet = new Geo();
    art.island(islet, k === 1 ? isletOutline : a => isletOutline(a) * k, 0, 0, 0, 2.6 * k, 990, this.season, { vines: 10, pillars: 9, stones: k === 1 ? 28 : 18 });
    return islet.geometry('all')!;
  }
  private buildGardenIslet() {
    if (this.islandGroups.has(GARDEN_ISLET)) return;
    const { ground, detail } = gardenIslet(this.season, TREE_BY_SEASON[this.season]);
    const group = this.islandGroup(GARDEN_ISLET);
    const land = new Mesh(ground.geometry('all')!, this.groundMat);
    land.castShadow = land.receiveShadow = true;
    group.add(land);
    this.addGeo(detail, this.lanternMat, group);
  }
  private isletBeds!: Group;
  private isletBedsLv3!: Group;
  private isletLantern!: PointLight;


  private distantScenery = new Group();
  private farIslet = new Group();
  /** The purely decorative far islets (not the lighthouse): hidden while the port fills the view. */
  private backgroundIslets: Group | null = null;
  private buildDistant() {
    const g = new Geo(), r = new Rand(77), lg = new Geo();
    const leaves = TREE_BY_SEASON[this.season];
    const isl = (x: number, y: number, z: number, s: number, seed: number, into = g) => {
      const R = (a: number) => (4 * s) * (1 + 0.08 * Math.sin(a * 3 + seed)) * Math.hypot(Math.cos(a), 0.85 * Math.sin(a));
      art.island(into, R, x, z, y, 3.6 * s, seed, this.season, { vines: 8, pillars: 10, stones: 22 });
    };
    // the lighthouse island and its tree: the keeper's cottage belongs to LighthouseScene
    const lighthouseSite = ISLAND_DESIGN.lighthouse.at;
    art.island(lg, lighthouseGrassRadius, lighthouseSite.x, lighthouseSite.z, lighthouseSite.y, 3.96, 11, this.season,
      { vines: 8, pillars: 10, stones: 22 });
    art.tree(lg, r, -36.4, -31.2, 0.6, leaves, this.season === 'winter', -3);
    const lighthouseIsle = lg.toGroup({ glow: this.windowMat, cast: false, receive: false });
    lighthouseIsle.traverse((o) => { o.userData.lighthouse = true; });
    this.lighthouseIsle = lighthouseIsle;
    this.distantScenery.add(lighthouseIsle);
    // The bare far islet behind the farm, until the finished manor's garden islet takes its place.
    const far = new Geo();
    isl(31, -6, -33, 0.9, 23, far);
    art.tree(far, r, 31, -33, 0.9, leaves, this.season === 'winter', -6);
    art.tree(far, r, 33, -32, 0.6, leaves, this.season === 'winter', -6);
    this.farIslet.add(far.toGroup({ cast: false, receive: false }));
    this.distantScenery.add(this.farIslet);
    isl(38, -4, 8, 0.7, 31);
    art.tree(g, r, 38, 8, 0.7, leaves, this.season === 'winter', -4);
    isl(-38, -8, 16, 0.8, 47);
    for (let k = 0; k < 3; k++) art.shrub(g, r, -38 + r.uniform(-1, 1), 16 + r.uniform(-1, 1), 2, -8);
    const grp = g.toGroup({ glow: this.windowMat, cast: false, receive: false });
    this.backgroundIslets = grp;
    this.distantScenery.add(grp);
    this.scene.add(this.distantScenery);
    this.distantScenery.add(this.lighthouse.group);
  }

  /** Real weather (or null for none): particles, sky, fog, wind. */
  demoMode = false;
  private weatherSet = false;
  setWeather(kind: WeatherKind | null, wind = 0, immediate = false) {
    const wet = ['drizzle', 'rain', 'heavy', 'thunder', 'sleet', 'hail'];
    if (this.weatherKind && wet.includes(this.weatherKind) && (!kind || !wet.includes(kind))) this.dog.shake();
    this.weatherKind = kind;
    if (immediate || !this.weatherSet) {
      // first weather after opening the page: show it right away instead of fading in
      this.weatherSet = true;
      this.overcast = kind ? OVERCAST[kind] : 0;
      this.snowCover = kind === 'snow' ? 0.42 : kind === 'sleet' || kind === 'hail' ? 0.12 : 0;
      surface.snow.value = this.snowCover / 0.42 * 0.85;
    }
    this.wind = wind;
    this.wfx.set(kind, wind, this.low);
    this.pond.setRain(kind === 'heavy' || kind === 'thunder' ? 14 : kind === 'rain' || kind === 'sleet' || kind === 'hail' ? 8 : kind === 'drizzle' ? 3 : 0);
    this.applyTime(true);
  }
  get weather() { return this.weatherKind; }

  private buildPlots() {
    for (let i = 0; i < PLOTS; i++) {
      const mat = new MeshStandardMaterial({ color: '#5c3d29', flatShading: true, roughness: 1 });
      const sz = plotSize(i);
      // Main plots are not drawn as squares: the sand field is one piece. Each plot only shows a soft round
      // damp patch under its plant when watered (and a faint one when hovered); tapping uses the pick proxy.
      const g = i < MAIN_PLOTS ? new CircleGeometry(0.47, 20).rotateX(-Math.PI / 2) : jitter(new BoxGeometry(sz, 0.2, sz, 2, 1, 2), 0.02, rng(i + 1), true);
      if (i < MAIN_PLOTS) { mat.transparent = true; mat.opacity = 0; mat.depthWrite = false; mat.alphaMap = DAMP_ALPHA; }
      const m = new Mesh(g, mat);
      const c = this.plotCenter(i);
      m.position.set(c.x, i < MAIN_PLOTS ? 0.104 : c.y - 0.1, c.z);
      if (i >= MAIN_PLOTS) m.visible = false;
      m.receiveShadow = true;
      m.userData.plot = i;
      // an invisible, larger tap target so the smaller beds stay as easy to hit on a phone
      const pick = i < MAIN_PLOTS ? PLOT_PICK : 0.86;
      const proxy = new Mesh(new BoxGeometry(pick, 0.24, pick), PICK_MAT);
      proxy.position.y = 0.02; proxy.userData.plot = i;
      m.add(proxy);
      this.scene.add(m);
      this.soil.push(m);
      this.soilMats.push(mat);
    }
  }

  // ---------- plots, plants, signs ----------
  setSoil(i: number, state: 'dry' | 'wet' | 'empty') {
    let c = state === 'wet' ? '#4c3121' : '#5c3d29'; // darker, damp earth (only visible when watered or hovered) // the damp patch colour (only visible when watered or hovered)
    if (this.frost && state !== 'empty') c = '#c9d7e4';
    // the colour eases toward the new state (watering darkens the soil gradually)
    const target = (this.soilTarget[i] ??= new Color(c));
    if (!this.soilInit[i]) { this.soilMats[i].color.set(c); this.soilInit[i] = true; }
    target.set(c);
    this.soilMats[i].emissive.set(i === this.hover ? '#3a2a10' : '#000000');
    if (i < MAIN_PLOTS) { this.soilWet[i] = state === 'wet'; this.soilMats[i].opacity = this.plotOpacity(i); }
  }

  highlight(i: number) {
    if (this.hover === i) return;
    const old = this.hover;
    this.hover = i;
    if (old >= 0) { this.soilMats[old].emissive.set('#000000'); if (old < MAIN_PLOTS) this.soilMats[old].opacity = this.plotOpacity(old); }
    if (i >= 0) { this.soilMats[i].emissive.set('#4a3510'); if (i < MAIN_PLOTS) this.soilMats[i].opacity = this.plotOpacity(i); }
  }

  setIsletOpen(open: boolean) {
    for (let i = MAIN_PLOTS; i < PLOTS; i++) this.soil[i].visible = open;
    if (this.isletBeds) this.isletBeds.visible = open;
    this.isletBadge.visible = !open;
  }

  setFrost(on: boolean) { this.frost = on; }

  private pops: { obj: Object3D; t0: number; from: number; base: number; dur: number }[] = [];
  /** `pop`: 'new' springs up from the soil, 'grow' a small bounce on a new stage, 'bloom' a bigger one with a burst of petals. */
  setPlant(i: number, obj: Object3D | null, height = 0.5, tilt = 0, pop: 'new' | 'grow' | 'bloom' | null = null, colors: string[] = []) {
    this.plantTilt[i] = tilt;
    const old = this.plants[i];
    if (old) {
      this.scene.remove(old);
      old.traverse((o) => { if ((o as Mesh).geometry) (o as Mesh).geometry.dispose(); });
      this.plantSway = this.plantSway.filter((s) => s.obj !== old);
    }
    this.plants[i] = obj;
    if (!obj) return;
    const c = this.plotCenter(i);
    this.placePlot(i);
    obj.userData.ownScale = obj.scale.x;
    obj.scale.multiplyScalar(this.plantScale(i));
    obj.userData.plot = i;
    this.scene.add(obj);
    this.plantSway.push({ obj, phase: i * 1.7, amp: 0.02 + Math.min(0.03, height * 0.02), tilt } as never);
    if (pop) {
      const base = obj.scale.x;
      this.pops.push({ obj, t0: this.t, base, from: pop === 'new' ? 0.15 : pop === 'bloom' ? 0.7 : 0.85, dur: pop === 'new' ? 0.55 : 0.45 });
      obj.scale.setScalar(base * (pop === 'new' ? 0.15 : 0.85));
      if (pop === 'bloom') this.burst(new Vector3(c.x, c.y + height * 0.8, c.z), colors.length ? colors : ['#ffd1dc', '#fff3c4'], 16, 0.5, 1.4);
      if (pop === 'new') this.burst(new Vector3(c.x, c.y + 0.05, c.z), ['#6b4a32', '#8c6645', '#5a3d27'], 10, 0.25, 1.0);
    }
  }

  setSigns(list: { id: string; plot: number; text: string; unread: boolean; fill?: string; trim?: string; ink?: string; accent?: string; mark?: 'none' | 'dot' | 'leaf' }[]) {
    for (const c of [...this.signs.children]) { this.signs.remove(c); c.traverse((o) => { const m = o as Mesh; if (m.geometry) m.geometry.dispose(); }); }
    for (const s of list) {
      const g = new Group();
      const trim = s.trim || '#a8743f';
      const accent = s.accent || trim;
      const wood = new MeshStandardMaterial({ color: trim, flatShading: true, roughness: 0.9 });
      const post = new Mesh(new BoxGeometry(0.06, 0.5, 0.06), wood);
      post.position.y = 0.25;
      const tex = signTexture(s.text, s.fill || '#f3e3c3', trim, s.ink || '#5a3b22');
      const board = new Mesh(new BoxGeometry(0.62, 0.42, 0.05), [wood, wood, wood, wood, new MeshStandardMaterial({ map: tex, roughness: 0.9 }), wood]);
      board.position.y = 0.6;
      board.rotation.x = -0.12;
      post.castShadow = board.castShadow = true;
      g.add(post, board);
      if (s.mark === 'leaf') {
        const leaf = new Mesh(new ConeGeometry(0.045, 0.08, 5), new MeshStandardMaterial({ color: accent, flatShading: true }));
        leaf.position.set(-0.24, 0.84, 0.02);
        leaf.rotation.z = 0.7;
        g.add(leaf);
      } else if (s.mark === 'dot') {
        const drop = new Mesh(new SphereGeometry(0.035, 8, 6), new MeshStandardMaterial({ color: accent, flatShading: true }));
        drop.position.set(0.22, 0.8, 0.04);
        g.add(drop);
      }
      if (s.unread) {
        const heart = new Mesh(new OctahedronGeometry(0.09, 0), new MeshStandardMaterial({ color: '#ff6b8a', emissive: '#ff3d6a', emissiveIntensity: 0.6, flatShading: true }));
        heart.position.y = 0.98;
        heart.userData.bob = true;
        g.add(heart);
      }
      const c = this.plotCenter(s.plot), sz = plotSize(s.plot);
      g.position.set(c.x + sz * 0.42, c.y, c.z + sz * 0.42);
      g.rotation.y = -0.35;
      g.userData.sign = s.id; g.userData.plot = s.plot;
      g.traverse((o) => { o.userData.sign = s.id; o.userData.plot = s.plot; });
      this.signs.add(g);
    }
  }

  splash(i: number) {
    const c = this.plotCenter(i);
    const g = new Group();
    const mat = new MeshStandardMaterial({ color: '#8fd3ff', emissive: '#4aa8e8', emissiveIntensity: 0.5, transparent: true, opacity: 0.9 });
    const vy: number[] = [];
    for (let k = 0; k < 14; k++) {
      const d = new Mesh(new OctahedronGeometry(0.045, 0), mat);
      d.position.set((Math.random() - 0.5) * 0.7, 1.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.7);
      vy.push(-1.5 - Math.random() * 2);
      g.add(d);
    }
    g.position.set(c.x, c.y, c.z);
    this.scene.add(g);
    this.fx.push({ obj: g, t: 0, life: 0.9, vy });
  }

  // ---------- pond, problems, visitors, decorations, hiding spots ----------
  setFish(list: { id: string; kind: FishKind; at: number }[], now: number, hungry: boolean, dirty: boolean, algae: boolean) {
    this.pond.setFish(list, now);
    this.pond.setState(hungry, dirty, algae);
  }

  setPlotMarks(list: { plot: number; kind: PlotMark }[], plantHeight: (i: number) => number) {
    const key = list.map((m) => `${m.plot}${m.kind}${Math.round(plantHeight(m.plot) * 10)}`).join(',');
    if (this.plotMarks.userData.key === key) return;
    this.plotMarks.userData.key = key;
    this.clearGroup(this.plotMarks);
    for (const m of list) {
      const s = new Sprite(markMaterial(m.kind));
      const c = m.plot === POND ? this.pond.group.position : this.plotCenter(m.plot);
      s.position.set(c.x, c.y + (m.plot === POND ? 0.7 : Math.max(0.55, plantHeight(m.plot) + 0.28)), c.z);
      s.scale.setScalar(m.kind === 'thirsty' || m.kind === 'hungry' ? 0.5 : 0.42);
      s.renderOrder = 9;
      s.userData = { mark: m.kind, plot: m.plot, bob: s.position.y };
      this.plotMarks.add(s);
    }
  }

  setProblems(list: { id: string; kind: ProblemKind; target: number }[], plantHeight: (i: number) => number) {
    const key = list.map((p) => p.id).join(',');
    if (this.problems.userData.key === key) return;
    this.problems.userData.key = key;
    // problems that just went away vanish with a little puff
    const keep = new Set(list.map((p) => p.id));
    for (const g of this.problems.children) {
      const id = g.userData.pid as string;
      if (id && !keep.has(id) && this.problemsReady) {
        if (g.userData.birdAt) {
          const flight = seedBird(); flight.position.copy(g.userData.birdAt);
          flight.userData.flight = 0; this.birdFlights.add(flight);
        }
        const b = g.children[g.children.length - 1];
        this.burst(b.position.clone().add(new Vector3(0, -0.3, 0)), ['#dfe6c9', '#b9c79a', '#f4f1e4'], 12, 0.6, 0.9);
      }
    }
    this.problemsReady = true;
    this.clearGroup(this.problems);
    for (const p of list) {
      const g = new Group();
      let pos: Vector3;
      if (p.target === POND) pos = this.pond.group.position.clone().setY(0.9);
      else if (p.target === ALL) pos = this.plotsFinished ? this.isletAt.clone().setY(this.isletAt.y + 2.2) : new Vector3(0, 2.6, GARDEN_Z);
      else {
        const c = this.plotCenter(p.target);
        const m = p.kind === 'bird' ? seedBird(p.id) : problemModel(p.kind, p.id.length * 31 + p.target, plantHeight(p.target));
        if (p.kind === 'bird') g.userData.birdAt = c.clone();
        m.position.copy(c);
        g.add(m);
        pos = c.clone().setY(c.y + Math.max(0.7, plantHeight(p.target) + 0.25));
      }
      const b = badge(({ aphids: '虫', weeds: '草', snail: '蜗', mildew: '病', bird: '鸟', rabbit: '兔', squirrel: '鼠', frost: '霜', fallen: '倒', dirty: '浊', algae: '藻' } as Record<string, string>)[p.kind], '#e0613f');
      b.position.copy(pos);
      b.userData.bob = pos.y;
      g.add(b);
      g.traverse((o) => { o.userData.problem = p.id; });
      g.userData.pid = p.id;
      g.userData.plot = p.target;
      this.problems.add(g);
    }
  }

  setHappenings(list: { id: string; kind: HappeningKind; claimable: boolean }[], bloomPlots: number[], night: boolean) {
    const key = list.map((h) => h.id + (h.claimable ? '+' : '')).join(',') + '|' + bloomPlots.join('.') + (night ? 'n' : 'd');
    if (this.visitors.userData.key === key) return;
    this.visitors.userData.key = key;
    this.clearGroup(this.visitors);
    for (const h of list) {
      let o: Object3D | null = null;
      switch (h.kind) {
        case 'rainbow': o = rainbow(); o.position.set(-4, -6, -38); o.rotation.y = 0.25; break;
        case 'fireflies': if (night) o = fireflies(); break;
        case 'migrants': o = flock(7); o.userData.orbit = 9; break;
        case 'bees': o = bees(); o.userData.bees = true; break;
        case 'dig': if (h.claimable) {
          o = giftBox(); o.scale.setScalar(0.6); o.traverse((c) => { delete c.userData.gift; });
          const spots = [[5.4, 1.6], [-1.8, 5.8], [3.6, -4.6], [-6.2, 1.8]];
          const [x, z] = spots[h.id.length % spots.length];
          o.position.set(x, 0, z);
          const b = badge('宝', '#e8a33a', 0.4); b.position.set(0, 0.95, 0); o.add(b);
        } break;
        case 'rain': case 'storm': o = rain(h.kind === 'storm' ? 900 : 450); o.userData.rain = true; break;
      }
      if (!o) continue;
      o.traverse((c) => { c.userData.happening = h.id; });
      this.visitors.add(o);
    }
    // butterflies dance over open flowers during the day
    if (!night) {
      const cols = ['#ffd24a', '#ffffff', '#ff9ac0', '#9fd0ff'];
      bloomPlots.slice(0, 5).forEach((i, k) => {
        const b = butterfly(cols[k % cols.length]);
        b.userData.flutter = i;
        b.userData.phase = k * 1.9;
        this.visitors.add(b);
      });
    }
  }

  setQuestMarks(m: { mound?: IslandPoint; chest?: IslandPoint }) {
    const key = JSON.stringify([this.homeTerrainLevel, m]);
    if (key === this.questKey) return;
    this.questKey = key;
    if (!this.questMarks.parent) this.scene.add(this.questMarks);
    this.clearGroup(this.questMarks);
    const at = m.mound ?? m.chest;
    if (!at) return;
    const { x, y, z } = pointWorld(at, this.homeTerrainLevel);
    if (m.mound) {
      // a little heap of fresh earth with a corner of old wood showing, and a slow glint above it
      const g = new Geo(), r = new Rand(17);
      g.ell(x, 0.01, z, 0.36, 0.09, 0.3, P.soil2, 9, 3);
      for (let k = 0; k < 7; k++) g.ell(x + r.uniform(-0.3, 0.3), 0.04, z + r.uniform(-0.25, 0.25), r.uniform(0.04, 0.08), 0.035, r.uniform(0.04, 0.07), r.choice([P.soil, P.soil2, '#8a6a45']), 6, 3);
      g.box(x + 0.08, 0.04, z - 0.04, 0.22, 0.07, 0.05, P.wooddark, 0.5);
      g.box(x + 0.17, 0.05, z - 0.03, 0.03, 0.06, 0.055, '#b0864a', 0.5);
      const heap = g.toGroup({ glow: this.lanternMat, cast: true, receive: true });
      heap.position.y = y;
      this.questMarks.add(heap);
      heap.traverse((o) => { o.userData.questMound = true; });
      const glint = sparkle('#ffe59a'); glint.position.set(x + 0.1, y + 0.35, z); glint.scale.setScalar(0.55); glint.userData.glint = 0.35;
      this.questMarks.add(glint);
    }
    if (m.chest) {
      const c = decorModel('ancient_chest', 3, this.lanternMat);
      c.position.set(x, y, z); c.rotation.y = -0.6;
      c.traverse((o) => { o.userData.questChest = true; });
      this.questMarks.add(c);
      const glint = sparkle('#ffe59a'); glint.position.set(x, y + 0.75, z); glint.scale.setScalar(0.5); glint.userData.glint = 0.75;
      this.questMarks.add(glint);
    }
  }

  /** Draws the quest objects this member can tap; each carries its mark id for picking. */
  setQuestObjects(marks: QuestMark[]) {
    const key = JSON.stringify([this.homeTerrainLevel, marks.map((k) => [k.id, k.kind, k.at])]);
    if (key === this.questObjects.userData.key) return;
    this.questObjects.userData.key = key;
    if (!this.questObjects.parent) this.scene.add(this.questObjects);
    this.clearGroup(this.questObjects);
    marks.forEach((k, i) => {
      const w = toWorld(manorIslandPose(k.at.island, this.homeTerrainLevel), k.at.x, k.at.z);
      // the pond bottle floats on the water; everything else lies on the grass
      const y = w.y + (k.kind === 'drift_bottle' ? 0.13 : placementElevation(k.at.island, k.at.x, k.at.z));
      const o = questObjectModel(k.kind, i + 3);
      o.position.set(w.x, y, w.z);
      o.rotation.y = k.kind === 'rainbow' ? -0.35 : 0.4 + i;
      if (k.kind === 'drift_bottle') o.userData.bob = y;
      o.traverse((c) => { c.userData.questObject = k.id; });
      this.questObjects.add(o);
      if (k.kind !== 'rainbow') {
        const glint = sparkle('#ffe59a'), h = k.kind === 'letter_mound' ? 0.55 : 0.45;
        glint.position.set(w.x, y + h, w.z); glint.scale.setScalar(0.6); glint.userData.glint = y + h;
        glint.traverse((c) => { c.userData.questObject = k.id; });
        this.questObjects.add(glint);
      }
    });
  }

  private decorList: Parameters<World['setDecor']>[0] = [];
  setDecor(list: { id: string; kind: DecorKind; island?: IslandId; x: number; z: number; rot: number }[]) {
    const key = this.homeTerrainLevel + ':' + list.map((d) => `${d.id}${d.island}${d.x}${d.z}${d.rot}`).join(',');
    if (this.decor.userData.key === key) return;
    this.decor.userData.key = key; this.decorList = list;
    this.clearGroup(this.decor);
    const redo = () => { this.decor.userData.key = ''; this.setDecor(this.decorList); };
    for (const d of list) {
      const glb = MODEL_DECOR.has(d.kind) ? cachedModel(`decor/${d.kind}`, redo) : null;
      const m = glb ? glb.clone(true) : decorModel(d.kind, d.id.length * 13 + 1, this.lanternMat);
      const w = toWorld(manorIslandPose(d.island ?? HOME, this.homeTerrainLevel), d.x, d.z);
      m.position.set(w.x, w.y + placementElevation(d.island ?? HOME, d.x, d.z), w.z);
      m.rotation.y = d.rot + ISLAND_DESIGN[d.island ?? HOME].rot;
      m.traverse((o) => { o.userData.decor = d.id; });
      this.decor.add(m);
    }
  }

  // ---------- trees on the grass ----------
  private trees = new Group();
  private problemsReady = false;
  private treeShake = new Map<string, number>();
  private petalFx: { m: Mesh; v: Vector3; t: number; spin: number; ground?: number }[] = [];
  private treeList: Parameters<World['setTrees']>[0] = [];
  setTrees(list: { id: string; kind: TreeKind; island?: IslandId; x: number; z: number; stage: 0 | 1 | 2; ready: boolean }[]) {
    const key = this.homeTerrainLevel + ':' + list.map((t) => `${t.id}:${t.stage}:${t.ready ? 1 : 0}:${t.island ?? HOME}:${t.x}:${t.z}`).join('|');
    if (this.trees.userData.key === key) return;
    this.trees.userData.key = key; this.treeList = list;
    const redo = () => { this.trees.userData.key = ''; this.setTrees(this.treeList); };
    const at = (t: { island?: IslandId; x: number; z: number }) => toWorld(manorIslandPose(t.island ?? HOME, this.homeTerrainLevel), t.x, t.z);
    this.seasonFx?.setTrees(list.map((t) => ({ x: at(t).x, z: at(t).z, stage: t.stage, kind: t.kind })));
    this.clearGroup(this.trees);
    for (const t of list) {
      const holder = new Group();
      const point = at(t);
      holder.position.set(point.x, point.y + placementElevation(t.island ?? HOME, t.x, t.z), point.z);
      // grown and young trees use the models in every season (winter adds snow cover on the canopy); saplings stay code-built
      const glb = t.stage ? cachedModel(`trees/${t.kind}`, redo, (o) => prepareTreeModel(o, t.kind, this.season)) : null;
      const m = glb ? glb.clone(true) : treeModel(t.kind, t.stage, t.id.length * 31 + t.id.charCodeAt(0), this.season);
      if (glb) m.scale.setScalar(TREE_MODEL_SCALE[t.stage]);
      m.rotation.y = (t.id.charCodeAt(t.id.length - 1) % 12) * 0.5;
      holder.add(m);
      if (t.ready) {
        const b = badge('摇', '#e88aa8', 0.5);
        b.position.y = treeTop(t.stage) + 0.3;
        b.userData.bob = b.position.y;
        holder.add(b);
      }
      holder.traverse((o) => { o.userData.tree = t.id; });
      holder.userData.sway = t.stage;
      this.trees.add(holder);
    }
  }
  /** A little burst of petals/crumbs at `at` that flutter down and fade. */
  burst(at: Vector3, colors: string[], n = 14, spread = 0.4, up = 1.2) {
    for (let k = 0; k < n; k++) {
      const mat = new MeshStandardMaterial({ color: colors[k % colors.length], flatShading: true, side: DoubleSide, transparent: true });
      const m = new Mesh(new PlaneGeometry(0.075, 0.05), mat);
      const a = Math.random() * Math.PI * 2;
      m.position.copy(at);
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      this.scene.add(m);
      this.petalFx.push({ m, v: new Vector3(Math.cos(a) * spread * (0.5 + Math.random()), up * (0.6 + Math.random() * 0.6), Math.sin(a) * spread * (0.5 + Math.random())), t: 1.6, spin: 3 + Math.random() * 5 });
    }
  }
  private heartFx: { s: Sprite; t: number; x: number }[] = [];
  /** Hearts floating up from `at` (petting the dog). */
  hearts(at: Vector3, n = 3) {
    const mat = heartMat();
    for (let k = 0; k < n; k++) {
      const s = new Sprite(mat.clone());
      s.scale.setScalar(0.32);
      s.position.copy(at).add(new Vector3((Math.random() - 0.5) * 0.4, 0.6 + k * 0.05, (Math.random() - 0.5) * 0.4));
      s.renderOrder = 11;
      this.scene.add(s);
      this.heartFx.push({ s, t: -k * 0.18, x: Math.random() * 6 });
    }
  }
  /** Where a world point lands on screen (CSS pixels), for flying UI effects. */
  toScreen(p: Vector3) {
    const v = p.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }
  plantTop(i: number) { const c = this.plotCenter(i); return new Vector3(c.x, c.y + 0.7, c.z); }

  /** Shake a tree: it wobbles and petals / leaves / oranges tumble out. */
  shakeTree(id: string, kind: TreeKind) {
    this.treeShake.set(id, this.t);
    const holder = this.trees.children.find((o) => o.userData.tree === id);
    if (!holder) return;
    const cols = kind === 'sakura' ? ['#f9c5d5', '#f6b0c8', '#fde0ea'] : kind === 'maple' ? ['#d9682f', '#c8452e', '#e08a3a'] : ['#f39c32', '#5f8f3e', '#f7a93e'];
    for (let k = 0; k < 26; k++) {
      const mat = new MeshStandardMaterial({ color: cols[k % cols.length], flatShading: true, side: DoubleSide, transparent: true });
      const m = new Mesh(new PlaneGeometry(0.09, 0.06), mat);
      const a = Math.random() * Math.PI * 2, d = Math.random() * 0.9;
      m.position.set(holder.position.x + Math.cos(a) * d, holder.position.y + 1.4 + Math.random() * 1.0, holder.position.z + Math.sin(a) * d);
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      this.scene.add(m);
      this.petalFx.push({ m, v: new Vector3(Math.cos(a) * 0.4, 0.5 + Math.random() * 0.6, Math.sin(a) * 0.4), t: 0, spin: 2 + Math.random() * 4, ground: holder.position.y });
    }
  }
  private animateTrees(t: number, dt: number) {
    for (const p of this.pops) {
      const k = Math.min(1, (t - p.t0) / p.dur);
      const c1 = 1.70158, c3 = c1 + 1, e = 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; // ease-out-back
      p.obj.scale.setScalar(p.base * (p.from + (1 - p.from) * e));
    }
    this.pops = this.pops.filter((p) => t - p.t0 < p.dur && p.obj.parent);
    for (const h of this.heartFx) {
      h.t += dt;
      const k = Math.max(0, h.t);
      h.s.position.y += dt * 0.7 * (h.t > 0 ? 1 : 0);
      h.s.position.x += Math.sin(t * 4 + h.x) * dt * 0.15;
      (h.s.material as SpriteMaterial).opacity = h.t < 0 ? 0 : Math.min(1, k * 5) * Math.max(0, 1 - k / 1.4);
    }
    for (const h of this.heartFx.filter((x) => x.t > 1.4)) { this.scene.remove(h.s); (h.s.material as SpriteMaterial).dispose(); }
    this.heartFx = this.heartFx.filter((x) => x.t <= 1.4);
    this.soilMats.forEach((m, i) => { const tg = this.soilTarget[i]; if (tg) m.color.lerp(tg, Math.min(1, dt * 2.2)); });
    for (const h of this.trees.children) {
      const t0 = this.treeShake.get(h.userData.tree);
      const since = t0 === undefined ? 9 : t - t0;
      const shake = since < 1.4 ? Math.sin(since * 28) * 0.07 * (1 - since / 1.4) : 0;
      const tree = h.children[0];
      tree.rotation.z = Math.sin(t * 0.8 + h.position.x) * 0.012 * (1 + this.wind * 0.08) + shake;
      tree.rotation.x = Math.cos(t * 0.6 + h.position.z) * 0.008 * (1 + this.wind * 0.08) + shake * 0.6;
      for (const c of h.children) if (typeof c.userData.bob === 'number') c.position.y = c.userData.bob + Math.sin(t * 2.6 + h.position.x) * 0.06;
    }
    for (const f of this.petalFx) {
      f.t += dt;
      f.v.y -= 1.2 * dt;
      f.v.multiplyScalar(1 - 0.9 * dt);
      f.m.position.addScaledVector(f.v, dt);
      const ground = (f.ground ?? 0) + .02;
      if (f.m.position.y < ground) { f.m.position.y = ground; f.v.set(0, 0, 0); }
      f.m.rotation.x += f.spin * dt * (f.m.position.y > 0.03 ? 1 : 0);
      (f.m.material as MeshStandardMaterial).opacity = Math.min(1, Math.max(0, 3.5 - f.t));
    }
    for (const f of this.petalFx.filter((x) => x.t > 3.5)) { this.scene.remove(f.m); f.m.geometry.dispose(); (f.m.material as MeshStandardMaterial).dispose(); }
    this.petalFx = this.petalFx.filter((x) => x.t <= 3.5);
  }

  private ghost: Object3D | null = null;
  /** A see-through preview of what is being placed; `stage` shows a tree that is being moved at its real size. */
  previewDecor(kind: DecorKind | `tree:${TreeKind}` | null, x = 0, z = 0, rot = 0, ok = true, stage: 0 | 1 | 2 = 0) {
    const key = kind && kind.startsWith('tree:') ? `${kind}:${stage}` : kind;
    if (this.ghost && (!key || this.ghost.userData.kind !== key)) { this.scene.remove(this.ghost); this.ghost = null; }
    if (!kind) return;
    if (!this.ghost) {
      this.ghost = kind.startsWith('tree:') ? this.treeGhost(kind.slice(5) as TreeKind, stage) : decorModel(kind as DecorKind, 1, this.lanternMat);
      this.ghost.userData.kind = key;
      this.ghost.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.material = (m.material as MeshStandardMaterial).clone(); (m.material as MeshStandardMaterial).transparent = true; (m.material as MeshStandardMaterial).opacity = 0.6; m.castShadow = false; } });
      this.scene.add(this.ghost);
    }
    const island = placementIslandAt(this.islands, x, z);
    const local = island && toLocal(island, x, z);
    this.ghost.position.set(x, island && local ? island.at.y + placementElevation(island.id, local.x, local.z) : 0, z);
    this.ghost.rotation.y = rot;
    this.ghost.traverse((o) => { const m = o as Mesh; if (m.isMesh) (m.material as MeshStandardMaterial).emissive?.set(ok ? '#1a4010' : '#601010'); });
  }

  /** The same model `setTrees` shows for this kind and stage (the code-built one until the model has loaded). */
  private treeGhost(kind: TreeKind, stage: 0 | 1 | 2) {
    const glb = stage ? cachedModel(`trees/${kind}`, () => {}, (o) => prepareTreeModel(o, kind, this.season)) : null;
    if (!glb) return treeModel(kind, stage, 1, this.season);
    const m = glb.clone(true);
    m.scale.setScalar(TREE_MODEL_SCALE[stage]);
    const holder = new Group();
    holder.add(m);
    return holder;
  }

  spotPosition(id: string) {
    const spot = SPOT_POS[id];
    if (id === 'chimney') {
      const p = this.home.exteriorPoint(-1.38, 3.72, -.1);
      return { ...spot, p: this.home.group.localToWorld(p) };
    }
    if (id === 'islet') {
      const { x, z } = landscapePosition(landscapeItem('native-tree:islet')!, this.pond.currentShape, this.homeTerrainLevel);
      return { ...spot, p: new Vector3(x, spot.p.y, z) };
    }
    if (id === 'bridge' && this.homeTerrainLevel > 1) {
      const bridge = linksFor(this.islands, 'bridge').find(link => link.id === 'home-islet');
      if (bridge) {
        const { a, b } = linkEnds(bridge), t = .516;
        return { ...spot, p: new Vector3(MathUtils.lerp(a.x, b.x, t), linkDeckY(bridge, t) + BRIDGE_BOARD_HEIGHT, MathUtils.lerp(a.z, b.z, t)) };
      }
    }
    if (id === 'bush' && spot) {
      const item = landscapeItem('native-bush')!;
      const { x, z } = landscapePosition(item, this.pond.currentShape);
      return { ...spot, p: new Vector3(x, spot.p.y, z) };
    }
    if (id !== 'pondstone' || !spot || this.pond.currentLevel < 2) return spot;
    const rim = pondPoint(this.pond.currentShape, 5 * Math.PI / 8, .12);
    const center = pondCenter(this.pond.currentShape);
    return { ...spot, p: new Vector3(center.x + rim.x, .15, center.z + rim.z) };
  }

  /** Hiding spots: markers to pick from (when hiding), or faint sparkles as hints for notes nobody has found. */
  showSpots(ids: string[], mode: 'pick' | 'hint') {
    const key = mode + this.pond.currentShape + ids.join(',');
    if (this.spots.userData.key === key) return;
    this.spots.userData.key = key;
    this.clearGroup(this.spots);
    this.spotsShown = mode === 'pick';
    for (const id of ids) {
      const sp = this.spotPosition(id);
      if (!sp) continue;
      const o = mode === 'pick' ? badge('纸', '#5fa646', id === 'lighthouse' ? 1.6 : 0.5) : sparkle();
      o.position.copy(sp.p).add(new Vector3(0, mode === 'pick' ? 0.35 : 0, 0));
      o.userData.spot = id;
      o.userData.bob = o.position.y;
      o.userData.hint = mode === 'hint';
      this.spots.add(o);
    }
  }

  /** The spot a click landed on (within its radius), if any. */
  spotAt(clientX: number, clientY: number, among: string[]): string | null {
    const pt = this.pickPoint(clientX, clientY);
    if (!pt) return null;
    let best: string | null = null, bestD = Infinity;
    for (const id of among) {
      const sp = this.spotPosition(id);
      if (!sp) continue;
      const d = pt.distanceTo(sp.p);
      if (d <= sp.r && d < bestD) { best = id; bestD = d; }
    }
    return best;
  }

  private setRay(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    this.ray.layers.mask = this.camera.layers.mask;
  }

  async enterHome(): Promise<boolean> {
    await this.home.ensureLoaded();
    await this.home.ensureFurnished();
    if (this.insideHome) return true;
    this.stopFollowingDog();
    this.outdoorCamera = { position:this.camera.position.clone(),target:this.controls.target.clone(),cursor:this.controls.cursor.clone(),
      near:this.camera.near,fov:this.camera.fov,min:this.controls.minDistance,max:this.controls.maxDistance,
      radius:this.controls.maxTargetRadius,background:this.scene.background,view:this.view };
    this.insideHome = true;
    this.spin = false;
    this.home.interactions!.setOpen(this.home.manifest!.entry,true);
    this.home.setIndoor(true);
    this.camera.layers.set(HOME_LAYER);
    // The same garden remains visible through the real windows and balcony.
    this.camera.layers.enable(0);
    this.wfx.group.visible = false;
    for (const light of [this.sun,this.hemi,this.back]) light.layers.enable(HOME_LAYER);
    this.scene.background = new Color('#eee7dc');
    this.camera.near = .008;
    this.camera.fov = 72;
    this.camera.updateProjectionMatrix();
    this.controls.enabled = false;
    this.tween = null;
    this.indoorWalk = new IndoorWalk(this.camera,this.home.navigation!,COTTAGE_AT.rot);
    this.onHomeChange?.(true);
    return true;
  }

  private leavingHome = false;
  get currentHomeRoom(): string { return this.home.navigation?.roomAt(this.camera.position) ?? 'entry'; }

  exitHome(): void {
    if (!this.insideHome || !this.outdoorCamera) return;
    const saved = this.outdoorCamera;
    this.insideHome = false;
    this.indoorWalk?.clear();
    this.indoorWalk = null;
    this.controls.enabled = true;
    this.home.shellHeld = true; // the camera flies out through the walls: show the shell once it is outside
    this.leavingHome = true;
    this.home.setIndoor(false);
    this.home.interactions!.setOpen(this.home.manifest!.entry,false);
    this.camera.layers.set(0);
    this.wfx.group.visible = true;
    this.scene.background = saved.background;
    this.camera.near = saved.near;
    this.camera.fov = saved.fov;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = saved.min;
    this.controls.maxDistance = saved.max;
    this.controls.maxTargetRadius = saved.radius;
    this.controls.cursor.copy(saved.cursor);
    this.view = saved.view;
    this.tween = {t:0,dur:.8,from:this.camera.position.clone(),to:saved.position,fromT:this.controls.target.clone(),toT:saved.target};
    this.outdoorCamera = null;
    this.onHomeChange?.(false);
  }

  /** First solid surface under the pointer. */
  pickPoint(clientX: number, clientY: number): Vector3 | null {
    this.setRay(clientX, clientY);
    const hits = this.ray.intersectObjects(this.scene.children, true).filter((h) => (h.object as Mesh).isMesh && !(h.object as Mesh).material.hasOwnProperty('uniforms') && h.object !== this.sea && !h.object.userData.spot && !h.object.userData.noteHint);
    return hits[0]?.point ?? null;
  }

  /** Like pickGround, but also finds the lower grass of the other islands (for throwing the ball over there). */
  pickPetGround(clientX: number, clientY: number): Vector3 | null {
    const main = this.pickGround(clientX, clientY);
    if (main && (main.x / 8.2) ** 2 + (main.z / 7) ** 2 <= 1) return main;
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-4) return main;
    for (const id of this.islandGroups.keys()) {
      if (id === HOME) continue;
      const at = ISLAND_DESIGN[id].at, t = (at.y - o.y) / d.y;
      const p = t > 0 ? o.clone().addScaledVector(d, t) : null;
      if (p && Math.hypot(p.x - at.x, p.z - at.z) < 2) return p;
    }
    return main;
  }

  /** Where the pointer meets the horizontal plane at height `y` (e.g. a hint circle drawn on an island's grass). */
  pickPlane(clientX: number, clientY: number, y: number): Vector3 | null {
    this.setRay(clientX, clientY);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const t = (y - o.y) / d.y;
    return t > 0 ? o.clone().addScaledVector(d, t) : null;
  }

  pickDecorGround(clientX: number, clientY: number): Vector3 | null {
    let nearest: Vector3 | null = null;
    this.setRay(clientX, clientY);
    const { origin, direction } = this.ray.ray;
    if (Math.abs(direction.y) < 1e-4) return null;
    for (const island of placementIslands(this.islands)) {
      if (island.id === HOME || !island.level) continue;
      const t = (island.at.y - origin.y) / direction.y;
      if (t <= 0) continue;
      const point = origin.clone().addScaledVector(direction, t);
      for (let n = 0; n < 3; n++) {
        const local = toLocal(island, point.x, point.z);
        const height = island.at.y + placementElevation(island.id, local.x, local.z);
        point.copy(origin).addScaledVector(direction, (height - origin.y) / direction.y);
      }
      if (islandPlacementSurface(island, point.x, point.z)
        && (!nearest || point.distanceToSquared(origin) < nearest.distanceToSquared(origin))) nearest = point;
    }
    if (nearest) return nearest;
    return this.pickGround(clientX, clientY);
  }

  /** Where the pointer meets the island's grass level. */
  pickGround(clientX: number, clientY: number): Vector3 | null {
    this.setRay(clientX, clientY);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const t = -o.y / d.y;
    return t > 0 ? o.clone().addScaledVector(d, t) : null;
  }

  feedFx(at?: Vector3) { this.pond.feed(at); }

  /**
   * Glide the camera over a point, keeping the current viewing direction (e.g. to a note's hint circles).
   * `span` is the radius around the point that must fit in view.
   */
  lookNear(x: number, y: number, z: number, span = 0) {
    this.stopFollowingDog();
    if (this.insideHome) this.exitHome();
    const target = new Vector3(x, y + 0.4, z);
    const off = this.camera.position.clone().sub(this.controls.target);
    const vfov = MathUtils.degToRad(this.camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const fit = span > 0 ? span / Math.sin(Math.min(vfov, hfov) / 2) * (this.camera.aspect < 1 ? 1.2 : 1) : 0;
    off.setLength(fit > 13 ? Math.min(fit, 45) : MathUtils.clamp(Math.max(off.length(), fit), 9, 13));
    this.controls.maxDistance = Math.max(this.controls.maxDistance, off.length() + 2);
    this.userMoved = true;
    this.tween = { t: 0, dur: 1.1, from: this.camera.position.clone(), to: target.clone().add(off), fromT: this.controls.target.clone(), toT: target };
  }

  setGift(on: boolean) {
    this.giftObj.visible = on;
    const { x, z } = this.giftObj.position;
    this.dog.setGiftObstacle(on ? { x, z, radius: .34 } : null);
  }

  // ---------- camera presets ----------
  private tween: { t: number; dur: number; from: Vector3; to: Vector3; fromT: Vector3; toT: Vector3 } | null = null;
  view: CamView = 'overview';
  /** Glide the camera to one of the preset views. */
  flyTo(view: CamView, instant = false) {
    this.lighthouse.setDetailed(view === 'lighthouse');
    this.stopFollowingDog();
    if (this.insideHome) this.exitHome();
    this.view = view;
    this.controls.maxTargetRadius = view === 'lighthouse' ? Math.max(60, this.panRadius()) : this.panRadius();
    this.userMoved = false;
    const aspect = this.camera.aspect;
    this.trainRide=null;
    let target: Vector3, offset: Vector3;
    const fitManor = this.homeTerrainLevel >= 2 && (view === 'overview' || view === 'island:home');
    if (fitManor) ({ target, offset } = manorLv3Frame(this.islands, aspect, this.camera.fov, view === 'overview'));
    else if (view === 'pond' && this.pond.currentLevel > 1) ({ target, offset } = this.pond.frame(aspect, this.camera.fov));
    else if (view === 'pond') { target = POND_C.clone().setY(.22); offset = new Vector3(3.2, 4.9, 6.9); }
    else if (view === 'lighthouse') { target = new Vector3(-34, -.8, -30); offset = new Vector3(-3, 5, 12.5); } // from the open side, clear of the port
    else if (view === 'garden' && this.plotsFinished) { target = this.isletAt.clone().setY(this.isletAt.y + .4); offset = new Vector3(1.6, 5.2, 7.6); }
    else if (view === 'garden') { target = new Vector3(0.1, 0.5, 1.0); offset = new Vector3(5.2, 7.2, 10.2); }
    else if (view === 'cottage') {
      const [cx, cz] = cottagePoint(0, 1.2), x = cx + this.home.group.position.x - COTTAGE_AT.x, z = cz + this.home.group.position.z - COTTAGE_AT.z;
      const tier = this.homeTerrainLevel;
      target = new Vector3(x, tier >= 3 ? 2.62 : tier === 2 ? 2.10 : 1.7, z);
      offset = new Vector3(4.6, 3.8, 9.4).multiplyScalar(tier >= 3 ? 1.24 : tier === 2 ? 1.12 : 1);
    } else if (view.startsWith('island:')) {
      const id = view.slice('island:'.length), d0 = ISLAND_DESIGN[id];
      // an island being built isn't in the list yet: fly to where it will be
      const i = this.islands.find((x) => x.id === id) ?? (d0 ? { ...d0, ...manorIslandPose(id, this.homeTerrainLevel), level: 1 } : this.islands[0]);
      const d = islandDisc(i);
      // the main island fills the screen; a small island is seen a little closer, with its bridge in view
      target = i.id === HOME ? OVERVIEW_TARGET.clone() : new Vector3(d.x, d.y + 0.4, d.z);
      offset = OVERVIEW_DIR.clone().multiplyScalar(i.id === HOME ? this.overviewDist() * 0.9 : Math.max(12, d.r * 5.5));
      if (i.region === 'airport') {
        const centre = ISLAND_DESIGN['runway-2'].at;
        const segments = this.islands.filter(x => x.theme === 'runway');
        const xs = segments.map(x => x.at.x);
        const min = xs.length ? Math.min(...xs) : centre.x, max = xs.length ? Math.max(...xs) : centre.x;
        target = new Vector3((min + max) / 2, centre.y, centre.z);
        const vfov = MathUtils.degToRad(this.camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
        offset = new Vector3(4, 3.5, 6).normalize().multiplyScalar(Math.max(30, ((max - min) / 2 + 9) / Math.sin(Math.min(vfov, hfov) / 2)));
      }
      if (i.id === 'resource-volcano') target.y -= 3;
      if (i.id === 'resource-beach') target.y -= .4; // Keep the seaward loading ramp above the toolbar.
      if (i.region === 'industry') {
        const hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(this.camera.fov) / 2) * aspect);
        const resource = i.theme.startsWith('resource-');
        const minimum = i.id === 'resource-beach' ? 21.5 : resource ? 18 : 24;
        const distance = Math.max(minimum, d.r * (resource ? 1.2 : 1.1) / Math.sin(hfov / 2));
        offset = (i.id === 'resource-volcano' ? new Vector3(-.65, .65, .8).normalize() : OVERVIEW_DIR.clone()).multiplyScalar(distance);
      }
    } else {
      const f = this.overviewFrame(); target = f.target;
      const direction = OVERVIEW_DIR.clone();
      // Keep the installed lighthouse below the top edge without moving its island.
      direction.y = Math.hypot(direction.x, direction.z) * Math.tan(MathUtils.degToRad(19));
      offset = direction.normalize().multiplyScalar(this.overviewDist() * f.scale);
    }
    const to = target.clone().add(offset);
    this.controls.maxDistance = Math.max(this.controls.maxDistance, offset.length() + 8); // a wider manor: let the overview pull back that far
    if (instant) { this.camera.position.copy(to); this.controls.target.copy(target); this.controls.update(); this.tween = null; return; }
    this.tween = { t: 0, dur: 1.1, from: this.camera.position.clone(), to, fromT: this.controls.target.clone(), toT: target };
  }
  plotCenter(i: number) { return plotCenter(i, this.homeTerrainLevel, this.plotsFinished); }

  /** The islands that exist in this garden (the overview frames the manor's; panning reaches all of them). */
  private islands: Island[] = defaultIslands();
  private islandsKey = '';
  setIslands(list: Island[]) {
    this.landscape.setIslands(list.map((i) => i.id));
    const key = list.map((i) => `${i.id}:${i.level}:${i.terrainLevel ?? i.level}`).join(',');
    if (key === this.islandsKey) return;
    this.islandsKey = key;
    this.islands = list.map((i) => ({ ...i }));
    for (const island of list) this.islandGroups.get(island.id)?.position.set(island.at.x, island.at.y, island.at.z);
    const garden = list.some(i => i.id === GARDEN_ISLET);
    if (garden) this.buildGardenIslet();
    const gardenGroup = this.islandGroups.get(GARDEN_ISLET);
    if (gardenGroup) gardenGroup.visible = garden;
    this.farIslet.visible = !garden; // the real garden takes over from the far islet behind the farm
    if (this.outdoorCamera) this.outdoorCamera.radius = this.panRadius(); // inside the cottage: applies on the way out
    else this.controls.maxTargetRadius = this.view === 'lighthouse' ? Math.max(60, this.panRadius()) : this.panRadius();
    // a new island in the manor widens the overview; follow it unless you've moved the view yourself
    const scale = this.overviewScale();
    const first = !this.framed; this.framed = true;
    if (first && this.homeTerrainLevel >= 2 && this.view === 'overview' && !this.userMoved) this.view = 'island:home';
    if (scale !== this.frameScale) {
      this.frameScale = scale;
      if ((this.view === 'overview' || (this.homeTerrainLevel >= 2 && this.view === 'island:home')) && !this.userMoved && !this.insideHome) this.flyTo(this.view, first);
    }
  }
  private overviewScale() {
    if (this.homeTerrainLevel >= 2) return manorLv3Frame(this.islands, this.camera.aspect, this.camera.fov, true).offset.length() / this.overviewDist();
    return this.overviewFrame().scale;
  }
  private frameScale = 1;
  private framed = false;
  private userMoved = false;
  /**
   * The overview frames the manor (the main island and its satellites). It is tuned for the main island plus the
   * flower islet; only when more of the manor exists does it widen, around the middle of everything there.
   * The far industry district is left out: zoom out or use its button to see it.
   */
  private overviewFrame() {
    const manor = this.islands.filter((i) => i.region === 'manor');
    const base = defaultIslands();
    if (manor.every((i) => base.some((b) => b.id === i.id && b.level === (i.terrainLevel ?? i.level)))) return { target: OVERVIEW_TARGET.clone(), scale: 1 };
    // more of the manor: move the focus by as much as the islands' extent in the picture moved, and pull back by as much as it grew
    const now = bounds(manor), was = bounds(base);
    const target = OVERVIEW_TARGET.clone().add(new Vector3(now.cx - was.cx, 0, now.cz - was.cz));
    const scale = Math.max(1, now.hx / was.hx, now.hz / was.hz) * 1.12;
    return { target, scale };
  }
  /**
   * How far the focus may be panned from the main island (OrbitControls' maxTargetRadius around its cursor):
   * 13.5 with the main island and the flower islet, and further by however much more ground there is.
   */
  private panRadius() {
    const extent = (list: Island[]) => Math.max(...list.map((i) => { const d = islandDisc(i); return Math.hypot(d.x - OVERVIEW_TARGET.x, d.z - OVERVIEW_TARGET.z) + d.r; }));
    return PAN_RADIUS + Math.max(0, extent(this.islands) - extent(defaultIslands()));
  }
  private overviewDist() {
    const hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(this.camera.fov) / 2) * this.camera.aspect);
    return MathUtils.clamp(10 / Math.tan(hfov / 2), 18, 52);
  }
  /** Slow turn around the island. */
  set spin(on: boolean) { this.controls.autoRotate = on; this.controls.autoRotateSpeed = 0.35; }
  get spin() { return this.controls.autoRotate; }

  /** The current view as a PNG-ready canvas (3D only, so no UI), with a small caption in the corner. */
  snapshot(caption: string, sub: string): HTMLCanvasElement {
    this.draw();
    const src = this.renderer.domElement, w = src.width, h = src.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    x.drawImage(src, 0, 0);
    const k = Math.max(1, w / 1400);
    const grad = x.createLinearGradient(0, h - 150 * k, 0, h);
    grad.addColorStop(0, 'rgba(20,24,40,0)'); grad.addColorStop(1, 'rgba(20,24,40,.38)');
    x.fillStyle = grad; x.fillRect(0, h - 150 * k, w, 150 * k);
    x.fillStyle = '#fff5df';
    x.font = `600 ${Math.round(34 * k)}px Georgia, "Songti SC", serif`;
    x.fillText(caption, 36 * k, h - 58 * k);
    x.globalAlpha = 0.85;
    x.font = `${Math.round(15 * k)}px system-ui, "PingFang SC", sans-serif`;
    x.fillText(sub, 38 * k, h - 30 * k);
    x.globalAlpha = 1;
    return c;
  }

  /** Local hour of day as shown (respects ?h= override). */
  get hour() { const d = new Date(); return this.hourOverride ?? d.getHours() + d.getMinutes() / 60; }
  /** Real sunrise/sunset for the garden's location and date, or fixed hours (06:30 / 18:00) without one. */
  private solar() {
    const now = new Date();
    const m = this.solarMonthOverride;
    const date = m && m >= 1 && m <= 12 ? new Date(now.getFullYear(), m - 1, 15, 12) : now;
    const s = this.loc ? solarTimes(this.loc.lat, this.loc.lon, date) : null;
    return { sr: s?.sunrise ?? 6.5, ss: s?.sunset ?? 18 };
  }
  setLocation(lat: number | null | undefined, lon: number | null | undefined) {
    const ok = typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon);
    const key = ok ? `${lat!.toFixed(2)},${lon!.toFixed(2)}` : '';
    if (key === this.locKey) return;
    this.locKey = key;
    this.loc = ok ? { lat: lat!, lon: lon! } : null;
    this.applyTime(true);
  }
  get night() { const { sr, ss } = this.solar(); const h = this.hour; return h >= ss + 1.5 || h < sr - 0.5; }

  /** Low-end mode: lower resolution, smaller shadows, cheaper sea. */
  setQuality(low: boolean) {
    if (this.low === low) return;
    this.low = low;
    this.renderer.setPixelRatio(this.pixelRatio(this.canvasParent.clientWidth, this.canvasParent.clientHeight));
    this.sun.shadow.mapSize.set(low ? 1024 : SHADOW_MAP, low ? 1024 : SHADOW_MAP);
    this.sun.shadow.radius = low ? 1 : SHADOW_SOFTNESS;
    this.sun.shadow.map?.dispose();
    (this.sun.shadow as { map: unknown }).map = null;
    this.wfx.set(this.weatherKind, this.wind, low);
    if (this.grass) setGrassCleared(this.grass, this.clearedLandscape, low, this.regrownLandscape, this.pond.currentShape, this.manorLandscape.covers);
    // only the drawing buffers change size here; a full resize() would reframe the camera mid-session
    const w = this.canvasParent.clientWidth, h = this.canvasParent.clientHeight;
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
  }
  get lowQuality() { return this.low; }
  /** High quality keeps a pixel budget on hi-DPI screens; `resScale` lowers it further on slow devices. */
  private resScale = 1;
  private pixelRatio(w: number, h: number) {
    return this.low ? 1 : pixelRatioFor(window.devicePixelRatio || 1, w, h, this.resScale);
  }
  /**
   * The device is too slow at the current settings: render fewer pixels, keeping shadows and the warm
   * grade (no visible jump). Returns false once already at 1 pixel per CSS pixel; then low quality is next.
   */
  stepDown(): boolean {
    const w = this.canvasParent.clientWidth, h = this.canvasParent.clientHeight;
    const now = this.renderer.getPixelRatio();
    if (this.low || now <= 1.001) return false;
    this.resScale *= RES_STEP;
    const next = this.pixelRatio(w, h);
    this.renderer.setPixelRatio(next);
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h, next);
    return true;
  }
  /** Compile every material's shaders before the loading screen goes away, so the first turns don't hitch. */
  async warmUp() {
    try {
      const r = this.renderer as WebGLRenderer & { compileAsync?: (s: Scene, c: PerspectiveCamera) => Promise<unknown> };
      if (r.compileAsync) await r.compileAsync(this.scene, this.camera);
      else this.renderer.compile(this.scene, this.camera);
    } catch { /* warming is an optimisation only */ }
  }

  // ---------- the manor's building plan and the farm (BD-211 / BD-201) ----------
  farm!: FarmScene;
  railway!: RailwayScene;
  airport!: AirportScene;
  private trainRide: { t: number; from: Vector3; to: Vector3 } | null = null;
  followTrain() {
    this.stopFollowingDog(); if(this.insideHome)this.exitHome(); this.tween=null; this.spin=false;
    const target=this.railway.headPosition.clone();
    this.trainRide={t:matchMedia('(prefers-reduced-motion: reduce)').matches?1.8:0,from:this.controls.target.clone(),to:target};
  }
  industry!: IndustryScene;
  resourceIsland!: ResourceIslandScene;
  volcanoIsland!: VolcanoIslandScene;
  snowIsland!: SnowIslandScene;
  tropicalIsland!: TropicalIslandScene;
  private cup = new Group();
  private farmClock = 0;
  /** The milk cup stays by the door; construction now opens from the anniversary slate. */
  private buildMilkCup() {
    this.scene.add(this.cup);
    // the glass of milk left for the other one, on the porch step by the door
    const cg = new Geo(), [x, z] = cottagePoint(.42, 2.02);
    this.cup.position.set(x, PORCH_Y, z);
    cg.cyl([0, 0, 0], [0, .16, 0], .055, '#fbf7ee', 8, .06);
    cg.ell(0, .155, 0, .05, .012, .05, P.white, 8, 2);
    const cup = cg.toGroup({ glow: this.lanternMat, cast: true, receive: true });
    cup.traverse((o) => { o.userData.farm = 'cup'; });
    this.cup.add(cup);
    this.cup.visible = false;
  }
  /** The farm, building sites, bridges and the milk glass, from the garden at server time `now`. */
  syncManor(g: Garden, now: number, cupForMe: boolean) {
    this.farmClock = now - Date.now();
    const building = g.expansion.site && projectOf(g.expansion.site.project)?.island === FARM && !g.islands.some((i) => i.id === FARM) ? FARM : null;
    this.observationGarden = g;
    this.syncBridges(shownIslands(g), building);
    this.farm.sync(g, now, this.demoMode);
    this.industry.sync(g, now);
    this.resourceIsland.sync(g, now);
    this.volcanoIsland.sync(g, now);
    this.snowIsland.sync(g, now);
    this.tropicalIsland.sync(g, now);
    this.lighthouse.sync(g.lighthouse, now);
    this.railway.sync(g, now);
    this.airport.sync(g, now);
    this.cup.visible = cupForMe;
    // floating rocks drift away from where the farm (or its site) now stands
    const farmThere = building || g.islands.some((i) => i.id === FARM);
    const at = manorIslandPose(FARM, this.homeTerrainLevel).at;
    for (const c of this.debris.group.children) c.visible = !farmThere || Math.hypot(c.position.x - at.x, c.position.z - at.z) > 6.5;
  }

  private clearGroup(g: Group) {
    for (const c of [...g.children]) { g.remove(c); c.traverse((o) => { const m = o as Mesh; if (m.geometry && !o.userData.shared && !(o as unknown as { isSprite?: boolean }).isSprite) {
      m.geometry.dispose();
      if (o.userData.ownedMaterial) (m.material as MeshStandardMaterial).dispose();
    } }); }
  }

  pick(clientX: number, clientY: number): Pick | null {
    const hit = this.pickScene(clientX, clientY);
    // Preserve the real door, slate, plants and placed objects when their screen targets overlap.
    if (this.insideHome || (hit && hit.kind !== 'landscape')) return hit;
    if (this.mailbox.hitTest(this.ray, this.camera, this.renderer.domElement.getBoundingClientRect().height)) {
      return { kind: 'mailbox', plot: -1 };
    }
    return hit;
  }

  private pickScene(clientX: number, clientY: number): Pick | null {
    this.setRay(clientX, clientY);
    const home = this.home.pick(this.ray,this.insideHome);
    if (this.insideHome) return home ? {kind:'home',plot:-1,id:home.id} : null;
    const targets: Object3D[] = [
      ...this.amenities.group.children, ...this.manorLandscape.site.children, ...this.problems.children, ...this.spots.children, this.isletBadge, ...this.signs.children, ...this.visitors.children,
      this.lighthouse.group, ...(this.lighthouseIsle ? [this.lighthouseIsle] : []),
      ...this.airport.pickables, ...this.resourceIsland.pickables, ...this.volcanoIsland.pickables, ...this.snowIsland.pickables, ...this.tropicalIsland.pickables, ...this.railway.pickables, ...this.industry.pickables, ...this.farm.pickables, ...(this.cup.visible ? this.cup.children : []),
      ...this.plotMarks.children, ...this.questMarks.children, ...this.questObjects.children, ...this.landscape.pickables, this.giftObj, this.board.group, this.mailbox.group, ...(this.dog.visible ? [this.dog.group, this.dog.props] : []), ...this.decor.children, ...this.trees.children, ...this.soil.filter((s) => s.visible), ...this.plants.filter(Boolean) as Object3D[], this.pond.group,
    ];
    // Raycaster does not honor Object3D.visible during recursive intersection.
    const visible: Object3D[] = [];
    for (const target of targets) {
      let ancestor = target.parent;
      while (ancestor?.visible) ancestor = ancestor.parent;
      if (!ancestor) target.traverseVisible((object) => visible.push(object));
    }
    const hits = this.ray.intersectObjects(visible, false);
    if (home && (!hits.length || home.distance < hits[0].distance)) return {kind:'home',plot:-1,id:home.id};
    for (const h of hits) {
      const landscapeId = this.landscape.idForHit(h.object, h.instanceId);
      if (landscapeId) return { kind: 'landscape', plot: -1, id: landscapeId };
      let o: Object3D | null = h.object;
      while (o) {
        const u = o.userData;
        if (u.questObject) return { kind: 'questMark', plot: -1, id: u.questObject };
        if (u.manorSite) return { kind: 'construction', plot: -1 };
        if(u.amenity) return {kind:'amenity',plot:-1,id:u.amenity};
        if (u.lighthouse) return { kind: 'lighthouse', plot: -1 };
        if (u.industry) return { kind: 'industry', plot: -1, id: u.industry };
        if (u.tropical) return { kind: 'tropical', plot: -1, id: u.tropical };
        if (u.snow) return { kind: 'snow', plot: -1, id: u.snow };
        if (u.volcano) return { kind: 'volcano', plot: -1, id: u.volcano };
        if (u.resource) return { kind: 'resource', plot: -1, id: u.resource };
        if (u.farm) return { kind: 'farm', plot: -1, id: u.farm };
        if (u.landscape) return { kind: 'landscape', plot: -1, id: u.landscape };
        if (u.mark) return { kind: 'mark', plot: u.plot, id: u.mark };
        if (u.questChest) return { kind: 'questChest', plot: -1 };
        if (u.gift) return { kind: 'gift', plot: -1 };
        if (u.petBed) return { kind: 'petBed', plot: -1 };
        if (u.dog) return { kind: 'dog', plot: -1 };
        if (u.problem) return { kind: 'problem', plot: -1, id: u.problem };
        if (u.spot && !u.hint) return { kind: 'spot', plot: -1, id: u.spot };
        if (u.islet) return { kind: 'islet', plot: -1 };
        if (u.sign) return { kind: 'sign', plot: u.plot, id: u.sign };
        if (u.happening) return { kind: 'happening', plot: -1, id: u.happening };
        if (u.decor) return { kind: 'decor', plot: -1, id: u.decor };
        if (u.tree) return { kind: 'tree', plot: -1, id: u.tree };
        if (u.chalk) return { kind: 'chalk', plot: -1 };
        if (u.mailbox) return { kind: 'mailbox', plot: -1 };
        if (u.board) return { kind: 'board', plot: -1 };
        if (u.plot !== undefined) return { kind: 'plot', plot: u.plot };
        if (u.pond) return { kind: 'pond', plot: -1 };
        o = o.parent;
      }
    }
    return null;
  }

  // ---------- frame ----------
  private frameShift = { x: 0, y: 0 };
  /** Slides the picture by these fractions of the canvas size (+x moves it right, +y up) to leave room for panels.
   *  The camera does not move, so orbiting, picking and the preset views keep working unchanged. */
  setFrameShift(x: number, y = 0) {
    this.frameShift = { x, y };
    this.applyFrameShift();
  }
  private applyFrameShift() {
    const w = this.canvasParent.clientWidth, h = this.canvasParent.clientHeight, { x, y } = this.frameShift;
    if ((Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4) || !w || !h) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, -x * w, y * h, w, h);
  }

  resize() {
    const w = this.canvasParent.clientWidth, h = this.canvasParent.clientHeight;
    this.renderer.setPixelRatio(this.pixelRatio(w, h));
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
    this.camera.aspect = w / h;
    if (this.frameShift.x || this.frameShift.y) this.applyFrameShift();
    if (this.insideHome || this.dogObservation.active) { this.camera.updateProjectionMatrix();return; }
    // keep roughly the same slice of island in view on any screen shape: portrait screens move the camera back
    this.camera.fov = w < h ? 40 : 32;
    this.camera.updateProjectionMatrix();
    const hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(this.camera.fov) / 2) * this.camera.aspect);
    const halfW = w < h ? 6.8 : 10;
    const dist = MathUtils.clamp(halfW / Math.tan(hfov / 2), 18, 52);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
    this.controls.maxDistance = Math.max(46, dist + 8);
    if (this.view !== 'overview') this.flyTo(this.view, true);
    else if (this.framed && !this.userMoved && !this.insideHome) { this.frameScale = this.overviewScale(); this.flyTo('overview', true); } // keep the manor in frame
  }

  /** Ground-to-sun direction from the last applyTime; the shadow square follows the view along it. */
  private sunDir = new Vector3(0, 1, 0);
  private shadowLast = { half: 0, x: NaN, y: 0, z: 0 };
  private shadowOut: ShadowFrame = { half: 0, x: 0, y: 0, z: 0 };
  /** True while the camera is on the far district: the shadow map is parked over the manor and not redrawn. */
  private shadowsParked = false;
  /**
   * Aim the sun's shadow square at what the camera looks at and size it to the view: close views keep crisp
   * shadows, a wide view of the expanded manor keeps them on the farm and flower islands too.
   */
  private frameShadows(force = false, home = this.insideHome || this.shadowsParked) {
    const target = home ? OVERVIEW_TARGET : this.controls.target;
    // low quality has half the shadow texels, so it keeps the square smaller to stay crisp
    const f = shadowFrame(target, this.sunDir, home ? 0 : this.viewDist.value, this.sun.shadow.mapSize.x, this.low ? 19 : SHADOW_HALF_MAX, this.shadowOut);
    const l = this.shadowLast;
    if (!force && f.half === l.half && f.x === l.x && f.y === l.y && f.z === l.z) return;
    l.half = f.half; l.x = f.x; l.y = f.y; l.z = f.z;
    this.sun.target.position.set(f.x, f.y, f.z);
    this.sun.position.set(f.x, f.y, f.z).addScaledVector(this.sunDir, 40);
    const sc = this.sun.shadow.camera;
    if (sc.right !== f.half) { sc.left = -f.half; sc.right = f.half; sc.top = f.half; sc.bottom = -f.half; sc.updateProjectionMatrix(); }
  }

  private lastPal = -1;
  applyTime(force = false) {
    const d = new Date();
    const hour = this.hourOverride ?? d.getHours() + d.getMinutes() / 60;
    if (!force && Math.abs(hour - this.lastPal) < 0.02) return;
    this.lastPal = hour;
    const { sr, ss } = this.solar();
    const night = hour >= ss + 1.5 || hour < sr - 0.5;
    const clear = night ? 0 : clearDay(hour, this.overcast, sr, ss);
    const base = palette(hour, keysFor(sr, ss));
    const p = clearPal(weatherPal(this.season === 'winter' ? winterPal(base, night) : base, this.overcast, night), clear);
    this.frostWant = this.season === 'winter' ? frostCover(hour, sr, ss, this.wetness) : 0;
    const fog = this.weatherKind ? FOG[this.weatherKind] : undefined;
    // a soft haze always; on a clear day it sits much further out so island colours stay crisp
    const BASE: [number, number] = [45 + 40 * clear, 230 + 130 * clear];
    const fogTo: [number, number] = fog ? [Math.min(BASE[0], fog[0] + (BASE[0] - fog[0]) * (1 - this.overcast / Math.max(0.01, OVERCAST[this.weatherKind!]))), Math.min(BASE[1], fog[1])] : BASE;
    this.fogBase = fogTo;
    this.post?.mood(night ? 1 : hour > ss + 0.5 || hour < sr + 0.5 ? 0.4 : 0, this.overcast, clear);
    this.skyMat.uniforms.top.value.set(p.skyTop);
    this.skyMat.uniforms.horizon.value.set(p.skyHorizon);
    this.skyMat.uniforms.below.value.set(p.skyBelow);
    (this.scene.fog as Fog).color.set(p.skyHorizon).lerp(ca.set(p.skyBelow), 0.6);
    surface.sky.value.copy((this.scene.fog as Fog).color);
    // sun path: rises in the east (+x), sets in the west; at night the "sun" is the moon, high and cool
    const day = hour >= sr && hour <= ss;
    const t = day ? (hour - sr) / Math.max(0.1, ss - sr) : ((hour - ss + 24) % 24) / Math.max(0.1, 24 - (ss - sr));
    // the winter sun stays low all day, so shadows run long across the snow-pale lawn
    const elev = Math.sin(t * Math.PI) * (day ? (this.season === 'winter' ? 0.52 : 0.84) : 0.9) + 0.14;
    // By day the sun crosses the front of the garden, over the camera's shoulder: walls, roofs and flowers facing the
    // view are lit, and shadows fall back across the lawn. The moon stays behind the island and rims it from there.
    const dir = this.sunDir;
    if (day) {
      const swing = Math.cos(t * Math.PI);
      dir.set(swing * 0.95 - 0.28 * Math.sin(t * Math.PI), 0, 0.42 + 0.5 * Math.sin(t * Math.PI)).normalize()
        .multiplyScalar(Math.cos(elev)).setY(Math.sin(elev));
    } else {
      const az = t * Math.PI - Math.PI / 2;
      dir.set(Math.cos(az) * Math.cos(elev) * 0.9, Math.sin(elev), -0.55 + Math.sin(az) * 0.4);
    }
    dir.normalize();
    this.frameShadows(true);
    // a clear night's key light is the moon: a touch brighter and cooler, so the island reads silver-blue
    const moon = moonStrength(night, p.glow, this.overcast), ml = moonlight(p.sunI, moon);
    this.sun.color.set(p.sun).lerp(MOON_LIGHT, ml.cool);
    this.sun.intensity = ml.intensity;
    this.skyMat.uniforms.sunDir.value.copy(dir);
    this.skyMat.uniforms.sunCol.value.set(day ? p.sun : '#2a3360');
    this.skyMat.uniforms.glow.value = p.glow;
    this.skyMat.uniforms.moon.value = moon;
    this.wfx.setLight(particleLight(p.glow, this.overcast), p.skyHorizon);
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiI;
    this.hemiBase = p.hemiI;
    this.back.intensity = 0.65 - 0.2 * p.glow;
    // from below: warm bounce by day; at night a soft blue glow off the sea lights the islands' undersides
    this.under.color.copy(UNDER_DAY).lerp(UNDER_NIGHT, p.glow);
    this.under.intensity = (0.95 - 0.82 * p.glow) * (1 - 0.4 * this.overcast) + 0.24 * p.glow * (1 - 0.5 * this.overcast);
    (this.sea.material as MeshStandardMaterial).color.set(p.sea);
    (this.sea.material as MeshStandardMaterial).emissive.set(p.sea);
    (this.stars.material as PointsMaterial).opacity = p.stars;
    this.glowMat.emissiveIntensity = 0.3 + p.glow * 1.4;
    this.windowMat.emissiveIntensity = 0.3 + p.glow * 0.9;
    this.lanternMat.emissiveIntensity = 0.25 + p.glow * 1.0;
    for (const sp of this.glowSprites) (sp.material as SpriteMaterial).opacity = p.glow * 0.3;
    for (const l of this.lampLights) l.intensity = p.glow * 2.8;
    if (this.porchLight) this.porchLight.intensity = p.glow * (this.home.hasLv3Exterior ? 1.1 : 2);
    this.renderer.toneMappingExposure = p.exposure;
    gpu.day.value = Math.max(0, 1 - p.glow * 1.2) * (1 - 0.7 * this.overcast);
    // a fire in the hearth on winter days and autumn evenings: smoke, and warmer windows
    const cosy = this.season === 'winter' || (this.season === 'autumn' && (hour >= 16.5 || hour < 9)) || ['snow', 'sleet', 'hail'].includes(this.weatherKind ?? '');
    // The smoke uses the original cottage anchor, which misses the Lv.3 roof in the preview.
    this.seasonFx?.setSmoke(cosy && !this.demoMode);
    // clear, cold winter days glitter with a little drifting diamond dust
    this.seasonFx?.setSparkle(this.season === 'winter' && !night && this.overcast < 0.2);
    if (this.isletLantern) this.isletLantern.intensity = p.glow * 5;
    if (cosy) this.windowMat.emissiveIntensity += 0.25;
    this.nightGlow = p.glow;
    this.updateNightLights(this.t);
  }

  /** The palette's night glow (0 day .. 1 night), kept for the per-frame lantern flicker and ground pools. */
  private nightGlow = 0;
  /** Everything that can leave a pool of light on the ground; rescanned every couple of seconds. */
  private poolSrc: { o: Object3D; light: PointLight | null; color: Color; range: number }[] = [];
  private poolScanAt = -Infinity;
  private poolsLit = true;
  private readonly poolV = new Vector3();
  private readonly poolBest = Array.from({ length: POOL_COUNT }, () => ({ d: 0, i: 0, p: new Vector3() }));
  private scanPoolSources() {
    const src: typeof this.poolSrc = [];
    const lamp = new Color('#ffc070');
    // the four garden lanterns (only two carry a PointLight, for speed): their glow sprites stand in for all four
    for (const sp of this.glowSprites) src.push({ o: sp, light: null, color: lamp, range: 8 });
    this.scene.traverse((o) => {
      const l = o as PointLight;
      if (!l.isPointLight || this.lampLights.includes(l) || l.layers.isEnabled(HOME_LAYER)) return;
      for (let a: Object3D | null = l; a; a = a.parent) if (a === this.home?.group) return; // the cottage's rooms
      src.push({ o: l, light: l, color: l.color, range: l.distance });
    });
    this.poolSrc = src;
  }
  /**
   * Night lamps: a gentle candle flicker on the garden's own lanterns, and warm pools of light on the ground
   * under the nearest lamps on any island (light-pools.ts). Does nothing by day.
   */
  private updateNightLights(t: number) {
    const g = this.nightGlow, pos = lightPools.pos, col = lightPools.col;
    if (g < 0.02 || this.insideHome) {
      if (this.poolsLit) { for (let i = 0; i < POOL_COUNT; i++) { pos[i].w = 0; col[i].setRGB(0, 0, 0); } this.poolsLit = false; }
      return;
    }
    this.poolsLit = true;
    // each PointLight flickers in step with the glow sprite of its own lantern (spots 2 and 0)
    for (let i = 0; i < this.lampLights.length; i++) this.lampLights[i].intensity = g * 6 * lampFlicker(t, LAMP_SPOT[i] * 2);
    for (let i = 0; i < this.glowSprites.length; i++) (this.glowSprites[i].material as SpriteMaterial).opacity = g * 0.3 * lampFlicker(t, i * 2);
    if (this.porchLight) this.porchLight.intensity = g * (this.home.hasLv3Exterior ? 1.1 : 2) * lampFlicker(t, 11);
    if (this.isletLantern) this.isletLantern.intensity = g * 5 * lampFlicker(t, 17);
    if (t - this.poolScanAt > 2) { this.poolScanAt = t; this.scanPoolSources(); }
    // keep the POOL_COUNT nearest lit lamps to what the camera looks at (insertion into a fixed list, no garbage)
    const best = this.poolBest, target = this.controls.target;
    let n = 0;
    for (let i = 0; i < this.poolSrc.length; i++) {
      const s = this.poolSrc[i];
      if (s.light && s.light.intensity < 0.05) continue;
      let shown = true;
      for (let a: Object3D | null = s.o; a; a = a.parent) if (!a.visible) { shown = false; break; }
      if (!shown) continue;
      s.o.getWorldPosition(this.poolV);
      const d = this.poolV.distanceToSquared(target);
      if (d > 900 || (n === POOL_COUNT && d >= best[n - 1].d)) continue;
      let k = Math.min(n, POOL_COUNT - 1);
      const spare = best[k];
      while (k > 0 && best[k - 1].d > d) { best[k] = best[k - 1]; k--; }
      best[k] = spare; spare.d = d; spare.i = i; spare.p.copy(this.poolV);
      if (n < POOL_COUNT) n++;
    }
    for (let k = 0; k < POOL_COUNT; k++) {
      if (k >= n) { pos[k].w = 0; col[k].setRGB(0, 0, 0); continue; }
      const s = this.poolSrc[best[k].i];
      const intensity = s.light ? s.light.intensity : g * 6 * lampFlicker(t, best[k].i * 2);
      pos[k].set(best[k].p.x, best[k].p.y, best[k].p.z, poolRadius(s.range));
      col[k].copy(s.color).multiplyScalar(poolStrength(intensity) * POOL_GAIN * g);
    }
  }

  private t = 0;
  private frameNo = 0;
  update(dt: number) {
    this.t += dt;
    const t = this.t;
    this.home.update(dt,this.night);
    this.manorLandscape.setNight(this.night);
    this.amenities.setNight(this.night);
    this.secondaryCottage.setNight(this.night);
    if (this.leavingHome && !this.tween) { this.leavingHome = false; this.home.shellHeld = false; }
    if (this.tween) {
      const tw = this.tween;
      tw.t += dt;
      let k = Math.min(1, tw.t / tw.dur); k = k * k * (3 - 2 * k);
      this.camera.position.lerpVectors(tw.from, tw.to, k);
      this.controls.target.lerpVectors(tw.fromT, tw.toT, k);
      if (k >= 1) this.tween = null;
    }
    if (this.insideHome) {
      this.indoorWalk?.update(dt);
      if (this.home.navigation!.atExit(this.camera.position) && this.home.interactions!.isOpen(this.home.manifest!.entry)) this.exitHome();
    } else this.controls.update();
    gpu.time.value = t;
    this.viewDist.value = this.camera.position.distanceTo(this.controls.target);
    { const k = this.weatherKind === 'fog' ? 1 : Math.max(1, this.viewDist.value / 30), fog = this.scene.fog as Fog; fog.near = this.fogBase[0] * k; fog.far = this.fogBase[1] * k; }
    gpu.wind.value = 0.035 + Math.min(this.wind, 20) * 0.009;
    this.pond.update(dt);
    this.debris.update(t, dt);
    this.farm.update(dt, t, Date.now() + this.farmClock);
    this.railway.update(dt,t,this.camera,this.controls.target,this.low,this.night);
    this.airport.update(dt,t,this.camera,this.controls.target,this.low,this.night);
    if(this.trainRide) {
      this.trainRide.t+=dt;const k=Math.min(1,this.trainRide.t/1.8);
      const target=this.trainRide.from.clone().lerp(this.railway.headPosition,k);
      this.controls.target.copy(target);this.camera.position.copy(target).add(new Vector3(4,3.4,6));
      this.controls.update();
    }
    this.industry.update(dt, t, this.camera, this.controls.target, this.low, this.night, false);
    this.resourceIsland.update(t, this.camera.position, this.controls.target, this.low, this.night);
    this.snowIsland.update(t, this.camera.position, this.controls.target, this.low, this.night);
    this.tropicalIsland.update(t, this.camera.position, this.controls.target, this.low, this.night);
    this.volcanoIsland.update(t, this.camera.position, this.controls.target, this.low, this.night);
    // The manor's decorative background islets can sit between this camera and the port; hide them while the
    // view is centred on the port itself. The port sits next to the manor now (layout D), so only a tight radius
    // counts: panning across the main island's left or toward the lighthouse keeps everything.
    const factoryAt = ISLAND_DESIGN.factory.at;
    const industryFocus = Math.hypot(this.controls.target.x - factoryAt.x, this.controls.target.z - factoryAt.z) < FACTORY_R + 5;
    const distantFocus = industryFocus || this.airport.focused;
    if (this.backgroundIslets) this.backgroundIslets.visible = !distantFocus;
    // The sunlight shadow map covers the manor only; avoid redrawing it for the far district.
    this.renderer.shadowMap.autoUpdate = !distantFocus;
    if (distantFocus !== this.shadowsParked) {
      // park the frozen map over the manor (as before this rig followed the view), drawn once, so moving
      // things in the far district never keep a stale shadow
      this.shadowsParked = distantFocus;
      if (distantFocus) { this.frameShadows(true); this.renderer.shadowMap.needsUpdate = true; }
    }
    if (!distantFocus) this.frameShadows();
    this.animateExtras(t, dt);
    this.animateTrees(t, dt);
    this.fireworks.update(dt, this.night);
    this.seasonFx.update(t, dt, this.night, this.wind);
    for (const s of this.plantSway) {
      const gust = 1 + Math.min(2.2, this.wind / 5) * (0.7 + 0.3 * Math.sin(t * 0.4 + s.phase));
      s.obj.rotation.z = Math.sin(t * (1.3 + this.wind * 0.08) + s.phase) * s.amp * gust + ((s as unknown as { tilt: number }).tilt ?? 0);
      s.obj.rotation.x = Math.cos(t * 1.05 + s.phase * 0.7) * s.amp * 0.6;
    }
    // weather: smooth sky changes, particles, lightning flash, snow settling on the ground
    const wantO = this.weatherKind ? OVERCAST[this.weatherKind] : 0;
    if (Math.abs(wantO - this.overcast) > 0.002) { this.overcast += (wantO - this.overcast) * Math.min(1, dt * 0.6); if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) this.applyTime(true); }
    // Rain and snow fall around whatever the camera looks at, so the farm and flower islands get weather too.
    this.wfx.precipitation.position.set(this.controls.target.x, 0, this.controls.target.z);
    this.wfx.setGround(this.homeTerrainLevel, this.homeTerrainLevel === 3 ? manorGrassOutline : homeOutline(this.homeTerrainLevel));
    this.wfx.update(dt, t);
    this.hemi.intensity = this.hemiBase + this.wfx.flash * 2.5;
    this.skyMat.uniforms.flash.value = this.wfx.flash;
    // wet ground soaks in during rain and dries slowly afterwards; the island gets a little glossier while wet
    this.wetness = wetnessStep(this.wetness, RAIN_STRENGTH[this.weatherKind ?? ''] ?? 0, dt);
    surface.wet.value = this.wetness * 0.85;
    surface.rain.value = RAIN_STRENGTH[this.weatherKind ?? ''] ?? 0;
    const wantSnow = Math.max(this.weatherKind === 'snow' ? 0.42 : this.weatherKind === 'sleet' || this.weatherKind === 'hail' ? 0.12 : 0,
      this.wetness > 0.25 ? 0 : this.frostWant);
    this.snowCover += (wantSnow - this.snowCover) * Math.min(1, dt * (wantSnow > this.snowCover ? 0.03 : 0.08));
    // between snowfalls a winter garden keeps a broken blanket; rain washes it off
    this.oldSnow = this.season === 'winter' ? 0.38 * Math.max(0, 1 - this.wetness / 0.3) : 0;
    surface.snow.value = Math.max(this.oldSnow, Math.min(1, this.snowCover / 0.42) * 0.85);
    this.dog.update(dt, t);
    for (const flight of [...this.birdFlights.children]) {
      flight.userData.flight += dt;
      flight.position.add(new Vector3(dt * 1.4, dt * 2, -dt * 2));
      flight.rotation.x = -.25;
      if (flight.userData.flight > 1.4) { flight.removeFromParent(); flight.traverse((o) => { const m = o as Mesh; if (m.isMesh && !o.userData.shared) { m.geometry.dispose(); (m.material as MeshStandardMaterial).dispose(); } }); }
    }
    this.updateDogObservation(dt);
    this.signs.traverse((o) => { if (o.userData.bob) { o.position.y = 0.98 + Math.sin(t * 3) * 0.05; o.rotation.y = t * 2; } });
    this.glowMat.emissiveIntensity *= 0.98 + Math.random() * 0.04;
    this.lighthouse.update(t, this.night, ['drizzle', 'rain', 'fog', 'heavy', 'thunder', 'sleet', 'hail'].includes(this.weatherKind ?? ''));
    for (const f of this.fx) {
      f.t += dt;
      f.obj.children.forEach((c, k) => { c.position.y = Math.max(0.05, c.position.y + f.vy[k] * dt); f.vy[k] -= 6 * dt; });
      ((f.obj.children[0] as Mesh).material as MeshStandardMaterial).opacity = Math.max(0, 1 - f.t / f.life);
    }
    for (const f of this.fx.filter((x) => x.t >= x.life)) { this.scene.remove(f.obj); f.obj.traverse((o) => { const m = o as Mesh; if (m.geometry) m.geometry.dispose(); }); }
    this.fx = this.fx.filter((x) => x.t < x.life);
    if (Math.floor(t) !== Math.floor(t - dt)) this.applyTime();
    this.updateNightLights(t);
    this.draw();
  }

  private animateExtras(t: number, dt: number) {
    this.noteHints.animate(t);
    const bob = (o: Object3D) => { if (typeof o.userData.bob === 'number') o.position.y = o.userData.bob + Math.sin(t * 2.6 + o.position.x) * 0.06; };
    this.problems.traverse((o) => {
      bob(o);
      if (o.userData.animal === 'bird') o.rotation.x = -.04 + Math.sin(t * 5) * .035;
    });
    for (const o of this.plotMarks.children) { o.position.y = o.userData.bob + Math.sin(t * 2.4 + o.position.x * 1.7) * 0.05; if (o.userData.mark === 'thirsty' || o.userData.mark === 'hungry') o.scale.setScalar(0.5 + Math.max(0, Math.sin(t * 3)) * 0.06); }
    for (const o of this.questObjects.children) {
      if (typeof o.userData.glint === 'number') { o.rotation.y = t * 1.6; o.position.y = o.userData.glint + Math.sin(t * 2) * 0.05; ((o as Mesh).material as MeshBasicMaterial).opacity = 0.35 + 0.55 * Math.max(0, Math.sin(t * 1.3)); }
      else if (typeof o.userData.bob === 'number') { o.position.y = o.userData.bob + Math.sin(t * 1.8) * 0.025; o.rotation.z = Math.sin(t * 1.3) * 0.08; }
    }
    for (const o of this.questMarks.children) if (typeof o.userData.glint === 'number') { o.rotation.y = t * 1.6; o.position.y = o.userData.glint + Math.sin(t * 2) * 0.05; ((o as Mesh).material as MeshBasicMaterial).opacity = 0.35 + 0.55 * Math.max(0, Math.sin(t * 1.3)); }
    this.spots.children.forEach((o) => {
      bob(o);
      if (o.userData.hint) { o.rotation.y = t * 2; ((o as Mesh).material as MeshBasicMaterial).opacity = 0.25 + 0.65 * Math.max(0, Math.sin(t * 1.7 + o.position.x)); }
    });
    for (const o of this.visitors.children) {
      const u = o.userData;
      if (u.orbit) { const a = t * 0.12; o.position.set(Math.cos(a) * u.orbit, 7 + Math.sin(t * 0.5), Math.sin(a) * u.orbit); o.rotation.y = -a - Math.PI / 2; o.children.forEach((b) => { b.scale.y = 0.6 + 0.4 * Math.abs(Math.sin(t * 6 + b.userData.flap)); }); }
      if (u.rain) { o.position.y = -((t * 14) % 7); }
      if (u.bees) o.children.forEach((b, k) => { const c = this.plotCenter(k % 6); const p = b.userData.phase as number; b.position.set(c.x + Math.cos(t * 3 + p) * b.userData.rad, 0.9 + Math.sin(t * 5 + k) * 0.2, c.z + Math.sin(t * 2.4 + p) * b.userData.rad); b.rotation.y = Math.atan2(-Math.cos(t * 2.4 + p) * 2.4, -Math.sin(t * 3 + p) * 3); });
      if (u.flutter !== undefined) {
        const c = this.plotCenter(u.flutter);
        o.position.set(c.x + Math.sin(t * 0.7 + u.phase) * 0.6, c.y + 1.3 + Math.sin(t * 1.9 + u.phase) * 0.25, c.z + Math.cos(t * 0.5 + u.phase) * 0.5);
        o.rotation.y = t * 0.7 + u.phase;
        o.children.forEach((w) => { if (w.userData.wing) w.rotation.z = w.userData.wing * (0.2 + Math.abs(Math.sin(t * 14 + u.phase)) * 1.0); });
      }
      if ((o as Points).isPoints && o.userData.base) {
        const pos = (o as Points).geometry.getAttribute('position'), base = o.userData.base as number[];
        for (let i = 0; i < pos.count; i++) pos.setXYZ(i, base[i * 3] + Math.sin(t * 0.6 + i) * 0.4, base[i * 3 + 1] + Math.sin(t * 0.9 + i * 1.3) * 0.25, base[i * 3 + 2] + Math.cos(t * 0.5 + i) * 0.4);
        pos.needsUpdate = true;
        ((o as Points).material as PointsMaterial).opacity = 0.5 + 0.5 * Math.abs(Math.sin(t * 2));
      }
    }
    this.decor.traverse((o) => {
      if (o.userData.spin) o.rotation.z = t * 0.9;
      if (o.userData.swing) o.rotation.x = Math.sin(t * 1.4) * 0.25;
    });
    this.isletBadge.position.y = ISLET_C.y + 1.6 + Math.sin(t * 2) * 0.08;
    if (this.giftObj.visible) { this.giftObj.position.y = Math.abs(Math.sin(t * 2.2)) * 0.12; this.giftObj.rotation.y = Math.sin(t * 0.8) * 0.4; }
    void dt; void this.spotsShown; void this.flies;
  }
}

let heartM: SpriteMaterial | null = null;
function heartMat() {
  if (heartM) return heartM;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff6f91'; g.font = '56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.strokeStyle = '#fff3f6'; g.lineWidth = 6; g.strokeText('♥', 32, 36); g.fillText('♥', 32, 36);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  heartM = new SpriteMaterial({ map: t, transparent: true, depthTest: false });
  return heartM;
}

/** Shadow map size and filter width in high quality. */
const SHADOW_MAP = 4096, SHADOW_SOFTNESS = 2.2;
/** Moonlight tint for the night key light, and the under-island fill by day and by night. */
const MOON_LIGHT = new Color('#c2d2ff');
const UNDER_DAY = new Color('#d8b48c'), UNDER_NIGHT = new Color('#6d8ccc');
/** How strongly a lamp's pool of light shows on the ground (see light-pools.ts). */
const POOL_GAIN = 0.55;
/** Which garden lantern (glow sprite) each lamp PointLight sits in; see buildLanterns. */
const LAMP_SPOT = [2, 0];

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,228,154,1)'); gr.addColorStop(0.15, 'rgba(255,199,109,.65)'); gr.addColorStop(0.5, 'rgba(255,177,80,.12)'); gr.addColorStop(1, 'rgba(255,164,75,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

function signTexture(text: string, fill = '#f3e3c3', trim = '#c9a877', ink = '#5a3b22') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 172;
  const g = c.getContext('2d')!;
  g.fillStyle = fill; g.fillRect(0, 0, 256, 172);
  g.strokeStyle = trim; g.lineWidth = 8; g.strokeRect(4, 4, 248, 164);
  g.fillStyle = ink;
  g.font = '600 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text];
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) { if (g.measureText(cur + ch).width > 220) { lines.push(cur); cur = ch; } else cur += ch; if (lines.length === 3) break; }
  if (lines.length < 3 && cur) lines.push(cur);
  if (chars.join('').length > lines.join('').length) lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + '…';
  lines.forEach((l, k) => g.fillText(l, 128, 86 + (k - (lines.length - 1) / 2) * 40));
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
void DoubleSide;
