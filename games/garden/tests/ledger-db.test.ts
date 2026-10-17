// Integration tests against a disposable PostgreSQL container, never a configured game DB.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { newGarden, applyAll, type Garden } from '../src/sim.js';
import { ledger } from '../src/economy.js';
import { normalizeWarehouse, FACTORY_TRANSIT_MS, loseCarriedMaterials } from '../src/warehouse.js';
import { enableRailway, LEG_MS } from '../src/railway.js';
import { departFreight, settleFreight, type FreightRoute } from '../src/lighthouse-freight.js';
import { refuelLighthouse } from '../src/lighthouse.js';
import { update, type Sql } from '../../../lib/garden-store.js';
import { accountBalances } from '../../../lib/garden-ledger.js';
import { applyStoryRequest } from '../../../lib/garden-stories.js';
import { authorizeLedger, ledgerQuery, readLedger, GET } from '../../../api/garden/economy.js';

const container = process.env.GARDEN_LEDGER_TEST_CONTAINER;
if (!container || !/^[\w-]+$/.test(container)) throw new Error('Set GARDEN_LEDGER_TEST_CONTAINER to a disposable PostgreSQL container');
let database='postgres';
function execute(statement: string): Promise<string> {
  return new Promise((resolve,reject) => {
    const child = spawn('docker',['exec','-i',container!,'psql','-U','postgres','-d',database,'-Atq','-v','ON_ERROR_STOP=1']);
    let out='',err=''; child.stdout.on('data',x=>out+=x); child.stderr.on('data',x=>err+=x);
    child.on('error',reject); child.on('exit',code=>code===0?resolve(out.trim()):reject(new Error(err.trim())));
    child.stdin.end(statement);
  });
}
// Parameters remain data, including JSON containing quotes/dollar signs/backticks.
const literal = (value: unknown) => value == null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'","''")}'`;
const sql = (async (strings: TemplateStringsArray,...values: unknown[]) => {
  const statement = strings.reduce((s,part,i)=>s+(i?literal(values[i-1]):'')+part,'');
  return JSON.parse(await execute(`WITH result AS (${statement}) SELECT coalesce(json_agg(result),'[]'::json) FROM result;`));
}) as unknown as Sql;
const testDatabase=`ledger_test_${Date.now()}`;
await execute(`CREATE DATABASE ${testDatabase};`); database=testDatabase;
await execute(readFileSync(new URL('../../../db/garden.sql',import.meta.url),'utf8'));
await execute(readFileSync(new URL('../../../db/garden-economy.sql',import.meta.url),'utf8'));
await execute(readFileSync(new URL('../../../db/garden-economy.sql',import.meta.url),'utf8')); // rerunnable migration
const now=Date.now(); let seq=0;
function make() { return newGarden('ledger test', { id:'a',nick:'A' },now,120); }
async function insert(g: Garden) {
  const code=`T${String(++seq).padStart(5,'0')}`;
  const [row]=await sql`INSERT INTO gardens(code,state) VALUES(${code},${JSON.stringify(g)}::jsonb) RETURNING economy_id`;
  return { code,id:row.economy_id as string };
}
async function balanced(id: string) {
  const rows=await sql`SELECT account,resource,ledger_balance,observed_balance FROM garden_economy_accounts
    WHERE garden_id=${id}::uuid AND account<>'info:overflow' AND ledger_balance<>observed_balance`;
  assert.deepEqual(rows,[],'observed inventory must reconcile with independent ledger postings');
}
const request=(query: string) => new Request(`https://garden.test/api/garden/economy?${query}`,{headers:{authorization:`Bearer ${'t'.repeat(40)}`}});
process.env.GARDEN_LEDGER_ADMIN_TOKEN='t'.repeat(40);
assert.throws(()=>authorizeLedger(new Request('https://garden.test')));
assert.throws(()=>ledgerQuery(request('garden=PAIR12')));
assert.throws(()=>ledgerQuery(request('garden=00000000-0000-0000-0000-000000000000&since=2000-01-01')));
assert.equal((await GET(new Request('https://garden.test'))).status,403);

