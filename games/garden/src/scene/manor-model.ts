import { Mesh, type Group, type Object3D } from 'three';
import { manorModelPath, type ManorModelSlot } from '../home-model-slots';
import { loadModel } from '../loading';
import { BASE_MAT, EARTH_MAT, GLOW_MAT, METAL_MAT } from './artisan';

/** Called only when the corresponding landscaping or optional building exists. */
export async function loadManorModel(slot: ManorModelSlot, low: boolean, step?: string) {
  const path = manorModelPath(slot, low);
  if (!path) return null;
  try {
    return await loadModel(`./${path}`, step);
  } catch (error) {
    console.warn(`Manor model could not load: ${slot}`, error);
    return null;
  }
}

export function mountManorModel(anchor: Group, model: Group) {
  model.traverse(node => {
    if (node instanceof Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  anchor.traverse(disposeManorMesh);
  anchor.clear();
  anchor.add(model);
}

export function disposeManorMesh(node: Object3D) {
  if (!(node instanceof Mesh)) return;
  node.geometry.dispose();
  for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
    if (mat !== BASE_MAT && mat !== EARTH_MAT && mat !== METAL_MAT && mat !== GLOW_MAT) mat.dispose();
  }
}
