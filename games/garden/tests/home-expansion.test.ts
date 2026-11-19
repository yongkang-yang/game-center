import assert from 'node:assert/strict';
import { newGarden, join, apply, tick, normalize, boardToday, HOUR, petWalkable, petPathClear, decorSpotOk, petBedSpotOk, DEFAULT_PET_BED, type Action } from '../src/sim';
import { availableProjects, projectOf, remaining, stonesMissing, shownIslands, type ProjectId } from '../src/expansion';
import { homeDone, homeComplete, homeTerrainLevel, homePondLevel, fishCapacity, pondPoint, inPond, ManorCelebration } from '../src/home-expansion';
import { LINKS, linksFor, linkEnds, homeOutline } from '../src/islands';
import { withLedger, type LedgerEvent } from '../src/economy';
import { setupManor } from '../src/manor-ui';
import { homeNews } from '../src/home-news';
import { runTestCheat } from '../../../lib/garden-test-tools';

const at = Date.UTC(2026, 9, 20, 10);
const make = () => { const g = newGarden('Manor', { id: 'a', nick: 'A' }, at); join(g, { id: 'b', nick: 'B' }, at); return g; };
function finish(g: ReturnType<typeof make>, id: ProjectId, now: number) {
  const p = projectOf(id)!;
  g.petals += p.petals; g.warehouse.stock = { ...p.materials };
  apply(g, { op: 'layStone', project: id }, 'a', now);
  for (const what of [...Object.keys(p.materials), 'petals']) apply(g, { op: 'deliver', project: id, what: what as never, n: 999 }, 'a', now);
  if (stonesMissing(g).length) apply(g, { op: 'layStone', project: id }, 'b', now);
  const ready = now + p.hours * HOUR;
  tick(g, ready - 1); assert.ok(g.expansion.site);
  tick(g, ready); assert.equal(g.expansion.site, null);
  return ready;
}
const cottage = projectOf('home_cottage')!;
assert.equal(cottage.closed, undefined, 'delivered Lv2 shell unlocks the cottage project');
const costs = ['home_land', 'home_cottage', 'home_pond'].map(id => projectOf(id)!);
assert.deepEqual(costs.map(p => [p.petals, p.materials.wood, p.materials.stone, p.hours]), [[120,20,14,18],[160,26,10,24],[110,10,20,12]]);
// Exercise both formal orders without bypassing any other production prerequisite.
{
  for (const order of [['home_cottage', 'home_pond'], ['home_pond', 'home_cottage']] as const) {
    let g = make(), now = at;
    const live = new ManorCelebration();
    live.observe(g, now, 0);
    assert.ok(!availableProjects(g).some(p => p.id === 'home_land'));
    now = finish(g, 'farm', now);
    live.observe(g, now, 1000);
    assert.equal(live.active(1000), false, 'unrelated projects do not launch manor fireworks');
    assert.ok(availableProjects(g).some(p => p.id === 'home_land'));
    assert.ok(!homeDone(g, 'home_land') && fishCapacity(g) === 10);
    const before = structuredClone({ pet: g.pet, decor: g.decor, trees: g.trees, plots: g.plots });
    now = finish(g, 'home_land', now);
    live.observe(g, now, 2000);
    assert.equal(live.active(2000), false);
    assert.equal(g.islands.find(i => i.id === 'home')!.level, 1);
    assert.equal(homeTerrainLevel(g), 2); assert.equal(homePondLevel(g), 1);
    assert.deepEqual({pet:g.pet,decor:g.decor,trees:g.trees,plots:g.plots}, before);
    assert.ok(!boardToday(g,now).fireworks, 'land completion does not trigger board fireworks');
    assert.ok(order.every(id => availableProjects(g).some(p => p.id === id)));
    const events: LedgerEvent[] = [];
    withLedger(e => events.push(e), () => { now = finish(g, order[0], now); });
    live.observe(g, now, 3000);
    assert.equal(live.active(3000), false, 'an intermediate subproject does not launch fireworks');
    assert.equal(g.islands.find(i => i.id === 'home')!.level, 1);
    assert.ok(!boardToday(g,now).fireworks);
    assert.equal(events.filter(e => e.kind === 'donate').length, 3);
    assert.equal(new Set(events.map(e => e.id)).size, events.length);
    g = normalize(JSON.parse(JSON.stringify(g)), now);
    const background = new ManorCelebration();
    background.observe(g, now, 0);
    background.pause();
    const delayed = new ManorCelebration();
    delayed.observe(g, now, 0);
    now = finish(g, order[1], now);
    assert.ok(homeComplete(g)); assert.equal(fishCapacity(g),16);
    assert.equal(g.islands.find(i => i.id === 'home')!.level,2);
    assert.ok(!boardToday(g,now).fireworks, 'finishing the manor tier does not trigger board fireworks');
    live.observe(g, now + 1000, 4000);
    assert.equal(live.active(4000), true, 'the online session sees scene fireworks from the final completion record');
    live.observe(g, now + 3000, 6000);
    assert.equal(live.active(11_999), true);
    assert.equal(live.active(12_000), false, 'refreshing during playback does not extend it past eight seconds');
    live.observe(g, now + 20_000, 23_000);
    assert.equal(live.active(23_000), false, 'polling the same record after playback does not restart it');
    for (const returning of [new ManorCelebration(), background]) {
      returning.observe(g, now + 1000, 4000);
      returning.observe(g, now + 2000, 5000);
      assert.equal(returning.active(5000), false, 'returning players do not see a replay, even on an immediate return');
    }
    delayed.observe(g, now + 60_000, 60_000);
    assert.equal(delayed.active(60_000), false, 'old records first observed late do not play during catch-up');
    const built = structuredClone(g.expansion.built);
    tick(g, now + 7*24*HOUR); tick(g, now + 7*24*HOUR);
    assert.deepEqual(g.expansion.built,built,'offline catch-up and replay never duplicate a completion');
    assert.throws(() => apply(g,{op:'layStone',project:order[1]},'b',now),/已经盖好/);
  }
}
// A single global site also blocks the other player from starting a second subproject.
{
  const g = make(); g.test=true; runTestCheat(g,{kind:'homeStage',state:'land'},at);
  apply(g,{op:'layStone',project:'home_pond'},'a',at);
  assert.deepEqual(availableProjects(g), []);
  assert.deepEqual(stonesMissing(g),[], 'no repeated two-player foundation for a subproject');
  assert.throws(()=>apply(g,{op:'layStone',project:'pigsty'},'b',at),/正在盖/);
  assert.ok(remaining(g.expansion.site!).petals);
  assert.ok(!decorSpotOk(-6.5,4.5,g), 'new water is reserved while the pond is under construction');
  assert.ok(!petBedSpotOk(g,-6.5,4.5), 'the dog bed cannot be put into future water');
}

