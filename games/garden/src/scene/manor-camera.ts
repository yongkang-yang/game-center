import { Vector3 } from 'three';
import { HOME, homeOutline, islandDisc, linkEnds, linksFor, type Island } from '../islands.js';
import { COTTAGE_AT } from '../layout.js';

/** Sample the silhouette and roofs so the final ring fits the perspective view at either width. */
export function manorFramePoints(islands: Island[]) {
  const points: Vector3[] = [];
  for (const island of islands) {
    const disc = islandDisc(island);
    const radius = homeOutline(island.terrainLevel ?? island.level);
    for (let i = 0; i < 40; i++) {
      const angle = i * 2 * Math.PI / 40;
      const r = island.id === HOME ? radius(angle) * 1.08 : disc.r;
      const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
      points.push(new Vector3(disc.x + x, disc.y, disc.z + z));
      points.push(new Vector3(disc.x + x * .41, disc.y - (island.id === HOME ? 6.6 : 2), disc.z + z * .41));
    }
    if (island.id === HOME) points.push(new Vector3(COTTAGE_AT.x, 6.2, COTTAGE_AT.z));
    else points.push(new Vector3(disc.x, disc.y + 2.9, disc.z));
  }
  return points;
}

export function manorLv3Frame(islands: Island[], aspect: number, fov: number, overview: boolean) {
  const visible = islands.filter(i => overview ? i.region === 'manor' : i.id === HOME);
  const points = manorFramePoints(visible);
  // The home composition leaves room on the right for the hanging bridges.
  // The separate overview includes the entire satellite islands.
  if (!overview) {
    for (const link of linksFor(islands, 'bridge')) {
      const { b } = linkEnds(link);
      points.push(new Vector3(b.x, b.y, b.z));
    }
  }
  const angle = -8 * Math.PI / 180;
  const elevation = (overview ? 30 : 28) * Math.PI / 180;
  const right = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
  const direction = new Vector3(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
  const up = direction.clone().cross(right);
  const midpoint = (axis: Vector3) => {
    const values = points.map(point => point.dot(axis));
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  const target = right.clone().multiplyScalar(midpoint(right)).addScaledVector(up, midpoint(up)).addScaledVector(direction, midpoint(direction));
  const tanV = Math.tan(fov * Math.PI / 360) * .84, tanH = Math.tan(fov * Math.PI / 360) * aspect * .9;
  const distance = Math.max(...points.map(point => {
    const delta = point.clone().sub(target);
    return delta.dot(direction) + Math.max(Math.abs(delta.dot(right)) / tanH, Math.abs(delta.dot(up)) / tanV);
  }));
  return { target, offset: direction.multiplyScalar(distance) };
}
