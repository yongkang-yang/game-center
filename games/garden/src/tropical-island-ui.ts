import type { ManorContext } from './manor-ui';
import type { Garden } from './sim';
import { addNeeds } from './needs';
import { flightWindow } from './tropical-flight';
import { facilityHint, inOrder, nextFacility } from './facility-guide';
import { have, stockText, usedSP, reservedSP } from './materials';
import { platformLevel } from './harbor';
import { PLATFORM_SP, PLATFORM_RATE } from './harbor-projects';
import { TROPICAL, TROPICAL_LINE, FACILITIES, NAMES, SEED_DEPOT, HERB_DEPOT, STATION_DEPOT, AIRPORT_CARGO, PORT_DEPOT,
  PRODUCTION_RATE, HANDLING_RATE, LOCAL_SP, STATION_SP, PLANE_SP, FREIGHTER_PRICE, FREIGHTER_MATERIALS,
  hasTropical, hasFreighter, freighterEligible, facilityPrice, BUILD_MS } from './tropical-island';

const wait = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;
export function setupTropical(ctx: Pick<ManorContext, 'garden' | 'now' | 'act' | 'openInfo' | 'hideInfo' | 'openConstruction' | 'flyToIsland' | 'sfx' | 'toast'> & {
  openWarehouse: () => void; visitAirport: () => void; openLighthouse: () => void;
}) {
  let completed = '';
  function body() {
    const g = ctx.garden(); if (!g || !hasFreighter(g) && !freighterEligible(g)) return '';
    const r = g.tropicalIsland, t = ctx.now(), line = g.freight.lines?.[TROPICAL_LINE];
    const voyage = line?.voyage && g.freight.voyages.find(v => v.id === line.voyage);
    const buttons = `<div class="btns"><button class="pill" data-tropical="airport">去机场</button><button class="pill" data-tropical="warehouse">查看仓库</button><button class="pill" data-tropical="plan">查看建设</button></div>`;
    if (!hasFreighter(g)) {
      const can = g.petals >= FREIGHTER_PRICE && Object.entries(FREIGHTER_MATERIALS).every(([id, n]) => have(g.warehouse, id as keyof typeof FREIGHTER_MATERIALS) >= n!);
      return `<h3>航空货运</h3>${buttons}<p>旅行机与资源货机分别使用。购买一架可用货机后，才能开始建设热带种子岛。</p><p>✿${FREIGHTER_PRICE} · ${stockText(FREIGHTER_MATERIALS)}</p><button class="primary" data-tropical="buy" ${can ? '' : 'disabled'}>购买资源货机</button>`;
    }
    const status = voyage ? `${voyage.settledAt !== undefined ? '已抵达，等待接收仓卸货' : voyage.route.to === AIRPORT_CARGO ? t < flightWindow(voyage).from ? '在热带岛装货，准备飞往机场' : '飞往机场货运区' : t < flightWindow(voyage).to ? '前往热带装卸站' : '停在热带岛卸货'} · ${stockText(voyage.cargo) || '空载调位'}${voyage.settledAt !== undefined ? '' : ` · ${wait(voyage.arrivesAt - t)}后完成`}`
      : !line ? '货机停靠在机场，建好岛上装卸站后自动运货' : line.readyAt > t ? `${line.waiting === 'runway' ? '等待跑道' : '地面装卸'} · ${wait(line.readyAt - t)}后可起飞`
      : line.waiting === 'fuel' ? '灯塔已熄灭，货机在当前站点等候补油' : line.waiting === 'storage' ? '接收仓空间不足，货物安全等候' : '在站点等货';
    const head = `<h3>航空货运 <small>货机 Lv${r.facilities.plane.level}</small></h3><p>${status}</p>${buttons}`;
    if (!hasTropical(g)) return head + '<p>货机已经购入。下一步：在建设面板开启热带种子岛工程，两人可以分别放奠基石、分批送材料。</p>';
    const cards = inOrder('tropical', FACILITIES).map((id) => {
      const f = r.facilities[id], c = f.construction, key = id === 'seed' ? SEED_DEPOT : id === 'herb' ? HERB_DEPOT : STATION_DEPOT;
      const w = g.freight.depots[key];
      const detail = !f.level ? '尚未建造' : id === 'plane' ? `每趟 ${PLANE_SP[f.level - 1]} SP · 单程 30 分钟 · 独立于旅行机`
        : `${stockText(w?.stock ?? {}) || '空'} · ${w ? usedSP(w) : 0}/${(id === 'depot' ? STATION_SP : LOCAL_SP)[f.level - 1]} SP · ${id === 'depot' ? `${HANDLING_RATE[f.level - 1]} SP/小时装卸` : `${PRODUCTION_RATE[f.level - 1]} 件/小时${id === 'herb' ? '，灵草与灵木轮流培育' : ''}`}`;
      return `<article class="industry-recipe"><h4>${NAMES[id]} <small>${f.level ? `Lv${f.level}` : '待建'}</small></h4><p>${detail}</p>${c ? `<p>施工 → Lv${c.target} · ${wait(c.readyAt - t)}后完成</p>`
        : f.level < 3 ? `<button class="primary small" data-tropical="build:${id}" ${g.petals < facilityPrice(f.level + 1) ? 'disabled' : ''}>${f.level ? '升级' : '建造'} · ✿${facilityPrice(f.level + 1)} · ${wait(BUILD_MS[f.level])}</button>` : '<small>已达 Lv3</small>'}</article>`;
    }).join('');
    const level = platformLevel(g, 'airport'), airport = g.freight.depots[AIRPORT_CARGO], port = g.freight.depots[PORT_DEPOT];
    const buffer = (w: typeof airport) => `${stockText(w?.stock ?? {}) || '空'} · ${w ? usedSP(w) : 0}/${PLATFORM_SP[Math.max(0, level - 1)]} SP${w && reservedSP(w) ? ` · 在途预留 ${reservedSP(w)} SP` : ''}`;
    return head + '<button class="pill" data-tropical="visit">前往热带岛</button>' + facilityHint(g, 'tropical') + cards + `<h4>机场货运暂存</h4><p>${buffer(airport)}</p><h4>栈桥交接 → 工业港 Lv${level}</h4><p>${r.bridge ? `${stockText(r.bridge.cargo)} · ${wait(r.bridge.readyAt - t)}后交接` : '暂无桥面货物'} · 装卸 ${PLATFORM_RATE[Math.max(0, level - 1)]} SP/小时</p><p>${buffer(port)}</p>
      <button class="pill" data-tropical="lighthouse">查看灯塔与补油</button><p class="muted small-print">采集点 → 岛上航空装卸站 → 货机 → 机场货运暂存 → 栈桥 → 工业港 → 火车 → 中央仓库。各仓独立，满仓暂停；灯塔断油停止新航次，在途飞机按原目的地完成。恶劣天气可能损失普通在途资源，乘客与明信片不在这条货运线路上。</p>`;
  }
  const show = () => ctx.openInfo(body);
  async function onPick(id: string) {
    const g = ctx.garden(); if (!g) return;
    if (id === 'visit') { ctx.hideInfo(); ctx.flyToIsland(TROPICAL); }
    else if (id === 'airport') { ctx.hideInfo(); ctx.visitAirport(); }
    else if (id === 'warehouse') { ctx.hideInfo(); ctx.openWarehouse(); }
    else if (id === 'plan') { ctx.hideInfo(); ctx.openConstruction(); }
    else if (id === 'lighthouse') { ctx.hideInfo(); ctx.openLighthouse(); }
    else if (id === 'buy') { if (await ctx.act([{ op: 'buyFreighter' }], '资源货机已购入', ctx.sfx.coin)) show(); }
    else if (id.startsWith('build:')) {
      const part = id.slice(6);
      if (!(FACILITIES as readonly string[]).includes(part)) return;
      const f = g.tropicalIsland.facilities[part as typeof FACILITIES[number]];
      if (await ctx.act([{ op: 'buildTropicalFacility', facility: part, expected: f.level }], '施工开始了', ctx.sfx.tap)) show();
    } else show();
  }
  document.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tropical]'); if (b && !b.disabled) void onPick(b.dataset.tropical!); });
  const chip = (g: Garden) => { const n = nextFacility(g, 'tropical'); return n && !n.building ? `🛩 下一步：建${n.name}` : undefined; };
  addNeeds(() => { const g = ctx.garden(); return g && (hasFreighter(g) || freighterEligible(g)) ? [{ id: 'tropical-cargo', priority: 14, tone: '', text: chip(g) ?? (hasFreighter(g) ? '🛩 查看航空货运' : '🛩 购买资源货机'), run: show }] : []; });
  function sync() {
    const g = ctx.garden(); if (!g || !hasTropical(g)) return;
    const key = FACILITIES.map(id => g.tropicalIsland.facilities[id].level).join(':');
    if (completed && completed !== key) { ctx.sfx.harvest(); ctx.toast('热带岛设施的施工完成了'); } completed = key;
  }
  return { onPick, sync };
}
