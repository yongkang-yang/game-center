// Yongkang's AI models for decorations and the trees you plant (models/decor/*.glb, models/trees/*.glb), loaded the
// first time one is needed — never part of the start-up wait. Until a model has arrived (or if it can't load) the
// caller keeps showing its code-built version. Clones share the loaded geometry (`userData.shared`, never disposed).
import type { Mesh, Object3D } from 'three';
import { loadModel, loadProgress } from '../loading';

const cache = new Map<string, Object3D | null | 'loading'>();
/** Moving parts by node name (see scripts/blender/clean_ai_model.py --part): the scene animates these flags. */
const PARTS: Record<string, string> = { 'windmill-rotor': 'spin', 'swing-seat': 'swing' };

/** The loaded model for `path` (e.g. `decor/swing`), or null for now; `ready` runs once when it arrives. */
export function cachedModel(path: string, ready: () => void, prepare?: (o: Object3D) => void, afterInitialScene = false): Object3D | null {
  const hit = cache.get(path);
  if (hit !== undefined) return hit === 'loading' ? null : hit;
  cache.set(path, 'loading');
  const load = () => loadModel(`${import.meta.env.BASE_URL}models/${path}.glb`);
  const pending = afterInitialScene ? loadProgress.when('scene').then(load) : load();
  pending.then((gltf) => {
    const o = gltf.scene;
    o.traverse((x) => {
      x.userData.shared = true;
      if (PARTS[x.name]) x.userData[PARTS[x.name]] = true;
      if ((x as Mesh).isMesh) { x.castShadow = true; x.receiveShadow = true; }
    });
    prepare?.(o);
    cache.set(path, o);
    ready();
  }).catch((e) => { console.warn(`model ${path} could not load`, e); cache.set(path, null); });
  return null;
}

/** Keep an authored silhouette while the full-detail asset loads. */
export function cachedLodModel(path: string, fullDetail: boolean, ready: () => void, prepare?: (o: Object3D) => void): Object3D | null {
  const distant = cachedModel(`${path}.lod`, ready, prepare, true);
  return fullDetail ? cachedModel(path, ready, prepare, true) ?? distant : distant;
}
