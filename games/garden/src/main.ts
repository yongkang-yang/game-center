import './style.css';
import { World } from './scene/world';
import { buildPlant } from './scene/plants';
import {
  Garden, Action, Plant, SPECIES, SpeciesId, PLOTS, Stage, STAGE_NAMES, HOUR, speciesOf, apply, progress, isWet, isThirsty,
  partnerSummary, growthAt, GardenError,
} from './sim';
import { api, getPlayer, ApiError } from './net';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const me = getPlayer().id;
const CODE_KEY = 'garden:code';

// ---------- 3D ----------
const world = new World($('stage'));
const q = new URLSearchParams(location.search);
if (q.has('h')) { world.hourOverride = Number(q.get('h')); world.applyTime(true); }

// ---------- state ----------
let code = '';
let garden: Garden | null = null;
let offset = 0; // server clock - local clock
const now = () => Date.now() + offset;
try { code = localStorage.getItem(CODE_KEY) ?? ''; } catch { /* ignore */ }

function toast(msg: string, kind: '' | 'bad' | 'love' = '', ms = 3200) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

const ago = (t: number) => {
  const s = Math.max(0, (now() - t) / 1000);
  if (s < 90) return '刚刚';
  if (s < 3600) return `${Math.round(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.round(s / 3600)} 小时前`;
  return `${Math.round(s / 86400)} 天前`;
};
const nickOf = (id: string) => (id === me ? '你' : garden?.members.find((m) => m.id === id)?.nick ?? 'TA');
const partner = () => garden?.members.find((m) => m.id !== me) ?? null;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- rendering the garden ----------
const shown: string[] = Array(PLOTS).fill('');
function plantKey(p: Plant | null, t: number) {
  if (!p) return '';
  const pr = progress(p, t);
  // rebuild the model only when it visibly changes (stage, ~3% growth steps, thirst)
  return `${p.species}:${p.seed}:${pr.stage}:${Math.round(pr.t * 32)}:${isThirsty(p, t) ? 1 : 0}`;
}

function render() {
  if (!garden) return;
  const t = now();
  garden.plots.forEach((p, i) => {
    const key = plantKey(p, t);
    if (key !== shown[i]) {
      shown[i] = key;
      if (p) {
        const pr = progress(p, t);
        const { mesh, height } = buildPlant({ species: p.species, seed: p.seed, t: pr.t, stage: pr.stage, thirsty: isThirsty(p, t) });
        world.setPlant(i, mesh, height);
      } else world.setPlant(i, null);
    }
    world.setSoil(i, !p ? 'empty' : isWet(p, t) ? 'wet' : 'dry');
  });
  // one sign per plot: the newest
  const latest = new Map<number, Garden['signs'][number]>();
  for (const s of garden.signs) latest.set(s.plot, s);
  world.setSigns([...latest.values()].slice(-10).map((s) => ({ id: s.id, plot: s.plot, text: s.text, unread: !s.readBy.includes(me) })));
  renderHud();
  if (infoPlot >= 0) showInfo(infoPlot);
}

function renderHud() {
  if (!garden) return;
  $('gName').textContent = garden.name;
  const p = partner();
  $('gSub').innerHTML = p
    ? `和 <b>${esc(p.nick)}</b> 一起 · TA ${ago(p.lastSeen)}来过`
    : `等 TA 加入 · 配对码 <b class="mono">${code}</b>`;
  const unread = garden.signs.filter((s) => !s.readBy.includes(me)).length;
  $('unread').hidden = !unread;
  $('unread').textContent = String(unread);
}

// ---------- server sync ----------
let busy = false;
function adopt(reply: { garden: Garden; now: number }) {
  garden = reply.garden;
  offset = reply.now - Date.now();
  render();
}

async function refresh(quiet = true) {
  if (!code || busy) return;
  try { adopt(await api.get(code)); }
  catch (e) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) { forget(); openWelcome(e.message); }
    else if (!quiet) toast((e as Error).message, 'bad');
  }
}

/** Apply locally right away, then on the server (whose answer wins). */
async function act(actions: Action[], ok?: string) {
  if (!garden) return;
  const copy = structuredClone(garden);
  try { for (const a of actions) apply(copy, a, me, now()); }
  catch (e) { if (e instanceof GardenError) { toast(e.message, 'bad'); return; } throw e; }
  garden = copy;
  render();
  if (ok) toast(ok);
  busy = true;
  try { adopt(await api.act(code, actions)); }
  catch (e) { toast((e as Error).message, 'bad'); busy = false; await refresh(false); }
  busy = false;
}

