// Two small panels that give the warehouse's goods somewhere to go: the woodshop's workbench and the harbour orders.
import type { ManorContext } from './manor-ui';
import { addNeeds } from './needs';
import { isBuilt } from './expansion';
import { have, materialOf, type MaterialId } from './materials';
import { CRAFTS, craftMissing, knownCrafts } from './crafts';
import { TOWNS, canFill, harborOrdersOpen, type HarborOrder } from './harbor-orders';
import { decorThumb } from './scene/thumbs';

const HOUR = 3_600_000;
export function setupWorkbench(ctx: ManorContext & { decorate: () => void }) {
  const nameOf = (id: MaterialId) => materialOf(id)!;
  function benchHtml() {
    const g = ctx.garden(); if (!g) return '';
    const known = knownCrafts(g), more = CRAFTS.length - known.length;
    const rows = known.map(r => {
      const missing = craftMissing(g, r), owned = g.inventory[r.kind] ?? 0;
      const cost = (Object.entries(r.inputs) as [MaterialId, number][]).map(([id, n]) =>
        `<span class="cost${have(g.warehouse, id) < n ? ' short' : ''}">${nameOf(id).icon} ${nameOf(id).name} ${have(g.warehouse, id)}/${n}</span>`).join(' ');
      return `<div class="item craft-item"><img class="thumb" src="${decorThumb(r.kind)}" alt="${r.name}" loading="lazy"><div class="item-t"><b>${r.name}</b><small>${r.blurb}${owned ? ` · 已做好 ${owned} 个` : ''}</small><small class="craft-cost">${cost}</small></div>
        <button class="primary small" data-bench="craft:${r.kind}" ${missing.length ? 'disabled' : ''}>${missing.length ? '材料不够' : '做一个'}</button></div>`;
    }).join('');
    return `<h2>木工作坊</h2><p class="muted">把仓库里的材料做成小家具和摆件，做好后放进装饰仓库，可以自由摆放。</p>${rows}
      ${more > 0 ? `<p class="muted small-print">还有 ${more} 种手作，等你们找到新的材料再说。</p>` : ''}
      <div class="btns"><button class="pill" data-bench="place">去摆放</button></div>`;
  }
  const orderRow = (o: HarborOrder) => {
    const g = ctx.garden()!, m = nameOf(o.item), got = have(g.warehouse, o.item), ok = canFill(g, o);
    return `<article class="industry-recipe"><h4>${TOWNS[o.town]}想要 ${m.icon} ${m.name} ×${o.n}</h4>
      <p>谢礼 ✿ ${o.reward} · 主岛仓库有 ${got} 件${ok ? '' : ` · ${m.name}从哪来：${m.from}`}</p>
      <div class="btns"><button class="primary small gold" data-bench="fill:${o.id}" ${ok ? '' : 'disabled'}>${ok ? '交货' : `还差 ${o.n - got}`}</button>
      <button class="pill small" data-bench="swap:${o.id}">换一张</button></div></article>`;
  };
  function ordersHtml() {
    const g = ctx.garden(); if (!g || !harborOrdersOpen(g)) return '';
    const slots = g.harborOrders?.slots ?? [], t = ctx.now();
    return `<h3>港口订单</h3><p class="muted">附近的小镇会来订货，给的花瓣比仓库收购多一些。订单没有期限，不想做可以换一张。</p>
      ${slots.map(s => s.order ? orderRow(s.order) : `<p class="muted">下一张订单大约 ${Math.max(1, Math.ceil((s.readyAt - t) / HOUR))} 小时后到。</p>`).join('')}
      ${g.harborOrders?.done ? `<p class="muted small-print">已经交了 ${g.harborOrders.done} 单。</p>` : ''}`;
  }
  const showBench = () => ctx.openInfo(benchHtml), showOrders = () => {
    document.getElementById('newsModal')!.hidden = true;
    document.getElementById('shopModal')!.hidden = true;
    ctx.openInfo(ordersHtml);
  };
  let busy = false;
  document.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-bench]');
    if (!b || b.disabled || busy) return;
    const [verb, id] = b.dataset.bench!.split(':');
    if (verb === 'orders') return showOrders();
    if (verb === 'place') { ctx.hideInfo(); return ctx.decorate(); }
    busy = true;
    try {
      if (verb === 'craft') await ctx.act([{ op: 'craft', kind: id }], `${CRAFTS.find(c => c.kind === id)?.name}做好了，已放进装饰仓库`, ctx.sfx.tap);
      if (verb === 'fill') await ctx.act([{ op: 'fillHarborOrder', id }], '货送出去了，谢礼收好啦', ctx.sfx.coin);
      if (verb === 'swap') await ctx.act([{ op: 'swapHarborOrder', id }], '换了，过几个小时会有新的订单', ctx.sfx.tap);
    } finally { busy = false; }
  });
  addNeeds(() => {
    const g = ctx.garden(); if (!g) return [];
    const ready = harborOrdersOpen(g) ? (g.harborOrders?.slots ?? []).filter(s => s.order && canFill(g, s.order)).length : 0;
    return [
      ...(ready ? [{ id: 'harbor-orders', tone: 'gold' as const, priority: 34, text: `📦 ${ready} 张港口订单可以交货`, run: showOrders }]
        : harborOrdersOpen(g) ? [{ id: 'harbor-orders', tone: '' as const, priority: 9, text: '📦 看看港口订单', run: showOrders }] : []),
      ...(isBuilt(g, 'manor_woodshop') ? [{ id: 'workbench', tone: '' as const, priority: 7, text: '🪚 去木工台做点东西', run: showBench }] : []),
    ];
  });
  return { showBench, showOrders };
}
