import { devicePrompt } from '../../../lib/identity-client';
import './style.css';
import LEVELS_RAW from './levels.json';
import { LevelData, Puzzle, fromLevel, starsFor } from './board';
import { CHAPTERS, PER_CHAPTER, SKINS, chapterOf, isChallenge, clearReward, STAR_COINS, HINT_COST, START_COINS } from './chapters';
import { getPlayer, setPlayer, syncCode, playerFromCode, cloudLoad, cloudSave, Player } from './cloud';

const LEVELS = LEVELS_RAW as LevelData[];
const TOTAL = LEVELS.length;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- save ----------
interface Save {
  v: 1;
  stars: number[];   // per level, 0 = not cleared
  best: number[];    // fewest moves per level, 0 = none
  coins: number;
  skin: string;
  owned: string[];
  level: number;     // levels cleared (for the server's summary column)
  hints: number;
}
const SAVE_KEY = 'woodslide:save';
const fresh = (): Save => ({ v: 1, stars: Array(TOTAL).fill(0), best: Array(TOTAL).fill(0), coins: START_COINS, skin: 'pine', owned: ['pine'], level: 0, hints: 0 });

function normalise(d: Partial<Save> | null | undefined): Save {
  const s = fresh();
  if (!d || d.v !== 1) return s;
  for (let i = 0; i < TOTAL; i++) { s.stars[i] = d.stars?.[i] ?? 0; s.best[i] = d.best?.[i] ?? 0; }
  s.coins = d.coins ?? s.coins;
  s.owned = Array.from(new Set(['pine', ...(d.owned ?? [])]));
  s.skin = d.skin && s.owned.includes(d.skin) ? d.skin : 'pine';
  s.hints = d.hints ?? 0;
  s.level = s.stars.filter((x) => x > 0).length;
  return s;
}

let save: Save = fresh();
let savedAt = 0;
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) { const o = JSON.parse(raw); save = normalise(o.data); savedAt = o.savedAt ?? 0; }
} catch { /* fresh start */ }

let dirty = false;
function persist() {
  save.level = save.stars.filter((x) => x > 0).length;
  savedAt = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ savedAt, data: save })); } catch { /* ignore */ }
  dirty = true;
  scheduleUpload();
  renderStats();
}

const totalStars = () => save.stars.reduce((a, b) => a + b, 0);
const chapterStars = (c: number) => save.stars.slice(c * PER_CHAPTER, (c + 1) * PER_CHAPTER).reduce((a, b) => a + b, 0);
const chapterCleared = (c: number) => save.stars.slice(c * PER_CHAPTER, (c + 1) * PER_CHAPTER).filter((x) => x > 0).length;
const chapterOpen = (c: number) => c === 0 || (totalStars() >= CHAPTERS[c].need && chapterCleared(c - 1) >= 15);

/** Levels open up to two past the first unsolved one, so a stuck player can skip ahead a little. Challenge needs all 19. */
function levelOpen(i: number) {
  const c = chapterOf(i);
  if (!chapterOpen(c)) return false;
  const start = c * PER_CHAPTER;
  if (isChallenge(i)) return chapterCleared(c) >= PER_CHAPTER - 1 || save.stars[i] > 0;
  let skipped = 0;
  for (let j = start; j < i; j++) if (!save.stars[j]) skipped++;
  return save.stars[i] > 0 || skipped <= 2;
}

function nextLevel(): number {
  for (let i = 0; i < TOTAL; i++) if (!save.stars[i] && levelOpen(i)) return i;
  for (let i = 0; i < TOTAL; i++) if (save.stars[i] < 3 && levelOpen(i)) return i;
  return 0;
}

// ---------- toasts ----------
function toast(msg: string, ms = 2200) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

// ---------- screens ----------
type Screen = 'home' | 'chapter' | 'play';
let screen: Screen = 'home';
let currentChapter = 0;

