import { Color, Vector4 } from 'three';

/**
 * Warm pools of lamplight on the ground at night. The scene's PointLights fall off fast and light only what
 * faces them, so a lantern alone barely touches the lawn under it. Materials patched with withLightPools add
 * a soft, coloured glow around the nearest few lamps (World picks them every frame), lit by the surface's own
 * colour so a pool on grass reads green-gold and one on a path reads warm stone.
 */
export const POOL_COUNT = 8;

/** xyz = world position, w = radius (0 = unused). */
const poolPos = { value: Array.from({ length: POOL_COUNT }, () => new Vector4(0, -1e4, 0, 0)) };
/** Pool colour already scaled by its strength and the night glow. */
const poolCol = { value: Array.from({ length: POOL_COUNT }, () => new Color(0, 0, 0)) };

export const lightPools = { pos: poolPos.value, col: poolCol.value };

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };

export function withLightPools(sh: Shader): void {
  sh.uniforms.uPoolPos = poolPos;
  sh.uniforms.uPoolCol = poolCol;
  sh.vertexShader = 'varying vec3 vPoolW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 poolP = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      poolP = batchingMatrix * poolP;
    #endif
    #ifdef USE_INSTANCING
      poolP = instanceMatrix * poolP;
    #endif
    vPoolW = (modelMatrix * poolP).xyz;`);
  sh.fragmentShader = `varying vec3 vPoolW;\nuniform vec4 uPoolPos[${POOL_COUNT}];\nuniform vec3 uPoolCol[${POOL_COUNT}];\n` +
    sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    vec3 poolLight = vec3(0.0);
    for (int i = 0; i < ${POOL_COUNT}; i++) {
      vec4 pp = uPoolPos[i];
      if (pp.w <= 0.0) continue;
      vec3 pd = vPoolW - pp.xyz;
      // flatten the pool a little, so it spreads over the ground rather than lighting a ball in the air
      pd.y *= 1.6;
      float pk = max(0.0, 1.0 - dot(pd, pd) / (pp.w * pp.w));
      poolLight += uPoolCol[i] * pk * pk;
    }
    totalEmissiveRadiance += poolLight * (diffuseColor.rgb * 0.9 + 0.04);`);
}

const saved = new Float32Array(POOL_COUNT);
/** Runs a render with the pools switched off: object thumbnails share these materials but not the night garden. */
export function withoutLightPools<T>(render: () => T): T {
  for (let i = 0; i < POOL_COUNT; i++) { saved[i] = poolPos.value[i].w; poolPos.value[i].w = 0; }
  try { return render(); } finally { for (let i = 0; i < POOL_COUNT; i++) poolPos.value[i].w = saved[i]; }
}
