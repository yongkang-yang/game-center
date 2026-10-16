// UI for building the manor (BD-211) and the farm (BD-201): the warehouse and building plan (in the shop's
// 扩建 tab and in the cottage blackboard's notice center), the site, the animals' cards and the farm's chips in
// 「花园需要你」. Everything goes through `act` like the rest of the garden.
import {
  type Garden, type Action, type MaterialId, type AnimalKind, type Built, MATERIALS, materialOf, warehouseCap, have,
  projectOf, availableProjects, remaining, stonesMissing, buildProgress, deliveredShare, isBuilt,
  ANIMALS, animalState, canMilk, hensOut, farmHas, hasFarm, farmNight, SELL_PRICE, HOUR,
} from './sim';
import { addNeeds, type Need } from './needs';

export interface ManorContext {
  garden: () => Garden | null;
  me: () => string;
  now: () => number;
  act: (actions: Action[], ok?: string, sound?: () => void) => Promise<boolean>;
  openInfo: (fn: () => string) => void;
  hideInfo: () => void;
  toast: (msg: string, kind?: '' | 'bad' | 'love', ms?: number) => void;
  openConstruction: () => void;
  openShop: (tab: 'land') => void;
  flyToIsland: (id: string) => void;
  sfx: { tap: () => void; coin: () => void; harvest: () => void };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const icon = (id: MaterialId | 'petals') => id === 'petals' ? '✿' : materialOf(id)!.icon;
const label = (id: MaterialId | 'petals') => id === 'petals' ? '花瓣' : materialOf(id)!.name;
const hoursLeft = (ms: number) => ms <= HOUR ? `${Math.max(1, Math.round(ms / 60_000))} 分钟` : `${Math.round(ms / HOUR)} 小时`;
const nick = (g: Garden, id: string) => g.members.find((m) => m.id === id)?.nick ?? 'TA';

export function setupManor(ctx: ManorContext) {
  // ---------- warehouse + building plan (shop tab and the notice board) ----------
  function warehouseHtml(g: Garden) {
    const known = new Set<string>(['wood', 'stone']);
    for (const p of availableProjects(g)) for (const id of Object.keys(p.materials)) known.add(id);
    if (g.expansion.site) for (const id of Object.keys(projectOf(g.expansion.site.project)!.materials)) known.add(id);
    if (isBuilt(g, 'farm')) known.add('egg');
    if (isBuilt(g, 'pigsty')) known.add('fertilizer');
    if (isBuilt(g, 'barn')) known.add('milk');
    if (isBuilt(g, 'sawmill')) known.add('plank');
    if (isBuilt(g, 'brick_kiln')) known.add('brick');
    const rows = MATERIALS.filter((m) => !m.soon && (known.has(m.id) || have(g.warehouse, m.id) > 0)).map((m) => {
      const n = have(g.warehouse, m.id), price = SELL_PRICE[m.id];
      return `<div class="mat"><span class="mat-i">${m.icon}</span><b>${m.name}</b><span class="mat-n">${n}<small>/${warehouseCap(g.warehouse, m.id)}</small></span>
        ${price && n ? `<button class="pill tiny" data-manor="sell:${m.id}">卖 1 个 ✿${price}</button>` : `<small class="muted">${m.from}</small>`}</div>`;
    }).join('');
    return `<h3 class="sec">仓库 · 两个人一起用</h3><div class="mats">${rows}</div>`;
  }
  function costLine(p: { petals: number; materials: Partial<Record<MaterialId, number>> }) {
    return [`✿ ${p.petals}`, ...Object.entries(p.materials).map(([id, n]) => `${icon(id as MaterialId)} ${n}`)].join(' · ');
  }
  function siteHtml(g: Garden, t: number) {
    const s = g.expansion.site!, p = projectOf(s.project)!, me = ctx.me();
    const stones = g.members.map((m) => `<span class="stone${s.stones[m.id] ? ' on' : ''}">${s.stones[m.id] ? '🪨' : '◌'} ${esc(m.nick)}</span>`).join('');
    let body = '';
    if (s.startedAt && s.readyAt) {
      body = `<p>正在施工，还要 <b>${hoursLeft(s.readyAt - t)}</b>。完工那天小黑板会庆祝 🎆</p>
        <div class="bar"><i style="width:${Math.round(buildProgress(s, t) * 100)}%"></i></div>`;
    } else {
      const left = remaining(s);
      const items = (Object.entries(left) as [MaterialId | 'petals', number][]).map(([id, n]) => {
        const mine = id === 'petals' ? g.petals : have(g.warehouse, id as MaterialId), k = Math.min(n, mine);
        // short of a material: say where it comes from, so an empty-looking garden isn't a dead end
        const from = id !== 'petals' && mine < n ? materialOf(id)?.from : '';
        return `<div class="need"><span>${icon(id)} ${label(id)} 还差 <b>${n}</b> <small class="muted">（有 ${mine}）</small>${from ? `<br><small class="muted">从哪来：${esc(from)}</small>` : ''}</span>
          <button class="primary small${k ? '' : ' off'}" data-manor="deliver:${id}:${n}" ${k ? '' : 'disabled'}>送 ${k || ''}</button></div>`;
      }).join('');
      body = `<div class="bar"><i style="width:${Math.round(deliveredShare(s) * 100)}%"></i></div>
        ${items || '<p>材料都送齐了</p>'}
        ${stonesMissing(g).length ? `<p class="muted">${stonesMissing(g).includes(me) ? '放下你的奠基石，' : `等 ${esc(nick(g, stonesMissing(g)[0]))} 也放一块奠基石，`}材料齐了就开工（大约 ${p.hours} 小时）</p>` : `<p class="muted">奠基石都放好了，材料一齐就开工（大约 ${p.hours} 小时）</p>`}`;
    }
    return `<div class="site"><h3>${esc(p.name)} · 工地</h3><p class="muted">${esc(p.blurb)}</p>
      <div class="stones">${stones}</div>
      ${!s.stones[me] ? `<button class="primary" data-manor="stone:${p.id}">放下我的奠基石</button>` : ''}
      ${body}</div>`;
  }
  function planHtml(g: Garden, t: number) {
    const parts: string[] = [];
    if (g.expansion.site) parts.push(siteHtml(g, t));
    else {
      const next = availableProjects(g);
      parts.push(next.length ? next.map((p) => `<div class="item"><div class="item-t"><b>${esc(p.name)}</b><small>${esc(p.blurb)}<br>需要 ${costLine(p)} · 工期约 ${p.hours} 小时</small></div>
        <button class="primary small" data-manor="stone:${p.id}">放奠基石开工</button></div>`).join('')
        : '<p class="muted">目前没有可开始的建设，先享受花园吧 ✿</p>');
      parts.push('<p class="muted small-print">两个人各放一块奠基石才能动工；材料谁都可以送，一点一点送也行。</p>');
    }
    if (g.expansion.built.length) parts.push(`<h3 class="sec">已完成</h3>${builtList(g.expansion.built)}`);
    return parts.join('');
  }
  const builtList = (list: Built[]) => `<ul class="built">${list.map((b) => `<li><b>${esc(projectOf(b.project)?.name ?? b.project)}</b> · ${fmt(b.at)} · ${b.names.filter(Boolean).map(esc).join(' & ')}</li>`).join('')}</ul>`;
  const fmt = (t: number) => { const d = new Date(t); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
  /** The shop's 扩建 tab: the building plan and the warehouse. */
  const shopHtml = () => { const g = ctx.garden(); return g ? `<div class="plan">${planHtml(g, ctx.now())}</div>${warehouseHtml(g)}` : ''; };
  const showPlan = () => ctx.openConstruction();

  // ---------- the farm's cards ----------
  function animalHtml(g: Garden, id: string, t: number) {
    const a = g.farm.animals.find((x) => x.id === id);
    if (!a) return '';
    const s = animalState(a, t), info = ANIMALS[a.kind];
    const feel = s.hungry ? '<span class="warn">饿了</span>，没什么精神' : s.happy ? '心情很好 ♪' : s.sleepy ? '有点无聊，想要人陪' : '挺好的';
    const btn = (k: string, text: string, on = true) => `<button class="primary small${on ? '' : ' off'}" data-manor="${k}" ${on ? '' : 'disabled'}>${text}</button>`;
    const acts = [btn(`feed:${a.kind}`, a.kind === 'hen' ? '撒谷子' : a.kind === 'pig' ? '倒猪食' : '添干草', animalState(a, t).fullness <= 0.6)];
    acts.push(btn(`pet:${a.id}`, a.kind === 'cow' ? '刷刷毛' : a.kind === 'pig' ? '挠挠背' : '摸摸'));
    if (a.kind === 'cow') acts.push(btn('milk', '挤奶', canMilk(g, t)));
    if (a.kind === 'pig') acts.push(btn('clean', `清理猪圈${g.farm.manure ? `（${g.farm.manure}）` : ''}`, g.farm.manure > 0));
    if (a.kind === 'hen' && hensOut(g, t)) acts.push(btn('herd', '赶回鸡舍'));
    const tip = a.kind === 'cow' ? '每天挤一次奶；吃饱、心情好的时候奶最多' : a.kind === 'pig' ? '定时喂，清理猪圈得到肥料；泥坑里打滚会开心' : '每天早上会在草丛里下蛋，去找找看；天黑要赶回鸡舍';
    return `<h3>${esc(a.name)}<small>${info.name}</small></h3>
      <div class="meters"><span>饱食</span><div class="bar"><i style="width:${Math.round(s.fullness * 100)}%"></i></div>
      <span>心情</span><div class="bar mood"><i style="width:${Math.round(s.mood * 100)}%"></i></div></div>
      <p>${feel}</p><div class="pet-actions">${acts.join('')}</div><p class="muted small-print">${tip}</p>`;
  }
  const showAnimal = (id: string) => ctx.openInfo(() => { const g = ctx.garden(); return g ? animalHtml(g, id, ctx.now()) : ''; });

  // ---------- actions ----------
  async function run(cmd: string) {
    const g = ctx.garden();
    if (!g) return;
    const [k, a, b] = cmd.split(':');
    switch (k) {
      case 'stone': await ctx.act([{ op: 'layStone', project: a as never }], '奠基石放好了', ctx.sfx.harvest); break;
      case 'deliver': {
        const have_ = a === 'petals' ? g.petals : have(g.warehouse, a as MaterialId);
        const n = Math.min(Number(b), have_);
        if (n > 0) await ctx.act([{ op: 'deliver', what: a as never, n }], `送去了 ${icon(a as MaterialId | 'petals')} ${n}`, ctx.sfx.coin);
        break;
      }
      case 'sell': await ctx.act([{ op: 'sell', what: a as MaterialId, n: 1 }], `卖掉了一个${label(a as MaterialId)}`, ctx.sfx.coin); break;
      case 'feed': await ctx.act([{ op: 'feedAnimals', kind: a as AnimalKind }], `${ANIMALS[a as AnimalKind].name}吃得很香`, ctx.sfx.tap); break;
      case 'pet': await ctx.act([{ op: 'petAnimal', id: a }], '它很开心', ctx.sfx.tap); break;
      case 'milk': await ctx.act([{ op: 'milk' }], '挤好了新鲜牛奶，放进了仓库 🥛', ctx.sfx.harvest); break;
      case 'clean': await ctx.act([{ op: 'cleanPen' }], '猪圈干净了，小猪去泥坑里打了个滚；肥料放进了仓库', ctx.sfx.tap); break;
      case 'herd': await ctx.act([{ op: 'herdHens' }], '母鸡们咯咯咯回窝了', ctx.sfx.tap); break;
      case 'fert': await ctx.act([{ op: 'fertilize', plot: Number(a) }], '施了一勺肥，这株一下长高了一截', ctx.sfx.tap); break;
    }
  }
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-manor]');
    if (b && !b.disabled) void run(b.dataset.manor!);
  });

  /** A tap on something on the farm, the building site or the plan board. */
  async function onPick(id: string) {
    const g = ctx.garden(), t = ctx.now();
    if (!g) return;
    const [k, rest] = [id.split(':')[0], id.slice(id.indexOf(':') + 1)];
    switch (k) {
      case 'plan': case 'site': showPlan(); return;
      case 'animal': showAnimal(rest); return;
      case 'egg': await ctx.act([{ op: 'collectEgg', id: rest }], '捡到一个鸡蛋 🥚', ctx.sfx.coin); return;
      case 'manure': await run('clean'); return;
      case 'milk': await run('milk'); return;
      case 'feed': await run(`feed:${rest}`); return;
      case 'herd': await run('herd'); return;
      case 'cup': {
        const cup = g.farm.cup;
        if (cup && cup.by !== ctx.me()) await ctx.act([{ op: 'drinkMilk' }], `${nick(g, cup.by)}给你留的热牛奶，暖暖的 🥛`, ctx.sfx.harvest);
        return;
      }
    }
    void t;
  }

  // ---------- 「花园需要你」 ----------
  addNeeds(() => {
    const g = ctx.garden();
    if (!g) return [];
    const t = ctx.now(), me = ctx.me(), out: Need[] = [];
    const s = g.expansion.site;
    if (s) {
      const p = projectOf(s.project)!;
      if (!s.stones[me]) out.push({ id: 'stone', tone: 'love', priority: 65, text: `🪨 ${Object.keys(s.stones).length ? 'TA 放下了奠基石，' : ''}${p.name}等你放一块奠基石`, run: showPlan });
      else if (!s.startedAt) {
        const left = remaining(s);
        const can = (Object.keys(left) as (MaterialId | 'petals')[]).some((id) => (id === 'petals' ? g.petals : have(g.warehouse, id as MaterialId)) > 0);
        if (can) out.push({ id: 'deliver', tone: '', priority: 35, text: `🧱 给${p.name}工地送材料（${Math.round(deliveredShare(s) * 100)}%）`, run: showPlan });
      } else if (s.readyAt) out.push({ id: 'building', tone: '', priority: 15, text: `🏗️ ${p.name}施工中 · 还要 ${hoursLeft(s.readyAt - t)}`, run: () => ctx.flyToIsland(p.island) });
    } else if (availableProjects(g).length && !g.expansion.built.length) {
      const p = availableProjects(g)[0];
      const ready = (Object.entries(p.materials) as [MaterialId, number][]).every(([id, n]) => have(g.warehouse, id) >= n) && g.petals >= p.petals;
      if (ready) out.push({ id: 'plan', tone: 'gold', priority: 45, text: `🪧 材料够了，可以开始盖${p.name}`, run: showPlan });
    }
    if (hasFarm(g)) {
      const hungry = (['hen', 'pig', 'cow'] as AnimalKind[]).filter((k) => g.farm.animals.some((a) => a.kind === k && animalState(a, t).hungry));
      if (hungry.length) out.push({ id: 'farmFeed', tone: 'warn', priority: 72, text: `🌾 ${hungry.map((k) => ANIMALS[k].name).join('、')}饿了 · 一键喂`, run: () => { void ctx.act(hungry.map((kind) => ({ op: 'feedAnimals', kind }) as Action), '都喂饱了', ctx.sfx.tap); } });
      if (g.farm.eggs.length) out.push({ id: 'eggs', tone: 'gold', priority: 48, text: `🥚 草丛里有 ${g.farm.eggs.length} 个鸡蛋 · 去找找`, run: () => ctx.flyToIsland('farm') });
      if (canMilk(g, t)) out.push({ id: 'milk', tone: 'gold', priority: 47, text: '🥛 奶牛可以挤奶了', run: () => { void run('milk'); } });
      if (farmHas(g, 'pen') && g.farm.manure >= 3) out.push({ id: 'pen', tone: '', priority: 30, text: `🐖 猪圈该清理了（${g.farm.manure}）`, run: () => { void run('clean'); } });
      if (hensOut(g, t)) out.push({ id: 'herd', tone: '', priority: 52, text: '🐔 天黑了，把鸡赶回鸡舍', run: () => { void run('herd'); } });
      const cup = g.farm.cup;
      if (cup && cup.by !== me) out.push({ id: 'cup', tone: 'love', priority: 88, text: `🥛 ${nick(g, cup.by)}给你留了一杯热牛奶`, run: () => { void onPick('cup'); } });
      else if (!cup && farmNight(g, t) && have(g.warehouse, 'milk') && g.members.length > 1) out.push({ id: 'leaveMilk', tone: 'love', priority: 20, text: '🥛 给 TA 留一杯热牛奶', run: () => { void ctx.act([{ op: 'leaveMilk' }], '倒了一杯热牛奶，放在门口等 TA', ctx.sfx.tap); } });
    }
    return out;
  });

  return { shopHtml, showPlan, onPick, builtList };
}