// The construction panel describes the applicable ceremony and sends the project shown on the button.
{
  const g = make();
  g.test = true;
  runTestCheat(g, { kind: 'homeStage', state: 'land' }, at);
  const calls: { actions: Action[]; message?: string }[] = [];
  const button = { disabled: false, dataset: { manor: '' } };
  const doc = Object.assign(new EventTarget(), { closest: () => button });
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  const noop = () => {};
  try {
    const panel = setupManor({
      garden: () => g, now: () => at, me: () => 'a',
      act: async (actions, message) => { calls.push({ actions, message }); return true; },
      openInfo: noop, hideInfo: noop, toast: noop, openConstruction: noop, openShop: noop, flyToIsland: noop,
      sfx: { tap: noop, coin: noop, harvest: noop },
    });
    assert.match(panel.planHtml(), /子工程可以由一人发起/);
    button.dataset.manor = 'stone:home_cottage';
    doc.dispatchEvent(new Event('click'));
    assert.deepEqual(calls.pop(), { actions: [{ op: 'layStone', project: 'home_cottage' }], message: '子工程已发起' });
    apply(g, { op: 'layStone', project: 'home_cottage' }, 'a', at);
    g.warehouse.stock = { wood: 1 };
    const donation = /data-manor="(deliver:home_cottage:wood:26)"/.exec(panel.planHtml());
    assert.ok(donation);
    button.dataset.manor = donation[1];
    doc.dispatchEvent(new Event('click'));
    assert.deepEqual(calls.pop()?.actions, [{ op: 'deliver', project: 'home_cottage', what: 'wood', n: 1 }]);

    g.memos = [{ id: 'birthday', kind: 'birthday', title: 'A', date: '2000-10-21' }];
    g.petals = cottage.petals;
    g.warehouse.stock = { ...cottage.materials };
    for (const what of ['wood', 'stone', 'petals'] as const) {
      apply(g, { op: 'deliver', project: 'home_cottage', what, n: 999 }, 'a', at);
    }
    assert.match(panel.planHtml(), /完工后可以在「纪事」里回看/);
    assert.doesNotMatch(panel.planHtml(), /小黑板/);
    const ready = at + cottage.hours * HOUR;
    assert.equal(g.expansion.site!.readyAt, ready);
    tick(g, ready);
    assert.equal(boardToday(g, ready).theme, 'birthday');
    assert.notEqual(boardToday(g, ready + 24 * HOUR).theme, 'build');
    assert.ok(homeNews(g, 'a').some(e => e.id === `built:home_cottage:${ready}`));
    assert.match(panel.builtList(g), /小屋扩建/);
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
  }
}
// Expand only bridge home endpoints; satellite endpoints and legacy constants remain unchanged.
{
  const g=make(); g.test=true; runTestCheat(g,{kind:'homeStage',state:'pond'},at);
  const islands=shownIslands(g), links=linksFor(islands,'bridge');
  for (const link of links) {
    const old=LINKS.find(l=>l.id===link.id)!;
    assert.deepEqual(link.b,old.b); assert.notDeepEqual(link.a,old.a);
    const {a,b}=linkEnds(link);
    assert.ok(petPathClear(g,{x:a.x,z:a.z},{x:b.x,z:b.z}));
  }
  assert.equal(g.islands.find(i=>i.id==='home')!.level,1);
  assert.ok(petWalkable(g,DEFAULT_PET_BED.x,DEFAULT_PET_BED.z));
  assert.ok(!petPathClear(g,{x:-8,z:4},{x:-3.4,z:5.8}),'expanded water cannot be crossed');
  assert.equal(fishCapacity(g),16);
  const home = g.islands.find(i=>i.id==='home')!; home.level=3;
  assert.equal(homeTerrainLevel(g),3); assert.equal(shownIslands(g).find(i=>i.id==='home')!.terrainLevel,3); home.level=1;
  g.fish=Array.from({length:16},(_,i)=>({id:String(i),kind:'ryukin' as const,at,by:'a'}));
  assert.throws(()=>apply(g,{op:'buyFish',kind:'ryukin',id:'overflow'},'a',at),/最多养/);
  assert.deepEqual(pondPoint(1,0),pondPoint(2,0),'garden-facing bank stays fixed');
  assert.ok(inPond(-6.5,4.5,2) && !inPond(-6.5,4.5,1));
  for(let a=0;a<6.28;a+=.1) assert.ok(Math.abs(homeOutline(2)(a)-homeOutline(1)(a)-1.5)<1e-9);
}
// New fixtures share the real operator guard, are repeatable, and refuse ordinary saves atomically.
{
  const g=make(), before=structuredClone(g);
  assert.throws(()=>runTestCheat(g,{kind:'homeStage',state:'pond'},at),/测试花园/);
  assert.deepEqual(g,before); g.test=true;
  assert.throws(()=>runTestCheat(g,{kind:'homeStage',state:'bad'},at),/未知测试状态/);
  runTestCheat(g,{kind:'homeStage',state:'pond'},at); const count=g.expansion.built.length;
  runTestCheat(g,{kind:'homeStage',state:'pond'},at); assert.equal(g.expansion.built.length,count);
}
console.log('home expansion: formal orders, prices, global site, offline replay, ledger, bridges, pond and test access passed');

