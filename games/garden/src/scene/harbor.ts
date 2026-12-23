// Additive procedural attachments, built only when the industry camera has been visited.
import { Group, Mesh, type MeshStandardMaterial } from 'three';
import type { Garden } from '../sim';
import { ISLAND_DESIGN, WORLD_PLAN, factoryRadius } from '../islands';
import { platformLevel } from '../harbor';
import { AIRPORT_FREIGHT_BRIDGE, HARBOR_ROUTES } from '../harbor-routes';
import { Geo, P, lantern } from './artisan';
import { landingGeometry, underLanding } from './port-docks';
import { jibCrane } from './yard-kit';
export function harborGeometry(g: Garden, glow: MeshStandardMaterial) {
  const geo = new Geo(), origin = ISLAND_DESIGN.factory.at;
  const level = g.islands.find(i => i.id === 'factory')?.level ?? 1;
  if (level >= 3) {
    // Lv3 paving overlays the Lv2 terrain owned by BD-227; workshops remain in place.
    const radius = factoryRadius(level);
    for (let n = 0; n < 48; n++) {
      const a = n / 48 * Math.PI * 2, x = Math.cos(a) * (radius - .6), z = Math.sin(a) * (radius - .6);
      if (underLanding(x, z)) continue; // the decks lie here
      geo.ell(x, .035, z, .52, .035, .52, P.stone, 7, 3);
    }
  }
  for (const id of ['sailboat', 'cable', 'airport'] as const) {
    const n = platformLevel(g, id); if (!n) continue;
    // The sailboat's pier and the cable car's landing remain owned by their islands' scenes.
    const route = HARBOR_ROUTES[id === 'airport' ? 'bridge' : id], dock = id === 'sailboat' ? WORLD_PLAN.beach.dock : route[route.length - 1];
    const x = dock.x - origin.x, z = dock.z - origin.z;
    landingGeometry(geo, id, n, x, z, Math.atan2(-z, x));
  }
  if (level >= 3) {
    for (const x of [-5, 0, 5]) lantern(geo, x, 5.5, .05, .8);
    jibCrane(geo, -5, -3, 1.75, 1.1, .8);
  }
  const root = new Group(); root.name = 'harbor-additive-mounts'; root.add(geo.toGroup({ glow, cast: true, receive: true }));
  root.userData.industry = 'plan';
  return root;
}
export function airportFreightBridge() {
  const [a, b] = AIRPORT_FREIGHT_BRIDGE, length = Math.hypot(a.x - b.x, a.z - b.z);
  const rise = b.y - a.y, deck = new Geo(), steps = Math.ceil(length / .45);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = t * length, y = t * rise;
    deck.box(x, y - .16, 0, .46, .16, 1.1, P.woodmid);
    if (i % 4 === 0) for (const side of [-.5, .5]) deck.box(x, y - .12, side, .07, .8, .07, P.wood);
  }
  for (const side of [-.5, .5]) deck.cyl([0, .7, side], [length, rise + .7, side], .045, P.wood, 6);
  return deck;
}
export function disposeHarbor(root: Group) { root.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); }); }
