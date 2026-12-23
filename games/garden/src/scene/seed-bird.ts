// The pets' models also visit the beds: the seed bird, a rabbit and a squirrel. They share decoded geometry, and
// `fallback` stands in until a file arrives, or for good if it cannot load.
import { Box3, Group, LOD, Mesh, MeshStandardMaterial, IcosahedronGeometry, type Object3D } from 'three';
import { loadModel } from '../loading';
const cache = new Map<string, Promise<Object3D>>();
function model(path: string) {
  let promise = cache.get(path);
  if (!promise) {
    promise = loadModel(`${import.meta.env.BASE_URL}models/pets/${path}.glb`).then((gltf) => {
      gltf.scene.traverse((o) => { o.userData.shared = true; if ((o as Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      return gltf.scene;
    });
    cache.set(path, promise);
  }
  return promise;
}
/** `height` scales the model to that many metres; without it the model keeps its own size. */
export function petVisitor(kind: 'bird' | 'rabbit' | 'squirrel', fallback: Object3D, problem?: string, height?: number) {
  const group = new Group(), lod = new LOD();
  group.add(fallback, lod);
  group.userData.animal = kind;
  const attached = () => {
    let root: Object3D = group;
    while (root.parent) root = root.parent;
    return root.type === 'Scene';
  };
  queueMicrotask(() => {
    if (!attached()) return;
    for (const [path, distance] of [[`${kind}-lod`, 18], [kind, 0]] as const) {
      void model(path).then((source) => {
        if (!attached()) return;
        const clone = source.clone(true), id = problem ?? group.userData.problem as string | undefined;
        if (height) { const box = new Box3().setFromObject(source); lod.scale.setScalar(height / (box.max.y - box.min.y)); }
        if (id) clone.traverse((o) => { o.userData.problem = id; });
        lod.addLevel(clone, distance);
        if (fallback.parent) {
          fallback.removeFromParent();
          fallback.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); if (o.userData.ownedMaterial) (o.material as MeshStandardMaterial).dispose(); } });
        }
      }).catch(() => { /* Either available LOD or the fallback keeps the garden usable. */ });
    }
  });
  return group;
}

export function seedBird(problem?: string) {
  const fallback = new Mesh(new IcosahedronGeometry(.12, 1), new MeshStandardMaterial({ color: '#aa805a', flatShading: true }));
  fallback.userData.ownedMaterial = true;
  fallback.position.y = .14;
  return petVisitor('bird', fallback, problem);
}
