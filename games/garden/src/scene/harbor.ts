// Additive procedural attachments, built only when the industry camera has been visited.
import { Group, Mesh, type MeshStandardMaterial } from 'three';
import type { Garden } from '../sim';
import { AIRPORT_AT, ISLAND_DESIGN, WORLD_PLAN, factoryRadius } from '../islands';
import { platformLevel } from '../harbor';
import { HARBOR_ROUTES } from '../harbor-routes';
import { isBuilt } from '../expansion';
import { Geo, P, lantern } from './artisan';
export function harborGeometry(g: Garden, glow: MeshStandardMaterial) {
  const geo = new Geo(), origin = ISLAND_DESIGN.factory.at;
  const level = g.islands.find(i => i.id === 'factory')?.level ?? 1;
  if (level >= 3) {
    // Lv3 paving overlays the Lv2 terrain owned by BD-227; workshops remain in place.
    const radius = factoryRadius(level);
    for (let n = 0; n < 48; n++) {
      const a = n / 48 * Math.PI * 2, x = Math.cos(a) * (radius - .6), z = Math.sin(a) * (radius - .6);
      
      if (level >= 3) geo.ell(x, .035, z, .52, .035, .52, P.stone, 7, 3);
    }
  }
  for (const id of ['sailboat', 'cable', 'airport'] as const) {
    const n = platformLevel(g, id); if (!n) continue;
    // The sailboat's base pier remains owned by ResourceIslandScene.
    const route = HARBOR_ROUTES[id === 'airport' ? 'bridge' : id], dock = id === 'sailboat' ? WORLD_PLAN.beach.dock : route[route.length - 1];
    const x = dock.x - origin.x, z = dock.z - origin.z;
    if (id !== 'sailboat') {
      geo.box(x, -.12, z, 1.6, .24, 1.6, P.woodmid);
      for (const dx of [-.65, .65]) geo.cyl([x + dx, -1.1, z], [x + dx, .05, z], .12, P.wood, 7);
      if (id === 'cable') {
        for (const dz of [-.6, .6]) geo.box(x, .1, z + dz, .16, 1.6, .14, P.wood);
        geo.box(x, 1.65, z, .35, .18, 1.6, P.roof2);
      }
    }
    if (n >= 2) {
      geo.box(x + .45, .12, z + .3, .65, .65, .65, P.woodlight);
      geo.box(x + .45, .4, z + .3, .68, .09, .68, P.wood);
    }
    if (n >= 3) {
      geo.cyl([x - .5, .1, z], [x - .5, 1.6, z], .09, P.wood, 7);
      geo.cyl([x - .5, 1.6, z], [x + .35, 1.6, z], .07, P.wood, 7);
      geo.cyl([x + .35, 1.6, z], [x + .35, .85, z], .025, P.stone, 5);
      lantern(geo, x - .6, z + .5, .1, .7);
    }
  }
  const bridge = new Group(); bridge.name = 'airport-bridge-mount';
  // AirportScene owns the sloped sky bridge once runway_3 exists; only build a fallback before then.
  if (isBuilt(g, 'airport_platform_1') && !isBuilt(g, 'runway_3')) {
    const [a, b] = HARBOR_ROUTES.bridge, length = Math.hypot(a.x - b.x, a.z - b.z);
    const y0 = AIRPORT_AT.y - origin.y + .02, y1 = -.05;
    const deck = new Geo(), steps = Math.ceil(length / .45);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = t * length, y = y0 + (y1 - y0) * t;
      deck.box(x, y - .08, 0, .46, .16, 1.1, P.woodmid);
      if (i % 4 === 0) for (const side of [-.5, .5]) deck.box(x, y - .12, side, .07, .8, .07, P.wood);
    }
    for (const side of [-.5, .5]) deck.cyl([0, y0 + .7, side], [length, y1 + .7, side], .045, P.wood, 6);
    bridge.add(deck.toGroup({ glow, cast: true, receive: true }));
    bridge.position.set(a.x - origin.x, 0, a.z - origin.z);
    bridge.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
  }
  if (level >= 3) {
    for (const x of [-5, 0, 5]) lantern(geo, x, 5.5, .05, .8);
    geo.box(-5, .1, -3, .5, 1.8, .5, P.wood);
    geo.cyl([-5, 1.9, -3], [-3.5, 1.9, -3], .1, P.wood, 7);
    geo.cyl([-3.5, 1.9, -3], [-3.5, .8, -3], .025, P.stone, 5);
  }
  const root = new Group(); root.name = 'harbor-additive-mounts'; root.add(geo.toGroup({ glow, cast: true, receive: true }), bridge);
  root.userData.industry = 'plan';
  return root;
}
export function disposeHarbor(root: Group) { root.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); }