function show(s: Screen) {
  screen = s;
  for (const id of ['home', 'chapter', 'play'] as const) $(id).hidden = id !== s;
  $('btnBack').hidden = s === 'home';
  $('btnHome').hidden = s !== 'home' || !location.pathname.startsWith('/woodslide');
  document.body.dataset.screen = s;
  if (s === 'home') renderHome();
  if (s === 'chapter') renderChapter();
}

function renderStats() {
  $('starCount').textContent = String(totalStars());
  $('coinCount').textContent = String(save.coins);
  document.body.dataset.skin = save.skin;
  $('hintCost').textContent = `${HINT_COST}`;
}

const starStr = (n: number, of = 3) => '★'.repeat(n) + '☆'.repeat(of - n);

function renderHome() {
  const nx = nextLevel();
  $('btnContinue').textContent = save.level === 0 ? '开始 · 第 1 关' : `继续 · 第 ${nx + 1} 关`;
  $('chapterList').innerHTML = CHAPTERS.map((c, i) => {
    const open = chapterOpen(i), stars = chapterStars(i), cleared = chapterCleared(i);
    const lockText = i > 0 && chapterCleared(i - 1) < 15 ? `先通过上一章 15 关` : `需要 ${c.need} ★`;
    return `<button class="ch-card${open ? '' : ' locked'}" data-ch="${i}" style="--wood:${c.wood}">
      <span class="ch-no">${i + 1}</span>
      <span class="ch-body">
        <span class="ch-name">${c.name}</span>
        <span class="ch-meta">${c.n}×${c.n} · ${open ? `${cleared}/20 关` : lockText}</span>
        <span class="ch-bar"><i style="width:${(stars / 60) * 100}%"></i></span>
      </span>
      <span class="ch-stars">${open ? `<b>★</b> ${stars}<small>/60</small>` : '<span class="lock">🔒</span>'}</span>
    </button>`;
  }).join('');
}

function renderChapter() {
  const c = CHAPTERS[currentChapter];
  $('chTitle').textContent = `第 ${currentChapter + 1} 章 · ${c.name}`;
  $('chSub').textContent = `${c.n}×${c.n} 棋盘 · ${chapterStars(currentChapter)}/60 ★ · 第 20 关是挑战关，金币三倍`;
  const start = currentChapter * PER_CHAPTER;
  let html = '';
  for (let i = start; i < start + PER_CHAPTER; i++) {
    const open = levelOpen(i), st = save.stars[i];
    html += `<button class="lv${open ? '' : ' locked'}${st ? ' done' : ''}${isChallenge(i) ? ' challenge' : ''}" data-lv="${i}" ${open ? '' : 'disabled'}>
      <span class="lv-no">${isChallenge(i) ? '👑' : i + 1}</span>
      <span class="lv-st">${open ? starStr(st) : '🔒'}</span>
      <span class="lv-min">${LEVELS[i].min} 步</span>
    </button>`;
  }
  $('levelGrid').innerHTML = html;
}

$('chapterList').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.ch-card');
  if (!b) return;
  const i = Number(b.dataset.ch);
  if (!chapterOpen(i)) { toast(i > 0 && chapterCleared(i - 1) < 15 ? '先在上一章通过 15 关' : `还差 ${CHAPTERS[i].need - totalStars()} 颗星解锁`); return; }
  currentChapter = i;
  show('chapter');
});
$('levelGrid').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.lv');
  if (!b || b.hasAttribute('disabled')) return;
  startLevel(Number(b.dataset.lv));
});
$('btnContinue').addEventListener('click', () => startLevel(nextLevel()));
$('btnBack').addEventListener('click', () => {
  if (screen === 'play') { currentChapter = chapterOf(levelIdx); show('chapter'); } else show('home');
});

// ---------- play ----------
let levelIdx = 0;
let puzzle: Puzzle;
let state: Uint8Array;
let history: Uint8Array[] = [];
let won = false;
let hint: { block: number; to: number } | null = null;
const blockEls: HTMLElement[] = [];
const board = $('board');

function toneFor(i: number) { return 0.9 + (((i * 7919 + levelIdx * 31) % 23) / 23) * 0.2; }

