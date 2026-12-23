import assert from 'node:assert/strict';
import { shadowFrame, rainDrift, wetnessStep, particleLight, moonStrength, frostCover, lampFlicker, poolStrength, poolRadius, moonlight, RAIN_STRENGTH, SHADOW_HALF_MIN, SHADOW_HALF_MAX } from '../src/scene/sky-light';

const sun = { x: 0.5, y: 0.8, z: -0.3 };
const origin = { x: 0, y: 0, z: 0 };

// the shadow square keeps the old tight size close up and widens, in steps, for wide views
assert.equal(shadowFrame(origin, sun, 8, 2048).half, SHADOW_HALF_MIN);
assert.equal(shadowFrame(origin, sun, 20, 2048).half, SHADOW_HALF_MIN);
assert.equal(shadowFrame(origin, sun, 200, 2048).half, SHADOW_HALF_MAX);
const halves = new Set<number>();
for (let d = 5; d <= 80; d += 0.25) halves.add(shadowFrame(origin, sun, d, 2048).half);
assert.ok(halves.size <= 6, `half-extent should change in a few steps, got ${halves.size}`);
for (const h of halves) assert.ok(h >= SHADOW_HALF_MIN && h <= SHADOW_HALF_MAX);
// a wide view of the Lv3 manor reaches the farm island (~21 m out)
assert.ok(shadowFrame(origin, sun, 45, 2048).half >= 22);

// the centre stays where the camera looks (within a few texels) and lies on the sun's line through the target
for (const t of [{ x: 21, y: 0, z: 0 }, { x: 16, y: 0.5, z: 10 }, { x: -3.3, y: 0, z: 7.1 }]) {
  const f = shadowFrame(t, sun, 40, 2048);
  const texel = (f.half * 2) / 2048;
  assert.ok(Math.hypot(f.x - t.x, f.y - t.y, f.z - t.z) < texel * 6, 'shadow centre near target');
}

// snapping: tiny pans inside one grid cell leave the shadow camera where it was, so edges do not crawl
const a = shadowFrame({ x: 5, y: 0, z: 5 }, sun, 30, 2048);
const b = shadowFrame({ x: 5.001, y: 0, z: 5.001 }, sun, 30, 2048);
assert.deepEqual(a, b);
// a pan along the sun's own direction moves the centre along that line only (no in-plane change, so no shimmer)
const len = Math.hypot(sun.x, sun.y, sun.z);
const c = shadowFrame({ x: 5 + sun.x / len, y: sun.y / len, z: 5 + sun.z / len }, sun, 30, 2048);
const moved = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
const along = (moved.x * sun.x + moved.y * sun.y + moved.z * sun.z) / len;
assert.ok(Math.abs(Math.hypot(moved.x, moved.y, moved.z) - Math.abs(along)) < 1e-9);

// sun straight overhead: no light-space axes to snap to, so it just follows the target
assert.deepEqual(shadowFrame({ x: 3, y: 0, z: 4 }, { x: 0, y: 1, z: 0 }, 10, 1024), { half: SHADOW_HALF_MIN, x: 3, y: 0, z: 4 });
for (const v of Object.values(shadowFrame({ x: 3, y: 0, z: 4 }, { x: 0, y: 0, z: 0 }, 10, 1024))) assert.ok(Number.isFinite(v));

// rain leans more in wind, but never flat
assert.equal(rainDrift(0), 0);
assert.equal(rainDrift(-3), 0);
assert.ok(rainDrift(6) > rainDrift(2));
assert.equal(rainDrift(40), rainDrift(14));
assert.ok(rainDrift(14) < 19 * 0.3, 'strong wind still falls far more than it drifts');

