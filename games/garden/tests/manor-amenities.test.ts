import assert from 'node:assert/strict';
import {newGarden,normalize,hiddenManorScenery,apply,decorSpotOk,petWalkable,petPathClear,boardToday} from '../src/sim';
import {runTestCheat} from '../../../lib/garden-test-tools';
import {projectOf,projectClosed,availableProjects} from '../src/expansion';
import {observeLedger,type LedgerEvent} from '../src/economy';
import {homeNews} from '../src/home-news';
import {homePondShape, inPond} from '../src/home-expansion';
import {AMENITIES,amenityClear} from '../src/manor-amenities';
const at=Date.UTC(2026,9,21),g=newGarden('Amenities',{id:'a',nick:'A'},at);
const initial=g.inventory.pot??0;
const run=()=>apply(g,{op:'craftPlanter'},'a',at);
assert.throws(run,/还没建好/);assert.equal(g.inventory.pot??0,initial);
assert.throws(()=>runTestCheat(g,{kind:'homeStage',state:'lv3amenities'},at),/测试/);
g.test=true;runTestCheat(g,{kind:'homeStage',state:'lv3amenities'},at);
const n=g.expansion.built.length;runTestCheat(g,{kind:'homeStage',state:'lv3amenities'},at);assert.equal(g.expansion.built.length,n);
for (const { project } of Object.values(AMENITIES)) {
  assert.equal(projectClosed({}, projectOf(project)!), false);
  assert.deepEqual(projectOf(project)!.requires, ['home_landscape']);
  assert.ok(g.expansion.built.some(b => b.project === project));
}
assert.equal(boardToday(g, at).theme, 'plain');
assert.ok(homeNews(g, 'a').some(entry => entry.id.startsWith('built:home_landscape:')));
const occupied = newGarden('Occupied', { id: 'a', nick: 'A' }, at);
occupied.test = true;
runTestCheat(occupied, { kind: 'homeStage', state: 'lv3complete' }, at);
const plot = AMENITIES.observatory;
assert.ok(availableProjects(occupied).some(p => p.id === plot.project));
const item = { id: 'reserved-plot-pot', kind: 'pot' as const, x: plot.x, z: plot.z, rot: 0, by: 'a', at };
occupied.decor.push(item);
const save = structuredClone(occupied);
assert.throws(() => apply(occupied, { op: 'layStone', project: plot.project }, 'a', at), /规划用地/);
assert.throws(() => runTestCheat(occupied, { kind: 'homeStage', state: 'lv3amenities' }, at), /摆放物/);
assert.deepEqual(occupied, save);
occupied.decor.pop();
const dayAfter = at + 24 * 3600_000;
runTestCheat(occupied, { kind: 'homeStage', state: 'lv3amenities' }, dayAfter);
assert.equal(boardToday(occupied, dayAfter).fireworks, false);

g.warehouse.stock.wood=1;assert.throws(run,/木头/);assert.equal(g.warehouse.stock.wood,1);
g.warehouse.stock.wood=4;const before=g.inventory.pot??0,events:LedgerEvent[]=[];
observeLedger(e=>events.push(e),run);assert.equal(g.warehouse.stock.wood,2);assert.equal(g.inventory.pot,before+1);
assert.equal(events.filter(e=>e.resource==='wood'&&e.kind==='consume').reduce((n,e)=>n+e.amount,0),2);
assert.throws(()=>apply(g,{op:'craftPlanter'},'outsider',at),/主人/);assert.equal(g.warehouse.stock.wood,2);
run();assert.equal(g.warehouse.stock.wood??0,0);assert.throws(run,/木头/);assert.equal(g.inventory.pot,before+2);
for(const a of Object.values(AMENITIES)){
 assert.equal(amenityClear(g,a.x,a.z),false);assert.equal(decorSpotOk(a.x,a.z,g),false);assert.equal(petWalkable(g,a.x,a.z),false);
 assert.equal(petPathClear(g,{x:a.x-a.radius-1,z:a.z},{x:a.x+a.radius+1,z:a.z}),false);
}
const fresh=newGarden('fresh',{id:'a',nick:'A'},at);fresh.expansion.site={project:'manor_fountain',openedAt:at,stones:{},delivered:{},startedAt:null,readyAt:null};
assert.equal(amenityClear(fresh, 0, 5.5), false);
assert.equal(amenityClear(fresh, AMENITIES.fountain.x, AMENITIES.fountain.z), true);
fresh.expansion.site = null;
fresh.expansion.built.push({ project: 'manor_woodshop', at, by: ['a'], names: ['A'] });
assert.equal(amenityClear(fresh, 8, -3.8), false);
assert.equal(amenityClear(fresh, AMENITIES.woodshop.x, AMENITIES.woodshop.z), true);
const newPlot = AMENITIES.woodshop;
fresh.decor.push({ ...item, id: 'legacy-pot', x: newPlot.x, z: newPlot.z });
normalize(fresh, at);
assert.equal(amenityClear(fresh, 8, -3.8), false);
fresh.decor.pop();
const originalCleared = [...fresh.cleared];
normalize(fresh, at);
assert.equal(amenityClear(fresh, 8, -3.8), true);
assert.equal(amenityClear(fresh, newPlot.x, newPlot.z), false);
assert.deepEqual(fresh.cleared, originalCleared);
assert.ok(hiddenManorScenery(fresh).length > 0);
const oldFountainGarden = structuredClone(g);
const oldFountainBuild = oldFountainGarden.expansion.built.find(b => b.project === 'manor_fountain')!;
delete oldFountainBuild.amenityLayout;
oldFountainGarden.decor.push({ ...item, x: AMENITIES.fountain.x, z: AMENITIES.fountain.z });
normalize(oldFountainGarden, at);
assert.equal(oldFountainBuild.amenityLayout, undefined);
const oldShore = homePondShape(oldFountainGarden);
// Whichever contour fits, the water stays off the earlier fountain plot.
for (let i = 0; i < 360; i++) {
  const angle = i * Math.PI / 180;
  assert.equal(inPond(Math.cos(angle) * .9, 5.5 + Math.sin(angle) * .9, oldShore, .12), false);
}
oldFountainGarden.decor.pop();
normalize(oldFountainGarden, at);
assert.equal(oldFountainBuild.amenityLayout, 2);
assert.equal(homePondShape(oldFountainGarden), 3);
console.log('amenities: test-only idempotent fixture, released independent unlocks, bounded paid crafting, ledger and footprint protection passed');

import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {meshopt} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
import {regrown} from '../src/regrow';
import {LANDSCAPE} from '../src/landscape';
for(const item of LANDSCAPE.filter(o=>o.island==='home'&&!amenityClear(g,o.x,o.z,o.radius)))assert.ok(!regrown(g,at+60*86400000).has(item.id));
// Check the same meshopt output as the build, without requiring an existing dist/.
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
for(const name of ['fountain','woodshop'])for(const suffix of ['','.lod']){
 const file=new URL(`../public/models/manor/${name}${suffix}.glb`,import.meta.url);
 const doc=await io.read(file.pathname);
 if(!doc.getRoot().listExtensionsUsed().some(e=>e.extensionName==='EXT_meshopt_compression'))await doc.transform(meshopt({encoder:MeshoptEncoder,level:'medium'}));
 const b=await io.writeBinary(doc);assert.ok(b.length<(suffix?180000:name==='fountain'?250000:500000));
 assert.equal(doc.getRoot().listTextures().length,0);
}
