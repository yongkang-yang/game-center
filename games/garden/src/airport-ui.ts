import { fishCapacity, type Garden, type Action } from './sim';
import { RUNWAYS } from './islands';
import { airportOpened, isBuilt, projectOf } from './expansion';
import { airportReady, airportImports, importOwned, airportFishReserved, TRAVEL_PRICE, MAX_DESTINATIONS } from './airport-operations';
import { addNeeds } from './needs';
import { passengerRunwayReadyAt } from './airport-runway';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const date = (at: number) => new Date(at).toLocaleDateString('zh-CN');
export const airportVisible = (g: Garden) => RUNWAYS.some(id => g.islands.some(i => i.id === id))
  || !!g.expansion.site && RUNWAYS.some(id => id === projectOf(g.expansion.site!.project)?.island);
export function airportPostcardsHtml(g: Garden) {
  return g.airport.postcards.length ? g.airport.postcards.map(p => `<article class="airport-postcard"><small>✈ ${date(p.firstAt)} · 到访 ${p.visits} 次</small><h4>${esc(p.name)}</h4><p>寄给我们的花园</p>${Object.entries(p.notes).filter(([, text]) => text).map(([who, text]) => `<p class="airport-note"><b>${esc(g.members.find(m => m.id === who)?.nick ?? 'TA')}</b>：${esc(text)}</p>`).join('')}</article>`).join('') : '<p class="muted">旅行归来后，明信片会收进这里。错过抵达时间也会一直保留。</p>';
}
export function setupAirport(ctx: {
  garden: () => Garden | null; now: () => number; me: () => string;
  act: (actions: Action[], ok?: string) => Promise<boolean>; openInfo: (body: () => string) => void;
  visit: () => void; replay: () => void; construction: () => void; album: () => void;
}) {
  let tab: 'travel' | 'imports' | 'cards' = 'travel', destinationName = '', destinationHours = '24';
  const drafts = new Map<string, string>();
  let draftOwner = '';
  const wait = (at: number) => `${Math.max(1, Math.ceil((at - ctx.now()) / 3600_000))} 小时`;
  function body() {
    const g = ctx.garden(); if (!g || !airportVisible(g)) return '';
    const owner = `${g.createdAt}:${g.members[0]?.id}:${ctx.me()}`;
    if (draftOwner !== owner) { draftOwner = owner; drafts.clear(); destinationName = ''; destinationHours = '24'; }
    const opening = airportOpened(g), count = [1, 2, 3].filter(n => isBuilt(g, `runway_${n}` as 'runway_1')).length;
    const ready = airportReady(g), m = g.airport.mission, busy = passengerRunwayReadyAt(g, ctx.now()) > ctx.now();
    const header = `<h3>云间机场 <small>${count} / 3 段</small></h3><p>${opening ? `跑道通航 · ${date(opening.at)}` : '每段各自放奠基石、送材料，三段接成一条跑道。'}</p>
      <div class="btns"><button class="pill" data-airport="visit">靠近看看</button><button class="pill" data-airport="build">查看建设</button>${opening ? '<button class="pill" data-airport="replay">重看第一次起降</button>' : ''}</div>`;
    if (!ready) return header + `<p>${!opening ? '三段跑道接通后，可以逐个建设机场设施。' : !isBuilt(g, 'airport_terminal') ? '下一步：建设小航站楼。' : '下一步：建设塔台，准备旅行与接机。'}</p>`;
    const status = !m ? busy ? '货机正在起降，旅行机稍后可以出发' : '旅行机在机场待命' : m.kind === 'travel' ? `前往${esc(m.destination.name)} · ${wait(m.arrivesAt)}后归来`
      : m.arrivesAt > ctx.now() ? `进口${esc(airportImports().find(i => i.id === m.item)?.name ?? '伙伴')} · ${wait(m.arrivesAt)}后抵达` : '进口航班已经抵达，可以接机了';
    const nav = `<p>${status}</p><nav class="seg mini" aria-label="机场服务">${([['travel', '旅行'], ['imports', '进口'], ['cards', '明信片']] as const).map(([id, name]) => `<button data-airport="tab:${id}" aria-pressed="${tab === id}" class="${tab === id ? 'on' : ''}">${name}</button>`).join('')}</nav>`;
    const receive = m?.kind === 'import' && m.arrivesAt <= ctx.now() ? `<button class="primary" data-airport="receive:${m.id}">接机，带回花园</button>` : '';
    if (tab === 'cards') return header + nav + `<button class="pill" data-airport="album">在纪念册里看</button>${airportPostcardsHtml(g)}${g.airport.postcards.map(p => `<form data-airport-form="note:${p.destination}"><label>给${esc(p.name)}的明信片写一句话<textarea maxlength="120" data-airport-field="note:${p.destination}" aria-label="${esc(p.name)}明信片留言">${esc(drafts.get(p.destination) ?? p.notes[ctx.me()] ?? '')}</textarea></label><button class="pill" type="submit">保存我的留言</button></form>`).join('')}`;
    if (tab === 'imports') return header + nav + receive + `<p class="muted">伙伴与种子安全抵达后由任意一人接机；进口中的鱼会预留池塘空位。池塘 ${g.fish.length} / ${fishCapacity(g)} 条${airportFishReserved(g) ? '，另留了一个进口位置' : ''}。</p>${airportImports().map(i => {
      const full = i.id.startsWith('fish:') && g.fish.length + airportFishReserved(g) >= fishCapacity(g);
      return `<article class="industry-recipe"><h4>${esc(i.name)}</h4><p>${i.hours / 24} 天 · ${i.price ? `✿${i.price}` : '免费接机'}</p><button class="pill" data-airport="import:${i.id}" ${m || busy || full || importOwned(g, i.id) || g.petals < i.price ? 'disabled' : ''}>${importOwned(g, i.id) ? '已经到家' : full ? '池塘没有空位' : '安排进口'}</button></article>`;
    }).join('')}`;
    return header + nav + receive + `<p class="muted">✿${TRAVEL_PRICE} / 次 · 一天或两天后带回共享明信片，尚未拥有的园艺花种也会一起带回；没有每日任务。</p>${g.airport.destinations.map(d => `<article class="industry-recipe"><h4>${esc(d.name)}</h4><p>${d.hours / 24} 天</p><button class="primary small" data-airport="travel:${d.id}" ${m || busy || g.petals < TRAVEL_PRICE ? 'disabled' : ''}>出发</button></article>`).join('')}
      ${g.airport.destinations.length < MAX_DESTINATIONS ? `<form data-airport-form="destination"><label>记下你们去过的地方<input maxlength="24" required data-airport-field="destination" value="${esc(destinationName)}" placeholder="城市名称"></label><label>旅行时长<select data-airport-field="hours"><option value="24" ${destinationHours === '24' ? 'selected' : ''}>一天</option><option value="48" ${destinationHours === '48' ? 'selected' : ''}>两天</option></select></label><button class="pill" type="submit">添加目的地</button></form>` : ''}`;
  }
  const show = () => ctx.openInfo(body);
  document.addEventListener('input', e => {
    const el = e.target as HTMLInputElement, field = el.dataset.airportField;
    if (field === 'destination') destinationName = el.value;
    else if (field === 'hours') destinationHours = el.value;
    else if (field?.startsWith('note:')) drafts.set(field.slice(5), el.value);
  });
  document.addEventListener('submit', e => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-airport-form]');
    if (!form) return; e.preventDefault();
    const g = ctx.garden(); if (!g) return;
    const kind = form.dataset.airportForm!;
    const action: Action = kind === 'destination' ? { op: 'airportDestination', name: destinationName, hours: Number(destinationHours), expected: g.airport.nextDestination }
      : { op: 'airportPostcard', destination: kind.slice(5), text: drafts.get(kind.slice(5)) ?? g.airport.postcards.find(p => p.destination === kind.slice(5))?.notes[ctx.me()] ?? '' };
    void ctx.act([action], kind === 'destination' ? '目的地记下了' : '明信片留言保存了').then(ok => { if (ok) { destinationName = ''; show(); } });
  });
  document.addEventListener('click', e => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-airport]');
    if (!button || button.disabled) return;
    const g = ctx.garden(); if (!g) return;
    const [verb, ...rest] = button.dataset.airport!.split(':'), id = rest.join(':');
    if (verb === 'visit') ctx.visit();
    else if (verb === 'replay') { ctx.visit(); ctx.replay(); }
    else if (verb === 'build') ctx.construction();
    else if (verb === 'album') ctx.album();
    else if (verb === 'tab' && ['travel', 'imports', 'cards'].includes(id)) { tab = id as typeof tab; show(); }
    else {
      const action: Action | undefined = verb === 'travel' ? { op: 'airportTravel', destination: id, expected: g.airport.nextMission }
        : verb === 'import' ? { op: 'airportImport', item: id, expected: g.airport.nextMission } : verb === 'receive' ? { op: 'airportReceive', id: Number(id) } : undefined;
      if (action) void ctx.act([action], verb === 'receive' ? '欢迎回家' : '航班已经安排好了').then(ok => { if (ok) show(); });
    }
  });
  addNeeds(() => { const g = ctx.garden(); return g && airportVisible(g) ? [{ id: 'airport', priority: 14, tone: '', text: g.airport.mission?.kind === 'import' && g.airport.mission.arrivesAt <= ctx.now() ? '✈ 进口航班已抵达' : '✈ 查看机场', run: show }] : []; });
  return { show };
}
