// Weather effects around the island: rain streaks, snowflakes, hail, low mist, lightning bolts.
// The sky, light and fog changes live in World.applyTime; this only owns the particles, the mist and the bolt.
import {
  BufferGeometry, Float32BufferAttribute, Points, PointsMaterial, Group, CanvasTexture,
  Mesh, MeshBasicMaterial, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial, Quaternion, Vector3, AdditiveBlending, Color, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';
import type { WeatherKind } from '../sim';
import { rainDrift } from './sky-light';

const AREA_X = 16, AREA_Z = 14, TOP = 16;
// Azimuth (around the island centre) the default camera looks towards: bolts strike in that arc so they are seen.
const FORWARD = Math.atan2(-17, -12);
const BOLT_GEO = new CylinderGeometry(1, 1, 1, 5, 1, true);

function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

/** Hard-edged round stone with a faint grey rim, so hail reads as white dots even on a pale sky. */
function stoneTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(120,135,155,.85)'; g.beginPath(); g.arc(16, 16, 14, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(16, 16, 11, 0, Math.PI * 2); g.fill();
  return new CanvasTexture(c);
}

/** A few soft overlapping puffs on a wide canvas: one bank of low mist, brighter in the middle. */
function mistTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  for (const [x, y, r, a] of [[64, 36, 30, 0.55], [38, 38, 22, 0.45], [92, 38, 24, 0.45], [20, 42, 14, 0.3], [110, 42, 14, 0.3], [56, 28, 18, 0.35], [78, 30, 16, 0.35]]) {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,255,255,${a})`); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 64);
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

/** Falling rain: thin ribbons turned toward the camera, moved entirely on the GPU. */
function rainCurtain(n: number, len: number, speed: number) {
  const g = new InstancedBufferGeometry(), at = new Float32Array(n * 4);
  g.setAttribute('position', new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  for (let i = 0; i < n; i++) at.set([(Math.random() - 0.5) * AREA_X * 2, Math.random() * TOP, (Math.random() - 0.5) * AREA_Z * 2, Math.random()], i * 4);
  g.setAttribute('at', new InstancedBufferAttribute(at, 4));
  g.instanceCount = n;
  const mat = new ShaderMaterial({
    uniforms: { t: { value: 0 }, len: { value: len }, speed: { value: speed }, drift: { value: 0 }, color: { value: new Color() }, opacity: { value: 0.5 } },
    vertexShader: `attribute vec4 at; uniform float t, len, speed, drift; varying float vTail; varying float vSeed; varying float vNear;
      void main() {
        float span = ${(TOP + 1).toFixed(1)}, pace = speed * (0.85 + 0.3 * at.w);
        float y = mod(at.y - t * pace, span) - 1.0;
        // leaning with the wind; the whole curtain is centred on the island half way down
        vec3 axis = normalize(vec3(-drift / speed, 1.0, 0.0));
        vec3 p = vec3(at.x, y, at.z); p.x += (${(TOP / 2).toFixed(1)} - y) * drift / speed;
        vec4 w = modelMatrix * vec4(p + axis * len * (0.7 + 0.6 * at.w) * position.y, 1.0);
        vec3 toEye = cameraPosition - w.xyz;
        // never thinner than about a pixel, so far streaks stay visible without glittering
        float width = max(0.009, length(toEye) * 0.0008);
        w.xyz += normalize(cross(axis, toEye)) * position.x * width * (1.0 - position.y);
        vTail = 1.0 - position.y; vSeed = at.w; vNear = smoothstep(2.5, 7.0, length(toEye)); // none smear across the lens
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying float vTail; varying float vSeed; varying float vNear;
      void main() { gl_FragColor = vec4(color, opacity * vNear * vTail * (0.55 + 0.45 * vSeed));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: DoubleSide,
  });
  const m = new Mesh(g, mat);
  m.frustumCulled = false; m.renderOrder = 3; m.name = 'rain';
  return m;
}

