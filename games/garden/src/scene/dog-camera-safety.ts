import { BackSide, Mesh, Object3D, Raycaster, Scene, ShaderMaterial, Vector3 } from 'three';
import { alongLink, linkEnds, linksFor } from '../islands';
import { petGround, petWalkable, shownIslands, type Garden } from '../sim';

/** Resolve an outdoor observation camera against the actual visible scene and live navigation. */
export function safeDogCamera(scene: Scene, dog: Object3D, props: Object3D, sea: Object3D,
  garden: Garden, target: Vector3, desired: Vector3): Vector3 | null {
  scene.updateMatrixWorld(true);
  const islands = shownIslands(garden);
  // Raycast solid meshes only. Sprites require a camera-based picker and are
  // visual overlays, never camera obstacles (nor are sky/grass shaders).
  const blockers: Object3D[] = [];
  scene.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || mesh === sea) return;
    for (let parent: Object3D | null = o; parent; parent = parent.parent) {
      if (parent === dog || parent === props) return;
    }
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.some(m => m.visible && !m.transparent && !(m as ShaderMaterial).isShaderMaterial && m.side !== BackSide)) blockers.push(mesh);
  });
  // A low camera stays above real walkable grass/decks. Raise it when a
  // fence, trunk, bridge post or cottage obscures the line of sight.
  const safe = (p: Vector3) => {
    for (const [dx, dz] of [[0, 0], [-.1, 0], [.1, 0], [0, -.1], [0, .1]]) {
      if (!petWalkable(garden, p.x + dx, p.z + dz) || p.y < petGround(p.x + dx, p.z + dz, islands) + .45) return false;
    }
    // Clear the body as well as the look target: a ray over a low barrel can
    // otherwise leave only the dog's head visible behind it.
    for (const height of [-.35, 0, .45]) {
      const from = target.clone().add(new Vector3(0, height, 0));
      const delta = p.clone().sub(from), len = delta.length();
      const ray = new Raycaster(from, delta.normalize(), .2, len + .15);
      if (ray.intersectObjects(blockers, false).length) return false;
    }
    return true;
  };
  // Prefer a nearby low angle around the obstruction before raising the view.
  // Resolve immediately rather than sweeping through the intervening geometry.
  const offset = desired.clone().sub(target), up = new Vector3(0, 1, 0);
  const sideViews = [.45, -.45, .9, -.9].map(angle => target.clone().add(offset.clone().applyAxisAngle(up, angle)));
  // A lateral orbit can leave a narrow deck. Reframe along that same existing
  // bridge before resorting to a vertical view, preserving the low perspective.
  const bridgeViews: Vector3[] = [];
  const bridge = linksFor(islands, 'bridge').find(link => {
    const at = alongLink(link, target.x, target.z);
    return at.t >= 0 && at.t <= 1 && at.d < .3;
  });
  if (bridge) {
    const { a, b } = linkEnds(bridge);
    const along = new Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    const sign = offset.dot(along) < 0 ? -1 : 1;
    for (const distance of [2.4, 1.6]) for (const direction of [sign, -sign]) {
      const at = target.clone().addScaledVector(along, distance * direction);
      at.y = Math.max(target.y + .7, petGround(at.x, at.z, islands) + .6);
      bridgeViews.push(at);
    }
  }
  for (const p of [desired, ...sideViews, target.clone().lerp(desired, .55), ...bridgeViews,
    new Vector3(target.x, target.y + 2.3, target.z + .08),
    new Vector3(target.x, target.y + 3.2, target.z + .08)]) if (safe(p)) return p;
  return null; // restore the original outdoor camera when no safe view exists
}
