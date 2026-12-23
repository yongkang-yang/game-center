// How weather settles on everything outdoors: snow with ragged edges that gathers on what faces the sky, rain that
// soaks surfaces darker and glossier and leaves puddles on the flat, and lamplight pools at night. The island, the
// code-built props and the loaded buildings all share it, so a roof and the lawn beside it whiten together.
import { Color, Material, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { frostOnGround, gpu, snowOnGround } from './grass';
import { SNOW_FIELD } from './snow-field';
import { withLightPools, withoutLightPools } from './light-pools';

/** Shared by every outdoor material; World drives them. All 0 on a dry day. */
export const surface = {
  /** 0..1 how much snow lies on upward faces (about .3 is a dusting in patches, .8 a full blanket). */
  snow: snowOnGround,
  /** 0..1 hoarfrost of a cold morning: it only pales what it lies on. */
  frost: frostOnGround,
  /** 0..1 how soaked surfaces are. */
  wet: { value: 0 },
  /** 0..1 rain falling now: rings spreading on the puddles. */
  rain: { value: 0 },
  /** What the puddles reflect. */
  sky: { value: new Color('#b9cbe0') },
};

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };

const HELPERS = /* glsl */`
uniform float uFrost, uSnow, uWet, uRain, uSurfTime;
uniform vec3 uSurfSky;
${SNOW_FIELD}// one drop per cell and beat, its ring widening as it fades
float sfRing(vec2 p, float t) {
  vec2 cell = floor(p); float seed = sfHash(cell + 3.7), beat = t + seed * 7.0, k = fract(beat);
  vec2 at = vec2(sfHash(cell + floor(beat)), sfHash(cell - floor(beat) + 9.1)) * 0.5 + 0.25;
  float d = length(fract(p) - at);
  return smoothstep(0.045, 0.0, abs(d - k * 0.3)) * (1.0 - k);
}
`;

const SETTLE = /* glsl */`#include <normal_fragment_maps>
  if (uSnow > 0.004 || uWet > 0.004 || uFrost > 0.004) {
    float sfUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    vec2 sfAt = vPoolW.xz + vPoolW.y * 0.37;
    if (uWet > 0.004) {
      float open = smoothstep(-0.1, 0.75, sfUp);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.74, 0.80), uWet * (0.35 + 0.65 * open));
      roughnessFactor = mix(roughnessFactor, 0.42, uWet * open * 0.75);
      #ifdef SURFACE_PUDDLES
        // water stands on level ground, more readily on stone and earth than in the grass
        float turf = smoothstep(0.02, 0.10, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
        float pool = smoothstep(0.60, 0.70, sfNoise(sfAt * 0.75 + 21.0).x * 0.75 + sfNoise(sfAt * 2.3).x * 0.25 - turf * 0.045)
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
    if (uFrost > 0.004) {
      float rime = smoothstep(0.1, 0.9, sfUp) * uFrost * SNOW_HOLD * (0.35 + 0.65 * sfDrift(sfAt * 1.7 + 5.0).x);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.89, 0.93), rime * 0.62);
    }
    if (uSnow > 0.004) {
      vec3 drift = sfDrift(sfAt);
      float sfRock = 0.0;
      #ifdef SURFACE_PUDDLES
        // an island's boulders hang under its turf, so only their level ledges catch any
        sfRock = 0.35 * step(diffuseColor.g, diffuseColor.r);
      #endif
      float inside = sfInside(drift.x, smoothstep(0.20, 0.60, sfUp - sfRock), uSnow, SNOW_HOLD);
      #ifdef USE_COLOR
        // the roll over an island's rim is all snow, whatever the pattern says
        if (vColor.g > 0.9 && vColor.r < 0.02) inside = 1.0;
      #endif
      // the ground is a little darker right beside the blanket, where its edge keeps the light out
      diffuseColor.rgb *= 1.0 - 0.38 * smoothstep(-0.07, 0.0, inside);
      float cover = smoothstep(0.0, max(0.012, fwidth(inside)), inside);
      if (cover > 0.0) {
        // height of the snow surface as a gradient: a rounded edge, soft drifts on top, and grain up close
        float rise = clamp(inside / 0.10, 0.0, 1.0), near = (1.0 - smoothstep(0.010, 0.035, length(fwidth(sfAt)))) * smoothstep(0.5, 0.85, sfUp);
        vec2 slope = drift.yz * (-0.86 * 0.10 * 2.0 * (1.0 - rise) / 0.10);
        slope += (sfNoise(sfAt * 0.85 + 40.0).yz * 0.85 * 0.36 + sfNoise(sfAt * 2.6 + 11.0).yz * 2.6 * 0.035) * rise;
        slope += sfNoise(sfAt * 19.0).yz * 0.10 * near;
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 lean = (viewMatrix * vec4(slope.x, 0.37 * (slope.x + slope.y), slope.y, 0.0)).xyz;
        vec3 soft = normalize(mix(normal, up, 0.3));
        soft = normalize(soft - (lean - soft * dot(lean, soft)));
        normal = normalize(mix(normal, soft, cover));
        // clean white where it faces the sky, blue where the light has to come through it
        float open = clamp(dot(soft, up), 0.0, 1.0);
        vec3 white = mix(vec3(0.70, 0.80, 0.95), vec3(0.965, 0.975, 0.99), smoothstep(0.55, 0.97, open));
        // single crystals catch the sun as the view moves
        vec2 cell = sfAt * 30.0; float seed = sfHash(floor(cell)), wink = sin(seed * 91.0 + dot(normalize(vViewPosition), vec3(23.0, 31.0, 17.0)));
        white += step(0.86, seed) * smoothstep(0.90, 1.0, wink) * smoothstep(0.24, 0.10, length(fract(cell) - 0.5)) * near * 0.9;
        diffuseColor.rgb = mix(diffuseColor.rgb, white, cover);
        roughnessFactor = mix(roughnessFactor, 0.78, cover);
      }
    }
  }`;