function forget() {
  code = ''; garden = null;
  try { localStorage.removeItem(CODE_KEY); } catch { /* ignore */ }
}

// ---------- tools ----------
type Tool = 'look' | 'plant' | 'water' | 'sign' | 'dig';
let tool: Tool = 'look';
let seed: SpeciesId = 'tulip';
const HINTS: Record<Tool, string> = {
  look: '点一块地看看它的情况；拖动旋转小岛，滚轮或双指缩放',
  plant: '选好种子，点一块空地种下',
  water: '点一下或按住拖过几块地来浇水，一次能管 24 小时',
  sign: '点一块地，在旁边插一块留言木牌',
  dig: '点一株植物把它铲掉',
};
function setTool(t: Tool) {
  tool = t;
  document.querySelectorAll<HTMLButtonElement>('.tools button').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  $('seedBar').hidden = t !== 'plant';
  $('hint').textContent = HINTS[t];
  document.body.dataset.tool = t;
  if (t !== 'look') hideInfo();
}
document.querySelector('.tools')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tool]');
  if (b) setTool(b.dataset.tool as Tool);
});

function renderSeeds() {
  $('seedBar').innerHTML = SPECIES.map((s) => `
    <button class="seed${s.id === seed ? ' on' : ''}" data-seed="${s.id}">
      <span class="sw">${s.colors.slice(0, 3).map((c) => `<i style="background:${c}"></i>`).join('')}</span>
      <b>${s.name}</b><small>约 ${(s.hours / 24).toFixed(1)} 天开花</small>
    </button>`).join('');
}
$('seedBar').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-seed]');
  if (!b) return;
  seed = b.dataset.seed as SpeciesId;
  renderSeeds();
});
renderSeeds();

// ---------- plot info ----------
let infoPlot = -1;
function showInfo(i: number) {
  if (!garden) return;
  infoPlot = i;
  const p = garden.plots[i], t = now();
  let html = '';
  if (!p) {
    html = `<h3>空地</h3><p>这块地还空着。用<b>种花</b>工具种点什么吧。</p>`;
  } else {
    const sp = speciesOf(p.species), pr = progress(p, t);
    const wet = isWet(p, t);
    const left = (sp.hours - growthAt(p, t)) / 24;
    const status = pr.stage === 4 ? '开花了 ✿' : `${STAGE_NAMES[pr.stage]} · ${Math.round(pr.t * 100)}%`;
    const water = wet
      ? `土壤湿润，还能保持 <b>${Math.max(1, Math.round((p.wateredUntil - t) / HOUR))} 小时</b>`
      : `<span class="warn">口渴了</span>，${pr.stage === 4 ? '浇点水让花开得更精神' : '浇水后才会继续长'}`;
    const eta = pr.stage === 4 ? '' : `<p class="muted">保持每天浇水，大约还要 ${left < 1 ? '不到 1' : left.toFixed(1)} 天开花。</p>`;
    html = `<h3>${sp.name}<small>${status}</small></h3>
      <div class="bar"><i style="width:${Math.round(pr.t * 100)}%"></i></div>
      <p>${water}</p>${eta}
      <p class="muted">${nickOf(p.plantedBy)}在 ${ago(p.plantedAt)}种下${p.lastWateredBy ? `，上次是${nickOf(p.lastWateredBy)}浇的水` : ''}。</p>
      ${!wet ? `<button class="primary small" data-water="${i}">浇水</button>` : ''}`;
  }
  const signs = garden.signs.filter((s) => s.plot === i).slice(-3).reverse();
  if (signs.length) html += `<div class="mini-signs">${signs.map((s) => `<div class="note"><b>${esc(nickOf(s.by))}</b> · ${ago(s.at)}<div>${esc(s.text)}</div></div>`).join('')}</div>`;
  $('infoBody').innerHTML = html;
  $('info').hidden = false;
  const unread = signs.filter((s) => !s.readBy.includes(me)).map((s) => s.id);
  if (unread.length) act([{ op: 'read', ids: unread }]);
}
function hideInfo() { infoPlot = -1; $('info').hidden = true; }
$('infoClose').addEventListener('click', hideInfo);
$('info').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-water]');
  if (b) waterPlots([Number(b.dataset.water)]);
});

// ---------- interacting with the island ----------
function waterPlots(list: number[]) {
  if (!garden) return;
  const t = now();
  const todo = [...new Set(list)].filter((i) => garden!.plots[i]);
  if (!todo.length) { toast('这里还没有种东西'); return; }
  const need = todo.filter((i) => garden!.plots[i]!.wateredUntil < t + 6 * HOUR);
  if (!need.length) { toast('土还很湿，不用再浇啦'); return; }
  need.forEach((i) => world.splash(i));
  act([{ op: 'water', plots: need }], need.length > 1 ? `浇了 ${need.length} 株` : '浇好了');
}

