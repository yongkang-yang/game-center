// Where snow lies and how it is shaped. The lawn, everything standing on it and the grass blades read the same field, so
// a blade is buried exactly where the blanket is and shows where it has melted open.

/** Vertex colour of the snow rolled over an island's rim. Nothing else is painted with it: the weather shader shows it. */
export const SNOW_ROLL = '#00ffea';

/** GLSL: `sfNoise` returns value noise with its gradient; `sfDrift` the 0..1 pattern snow gathers and melts in. */
export const SNOW_FIELD = /* glsl */`
float sfHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// x = value, yz = gradient; quintic, so lit slopes have no creases along the cells
vec3 sfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = sfHash(i), b = sfHash(i + vec2(1.0, 0.0)), c = sfHash(i + vec2(0.0, 1.0)), d = sfHash(i + vec2(1.0, 1.0)), k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}
vec3 sfDrift(vec2 p) {
  vec3 broad = sfNoise(p * 0.62 + 3.0), fine = sfNoise(p * 2.1 + 7.0), crumb = sfNoise(p * 7.3 + 19.0);
  return vec3(broad.x * 0.64 + fine.x * 0.25 + crumb.x * 0.11, broad.yz * 0.62 * 0.64 + fine.yz * 2.1 * 0.25 + crumb.yz * 7.3 * 0.11);
}
// how far a spot is inside the blanket: below 0 is bare, a little above 0 is its rounded edge
float sfInside(float drift, float lies, float snow, float hold) { return lies * snow * hold * 1.75 - drift * 0.86; }
`;
