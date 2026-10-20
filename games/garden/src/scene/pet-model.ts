// Static vertex-color models share decoded geometry. Failed files retain a small procedural fallback.
import { Group, LOD, Mesh, MeshStandardMaterial, IcosahedronGeometry, type Object3D } from 'three';
import { loadModel } from '../loading';
export type AnimalModelKind = 'squirrel' | 'rabbit' | 'orange-cat' | 'bird';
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
export function petModel(kind: AnimalModelKind, pick: Record<string, string> = {}) {
  const group = new Group(), lod = new LOD();
  const fallback = new Mesh(new IcosahedronGeometry(kind === 'bird' ? .12 : .24, 1),
    new MeshStandardMaterial({ color: kind === 'orange-cat' ? '#dca35c' : kind === 'rabbit' ? '#efe3d2' : '#aa805a', flatShading: true }));
  fallback.userData.ownedMaterial = true;
  fallback.position.y = kind === 'bird' ? .14 : .25;
  group.add(fallback, lod); group.userData.animal = kind;
  group.traverse((o) => Object.assign(o.userData, pick));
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
        const clone = source.clone(true);
        clone.traverse((o) => Object.assign(o.userData, pick));
        lod.addLevel(clone, distance);
        if (fallback.parent) { fallback.removeFromParent(); fallback.geometry.dispose(); fallback.material.dispose(); }
      }).catch(() => { /* Either available LOD or the fallback keeps the garden usable. */ });
    }
  });
  return group;
}