function startLevel(i: number) {
  levelIdx = i;
  puzzle = fromLevel(LEVELS[i]);
  state = Uint8Array.from(puzzle.blocks.map((b) => (b.h ? b.x : b.y)));
  history = [];
  won = false;
  hint = null;
  const c = CHAPTERS[chapterOf(i)];
  $('lvTitle').textContent = isChallenge(i) ? `第 ${i + 1} 关 · 挑战` : `第 ${i + 1} 关`;
  $('lvSub').textContent = `${c.name} · 最少 ${LEVELS[i].min} 步${save.best[i] ? ` · 最好 ${save.best[i]} 步` : ''}`;
  buildBoard();
  show('play');
  layoutBoard();
  updateCounter();
}

function buildBoard() {
  board.innerHTML = '';
  blockEls.length = 0;
  board.style.setProperty('--n', String(puzzle.n));
  const exit = document.createElement('div');
  exit.className = 'exit';
  exit.style.setProperty('--y', String(puzzle.exit));
  exit.innerHTML = '<span>›</span>';
  board.appendChild(exit);
  const ghost = document.createElement('div');
  ghost.className = 'ghost';
  ghost.hidden = true;
  board.appendChild(ghost);
  puzzle.blocks.forEach((b, i) => {
    const el = document.createElement('div');
    el.className = `block ${b.h ? 'h' : 'v'}${i === 0 ? ' red' : ''} len${b.len}`;
    el.style.setProperty('--w', String(b.h ? b.len : 1));
    el.style.setProperty('--hh', String(b.h ? 1 : b.len));
    el.style.setProperty('--tone', toneFor(i).toFixed(3));
    el.dataset.i = String(i);
    el.innerHTML = '<i></i>';
    board.appendChild(el);
    blockEls.push(el);
  });
  placeAll();
}

function place(i: number) {
  const b = puzzle.blocks[i], el = blockEls[i];
  el.style.setProperty('--x', String(b.h ? state[i] : b.x));
  el.style.setProperty('--y', String(b.h ? b.y : state[i]));
}
function placeAll() { for (let i = 0; i < blockEls.length; i++) place(i); }

function layoutBoard() {
  const wrap = board.parentElement!;
  const size = Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight, 640));
  const frame = Math.round(size * 0.045);
  const cell = (size - frame * 2) / puzzle.n;
  board.style.setProperty('--cell', `${cell}px`);
  board.style.setProperty('--frame', `${frame}px`);
  board.style.width = board.style.height = `${size}px`;
}
addEventListener('resize', () => { if (screen === 'play') layoutBoard(); });

function updateCounter() {
  const used = history.length, min = LEVELS[levelIdx].min;
  $('moveCount').textContent = String(used);
  const s = starsFor(Math.max(used, min), min);
  const two = Math.ceil(min * 1.5);
  $('starLine').innerHTML = `<span class="${s >= 3 ? 'on' : ''}" title="${min} 步以内">★<small>${min}</small></span><span class="${s >= 2 ? 'on' : ''}" title="${two} 步以内">★<small>${two}</small></span><span class="on">★</span>`;
  ($('btnUndo') as HTMLButtonElement).disabled = !used || won;
  ($('btnRestart') as HTMLButtonElement).disabled = !used || won;
}

/** How far block i can slide each way from its current spot. */
function range(i: number): [number, number] {
  const n = puzzle.n, g = new Uint8Array(n * n);
  puzzle.blocks.forEach((b, k) => {
    if (k === i) return;
    for (let t = 0; t < b.len; t++) g[b.h ? b.y * n + state[k] + t : (state[k] + t) * n + b.x] = 1;
  });
  const b = puzzle.blocks[i], cell = (c: number) => (b.h ? g[b.y * n + c] : g[c * n + b.x]);
  let lo = state[i], hi = state[i];
  while (lo > 0 && !cell(lo - 1)) lo--;
  while (hi + b.len < n && !cell(hi + b.len)) hi++;
  return [lo, hi];
}

