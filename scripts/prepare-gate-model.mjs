import { quantize, weld, dedup } from '@gltf-transform/functions';

/** Keep supplied topology/colours; runtime flat shading reconstructs redundant per-corner normals. */
export async function prepareGateModel(doc) {
  for (const mesh of doc.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    primitive.setAttribute('NORMAL', null);
    // A low faceted skirt on the supplied Lv3 LOD protrudes into the wheel corridor.
    // Keep its topology and move only that loose low vertex beyond the clearance boundary.
    if (doc.getRoot().listNodes().some((n) => n.getMesh() === mesh && n.getName() === 'nantianmen-lv3-lod')) {
      const positions = primitive.getAttribute('POSITION');
      for (let i = 0; i < positions.getCount(); i++) {
        const p = positions.getElement(i, []);
        if (Math.abs(p[0]) < .47 && p[1] > .08 && p[1] < .3 && Math.abs(p[2]) < 2.6) {
          p[0] = p[0] < 0 ? -.47 : .47;
          positions.setElement(i, p);
        }
      }
    }
  }
  // Quantize before welding so equivalent corners share an index; maximum position error is <2 mm.
  await doc.transform(quantize({ quantizePosition: 12, quantizeColor: 8 }), weld(), dedup());
}
