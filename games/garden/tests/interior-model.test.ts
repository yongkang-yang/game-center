import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Mesh, Vector3, PerspectiveCamera, Raycaster } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HomeNavigation, IndoorWalk } from '../src/scene/indoor-walk.js';
import { InteriorInteractions, type InteriorInteraction } from '../src/scene/interior-interactions.js';

const dir=new URL('../public/models/interior/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('manifest.json',dir),'utf8'));
const dimensions: Record<string, [number, number]> = { bedroom: [3, 2.32], living: [6.9, 3.2], kitchen: [2.1, 2.32] };
const definitions=manifest.interactions as InteriorInteraction[];
assert.equal(new Set(definitions.map(part=>part.id)).size,definitions.length,'interaction IDs must be unique');
assert.equal(definitions.filter(part => part.kind === 'window').length, 2 * manifest.windows.length);
for(const filename of ['apartment-interior.glb','apartment-structure.glb','cottage-home.glb']) {
  const combined=filename==='cottage-home.glb';
  const data=combined?JSON.parse(await readFile(new URL('home-manifest.json',dir),'utf8')):manifest;
  const definitions=data.interactions as InteriorInteraction[];
  const nodeName=(name:string)=>combined?'home_'+name:name;
  const bytes=await readFile(new URL(filename,dir));
  const jsonLength = bytes.readUInt32LE(12);
  const model = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  assert.equal(model.images?.length ?? 0, 0, 'fictional interior uses only solid materials');
  const loader = new GLTFLoader();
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
  assert(glass,'window glazing must export transparently');
  assert(triangles<(combined?80000:50000),'home geometry budget exceeded');
  if (filename === 'apartment-structure.glb') {
    assert(!gltf.scene.getObjectByName('room_bedroom'), 'structure export must have no furniture');
  } else {
    for (const room of Object.keys(manifest.rooms)) assert(gltf.scene.getObjectByName(nodeName(`room_${room}`)));
    for (const name of ['furniture_bedroom_bed', 'furniture_living_sofa', 'furniture_living_dining_table', 'furniture_kitchen_counter']) {
      assert(gltf.scene.getObjectByName(nodeName(name)), name);
    }
    assert(Math.abs(triangles-data.triangles)<1,'manifest must describe actual export');
  }
  // Ceilings are real white downward-facing surfaces, exported in all assets.
  assert(data.ceilings.length===1);
  const ceiling=gltf.scene.getObjectByName(data.ceilings[0])!;
  assert(ceiling);
  const interior=gltf.scene.getObjectByName(combined?data.interior_root:data.root)!;
  const navigation=new HomeNavigation(interior,data.rooms);
  for(const [x,z] of [[1,1],[4.6,2],[1.3,4.8],[6,5.8],[4.46,5.9]]) {
    const ray=new Raycaster(navigation.worldPoint(x,z),new Vector3(0,1,0));
    const hit=ray.intersectObject(ceiling,true)[0];
    assert(hit,'every enclosed room needs a ceiling');
    assert(Math.abs(navigation.planPoint(hit.point).y-data.wall_height)<1e-4);
    assert.equal((hit.object as Mesh).material instanceof Array,false);
    assert.equal(((hit.object as Mesh).material as import('three').MeshStandardMaterial).color.getHexString(),'ffffff');
  }
  if(combined) {
    const walk=(position:Vector3,x:number,z:number)=>{
      const goal=navigation.worldPoint(x,z);
      for(let i=0;i<300;i++) {
        const delta=goal.clone().sub(position);
        if(delta.length()<.01)break;
        navigation.move(position,delta.normalize().multiplyScalar(.008));
      }
      assert(position.distanceTo(goal)<.02,`walkable passage to ${x},${z}; actual ${navigation.planPoint(position).toArray()}`);
    };
    manager.setOpen(data.entry,true,true);
    let p = navigation.worldPoint(4.46, 5.9);
    walk(p, 4.46, 2.9);
    assert.equal(navigation.roomAt(p), 'living');
    p = navigation.worldPoint(4.46, 4.92);
    walk(p, 3.1, 4.92);
    assert.equal(navigation.roomAt(p), 'bedroom');
    p = navigation.worldPoint(4.46, 4.92);
    walk(p, 6.1, 4.92);
    assert.equal(navigation.roomAt(p), 'kitchen');
    // A closed physical door stops walking; reopening that same node restores passage.
    manager.setOpen('living_entry_hinge', false, true);
    p = navigation.worldPoint(4.46, 4.35);
    for (let i = 0; i < 60; i++) navigation.move(p, new Vector3(0, 0, -.012));
    assert(navigation.planPoint(p).z > 3.80, 'must not walk through a closed door');
    manager.setOpen('living_entry_hinge', true, true);
    walk(p, 4.46, 2.9);
    // A long step cannot tunnel through the bed or outer wall; fixed eye height.
    p = navigation.worldPoint(3.12, 5.12);
    const before = p.clone();
    navigation.move(p, new Vector3(-4, 0, 0));
    assert(navigation.planPoint(p).x > 2.24, 'bed must block the player');
    assert.equal(p.y,before.y);
    const camera=new PerspectiveCamera();const walker=new IndoorWalk(camera,navigation,0);
    const eye=camera.position.clone();walker.look(200,-1000);
    assert(camera.position.equals(eye),'looking only rotates the camera');
    walker.input('keyboard',[0,-1]);walker.update(.1);
    assert(camera.position.distanceTo(eye)<=1.35*navigation.scale*.1+1e-6);
    walker.clear();const stopped=camera.position.clone();walker.update(.1);assert(camera.position.equals(stopped));
    const exit = navigation.worldPoint(4.46, 5.9);
    walk(exit, 4.46, 6.7);
    assert(navigation.atExit(exit));
    manager.setOpen(data.entry,data.interactions.find((part:InteriorInteraction)=>part.id===data.entry).default_open,true);
  }
  if(combined) for(const window of data.windows) {
    const frame=gltf.scene.getObjectByName(window.frame)!;
    const position=frame.getWorldPosition(new Vector3());
    assert(Math.abs(position.x-((window.position[0]-3.98)*data.interior_scale+data.interior_position[0]))<1e-5);
    assert(Math.abs(position.z-((window.position[1]-3.10)*data.interior_scale+data.interior_position[2]))<1e-5);
    assert.equal(frame.children.filter(child=>child.userData.interactive).length,2,'both views must use the same two window sashes');
    assert(frame.children.some(child=>child.userData.exterior_only),'exterior trim must belong to the same window frame');
  }
}
console.log('Fictional cottage interior: dimensions, white ceilings, walkable room passages, door/furniture collisions and all movable parts passed');
