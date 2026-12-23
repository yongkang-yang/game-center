import type { ManorContext } from './manor-ui';
import { addNeeds } from './needs';
import { have, stockText, warehouseCap } from './materials';
import { fuelManaged, EMERGENCY_FUEL_PRICE, LIGHTHOUSE_UPGRADE, TANK_CAPACITY, lighthouseStatus } from './lighthouse';
import { WEATHER_NAMES } from './weather';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const date = (at: number) => new Date(at).toLocaleString();
const vehicleName = { 'flying-sailboat': '飞行帆船', 'lava-airship': '熔岩飞艇', 'cargo-plane': '货运飞机', train: '火车', 'cable-car': '缆车' } as const;

export function setupLighthouse(ctx: Pick<ManorContext, 'garden' | 'now' | 'act' | 'openInfo'> & { visit: () => void }) {
  let selectedAmount: number | undefined;
  const show = () => ctx.openInfo(() => {
    const g = ctx.garden(); if (!g) return '';
    const l = g.lighthouse, s = lighthouseStatus(l, ctx.now(), fuelManaged(g)), room = Math.max(0, Math.floor(TANK_CAPACITY[l.tank] - s.fuel + 1e-8));
    const amount = selectedAmount ?? Math.min(10, Math.max(1, room));
    const upgrade = (part: 'tank' | 'power') => l[part] < 3
      ? `<button class="pill small" data-lighthouse="upgrade:${part}" ${g.petals < LIGHTHOUSE_UPGRADE[part][l[part] + 1] ? 'disabled' : ''}>升级 V${l[part] + 1} · ✿${LIGHTHOUSE_UPGRADE[part][l[part] + 1]}</button>` : '<small>已是 V3</small>';
    const last = l.receipts.filter((r) => r.source !== 'purchase').at(-1);
    const who = (id: string) => esc(g.members.find((m) => m.id === id)?.nick ?? 'TA');
    const fuelHistory = l.receipts.slice(-8).reverse().map((r) => `<li>${who(r.by)} · ${date(r.at)}<br>${r.source === 'purchase' ? '高价应急采购入仓' : r.source === 'emergency' ? '高价应急直接加注' : '从仓库补油'}：燃油 ×${r.amount} · ✿${r.cost}</li>`).join('');
    const lines = Object.values(g.freight.lines ?? {}).map((line) => {
      const voyage = line.voyage && g.freight.voyages.find((v) => v.id === line.voyage);
      const status = voyage ? voyage.settledAt === undefined
        ? `在途 · 预计 ${date(voyage.arrivesAt)} 到港<br>货物：${stockText(voyage.cargo) || '空载调位'}`
        : `已到港，等仓库腾出空间<br>暂存载具：${stockText(voyage.cargo)}`
        : line.waiting === 'fuel' ? '等灯塔补油，补充后自动继续'
        : line.waiting === 'storage' ? '目的地仓满，腾出空间后自动继续' : '停靠等货';
      return `<li><b>${vehicleName[line.legs[line.leg].route.vehicle]}</b> · ${status}</li>`;
    }).join('');
    const history = g.freight.voyages.filter((v) => v.settledAt !== undefined).slice(-8).reverse().map((v) => {
      const a = v.accident, waiting = Object.values(v.cargo).some((n) => n! > 0);
      return `<li><b>${esc(v.id)}</b> · ${date(v.arrivesAt)}<br>${a ? `${WEATHER_NAMES[a.evidence.weather!] ?? '恶劣天气'} · ${a.evidence.lit ? `灯泡 V${a.evidence.power} 点亮` : '灯泡熄灭'} · ${a.covered ? '覆盖内' : '覆盖外'}<br>永久损失：${stockText(a.lost)}<br><small>${esc(a.evidence.station ?? '')} · 观测 ${esc(a.evidence.measured ?? '')}</small>` : '平安靠港'}<br>已卸货：${stockText(v.unloaded) || '无'}${waiting ? `<br>暂存载具：${stockText(v.cargo)}（等仓库腾出空间）` : ''}</li>`;
    }).join('');
    return `<h3>灯塔岛</h3><button class="pill small" data-lighthouse="visit">看看灯塔</button>
      <section class="lighthouse-state"><h4>⛽ 储油罐 V${l.tank}</h4>
      <p><b>${s.fuel.toFixed(1)} / ${TANK_CAPACITY[l.tank]}</b> 单位 · ${fuelManaged(g) ? `当前天气续航约 ${s.days.toFixed(1)} 天` : '现在由港口代为点灯，不耗你们的油'}</p>${fuelManaged(g) ? '' : '<p class="muted">等你们自己能炼燃油以后，灯塔才开始用这个油罐里的油。</p>'}
      <progress max="${TANK_CAPACITY[l.tank]}" value="${s.fuel}" aria-label="剩余燃油"></progress>
      <p class="muted">仓库燃油 ${have(g.warehouse, 'fuel')}；需要手动补充。</p>
      <label>数量 <input id="lighthouseAmount" type="number" min="1" max="100" step="1" value="${amount}" inputmode="numeric" style="width:5em"></label>
      <div class="btns"><button class="primary small" data-lighthouse="refuel:warehouse" ${room && have(g.warehouse, 'fuel') ? '' : 'disabled'}>从仓库补油</button>
      <button class="pill small" data-lighthouse="refuel:emergency" ${room && g.petals >= EMERGENCY_FUEL_PRICE ? '' : 'disabled'}>高价直接加注</button>
      <button class="pill small" data-lighthouse="refuel:purchase" ${g.petals >= EMERGENCY_FUEL_PRICE && warehouseCap(g.warehouse, 'fuel') > have(g.warehouse, 'fuel') ? '' : 'disabled'}>高价买入仓库</button></div>
      <p class="muted small-print">应急价：每单位 ✿${EMERGENCY_FUEL_PRICE} · <b id="lighthouseTotal">总价 ✿${amount * EMERGENCY_FUEL_PRICE}</b>。直接加注不占仓库；买入仓库后仍需补油。${last ? `<br>${who(last.by)}于 ${date(last.at)} 补充了 ${last.amount} 单位。` : ''}</p>${upgrade('tank')}</section>
      <section class="lighthouse-state"><h4>💡 灯泡 V${l.power} · ${s.lit ? s.days < .6 ? '弱光' : '点亮' : '熄灭'}</h4>
      <p>覆盖 ${s.range} 米 · 功率越高，覆盖越远。雨雾雷暴更费油，升级也无法保证货运完全无损。</p>${upgrade('power')}
      <p class="muted small-print">断油时暂停受灯塔管理的新货运（含空载调位）；在途载具继续到港。补油后航线可自动恢复。</p></section>
      ${fuelHistory ? `<details><summary>补油与采购流水</summary><ul class="industry-history">${fuelHistory}</ul></details>` : ''}
      ${lines ? `<details open><summary>已启用的航线</summary><ul class="industry-history">${lines}</ul></details>` : ''}
      ${history ? `<details><summary>最近航次</summary><ul class="industry-history">${history}</ul><p class="muted small-print">事故货损不能恢复。仓满只会暂存货物，不会扣货。</p></details>` : ''}`;
  });
  document.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.id !== 'lighthouseAmount') return;
    const n = Number(input.value);
    selectedAmount = Number.isSafeInteger(n) && n > 0 && n <= 100 ? n : undefined;
    const total = document.getElementById('lighthouseTotal');
    if (total) total.textContent = selectedAmount ? `总价 ✿${selectedAmount * EMERGENCY_FUEL_PRICE}` : '请选择 1–100 单位';
  });
  let busy = false;
  document.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-lighthouse]');
    if (!b || b.disabled || busy) return;
    const [op, arg] = b.dataset.lighthouse!.split(':');
    if (op === 'visit') { ctx.visit(); return; }
    const g = ctx.garden(); if (!g) return;
    const n = Number(document.querySelector<HTMLInputElement>('#lighthouseAmount')?.value);
    busy = true;
    try {
      if (op === 'refuel') await ctx.act([{ op: 'refuelLighthouse', source: arg as 'warehouse' | 'emergency' | 'purchase', n, id: crypto.randomUUID() }], '燃油已补充');
      if (op === 'upgrade') { const part = arg as 'tank' | 'power'; await ctx.act([{ op: 'upgradeLighthouse', part, expected: g.lighthouse[part], id: crypto.randomUUID() }], '升级完成'); }
    } finally { busy = false; }
  });
  addNeeds(() => {
    const g = ctx.garden(); if (!g) return [];
    const s = lighthouseStatus(g.lighthouse, ctx.now(), fuelManaged(g));
    return [{ id: 'lighthouse', text: s.lit ? s.days < 1 ? '⛽ 灯塔燃油快用完了' : '💡 查看灯塔' : '⛽ 灯塔等你补油',
      tone: s.days < 1 ? 'warn' : '', priority: s.days < 1 ? 35 : 8, run: show }];
  });
  return { show };
}
