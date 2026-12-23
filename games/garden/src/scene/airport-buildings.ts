import { Group, Mesh, MeshStandardMaterial, PointLight, Texture, type Object3D } from 'three';
import type { Garden } from '../sim';
import { isBuilt } from '../expansion';
import { loadModel } from '../loading';
import { rockShelf } from './yard-kit';
import { glassOf } from './night-windows';
import { badge } from './props';
import { Geo, P, Rand } from './artisan';

export const AIRPORT_BUILDING_PADS = {
  terminal: { x: -1.4, y: .17, z: 5.95, width: 4.98, depth: 2.42, marker: '航' },
  tower: { x: 2.2, y: .17, z: 6.25, width: 1.7, depth: 1.62, marker: '塔' },
  hangar: { x: 5.85, y: .17, z: 5.80, width: 3.3, depth: 3.1, marker: '库' },
} as const;
/** Region-owned model instances are released on departure; a stale callback cannot reattach one. */
export class AirportBuildings {
  readonly group = new Group();
  private revision = 0;
  private key = '';
  private lamps: PointLight[] = [];
  constructor(parent: Group) { this.group.name = 'airport-buildings'; parent.add(this.group); }
  private dispose(root: Object3D) {
    // badge() sprite materials are application-wide cached assets; model and slab meshes are region-owned.
    root.traverse(o => { if (o instanceof Mesh) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
        m.dispose();
      }
    } });
  }
  private glass: Mesh[] = [];
  private night = false;
  update(g: Garden, close: boolean, low: boolean, night: boolean) {
    if (night !== this.night) { this.night = night; for (const pane of this.glass) pane.visible = night; }
    const parts = (['terminal', 'tower', 'hangar'] as const).filter(id => isBuilt(g, `airport_${id}`));
    const key = close ? JSON.stringify([parts, low]) : '';
    if (key !== this.key) {
      this.key = key; this.revision++; this.dispose(this.group); this.group.clear(); this.lamps = []; this.glass = [];
      const revision = this.revision;
      if (close) for (const id of parts) {
        const root = new Group(), pad = AIRPORT_BUILDING_PADS[id]; root.name = `airport-${id}-mount`;
        root.position.set(pad.x, pad.y, pad.z); root.rotation.y = Math.PI; this.group.add(root);
        const foundation = new Geo();
        foundation.plinth(pad.width, pad.depth, .11, '#b6baa5');
        if (id === 'hangar') {
          // The apron addition is part of the hangar site, with a taxiway alongside the existing apron.
          foundation.box(-.08, -.33, .15, 4.4, .33, 3.9, '#b6baa5');
          // its far corner reaches past the turf, so rock carries it
          rockShelf(foundation, new Rand(229), -.08, .1, 4, 1.75, -.33, () => true);
          foundation.box(-.08, -.025, 1.77, 4.4, .026, .46, '#85928a');
          foundation.box(0, .003, 1.76, .05, .014, .44, '#ead39c');
        }
        const slab = foundation.toGroup({ cast: true, receive: true });
        slab.traverse(o => { if (o instanceof Mesh) o.material = (o.material as MeshStandardMaterial).clone(); });
        root.add(slab);
        const fallback = id === 'hangar' ? new Geo() : null;
        if (fallback) {
          fallback.box(0, .015, 0, 1.95, .95, 2.25, P.walls);
          fallback.box(0, .955, 0, 2.20, .16, 2.46, P.tin2);
        }
        const placeholder = fallback?.toGroup({ cast: true, receive: true });
        if (placeholder) {
          placeholder.traverse(o => { if (o instanceof Mesh) o.material = (o.material as MeshStandardMaterial).clone(); });
          root.add(placeholder);
        }
        const marker = badge(pad.marker, '#9aab97', .6); marker.position.y = 1; root.add(marker);
        const lamp = new PointLight('#ffddb0', 0, 4, 1.8); lamp.position.set(pad.x, 1.3, pad.z - 1.1); this.group.add(lamp); this.lamps.push(lamp);
        void loadModel(`${import.meta.env.BASE_URL}models/airport/${id}${low ? '.lod' : ''}.glb`).then(({ scene }) => {
          if (revision !== this.revision) { this.dispose(scene); return; }
          scene.traverse(o => { if (o instanceof Mesh) {
            o.castShadow = o.receiveShadow = true;
            if (!o.geometry.getAttribute('normal')) o.geometry.computeVertexNormals();
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof MeshStandardMaterial) { m.flatShading = true; m.fog = false; m.needsUpdate = true; }
          } });
          marker.visible = false;
          if (placeholder) { placeholder.removeFromParent(); this.dispose(placeholder); }
          root.add(scene);
          const glass = glassOf(scene, new MeshStandardMaterial({ color: '#ffdc9a', emissive: '#ffb65e', emissiveIntensity: .7, roughness: .6, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
          if (glass) { glass.visible = this.night; scene.add(glass); this.glass.push(glass); }
        }).catch(() => { /* A failed decoration keeps the existing airport interaction available. */ });
      }
    }
    this.group.visible = close;
    for (const lamp of this.lamps) lamp.intensity = night ? 1.3 : 0;
  }
}
