// GPU-animated details: instanced grass blades that sway in the (real) wind, and shader helpers for the
// sea (waves computed on the GPU instead of rewriting every vertex on the CPU each frame) and the pond.
import { withLightPools } from './light-pools';
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Quaternion, Vector3,
} from 'three';
import { inPond, type PondShape } from '../home-expansion';
import { grassPatchId, grassBlades } from '../landscape';

/** Shared clock + wind for every animated material. */
export const gpu = { time: { value: 0 }, wind: { value: 0.05 }, day: { value: 1 } };

/** 0..1 how much snow lies on upward faces; surface.ts shares it with every outdoor material. */
export const snowOnGround = { value: 0 };

function bladeGeometry() {
  // a tapered blade: two quads and a tip, slightly curved forward; y from 0 to 1 (scaled per instance)
  const w = 0.5;
  const pts = [
    [-w, 0, 0], [w, 0, 0], [-w * 0.75, 0.45, 0.04], [w * 0.75, 0.45, 0.04], [-w * 0.4, 0.8, 0.12], [w * 0.4, 0.8, 0.12], [0, 1, 0.22],
  ];
  const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6];
  const pos: number[] = [];
  for (const i of idx) pos.push(...pts[i]);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Grass blades scattered over the island top. `R` is the island outline, `blocked` keeps them off beds,
 * paths, the pond and the cottage.
 */
/** Swaying blades drawn per five generated (see grassField). */
const GRASS_KEEP_OF_5 = 2;

export function grassField(R: (a: number) => number, blocked: (x: number, z: number) => boolean, count: number, colors: string[], seed = 7) {
  const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.95, flatShading: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = gpu.time;
    sh.uniforms.uWind = gpu.wind;
    sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
      float h = position.y * position.y;
      float gust = 0.6 + 0.4 * sin(uTime * 0.7 + ip.x * 0.15 + ip.z * 0.1);
      transformed.x += h * (sin(uTime * 1.9 + ip.x * 0.9 + ip.z * 0.6) * 0.45 + 0.55) * uWind * gust * 3.0;
      transformed.z += h * cos(uTime * 1.5 + ip.z * 0.8) * uWind * 1.2;`);
    // blades are lit like the grass they stand on: soften the normal toward up
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), 0.7));');
    // both faces use the (mostly upward) vertex normal, so the back of a blade isn't lit from below
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    // blades under a lantern catch its warm pool of light, like the lawn they stand on
    withLightPools(sh);
    // snow weighs on the blades: they sink into it and whiten from the tip
    sh.uniforms.uSnow = snowOnGround;
    sh.vertexShader = 'uniform float uSnow; varying float vFrost;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y *= 1.0 - 0.55 * uSnow; vFrost = uSnow * smoothstep(0.1, 0.9, position.y);');
    sh.fragmentShader = 'varying float vFrost;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), vFrost * 0.9);');
  };
  const geo = bladeGeometry();
  const mesh = new InstancedMesh(geo, mat, count);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0), col = new Color();
  let n = 0;
  const patches: string[] = [];
  let k = 0;
  for (const blade of grassBlades(R, blocked, count, seed)) {
    // The lawn now carries its own texture (mottled cap, clumps, clover): keep only a light scattering of
    // swaying blades, a little shorter, so the grass reads calm rather than busy. The full blade list (and so
    // every grass patch ID) is unchanged; skipped blades are simply not drawn.
    if (k++ % 5 >= GRASS_KEEP_OF_5) continue;
    p.set(blade.x, blade.y, blade.z);
    q.setFromAxisAngle(up, blade.angle);
    s.set(blade.width, blade.height * 0.8, blade.depth);
    m.compose(p, q, s);
    mesh.setMatrixAt(n, m);
    patches.push(grassPatchId(blade.x, blade.z));
    mesh.setColorAt(n, col.set(colors[Math.floor(blade.color * colors.length)]).multiplyScalar(blade.shade));
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.noAO = true;
  mesh.frustumCulled = false;
  mesh.userData.grassSource = {
    matrices: new Float32Array(mesh.instanceMatrix.array), colors: new Float32Array(mesh.instanceColor!.array), patches,
  };
  return mesh;
}

/** Compact from the immutable source: switching quality or refreshing never grows removed blades back. */
export function setGrassCleared(mesh: InstancedMesh, ids: readonly string[], low: boolean, back: ReadonlyMap<string, number> = new Map(), pondShape: PondShape = 1, covered: (x: number, z: number) => boolean = () => false) {
  const source = mesh.userData.grassSource as { matrices: Float32Array; colors: Float32Array; patches: string[] };
  const cleared = new Set(ids);
  let n = 0;
  source.patches.forEach((patch, i) => {
    const regrown = cleared.has(patch) ? back.get(patch) : 1;
    if (!regrown) return;
    if (covered(source.matrices[i * 16 + 12], source.matrices[i * 16 + 14])) return;
    if (pondShape !== 1 && inPond(source.matrices[i * 16 + 12], source.matrices[i * 16 + 14], pondShape, .06)) return;
    mesh.instanceMatrix.array.set(source.matrices.subarray(i * 16, i * 16 + 16), n * 16);
    // a lawn patch growing back: shorter blades (scale the blade's up axis)
    if (regrown < 1) for (const k of [4, 5, 6]) mesh.instanceMatrix.array[n * 16 + k] *= regrown;
    mesh.instanceColor!.array.set(source.colors.subarray(i * 3, i * 3 + 3), n * 3);
    n++;
  });
  mesh.count = low ? Math.floor(n * 0.6) : n;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor!.needsUpdate = true;
  return n;
}

/** Waves on the GPU: the same two sine swells the CPU version had, plus pale crests. */
export function gpuSea(mat: MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = gpu.time;
    sh.vertexShader = 'uniform float uTime; varying float vWaveH;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float wh = sin(position.x * 0.045 + uTime * 0.6) * 0.9 + cos(position.z * 0.05 + uTime * 0.45) * 0.8
               + sin((position.x + position.z) * 0.12 + uTime * 1.1) * 0.18;
      transformed.y += wh;
      vWaveH = wh;`);
    sh.fragmentShader = 'varying float vWaveH;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.95, 1.0), smoothstep(1.15, 1.75, vWaveH) * 0.45);`);
  };
}

/** Pond surface: slow moving glints, like light through ripples. */
export function gpuPond(mat: MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = gpu.time;
    sh.vertexShader = 'varying vec3 vPondW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vPondW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.uniforms.uDay = gpu.day;
    sh.fragmentShader = 'uniform float uTime; uniform float uDay; varying vec3 vPondW;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // Soft, organic sunlit caustic ribbons without any repeating dot grid; daylight only
      vec2 q = vPondW.xz * 2.6;
      float w1 = sin(q.x * 1.4 + q.y * 0.6 + uTime * 0.45) + sin(q.y * 1.8 - q.x * 0.5 - uTime * 0.38);
      float w2 = sin((q.x * 0.9 - q.y * 1.3) * 1.2 + uTime * 0.32);
      float lines = smoothstep(0.16, 0.0, abs(w1 + w2 * 0.6)) * 0.085;
      float sheen = smoothstep(0.25, 0.0, abs(w1 - w2)) * 0.035;
      totalEmissiveRadiance += vec3(0.86, 0.96, 1.0) * (lines + sheen) * uDay;`);
  };
}

export type { Object3D };
