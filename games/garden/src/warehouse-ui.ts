import { PLATFORM_IDS, platformLevel, platformDepot } from './harbor';
import { PLATFORM_NAMES, PLATFORM_RATE } from './harbor-projects';
import type { Garden, Action, DecorKind, TreeKind } from './sim';
import { DECOR, TREES, saplingName } from './sim';
import { MATERIALS, have, materialOf, SP, capacity, usedSP, reservedSP, freeSP, type MaterialId, type MaterialInfo } from './materials';
import { materialDetails, factoryAllocation, UPGRADE_COSTS } from './warehouse';
import { FACTORIES, ordersFor } from './industry';
import { SELL_PRICE } from './market';
import { decorThumb, treeThumb, img } from './scene/thumbs';
import { isIncoming } from './warehouse-capacity';
import { addNeeds } from './needs';
import { intoWarehouse } from './lighthouse-freight';
import { hasPortAccess, PORT_ANCHOR, MOORING_SP, VOLCANO_LINE } from './volcano-island';
import { EMERGENCY_CATALOG, PURCHASE_MAX } from './emergency-purchase';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const tabs = ['原料', '加工品', '农场', '装饰', '收藏', '工业港货场'];
const farm = new Set(['milk', 'egg', 'fertilizer']);
const tabForMaterial = (m: MaterialInfo) => farm.has(m.id) ? 2 : m.tier === 1 ? 0 : 1;
const date = (t: number) => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const amountLabel = (id: string) => id === 'petals' ? '花瓣' : materialOf(id)?.name ?? id;
export function setupWarehouse(ctx: {
  garden: () => Garden | null; me: () => string; now: () => number;
  act: (a: Action[], ok?: string) => Promise<boolean>;
  place: (kind: DecorKind | `tree:${TreeKind}`) => void;
  openShop: () => void; openPlan: () => void; openPort: () => void; openRefinery: () => void; openWorkshops: () => void;
}) {
  const modal = document.getElementById('warehouseModal')!, body = document.getElementById('warehouseBody')!;
  const button = document.getElementById('btnWarehouse')!;
  let tab = 0, selected = '', upgrading = false, pending = false, purchaseQuantity = 1, saleQuantity = 1;
  const visible = (m: typeof MATERIALS[number], g: Garden) => !m.soon || have(g.warehouse, m.id) > 0 || g.warehouse.central?.deliveries.some((d) => d.stock[m.id]) || FACTORIES.some((f) => ordersFor(g, f.id).some((o) => o.output === m.id));
  function specialHtml(g: Garden, id: string) {
    const c = g.warehouse.central!, it = c.items[id], n = c.special[id] ?? 0;
    if (!it) return '';
    const transit = c.deliveries.filter((d) => (d.stock[id] ?? 0) > 0);
    return `<article class="warehouse-decor"><span class="warehouse-icon">${esc(it.icon)}</span><b>${esc(it.name)} ×${n}</b><small>共享库存</small><p>来源：${it.sources.map(esc).join('、')}</p><p>去向 / 用途：${it.uses.filter((u) => u.knowledge <= (c.knowledge[ctx.me()] ?? 0)).map((u) => esc(u.text)).join('、') || '用途尚未明晰'}</p>${transit.map((d) => `<p class="warehouse-route">${esc(d.route)} · ×${d.stock[id]}<br>预计 ${date(d.arrivesAt)} 到达 · 卸货前不计入持有</p>`).join('')}${c.history.filter((e) => e.item === id).slice(-4).reverse().map((e) => `<small>${date(e.at)} ${esc(e.reason)} ${e.amount > 0 ? '+' : ''}${e.amount}</small>`).join('')}</article>`;
  }
  function bagHtml(g: Garden, materials: boolean) {
    const w = g.warehouse, c = w.central!, bag = c.bags[ctx.me()];
    if (!bag) return '';
    const room = freeSP(w);
    const rows = Object.entries(materials ? bag.stock : bag.special).map(([id, n]) => {
      if (n <= 0) return '';
      const material = materials ? materialOf(id) : undefined;
      if (materials && (!material || tabForMaterial(material) !== tab)) return '';
      const fits = !material || SP[material.id] <= room;
      const note = bag.returned && !fits ? '材料仓库空间不足' : '个人持有 · 尚未共享';
      const name = material?.name ?? c.items[id]?.name ?? id;
      return `<div class="warehouse-output"><span>${esc(name)} ×${n}<small>${note}</small></span><button class="pill small" data-wh-deposit="${esc(id)}" ${bag.returned && fits ? '' : 'disabled'}>${materials ? '材料入库 1 个' : '共享入库 1 个'}</button></div>`;
    }).join('');
    return rows ? `<section><h3>我的远征行囊 · ${bag.returned ? '已安全返乡' : '远征中'}</h3>${rows}</section>` : '';
  }
  function render() {
    const g = ctx.garden(); if (!g || modal.hidden) return;
    if (tab === 5 && !hasPortAccess(g)) tab = 0;
    const materialTab = tab < 3, portTab = tab === 5;
    const w = g.warehouse, c = w.central!, t = ctx.now();
    const specialIds = Object.keys(c.items).filter((id) => (c.special[id] ?? 0) > 0 || c.deliveries.some((d) => (d.stock[id] ?? 0) > 0));
    const next = w.level + 1, cost = UPGRADE_COSTS[next];
    const displayed = portTab ? g.railway.depot : w;
    const full = Math.min(1, (usedSP(displayed) + reservedSP(displayed)) / capacity(displayed));
    const header = `<div class="wh-sticky"><header class="panel-head"><div><small class="panel-eyebrow">${portTab ? '工业港 · 独立暂存' : '主岛 · 两个人共享'}</small><h2 id="warehouseTitle">${portTab ? '工业港货场' : `仓库 <small>Lv${w.level}</small>`}</h2></div>
        ${materialTab || portTab ? `<button class="pill small" data-wh-upgrade aria-pressed="${upgrading}" ${cost && materialTab ? '' : 'disabled'}>${portTab ? '独立仓储' : cost ? '扩容' : '已满级'}</button>` : ''}</header>
      ${materialTab || portTab ? `<div class="wh-cap${full > .9 ? ' tight' : ''}"><span class="wh-meter" role="img" aria-label="材料仓储容量 ${usedSP(displayed)} / ${capacity(displayed)} SP"><i style="width:${Math.round(full * 100)}%"></i></span><span>材料 <b>${usedSP(displayed)}</b> / ${capacity(displayed)} SP · 可用 ${freeSP(displayed)}${reservedSP(displayed) ? ` · 在途预留 ${reservedSP(displayed)}` : ''}</span></div>
      ${usedSP(displayed) > capacity(displayed) ? '<p class="warehouse-notice">原有材料已完整保留。可以出售余料、用于建设，或预交扩容材料。</p>' : ''}` : ''}
      ${materialTab && freeSP(w) < 10 && have(w, 'stone') > 0 ? '<button class="pill small" data-wh-quick-sell="stone">出售多余的石头</button>' : ''}
      <nav class="seg panel-tabs" aria-label="仓库分类">${tabs.map((name, i) => i === 5 && !hasPortAccess(g) ? '' : `<button class="${tab === i ? 'on' : ''}" data-wh-tab="${i}" aria-pressed="${tab === i}">${name}</button>`).join('')}</nav></div>`;
    let content = '';
    if (portTab) {
      const depot = g.railway.depot, anchor = g.freight.depots[PORT_ANCHOR], level = g.volcanoIsland.facilities.anchor.level;
      const incoming = g.freight.voyages.filter(v => v.route.id === VOLCANO_LINE && Object.values(v.cargo).some(n => n! > 0));
      content = `<h3>工业港货场</h3><button class="pill" data-wh-workshops>查看港内工坊</button><p>工厂输入 ${usedSP(depot)} / ${capacity(depot)} SP · 可用 ${freeSP(depot)} · 在途预留 ${reservedSP(depot)}。与主岛容量独立。</p>
        <div class="warehouse-grid">${MATERIALS.filter(m => have(depot, m.id) > 0).map(m => `<article class="warehouse-item"><span class="warehouse-icon">${m.icon}</span><b>${m.name}</b><strong>×${have(depot, m.id)}</strong></article>`).join('') || '<p>输入区暂时没有材料。</p>'}</div>
        <h4>飞艇锚台 ${level ? `V${level}` : '待建'}</h4><p>${anchor ? `${usedSP(anchor)} / ${MOORING_SP[level - 1]} SP · 在途预留 ${reservedSP(anchor)}` : '先到建设栏建造锚台'}</p>
        ${anchor ? `<p>${MATERIALS.filter(m => have(anchor, m.id) > 0).map(m => `${m.icon}${m.name} ×${have(anchor, m.id)}`).join(' · ') || '暂存区空着'}</p>` : ''}
        ${incoming.map(v => `<p>${esc(v.id)} · 预计 ${date(v.arrivesAt)} 到锚台；卸货并完成装卸后才能用于工厂。</p>`).join('')}
        <p>原油留在港内供炼油；成品优先由火车回主岛，矿料随后返仓。满仓时安全等候。</p>
        <div class="btns"><button class="pill" data-wh-port-tools>查看锚台与飞艇</button>${g.expansion.built.some(b => b.project === 'refinery') ? '<button class="pill" data-wh-refinery>炼油订单</button>' : ''}</div>`;
      content += PLATFORM_IDS.filter(id => platformLevel(g, id)).map(id => {
        const n = platformLevel(g, id), w = g.freight.depots[platformDepot(id)];
        return `<article><h4>${PLATFORM_NAMES[id]} Lv${n}</h4><p>${w ? usedSP(w) : 0} / ${w ? capacity(w) : 0} SP · ${PLATFORM_RATE[n - 1]} SP/小时 · 载具运量独立</p><p>${w ? Object.entries(w.stock).map(([item, amount]) => `${materialOf(item)?.name ?? ''} ×${amount}`).join('、') || '暂无暂存货物' : '等待启用'}</p></article>`;
      }).join('');
    } else if (materialTab) {
      const materials = MATERIALS.filter((m) => tabForMaterial(m) === tab && visible(m, g));
      if (!materials.some((m) => m.id === selected)) { selected = materials[0]?.id ?? ''; saleQuantity = 1; }
      const cards = materials.map((m) => `<button class="warehouse-item ${selected === m.id ? 'on' : ''}${have(w, m.id) ? '' : ' empty'}" data-wh-item="${m.id}" aria-pressed="${selected === m.id}"><span class="warehouse-icon" aria-hidden="true">${m.icon}</span><b>${m.name}</b><strong>×${have(w, m.id)}</strong></button>`).join('');
      const m = materialOf(selected);
      let detail = '';
      if (m) {
        const info = materialDetails(m.id), history = c.history.filter((e) => e.item === m.id).slice(-8).reverse();
        const transit = c.deliveries.filter((d) => (d.stock[m.id] ?? 0) > 0);
        const outputs = FACTORIES.flatMap((f) => ordersFor(g, f.id).filter((o) => o.output === m.id).map((o) => ({ f, o })));
        const flights = g.freight.voyages.filter((v) => (v.legacyWarehouse || intoWarehouse(v.route.to)) && (v.cargo[m.id] ?? 0) > 0);
        const price = EMERGENCY_CATALOG[m.id as keyof typeof EMERGENCY_CATALOG];
        const salePrice = SELL_PRICE[m.id], held = have(w, m.id);
        const saleOptions = [...new Set([1, 5, 10, 20, held])].filter(n => n <= held);
        const sellCount = held && saleOptions.includes(saleQuantity) ? saleQuantity : 1;
        saleQuantity = sellCount;
        const sale = salePrice && held ? `<section class="wh-sale" aria-label="出售${m.name}">
          <label>出售数量 <select data-wh-sell-quantity aria-label="出售数量">${saleOptions.map(n => `<option value="${n}" ${n === sellCount ? 'selected' : ''}>${n} 件</option>`).join('')}</select></label>
          <button class="pill small" data-wh-sell="${m.id}">确认出售 ${sellCount} 件</button>
          <small>每件 ✿${salePrice} · 获得 ✿${salePrice * sellCount} · 腾出 ${SP[m.id] * sellCount} SP</small></section>` : '';
        const inbound = transit.filter(isIncoming).reduce((n, d) => n + (d.stock[m.id] ?? 0), 0) + flights.reduce((n, v) => n + (v.cargo[m.id] ?? 0), 0), outbound = transit.filter((d) => !isIncoming(d)).reduce((n, d) => n + (d.stock[m.id] ?? 0), 0);
        detail = `<section class="warehouse-detail"><div class="wh-detail-head"><span class="warehouse-icon" aria-hidden="true">${m.icon}</span><div><h3>${m.name}</h3><small>持有 ${held} · ${SP[m.id]} SP / 个${inbound || outbound ? ` · 在途 ${inbound + outbound}` : ''}</small></div></div>
          ${sale}
          <dl><dt>来源</dt><dd>${info.sources.map(esc).join('；')}</dd><dt>用途</dt><dd>${info.uses.map(esc).join('、')}</dd></dl>
          ${transit.map((d) => `<p class="warehouse-route">🚃 ${esc(d.route)} · ×${d.stock[m.id]}<br><small>预计 ${date(d.arrivesAt)} 到达 · ${Math.max(0, Math.ceil((d.arrivesAt - t) / 1000))} 秒</small></p>`).join('')}
          ${flights.map((v) => `<p class="warehouse-route">⛵ 资源岛 → 工业港码头 → 中央仓库 · ×${v.cargo[m.id]}<br><small>预计 ${date(v.arrivesAt)} 到港，卸货后才入库</small></p>`).join('')}
          ${price ? `<section class="warehouse-output"><div><b>高价应急采购</b><p>每件 ✿${price}，少量应急补充。采购不解锁岛屿或航路。</p><label>数量 <select data-wh-purchase-quantity aria-label="采购数量">${Array.from({ length: PURCHASE_MAX }, (_, i) => `<option value="${i + 1}" ${purchaseQuantity === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label><p>合计 ✿${price * purchaseQuantity} · 占 ${SP[m.id] * purchaseQuantity} SP</p><button class="pill small" data-wh-purchase="${m.id}" ${g.petals < price * purchaseQuantity || freeSP(w) < SP[m.id] * purchaseQuantity ? 'disabled' : ''}>确认采购 ${purchaseQuantity} 件</button></div></section>` : ''}
          ${outputs.map(({ f, o }) => `<div class="warehouse-output"><span>${esc(f.name)} · ×${o.amount}<small>${o.awaitingInputs ? '等待原料到站' : o.readyAt <= t ? g.railway.enabled ? '等待列车接货' : '等待装车' : `预计 ${date(o.readyAt)} 完成`}</small></span>${g.railway.enabled ? '' : `<button class="pill small" data-wh-ship="${f.id}:${o.id}" ${!o.awaitingInputs && o.readyAt <= t && freeSP(w) >= o.amount * SP[o.output] ? '' : 'disabled'}>运回主岛</button>`}</div>`).join('')}
          <details class="wh-more"><summary>生产与运输</summary><dl><dt>生产地</dt><dd>${esc(info.production)}</dd>
            <dt>工厂已分配</dt><dd>${factoryAllocation(g, m.id, t)}（已扣除，含在途原料、输入缓冲及制作中）</dd><dt>在途</dt><dd>入库 ${inbound} · 出库 ${outbound}（均不在当前持有内）</dd></dl></details>
          <details class="wh-more"><summary>最近记录${history.length ? ` · ${history.length}` : ''}</summary>${history.length ? `<ul class="warehouse-history">${history.map((e) => `<li><span>${esc(e.reason)} <b>${e.amount > 0 ? '+' : ''}${e.amount || '—'}</b></span><small>${date(e.at)} · ${esc(g.members.find((member) => member.id === e.by)?.nick ?? '花园成员')}${e.route ? ` · ${esc(e.route)}` : ''}</small></li>`).join('')}</ul>` : '<p class="muted">暂无记录。旧库存已保留，新的变动会从这里开始记录。</p>'}</details>
          <button class="link-btn" data-wh-plan>查看扩建与材料需求 →</button></section>`;
      }
      content = `${bagHtml(g, true)}<div class="warehouse-grid">${cards || '<p class="muted">这里暂时没有物品。</p>'}</div>${detail}${specialIds.filter((id) => c.items[id].kind !== 'collection' && c.items[id].category === (tab === 0 ? 'raw' : tab === 1 ? 'processed' : 'farm')).map((id) => specialHtml(g, id)).join('')}`;
    } else if (tab === 3) {
      content = '<p class="muted">装饰与树苗不占仓库容量。摆放时可旋转，点场景中的装饰可收回。</p><div class="warehouse-decor-grid">';
      content += DECOR.filter((d) => (g.inventory[d.kind] ?? 0) + g.decor.filter((x) => x.kind === d.kind).length > 0)
        .sort((a, b) => Number((g.inventory[b.kind] ?? 0) > 0) - Number((g.inventory[a.kind] ?? 0) > 0)).map((d) => {
        const placed = g.decor.filter((x) => x.kind === d.kind), n = g.inventory[d.kind] ?? 0;
        return `<article class="warehouse-decor">${img(decorThumb(d.kind), d.name)}<b>${d.name}</b><small>可摆放 ${n} · 已摆放 ${placed.length}</small><p>${esc(d.blurb)}</p><small>来源：${d.questOnly ? '已领取的探索奖励' : d.craftOnly ? '木工作坊手作' : '小店、每日小惊喜'} · 用途：花园摆放</small><div class="btns"><button class="pill small" data-wh-place="${d.kind}" ${n ? '' : 'disabled'}>摆放 / 旋转</button>${placed.map((x) => `<button class="pill small" data-wh-pickup="${esc(x.id)}">收回一件</button>`).join('')}</div></article>`;
      }).join('');
      content += TREES.filter((tree) => (g.saplings[tree.kind] ?? 0) > 0).map((tree) => `<article class="warehouse-decor">${img(treeThumb(tree.kind, 0), tree.name)}<b>${saplingName(tree.kind)}</b><small>可种植 ${g.saplings[tree.kind]} · 已种植 ${g.trees.filter((x) => x.kind === tree.kind).length}</small><button class="pill small" data-wh-place="tree:${tree.kind}">种在花园</button></article>`).join('');
      content += '</div><button class="pill" data-wh-shop>去小店挑装饰</button>';
    } else {
      const grants = (g.mysteries?.grants ?? []).filter((x) => x.scope === 'shared' || x.ownerMemberId === ctx.me());
      content = '<p class="muted">收藏不占仓库容量。个人物品仅自己可见，安全返乡后由你选择是否共享入库。</p><div class="warehouse-decor-grid">';
      const collection = specialIds.filter((id) => !c.items[id].category || c.items[id].category === 'special' || c.items[id].kind === 'collection');
      content += collection.map((id) => specialHtml(g, id)).join('');
      // BD-281: only items in this member's server-filtered catalogue are known on the client.
      const known = (id: string) => g.mysteries?.catalog?.find((it) => it.id === id);
      content += grants.filter((x) => { const it = known(x.itemId); return it && it.category !== 'decor'; }).map((x) => {
        const it = known(x.itemId)!;
        return `<article class="warehouse-decor"><img src="${import.meta.env.BASE_URL}${it.icon}" alt="${it.name}" width="64" height="64"><b>${it.name} ×1</b><small>${x.scope === 'shared' ? '两人共享' : '个人收藏'}</small><p>${it.description}</p><small>来源：已完成的探索 · 去向：永久收藏<br>获得于 ${date(x.claimedAt)}</small></article>`;
      }).join('');
      const bag = bagHtml(g, false);
      content += '</div>' + bag;
      if (!grants.length && !collection.length && !bag) content += '<p class="warehouse-empty">慢慢收集，留住每一份小纪念。</p>';
    }
    const upgrade = materialTab && upgrading && cost ? `<section class="warehouse-upgrade"><h3>扩容至 Lv${next} · ${[100, 200, 400][next - 1]} SP</h3><p>可以分批预交，交出的材料不再占 SP。交齐后点升级即可扩容。</p>${Object.entries(cost).map(([id, n]) => {
      const paid = c.upgrade[id as MaterialId] ?? 0, held = id === 'petals' ? g.petals : have(w, id as MaterialId), give = Math.min(n! - paid, held);
      return `<div class="warehouse-output"><span>${amountLabel(id)} ${paid}/${n}</span><button class="pill small" data-wh-donate="${id}:${give}" ${give > 0 ? '' : 'disabled'}>${paid >= n! ? '已交齐' : `预交 ${give}`}</button></div>`;
    }).join('')}<button class="primary" data-wh-finish ${Object.entries(cost).every(([id, n]) => (c.upgrade[id as MaterialId] ?? 0) >= n!) ? '' : 'disabled'}>升级到 Lv${next}</button></section>` : '';
    const html = header + upgrade + content;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset;
    const previous = focusKey ? JSON.stringify({ ...focusKey }) : '';
    if (body.innerHTML !== html) {
      body.innerHTML = html;
      if (previous) Array.from(body.querySelectorAll<HTMLElement>('button, select')).find((el) => JSON.stringify({ ...el.dataset }) === previous)?.focus({ preventScroll: true });
    }
    if (pending) body.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('button, select').forEach((b) => { b.disabled = true; });
  }
  function close() { modal.hidden = true; button.setAttribute('aria-expanded', 'false'); button.focus(); }
  function open(at?: number) { if (typeof at === 'number') { tab = at; selected = ''; } modal.hidden = false; button.setAttribute('aria-expanded', 'true'); render(); document.getElementById('warehouseClose')!.focus(); }
  button.addEventListener('click', () => open());
  document.getElementById('warehouseClose')!.addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const buttons = [...modal.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled)')];
      if (e.shiftKey && document.activeElement === buttons[0]) { e.preventDefault(); buttons.at(-1)?.focus(); }
      else if (!e.shiftKey && document.activeElement === buttons.at(-1)) { e.preventDefault(); buttons[0]?.focus(); }
    }
  });
  document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-open-warehouse]')) { document.getElementById('shopModal')!.hidden = true; open(); } });
  body.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled || pending) return;
    if (b.dataset.whTab !== undefined) { tab = Number(b.dataset.whTab); selected = ''; saleQuantity = 1; render(); return; }
    if (b.dataset.whItem || b.dataset.whQuickSell) {
      if (b.dataset.whQuickSell) tab = 0;
      selected = b.dataset.whItem ?? b.dataset.whQuickSell!;
      saleQuantity = 1;
      render();
      body.querySelector('.warehouse-detail')?.scrollIntoView({ block: 'center' });
      return;
    }
    if (b.hasAttribute('data-wh-upgrade')) { upgrading = !upgrading; render(); return; }
    if (b.dataset.whPlace) { close(); ctx.place(b.dataset.whPlace as DecorKind); return; }
    if (b.hasAttribute('data-wh-plan')) { close(); ctx.openPlan(); return; }
    if (b.hasAttribute('data-wh-port-tools')) { close(); ctx.openPort(); return; }
    if (b.hasAttribute('data-wh-workshops')) { close(); ctx.openWorkshops(); document.getElementById('infoClose')!.focus(); return; }
    if (b.hasAttribute('data-wh-refinery')) { close(); ctx.openRefinery(); return; }
    if (b.hasAttribute('data-wh-shop')) { close(); ctx.openShop(); return; }
    const g = ctx.garden(); if (!g) return;
    let action: Action | undefined, message = '';
    if (b.dataset.whDonate) { const [what, n] = b.dataset.whDonate.split(':'); action = { op: 'warehouseDonate', what: what as MaterialId, n: Number(n), level: g.warehouse.level + 1 }; message = '升级材料收好了，也腾出了仓库空间'; }
    if (b.hasAttribute('data-wh-finish')) { action = { op: 'warehouseUpgrade', level: g.warehouse.level + 1 }; message = '仓库更宽敞了'; }
    if (b.dataset.whPickup) { action = { op: 'pickup', id: b.dataset.whPickup }; message = '收回装饰仓库了'; }
    if (b.dataset.whSell) { action = { op: 'sell', what: b.dataset.whSell as MaterialId, n: saleQuantity }; message = '出售好了'; }
    if (b.dataset.whShip) { const [factory, id] = b.dataset.whShip.split(':'); action = { op: 'dispatchFactory', factory, id }; message = '成品已装车，仓库已预留空间'; }
    if (b.dataset.whDeposit) { action = { op: 'warehouseDeposit', item: b.dataset.whDeposit, n: 1 }; message = '已将选中的物品放入共享仓库'; }
    if (b.dataset.whPurchase) { action = { op: 'emergencyPurchase', item: b.dataset.whPurchase, n: purchaseQuantity }; message = '高价应急采购已入库'; }
    if (action) { pending = true; render(); try { if (await ctx.act([action], message) && action.op === 'sell') saleQuantity = 1; } finally { pending = false; body.innerHTML = ''; render(); } }
  });
  body.addEventListener('change', (e) => {
    const select = e.target as HTMLSelectElement;
    if (select.hasAttribute('data-wh-purchase-quantity')) { purchaseQuantity = Number(select.value); render(); }
    if (select.hasAttribute('data-wh-sell-quantity')) { saleQuantity = Number(select.value); render(); }
  });
  addNeeds(() => {
    const g = ctx.garden(); if (!g) return [];
    const room = freeSP(g.warehouse);
    if (room < 10) return [{ id: 'warehouse-full', text: `📦 材料仓库${room ? '快满了' : '已满'} · 出售余料或扩容`, priority: 50, tone: '', run: () => { if (tab >= 3) tab = 0; open(); } }];
    return [];
  });
  return { open, render };
}
