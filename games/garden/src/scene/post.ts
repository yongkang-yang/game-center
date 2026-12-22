// Post-processing for the "warm diorama" look: a gentle bloom on lamps and windows, then a display-space
// grade (warm tint, lifted shadows, slightly softer contrast and saturation) and a vignette.
// Only used in high quality; low quality renders straight to the screen.
import { WebGLRenderer, Scene, Camera, Vector2, WebGLRenderTarget, HalfFloatType, Color } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import type { Object3D, Material } from 'three';

/**
 * Ambient occlusion that darkens creases and contact spots (under pots, between rocks, where the
 * cottage meets the grass). Rendered at half resolution; sprites, transparent things, the sky dome
 * and the sea are left out of the normal/depth pass so they never cast AO halos.
 */
class SoftAO extends GTAOPass {
  private hidden: Object3D[] = [];
  setSize(w: number, h: number) { super.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2))); }
  override render(...args: Parameters<GTAOPass['render']>) {
    // The preceding beauty pass already rendered shadows. AO reads normals and depth only.
    const shadow = args[0].shadowMap;
    const { autoUpdate, needsUpdate } = shadow;
    shadow.autoUpdate = shadow.needsUpdate = false;
    try { super.render(...args); }
    finally { Object.assign(shadow, { autoUpdate, needsUpdate }); }
  }
  _overrideVisibility() {
    this.scene.traverseVisible((o) => {
      const m = (o as unknown as { material?: Material | Material[] }).material;
      const mat = Array.isArray(m) ? m[0] : m;
      const primitive = o as Object3D & { isPoints?: boolean; isLine?: boolean; isLine2?: boolean; isSprite?: boolean };
      if (primitive.isPoints || primitive.isLine || primitive.isLine2 || primitive.isSprite || o.userData.noAO ||
        (mat && (mat.transparent || (mat as { isShaderMaterial?: boolean }).isShaderMaterial))) {
        o.visible = false;
        this.hidden.push(o);
      }
    });
  }
  _restoreVisibility() {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }
}

const VIG_NIGHT = new Color('#243348');

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    warmth: { value: 1 },          // 0 neutral .. 1 full warm grade
    lift: { value: new Color('#3a2a26') },
    vignette: { value: 0.22 },
    vigColor: { value: new Color('#243348') },
    saturation: { value: 1 },
    contrast: { value: 0.12 },
    aspect: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float warmth; uniform vec3 lift; uniform float vignette; uniform vec3 vigColor;
    uniform float saturation; uniform float contrast; uniform float aspect; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // a whisper of warm lift in the darks, then a gentle S-curve so forms keep their volume
      c = mix(c, lift * 0.06 + c * 0.94, warmth);
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
      c *= mix(vec3(1.0), vec3(1.02, 1.0, 0.975), warmth);
      // vibrance: dull colours gain more than colours that are already strong
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c = mix(vec3(l), c, 1.0 + (saturation - 1.0) * (1.0 - 0.6 * sat));
      // soft vignette toward a dusky blue
      vec2 d = (vUv - 0.5) * vec2(aspect, 1.0);
      float v = smoothstep(0.35, 1.05, length(d) * 1.15);
      c = mix(c, c * 0.55 + vigColor * 0.18, v * vignette * 2.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export class Post {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  ao: GTAOPass;
  grade: ShaderPass;
  constructor(private renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    // stencil: the pond cuts its hole in the island with it
    const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4, stencilBuffer: true });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new SoftAO(scene, camera, size.x / 2, size.y / 2);
    this.ao.blendIntensity = 0.7;
    this.ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12, distanceFallOff: 1 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.2, 0.25, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }
  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.grade.uniforms.aspect.value = w / h;
  }
  /** Keep lamp glow and colour separation through the day/night cycle. */
  mood(night: number, overcast: number, clear = 0) {
    this.bloom.strength = 0.12 + 0.3 * night;
    this.bloom.threshold = 0.96 - 0.18 * night;
    this.grade.uniforms.warmth.value = 0.65 - 0.2 * night - 0.35 * overcast;
    // Clear days have no dark frame at all; night keeps a dusky blue one.
    this.grade.uniforms.vignette.value = 0.06 + 0.16 * night - 0.06 * clear;
    this.grade.uniforms.vigColor.value.set('#5a4a3c').lerp(VIG_NIGHT, night);
    this.grade.uniforms.saturation.value = 1.1 + 0.08 * clear - 0.2 * night;
    this.grade.uniforms.contrast.value = 0.14 - 0.06 * overcast;
  }
  render() { this.composer.render(); }
}