// Dragging: the block follows the pointer along its axis, clamped by its neighbours, and snaps to a cell on release.
// When the red block's way out is clear it may be dragged on through the exit, the way people flick it out.
let drag: { i: number; id: number; start: number; orig: number; lo: number; hi: number; stop: number; cell: number; pos: number } | null = null;

board.addEventListener('pointerdown', (e) => {
  if (won || drag) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>('.block');
  if (!el) return;
  const i = Number(el.dataset.i), b = puzzle.blocks[i];
  const [lo, stop] = range(i);
  const out = i === 0 && stop === puzzle.n - b.len; // path to the exit is clear
  const hi = out ? stop + b.len + 0.5 : stop;
  const cell = parseFloat(board.style.getPropertyValue('--cell'));
  drag = { i, id: e.pointerId, start: b.h ? e.clientX : e.clientY, orig: state[i], lo, hi, stop, cell, pos: state[i] };
  el.setPointerCapture(e.pointerId);
  el.classList.add('dragging');
  e.preventDefault();
});
board.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const b = puzzle.blocks[drag.i];
  const delta = ((b.h ? e.clientX : e.clientY) - drag.start) / drag.cell;
  drag.pos = Math.min(drag.hi, Math.max(drag.lo, drag.orig + delta));
  const px = (drag.pos - drag.orig) * drag.cell;
  blockEls[drag.i].style.transform = b.h ? `translateX(${px}px)` : `translateY(${px}px)`;
});
function endDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const { i, orig, pos, cell, stop } = drag;
  const to = Math.min(Math.round(pos), stop);
  const el = blockEls[i], h = puzzle.blocks[i].h;
  drag = null;
  if (i === 0 && to === puzzle.n - puzzle.blocks[0].len && to !== orig) {
    // Out through the exit: leave the block where the pointer let go and let the escape animation carry it on.
    el.style.transition = 'none';
    el.classList.remove('dragging');
    state[i] = to; place(i); state[i] = orig;
    el.style.transform = `translateX(${(pos - to) * cell}px)`;
    void el.offsetWidth;
    commitMove(i, to);
    return;
  }
  // Snap from exactly where the block was let go: move its cell instantly, keep the leftover offset as a
  // transform, then ease that offset to zero. (Clearing the transform and animating left/top instead made
  // the block jump back to where the drag started for a frame before sliding over.)
  el.style.transition = 'none';
  el.classList.remove('dragging');
  if (to !== orig) { state[i] = to; place(i); state[i] = orig; }
  const rest = (pos - to) * cell;
  el.style.transform = h ? `translateX(${rest}px)` : `translateY(${rest}px)`;
  void el.offsetWidth;
  el.style.transition = `transform ${Math.abs(rest) > 1 ? 0.12 : 0}s cubic-bezier(.3,.7,.4,1)`;
  el.style.transform = '';
  window.setTimeout(() => { if (!el.classList.contains('dragging')) el.style.transition = ''; }, 140);
  if (to !== orig) commitMove(i, to);
}
board.addEventListener('pointerup', endDrag);
board.addEventListener('pointercancel', endDrag);

function commitMove(i: number, to: number) {
  history.push(state.slice());
  state[i] = to;
  place(i);
  sfx('slide');
  if (hint && (hint.block !== i || hint.to !== to)) clearHint();
  else if (hint) clearHint();
  updateCounter();
  if (state[0] === puzzle.n - puzzle.blocks[0].len) win();
}

function undo() {
  if (!history.length || won) return;
  state = history.pop()!;
  placeAll();
  clearHint();
  updateCounter();
}
function restart() {
  if (!history.length || won) return;
  state = history[0];
  history = [];
  placeAll();
  clearHint();
  updateCounter();
}
$('btnUndo').addEventListener('click', undo);
$('btnRestart').addEventListener('click', restart);

