import assert from 'node:assert/strict';
import { newGarden, join, tick, apply, boardToday, HOUR, type MaterialId } from '../src/sim';
import { availableProjects, projectOf } from '../src/expansion';
import { homeTerrainLevel,homePondLevel,homeFinalCompletion } from '../src/home-expansion';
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
assert.equal(homeFinalCompletion(g,'home_landscape'),true);
const n=g.expansion.built.length;runTestCheat(g,{kind:'homeStage',state:'lv3complete'},now);assert.equal(g.expansion.built.length,n);
assert.deepEqual(projectOf('home_final_land')!.requires,['home_land','home_cottage','home_pond','factory','sawmill','brick_kiln']);
assert.ok(!projectOf('home_landscape')!.requires.some(p=>p.includes('observatory')||p.includes('runway')));
assert.equal(projectOf('home_final_land')!.petals+projectOf('home_landscape')!.petals,800);

// Exercise the candidate phases through real site actions, without enabling them in the game.
{
  const route = make();
  route.test = true;
  runTestCheat(route, { kind: 'homeStage', state: 'complete' }, now);
  route.test = false;
  for (const project of ['pigsty', 'barn', 'factory', 'sawmill', 'brick_kiln'] as const) {
    route.expansion.built.push({ project, at: now, by: [], names: [] });
  }
  const land = projectOf('home_final_land')!, landscape = projectOf('home_landscape')!;
  assert.throws(() => apply(route, { op: 'layStone', project: land.id }, 'a', now), /暂时还不能/);
  let at = now;
  try {
    delete land.closed;
    delete landscape.closed;
    assert.ok(availableProjects(route).some(p => p.id === land.id));
    assert.ok(!availableProjects(route).some(p => p.id === landscape.id));
    for (const project of [land, landscape]) {
      route.petals = project.petals;
      route.warehouse.stock = { ...project.materials };
      apply(route, { op: 'layStone', project: project.id }, 'a', at);
      for (const what of [...Object.keys(project.materials) as MaterialId[], 'petals' as const]) {
        apply(route, { op: 'deliver', project: project.id, what, n: 999 }, 'b', at);
      }
      if (project === land) {
        assert.equal(route.expansion.site!.startedAt, null);
        apply(route, { op: 'layStone', project: project.id }, 'b', at);
      }
      at += project.hours * HOUR;
      tick(route, at - 1);
      assert.equal(route.islands.find(i => i.id === 'home')!.level, 2);
      assert.ok(!homeNews(route, 'a').some(e => e.id.startsWith(`built:${project.id}:`)));
      tick(route, at);
      const level = project === land ? 2 : 3;
      assert.equal(route.islands.find(i => i.id === 'home')!.level, level);
      assert.equal(homeTerrainLevel(route), 3);
      assert.equal(boardToday(route, at).fireworks, level === 3);
      assert.equal(homeNews(route, 'a').filter(e => e.id === `built:${project.id}:${at}`).length, 1);
    }
    assert.equal(boardToday(route, at).big, '主岛三级竣工啦');
    assert.ok(!route.expansion.built.some(b => b.project.startsWith('manor_')));
  } finally {
    land.closed = true;
    landscape.closed = true;
  }
}
console.log('Lv3: gated candidates, operator restriction, two phases, final tier, capped terrain, replay and dependencies passed');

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
