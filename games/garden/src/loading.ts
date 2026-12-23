// Opening progress: one bar for everything the garden needs before it's shown (the page, your garden,
// the cottage model, the dog), plus a shared glTF loader that understands the build's mesh compression.
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { finishModel } from './scene/model-finish';
import { standsOutdoors, weatherModel } from './scene/surface';

/** Each step's share of the bar; models report byte progress within their share. */
const WEIGHTS: Record<string, number> = { page: 15, garden: 25, cottage: 40, dog: 12, scene: 8 };
const LINES: Record<string, string> = {
  page: '正在唤醒花园……', garden: '正在找到你们的花园……', cottage: '正在把小屋搬过来……', dog: '小狗正在跑过来……', scene: '马上就好……',
};
const done: Record<string, number> = { page: 1 };
let shown = 0, finished = false;
const waiters: { steps: string[]; resolve: () => void }[] = [];
function resolveWaiters() {
  for (const w of waiters.splice(0)) {
    if (w.steps.every((k) => (done[k] ?? 0) >= 1)) w.resolve(); else waiters.push(w);
  }
}

function paint() {
  if (typeof document === 'undefined') return; // tests / tools
  const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  const got = Object.entries(WEIGHTS).reduce((a, [k, w]) => a + w * Math.min(1, done[k] ?? 0), 0);
  shown = Math.max(shown, Math.round((got / total) * 100)); // never goes backwards
  const bar = document.getElementById('loadBar'), pct = document.getElementById('loadPct'), line = document.getElementById('loadLine');
  if (bar) bar.style.width = `${shown}%`;
  if (pct) pct.textContent = `${shown}%`;
  const next = Object.keys(WEIGHTS).find((k) => (done[k] ?? 0) < 1);
  if (line && next) line.textContent = LINES[next];
}

export const loadProgress = {
  /** A step moved: `frac` 0..1. */
  set(step: keyof typeof WEIGHTS | string, frac: number) {
    done[step] = Math.max(done[step] ?? 0, frac);
    resolveWaiters();
    if (!finished) paint();
  },
  /** Resolves once all these steps are complete. */
  when(...steps: string[]) { return new Promise<void>((resolve) => { if (steps.every((k) => (done[k] ?? 0) >= 1)) resolve(); else waiters.push({ steps, resolve }); }); },
  /** This step isn't needed this time (no dog yet, etc.). */
  skip(step: string) { this.set(step, 1); },
  /** Everything's ready: fill the bar and fade the screen out. */
  finish() {
    if (finished) return;
    for (const k of Object.keys(WEIGHTS)) done[k] = 1;
    // Distant assets wait on `scene`; finish can be its only completion signal. Merely changing
    // the counters leaves those promises pending forever, even when the GLBs are available.
    resolveWaiters();
    paint();
    finished = true;
    const line = document.getElementById('loadLine');
    if (line) line.textContent = '好啦 ✿';
    setTimeout(() => document.getElementById('loading')?.classList.add('gone'), 260);
  },
};
paint();

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Loads a glTF (meshopt-compressed in production) and reports its download progress to `step`. */
export function loadModel(url: string, step?: string): Promise<GLTF> {
  // no Content-Length (compressed responses): ease toward the end as bytes arrive (~1 MB models)
  return loader.loadAsync(url, (e) => { if (step) loadProgress.set(step, (e.total ? e.loaded / e.total : 1 - Math.exp(-e.loaded / 600_000)) * 0.95); })
    .then((gltf) => { finishModel(url, gltf.scene); if (standsOutdoors(url)) weatherModel(gltf.scene); if (step) loadProgress.set(step, 1); return gltf; });
}
