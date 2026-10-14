import './style.css';
import qrcode from 'qrcode-generator';
import { encodeCode, decodeCode, formatCode, RULE_VERSIONS, GameCode, Edgework } from './core';
import { makeBomb, Bomb, clock, MAX_STRIKES } from './game';
import {
  wireToCut, buttonAction, releaseDigit, simonAnswer, VERSION_NAME, PAD_COLORS, PadColor,
  WiresModule, ButtonModule, SimonModule,
} from './rules';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- sound ----------
let actx: AudioContext | null = null;
function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.08, at = 0) {
  try {
    actx ??= new AudioContext();
    const t = actx.currentTime + at;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch { /* no audio */ }
}
function noise(dur: number, vol = 0.5) {
  try {
    actx ??= new AudioContext();
    const len = Math.floor(actx.sampleRate * dur);
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const src = actx.createBufferSource(), g = actx.createGain(), f = actx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    src.buffer = buf; g.gain.value = vol;
    src.connect(f).connect(g).connect(actx.destination); src.start();
  } catch { /* no audio */ }
}
const sfx = {
  tick: () => tone(1800, 0.03, 'square', 0.03),
  strike: () => { tone(160, 0.35, 'sawtooth', 0.12); tone(120, 0.35, 'sawtooth', 0.1, 0.05); },
  solve: () => { tone(880, 0.12, 'sine', 0.1); tone(1320, 0.18, 'sine', 0.1, 0.1); },
  snip: () => tone(2400, 0.04, 'triangle', 0.08),
  click: () => tone(600, 0.05, 'square', 0.05),
  pad: (i: number) => tone([392, 494, 587, 698][i], 0.25, 'sine', 0.12),
  boom: () => { noise(1.6, 0.9); tone(60, 1.2, 'sine', 0.3); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'sine', 0.12, i * 0.12)),
};

// ---------- screens ----------
type Screen = 'lobby' | 'brief' | 'bombScreen';
function show(s: Screen) {
  for (const id of ['lobby', 'brief', 'bombScreen'] as const) $(id).hidden = id !== s;
  $('btnHome').hidden = s !== 'lobby' || !location.pathname.startsWith('/defuse');
  $('btnQuit').hidden = s === 'lobby';
  $('btnLink').hidden = s !== 'bombScreen';
  document.body.dataset.screen = s;
}

let mode: 'std' | 'var' = 'std';
try { if (localStorage.getItem('defuse:mode') === 'var') mode = 'var'; } catch { /* ignore */ }
function renderMode() {
  document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => {
    const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
  });
}
document.querySelector('.seg')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-mode]');
  if (!b) return;
  mode = b.dataset.mode as 'std' | 'var';
  try { localStorage.setItem('defuse:mode', mode); } catch { /* ignore */ }
  renderMode();
});
renderMode();

const randomCode = (): GameCode => ({
  version: mode === 'std' ? 0 : 1 + Math.floor(Math.random() * (RULE_VERSIONS - 1)),
  seed: Math.floor(Math.random() * 0x200000),
});

let bomb: Bomb | null = null;
let codeStr = '';
const manualUrl = (c: string) => new URL(`manual.html?code=${c}`, location.href).href;