// ---------- hints ----------
let worker: Worker | null = null;
let hintBusy = false;
function clearHint() {
  hint = null;
  board.querySelector<HTMLElement>('.ghost')!.hidden = true;
  blockEls.forEach((el) => el.classList.remove('hinted'));
}
function askHint() {
  if (won || hintBusy) return;
  if (hint) { toast('提示还亮着：把发光的木块滑到虚线位置'); return; }
  if (save.coins < HINT_COST) { toast(`金币不够（提示要 ${HINT_COST}）。过关、拿星都能攒金币`); return; }
  worker ??= new Worker(new URL('./hint.worker.ts', import.meta.url), { type: 'module' });
  hintBusy = true;
  $('btnHint').classList.add('busy');
  const id = levelIdx;
  worker.onmessage = (e: MessageEvent<{ id: number; move: { block: number; to: number } | null; left: number }>) => {
    hintBusy = false;
    $('btnHint').classList.remove('busy');
    if (e.data.id !== levelIdx || won) return;
    const m = e.data.move;
    if (!m) { toast('这一步算不出来，试试重来'); return; }
    save.coins -= HINT_COST;
    save.hints++;
    persist();
    showHint(m, e.data.left);
  };
  worker.postMessage({ id, level: LEVELS[levelIdx], state: Array.from(state) });
}
function showHint(m: { block: number; to: number }, left: number) {
  hint = m;
  const b = puzzle.blocks[m.block];
  const g = board.querySelector<HTMLElement>('.ghost')!;
  g.style.setProperty('--x', String(b.h ? m.to : b.x));
  g.style.setProperty('--y', String(b.h ? b.y : m.to));
  g.style.setProperty('--w', String(b.h ? b.len : 1));
  g.style.setProperty('--hh', String(b.h ? 1 : b.len));
  g.hidden = false;
  blockEls[m.block].classList.add('hinted');
  toast(`从这里出发最少还要 ${left} 步`);
}
$('btnHint').addEventListener('click', askHint);

// ---------- winning ----------
function win() {
  won = true;
  clearHint();
  updateCounter();
  sfx('win');
  const red = blockEls[0];
  red.style.transition = '';
  red.classList.add('escape');
  const i = levelIdx, used = history.length, min = LEVELS[i].min;
  const stars = starsFor(used, min);
  const before = save.stars[i];
  const rewards: string[] = [];
  let coins = 0;
  if (!before) { const r = clearReward(i); coins += r; rewards.push(`${isChallenge(i) ? '挑战关首次通关' : '首次通关'} +${r}`); }
  if (stars > before) { const r = (stars - before) * STAR_COINS; coins += r; rewards.push(`新星星 ×${stars - before} +${r}`); }
  const chBefore = chapterCleared(chapterOf(i));
  save.stars[i] = Math.max(before, stars);
  save.best[i] = save.best[i] ? Math.min(save.best[i], used) : used;
  save.coins += coins;
  // newly unlocked chapter?
  const unlocked = CHAPTERS.findIndex((_, c) => c > 0 && !wasOpen[c] && chapterOpen(c));
  if (unlocked > 0) rewards.push(`解锁第 ${unlocked + 1} 章「${CHAPTERS[unlocked].name}」`);
  if (chBefore < PER_CHAPTER && chapterCleared(chapterOf(i)) === PER_CHAPTER) rewards.push(`第 ${chapterOf(i) + 1} 章全部通关！`);
  persist();
  refreshOpen();

  $('winEyebrow').textContent = `第 ${i + 1} 关${isChallenge(i) ? ' · 挑战' : ''}`;
  $('winStars').innerHTML = [0, 1, 2].map((k) => `<span class="${k < stars ? 'on' : ''}" style="--d:${k * 140}ms">★</span>`).join('');
  $('winTitle').textContent = stars === 3 ? (used < min ? '比最优解还少？！' : '完美！最少步数') : stars === 2 ? '不错！' : '过关！';
  $('winText').textContent = `用了 ${used} 步，最少 ${min} 步。${stars < 3 ? `${min} 步以内拿 3 星。` : ''}`;
  $('winRewards').innerHTML = rewards.length ? rewards.map((r) => `<li>${r.replace(/\+(\d+)/, '<b class="coin"></b>+$1')}</li>`).join('') : '<li class="muted">这关的奖励都拿过了</li>';
  ($('winNext') as HTMLButtonElement).hidden = i + 1 >= TOTAL;
  setTimeout(() => { $('winModal').hidden = false; }, 520);
}
let wasOpen: boolean[] = [];
function refreshOpen() { wasOpen = CHAPTERS.map((_, c) => chapterOpen(c)); }
refreshOpen();

