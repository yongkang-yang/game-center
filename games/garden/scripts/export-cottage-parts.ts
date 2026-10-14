/** Preserve the game's existing roof and porch for the combined Blender asset. */
import { writeFileSync } from 'node:fs';
import { Mesh } from 'three';
import { Geo, P } from '../src/scene/artisan';
import { cottage } from '../src/scene/scenery';

const parts = [];
for (const name of ['roof', 'porch', 'loft'] as const) {
  const geo = new Geo();
  if (name !== 'loft') cottage(geo, 7, name);
  else {
    const x0 = -1.856, x1 = 1.472, z0 = -1.456, z1 = 1.224;
    const ceiling = .232 + 2.55 * .4, eave = 2.14;
    for (const z of [z0, z1]) geo.box((x0+x1)/2,ceiling,z,x1-x0,eave-ceiling,.06,P.walls);
    for (const x of [x0,x1]) geo.box(x,ceiling,(z0+z1)/2,.06,eave-ceiling,z1-z0,P.walls);
    geo.box((x0+x1)/2,.09,(z0+z1)/2,x1-x0+.16,.14,z1-z0+.16,P.stone);
    for (const x of [x0,x1]) for (const z of [z0,z1]) geo.box(x,.232,z,.07,eave-.232,.07,P.woodlight);
    for (const z of [z0,z1]) geo.box((x0+x1)/2,eave-.05,z,x1-x0+.1,.1,.09,P.woodlight);
  }
  const group = geo.toGroup();
  const meshes: unknown[] = [];
  group.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    meshes.push({positions:[...geometry.getAttribute('position').array],colors:[...geometry.getAttribute('color').array]});
  });
  parts.push({name,position:name==='roof'?[-.192,0,-.116]:[0,0,0],scale:name==='roof'?[1,1,1.18]:[1,1,1],meshes});
}
writeFileSync(new URL('../../../assets/garden/blender/cottage-exterior-parts.json',import.meta.url),JSON.stringify({parts,interior_scale:.4,interior_position:[-.192,.232,-.18]}));
console.log('Exported existing roof, porch and matching loft cladding for Blender.');
