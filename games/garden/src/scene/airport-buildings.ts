import { DoubleSide, Group, Mesh, MeshStandardMaterial, PointLight, Texture, type Object3D } from 'three';
import type { Garden } from '../sim';
import { isBuilt } from '../expansion';
import { loadModel } from '../loading';
import { glassOf } from './night-windows';
import { badge } from './props';
import { Geo, GLOW_MAT } from './artisan';
import { HANGAR } from '../airport-hangar';
import { hangarModel } from './hangar-model';

/** The terminal stands just clear of the taxiing airliner's wingtip. The hangar has its own lot (airport-hangar.ts). */
export const AIRPORT_BUILDING_PADS = {
  terminal: { x: -1.4, y: .17, z: 6.2, width: 4.98, depth: 2.42, marker: '航' },
  tower: { x: 2.2, y: .17, z: 6.25, width: 1.7, depth: 1.62, marker: '塔' },
} as const;
const nightGlass = () => new MeshStandardMaterial({ color: '#ffdc9a', emissive: '#ffb65e', emissiveIntensity: .7, roughness: .6, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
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
  private lampGlow: MeshStandardMaterial[] = [];
  private buildHangar() {
    const root = new Group(), parts = hangarModel(true); root.name = 'airport-hangar-mount';
    root.position.set(HANGAR.x, HANGAR.floor, HANGAR.z); this.group.add(root);
    const outside = parts.outside.toGroup({ glow: GLOW_MAT, cast: true, receive: true }), inside = parts.inside.toGroup({ glow: GLOW_MAT, receive: true });
    const gables = parts.gables.toGroup({ cast: true });
    for (const half of [outside, inside, gables]) for (const mesh of half.children as Mesh[]) {
      const glowing = mesh.material === GLOW_MAT;
      // indoors nothing gets wet or snowed on, so that half has plain materials
      mesh.material = half === inside && !glowing ? new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: .9 }) : (mesh.material as MeshStandardMaterial).clone();
      (mesh.material as MeshStandardMaterial).fog = false;
      if (glowing) this.lampGlow.push(mesh.material as MeshStandardMaterial);
    }
    root.add(outside, inside, gables);
    const shape = parts.panes.geometry();
    if (shape) { const panes = new Mesh(shape, nightGlass()); panes.visible = this.night; this.glass.push(panes); root.add(panes); }
    for (const z of [-1.3, 1.5]) { const lamp = new PointLight('#ffddb0', 0, 6.5, 1.5); lamp.position.set(HANGAR.x, HANGAR.floor + 2.3, HANGAR.z + z); lamp.userData.power = 3; this.group.add(lamp); this.lamps.push(lamp); }
  }
  private glass: Mesh[] = [];
  private night = false;
  update(g: Garden, close: boolean, low: boolean, night: boolean) {
    if (night !== this.night) { this.night = night; for (const pane of this.glass) pane.visible = night; }
    const parts = (['terminal', 'tower'] as const).filter(id => isBuilt(g, `airport_${id}`));
    const hangar = isBuilt(g, 'airport_hangar'), key = close ? JSON.stringify([parts, low, hangar]) : '';
    if (key !== this.key) {
      this.key = key; this.revision++; this.dispose(this.group); this.group.clear(); this.lamps = []; this.glass = []; this.lampGlow = [];
      const revision = this.revision;
      if (close && hangar) this.buildHangar();
      if (close) for (const id of parts) {
        const root = new Group(), pad = AIRPORT_BUILDING_PADS[id]; root.name = `airport-${id}-mount`;
        root.position.set(pad.x, pad.y, pad.z); root.rotation.y = Math.PI; this.group.add(root);
        const foundation = new Geo();
        foundation.plinth(pad.width, pad.depth, .11, '#b6baa5');
        const slab = foundation.toGroup({ cast: true, receive: true });
        slab.traverse(o => { if (o instanceof Mesh) o.material = (o.material as MeshStandardMaterial).clone(); });
        root.add(slab);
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
          root.add(scene);
          const glass = glassOf(scene, nightGlass());
          if (glass) { glass.visible = this.night; scene.add(glass); this.glass.push(glass); }
        }).catch(() => { /* A failed decoration keeps the existing airport interaction available. */ });
      }
    }
    this.group.visible = close;
    for (const glow of this.lampGlow) glow.emissiveIntensity = night ? 1.2 : .2;
    for (const lamp of this.lamps) lamp.intensity = night ? lamp.userData.power ?? 1.3 : 0;
  }
}