$('winRetry').addEventListener('click', () => { $('winModal').hidden = true; startLevel(levelIdx); });
$('winNext').addEventListener('click', () => {
  $('winModal').hidden = true;
  const n = levelIdx + 1;
  if (n < TOTAL && levelOpen(n)) startLevel(n);
  else if (n < TOTAL && !chapterOpen(chapterOf(n))) { currentChapter = chapterOf(levelIdx); show('home'); toast(`下一章需要 ${CHAPTERS[chapterOf(n)].need} ★，回去把星星补满吧`); }
  else startLevel(nextLevel());
});

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape') { for (const m of document.querySelectorAll<HTMLElement>('.modal')) m.hidden = true; return; }
  if (screen !== 'play') return;
  if (e.key === 'z' || e.key === 'Z' || ((e.ctrlKey || e.metaKey) && e.key === 'z')) { e.preventDefault(); undo(); }
  else if (e.key === 'r' || e.key === 'R') restart();
  else if (e.key === 'h' || e.key === 'H') askHint();
  else if (e.key === 'Enter' && !$('winModal').hidden) $('winNext').click();
});

// ---------- sound ----------
let actx: AudioContext | null = null;
function sfx(kind: 'slide' | 'win') {
  try {
    actx ??= new AudioContext();
    const t = actx.currentTime;
    const notes = kind === 'slide' ? [[180, 0.05]] : [[523, 0.12], [659, 0.12], [784, 0.22]];
    let at = t;
    for (const [f, d] of notes) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = kind === 'slide' ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, at);
      if (kind === 'slide') o.frequency.exponentialRampToValueAtTime(110, at + d);
      g.gain.setValueAtTime(kind === 'slide' ? 0.12 : 0.15, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + d);
      o.connect(g).connect(actx.destination);
      o.start(at); o.stop(at + d + 0.02);
      at += kind === 'slide' ? 0 : d * 0.8;
    }
  } catch { /* audio unavailable */ }
}

// ---------- shop ----------
function renderShop() {
  $('skinList').innerHTML = SKINS.map((s) => {
    const owned = save.owned.includes(s.id), active = save.skin === s.id;
    const btn = active ? '<span class="tag">使用中</span>' : owned ? `<button class="chip" data-use="${s.id}">换上</button>`
      : `<button class="primary${save.coins < s.price ? ' poor' : ''}" data-buy="${s.id}"><b class="coin"></b>${s.price}</button>`;
    return `<div class="skin${active ? ' active' : ''}" data-skin="${s.id}">
      <div class="swatch"><i class="sw-a"></i><i class="sw-b"></i><i class="sw-red"></i></div>
      <div class="skin-name">${s.name}</div><div class="skin-desc">${s.desc}</div>${btn}</div>`;
  }).join('');
}
$('btnShop').addEventListener('click', () => { renderShop(); $('shopModal').hidden = false; });
$('shopClose').addEventListener('click', () => { $('shopModal').hidden = true; });
$('skinList').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const buy = t.closest<HTMLElement>('[data-buy]')?.dataset.buy, use = t.closest<HTMLElement>('[data-use]')?.dataset.use;
  if (buy) {
    const s = SKINS.find((x) => x.id === buy)!;
    if (save.coins < s.price) { toast(`还差 ${s.price - save.coins} 金币`); return; }
    save.coins -= s.price; save.owned.push(s.id); save.skin = s.id;
    persist(); renderShop(); toast(`换上了「${s.name}」`);
  } else if (use) { save.skin = use; persist(); renderShop(); }
});

