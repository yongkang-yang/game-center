import { Mesh, type Group } from 'three';
import { manorModelPath, type ManorModelSlot } from '../home-model-slots';
import { loadModel } from '../loading';

/** Called only when the corresponding landscaping or optional building exists. */
export async function loadManorModel(slot: ManorModelSlot) {
  const path = manorModelPath(slot);
  if (!path) return null;
  try {
    return await loadModel(`./${path}`);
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
  for (const child of [...anchor.children]) {
    child.traverse(node => { if (node instanceof Mesh) node.geometry.dispose(); });
    child.removeFromParent();
  }
  anchor.add(model);
}
