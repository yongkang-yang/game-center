import type { ManorContext } from './manor-ui';
import type { Garden } from './sim';
import { addNeeds } from './needs';
import { CABLE_LANE } from './vehicle-lanes';
import { voyageStatus } from './voyage-status';
import { facilityHint, inOrder, nextFacility } from './facility-guide';
import { stockText, usedSP, reservedSP } from './materials';
import { platformLevel, platformDepot } from './harbor';
import { PLATFORM_SP, PLATFORM_RATE } from './harbor-projects';
import { SNOW, SNOW_LINE, FACILITIES, NAMES, MINE_DEPOT, STATION_DEPOT, PORT_DEPOT, MINE_RATE,
  MINE_SP, STATION_SP, HANDLING_RATE, CABLE_SP, hasSnow, facilityPrice, BUILD_MS } from './snow-island';
const duration = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;
export function setupSnow(ctx: ManorContext & { openWarehouse: () => void }) {
  let completed = '';
  function html() {
    const g = ctx.garden(); if (!g || !hasSnow(g)) return '';
    const r = g.snowIsland, t = ctx.now(), line = g.freight.lines?.[SNOW_LINE];
    const v = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const status = v ? voyageStatus(CABLE_LANE, v, t, ...(v.route.to === PORT_DEPOT ? ['前往工业港缆车站', '工业港缆车站'] : ['返回冰雪装卸站', '冰雪装卸站']) as [string, string])
      : !line ? '建好装卸站与缆车后自动往返' : line.waiting === 'storage' ? '接收站空间不足，货物安全等候' : '在站内等货';
    const cards = inOrder('snow', FACILITIES).map((id) => {
      const f = r.facilities[id], c = f.construction;
      const w = id === 'mine' ? g.freight.depots[MINE_DEPOT] : id === 'station' ? g.freight.depots[STATION_DEPOT] : undefined;
      const detail = !f.level ? '尚未建造' : id === 'cable' ? `每趟 ${CABLE_SP[f.level - 1]} SP · 单程 30 分钟 · 一条线一台`
        : `${stockText(w?.stock ?? {}) || '空'} · ${w ? usedSP(w) : 0}/${(id === 'mine' ? MINE_SP : STATION_SP)[f.level - 1]} SP · ${id === 'mine' ? `${MINE_RATE[f.level - 1]} 件/小时，寒铁矿、冰晶、寒玉轮流采集` : `${HANDLING_RATE[f.level - 1]} SP/小时装卸`}`;
      const can = g.petals >= facilityPrice(f.level + 1) && (id !== 'cable' || r.facilities.station.level > 0 && platformLevel(g, 'cable') > 0);
      return `<article class="industry-recipe"><h4>${NAMES[id]} <small>${f.level ? `Lv${f.level}` : '待建'}</small></h4><p>${detail}</p>
        ${c ? `<p>施工中 → Lv${c.target} · ${duration(c.readyAt - t)} 后完成</p>` : f.level < 3 ? `<button class="primary small" data-snow="build:${id}" ${can ? '' : 'disabled'}>${id === 'cable' && !r.facilities.station.level ? '先建装卸站' : id === 'cable' && !platformLevel(g, 'cable') ? '先建工业港缆车站' : `${f.level ? '升级' : '建造'} · ✿${facilityPrice(f.level + 1)} · ${duration(BUILD_MS[f.level])}`}</button>` : '<small>已达 Lv3</small>'}</article>`;
    }).join('');
    const level = platformLevel(g, 'cable'), w = g.freight.depots[platformDepot('cable')];
    return `<h3>冰雪矿产岛</h3><p>${status}</p><div class="btns"><button class="pill" data-snow="visit">前往岛屿</button><button class="pill" data-snow="warehouse">查看仓库</button><button class="pill" data-snow="plan">查看建设</button></div>${facilityHint(g, 'snow')}${cards}
      <h4>工业港缆车站 Lv${level}</h4><p>${stockText(w?.stock ?? {}) || '空'} · ${w ? usedSP(w) : 0}/${PLATFORM_SP[Math.max(0, level - 1)]} SP · ${PLATFORM_RATE[Math.max(0, level - 1)]} SP/小时${w && reservedSP(w) ? ` · 在途预留 ${reservedSP(w)}` : ''}</p>
      <p class="muted small-print">矿点本地仓 → 冰雪装卸站 → 缆车 → 工业港 → 火车 → 中央仓库。产量、装卸站和吊篮载重分别升级；离线继续，满仓安全暂停。缆车沿固定缆索运行，不消耗灯塔燃油，也不受灯塔断油影响。</p>`;
  }
  const show = () => ctx.openInfo(html);
  async function onPick(id: string) {
    const g = ctx.garden(); if (!g || !hasSnow(g)) return;
    const [verb, part] = id.split(':');
    if (verb === 'visit') { ctx.hideInfo(); ctx.flyToIsland(SNOW); }
    else if (verb === 'warehouse') { ctx.hideInfo(); ctx.openWarehouse(); }
    else if (verb === 'plan') { ctx.hideInfo(); ctx.openConstruction(); }
    else if (verb === 'build' && (FACILITIES as readonly string[]).includes(part)) {
      const f = g.snowIsland.facilities[part as typeof FACILITIES[number]];
      if (await ctx.act([{ op: 'buildSnowFacility', facility: part, expected: f.level }], '施工开始了', ctx.sfx.tap)) show();
    } else show();
  }
  document.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-snow]');
    if (b && !b.disabled) void onPick(b.dataset.snow!);
  });
  const chip = (g: Garden) => { const n = nextFacility(g, 'snow'); return n && !n.building ? `🚠 下一步：建${n.name}` : undefined; };
  addNeeds(() => { const g = ctx.garden(); return g && hasSnow(g) ? [{ id: 'snow-island', tone: '', priority: 13, text: chip(g) ?? ('🚠 查看矿场与缆车'), run: show }] : []; });
  function sync() {
    const g = ctx.garden(); if (!g || !hasSnow(g)) return;
    const key = FACILITIES.map(id => g.snowIsland.facilities[id].level).join(':');
    if (completed && completed !== key) { ctx.sfx.harvest(); ctx.toast('冰雪岛设施的施工完成了'); }
    completed = key;
  }
  return { onPick, sync };
}
