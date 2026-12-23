// UI for building the manor (BD-211) and the farm (BD-201): the building plan (the cottage blackboard's
// 建设 page), the site, the animals' cards and the farm's chips in
// 「花园需要你」. Everything goes through `act` like the rest of the garden.
import {
  type Garden, type Action, type MaterialId, type AnimalKind, materialOf, have,
  projectOf, availableProjects, remaining, stonesMissing, buildProgress, deliveredShare,
  ANIMALS, animalState, canMilk, hensOut, farmHas, hasFarm, farmNight, HOUR,
} from './sim';
import { homeProject, homeLv3Milestones, homeTierLabel, manorLv3Project, MANOR_LV3_OPTIONAL } from './home-expansion';
import { activeSites, isBuilt, homeSubproject, siteUsesSharedFoundation, type ProjectInfo, type Site } from './expansion';
import { affordable, byRegion, nextStep, projectCosts, recommendedProject, waitingProjects, type CostLine, type GuideStep } from './construction-guide';
import { goalHtml, homeGoal, LEVEL_TAG, towardsNextLevel } from './home-goal';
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
  function costLine(p: { petals: number; materials: Partial<Record<MaterialId, number>> }) {
    return [`✿ ${p.petals}`, ...Object.entries(p.materials).map(([id, n]) => `${icon(id as MaterialId)} ${n}`)].join(' · ');
  }
  function siteHtml(g: Garden, s: Site, t: number) {
    const p = projectOf(s.project)!, me = ctx.me();
    const shared = siteUsesSharedFoundation(s);
    const missing = stonesMissing(g, s);
    const stones = !shared ? '' : g.members.map((m) => `<span class="stone${s.stones[m.id] ? ' on' : ''}">${s.stones[m.id] ? '🪨' : '◌'} ${esc(m.nick)}</span>`).join('');
    let body = '';
    if (s.startedAt && s.readyAt) {
      body = `<p>正在施工，还要 <b>${hoursLeft(s.readyAt - t)}</b>。完工后可以在「纪事」里回看。</p>
        <div class="bar"><i style="width:${Math.round(buildProgress(s, t) * 100)}%"></i></div>`;
    } else {
      const left = remaining(s);
      const items = (Object.entries(left) as [MaterialId | 'petals', number][]).map(([id, n]) => {
        const mine = id === 'petals' ? g.petals : have(g.warehouse, id as MaterialId), k = Math.min(n, mine);
        // short of a material: say where it comes from, so an empty-looking garden isn't a dead end
        const from = id !== 'petals' && mine < n ? materialOf(id)?.from : '';
        return `<div class="need"><span>${icon(id)} ${label(id)} 还差 <b>${n}</b> <small class="muted">（有 ${mine}）</small>${from ? `<br><small class="muted">从哪来：${esc(from)}</small>` : ''}</span>
          <button class="primary small${k ? '' : ' off'}" data-manor="deliver:${p.id}:${id}:${n}" ${k ? '' : 'disabled'}>送 ${k || ''}</button></div>`;
      }).join('');
      body = `<div class="bar"><i style="width:${Math.round(deliveredShare(s) * 100)}%"></i></div>
        ${items || '<p>材料都送齐了</p>'}
        ${missing.length ? `<p class="muted">${missing.includes(me) ? '放下你的奠基石，' : `等 ${esc(nick(g, missing[0]))} 也放一块奠基石，`}材料齐了就开工（大约 ${p.hours} 小时）</p>` : `<p class="muted">${!shared ? '子工程无需再次双人奠基，' : '奠基石都放好了，'}材料一齐就开工（大约 ${p.hours} 小时）</p>`}`;
    }
    return `<div class="site"><h3>${esc(p.name)} · 工地</h3><p class="muted">${esc(p.blurb)}</p>
      <div class="stones">${stones}</div>
      ${!s.startedAt && shared && !Object.hasOwn(s.stones, me) ? `<button class="primary" data-manor="stone:${p.id}">放下我的奠基石</button>` : ''}
      ${body}</div>`;
  }
  function costChips(costs: CostLine[]) {
    return costs.map(c => {
      const ok = c.have >= c.need;
      return `<span class="cost${ok ? ' ok' : ' short'}" title="${label(c.id)}：需要 ${c.need}，现在有 ${c.have}">${icon(c.id)} ${ok ? c.need : `${c.have}/${c.need}`}</span>`;
    }).join('');
  }
  const startLabel = (p: ProjectInfo) => homeSubproject(p.id) ? '开始子工程' : '放奠基石开工';
  function guideHtml(step: GuideStep) {
    const p = step.project;
    const button = p && step.kind === 'start' ? `<button class="primary small" data-manor="stone:${p.id}">${startLabel(p)}</button>`
      : p && step.kind === 'stone' ? `<button class="primary small" data-manor="stone:${p.id}">放下我的奠基石</button>` : '';
    return `<section class="plan-guide is-${step.kind}" aria-label="建设的下一步"><div><small>下一步</small><b>${esc(step.title)}</b>${step.detail ? `<span>${esc(step.detail)}</span>` : ''}</div>${button}</section>`;
  }
  function progressHtml(g: Garden) {
    const goal = homeGoal(g);
    const tier = homeTierLabel(g);
    if (goal) return `<div class="plan-progress"><b>现在是${tier}</b></div>${goalHtml(goal)}`;
    const step = (done: boolean, name: string) => `<span class="plan-step${done ? ' done' : ''}">${done ? '✓' : '○'} ${name}</span>`;
    const steps = MANOR_LV3_OPTIONAL.map(id => step(isBuilt(g, id), projectOf(id)!.name));
    return `<div class="plan-progress"><b>${tier}</b>${steps.join('')}</div>`;
  }
  function projectCard(g: Garden, p: ProjectInfo, recommended: boolean) {
    const costs = projectCosts(g, p), ready = affordable(costs);
    return `<div class="item plan-card${recommended ? ' rec' : ''}${ready ? ' ready' : ''}"><div class="item-t">
      <b>${esc(p.name)}${recommended ? `<em class="plan-tag">${ready ? '可以开工' : '建议先建'}</em>` : ''}${towardsNextLevel(g, p.id) ? `<em class="plan-tag goal-tag">${LEVEL_TAG(g)}</em>` : ''}</b>
      <small>${esc(p.blurb)}</small>
      <span class="plan-costs">${costChips(costs)}<span class="cost time">⏱ 约 ${p.hours} 小时</span></span>
      </div>
      <button class="primary small" data-manor="stone:${p.id}">${startLabel(p)}</button></div>`;
  }
  function planHtml(g: Garden, t: number) {
    const parts: string[] = [guideHtml(nextStep(g, ctx.me(), t)), progressHtml(g)];
    const sites = activeSites(g.expansion);
    if (sites.length) parts.push('<h3 class="sec">正在建设</h3>', ...sites.map(site => siteHtml(g, site, t)));
    const next = availableProjects(g);
    if (next.length) {
      const rec = recommendedProject(g, next);
      const groups = byRegion(next);
      parts.push(`<h3 class="sec">可以开始<small>${next.length} 项</small></h3>`);
      for (const group of groups) {
        if (groups.length > 1) parts.push(`<h4 class="plan-region">${group.label}</h4>`);
        parts.push(`<div class="plan-list">${group.items.map(p => projectCard(g, p, p === rec)).join('')}</div>`);
      }
      parts.push('<p class="muted small-print">需要奠基的工程由每位成员各放一块奠基石，子工程可以由一人发起。材料谁都可以分批送，不必一次凑齐。</p>');
    }
    const waiting = waitingProjects(g);
    if (waiting.length) parts.push(`<h3 class="sec">还在准备</h3><ul class="plan-waiting">${waiting.map(w => `<li><b>${esc(w.name)}</b><span>${esc(w.reason)}</span></li>`).join('')}</ul>`);
    // finished projects are kept in 纪念册 › 扩建; here just a count
    if (g.expansion.built.length) parts.push(`<p class="muted small-print">已经建成 ${g.expansion.built.length} 处，在「纪念册 · 扩建」里回看。</p>`);
    return parts.join('');
  }
  const builtList = (g: Garden) => {
    const milestones = homeLv3Milestones(g);
    const entries = g.expansion.built.map(b => ({
      at: b.at, names: b.names, title: milestones.find(m => m.id === `built:${b.project}:${b.at}`)?.title ?? projectOf(b.project)?.name ?? b.project,
    }));
    entries.unshift(...milestones.filter(m => m.kind === 'foundation'));
    entries.sort((a, b) => a.at - b.at);
    return `<ul class="built">${entries.map(b => `<li><b>${esc(b.title)}</b> · ${fmt(b.at)} · ${b.names.filter(Boolean).map(esc).join(' & ')}</li>`).join('')}</ul>`;
  };
  const fmt = (t: number) => { const d = new Date(t); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
  /** The blackboard's 建设 page: the building site or the projects that can start, and what is built. */
  const planPageHtml = () => { const g = ctx.garden(); return g ? `<div class="plan">${planHtml(g, ctx.now())}</div>` : ''; };
  const showPlan = () => ctx.openConstruction();
  const goalText = (g: Garden, name: string) => {
    const goal = homeGoal(g);
    return goal ? `🪧 主岛${goal.level === 2 ? '二级' : '三级'}还差 ${goal.total - goal.done} 项 · 下一步：${name}` : `🪧 下一个建设：${name} · 看看还差什么`;
  };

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
    const [k, a, b, count] = cmd.split(':');
    switch (k) {
      case 'stone': {
        const project = projectOf(a);
        if (project) await ctx.act([{ op: 'layStone', project: project.id }], homeSubproject(project.id) ? '子工程已发起' : '奠基石放好了', ctx.sfx.harvest);
        break;
      }
      case 'deliver': {
        const project = projectOf(a);
        const what = b as MaterialId | 'petals';
        const stock = what === 'petals' ? g.petals : have(g.warehouse, what);
        const n = Math.min(Number(count), stock);
        if (project && n > 0) await ctx.act([{ op: 'deliver', project: project.id, what, n }], `送去了 ${icon(what)} ${n}`, ctx.sfx.coin);
        break;
      }
      case 'sell': await ctx.act([{ op: 'sell', what: a as MaterialId, n: 1 }], `卖掉了一个${label(a as MaterialId)}`, ctx.sfx.coin); break;
      case 'feed': await ctx.act([{ op: 'feedAnimals', kind: a as AnimalKind }], `${ANIMALS[a as AnimalKind].name}吃得很香`, ctx.sfx.tap); break;
      case 'pet': await ctx.act([{ op: 'petAnimal', id: a }], '它很开心', ctx.sfx.tap); break;
      case 'milk': await ctx.act([{ op: 'milk' }], '挤好了新鲜牛奶，放进了仓库 🥛', ctx.sfx.harvest); break;
      case 'clean': await ctx.act([{ op: 'cleanPen' }], '猪圈干净了，小猪去泥坑里打了个滚；肥料放进了仓库', ctx.sfx.tap); break;
      case 'herd': await ctx.act([{ op: 'herdHens' }], '母鸡们咯咯咯回窝了', ctx.sfx.tap); break;
      case 'herb': await ctx.act([{ op: 'fertilize', plot: Number(a), with: 'spirit_herb' }], '敷上一片灵草，这株一下窜高了一大截', ctx.sfx.tap); break;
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
    for (const s of activeSites(g.expansion)) {
      const p = projectOf(s.project)!;
      if (!s.startedAt && stonesMissing(g, s).includes(me)) out.push({ id: `stone:${p.id}`, tone: 'love', priority: 65, text: `🪨 ${Object.keys(s.stones).length ? 'TA 放下了奠基石，' : ''}${p.name}等你放一块奠基石`, run: showPlan });
      else if (!s.startedAt) {
        const left = remaining(s);
        const can = (Object.keys(left) as (MaterialId | 'petals')[]).some((id) => (id === 'petals' ? g.petals : have(g.warehouse, id as MaterialId)) > 0);
        if (can) out.push({ id: `deliver:${p.id}`, tone: '', priority: 35, text: `🧱 给${p.name}工地送材料（${Math.round(deliveredShare(s) * 100)}%）`, run: showPlan });
        else if (manorLv3Project(p.id)) out.push({
          id: `deliver:${p.id}`, tone: '', priority: 30,
          text: Object.keys(left).length ? `🧱 ${p.name}还需要材料 · 查看来源` : `🪨 ${p.name}的材料已齐 · 等另一块奠基石`,
          run: showPlan,
        });
      } else if (s.readyAt) out.push({ id: `building:${p.id}`, tone: '', priority: 15, text: `🏗️ ${p.name}施工中 · 还要 ${hoursLeft(s.readyAt - t)}`, run: () => ctx.flyToIsland(p.island) });
    }
    const available = availableProjects(g);
    const p = available.find(p => p.id === 'home_final_land' || p.id === 'home_landscape')
      ?? available.find(p => p.id.startsWith('runway_') || homeProject(p.id))
      ?? (!g.expansion.built.length ? available[0] : undefined);
    const ready = !!p && affordable(projectCosts(g, p));
    if (p && (ready || manorLv3Project(p.id))) out.push({
      id: 'plan', tone: ready ? 'gold' : '', priority: 45,
      text: ready ? `🪧 材料够了，可以开始盖${p.name}` : `🪧 ${p.name}可以发起 · 材料可分批送`,
      run: showPlan,
    });
    else {
      // Any other startable project: a gold chip once it is paid for, or a quiet pointer when nothing is being built.
      const rec = recommendedProject(g, available);
      if (rec && affordable(projectCosts(g, rec))) out.push({ id: 'plan', tone: 'gold', priority: 45, text: `🪧 材料够了，可以开始盖${rec.name}`, run: showPlan });
      else if (rec && !activeSites(g.expansion).length) out.push({ id: 'plan', tone: '', priority: 18, text: goalText(g, rec.name), run: showPlan });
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

  return { planHtml: planPageHtml, showPlan, onPick, builtList };
}
