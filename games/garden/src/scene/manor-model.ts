import { MathUtils, Mesh, MeshStandardMaterial, Uint8BufferAttribute, type Group, type Object3D } from 'three';
import { manorModelPath, type ManorModelSlot } from '../home-model-slots';
import { loadModel } from '../loading';
import { BASE_MAT, GLOW_MAT, METAL_MAT } from './artisan';

/** Restore warm plaster and fired clay from the dark shading baked into the
 * supplied vertex paint. When cleanIvy is set, blurry green vertex smears on
 * plaster walls are returned to clean cream so crisp 3D ivy can replace them. */
export function finishManorFacade(mesh: Mesh, cleanIvy = false) {
  const paint = mesh.geometry.getAttribute('color');
  if (!paint) return;
  if (!mesh.geometry.hasAttribute('normal') && mesh.material instanceof MeshStandardMaterial) {
    mesh.material.flatShading = true;
  }
  const colors = new Uint8BufferAttribute(new Uint8Array(paint.count * 3), 3, true);
  for (let i = 0; i < paint.count; i++) {
    const r = paint.getX(i), g = paint.getY(i), b = paint.getZ(i);
    const brightest = Math.max(.001, r, g, b);
    const ivy = cleanIvy
      ? MathUtils.smoothstep(g / Math.max(.001, r), 1.02, 1.18)
        * MathUtils.smoothstep(g / Math.max(.001, b), 1.12, 1.38)
      : 0;
    const stone = Math.max(ivy, MathUtils.smoothstep(b / brightest, .16, .60)
      * MathUtils.smoothstep(g / brightest, .52, .80)
      * MathUtils.smoothstep(brightest, .035, .20));
    const shade = .72 + .28 * Math.sqrt(brightest);
    colors.setXYZ(i,
      MathUtils.lerp(Math.min(1, 1.17 * r ** .70), .99 * shade, stone),
      MathUtils.lerp(Math.min(1, 1.10 * g ** .70), .89 * shade, stone),
      MathUtils.lerp(Math.min(1, 1.04 * b ** .72), .69 * shade, stone));
  }
  mesh.geometry.setAttribute('color', colors);
}

/** Called only when the corresponding landscaping or optional building exists. */
export async function loadManorModel(slot: ManorModelSlot, low: boolean, step?: string) {
  const path = manorModelPath(slot, low);
  if (!path) return null;
  try {
    const model = await loadModel(`./${path}`, step);
    if (slot === 'manor-woodshop' || slot === 'manor-observatory') model.scene.traverse(node => {
      if (node instanceof Mesh) finishManorFacade(node, slot === 'manor-observatory');
    });
    return model;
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
    if (mat !== BASE_MAT && mat !== METAL_MAT && mat !== GLOW_MAT) mat.dispose();
  }
}
