import type { ManorContext } from './manor-ui';
import type { Garden } from './sim';
import { addNeeds } from './needs';
import { SAILBOAT_LANE } from './vehicle-lanes';
import { voyageStatus } from './voyage-status';
import { facilityHint, inOrder, nextFacility } from './facility-guide';
import { PORT_PIER } from './lighthouse-freight';
import { stockText, have, usedSP } from './materials';
import { FACILITIES, POINT_INFO, POINTS, LOCAL_SP, PORT_SP, PORT_RATE, BOAT_SP, RESOURCE_ISLAND, RESOURCE_LINE,
  PORT_DEPOT, pointDepot, hasResourceIsland, facilityName, facilityPrice, BUILD_MS, type PointId } from './resource-island';

const duration = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;
export function setupResourceIsland(ctx: ManorContext & { openLighthouse: () => void; openWarehouse: () => void }) {
  let completed = '';
  function html() {
    const g = ctx.garden(); if (!g || !hasResourceIsland(g)) return '';
    const r = g.resourceIsland, t = ctx.now(), line = g.freight.lines?.[RESOURCE_LINE];
    const voyage = line?.voyage && g.freight.voyages.find((v) => v.id === line.voyage);
    const status = voyage ? voyageStatus(SAILBOAT_LANE, voyage, t, ...(voyage.route.to === PORT_PIER || voyage.route.to === 'home' ? ['前往工业港码头', '工业港码头'] : ['返回海滩', '海滩港口']) as [string, string])
      : !line ? '建好港口与帆船后自动往返' : line.waiting === 'fuel' ? '灯塔缺油，停止新航次' : line.waiting === 'station' ? '站点停工，等待恢复' : line.waiting === 'storage' ? '工业港货场空间不足，货物安全等候' : '在泊位等货';
    const cards = inOrder('beach', FACILITIES).map((id) => {
      const f = r.facilities[id], c = f.construction, point = POINTS.includes(id as PointId) ? POINT_INFO[id as PointId] : null;
      const w = g.freight.depots[id === 'port' ? PORT_DEPOT : pointDepot(id as PointId)];
      const detail = !f.level ? '尚未建造' : point ? `${point.rates[f.level - 1]} 件/小时 · 本地 ${have(w, point.material)} 件 · ${usedSP(w)}/${LOCAL_SP[f.level - 1]} SP`
        : id === 'port' ? `${stockText(w.stock) || '空'} · ${usedSP(w)}/${PORT_SP[f.level - 1]} SP · 集货 ${PORT_RATE[f.level - 1]} SP/小时`
        : `一条线一艘船 · 每趟 ${BOAT_SP[f.level - 1]} SP · 单程约 45 分钟`;
      return `<article class="industry-recipe"><h4>${facilityName(id)} <small>${f.level ? `Lv${f.level}` : '待建'}</small></h4><p>${detail}</p>
        ${c ? `<p>施工中 → Lv${c.target} · ${duration(c.readyAt - t)} 后完成</p><progress max="1" value="${Math.min(1, (t - c.startedAt) / (c.readyAt - c.startedAt))}" aria-label="施工进度"></progress>`
        : f.level < 3 ? `<button class="primary small" data-resource="build:${id}" ${g.petals < facilityPrice(f.level + 1) || id === 'sailboat' && !r.facilities.port.level ? 'disabled' : ''}>${id === 'sailboat' && !r.facilities.port.level ? '先建海滩港口' : `${f.level ? '升级' : '建造'} · ✿${facilityPrice(f.level + 1)} · ${duration(BUILD_MS[f.level])}`}</button>` : '<small>已达 Lv3</small>'}</article>`;
    }).join('');
    const losses = g.freight.voyages.filter((v) => v.route.id === RESOURCE_LINE && v.accident).slice(-4).reverse();
    return `<h3>海滩山林岛</h3><p>${status}</p><div class="btns"><button class="pill" data-resource="visit">前往岛屿</button><button class="pill" data-resource="warehouse">主岛仓库</button><button class="pill" data-resource="lighthouse">查看灯塔</button></div>
      ${facilityHint(g, 'beach')}${cards}<p class="muted small-print">原料先存采集点，再按港口吞吐集货；港口升级和船的载重分别成长。船货先卸入工业港独立货场，再由火车按需接驳。离线照常生产和船运，库存满了只暂停。灯塔断油时，在途船仍到达原目的地，到港后等补油。</p>
      ${losses.length ? `<h4>航路货损记录</h4>${losses.map((v) => `<p>${new Date(v.arrivesAt).toLocaleString('zh-CN')} · ${v.id}<br>恶劣天气永久货损 ${stockText(v.accident!.lost)} · 实际卸货 ${stockText(v.unloaded) || '无'}<br><small>${v.accident!.covered ? '灯塔覆盖内' : '覆盖外'} · ${v.accident!.evidence.weather}</small></p>`).join('')}` : ''}`;
  }
  const show = () => ctx.openInfo(html);
  async function onPick(id: string) {
    const [verb, part] = id.split(':');
    if (verb === 'visit') { ctx.hideInfo(); ctx.flyToIsland(RESOURCE_ISLAND); }
    else if (verb === 'warehouse') { ctx.hideInfo(); ctx.openWarehouse(); }
    else if (verb === 'lighthouse') { ctx.hideInfo(); ctx.openLighthouse(); }
    else if (verb === 'build' && (FACILITIES as readonly string[]).includes(part)) {
      const f = ctx.garden()?.resourceIsland.facilities[part as typeof FACILITIES[number]];
      if (f && await ctx.act([{ op: 'buildResourceFacility', facility: part, expected: f.level }], '施工开始了', ctx.sfx.tap)) show();
    } else show();
  }
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-resource]');
    if (b && !b.disabled) void onPick(b.dataset.resource!);
  });
  const chip = (g: Garden) => { const n = nextFacility(g, 'beach'); return n && !n.building ? `⛵ 下一步：建${n.name}` : undefined; };
  addNeeds(() => {
    const g = ctx.garden(); if (!g || !hasResourceIsland(g)) return [];
    return [{ id: 'resource-island', tone: '', priority: 13, text: chip(g) ?? ('⛵ 查看采集与船运'), run: show }];
  });
  function sync() {
    const g = ctx.garden(); if (!g || !hasResourceIsland(g)) return;
    const key = FACILITIES.map((id) => g.resourceIsland.facilities[id].level).join(':');
    if (completed && completed !== key) { ctx.sfx.harvest(); ctx.toast('采集设施的施工完成了'); }
    completed = key;
  }
  return { onPick, sync };
}