// wet ground soaks in quickly, never overshoots, and dries slowly afterwards
let w = 0;
for (let i = 0; i < 600; i++) w = wetnessStep(w, RAIN_STRENGTH.heavy, 1 / 60);
assert.ok(w > 0.95 && w <= 1, `heavy rain soaks the ground in ~10 s, got ${w}`);
let dry = w;
for (let i = 0; i < 600; i++) dry = wetnessStep(dry, 0, 1 / 60);
assert.ok(dry > 0.75 && dry < w, 'still visibly wet ten seconds after the rain stops');
for (let i = 0; i < 6000; i++) dry = wetnessStep(dry, 0, 1 / 60);
assert.equal(dry, 0);
// drizzle leaves the ground less soaked than a downpour, and switching to it lets a soaked island dry part way
let dz = 0;
for (let i = 0; i < 3000; i++) dz = wetnessStep(dz, RAIN_STRENGTH.drizzle, 1 / 60);
assert.ok(dz < w && dz > 0.6);
assert.ok(wetnessStep(1, RAIN_STRENGTH.drizzle, 1) < 1 && wetnessStep(1, RAIN_STRENGTH.drizzle, 100) === dz);
for (const k of ['clear', 'fog', 'snow']) assert.equal(RAIN_STRENGTH[k], undefined, `${k} does not wet the ground`);

// unlit particles: full in daylight, dimmer at night, never invisible
assert.equal(particleLight(0, 0), 1);
assert.ok(particleLight(1, 0) < 0.5);
assert.ok(particleLight(1, 1) >= 0.42);
assert.ok(particleLight(0, 1) < 1 && particleLight(0, 1) > 0.85);

// the moon shows on clear nights only
assert.equal(moonStrength(false, 1, 0), 0);
assert.equal(moonStrength(true, 1, 0), 1);
assert.ok(moonStrength(true, 1, 0.3) > 0 && moonStrength(true, 1, 0.3) < 1);
assert.equal(moonStrength(true, 1, 0.8), 0);


// low quality caps the square (fewer texels), and the per-frame call can reuse one output object
assert.equal(shadowFrame(origin, sun, 200, 1024, 19).half, 19);
assert.equal(shadowFrame(origin, sun, 200, 1024, 5).half, SHADOW_HALF_MIN);
const out = { half: 0, x: 0, y: 0, z: 0 };
assert.equal(shadowFrame({ x: 2, y: 0, z: 1 }, sun, 30, 2048, SHADOW_HALF_MAX, out), out);
assert.deepEqual(out, shadowFrame({ x: 2, y: 0, z: 1 }, sun, 30, 2048));

// winter frost: thick at dawn and at night, gone at noon and on wet ground
const dawn = frostCover(8, 8.5, 16.5, 0), noon = frostCover(12.5, 8.5, 16.5, 0), night = frostCover(22, 8.5, 16.5, 0);
assert.ok(dawn === 1 && night === 1 && noon === 0, 'frost lies through the cold hours and is gone by midday');
assert.ok(frostCover(10.5, 8.5, 16.5, 0) > 0 && frostCover(10.5, 8.5, 16.5, 0) < 1, 'it thins as the morning warms');
assert.equal(frostCover(8, 8.5, 16.5, 0.4), 0);
assert.ok(frostCover(8, 8.5, 16.5, 0.1) < dawn);

// lamp flicker: gentle, never dark, and two lamps don't pulse together
let lo = 2, hi = 0, same = 0;
for (let i = 0; i < 2000; i++) {
  const a = lampFlicker(i * 0.05, 0), b = lampFlicker(i * 0.05, 1);
  lo = Math.min(lo, a); hi = Math.max(hi, a);
  if (Math.abs(a - b) < 0.005) same++;
}
assert.ok(lo > 0.92 && hi < 1.08 && hi - lo > 0.05, 'flicker is visible but gentle');
assert.ok(same < 200, 'neighbouring lamps flicker out of step');

// ground pools: brighter lamps leave brighter pools, capped; ranges stay local
assert.equal(poolStrength(0), 0);
assert.ok(poolStrength(1.1) > 0.4 && poolStrength(1.1) < poolStrength(6));
assert.equal(poolStrength(6), 1);
assert.equal(poolRadius(8), 3.3000000000000003);
assert.ok(poolRadius(2.9) < poolRadius(5));
assert.equal(poolRadius(0), poolRadius(6));

// moonlight: unchanged without a moon, brighter and cooler with one
assert.deepEqual(moonlight(0.8, 0), { intensity: 0.8, cool: 0 });
assert.ok(moonlight(0.8, 1).intensity > 1 && moonlight(0.8, 1).cool > 0);

console.log('sky-light ok');
