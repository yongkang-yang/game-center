import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import {createHash} from 'node:crypto';
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const dir='games/garden/public/models/industry';
const spec=JSON.parse(readFileSync(`${dir}/train-spec.json`,'utf8'));
const hashes=new Map(readFileSync('assets/garden/blender/industry/SOURCE_SHA256SUMS.txt','utf8').trim().split('\n').map(s=>{const [hash,name]=s.split(/\s+/);return [name,hash];}));
for(const name of ['locomotive','cargo_wagon','flower_wagon','train_station']) {
 // Originals are kept outside Git (assets/garden/source-manifest.json); verify them when present locally.
 const source=`assets/garden/blender/industry/source/${name}.glb`;
 assert.ok(hashes.get(`${name}.glb`));
 if(existsSync(source))assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'),hashes.get(`${name}.glb`));
 for(const lod of ['', '.lod']) {
  // One painted base-colour texture (clean_industry_textured.py); supplied parts carry UVs, the added
  // underframe/axles/trellis use plain materials. No vertex colours: they would tint the texture.
  const doc=await io.read(`${dir}/${name}${lod}.glb`),root=doc.getRoot();assert.equal(root.listTextures().length,1);
  for(const mesh of root.listMeshes())for(const p of mesh.listPrimitives()) {
   assert.equal(p.getAttribute('COLOR_0'),null);
   if(p.getMaterial()?.getBaseColorTexture())assert.ok(p.getAttribute('TEXCOORD_0'));
  }
  if(name==='train_station')continue;
  const nodes=root.listNodes(),row=spec.assets.find((r:{name:string})=>r.name===name);
  for(const [anchor,expected] of [['coupler-front',row.couplerFront],['coupler-rear',row.couplerRear]] as const) {
   const node=nodes.find(n=>n.getName()===anchor);assert.ok(node);
   node.getTranslation().forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-5));
  }
  const wheels=nodes.filter(n=>n.getName().startsWith('wheel-'));assert.equal(wheels.length,name==='locomotive'?6:4);
  for(const node of wheels) {
   assert.ok(node.listChildren().some(n=>n.getMesh()));assert.ok(Math.abs(node.getTranslation()[1]-.19)<1e-5);
   assert.ok(Math.abs(Math.abs(node.getTranslation()[0])-.405)<1e-5);
  }
  if(name!=='locomotive')assert.ok(nodes.find(n=>n.getName()==='cargo')?.getMesh());
 }
}
console.log('train models: recorded original hashes (verified when present), one base-colour texture, main/LOD wheels, detachable loads and common anchors');