// ---------- cloud ----------
let player: Player = getPlayer();
type CloudState = 'checking' | 'ok' | 'saving' | 'offline' | 'error';
function setCloud(s: CloudState, label: string) {
  $('btnCloud').dataset.state = s;
  $('cloudLabel').textContent = label;
  $('cloudStatus').textContent = { checking: '正在连接云存档…', ok: '进度已同步到云端。', saving: '正在上传…', offline: '暂时连不上云存档，进度先存在本机，恢复后会自动上传。', error: '云存档出错了：' + label }[s];
}

/** Merge two saves: the newer one wins, but stars and best moves never go backwards. */
function merge(newer: Save, older: Save): Save {
  const m = normalise(newer);
  for (let i = 0; i < TOTAL; i++) {
    m.stars[i] = Math.max(m.stars[i], older.stars[i]);
    const a = m.best[i], b = older.best[i];
    m.best[i] = a && b ? Math.min(a, b) : a || b;
  }
  m.owned = Array.from(new Set([...m.owned, ...older.owned]));
  return m;
}

let inactive = false;
const showInactive = devicePrompt(async (p) => {
  player = p; setPlayer(p); inactive = false;
  // newest save wins, as on any other sync: progress made on either device is not discarded
  await syncFromCloud();
});
function pauseDevice(p = player) { inactive = true; setCloud('error', '已在其他设备上登录'); showInactive(p); }
async function syncFromCloud(replace = false) {
  setCloud('checking', '云存档…');
  const r = await cloudLoad(player);
  if (!r.ok && r.inactive) { pauseDevice(); return; }
  if (!r.ok) { setCloud(r.offline ? 'offline' : 'error', r.offline ? '离线' : r.error); return; }
  const remote = r.save;
  if (remote && (replace || remote.savedAt > savedAt)) {
    const data = normalise(remote.data as Save);
    save = replace ? data : merge(data, save);
    savedAt = remote.savedAt;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ savedAt, data: save })); } catch { /* ignore */ }
    refreshOpen();
    renderStats();
    if (screen !== 'play') show(screen);
    if (!replace) toast('已载入云端进度');
  }
  if (!remote || remote.savedAt < savedAt) { dirty = true; await upload(); } else setCloud('ok', '已同步');
}

let uploadTimer = 0;
function scheduleUpload() { clearTimeout(uploadTimer); uploadTimer = window.setTimeout(upload, 2500); }
async function upload(keepalive = false) {
  if (inactive || !dirty) return;
  dirty = false;
  setCloud('saving', '上传中');
  const ok = await cloudSave(player, save, savedAt, keepalive);
  if (ok === 'device_inactive') { dirty = true; pauseDevice(); return; }
  if (ok) setCloud('ok', '已同步'); else { dirty = true; setCloud('offline', '离线'); }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') upload(true); });
setInterval(() => { if (dirty) upload(); }, 30_000);

$('btnCloud').addEventListener('click', () => {
  ($('syncCode') as HTMLInputElement).value = syncCode(player);
  ($('syncInput') as HTMLInputElement).value = '';
  $('syncError').hidden = true;
  $('cloudModal').hidden = false;
});
$('cloudClose').addEventListener('click', () => { $('cloudModal').hidden = true; });
$('copyCode').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(syncCode(player)); toast('同步码已复制'); }
  catch { ($('syncCode') as HTMLInputElement).select(); }
});
$('useCode').addEventListener('click', async () => {
  const p = playerFromCode(($('syncInput') as HTMLInputElement).value);
  const err = $('syncError');
  if (!p) { err.textContent = '同步码应该是 80 位（20 组 4 个字符）'; err.hidden = false; return; }
  const r = await cloudLoad(p);
  if (!r.ok && r.inactive) { pauseDevice(p); return; }
  if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
  player = p; setPlayer(p);
  $('cloudModal').hidden = true;
  if (r.save) await syncFromCloud(true); else { dirty = true; await upload(); }
  toast('已切换到这个同步码');
});

for (const m of document.querySelectorAll<HTMLElement>('.modal')) {
  m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'winModal') m.hidden = true; });
}

// ---------- boot ----------
renderStats();
show('home');
syncFromCloud();
(window as unknown as { woodslide: unknown }).woodslide = { get save() { return save; }, startLevel, get state() { return state; }, commitMove };