function qrSvg(text: string, cell = 5) {
  const q = qrcode(0, 'M');
  q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

function brief(code: GameCode) {
  codeStr = encodeCode(code);
  bomb = makeBomb(code);
  const url = manualUrl(codeStr);
  $('qr').innerHTML = qrSvg(url);
  ($('manualLink') as HTMLInputElement).value = url;
  $('briefCode').textContent = formatCode(codeStr);
  $('briefVersion').textContent = VERSION_NAME(code.version);
  show('brief');
}

$('btnNew').addEventListener('click', () => brief(randomCode()));
$('btnUseCode').addEventListener('click', () => {
  const c = decodeCode(($('codeInput') as HTMLInputElement).value);
  $('codeError').hidden = !!c;
  if (c) brief(c);
});
async function copy(input: HTMLInputElement, btn: HTMLElement) {
  try { await navigator.clipboard.writeText(input.value); btn.textContent = '已复制'; }
  catch { input.select(); }
  setTimeout(() => { btn.textContent = '复制'; }, 1500);
}
$('btnCopy').addEventListener('click', () => copy($('manualLink') as HTMLInputElement, $('btnCopy')));
$('btnCopy2').addEventListener('click', () => copy($('manualLink2') as HTMLInputElement, $('btnCopy2')));
$('btnLink').addEventListener('click', () => {
  const url = manualUrl(codeStr);
  $('qr2').innerHTML = qrSvg(url, 4);
  ($('manualLink2') as HTMLInputElement).value = url;
  $('linkCode').textContent = formatCode(codeStr);
  $('linkModal').hidden = false;
});
$('linkClose').addEventListener('click', () => { $('linkModal').hidden = true; });
$('btnStart').addEventListener('click', () => { if (bomb) start(bomb); });
$('btnQuit').addEventListener('click', () => { stop(); show('lobby'); });
$('btnLobby').addEventListener('click', () => { $('endModal').hidden = true; show('lobby'); });
$('btnAgain').addEventListener('click', () => { $('endModal').hidden = true; brief(randomCode()); });

// ---------- the running game ----------
interface Run {
  bomb: Bomb; left: number; strikes: number; solved: boolean[]; over: boolean;
  last: number; raf: number; lastWhole: number;
}
let run: Run | null = null;
const speed = () => 1 + 0.25 * (run?.strikes ?? 0);

function start(b: Bomb) {
  stop();
  run = { bomb: b, left: b.seconds, strikes: 0, solved: b.modules.map(() => false), over: false, last: performance.now(), raf: 0, lastWhole: b.seconds };
  buildBomb(b);
  show('bombScreen');
  run.raf = requestAnimationFrame(frame);
}
function stop() {
  if (run) { cancelAnimationFrame(run.raf); run.over = true; }
  simonTimer && clearTimeout(simonTimer);
  run = null;
}

function frame(now: number) {
  if (!run || run.over) return;
  const dt = Math.min(0.25, (now - run.last) / 1000);
  run.last = now;
  run.left -= dt * speed();
  const whole = Math.ceil(run.left);
  if (whole !== run.lastWhole) { run.lastWhole = whole; sfx.tick(); }
  $('clock').textContent = clock(run.left);
  $('clock').classList.toggle('low', run.left < 30);
  if (run.left <= 0) { explode('时间到了。'); return; }
  run.raf = requestAnimationFrame(frame);
}

function strike(moduleEl: HTMLElement) {
  if (!run || run.over) return;
  run.strikes++;
  sfx.strike();
  moduleEl.classList.remove('struck'); void moduleEl.offsetWidth; moduleEl.classList.add('struck');
  document.querySelectorAll('.strike-led').forEach((el, i) => el.classList.toggle('on', i < run!.strikes));
  if (run.strikes >= MAX_STRIKES) explode('失误了 3 次。');
}

function solve(i: number, moduleEl: HTMLElement) {
  if (!run || run.over || run.solved[i]) return;
  run.solved[i] = true;
  moduleEl.classList.add('solved');
  sfx.solve();
  if (run.solved.every(Boolean)) defused();
}

function explode(why: string) {
  if (!run) return;
  run.over = true;
  sfx.boom();
  const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  document.body.classList.add('shake');
  setTimeout(() => document.body.classList.remove('shake'), 700);
  endModal('boom', '炸弹爆炸了', `${why}已拆除 ${run.solved.filter(Boolean).length} / ${run.solved.length} 个模块。开局码 ${formatCode(codeStr)}，可以用它重玩这一局。`);
}
function defused() {
  if (!run) return;
  run.over = true;
  sfx.win();
  const used = run.bomb.seconds - run.left;
  endModal('win', '拆除成功！', `用时 ${clock(used)}，失误 ${run.strikes} 次。默契满分。`);
}
function endModal(kind: 'boom' | 'win', title: string, text: string) {
  $('endIcon').className = 'end-icon ' + kind;
  $('endTitle').textContent = title;
  $('endText').textContent = text;
  setTimeout(() => { $('endModal').hidden = false; }, kind === 'boom' ? 900 : 500);
}

// ---------- building the bomb ----------
function edgeHtml(e: Edgework) {
  const serial = `<div class="sticker serial"><span>SERIAL NO.</span><b>${e.serial}</b></div>`;
  const batt = e.batteries
    ? `<div class="batteries">${Array.from({ length: e.batteries }, () => '<i class="battery"></i>').join('')}</div>`
    : '<div class="batteries empty">无电池</div>';
  const inds = e.indicators.map((i) => `<div class="indicator${i.lit ? ' lit' : ''}"><i></i><span>${i.label}</span></div>`).join('');
  const ports = e.ports.map((p) => `<div class="port"><i></i><span>${p}</span></div>`).join('');
  return { top: serial + inds, bottom: batt + ports };
}

function moduleShell(title: string, i: number, inner: string) {
  return `<section class="module" data-i="${i}"><div class="mod-head"><span>${title}</span><i class="led"></i></div><div class="mod-body">${inner}</div></section>`;
}

const WIRE_HEX: Record<string, string> = { 红: '#d83a34', 蓝: '#2f6fd6', 黄: '#f2c230', 白: '#eeeeea', 黑: '#1a1a1a', 绿: '#2fa84f' };
const BUTTON_HEX: Record<string, string> = { 红: '#cf3a30', 蓝: '#2c63c4', 白: '#ececea', 黄: '#f0c02c' };
const STRIP_HEX: Record<string, string> = { 蓝: '#3a7ff0', 白: '#f4f4f0', 黄: '#ffd23a', 红: '#ff4a3a', 绿: '#3ccf5c', 紫: '#a45cf0' };
const PAD_HEX: Record<PadColor, string> = { 红: '#d8413a', 蓝: '#2f6fd6', 绿: '#2fa84f', 黄: '#e9b928' };

function wiresSvg(m: WiresModule) {
  const n = m.wires.length, h = 190, top = 18, gap = (h - top * 2) / (n - 1);
  let s = `<svg viewBox="0 0 240 ${h}" class="wires-svg">`;
  m.wires.forEach((c, i) => {
    const y = top + i * gap, wob = (i % 2 ? 1 : -1) * 10;
    s += `<g class="wire" data-w="${i}">
      <text x="10" y="${y + 4}" class="wnum">${i + 1}</text>
      <rect x="22" y="${y - 7}" width="16" height="14" rx="2" class="term"/><rect x="202" y="${y - 7}" width="16" height="14" rx="2" class="term"/>
      <path class="hit" d="M38 ${y} C 90 ${y + wob}, 150 ${y - wob}, 202 ${y}"/>
      <path class="w w1" stroke="${WIRE_HEX[c]}" d="M38 ${y} C 70 ${y + wob * 0.6}, 100 ${y + wob * 0.4}, 116 ${y + wob * 0.1}"/>
      <path class="w w2" stroke="${WIRE_HEX[c]}" d="M124 ${y - wob * 0.1} C 140 ${y - wob * 0.4}, 170 ${y - wob * 0.6}, 202 ${y}"/>
      <path class="w wj" stroke="${WIRE_HEX[c]}" d="M115 ${y + wob * 0.1} L 125 ${y - wob * 0.1}"/>
    </g>`;
  });
  return s + '</svg>';
}

let simonTimer = 0;

function buildBomb(b: Bomb) {
  const e = edgeHtml(b.edge);
  $('edgeTop').innerHTML = e.top;
  $('edgeBottom').innerHTML = e.bottom;
  const [w, bt, sm] = b.modules as [WiresModule, ButtonModule, SimonModule];
  const timer = `<section class="module timer"><div class="mod-body"><div id="clock" class="clock">${clock(b.seconds)}</div>
    <div class="strikes"><i class="strike-led"></i><i class="strike-led"></i><span>失误</span></div></div></section>`;
  const button = `<div class="btn-wrap"><button class="big-btn" style="--c:${BUTTON_HEX[bt.color]}" aria-label="${bt.color}色按钮，写着${bt.label}"><span>${bt.label}</span></button>
    <div class="strip"><i></i></div></div>`;
  const simon = `<div class="pads">${PAD_COLORS.map((c, i) => `<button class="pad p${i}" style="--c:${PAD_HEX[c]}" data-p="${i}" aria-label="${c}"></button>`).join('')}</div>
    <div class="stage" id="simonStage"></div>`;
  $('modules').innerHTML = timer + moduleShell('剪线', 0, wiresSvg(w)) + moduleShell('大按钮', 1, button) + moduleShell('颜色序列', 2, simon);
  wireUp(b);
}

function wireUp(b: Bomb) {
  const [w, bt, sm] = b.modules as [WiresModule, ButtonModule, SimonModule];
  const mods = [...document.querySelectorAll<HTMLElement>('.module[data-i]')];

  // --- wires
  const answer = wireToCut(w, b.edge, b.book);
  mods[0].querySelectorAll<SVGGElement>('.wire').forEach((g) => {
    g.addEventListener('click', () => {
      if (!run || run.over || run.solved[0] || g.classList.contains('cut')) return;
      g.classList.add('cut');
      sfx.snip();
      if (Number(g.dataset.w) === answer) solve(0, mods[0]); else strike(mods[0]);
    });
  });

  // --- button
  const bigBtn = mods[1].querySelector<HTMLButtonElement>('.big-btn')!;
  const strip = mods[1].querySelector<HTMLElement>('.strip')!;
  let downAt = 0, holdTimer = 0, holding = false;
  bigBtn.addEventListener('pointerdown', (ev) => {
    if (!run || run.over || run.solved[1]) return;
    bigBtn.setPointerCapture(ev.pointerId);
    downAt = performance.now();
    bigBtn.classList.add('down');
    sfx.click();
    holdTimer = window.setTimeout(() => {
      holding = true;
      strip.style.setProperty('--s', STRIP_HEX[bt.strip]);
      strip.classList.add('on');
    }, 450);
  });
  const release = () => {
    if (!downAt) return;
    clearTimeout(holdTimer);
    bigBtn.classList.remove('down');
    strip.classList.remove('on');
    const wasHold = holding;
    downAt = 0; holding = false;
    if (!run || run.over || run.solved[1]) return;
    const want = buttonAction(bt, b.edge, b.book);
    if (!wasHold) { if (want === 'tap') solve(1, mods[1]); else strike(mods[1]); return; }
    if (want === 'tap') { strike(mods[1]); return; }
    const digit = String(releaseDigit(bt, b.book));
    if ($('clock').textContent!.includes(digit)) solve(1, mods[1]); else strike(mods[1]);
  };
  bigBtn.addEventListener('pointerup', release);
  bigBtn.addEventListener('pointercancel', release);

  // --- colour sequence
  let stage = 1, input = 0, flashing = false;
  const pads = [...mods[2].querySelectorAll<HTMLButtonElement>('.pad')];
  const stageEl = $('simonStage');
  const renderStage = () => { stageEl.innerHTML = sm.flashes.map((_, i) => `<i class="${i < stage - 1 || run?.solved[2] ? 'done' : i === stage - 1 ? 'cur' : ''}"></i>`).join(''); };
  const light = (i: number, ms: number) => { pads[i].classList.add('lit'); setTimeout(() => pads[i].classList.remove('lit'), ms); };
  const play = () => {
    clearTimeout(simonTimer);
    if (!run || run.over || run.solved[2]) return;
    flashing = true;
    sm.flashes.slice(0, stage).forEach((c, k) => setTimeout(() => {
      if (!run || run.over || run.solved[2]) return;
      light(PAD_COLORS.indexOf(c), 380); sfx.pad(PAD_COLORS.indexOf(c));
    }, 300 + k * 650));
    setTimeout(() => { flashing = false; }, 300 + stage * 650);
    simonTimer = window.setTimeout(play, 300 + stage * 650 + 2600);
  };
  pads.forEach((p, i) => p.addEventListener('click', () => {
    if (!run || run.over || run.solved[2]) return;
    clearTimeout(simonTimer);
    light(i, 220); sfx.pad(i);
    const want = simonAnswer(sm.flashes[input], b.edge, run.strikes, b.book);
    if (PAD_COLORS[i] !== want) { strike(mods[2]); input = 0; simonTimer = window.setTimeout(play, 1200); return; }
    input++;
    if (input < stage) { simonTimer = window.setTimeout(play, 5000); return; }
    input = 0;
    if (stage === sm.flashes.length) { solve(2, mods[2]); renderStage(); return; }
    stage++;
    renderStage();
    simonTimer = window.setTimeout(play, 900);
  }));
  void flashing;
  renderStage();
  simonTimer = window.setTimeout(play, 1200);
}

// ---------- boot ----------
const fromUrl = new URLSearchParams(location.search).get('code');
show('lobby');
if (fromUrl) { const c = decodeCode(fromUrl); if (c) brief(c); }
(window as unknown as { defuse: unknown }).defuse = {
  get run() { return run; }, get bomb() { return bomb; }, brief, start: () => bomb && start(bomb),
  answers: () => bomb && {
    wire: wireToCut(bomb.modules[0] as WiresModule, bomb.edge, bomb.book),
    button: buttonAction(bomb.modules[1] as ButtonModule, bomb.edge, bomb.book),
    digit: releaseDigit(bomb.modules[1] as ButtonModule, bomb.book),
    simon: (bomb.modules[2] as SimonModule).flashes.map((f) => simonAnswer(f, bomb!.edge, run?.strikes ?? 0, bomb!.book)),
  },
};
