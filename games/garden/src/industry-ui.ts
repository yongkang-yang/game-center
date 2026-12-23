import { TRAIN_SP, stockSP, DEPOT_SP } from './railway';
import type { ManorContext } from './manor-ui';
import { FACTORIES, FACTORY_STATION_NAME, QUEUE_CAP, factoryOf, factoryBuilt, factoryClosed, hasIndustry, ordersFor, readyOrders,
  orderFits, orderProgress, factoryVisible, factoryLevel, availableRecipes, advancedFactory, type FactoryId } from './industry';
import { have, materialOf, stockText, reservedSP, freeSP } from './materials';
import { harborMilestones } from './harbor-progress';
import { nanTianMenLevel } from './nantianmen';
import { hasResourceIsland } from './resource-island';
import { hasSnow } from './snow-island';
import type { Garden } from './sim';
import { harborOrdersOpen } from './harbor-orders';
import { addNeeds, type Need } from './needs';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const duration = (ms: number) => ms >= 3600_000 ? `${Math.ceil(ms / 3600_000)} 小时` : `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;

export function setupIndustry(ctx: ManorContext & { followTrain: () => void; collected: (factory: FactoryId, material: string) => void; openWarehouse: () => void }) {
  function factoryHtml(g: Garden, id: FactoryId) {
    const f = factoryOf(id)!, t = ctx.now(), queue = ordersFor(g, id);
    if (!factoryBuilt(g, id)) return `<h3>${f.name}</h3><p>${factoryClosed(id) ? '这间工坊暂时还不能开工。' : '先到小黑板的「建设」栏放奠基石，可以自己选择先建哪一间。'}</p>`;
    const cards = availableRecipes(g, id).map((r) => {
      const enough = Object.entries(r.inputs).every(([id, n]) => have(g.railway.enabled ? g.railway.depot : g.warehouse, id as never) >= n!);
      const railReady = f.id !== 'refinery' || g.railway.enabled;
      const can = railReady && (g.railway.enabled || enough) && queue.length < QUEUE_CAP;
      return `<div class="industry-recipe"><b>${materialOf(r.output)!.icon} ${r.name}</b><p>${stockText(r.inputs)} → ${materialOf(r.output)!.name} ×${r.amount} · ${duration(r.minutes * 60_000)}</p>
      <button class="primary small" data-industry="queue:${id}:${r.id}" ${can ? '' : 'disabled'}>${!railReady ? '先开启列车接货' : queue.length >= QUEUE_CAP ? '先等待成品运走' : !enough && g.railway.enabled ? '下单并自动备料' : !enough ? '先收集原料' : '加入队列'}</button></div>`;
    }).join('');
    const rows = queue.map((o) => {
      const ready = !o.awaitingInputs && o.readyAt <= t, waiting = o.startedAt > t, inTransit = (o.inputsArriveAt ?? 0) > t, fits = orderFits(g, o);
      const by = g.members.find((m) => m.id === o.by)?.nick ?? 'TA';
      return `<li class="industry-order"><div><b>${materialOf(o.output)!.icon} ${materialOf(o.output)!.name} ×${o.amount}</b><small>${esc(by)} 下单 · ${o.awaitingInputs ? '等原料到站' : ready ? '做好了' : inTransit ? '原料运输中' : waiting ? '输入缓冲·排队中' : '制作中'}</small></div>
      ${o.awaitingInputs ? '<span>自动备料中</span>' : ready && g.railway.enabled ? '<span>等待列车接货</span>' : ready ? `<button class="primary small gold" data-industry="collect:${id}:${o.id}" ${fits ? '' : 'disabled'}>${fits ? '运回主岛' : '主岛仓库已满'}</button>` : `<span>${duration(o.readyAt - t)} 后做好</span>`}
      <progress max="1" value="${orderProgress(o, t)}" aria-label="制作进度"></progress></li>`;
    }).join('');
    const history = g.log.filter((e) => e.kind === 'industry' && (e.what?.startsWith(`queue:${id}:`) || e.what?.startsWith(`collect:${id}:`) || e.what?.startsWith(`dispatch:${id}:`))).slice(-8).reverse().map((e) => {
      const [verb, , material, amount] = e.what!.split(':');
      const by = g.members.find((m) => m.id === e.by)?.nick ?? 'TA';
      return `<li>${esc(by)}${verb === 'queue' ? '下单制作' : verb === 'dispatch' ? '装车运送' : '收取了'} ${materialOf(material)?.name ?? ''} ×${amount}</li>`;
    }).join('');
    return `<h3>${f.name}<small>Lv${factoryLevel(g, id)} · 队列 ${queue.length}/${QUEUE_CAP}</small></h3>${id === 'refinery' && !g.railway.enabled ? '<p>原油已在工业港，开启列车接货后可下炼油订单。</p><button class="primary small" data-industry="rail-refinery">开启列车接货</button>' : ''}${advancedFactory(id) && factoryLevel(g, id) < 3 ? '<p>工坊升级可提高批量与速度，已排订单保持原样。</p><button class="pill small" data-industry="plan">查看工坊升级</button>' : ''}${cards}<h4>订单队列</h4>${rows ? `<ol class="industry-queue">${rows}</ol>` : '<p class="muted">工厂正在休息，想做的时候再来。</p>'}
      <p class="muted small-print">一次做一单，离线时也会继续。${g.railway.enabled ? '原料不足时自动按订单备料，实际到站才开始制作；成品由列车送回。满仓时留在工厂，材料不会丢失。' : '原料由主岛装车送来，成品留在输出缓冲，装车后约 1 分钟运抵主岛；满仓就安全等候。'}</p>${history ? `<h4>最近的生产记录</h4><ul class="industry-history">${history}</ul>` : ''}`;
  }
  function railwayHtml(g: Garden) {
    const r=g.railway,t=r.trip,enabled=r.enabled;
    const gateLevel = nanTianMenLevel(g);
    const gateHint = gateLevel === 3 ? '已达到最高等级。'
      : gateLevel === 1 && hasResourceIsland(g) ? '海滩飞行帆船首次载货到港并卸货后，自动升至 Lv2。'
      : gateLevel === 2 && hasSnow(g) ? '冰雪岛缆车首次载货到港并卸货后，自动升至 Lv3。'
      : '随着港区运输的发展自动升级。';
    const status=t?`${t.from==='home'?'前往工业港':'返回主岛'} · ${Object.keys(t.cargo).length?stockText(t.cargo):'空车调位'} · ${t.arrivesAt<=ctx.now()?'到站待卸货，目的地空间不足':`${duration(t.arrivesAt-ctx.now())} 后到站`}`:r.at==='home'?'南天门候车':`${FACTORY_STATION_NAME}候车`;
    return `<h3>云间小火车 <small>Lv${r.level} · ${TRAIN_SP[r.level-1]} SP / 趟</small></h3>
      <p>${enabled?status:'车站准备好了。开启后，按订单和安全库存自动备料，成品和建设需要的原料自动运回。'}</p>
      <p><b>南天门 Lv${gateLevel} / 3</b> · ${gateHint}</p>
      <div class="btns"><button class="pill" data-industry="ride">跟着火车</button><button class="pill" data-industry="visit">去工厂岛</button></div>
      ${!enabled?'<button class="primary" data-industry="rail-enable">开启铁路运输</button>':`
      <p>工业港货场：${stockText(r.depot.stock)||'空'}<br>主岛待运：${stockText(r.outgoing)||'空'}<br>货场占用 ${stockSP(r.depot.stock)} + 预留 ${reservedSP(r.depot)} / ${DEPOT_SP} SP</p>
      <h4>自动备料</h4><p class="muted">按实际订单补足原料，先留下当前建设需要的材料。成品和建设所需原料自动运回；每段约 30 分钟，离线继续。</p>
      <p>安全库存：${stockText(r.safetyStock??{})||'未设置（只按订单运料）'}</p>
      <div class="btns">${(['wood','stone','sand'] as const).filter(id=>id!=='sand'||have(g.warehouse,id)>0||have(r.depot,id)>0).map(id=>`<button class="pill" data-industry="rail-safety:${id}:${r.safetyStock?.[id]?0:8}">${materialOf(id)!.name}目标：${r.safetyStock?.[id]??0} → ${r.safetyStock?.[id]?0:8}</button>`).join('')}</div>
      <p>${t?'在途货物到站后才可使用':FACTORIES.some(f=>readyOrders(g,f.id,ctx.now()).some(o=>stockSP({[o.output]:o.amount})>freeSP(g.warehouse)))?'主岛仓库空间不足，成品在工业港安全等候':(stockSP(r.outgoing)>0&&freeSP(r.depot)===0)?'工业港货场拥堵，原料在站台安全等候':Object.values(g.industry.queues).flat().some(o=>o.awaitingInputs)?'订单等待原料；货场或主岛可用库存不足':'有货且目的地有空位时自动发车'}</p>
      ${r.level<3?`<button class="primary small" data-industry="rail-upgrade">增加货运模块 · ${r.level*80} 花瓣 → ${TRAIN_SP[Math.min(2,r.level)]} SP</button>`:'<p>货运模块已齐备</p>'}`}
      <p class="muted small-print">每条线一列车。仓库满了就等一等，不扣材料。</p>`;
  }
  function openPanel(render: () => string) {
    // Construction now lives in the notice center; close its overlay before opening a side panel.
    document.getElementById('newsModal')!.hidden = true;
    ctx.openInfo(render);
  }
  const showRailway=()=>openPanel(()=>ctx.garden()?railwayHtml(ctx.garden()!):'');
  const showFactory = (id: FactoryId) => openPanel(() => { const g = ctx.garden(); return g ? factoryHtml(g, id) : ''; });
  /** `inPlan`: shown under the construction page itself, so unbuilt workshops point up the page, not to it. */
  const shopHtml = (inPlan = false) => {
    const g = ctx.garden(); if (!g || !hasIndustry(g)) return '';
    return `<h3 class="sec">工厂岛</h3><p>港区进度：${harborMilestones(g).filter((m, i, all) => m.done || i === all.findIndex(x => !x.done)).map(m => `${m.done ? "✓" : "下一步"} ${m.name}`).join(" · ")}</p><p class="muted">每间一次做一单，最多排 ${QUEUE_CAP} 单。先建哪间由你们选。</p>
      <div class="btns"><button class="pill" data-industry="railway">查看${FACTORY_STATION_NAME}</button><button class="pill" data-industry="visit">去工厂岛</button>${harborOrdersOpen(g) ? '<button class="pill" data-bench="orders">港口订单</button>' : ''}</div>
      ${FACTORIES.filter(f => factoryVisible(g, f.id)).map((f) => `<div class="item"><div class="item-t"><b>${f.name}</b><small>${factoryBuilt(g, f.id) ? `Lv${factoryLevel(g, f.id)} · ${readyOrders(g, f.id, ctx.now()).length} 单可收 · 队列 ${ordersFor(g, f.id).length}/${QUEUE_CAP}` : factoryClosed(f.id) ? '暂时还不能开工' : inPlan ? '在上面的建设列表里开工' : '到小黑板的「建设」栏建造'}</small></div>
        ${factoryBuilt(g, f.id) ? `<button class="primary small" data-industry="factory:${f.id}">查看订单</button>` : ''}</div>`).join('')}`;
  };
  async function collect(id: FactoryId, orderId: string) {
    const o = ctx.garden() && ordersFor(ctx.garden()!, id).find((o) => o.id === orderId);
    if (await ctx.act([{ op: 'dispatchFactory', factory: id, id: orderId }], '成品已装车，约 1 分钟后卸货入库', ctx.sfx.harvest)) {
      if (o) ctx.collected(id, o.output);
    }
  }
  async function onPick(id: string) {
    const [kind, a, b] = id.split(':');
    if (kind === 'railway') { document.getElementById('shopModal')!.hidden=true; showRailway(); }
    else if (kind === 'ride') {ctx.hideInfo();ctx.followTrain();}
    else if (kind === 'rail-refinery') { if(await ctx.act([{op:'enableRailway'}], '列车会来接精炼燃油',ctx.sfx.tap))showFactory('refinery'); }
    else if (kind === 'rail-enable') {if(await ctx.act([{op:'enableRailway'}], '铁路运输开始了',ctx.sfx.tap))showRailway();}
    else if (kind === 'rail-safety') {if(await ctx.act([{op:'setRailwaySafetyStock',material:a,amount:Number(b)}], '安全库存目标已更新',ctx.sfx.tap))showRailway();}
    else if (kind === 'rail-send') {if(await ctx.act([{op:'sendRailway',material:a,amount:Number(b)}], '原料在站台等车了',ctx.sfx.tap))showRailway();}
    else if (kind === 'rail-upgrade') {if(await ctx.act([{op:'upgradeRailway'}], '货运模块增加了',ctx.sfx.tap))showRailway();}
    else if (kind === 'workshops') openPanel(() => shopHtml());
    else if (kind === 'factory' && factoryOf(a)) { document.getElementById('shopModal')!.hidden = true; showFactory(a as FactoryId); }
    else if (kind === 'collect') await collect(a as FactoryId, b);
    else if (kind === 'visit') { ctx.hideInfo(); document.getElementById('shopModal')!.hidden = true; ctx.flyToIsland('factory'); }
    else if (kind === 'queue') {
      // Railway on: orders use the factory station's raw materials (BD-217). Otherwise a 1-minute supply run.
      if (ctx.garden()?.railway?.enabled) await ctx.act([{ op: 'queueFactory', factory: a, recipe: b }], '订单已加入，原料到齐后自动制作', ctx.sfx.tap);
      else await ctx.act([{ op: 'supplyFactory', factory: a, recipe: b }], '原料已装车，抵达工厂后按队列制作', ctx.sfx.tap);
    }
    else if (kind === 'warehouse') ctx.openWarehouse();
    else if (kind === 'plan') ctx.openConstruction();
  }
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-industry]');
    if (b && !b.disabled) void onPick(b.dataset.industry!);
  });
  addNeeds(() => {
    const g = ctx.garden(); if (!g || !hasIndustry(g)) return [];
    const out: Need[] = [];
    for (const f of FACTORIES) {
      const ready = readyOrders(g, f.id, ctx.now());
      if (ready.length && !g.railway.enabled) out.push({ id: `factory-${f.id}`, tone: ready.some((o) => orderFits(g, o)) ? 'gold' : '', priority: 49,
        text: `🏭 ${f.name}有 ${ready.length} 单做好了`, run: () => showFactory(f.id) });
    }
    out.push({id:'railway',tone:'',priority:12,text:'🚂 查看小火车',run:showRailway});
    if (g.expansion.built.some(b => b.project === 'factory_2')) out.push({ id: 'workshops', tone: '', priority: 13, text: '🏭 查看港内工坊', run: () => openPanel(() => shopHtml()) });
    out.push({ id: 'industry', tone: '', priority: 10, text: '🏭 去工厂岛', run: () => ctx.flyToIsland('factory') });
    return out;
  });
  return { onPick, shopHtml };
}
