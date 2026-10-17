import type { ManorContext } from './manor-ui';
import { FACTORIES, QUEUE_CAP, factoryOf, factoryBuilt, factoryClosed, hasIndustry, ordersFor, readyOrders,
  orderFits, orderProgress, type FactoryId } from './industry';
import { have, materialOf, stockText } from './materials';
import type { Garden } from './sim';
import { addNeeds, type Need } from './needs';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const duration = (ms: number) => ms >= 3600_000 ? `${Math.ceil(ms / 3600_000)} 小时` : `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;

export function setupIndustry(ctx: ManorContext & { collected: (factory: FactoryId, material: string) => void; openWarehouse: () => void }) {
  function factoryHtml(g: Garden, id: FactoryId) {
    const f = factoryOf(id)!, t = ctx.now(), queue = ordersFor(g, id);
    if (!factoryBuilt(g, id)) return `<h3>${f.name}</h3><p>${factoryClosed(id) ? '这间工坊暂时还不能开工。' : '先到扩建计划板放奠基石，可以自己选择先建哪一间。'}</p>`;
    const cards = f.recipes.map((r) => {
      const enough = Object.entries(r.inputs).every(([id, n]) => have(g.warehouse, id as never) >= n!);
      const can = enough && queue.length < QUEUE_CAP;
      return `<div class="industry-recipe"><b>${materialOf(r.output)!.icon} ${r.name}</b><p>${stockText(r.inputs)} → ${materialOf(r.output)!.name} ×${r.amount} · ${duration(r.minutes * 60_000)}</p>
      <button class="primary small" data-industry="queue:${id}:${r.id}" ${can ? '' : 'disabled'}>${!enough ? '先收集原料' : queue.length >= QUEUE_CAP ? '先收取成品' : '加入队列'}</button></div>`;
    }).join('');
    const rows = queue.map((o) => {
      const ready = o.readyAt <= t, waiting = o.startedAt > t, inTransit = (o.inputsArriveAt ?? 0) > t, fits = orderFits(g, o);
      const by = g.members.find((m) => m.id === o.by)?.nick ?? 'TA';
      return `<li class="industry-order"><div><b>${materialOf(o.output)!.icon} ${materialOf(o.output)!.name} ×${o.amount}</b><small>${esc(by)} 下单 · ${ready ? '做好了' : inTransit ? '原料运输中' : waiting ? '输入缓冲·排队中' : '制作中'}</small></div>
      ${ready ? `<button class="primary small gold" data-industry="collect:${id}:${o.id}" ${fits ? '' : 'disabled'}>${fits ? '运回主岛' : '主岛仓库已满'}</button>` : `<span>${duration(o.readyAt - t)} 后做好</span>`}
      <progress max="1" value="${orderProgress(o, t)}" aria-label="制作进度"></progress></li>`;
    }).join('');
    const history = g.log.filter((e) => e.kind === 'industry' && (e.what?.startsWith(`queue:${id}:`) || e.what?.startsWith(`collect:${id}:`) || e.what?.startsWith(`dispatch:${id}:`))).slice(-8).reverse().map((e) => {
      const [verb, , material, amount] = e.what!.split(':');
      const by = g.members.find((m) => m.id === e.by)?.nick ?? 'TA';
      return `<li>${esc(by)}${verb === 'queue' ? '下单制作' : verb === 'dispatch' ? '装车运送' : '收取了'} ${materialOf(material)?.name ?? ''} ×${amount}</li>`;
    }).join('');
    return `<h3>${f.name}<small>队列 ${queue.length}/${QUEUE_CAP}</small></h3>${cards}<h4>订单队列</h4>${rows ? `<ol class="industry-queue">${rows}</ol>` : '<p class="muted">工厂正在休息，想做的时候再来。</p>'}
      <p class="muted small-print">原料由主岛装车送来，抵达后一次做一单，离线也会继续。成品留在输出缓冲，装车后约 1 分钟运抵主岛；满仓就安全等候。</p>${history ? `<h4>最近的生产记录</h4><ul class="industry-history">${history}</ul>` : ''}`;
  }
  const showFactory = (id: FactoryId) => ctx.openInfo(() => { const g = ctx.garden(); return g ? factoryHtml(g, id) : ''; });
  const shopHtml = () => {
    const g = ctx.garden(); if (!g || !hasIndustry(g)) return '';
    return `<h3 class="sec">工厂岛</h3><p class="muted">每间一次做一单，最多排 ${QUEUE_CAP} 单。先建哪间由你们选。</p>
      <div class="btns"><button class="pill" data-industry="visit">去工厂岛</button></div>
      ${FACTORIES.map((f) => `<div class="item"><div class="item-t"><b>${f.name}</b><small>${factoryBuilt(g, f.id) ? `${readyOrders(g, f.id, ctx.now()).length} 单可收 · 队列 ${ordersFor(g, f.id).length}/${QUEUE_CAP}` : factoryClosed(f.id) ? '暂时还不能开工' : '到扩建计划板建造'}</small></div>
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
    if (kind === 'factory' && factoryOf(a)) { document.getElementById('shopModal')!.hidden = true; showFactory(a as FactoryId); }
    else if (kind === 'collect') await collect(a as FactoryId, b);
    else if (kind === 'visit') { ctx.hideInfo(); document.getElementById('shopModal')!.hidden = true; ctx.flyToIsland('factory'); }
    else if (kind === 'queue') await ctx.act([{ op: 'supplyFactory', factory: a, recipe: b }], '原料已装车，抵达工厂后按队列制作', ctx.sfx.tap);
    else if (kind === 'warehouse') ctx.openWarehouse();
    else if (kind === 'plan') ctx.openShop('land');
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
      if (ready.length) out.push({ id: `factory-${f.id}`, tone: ready.some((o) => orderFits(g, o)) ? 'gold' : '', priority: 49,
        text: `🏭 ${f.name}有 ${ready.length} 单做好了`, run: () => showFactory(f.id) });
    }
    out.push({ id: 'industry', tone: '', priority: 10, text: '🏭 去工厂岛', run: () => ctx.flyToIsland('factory') });
    return out;
  });
  return { onPick, shopHtml };
}
