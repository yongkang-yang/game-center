// How weather settles on everything outdoors: snow with ragged edges that gathers on what faces the sky, rain that
// soaks surfaces darker and glossier and leaves puddles on the flat, and lamplight pools at night. The island, the
// code-built props and the loaded buildings all share it, so a roof and the lawn beside it whiten together.
import { Color, Material, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { gpu, snowOnGround } from './grass';
import { withLightPools, withoutLightPools } from './light-pools';

/** Shared by every outdoor material; World drives them. All 0 on a dry day. */
export const surface = {
  /** 0..1 how much snow lies on upward faces (about .3 is a dusting in patches, .8 a full blanket). */
  snow: snowOnGround,
  /** 0..1 how soaked surfaces are. */
  wet: { value: 0 },
  /** 0..1 rain falling now: rings spreading on the puddles. */
  rain: { value: 0 },
  /** What the puddles reflect. */
  sky: { value: new Color('#b9cbe0') },
};

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };

const HELPERS = /* glsl */`
uniform float uSnow, uWet, uRain, uSurfTime;
uniform vec3 uSurfSky;
float sfHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float sfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sfHash(i), sfHash(i + vec2(1.0, 0.0)), f.x), mix(sfHash(i + vec2(0.0, 1.0)), sfHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// one drop per cell and beat, its ring widening as it fades
float sfRing(vec2 p, float t) {
  vec2 cell = floor(p); float seed = sfHash(cell + 3.7), beat = t + seed * 7.0, k = fract(beat);
  vec2 at = vec2(sfHash(cell + floor(beat)), sfHash(cell - floor(beat) + 9.1)) * 0.5 + 0.25;
  float d = length(fract(p) - at);
  return smoothstep(0.045, 0.0, abs(d - k * 0.3)) * (1.0 - k);
}
`;

const SETTLE = /* glsl */`#include <normal_fragment_maps>
  if (uSnow > 0.004 || uWet > 0.004) {
    float sfUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    vec2 sfAt = vPoolW.xz + vPoolW.y * 0.37;
    float sfDrift = sfNoise(sfAt * 0.9) * 0.65 + sfNoise(sfAt * 3.1 + 7.0) * 0.35;
    if (uWet > 0.004) {
      float open = smoothstep(-0.1, 0.75, sfUp);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.74, 0.80), uWet * (0.35 + 0.65 * open));
      roughnessFactor = mix(roughnessFactor, 0.42, uWet * open * 0.75);
      #ifdef SURFACE_PUDDLES
        // water stands on level ground, more readily on stone and earth than in the grass
        float turf = smoothstep(0.02, 0.10, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
        float pool = smoothstep(0.60, 0.70, sfNoise(sfAt * 0.75 + 21.0) * 0.75 + sfNoise(sfAt * 2.3) * 0.25 - turf * 0.045)
          * smoothstep(0.985, 0.998, sfUp) * smoothstep(0.25, 0.8, uWet);
        if (pool > 0.0) {
          float ring = uRain > 0.01 ? (sfRing(vPoolW.xz * 3.2, uSurfTime * 1.1) + sfRing(vPoolW.xz * 4.3 + 5.3, uSurfTime * 1.35)) * uRain : 0.0;
          float graze = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62 + uSurfSky * (0.16 + 0.5 * graze), pool * 0.85);
          diffuseColor.rgb += uSurfSky * ring * pool * 0.45;
          // not a mirror: a nearby lantern would burn a hard arc where its glint meets the edge of the water
          roughnessFactor = mix(roughnessFactor, 0.42, pool);
        }
      #endif
    }
    if (uSnow > 0.004) {
      float lies = smoothstep(0.28, 0.80, sfUp);
      float cover = smoothstep(0.0, 0.16, lies * uSnow * SNOW_HOLD * 1.75 - sfDrift * 0.78);
      // thin snow lets the ground through; deep snow is softly blue in its hollows
      vec3 white = mix(vec3(0.80, 0.86, 0.95), vec3(0.95, 0.965, 0.99), smoothstep(0.2, 0.75, sfDrift));
      diffuseColor.rgb = mix(diffuseColor.rgb, white, cover * (0.72 + 0.28 * smoothstep(0.2, 0.7, uSnow)));
      roughnessFactor = mix(roughnessFactor, 0.82, cover);
    }
  }`;

/** Adds snow, rain and lamplight to a compiled standard material's shader. */
export function weatherShader(sh: Shader, puddles = false, hold = 1) {
  sh.uniforms.uSnow = surface.snow;
  sh.uniforms.uWet = surface.wet;
  sh.uniforms.uRain = surface.rain;
  sh.uniforms.uSurfSky = surface.sky;
  sh.uniforms.uSurfTime = gpu.time;
  sh.fragmentShader = `#define SNOW_HOLD ${hold.toFixed(2)}\n` + (puddles ? '#define SURFACE_PUDDLES\n' : '') + HELPERS + sh.fragmentShader.replace('#include <normal_fragment_maps>', SETTLE);
  withLightPools(sh);
}

/**
 * Lets the weather settle on a material, keeping any shader changes it already has. Its clones inherit it.
 * `hold` below 1 keeps less snow: dug earth and living plants show through where a lawn is already white.
 */
export function weathered<T extends Material>(material: T, puddles = false, hold = 1): T {
  if (material.userData.weathered) return material;
  const before = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const key = `weather${puddles ? ':puddles' : ''}${hold === 1 ? '' : `:${hold}`}${before ? `:${before.toString()}` : ''}`;
  material.onBeforeCompile = (sh, renderer) => { before?.call(material, sh, renderer); weatherShader(sh as unknown as Shader, puddles, hold); };
  material.customProgramCacheKey = () => key;
  material.userData.weathered = true;
  const plain = material as Material, clone = plain.clone;
  plain.clone = function (this: Material) {
    const copy = clone.call(this) as Material;
    copy.userData.weathered = false;
    return weathered(copy, puddles, hold);
  } as Material['clone'];
  material.needsUpdate = true;
  return material;
}

/** Weathers every solid material of a loaded model. Glass and water keep their own look. */
export function weatherModel(root: Object3D) {
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      if (mat instanceof MeshStandardMaterial && !mat.transparent) weathered(mat);
    }
  });
}

/** Models that stand outdoors and stay put. Rooms, people, animals and vehicles are left alone. */
export const standsOutdoors = (url: string) =>
  /models\/(beach|decor|farm|gate|island|lighthouse|manor|trees|snow|tropical)\/|models\/interior\/cottage-shell\.|models\/airport\/(hangar|terminal|tower)|models\/industry\/(?!cargo_wagon|flower_wagon|locomotive)/.test(url)
  && !/farm\/(cow|hen|pig)\./.test(url);

/** Runs a render with the weather and lamps switched off: object thumbnails share these materials. */
export function withoutWeather<T>(render: () => T): T {
  const { snow, wet, rain } = surface, saved = [snow.value, wet.value, rain.value];
  snow.value = wet.value = rain.value = 0;
  try { return withoutLightPools(render); } finally { [snow.value, wet.value, rain.value] = saved; }
}
