// Pure helpers for the garden's light and weather rig: no DOM, no WebGL, so tests can run them in Node.
// World and WeatherFx own the Three.js objects; these functions only decide numbers.

export interface ShadowFrame {
  /** Half the side of the square the sun's shadow map covers, in metres. */
  half: number;
  /** Where the sun aims: the view target, snapped in light space so shadow edges do not crawl while panning. */
  x: number; y: number; z: number;
}

/** Smallest and largest half-extent of the sun's shadow square (metres). */
export const SHADOW_HALF_MIN = 13;
export const SHADOW_HALF_MAX = 28;
/** The half-extent changes in steps, so zooming does not re-fit the shadow square every frame. */
const SHADOW_HALF_STEP = 3;

type V3 = { x: number; y: number; z: number };

/**
 * Fit the sun's shadow square to what the camera shows. A close view keeps the old tight square (crisp
 * shadows); a wide view of the finished manor widens it so the farm and flower islands keep their shadows.
 * `sunDir` points from the ground toward the sun. The centre snaps to a grid a few shadow texels wide in
 * the shadow camera's own axes, so panning moves the map by whole texels and edges stay still.
 * `maxHalf` caps the square (low quality keeps it smaller, since its map has fewer texels); `out` is reused
 * so the per-frame call allocates nothing.
 */
export function shadowFrame(
  target: V3, sunDir: V3, viewDist: number, mapSize: number,
  maxHalf = SHADOW_HALF_MAX, out: ShadowFrame = { half: 0, x: 0, y: 0, z: 0 },
): ShadowFrame {
  const cap = Math.max(SHADOW_HALF_MIN, Math.min(SHADOW_HALF_MAX, maxHalf));
  const want = Math.min(cap, Math.max(SHADOW_HALF_MIN, viewDist * 0.55));
  const half = Math.min(cap, SHADOW_HALF_MIN + Math.ceil((want - SHADOW_HALF_MIN - 1e-6) / SHADOW_HALF_STEP) * SHADOW_HALF_STEP);
  out.half = half;
  const grid = (half * 2) / Math.max(1, mapSize) * 4;
  // the shadow camera looks along -sunDir with +Y as its up hint (Object3D.lookAt): right = Y x dir, up = dir x right
  const len = Math.hypot(sunDir.x, sunDir.y, sunDir.z) || 1;
  const dx = sunDir.x / len, dy = sunDir.y / len, dz = sunDir.z / len;
  const rl = Math.hypot(dz, dx);
  if (rl < 1e-4) { out.x = target.x; out.y = target.y; out.z = target.z; return out; } // sun straight overhead: nothing to align to
  const rx = dz / rl, rz = -dx / rl; // right (its y is 0)
  const ux = dy * rz, uy = dz * rx - dx * rz, uz = -dy * rx; // up = dir x right
  const a = Math.round((target.x * rx + target.z * rz) / grid) * grid;
  const b = Math.round((target.x * ux + target.y * uy + target.z * uz) / grid) * grid;
  const c = Math.round((target.x * dx + target.y * dy + target.z * dz) / grid) * grid; // depth snaps too, so a small pan leaves the frame unchanged
  out.x = rx * a + ux * b + dx * c; out.y = uy * b + dy * c; out.z = rz * a + uz * b + dz * c;
  return out;
}

/** Horizontal rain speed (m/s) for a wind speed (m/s): a gentle slant that grows with the wind, capped. */
export function rainDrift(wind: number): number {
  return Math.min(14, Math.max(0, wind)) * 0.32;
}

/**
 * How wet the ground looks, 0..1. It soaks in over about ten seconds of rain (faster in a downpour)
 * and dries over a minute or so, so a passing shower leaves the island dark and glossy for a while.
 */
export function wetnessStep(current: number, rain: number, dt: number): number {
  const target = rain > 0 ? Math.min(1, 0.55 + rain * 0.45) : 0;
  const rate = target > current ? 0.05 + rain * 0.06 : 0.012;
  const next = current + Math.sign(target - current) * rate * dt;
  return target > current ? Math.min(target, next) : Math.max(target, next);
}

/** Precipitation strength for the wet-ground look: 0 dry .. 1 downpour. */
export const RAIN_STRENGTH: Record<string, number> = { drizzle: 0.35, rain: 0.7, heavy: 1, thunder: 1, sleet: 0.5, hail: 0.6 };

/**
 * How lit the unlit weather particles should look: 1 in daylight, lower at dusk and night so rain streaks
 * and snowflakes are not the brightest thing in a dark scene. `glow` is the palette's night glow (0 day .. 1 night).
 */
export function particleLight(glow: number, overcast: number): number {
  return Math.max(0.42, 1 - 0.55 * glow - 0.12 * overcast);
}

/** The moon's strength in the night sky: hidden by daylight and by cloud. */
export function moonStrength(night: boolean, glow: number, overcast: number): number {
  return night ? Math.max(0, glow) * Math.max(0, 1 - overcast * 1.4) : 0;
}

/**
 * The scene's highest sun of the day (radians) from the real noon altitude in degrees. It rises and falls with the
 * year, but the lowest suns are lifted: at a true 15 degrees every shadow would cross the whole garden.
 */
export function sunPeak(noon: number): number {
  return Math.min(72, Math.max(22, 26 + (noon - 15) * (36 / 47))) * Math.PI / 180;
}

/**
 * Hoarfrost on upward-facing ground and roofs on a freezing winter's day, 0..1: thickest overnight and at dawn, gone
 * in the warm middle of the day, and melted away by rain.
 */
export function frostCover(hour: number, sunrise: number, sunset: number, wet: number): number {
  const ramp = (x: number) => Math.min(1, Math.max(0, x));
  const midday = ramp((hour - (sunrise + 1)) / 2) * ramp((sunset - 0.5 - hour) / 2);
  return (1 - midday) * (1 - ramp(wet / 0.25));
}

/**
 * A lantern's gentle candle flicker around 1 (about plus or minus 7%): three slow, unrelated waves, so
 * neighbouring lamps (different seeds) never pulse in step and nothing ever strobes.
 */
export function lampFlicker(t: number, seed: number): number {
  return 1 + 0.035 * Math.sin(t * 2.3 + seed * 1.7) + 0.025 * Math.sin(t * 5.9 + seed * 3.1) + 0.012 * Math.sin(t * 13.7 + seed * 5.3);
}

/**
 * How bright a lamp's pool of light on the ground is, 0..1, from the PointLight's intensity. The scenes use
 * different intensity scales (a garden lantern runs at 6, a pond lamp at 1.1), so this is a gentle square-root
 * curve: small lamps still leave a visible pool, the big ones don't blow out.
 */
export function poolStrength(intensity: number): number {
  return intensity > 0 ? Math.min(1, Math.sqrt(intensity / 5)) : 0;
}

/** Radius of a lamp's ground pool from its PointLight range (0 = unlimited), kept small so pools stay local. */
export function poolRadius(distance: number): number {
  return Math.min(distance > 0 ? distance : 6, 6) * 0.55;
}

/** Moonlight on clear nights: a little stronger and cooler than the plain night key light. */
export function moonlight(sunI: number, moon: number): { intensity: number; cool: number } {
  return { intensity: sunI * (1 + 0.35 * moon), cool: 0.5 * moon };
}
