import assert from 'node:assert/strict';
import { newGarden,join,tick,HOUR } from '../src/sim';
import { availableProjects,projectOf,settleExpansion } from '../src/expansion';
import { homeTerrainLevel,homePondLevel,ManorCelebration } from '../src/home-expansion';
import { homeNews } from '../src/home-news';
import { runTestCheat } from '../../../lib/garden-test-tools';
const now=Date.UTC(2026,9,21,12);
const make=()=>{const g=newGarden('Review',{id:'a',nick:'A'},now);join(g,{id:'b',nick:'B'},now);return g;};
const g=make();
assert.throws(()=>runTestCheat(g,{kind:'homeStage',state:'lv3complete'},now),/测试/);
g.test=true;
runTestCheat(g,{kind:'homeStage',state:'lv3land'},now);
assert.equal(homeTerrainLevel(g),3);assert.equal(g.islands.find(i=>i.id==='home')!.level,2);assert.equal(homePondLevel(g),2);
assert.ok(!availableProjects(g).some(p=>p.id==='home_landscape'),'unapproved candidate prices stay closed');
runTestCheat(g,{kind:'homeStage',state:'lv3complete'},now);
assert.equal(g.islands.find(i=>i.id==='home')!.level,3);assert.equal(homePondLevel(g),3);
assert.ok(homeNews(g,'a').some(e=>e.id.startsWith('built:home_landscape:') && e.category==='memories'));
const n=g.expansion.built.length;runTestCheat(g,{kind:'homeStage',state:'lv3complete'},now);assert.equal(g.expansion.built.length,n);
assert.deepEqual(projectOf('home_final_land')!.requires,['home_land','home_cottage','home_pond','factory','sawmill','brick_kiln']);
assert.ok(!projectOf('home_landscape')!.requires.some(p=>p.includes('observatory')||p.includes('runway')));
assert.equal(projectOf('home_final_land')!.petals+projectOf('home_landscape')!.petals,800);
console.log('Lv3: gated candidates, operator restriction, two phases, final tier, capped terrain, replay and dependencies passed');

{
  const manor = make();
  manor.test = true;
  runTestCheat(manor, { kind: 'homeStage', state: 'complete' }, now);
  const live = new ManorCelebration();
  live.observe(manor, now, 0);
  runTestCheat(manor, { kind: 'homeStage', state: 'lv3land' }, now + HOUR);
  live.observe(manor, now + HOUR, 1000);
  assert.equal(live.active(1000), false, 'the final land is only the first phase of Lv3');
  runTestCheat(manor, { kind: 'homeStage', state: 'lv3complete' }, now + 2 * HOUR);
  manor.expansion.built.push({ project: 'runway_3', at: now + 2 * HOUR + 1, by: [], names: [] });
  live.observe(manor, now + 2 * HOUR + 1, 2000);
  assert.equal(live.active(2000), true, 'the landscape completion is found even after an unrelated project');
  live.pause();
  assert.equal(live.active(2001), false, 'leaving during the celebration stops playback');
}

import { readFileSync,existsSync } from 'node:fs';
for (const [name,limit] of [['cottage-lv3',1500000],['pond-lv3',600000],['pond-boardwalk',250000],['pond-boat',250000],['cottage-guest',600000]] as const) {
 for (const suffix of ['', '.lod']) {
  const file=`dist/garden/models/manor/${name}${suffix}.glb`; if (!existsSync(file)) continue; const b=readFileSync(file);
  assert.ok(b.length <= (suffix ? 150000 : limit), `${file}: compressed budget`);
 }
}


import { SECONDARY_COTTAGE, secondaryCottageVisible } from '../src/secondary-cottage';
import { decorSpotOk, petWalkable, petPathClear } from '../src/sim';
const house=SECONDARY_COTTAGE, h=make();
assert.equal(secondaryCottageVisible(h),false);
h.test=true;runTestCheat(h,{kind:'homeStage',state:'lv3complete'},now);
assert.equal(secondaryCottageVisible(h),true);
assert.equal(decorSpotOk(house.x,house.z,h),false);
assert.equal(petWalkable(h,house.x,house.z),false);
assert.equal(petPathClear(h,{x:house.x-2,z:house.z},{x:house.x+2,z:house.z}),false);
const existing={id:'existing',kind:'pot' as const,x:house.x,z:house.z,by:'a',at:now};
h.decor.push(existing);const saved=JSON.stringify(h.decor);
assert.equal(secondaryCottageVisible(h),false,'old placements defer the exterior');
assert.equal(JSON.stringify(h.decor),saved,'never migrate or delete a saved object');
h.decor.pop();assert.equal(secondaryCottageVisible(h),true);
console.log('secondary cottage: Lv3 gating, preserved placement and blocked paths passed');