let signPlot = -1, digPlot = -1;
function plotAction(i: number) {
  if (!garden) return;
  const p = garden.plots[i];
  switch (tool) {
    case 'look': showInfo(i); break;
    case 'plant':
      if (p) { toast('这里已经种了东西'); return; }
      act([{ op: 'plant', plot: i, species: seed, seed: Math.floor(Math.random() * 1e9) }], `种下了${speciesOf(seed).name}，记得浇水`);
      break;
    case 'water': waterPlots([i]); break;
    case 'sign':
      signPlot = i;
      $('signWhere').textContent = p ? `插在这株${speciesOf(p.species).name}旁边` : '插在这块空地旁边';
      ($('signText') as HTMLTextAreaElement).value = '';
      $('signCount').textContent = '0 / 80';
      $('signModal').hidden = false;
      setTimeout(() => $('signText').focus(), 50);
      break;
    case 'dig':
      if (!p) { toast('这里本来就是空的'); return; }
      digPlot = i;
      $('digText').textContent = `这株${speciesOf(p.species).name}是${nickOf(p.plantedBy)}种的，铲掉就没有了。`;
      $('digModal').hidden = false;
      break;
  }
}

const canvas = world.renderer.domElement;
let down: { x: number; y: number; id: number; painting: boolean; plots: number[] } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  const hit = world.pick(e.clientX, e.clientY);
  // dragging across plots with the watering can waters them all, instead of rotating the view
  const painting = tool === 'water' && hit?.kind === 'plot';
  down = { x: e.clientX, y: e.clientY, id: e.pointerId, painting, plots: painting ? [hit!.plot] : [] };
  if (painting) { world.controls.enabled = false; world.highlight(hit!.plot); }
});
canvas.addEventListener('pointermove', (e) => {
  if (down?.painting && e.pointerId === down.id) {
    const hit = world.pick(e.clientX, e.clientY);
    if (hit?.kind === 'plot' && !down.plots.includes(hit.plot)) { down.plots.push(hit.plot); world.highlight(hit.plot); }
    return;
  }
  if (!down && e.pointerType === 'mouse') {
    const hit = world.pick(e.clientX, e.clientY);
    world.highlight(tool !== 'look' || hit ? hit?.plot ?? -1 : -1);
    canvas.style.cursor = hit ? 'pointer' : '';
  }
});
const up = (e: PointerEvent) => {
  if (!down || e.pointerId !== down.id) return;
  const d = down; down = null;
  world.controls.enabled = true;
  if (d.painting) { waterPlots(d.plots); return; }
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return; // that was a drag to rotate
  const hit = world.pick(e.clientX, e.clientY);
  if (!hit) { hideInfo(); return; }
  if (hit.kind === 'sign' && (tool === 'look' || tool === 'sign')) { openBoard(hit.id); return; }
  plotAction(hit.plot);
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);

// ---------- signs & message board ----------
$('signText').addEventListener('input', () => { $('signCount').textContent = `${($('signText') as HTMLTextAreaElement).value.length} / 80`; });
$('signOk').addEventListener('click', () => {
  const text = ($('signText') as HTMLTextAreaElement).value.trim();
  if (!text) { toast('写点什么吧', 'bad'); return; }
  $('signModal').hidden = true;
  act([{ op: 'sign', plot: signPlot, text, id: crypto.randomUUID().slice(0, 12) }], 'TA 下次打开就能看到', );
});

function openBoard(focus?: string) {
  if (!garden) return;
  const list = [...garden.signs].reverse();
  $('boardList').innerHTML = list.length
    ? list.map((s) => `<div class="note${s.readBy.includes(me) ? '' : ' new'}${s.id === focus ? ' focus' : ''}">
        <div class="meta"><b>${esc(nickOf(s.by))}</b> · ${ago(s.at)}${garden!.plots[s.plot] ? ` · ${speciesOf(garden!.plots[s.plot]!.species).name}旁` : ''}</div>
        <div class="text">${esc(s.text)}</div></div>`).join('')
    : '<p class="muted">还没有留言。用<b>留言</b>工具在花园里插一块小木牌吧。</p>';
  $('boardModal').hidden = false;
  const unread = garden.signs.filter((s) => !s.readBy.includes(me)).map((s) => s.id);
  if (unread.length) act([{ op: 'read', ids: unread }]);
  $('boardList').querySelector('.focus')?.scrollIntoView({ block: 'center' });
}
$('btnBoard').addEventListener('click', () => openBoard());

