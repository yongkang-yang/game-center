import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Mesh, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { InteriorInteractions, type InteriorInteraction } from '../src/scene/interior-interactions.js';

const dir=new URL('../public/models/interior/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('manifest.json',dir),'utf8'));
const dimensions:Record<string,[number,number]>={bedroom:[3.70,3.34],living:[4.16,4.47],kitchen:[2.50,2.74],bathroom:[2.33,1.95],balcony:[2.33,1.30]};
const definitions=manifest.interactions as InteriorInteraction[];
assert.equal(new Set(definitions.map(part=>part.id)).size,definitions.length,'interaction IDs must be unique');
assert.equal(definitions.filter(part=>part.kind==='window').length,6,'three windows need two independent sashes each');
for(const filename of ['apartment-interior.glb','apartment-structure.glb','cottage-home.glb']) {
  const combined=filename==='cottage-home.glb';
  const data=combined?JSON.parse(await readFile(new URL('home-manifest.json',dir),'utf8')):manifest;
  const definitions=data.interactions as InteriorInteraction[];
  const nodeName=(name:string)=>combined?'home_'+name:name;
  const bytes=await readFile(new URL(filename,dir));
  let embeddedPhotos=0;
  const photoBytes=await readFile(new URL('../../../assets/garden/blender/textures/bedroom-couple-photo.jpg',import.meta.url));
  const loader=new GLTFLoader();
  // Node has no bitmap decoder. Verify the exact embedded JPEG here; the browser
  // preview separately checks real decoding and material rendering.
  loader.register(parser=>({name:'EmbeddedPhotoValidation',async loadTexture(index:number) {
    const image=parser.json.images[parser.json.textures[index].source];
    assert.equal(image.mimeType,'image/jpeg');
    assert.equal(image.uri,undefined,'photo must not rely on an external URL');
    const data=await parser.getDependency('bufferView',image.bufferView);
    assert.deepEqual(Buffer.from(data),photoBytes,'GLB must embed the supplied photo asset');
    embeddedPhotos++;
    return new Texture();
  }}));
  const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const root=gltf.scene.getObjectByName(data.root)!;
  assert(root);assert.deepEqual(root.position.toArray(),[0,0,0]);assert.deepEqual(root.scale.toArray(),[1,1,1]);
  if(!combined)assert.equal(root.userData.exterior_included,false);
  else {assert(gltf.scene.getObjectByName('cottage_roof'));assert(gltf.scene.getObjectByName('cottage_porch'));}
  assert.equal(gltf.animations.length,0);
  gltf.scene.updateMatrixWorld(true);
  for(const [room,[w,d]] of Object.entries(dimensions)) {
    const floor=gltf.scene.getObjectByName(nodeName(`floor_${room}`))!;
    assert(floor,room);
    const box=new Box3().setFromObject(floor),size=box.getSize(new Vector3());
    const scale=combined?data.interior_scale:1;
    assert(Math.abs(size.x-w*scale)<1e-4,`${filename}/${room}: width ${size.x}`);
    assert(Math.abs(size.z-d*scale)<1e-4,`${filename}/${room}: depth ${size.z}`);
    assert(Math.abs(box.max.y-(combined?data.interior_position[1]:0))<1e-5,'structural floor top must match its mount');
  }
  for(const name of data.doors) {
    const hinge=gltf.scene.getObjectByName(name)!;
    assert(hinge,`missing hinge ${name}`);
    assert.equal(hinge.userData.hinge_axis,'+Y');
    assert(Math.abs(hinge.rotation.y-hinge.userData.default_open_degrees*Math.PI/180)<1e-5,`${name}: opening angle differs from metadata`);
  }
  const included=definitions.filter(part=>filename!=='apartment-structure.glb'||part.structure);
  const manager=new InteriorInteractions(root,definitions);
  assert.equal(manager.available.length,included.length,'every declared interaction needs a node');
  for(const part of included) {
    const node=manager.getNode(part.id)!;
    assert.equal(node.userData.interaction_id,part.id);
    assert.equal(node.userData.interactive,true);
    const leaf=node.children.find(child=>child instanceof Mesh||child.children.length>0)!;
    assert(leaf,`${part.id}: moving mesh must belong to its hinge`);
    assert.equal(manager.fromObject(leaf),part.id);
    const fixedSibling=node.parent!.children.find(child=>child!==node && child instanceof Mesh);
    const siblingPosition=fixedSibling?.position.clone();
    const siblingRotation=fixedSibling?.quaternion.clone();
    manager.setOpen(part.id,false,true);
    root.updateMatrixWorld(true);
    const closedBounds=new Box3().setFromObject(node);
    const closedPosition=node.position.clone(),closedRotation=node.quaternion.clone();
    manager.setOpen(part.id,true);
    manager.update(.07);
    assert(!node.position.equals(closedPosition)||node.quaternion.angleTo(closedRotation)>1e-4,`${part.id}: animation must advance`);
    for(let i=0;i<8;i++)manager.update(.05);
    root.updateMatrixWorld(true);
    const openBounds=new Box3().setFromObject(node);
    assert(closedBounds.min.distanceTo(openBounds.min)+closedBounds.max.distanceTo(openBounds.max)>.05,`${part.id}: geometry must actually move`);
    if(part.motion==='translate')assert(Math.abs(node.position.distanceTo(closedPosition)-part.distance!)<1e-5);
    else assert(Math.abs(node.quaternion.angleTo(closedRotation)-Math.abs(part.open_degrees)*Math.PI/180)<1e-5);
    if(fixedSibling) {assert(fixedSibling.position.equals(siblingPosition!));assert(fixedSibling.quaternion.equals(siblingRotation!));}
    // Reversal midway and repeated toggles must restore the exact closed pose.
    manager.setOpen(part.id,false);manager.update(.08);manager.toggle(part.id);manager.update(.04);manager.setOpen(part.id,false);
    for(let i=0;i<10;i++)manager.update(.05);
    assert(node.position.distanceTo(closedPosition)<1e-8);
    assert(node.quaternion.angleTo(closedRotation)<1e-6);
    manager.setOpen(part.id,part.default_open,true);
  }
  assert.equal(manager.toggle('missing'),false);
  let triangles=0,glass=false;
  gltf.scene.traverse(o=>{
    if(o instanceof Mesh) {
      const positions=o.geometry.getAttribute('position');
      assert([...positions.array].every(Number.isFinite));
      triangles+=(o.geometry.index?.count??positions.count)/3;
      const materials=Array.isArray(o.material)?o.material:[o.material];
      for(const mat of materials) if(mat.name.includes('glass')) {glass=true;assert(mat.transparent);assert(mat.opacity<.25);}
    }
  });
  assert(glass,'window and shower glazing must export transparently');
  assert(triangles<(combined?80000:50000),'home geometry budget exceeded');
  if(filename!=='apartment-structure.glb') {
    assert.equal(embeddedPhotos,1);
    assert(gltf.scene.getObjectByName(nodeName('bedroom_photo_frame')));
    for(const room of [...Object.keys(manifest.rooms),'equipment'])assert(gltf.scene.getObjectByName(nodeName(`room_${room}`)));
    for(const name of ['furniture_bedroom_bed','furniture_living_sectional_sofa','furniture_living_tv_console','furniture_kitchen_sink_counter','furniture_kitchen_stove_counter','furniture_kitchen_refrigerator','furniture_bathroom_glass_shower','furniture_bathroom_oak_vanity'])assert(gltf.scene.getObjectByName(nodeName(name)),name);
    assert(Math.abs(triangles-data.triangles)<1,'manifest must describe actual export');
  } else {assert.equal(embeddedPhotos,0);assert(!gltf.scene.getObjectByName('room_bedroom'),'structure export must have no furniture');}
  if(combined) for(const window of data.windows) {
    const frame=gltf.scene.getObjectByName(window.frame)!;
    const position=frame.getWorldPosition(new Vector3());
    assert(Math.abs(position.x-((window.position[0]-3.98)*data.interior_scale+data.interior_position[0]))<1e-5);
    assert(Math.abs(position.z-((window.position[1]-3.10)*data.interior_scale+data.interior_position[2]))<1e-5);
    assert.equal(frame.children.filter(child=>child.userData.interactive).length,2,'both views must use the same two window sashes');
    assert(frame.children.some(child=>child.userData.exterior_only),'exterior trim must belong to the same window frame');
  }
}
console.log('BD178 interior: dimensions, glazing, furniture, geometry budget and every movable part passed (open, close, reverse, no drift or movement of fixed parts)');