// Named art slots preserve existing protected roots and do not promise a GLB.
const { HOME_MODEL_SLOTS, inHomeModelSlotCore } = await import('../src/home-model-slots');
const { COTTAGE_AT } = await import('../src/layout');
assert.equal(new Set(HOME_MODEL_SLOTS.map(s => s.id)).size, 4);
for (const slot of HOME_MODEL_SLOTS) {
  assert.ok(inHomeModelSlotCore(slot.x, slot.z));
  assert.equal(decorSpotOk(slot.x, slot.z, make()), false);
  assert.equal(petBedSpotOk(make(), slot.x, slot.z), false);
  assert.equal('url' in slot, false, 'unavailable models must not trigger speculative downloads');
  if (slot.kind === 'cottage') {
    assert.deepEqual([slot.x, slot.z, slot.rotationY], [COTTAGE_AT.x, COTTAGE_AT.z, COTTAGE_AT.rot]);
  } else assert.deepEqual([slot.x, slot.z, slot.rotationY], [-4.7, 3.7, 0]);
}
assert.equal(inHomeModelSlotCore(100, 100), false);

// Delivered asset files have no textures and remain inside existing collision roots.
const { readFileSync, statSync } = await import('node:fs');
for (const name of ['cottage-lv2', 'pond-lv2', 'pond-bridge']) {
  for (const suffix of ['', '.lod']) {
    const file = `games/garden/public/models/manor/${name}${suffix}.glb`;
    const bytes = readFileSync(file); const data = JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
    assert.equal(data.images?.length ?? 0, 0, 'runtime manor models use no textures');
    assert.ok(statSync(file).size < 5_000_000);
    const tris = data.meshes.reduce((n: number,m: {primitives: {indices:number}[]}) => n+m.primitives.reduce((t,p)=>t+data.accessors[p.indices].count/3,0),0);
    assert.ok(tris <= (suffix ? 10000 : name === 'pond-bridge' ? 20000 : 50000));
  }
}
