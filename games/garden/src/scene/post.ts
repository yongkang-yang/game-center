// Post-processing for the "warm diorama" look: a gentle bloom on lamps and windows, then a display-space
// grade (warm tint, lifted shadows, slightly softer contrast and saturation) and a vignette.
// Only used in high quality; low quality renders straight to the screen.
import { WebGLRenderer, Scene, Camera, Vector2, WebGLRenderTarget, HalfFloatType, Color } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    warmth: { value: 1 },          // 0 neutral .. 1 full warm grade
    lift: { value: new Color('#3a2a26') },
    vignette: { value: 0.22 },
    vigColor: { value: new Color('#243348') },
    saturation: { value: 0.93 },
    aspect: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float warmth; uniform vec3 lift; uniform float vignette; uniform vec3 vigColor;
    uniform float saturation; uniform float aspect; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // lift the shadows toward a warm brown, roll the highlights off a little (less "crisp")
      c = lift * 0.11 * warmth + c * (1.0 - 0.11 * warmth);
      c = mix(c, c - 0.05 * c * c, warmth);
      // warm tint, a touch less saturated
      c *= mix(vec3(1.0), vec3(1.035, 1.0, 0.955), warmth);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, mix(1.0, saturation, warmth));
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
  grade: ShaderPass;
  constructor(private renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.32, 0.55, 0.88);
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
  /** night 0..1: lamps bloom more at night; the warm grade eases off a little. */
  mood(night: number, overcast: number) {
    this.bloom.strength = 0.22 + 0.4 * night;
    this.bloom.threshold = 0.9 - 0.25 * night;
    this.grade.uniforms.warmth.value = 1 - 0.35 * night - 0.25 * overcast;
    this.grade.uniforms.vignette.value = 0.2 + 0.08 * night;
  }
  render() { this.composer.render(); }
}