/** Adds snow, rain and lamplight to a compiled standard material's shader. */
export function weatherShader(sh: Shader, puddles = false, hold = 1) {
  sh.uniforms.uSnow = surface.snow;
  sh.uniforms.uFrost = surface.frost;
  sh.uniforms.uWet = surface.wet;
  sh.uniforms.uRain = surface.rain;
  sh.uniforms.uSurfSky = surface.sky;
  sh.uniforms.uSurfTime = gpu.time;
  sh.fragmentShader = `#define SNOW_HOLD ${hold.toFixed(2)}\n` + (puddles ? '#define SURFACE_PUDDLES\n' : '') + HELPERS + sh.fragmentShader.replace('#include <normal_fragment_maps>', SETTLE);
  // the snow on an island's rim sinks into the turf as it thins and is gone when there is none
  sh.vertexShader = 'uniform float uSnow;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_COLOR
      if (color.g > 0.9 && color.r < 0.02) {
        if (uSnow < 0.3) transformed = vec3(0.0);
        else transformed.y -= 0.2 * (1.0 - smoothstep(0.3, 0.5, uSnow));
      }
    #endif`);
  // foliage from Geo carries short normals: one soft light for the whole bush, the same on both sides of a leaf
  sh.vertexShader = 'varying float vSoftly;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
    vSoftly = step(0.1, dot(normal, normal)) * step(dot(normal, normal), 0.7);`);
  sh.fragmentShader = 'varying float vSoftly;\n' + sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
    #ifndef FLAT_SHADED
      if (vSoftly > 0.5) normal = normalize(vNormal);
    #endif`);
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
  const { snow, frost, wet, rain } = surface, saved = [snow.value, frost.value, wet.value, rain.value];
  snow.value = frost.value = wet.value = rain.value = 0;
  try { return withoutLightPools(render); } finally { [snow.value, frost.value, wet.value, rain.value] = saved; }
}
