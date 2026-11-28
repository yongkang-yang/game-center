// Seed birds share decoded geometry. Failed files retain a small procedural fallback.
import { Group, LOD, Mesh, MeshStandardMaterial, IcosahedronGeometry, type Object3D } from 'three';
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
export function seedBird(problem?: string) {
  const group = new Group(), lod = new LOD();
  const fallback = new Mesh(new IcosahedronGeometry(.12, 1),
    new MeshStandardMaterial({ color: '#aa805a', flatShading: true }));
  fallback.userData.ownedMaterial = true;
  fallback.position.y = .14;
  group.add(fallback, lod);
  group.userData.animal = 'bird';
  const attached = () => {
    let root: Object3D = group;
    while (root.parent) root = root.parent;
    return root.type === 'Scene';
  };
  queueMicrotask(() => {
    if (!attached()) return;
    for (const [path, distance] of [['bird-lod', 18], ['bird', 0]] as const) {
      void model(path).then((source) => {
        if (!attached()) return;
        const clone = source.clone(true);
        if (problem) clone.traverse((o) => { o.userData.problem = problem; });
        lod.addLevel(clone, distance);
        if (fallback.parent) { fallback.removeFromParent(); fallback.geometry.dispose(); fallback.material.dispose(); }
      }).catch(() => { /* Either available LOD or the fallback keeps the garden usable. */ });
    }
  });
  return group;
}