$('digOk').addEventListener('click', () => {
  $('digModal').hidden = true;
  act([{ op: 'clear', plot: digPlot }], '铲掉了');
});

// ---------- pairing ----------
const joinLink = () => new URL(`?join=${code}`, location.href.split('?')[0]).href;
$('btnCode').addEventListener('click', () => {
  $('codeBig').textContent = code;
  ($('joinLink') as HTMLInputElement).value = joinLink();
  $('codeModal').hidden = false;
});
$('copyLink').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(joinLink()); toast('链接已复制，发给 TA 吧'); }
  catch { ($('joinLink') as HTMLInputElement).select(); }
});

function openWelcome(err?: string, joinCode?: string) {
  $('hud').hidden = true;
  $('welcome').hidden = false;
  $('welcomeErr').hidden = !err;
  if (err) $('welcomeErr').textContent = err;
  if (joinCode) { switchTab('join'); ($('jCode') as HTMLInputElement).value = joinCode; }
}
function switchTab(t: 'create' | 'join') {
  document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('createForm').hidden = t !== 'create';
  $('joinForm').hidden = t !== 'join';
}
document.querySelector('.tabs')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
  if (b) switchTab(b.dataset.tab as 'create' | 'join');
});

async function enter(reply: { garden: Garden; now: number; code?: string }, fresh: 'created' | 'joined' | null) {
  if (reply.code) code = reply.code;
  try { localStorage.setItem(CODE_KEY, code); } catch { /* ignore */ }
  history.replaceState(null, '', location.pathname + (q.has('h') ? `?h=${q.get('h')}` : ''));
  $('welcome').hidden = true;
  $('hud').hidden = false;
  adopt(reply);
  const mine = garden!.members.find((m) => m.id === me);
  const summary = mine ? partnerSummary(garden!, me, mine.lastSeen) : null;
  if (fresh === 'created') { $('btnCode').click(); }
  else if (fresh === 'joined') toast(`欢迎来到「${garden!.name}」`, 'love', 4500);
  else if (summary) toast(summary, 'love', 6000);
  const unread = garden!.signs.filter((s) => !s.readBy.includes(me)).length;
  if (unread && !fresh) setTimeout(() => toast(`有 ${unread} 条新留言，点右上角的留言板看看`, 'love', 5000), 900);
  act([{ op: 'seen' }]);
}

$('createForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nick = ($('cNick') as HTMLInputElement).value.trim();
  if (!nick) return;
  try { await enter(await api.create(($('cName') as HTMLInputElement).value.trim(), nick), 'created'); }
  catch (err) { $('welcomeErr').textContent = (err as Error).message; $('welcomeErr').hidden = false; }
});
$('joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const c = ($('jCode') as HTMLInputElement).value.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const nick = ($('jNick') as HTMLInputElement).value.trim();
  if (!c || !nick) return;
  try { await enter(await api.join(c, nick), 'joined'); }
  catch (err) { $('welcomeErr').textContent = (err as Error).message; $('welcomeErr').hidden = false; }
});

for (const m of document.querySelectorAll<HTMLElement>('.modal')) {
  m.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-close]') || (e.target === m && m.id !== 'welcome')) m.hidden = true;
  });
}
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).matches('input, textarea')) return;
  const keys: Record<string, Tool> = { '1': 'look', '2': 'plant', '3': 'water', '4': 'sign', '5': 'dig' };
  if (keys[e.key]) setTool(keys[e.key]);
  if (e.key === 'Escape') { document.querySelectorAll<HTMLElement>('.modal:not(#welcome)').forEach((m) => { m.hidden = true; }); hideInfo(); }
});

// ---------- loop ----------
let last = performance.now();
function frame(t: number) {
  world.update(Math.min(0.1, (t - last) / 1000));
  last = t;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 20_000);
setInterval(render, 60_000); // growth and thirst move with the clock
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });

// ---------- boot ----------
(async () => {
  $('btnHome').hidden = !location.pathname.startsWith('/garden');
  setTool('look');
  const joinCode = q.get('join')?.toUpperCase().replace(/[^0-9A-Z]/g, '');
  try {
    if (joinCode && joinCode !== code) { openWelcome(undefined, joinCode); return; }
    if (!code) { openWelcome(); return; }
    await enter(await api.get(code), null);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) { forget(); openWelcome(e.message); }
    else openWelcome((e as Error).message);
  } finally {
    $('loading').classList.add('gone');
  }
})();

(window as unknown as { garden: unknown }).garden = { world, get state() { return garden; }, act, setTool, plotAction, refresh };
void (0 as unknown as Stage);