/** Drops bursting on the lawn and paths: a flat ring that opens and fades, each spot in its own rhythm. */
function splashField(n: number) {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0, -1], 3));
  g.setAttribute('at', new InstancedBufferAttribute(new Float32Array(n * 3), 3));
  g.instanceCount = 0;
  const mat = new ShaderMaterial({
    uniforms: { t: { value: 0 }, color: { value: new Color() }, opacity: { value: 0.5 } },
    vertexShader: `attribute vec3 at; uniform float t; varying vec2 vAt; varying float vLife;
      void main() {
        float beat = t * (1.5 + at.z) + at.z * 9.0; vLife = fract(beat);
        vAt = position.xz;
        vec3 p = vec3(at.x + sin(floor(beat) * 12.9) * 0.22, 0.055, at.y + cos(floor(beat) * 7.3) * 0.22) + position * 0.17 * (0.7 + 0.6 * at.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying vec2 vAt; varying float vLife;
      void main() {
        float d = length(vAt), ring = smoothstep(0.16, 0.0, abs(d - 0.15 - vLife * 0.75)) * (1.0 - vLife);
        float drop = smoothstep(0.22, 0.0, d) * smoothstep(0.35, 0.0, vLife);
        gl_FragColor = vec4(color, opacity * max(ring, drop));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: DoubleSide,
  });
  const m = new Mesh(g, mat);
  m.frustumCulled = false; m.renderOrder = 3; m.name = 'rain-splashes';
  return m;
}

/** `mist`: banks of low cloud drifting through the scene, with their peak opacity. */
interface Recipe { rain: number; len: number; speed: number; snow: number; hail: number; bolts: boolean; mist: number; mistOpacity: number }
const RECIPES: Partial<Record<WeatherKind, Recipe>> = {
  fog: { rain: 0, len: 0, speed: 0, snow: 0, hail: 0, bolts: false, mist: 16, mistOpacity: 0.34 },
  drizzle: { rain: 1100, len: 0.32, speed: 14, snow: 0, hail: 0, bolts: false, mist: 0, mistOpacity: 0 },
  rain: { rain: 2400, len: 0.55, speed: 19, snow: 0, hail: 0, bolts: false, mist: 0, mistOpacity: 0 },
  heavy: { rain: 4200, len: 0.8, speed: 24, snow: 0, hail: 0, bolts: false, mist: 6, mistOpacity: 0.16 },
  thunder: { rain: 3800, len: 0.75, speed: 24, snow: 0, hail: 0, bolts: true, mist: 6, mistOpacity: 0.16 },
  sleet: { rain: 1000, len: 0.3, speed: 16, snow: 500, hail: 0, bolts: false, mist: 0, mistOpacity: 0 },
  snow: { rain: 0, len: 0, speed: 0, snow: 1600, hail: 0, bolts: false, mist: 0, mistOpacity: 0 },
  hail: { rain: 700, len: 0.4, speed: 20, snow: 0, hail: 900, bolts: false, mist: 0, mistOpacity: 0 },
};
const HAZE = new Color(), RAIN_COLOR = new Color('#e3eefa'), SNOW_COLOR = new Color('#ffffff'), NIGHT_SNOW = new Color('#a9b4cf');

export class WeatherFx {
  group = new Group();
  readonly precipitation = new Group();

  constructor() {
    this.group.add(this.precipitation, this.mistLayer);
  }
  private rain: ReturnType<typeof rainCurtain> | null = null;
  private splashes: ReturnType<typeof splashField> | null = null;
  private ground: { key: number; radius: (a: number) => number } | null = null;
  private snow: Points<BufferGeometry, PointsMaterial> | null = null;
  /** A sparser layer of bigger flakes, so snowfall has depth instead of one even dot size. */
  private snowBig: Points<BufferGeometry, PointsMaterial> | null = null;
  private hail: Points<BufferGeometry, PointsMaterial> | null = null;
  private mist: Sprite[] = [];
  /** Banks of the previous weather, thinning out before they are disposed, so a change of weather never pops. */
  private fadingMist: Sprite[] = [];
  /**
   * Mist stays put in the world (a pan does not drag the banks along); `update` wraps banks that fall too
   * far from the view around to its other side. World.update moves `precipitation` to the view target.
   */
  readonly mistLayer = new Group();
  private mistTex: CanvasTexture | null = null;
  /** 1 in daylight, lower at night (see particleLight): unlit particles follow the scene's brightness. */
  private light = 1;
  private haze = new Color('#d4d0ca');
  private bolt: Group | null = null;
  private boltGlow: MeshBasicMaterial | null = null;
  private boltCore: MeshBasicMaterial | null = null;
  private recipe: Recipe | null = null;
  private wind = 0;
  private nextBolt = 2;
  private boltLife = 0;
  /** 0..1 lightning flash brightness (World adds it to the lights). */
  flash = 0;
  onThunder: ((distance: number) => void) | null = null;
  private tex = flakeTexture();
  private stone = stoneTexture();

  set(kind: WeatherKind | null, wind: number, low: boolean) {
    const r = kind ? RECIPES[kind] ?? null : null;
    this.wind = Math.min(14, wind);
    if (r === this.recipe && this.lowMode === low) return;
    this.recipe = r;
    this.lowMode = low;
    for (const o of [this.rain, this.splashes, this.snow, this.snowBig, this.hail]) if (o) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
    this.splashes = null;
    this.rain = this.snow = this.snowBig = this.hail = null;
    this.fadingMist.push(...this.mist);
    this.mist = [];
    if (!r) return;
    const k = low ? 0.45 : 1;
    if (r.rain) {
      this.rain = rainCurtain(Math.round(r.rain * k), r.len, r.speed);
      this.precipitation.add(this.rain);
      this.splashes = splashField(Math.round(r.rain * k * 0.35));
      this.group.add(this.splashes);
      this.placeSplashes();
    }
    const pts = (n: number, size: number, color: string, map = this.tex) => {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * AREA_X * 2, Math.random() * TOP, (Math.random() - 0.5) * AREA_Z * 2], i * 3);
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      const p = new Points(g, new PointsMaterial({ color, size, map, transparent: true, depthWrite: false, sizeAttenuation: true }));
      p.frustumCulled = false;
      this.precipitation.add(p);
      return p;
    };
    if (r.snow) { this.snow = pts(Math.round(r.snow * k * 0.75), 0.13, '#ffffff'); this.snowBig = pts(Math.round(r.snow * k * 0.25), 0.24, '#ffffff'); }
    // BD-337: hail stones are big and bright white so they read as white dots against the dark overcast sky
    if (r.hail) this.hail = pts(Math.round(r.hail * k), 0.2, '#ffffff', this.stone);
    if (r.mist) {
      this.mistTex ??= mistTexture();
      const n = Math.max(2, Math.round(r.mist * (low ? 0.5 : 1)));
      for (let i = 0; i < n; i++) {
        const m = new Sprite(new SpriteMaterial({ map: this.mistTex, transparent: true, depthWrite: false, opacity: 0 }));
        const w = 7 + Math.random() * 6;
        m.scale.set(w, w * (0.26 + Math.random() * 0.1), 1);
        // above the grass and paths, so the island does not cut each bank along a hard line
        const c = this.precipitation.position;
        m.position.set(c.x + (Math.random() - 0.5) * AREA_X * 2.4, 1.5 + Math.random() * 2.4, c.z + (Math.random() - 0.5) * AREA_Z * 2.4);
        m.userData.phase = Math.random() * Math.PI * 2;
        m.userData.speed = 0.6 + Math.random() * 0.8;
        m.userData.peak = r.mistOpacity * (0.7 + Math.random() * 0.3);
        m.renderOrder = 2;
        this.mist.push(m);
        this.mistLayer.add(m);
      }
    }
    this.tint();
  }

  /** The lawn splashes may land on: the main island's outline at terrain level `key`. */
  setGround(key: number, radius: (a: number) => number) {
    if (this.ground?.key === key) return;
    this.ground = { key, radius };
    this.placeSplashes();
  }
  private placeSplashes() {
    if (!this.splashes || !this.ground) return;
    const at = this.splashes.geometry.getAttribute('at') as InstancedBufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const a = Math.random() * Math.PI * 2, q = this.ground.radius(a) * 0.95 * Math.sqrt(Math.random());
      at.setXYZ(i, Math.cos(a) * q, Math.sin(a) * q, Math.random());
    }
    at.needsUpdate = true;
    this.splashes.geometry.instanceCount = at.count;
  }

  /** Daylight level for the unlit particles and the haze colour the mist takes on (World.applyTime). */
  setLight(level: number, haze: string) {
    HAZE.set(haze);
    if (Math.abs(level - this.light) < 0.005 && HAZE.equals(this.haze)) return;
    this.light = level;
    this.haze.copy(HAZE);
    this.tint();
  }
  private tint() {
    const night = Math.min(1, Math.max(0, (1 - this.light) / 0.58));
    if (this.rain) { const u = this.rain.material.uniforms; u.color.value.copy(RAIN_COLOR).multiplyScalar(this.light); u.opacity.value = 0.85 - 0.3 * night; }
    if (this.splashes) { const u = this.splashes.material.uniforms; u.color.value.copy(RAIN_COLOR).multiplyScalar(this.light); u.opacity.value = 0.8 - 0.3 * night; }
    for (const o of [this.snow, this.snowBig, this.hail]) if (o) o.material.color.copy(SNOW_COLOR).lerp(NIGHT_SNOW, night);
    // mist is the haze itself, a touch lighter so banks read against the fogged background
    for (const m of this.mist) m.material.color.copy(this.haze).lerp(SNOW_COLOR, 0.35 * this.light).multiplyScalar(0.55 + 0.45 * this.light);
  }
  private lowMode = false;

  update(dt: number, t: number) {
    const r = this.recipe;
    const drift = this.wind * 0.08;
    if (this.rain) { this.rain.material.uniforms.t.value = t % 600; this.rain.material.uniforms.drift.value = rainDrift(this.wind); }
    if (this.splashes) this.splashes.material.uniforms.t.value = t % 600;
    // mist banks drift downwind, swell and thin slowly, and wrap around the view
    const cx = this.precipitation.position.x, cz = this.precipitation.position.z;
    for (const m of this.mist) {
      const u = m.userData as { phase: number; speed: number; peak: number };
      m.position.x += (0.18 + this.wind * 0.05) * u.speed * dt;
      if (m.position.x - cx > AREA_X * 1.2) m.position.x -= AREA_X * 2.4;
      else if (m.position.x - cx < -AREA_X * 1.2) m.position.x += AREA_X * 2.4;
      if (m.position.z - cz > AREA_Z * 1.2) m.position.z -= AREA_Z * 2.4;
      else if (m.position.z - cz < -AREA_Z * 1.2) m.position.z += AREA_Z * 2.4;
      m.position.y += Math.sin(t * 0.15 + u.phase) * 0.04 * dt;
      m.material.opacity = Math.min(m.material.opacity + dt * 0.08, u.peak * (0.75 + 0.25 * Math.sin(t * 0.21 + u.phase)));
    }
    for (let i = this.fadingMist.length - 1; i >= 0; i--) {
      const m = this.fadingMist[i];
      m.material.opacity -= dt * 0.06;
      if (m.material.opacity <= 0) { m.removeFromParent(); m.material.dispose(); this.fadingMist.splice(i, 1); }
    }
    const fall = (pts: Points | null, speed: number, sway: number) => {
      if (!pts) return;
      const a = pts.geometry.getAttribute('position') as Float32BufferAttribute, p = a.array as Float32Array;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] -= speed * dt;
        p[i] += (Math.sin(t * 1.3 + i) * sway + drift * 0.6) * dt;
        p[i + 2] += Math.cos(t * 1.1 + i * 0.7) * sway * dt;
        if (p[i + 1] < -0.5) { p[i] = (Math.random() - 0.5) * AREA_X * 2; p[i + 1] = TOP; p[i + 2] = (Math.random() - 0.5) * AREA_Z * 2; }
      }
      a.needsUpdate = true;
    };
    fall(this.snow, 1.1, 0.5);
    fall(this.snowBig, 0.85, 0.65);
    fall(this.hail, 15, 0.15);

    // lightning
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.bolt) {
      this.boltLife -= dt;
      // flicker: two quick pulses, then fade out
      const f = this.boltLife > 0.3 ? 1 : this.boltLife > 0.22 ? 0.25 : this.boltLife > 0.14 ? 1 : Math.max(0, this.boltLife / 0.14);
      if (this.boltCore) this.boltCore.opacity = f;
      if (this.boltGlow) this.boltGlow.opacity = 0.5 * f;
      if (this.boltLife <= 0) this.clearBolt();
    }
    if (r?.bolts) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 3 + Math.random() * 7;
        this.strike();
      }
    }
  }

  private clearBolt() {
    if (!this.bolt) return;
    this.group.remove(this.bolt);
    this.bolt.traverse((o) => { if (o instanceof Mesh) o.geometry !== BOLT_GEO && o.geometry.dispose(); });
    this.bolt = null; this.boltCore?.dispose(); this.boltGlow?.dispose(); this.boltCore = this.boltGlow = null;
  }

  /** One lightning bolt in front of the default camera (BD-337: the old bolt landed anywhere around the island and was one thin pixel line). */
  strike() {
    const a = FORWARD + (Math.random() - 0.5) * 0.9, d = 24 + Math.random() * 24;
    const base = new Vector3(Math.cos(a) * d, -4, Math.sin(a) * d);
    this.clearBolt();
    const grp = new Group();
    const core = new MeshBasicMaterial({ color: '#fff4b8', transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false });
    const glow = new MeshBasicMaterial({ color: '#7f98ff', transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false });
    const up = new Vector3(0, 1, 0), q = new Quaternion();
    const seg = (p0: Vector3, p1: Vector3, r: number) => {
      const dir = p1.clone().sub(p0), len = dir.length();
      for (const [mat, k] of [[core, 1], [glow, 3.2]] as const) {
        const m = new Mesh(BOLT_GEO, mat);
        m.position.copy(p0).addScaledVector(dir, 0.5);
        m.quaternion.copy(q.setFromUnitVectors(up, dir.normalize()));
        m.scale.set(r * k, len, r * k);
        m.frustumCulled = false;
        grp.add(m);
      }
    };
    const top = base.clone().setY(30), path: Vector3[] = [top.clone()];
    const N = 12;
    for (let i = 1; i < N; i++) {
      const t = i / N, p = top.clone().lerp(base, t);
      p.x += (Math.random() - 0.5) * 3.2; p.z += (Math.random() - 0.5) * 3.2;
      path.push(p);
    }
    path.push(base.clone());
    for (let i = 0; i < path.length - 1; i++) seg(path[i], path[i + 1], 0.13);
    // two short side branches
    for (let b = 0; b < 2; b++) {
      let p = path[3 + Math.floor(Math.random() * 6)].clone();
      const sx = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random());
      for (let i = 0; i < 4; i++) {
        const n = p.clone().add(new Vector3(sx * (0.8 + Math.random()), -2.2 - Math.random(), (Math.random() - 0.5) * 2));
        seg(p, n, 0.07); p = n;
      }
    }
    this.bolt = grp; this.boltCore = core; this.boltGlow = glow;
    this.group.add(grp);
    this.boltLife = 0.45;
    this.flash = 1;
    this.onThunder?.(d);
  }
}