// Two real CAS writers read the same version. The loser discards its first event buffer.
{
  const g=make(); const {code,id}=await insert(g); let arrived=0,release!:()=>void;
  const gate=new Promise<void>(r=>release=r);
  const racing=(async (s:TemplateStringsArray,...v:unknown[])=>{
    const rows=await sql(s,...v);
    if(s[0].startsWith('SELECT') && arrived<2) { if(++arrived===2) release(); await gate; }
    return rows;
  }) as unknown as Sql;
  await Promise.all(['a','b'].map(who=>update(racing,code,(copy,t)=>{
    copy.petals+=3;
    ledger({id:`act:${t}:${who}:test:0`,at:t,kind:'create',resource:'petals',amount:3,from:'source:test',to:'shared:petals',actor:who,reason:'test'});
  })));
  const [result]=await sql`SELECT count(*)::int AS n,sum(amount)::int AS amount FROM garden_economy_events WHERE garden_id=${id}::uuid`;
  assert.deepEqual(result,{n:2,amount:6}); await balanced(id);
  const page=await readLedger(sql,ledgerQuery(request(`garden=${id}&limit=1`)));
  assert.equal(page.rows.length,1); assert.ok(page.nextCursor);
  const page2=await readLedger(sql,ledgerQuery(request(`garden=${id}&limit=1&cursor=${page.nextCursor}`)));
  assert.equal(page2.rows.length,1); assert.notEqual(page.rows[0].event_id,page2.rows[0].event_id);
}
// Same action repeated in one batch and across commits sharing a clock retains every economic fact.
{
  const {code,id}=await insert(make());
  for(let j=0;j<2;j++) await update(sql,code,(g)=>{
    for(let i=0;i<2;i++) { g.petals++; ledger({id:'act:1:a:test:0',at:now,kind:'create',resource:'petals',amount:1,from:'source:test',to:'shared:petals',actor:'a',reason:'test'}); }
  });
  const [r]=await sql`SELECT count(*)::int AS n FROM garden_economy_events WHERE garden_id=${id}::uuid`;
  assert.equal(r.n,4); await balanced(id);
}
// A ledger SQL failure must roll back the actual garden UPDATE, including its version.
{
  const {code,id}=await insert(make());
  await assert.rejects(update(sql,code,(g)=>{ g.petals++; ledger({id:'bad',at:NaN,kind:'create',resource:'petals',amount:1,from:'source:test',to:'shared:petals',actor:null,reason:'test'}); }));
  const [row]=await sql`SELECT version,state->>'petals' AS petals FROM gardens WHERE code=${code}`;
  assert.equal(row.version,1); assert.equal(Number(row.petals),30);
  assert.equal((await sql`SELECT * FROM garden_economy_gardens WHERE garden_id=${id}::uuid`).length,0);
}
// Donation, batch rollback, request replay, materials, fuel purchase/whole burns, personal deposits.
{
  const g=make(); g.petals=10000; g.warehouse.stock={wood:12,stone:8,fuel:2};
  const c=normalizeWarehouse(g.warehouse); c.bags.a={returned:true,stock:{ore:3},special:{}};
  const {code,id}=await insert(g);
  await update(sql,code,(x,t)=>applyStoryRequest(x,[{op:'daily'}],'a','ledger-request-0001',t));
  await update(sql,code,(x,t)=>applyStoryRequest(x,[{op:'daily'}],'a','ledger-request-0001',t));
  await update(sql,code,(x,t)=>applyStoryRequest(x,[{op:'warehouseDeposit',item:'ore',n:2}],'a','ledger-request-0002',t));
  await update(sql,code,(x,t)=>applyStoryRequest(x,[{op:'warehouseDonate',level:2,what:'petals',n:5}],'a','ledger-request-0003',t));
  await update(sql,code,(x,t)=>{ refuelLighthouse(x,'purchase',1,'ledger-fuel-0001','a',t); });
  await update(sql,code,(x,t)=>{ x.warehouse.central!.bags.a.returned=false; loseCarriedMaterials(x,'a',{ore:1},t); });
  const [before]=await sql`SELECT version FROM gardens WHERE code=${code}`;
  await assert.rejects(update(sql,code,(x,t)=>applyStoryRequest(x,[{op:'daily'},{op:'warehouseDeposit',item:'ore',n:999}],'a','ledger-request-bad0',t)));
  const [after]=await sql`SELECT version FROM gardens WHERE code=${code}`; assert.equal(after.version,before.version);
  await balanced(id);
  const report=await readLedger(sql,ledgerQuery(request(`garden=${id}&mode=daily`))); assert.ok(report.rows.length); assert.ok(report.observedDays?.length);
  const flow=await readLedger(sql,ledgerQuery(request(`garden=${id}&mode=flows&reason=fuel-purchase`))); assert.equal(flow.rows.length,2);
}
// Paid factory inputs and every transit account net to zero after arrival. No duplicate output.
{
  const g=make(); g.warehouse.stock={wood:10};
  g.expansion.built=['factory','sawmill'].map(project=>({project:project as never,at:now,by:['a'],names:['A']}));
  const {code,id}=await insert(g);
  const queued=await update(sql,code,(x,t)=>applyAll(x,[{op:'supplyFactory',factory:'sawmill',recipe:'plank'}],'a',t));
  const o=queued.g.industry.queues.sawmill![0];
  await update(sql,code,x=>applyAll(x,[{op:'dispatchFactory',factory:'sawmill',id:o.id}],'a',o.readyAt));
  await update(sql,code,x=>applyAll(x,[],'a',o.readyAt+FACTORY_TRANSIT_MS));
  await balanced(id);
  const [r]=await sql`SELECT sum(created)::int AS made FROM garden_economy_daily WHERE garden_id=${id}::uuid AND resource='plank'`;
  assert.equal(r.made,1);
}
// Real railway allocation, both directions, depot production, offline settlement and replay.
{
  const g=make(); g.warehouse.stock={wood:10};
  g.expansion.built=['factory','sawmill'].map(project=>({project:project as never,at:now,by:['a'],names:['A']}));
  enableRailway(g,now);
  const {code,id}=await insert(g);
  await update(sql,code,x=>applyAll(x,[{op:'sendRailway',material:'wood',amount:4}],'a',now));
  await update(sql,code,x=>applyAll(x,[],'a',now+LEG_MS));
  await update(sql,code,x=>applyAll(x,[{op:'queueFactory',factory:'sawmill',recipe:'plank'}],'a',now+LEG_MS));
  await update(sql,code,x=>applyAll(x,[],'a',now+LEG_MS*5));
  await update(sql,code,x=>applyAll(x,[],'a',now+LEG_MS*5));
  await balanced(id);
}
// Freight accident is a permanent loss; full destinations pause instead of inventing losses.
{
  const t=now-3600_000;
  const route:FreightRoute={id:'mine',vehicle:'cargo-plane',from:'mine',to:'home',milliseconds:1000,distance:200,lighthouseManaged:true};
  // Select a deterministic storm-loss fixture using the actual trusted risk rule.
  let g=make();
  for(let seed=0;seed<100;seed++) {
    g=make(); g.createdAt=now+seed; g.freight.depots.mine={level:1,stock:{wood:30}};
    g.lighthouse.settledAt=t;
    g.lighthouse.navigation=[{from:t,to:now+60000,lit:true,power:1,weather:'thunder',station:'test',measured:new Date(t).toISOString()}];
    const probe=structuredClone(g); departFreight(probe,route,{wood:10},t); settleFreight(probe,now);
    if(probe.freight.voyages[0].accident) break;
  }
  const {code,id}=await insert(g);
  await update(sql,code,x=>{ departFreight(x,route,{wood:10},t); settleFreight(x,now); });
  await update(sql,code,x=>settleFreight(x,now)); await balanced(id);
  const [loss]=await sql`SELECT sum(amount)::int AS n FROM garden_economy_events WHERE garden_id=${id}::uuid AND kind='loss'`;
  assert.ok(loss.n>0);
}
// Late offline business times use the garden's persisted offset; opening/closing includes late facts.
{
  const {code,id}=await insert(make()); const at=Date.UTC(2026,9,15,23,30);
  await update(sql,code,g=>{g.petals+=5;ledger({id:'offline-old',at,kind:'create',resource:'petals',amount:5,from:'source:test',to:'shared:petals',actor:null,reason:'offline'});});
  const [d]=await sql`SELECT local_day::text,opening::int,closing::int FROM garden_economy_daily_report WHERE garden_id=${id}::uuid`;
  assert.deepEqual(d,{local_day:'2026-10-16',opening:30,closing:35}); await balanced(id);
  const later=at+86400_000;
  await update(sql,code,g=>{g.petals+=7;ledger({id:'offline-next',at:later,kind:'create',resource:'petals',amount:7,from:'source:test',to:'shared:petals',actor:null,reason:'offline'});});
  await update(sql,code,g=>{g.petals+=2;ledger({id:'offline-late',at,kind:'create',resource:'petals',amount:2,from:'source:test',to:'shared:petals',actor:null,reason:'offline'});});
  const filtered=await readLedger(sql,ledgerQuery(request(`garden=${id}&mode=daily&since=2026-10-16T22:00:00Z&until=2026-10-17T01:00:00Z`)));
  assert.equal(filtered.rows.length,1); assert.equal(Number(filtered.rows[0].opening),37); assert.equal(Number(filtered.rows[0].closing),44);
  // Same business fact is idempotent; payload collisions fail and roll back the garden version.
  await update(sql,code,()=>ledger({id:'offline-old',at,kind:'create',resource:'petals',amount:5,from:'source:test',to:'shared:petals',actor:null,reason:'offline'}));
  await assert.rejects(update(sql,code,()=>ledger({id:'offline-old',at,kind:'create',resource:'petals',amount:6,from:'source:test',to:'shared:petals',actor:null,reason:'offline'})));
  await balanced(id);
  // Archive verification is mandatory, cannot prune a recent bucket or a checksum mismatch.
  await assert.rejects(sql`SELECT garden_prune_economy(${id}::uuid,current_date)`);
  await execute(`UPDATE garden_economy_events SET recorded_at=now()-interval '40 days' WHERE garden_id=${literal(id)}::uuid;`);
  await assert.rejects(sql`SELECT garden_prune_economy(${id}::uuid,current_date-40)`);
  await execute(`INSERT INTO garden_economy_archives(garden_id,recorded_day,object_key,event_count,sha256,verified_at) SELECT ${literal(id)}::uuid,current_date-40,'test/archive',3,decode(repeat('00',32),'hex'),now();`);
  await assert.rejects(sql`SELECT garden_prune_economy(${id}::uuid,current_date-40)`);
  await execute(`SET timezone='UTC'; SET datestyle='ISO, YMD'; UPDATE garden_economy_archives SET sha256=(SELECT sha256(convert_to(string_agg(e.event_id || ':' || encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex'),E'\n' ORDER BY e.event_id COLLATE "C"),'UTF8')) FROM garden_economy_events e WHERE e.garden_id=${literal(id)}::uuid) WHERE garden_id=${literal(id)}::uuid;`);
  const [pruned]=await sql`SELECT garden_prune_economy(${id}::uuid,current_date-40)::int AS n`; assert.equal(pruned.n,3);
  const [again]=await sql`SELECT garden_prune_economy(${id}::uuid,current_date-40)::int AS n`; assert.equal(again.n,0);
  // Detail removal retains reports, balances and dedup receipts; replay cannot resurrect the row.
  await update(sql,code,()=>ledger({id:'offline-old',at,kind:'create',resource:'petals',amount:5,from:'source:test',to:'shared:petals',actor:null,reason:'offline'}));
  assert.equal((await sql`SELECT * FROM garden_economy_events WHERE garden_id=${id}::uuid`).length,0);
  assert.equal((await sql`SELECT * FROM garden_economy_daily WHERE garden_id=${id}::uuid`).length,2); await balanced(id);
}
assert.ok(accountBalances(make()).length);
console.log('ledger DB: atomic CAS, rollback, batches, replay, account reconciliation, admin queries, local days, archive gates passed');
