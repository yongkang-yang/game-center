import type { ManorContext } from './manor-ui';
import type { Garden } from './sim';
import { addNeeds } from './needs';
import { AIRSHIP_LANE } from './vehicle-lanes';
import { voyageStatus } from './voyage-status';
import { facilityHint, inOrder, nextFacility } from './facility-guide';
import { stockText, usedSP, reservedSP } from './materials';
import { FACILITIES, NAMES, VOLCANO, VOLCANO_LINE, MOORING, LOCAL_SP, MOORING_SP, AIRSHIP_SP, HANDLING_RATE,
  rates, hasVolcano, hasPortAccess, PORT_ANCHOR, producerDepot, facilityPrice, BUILD_MS } from './volcano-island';
const duration = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;
export function setupVolcano(ctx: ManorContext & { openWarehouse: () => void; openLighthouse: () => void }) {
  let completed = '';
  function html() {
    const g = ctx.garden(); if (!g || !hasPortAccess(g)) return '';
    const r = g.volcanoIsland, t = ctx.now(), line = g.freight.lines?.[VOLCANO_LINE];
    const v = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const status = v ? voyageStatus(AIRSHIP_LANE, v, t, ...(v.route.to === PORT_ANCHOR ? ['前往工业港飞艇锚台', '工业港飞艇锚台'] : ['返回火山岛', '火山岛系泊站']) as [string, string])
      : !line ? '建好系泊站与飞艇后自动往返' : line.waiting === 'fuel' ? '灯塔缺油，停止新航次' : line.waiting === 'storage' ? '接收锚台空间不足，货物安全等候' : '在泊位等货';
    const cards = inOrder('volcano', FACILITIES).map((id) => {
      const f = r.facilities[id], c = f.construction;
      if (id === 'anchor' && !f.level) return '<p>先在建设栏建好工业港飞艇锚台。</p>';
      if (id !== 'anchor' && !hasVolcano(g)) return '';

      const w = g.freight.depots[id === 'anchor' ? PORT_ANCHOR : id === 'mooring' ? MOORING : producerDepot(id === 'oil' ? 'oil' : 'mine')];
      const cap = id === 'mine' || id === 'oil' ? LOCAL_SP[id][f.level - 1] : MOORING_SP[f.level - 1];
      const detail = !f.level ? '尚未建造' : id === 'airship' ? `每趟 ${AIRSHIP_SP[f.level - 1]} SP · 单程约 30 分钟 · 一条线一艘`
        : `${stockText(w.stock) || '空'} · ${usedSP(w)}/${cap} SP${id === 'mooring' || id === 'anchor' ? ` · 集货 ${HANDLING_RATE[f.level - 1]} SP/小时` : ` · ${rates[id as 'mine' | 'oil'][f.level - 1]} 件/小时${id === 'mine' ? '（矿石、黑曜石、硫磺轮流采集）' : ''}`}`;
      return `<article class="industry-recipe"><h4>${NAMES[id]} <small>${f.level ? `V${f.level}` : '待建'}</small></h4><p>${detail}</p>
        ${c ? `<p>施工中 → V${c.target} · ${duration(c.readyAt - t)} 后完成</p>` : f.level < 3 ? `<button class="primary small" data-volcano="build:${id}" ${g.petals < facilityPrice(f.level + 1) || id === 'airship' && !r.facilities.mooring.level ? 'disabled' : ''}>${id === 'airship' && !r.facilities.mooring.level ? '先建系泊站' : `${f.level ? '升级' : '建造'} · ✿${facilityPrice(f.level + 1)} · ${duration(BUILD_MS[f.level])}`}</button>` : '<small>已达 V3</small>'}</article>`;
    }).join('');
    const losses = g.freight.voyages.filter(v => v.route.id === VOLCANO_LINE && v.accident).slice(-4).reverse();
    return `<h3>${hasVolcano(g) ? '火山金属岛' : '工业港飞艇锚台'}</h3><p>${status}</p><div class="btns">${hasVolcano(g) ? '<button class="pill" data-volcano="visit">前往岛屿</button>' : ''}<button class="pill" data-volcano="warehouse">中央仓库</button><button class="pill" data-volcano="lighthouse">灯塔补油</button></div>${facilityHint(g, 'volcano')}${cards}
      <p class="muted small-print">矿场、油井的产量与本地仓，系泊站的暂存与装卸，飞艇的载重分别升级。满仓只暂停，不补发隐藏积压。工业港输入：${stockText(g.railway.depot.stock) || '空'}；中央仓预留 ${reservedSP(g.warehouse)} SP。</p>
      <p class="small-print">原油不是燃油：油井 → 系泊站 → 飞艇 → 工业港锚台 → 工厂输入 → 炼油工位 → 燃油火车返主岛。炼油工位复用砖窑炉体，独立排单；主岛和工业港的容量分别计算。灯塔使用精炼燃油，也可高价应急补油。</p>
      ${losses.map(v => `<p>${v.id} · 永久货损 ${stockText(v.accident!.lost)} · 卸货 ${stockText(v.unloaded) || '无'}</p>`).join('')}`;
  }
  const show = () => ctx.openInfo(html);
  async function onPick(id: string) {
    const [verb, part] = id.split(':');
    if (verb === 'visit' && ctx.garden() && hasVolcano(ctx.garden()!)) { ctx.hideInfo(); ctx.flyToIsland(VOLCANO); }
    else if (verb === 'warehouse') { ctx.hideInfo(); ctx.openWarehouse(); }
    else if (verb === 'lighthouse') { ctx.hideInfo(); ctx.openLighthouse(); }
    else if (verb === 'build' && (FACILITIES as readonly string[]).includes(part)) {
      const f = ctx.garden()?.volcanoIsland.facilities[part as typeof FACILITIES[number]];
      if (f && await ctx.act([{ op: 'buildVolcanoFacility', facility: part, expected: f.level }], '施工开始了', ctx.sfx.tap)) show();
    } else show();
  }
  document.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-volcano]');
    if (b && !b.disabled) void onPick(b.dataset.volcano!);
  });
  const chip = (g: Garden) => { const n = nextFacility(g, 'volcano'); return n && !n.building ? `🛢️ 下一步：建${n.name}` : undefined; };
  addNeeds(() => { const g = ctx.garden(); return g && hasPortAccess(g) ? [{ id: 'volcano-island', tone: '', priority: 13, text: chip(g) ?? (hasVolcano(g) ? '🛢️ 查看矿场与飞艇' : '⚓ 查看飞艇锚台'), run: show }] : []; });
  function sync() {
    const g = ctx.garden(); if (!g || !hasPortAccess(g)) return;
    const key = FACILITIES.map(id => g.volcanoIsland.facilities[id].level).join(':');
    if (completed && completed !== key) { ctx.sfx.harvest(); ctx.toast('火山岛设施的施工完成了'); }
    completed = key;
  }
  return { onPick, sync };
}
