// Synthesised sound: a soft ambient bed (wind + birds by day, crickets by night) and small UI effects.
// No audio files; everything is made with WebAudio. Starts on the first user gesture, off-switch remembered.

const KEY = 'garden:sound';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambient: { stop: () => void } | null = null;
let enabled = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })();
let isNight = false;
let chirpTimer = 0;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = enabled ? 0.7 : 0;
  master.connect(ctx.destination);
  return ctx;
}

function noiseBuffer(c: AudioContext, seconds: number) {
  const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; } // brown-ish
  return b;
}

function startAmbient() {
  const c = ensure();
  if (!c || !master || ambient) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 6);
  src.loop = true;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
  const g = c.createGain(); g.gain.value = 0.05;
  const lfo = c.createOscillator(); lfo.frequency.value = 0.08;
  const lfoG = c.createGain(); lfoG.gain.value = 0.03;
  lfo.connect(lfoG).connect(g.gain);
  src.connect(f).connect(g).connect(master);
  src.start(); lfo.start();
  const tick = () => {
    if (!enabled) return;
    if (weatherLevel > 0.3) return; // birds and crickets keep quiet in the rain
    if (isNight) cricket(); else if (Math.random() < 0.7) chirp();
  };
  chirpTimer = window.setInterval(tick, 3800);
  ambient = { stop: () => { src.stop(); lfo.stop(); clearInterval(chirpTimer); } };
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, at = 0, slide = 0) {
  const c = ensure();
  if (!c || !master || !enabled) return;
  const t = c.currentTime + at;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur: number, freq: number, vol = 0.15, at = 0, q = 1) {
  const c = ensure();
  if (!c || !master || !enabled) return;
  const t = c.currentTime + at;
  const s = c.createBufferSource(); s.buffer = noiseBuffer(c, dur + 0.05);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t); s.stop(t + dur + 0.05);
}

function chirp() {
  const base = 2600 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) tone(base * (1 + Math.random() * 0.15), 0.09, 'sine', 0.035, i * 0.13, 900);
}
function cricket() {
  for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) tone(4300, 0.025, 'triangle', 0.02, k * 0.5 + i * 0.045);
}

// ---------- weather bed ----------
let rainNode: { gain: GainNode; filter: BiquadFilterNode } | null = null;
let weatherLevel = 0;
function ensureRain() {
  const c = ensure();
  if (!c || !master || rainNode) return rainNode;
  const src = c.createBufferSource();
  const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; // white noise = rain hiss
  src.buffer = b; src.loop = true;
  const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1400; filter.Q.value = 0.5;
  const gain = c.createGain(); gain.gain.value = 0;
  src.connect(filter).connect(gain).connect(master);
  src.start();
  rainNode = { gain, filter };
  return rainNode;
}
/** 0 none .. 1 downpour; snow is quiet. */
export function setRain(level: number) {
  weatherLevel = level;
  const c = ctx;
  if (!c || !enabled) return;
  const n = ensureRain();
  if (n) n.gain.gain.setTargetAtTime(level * 0.12, c.currentTime, 1.5);
}
function thunder(delay: number, near: number) {
  const c = ensure();
  if (!c || !master || !enabled) return;
  const t = c.currentTime + delay;
  const s = c.createBufferSource(); s.buffer = noiseBuffer(c, 4);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400 * near + 100, t); f.frequency.exponentialRampToValueAtTime(70, t + 3);
  const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * near + 0.15, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 3.6);
  s.connect(f).connect(g).connect(master);
  s.start(t); s.stop(t + 4);
}

export const sfx = {
  /** Thunder after a flash `distance` units away (sound travels a bit slower than light, for drama). */
  thunder(distance: number) { thunder(Math.min(4, distance / 25), Math.max(0, 1 - distance / 80)); },
  bark() {
    const c = ensure();
    if (!c || !master || !enabled) return;
    for (const at of [0, 0.22]) {
      const t = c.currentTime + at;
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.12);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 0.16);
    }
  },
  shutter() { noise(0.05, 3200, 0.22, 0, 1.5); noise(0.08, 1700, 0.16, 0.07, 1.2); },
  whine() { tone(900, 0.5, 'sine', 0.05, 0, 300); },
  water() { noise(0.5, 1800, 0.25, 0, 0.8); noise(0.35, 3200, 0.12, 0.08, 1.2); },
  plant() { tone(320, 0.12, 'sine', 0.18, 0, -120); tone(520, 0.1, 'triangle', 0.08, 0.06); },
  harvest() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.35, 'sine', 0.1, i * 0.07)); },
  coin() { tone(1320, 0.1, 'square', 0.05); tone(1760, 0.22, 'square', 0.05, 0.08); },
  fix() { tone(660, 0.12, 'triangle', 0.12); tone(880, 0.18, 'triangle', 0.12, 0.1); },
  feed() { for (let i = 0; i < 5; i++) noise(0.05, 2500 + i * 300, 0.12, i * 0.06, 4); tone(240, 0.25, 'sine', 0.1, 0.35, 160); },
  paper() { noise(0.25, 5000, 0.12, 0, 0.6); noise(0.2, 3500, 0.1, 0.18, 0.6); },
  gift() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, 'triangle', 0.09, i * 0.08)); },
  tap() { tone(900, 0.05, 'sine', 0.06); },
  bad() { tone(220, 0.18, 'sawtooth', 0.05, 0, -60); },
  meow() { tone(700, 0.35, 'sawtooth', 0.05, 0, 400); tone(1100, 0.3, 'sawtooth', 0.04, 0.2, -500); },
};

/** Call from any user gesture: unlocks audio (browsers block it until then) and starts the ambient bed. */
export function unlockAudio() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  if (enabled) { startAmbient(); if (weatherLevel) setRain(weatherLevel); }
}

export function setNight(n: boolean) { isNight = n; }
export const soundOn = () => enabled;
export function toggleSound() {
  enabled = !enabled;
  try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch { /* ignore */ }
  if (master && ctx) master.gain.setTargetAtTime(enabled ? 0.7 : 0, ctx.currentTime, 0.1);
  if (enabled && weatherLevel) setRain(weatherLevel);
  if (enabled) unlockAudio();
  return enabled;
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.visibilityState === 'hidden') ctx.suspend(); else if (enabled) ctx.resume();
});
