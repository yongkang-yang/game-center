// The guest landing page: the demo garden with a guided tour, time / weather / view controls and the design notes.
// Everything here only drives the renderer through the demo fixture in demo.ts; it never touches a real garden.
import { CHANGELOG } from './changelog';
import { createDemoScene } from './demo';
import type { CamView, World } from './scene/world';
import type { WeatherKind } from './sim';

type DemoWeather = 'clear' | 'rain' | 'snow' | 'fog';
type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';
interface Stop { view: CamView; time: TimeOfDay; weather: DemoWeather; tag: string; title: string; body: string; why: string }

/** Demo clock hours. Without a weather location the scene uses a 06:30 sunrise and an 18:00 sunset. */
const HOURS: Record<TimeOfDay, number> = { dawn: 6.9, day: 13, dusk: 18.3, night: 22 };
const WET = new Set<WeatherKind>(['drizzle', 'rain', 'heavy', 'thunder', 'sleet', 'hail']);
const STOP_MS = 10_000;
/** Below this width the panels stack over the scene instead of sitting beside it. */
const WIDE = 960;

const STOPS: Stop[] = [
  {
    view: 'overview', time: 'day', weather: 'clear', tag: '核心体验', title: '一座只属于两个人的岛',
    body: '两个人共用一座浮空花园，但不需要同时在线。你下午来浇水，TA 晚上来种花，下次打开就能看到对方做过什么。',
    why: '聊天要求即时回应，多数合作游戏要求约好时间一起上线。这里把「异步」定为第一原则：每个玩法都能各自完成。',
  },
  {
    view: 'garden', time: 'day', weather: 'clear', tag: '节奏', title: '花按真实时间生长',
    body: '雏菊 3 小时开花，玫瑰要 10 小时；浇过水的花才会长。花开以后不摘也不会枯萎。',
    why: '一天打开一两次就够，不需要守着屏幕。「长得越久收获越多」「解锁的花一定比免费的划算」这些数值规则都写成了自动化测试，改数值时不会悄悄改坏。',
  },
  {
    view: 'cottage', time: 'dusk', weather: 'clear', tag: '在场感', title: '看得见 TA 来过',
    body: '门口的小黑板写着在一起的第几天，纪念日会放烟花。纸条可以藏在花园任意角落，等 TA 来找。',
    why: '不做聊天框，而是把对方的痕迹留在场景里：一张藏好的纸条、一朵新种的花，比一条消息更有温度。',
  },
  {
    view: 'pond', time: 'day', weather: 'rain', tag: '真实世界', title: '和现实共享一片天空',
    body: '设置所在地后，花园会同步当地的真实天气（目前接入荷兰气象站数据）：外面下雨，花园里也下雨，雨水还会帮花浇水。日出日落按所在地计算，季节跟着日历走。',
    why: '两个人即使不在一起，打开花园时看到的也是同一场雨。现实世界的变化让每天打开都有一点不同。',
  },
  {
    view: 'island:farm', time: 'day', weather: 'clear', tag: '长线目标', title: '一起把小岛建成庄园',
    body: '攒下的花瓣和材料用来扩建：从一座小岛，到花圃小岛、农场和三级庄园。大多数工程要两个人各放一块奠基石才会开工。',
    why: '共同的长期目标给两个人持续的话题和期待。建设页总会写清楚下一步做什么、还差什么、从哪里来，降低理解成本。',
  },
  {
    view: 'overview', time: 'night', weather: 'clear', tag: '氛围', title: '夜里，灯会亮起来',
    body: '灯笼轻轻摇曳，小屋窗户透出暖光，晴朗的夜里能看到月亮。小狗在岛上散步，也会回到门口等人。',
    why: '打开花园的那一刻应该让人放松。所有画面遵循同一份美术规范：低多边形、圆润、温暖，不刺眼也不杂乱。',
  },
];

export interface Showcase {
  readonly active: boolean;
  open(weather: WeatherKind | null): void;
  close(): void;
  /** The player dragged or zoomed the camera: stop the tour from pulling the view away. */
  userMoved(): void;
  updateExpansion(): void;
  focusStart(): void;
}

export function setupShowcase(world: World, onStart: () => void): Showcase {
  const panel = document.getElementById('gardenDemo')!;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const all = <T extends HTMLElement = HTMLButtonElement>(sel: string) => [...panel.querySelectorAll<T>(sel)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let scene: ReturnType<typeof createDemoScene> | null = null;
  let hourRaf = 0, shiftRaf = 0, tickRaf = 0, shift = { x: 0, y: 0 };
  let stop = -1, elapsed = 0, lastTick = 0, paused = false, hovering = false;

  const press = (buttons: HTMLElement[], on: (b: HTMLElement) => boolean) => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(on(b)));
  };

  // ---------- time, weather, view ----------
  const timeButtons = all('[data-time]'), weatherButtons = all('[data-weather]'), viewButtons = all('[data-view]');
  function setTime(time: TimeOfDay, animate = true) {
    cancelAnimationFrame(hourRaf);
    press(timeButtons, (b) => b.dataset.time === time);
    const to = HOURS[time], from = world.hourOverride ?? to;
    let delta = to - from;
    if (delta > 12) delta -= 24; else if (delta < -12) delta += 24;
    if (!animate || reduceMotion.matches || Math.abs(delta) < .01) { world.hourOverride = to; world.applyTime(true); return; }
    const start = performance.now(), dur = 1600;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      world.hourOverride = (((from + delta * e) % 24) + 24) % 24;
      world.applyTime(true);
      if (k < 1) hourRaf = requestAnimationFrame(step);
    };
    hourRaf = requestAnimationFrame(step);
  }
  function setWeather(kind: WeatherKind, immediate = false) {
    world.setWeather(kind, kind === 'clear' || kind === 'fog' ? 0 : 6, immediate);
    scene?.setWet(WET.has(kind));
    press(weatherButtons, (b) => b.dataset.weather === kind);
  }
  function setView(view: CamView) {
    world.flyTo(view, reduceMotion.matches);
    press(viewButtons, (b) => b.dataset.view === view);
  }
  for (const b of timeButtons) b.addEventListener('click', () => { holdTour(); setTime(b.dataset.time as TimeOfDay); });
  for (const b of weatherButtons) b.addEventListener('click', () => { holdTour(); setWeather(b.dataset.weather as DemoWeather); });
  for (const b of viewButtons) b.addEventListener('click', () => { holdTour(); setView(b.dataset.view as CamView); });

  // On narrow screens the dock shows one group at a time behind small tabs.
  const groupTabs = all('[data-group-tab]'), groups = all<HTMLElement>('[data-group]');
  const showGroup = (name: string) => {
    press(groupTabs, (b) => b.dataset.groupTab === name);
    for (const g of groups) g.classList.toggle('on', g.dataset.group === name);
  };
  for (const b of groupTabs) b.addEventListener('click', () => showGroup(b.dataset.groupTab!));
  showGroup('time');

  // ---------- composition: keep the island centred in the space the panels leave free ----------
  const notes = el('scNotes'), hero = el('scHero'), tour = el('scTour'), dock = panel.querySelector<HTMLElement>('.sc-dock')!;
  function reframe(animate = true) {
    cancelAnimationFrame(shiftRaf);
    const w = innerWidth, h = innerHeight, box = (e: HTMLElement) => e.getBoundingClientRect();
    let left = 0, right = w, top = 0, bottom = h;
    if (scene && w >= WIDE) {
      if (!notes.hidden) right = box(notes).left;
      else for (const card of [hero, tour]) if (!card.hidden) left = Math.min(box(card).right, w * .4);
    } else if (scene && notes.hidden) {
      if (!tour.hidden) bottom = box(tour).top;
      else {
        if (!hero.hidden) top = box(hero).bottom;
        if (dock.offsetParent) bottom = box(dock).top;
      }
    }
    const clamp = (v: number) => Math.max(-.2, Math.min(.2, v));
    // Sideways, meet the free space halfway: the wide overview would otherwise run off the far edge.
    const to = { x: clamp(.55 * ((left + right) / 2 - w / 2) / w), y: clamp((h / 2 - (top + bottom) / 2) / h) };
    if (!animate || reduceMotion.matches) { shift = to; world.setFrameShift(to.x, to.y); return; }
    const from = { ...shift }, start = performance.now(), dur = 700;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur), e = 1 - (1 - k) ** 3;
      shift = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      world.setFrameShift(shift.x, shift.y);
      if (k < 1) shiftRaf = requestAnimationFrame(step);
    };
    shiftRaf = requestAnimationFrame(step);
  }
  addEventListener('resize', () => { if (scene) reframe(false); });

  // ---------- guided tour ----------
  const dots = el('tourDots');
  dots.innerHTML = STOPS.map((s, i) => `<button type="button" data-stop="${i}" aria-label="第 ${i + 1} 站：${s.title}"></button>`).join('');
  const dotButtons = [...dots.querySelectorAll<HTMLButtonElement>('button')];
  dotButtons.forEach((b, i) => b.addEventListener('click', () => go(i)));

  function startTour(at = 0) {
    hovering = false;
    hero.hidden = true;
    tour.hidden = false;
    closeNotes(false);
    go(at);
    reframe();
    el('tourNext').focus({ preventScroll: true });
  }
  function endTour() {
    if (tour.hidden) return;
    tour.hidden = true;
    hovering = false;
    el('tourAnnounce').textContent = '';
    hero.hidden = false;
    stop = -1;
    cancelAnimationFrame(tickRaf);
    reframe();
    el('tourStart').focus({ preventScroll: true });
  }
  /** `manual`: the visitor asked for this stop, so screen readers hear it; automatic advances stay quiet. */
  function go(i: number, manual = true) {
    if (i < 0 || i >= STOPS.length) return;
    const focused = document.activeElement;
    stop = i;
    const s = STOPS[stop], last = stop === STOPS.length - 1;
    el('tourStep').textContent = `${stop + 1} / ${STOPS.length}`;
    el('tourTag').textContent = s.tag;
    el('tourTitle').textContent = s.title;
    el('tourBody').textContent = s.body;
    el('tourWhy').textContent = s.why;
    tour.classList.remove('turn');
    void tour.offsetWidth; // restart the caption's fade-in
    tour.classList.add('turn');
    dotButtons.forEach((b, j) => { b.classList.toggle('done', j < stop); b.setAttribute('aria-current', String(j === stop)); });
    (el('tourPrev') as HTMLButtonElement).disabled = stop === 0;
    el('tourNext').hidden = last;
    el('tourPause').hidden = last;
    el('tourEnd').hidden = !last;
    setView(s.view);
    setTime(s.time);
    setWeather(s.weather);
    // Hiding or disabling the focused button would drop keyboard focus to the page.
    if (focused instanceof HTMLButtonElement && tour.contains(focused) && (focused.disabled || focused.closest('[hidden]'))) {
      (last ? el('tourEnd').querySelector<HTMLElement>('[data-start]') : el('tourNext'))?.focus({ preventScroll: true });
    }
    // A steady live region (toggling aria-live right before a change can swallow it); only visitor-chosen stops speak.
    // Clearing on automatic stops keeps stale text out and makes a revisited stop a real change again.
    el('tourAnnounce').textContent = manual ? `第 ${stop + 1} 站，${s.title}。${s.body}` : '';
    elapsed = 0;
    // With reduced motion the tour starts and moves on only when asked; a visitor's own "continue" still holds.
    paused = manual && reduceMotion.matches;
    syncPause();
    lastTick = performance.now();
    cancelAnimationFrame(tickRaf);
    tickRaf = requestAnimationFrame(tick);
  }
  /** Auto-advance; the progress bar fills while nobody is reading the card or steering the scene. */
  function tick(now: number) {
    const dt = Math.min(100, now - lastTick); // a tab coming back from the background must not skip a stop
    lastTick = now;
    if (!paused && !hovering && !document.hidden && stop < STOPS.length - 1) elapsed += dt;
    const last = stop === STOPS.length - 1;
    el('tourBar').style.transform = `scaleX(${last ? 1 : Math.min(1, elapsed / STOP_MS)})`;
    if (last) return; // the final stop waits for the visitor
    if (elapsed >= STOP_MS) { go(stop + 1, false); return; }
    tickRaf = requestAnimationFrame(tick);
  }
  function syncPause() {
    const b = el('tourPause');
    b.textContent = paused ? '继续' : '暂停';
    b.setAttribute('aria-pressed', String(paused));
    tour.classList.toggle('paused', paused);
  }
  /** The visitor took over a control during the tour: keep the caption, stop moving on. */
  function holdTour() {
    if (tour.hidden || paused) return;
    paused = true;
    syncPause();
  }
  el('tourStart').addEventListener('click', () => startTour(0));
  el('tourNext').addEventListener('click', () => go(stop + 1));
  el('tourPrev').addEventListener('click', () => go(stop - 1));
  el('tourPause').addEventListener('click', () => { paused = !paused; syncPause(); });
  el('tourClose').addEventListener('click', () => { endTour(); setView('overview'); });
  el('tourNotes').addEventListener('click', () => openNotes());
  tour.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hovering = true; });
  tour.addEventListener('pointerleave', () => { hovering = false; });

  // ---------- design notes ----------
  const first = CHANGELOG.at(-1)?.date ?? '2026-10-14';
  const days = Math.max(1, Math.floor((Date.now() - Date.parse(`${first}T00:00:00Z`)) / 86_400_000) + 1);
  const [fy, fm] = first.split('-').map(Number);
  el('notesSince').textContent = `${fy} 年 ${fm} 月上线 · 第 ${days} 天`;
  el('statUpdates').textContent = String(CHANGELOG.length);
  el('statPace').textContent = (CHANGELOG.length / days * 7).toFixed(0);

  let notesReturn: HTMLElement | null = null;
  function openNotes() {
    holdTour();
    hovering = false;
    notesReturn = document.activeElement as HTMLElement | null;
    notes.hidden = false;
    notes.scrollTop = 0;
    panel.classList.add('notes-open');
    el('notesClose').focus({ preventScroll: true });
    reframe();
  }
  function closeNotes(restore = true) {
    if (notes.hidden) return;
    notes.hidden = true;
    panel.classList.remove('notes-open');
    reframe();
    if (restore) notesReturn?.focus({ preventScroll: true });
  }
  for (const b of all('[data-notes]')) b.addEventListener('click', openNotes);
  el('notesClose').addEventListener('click', () => closeNotes());
  el('notesTour').addEventListener('click', () => startTour(0));
  for (const b of all('[data-start]')) b.addEventListener('click', () => { holdTour(); closeNotes(false); onStart(); });

  addEventListener('keydown', (e) => {
    if (!scene || panel.inert || (e.target as HTMLElement).matches('input, textarea, select')) return;
    if (e.key === 'Escape' && !notes.hidden) { e.preventDefault(); closeNotes(); return; }
    if (tour.hidden || !notes.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); endTour(); setView('overview'); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(stop + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(stop - 1); }
    else if (e.key === ' ' && stop < STOPS.length - 1 && (e.target === document.body || e.target instanceof HTMLCanvasElement)) { e.preventDefault(); paused = !paused; syncPause(); }
  });

  return {
    get active() { return !!scene; },
    open(weather) {
      scene = createDemoScene(world);
      world.hourOverride ??= HOURS.day;
      const gap = (t: TimeOfDay) => { const d = Math.abs(HOURS[t] - world.hourOverride!) % 24; return Math.min(d, 24 - d); };
      const time = (Object.keys(HOURS) as TimeOfDay[]).reduce((a, b) => gap(b) < gap(a) ? b : a);
      press(timeButtons, (b) => b.dataset.time === time);
      setWeather(weather ?? 'clear', true);
      press(viewButtons, (b) => b.dataset.view === 'overview');
      panel.hidden = false;
      hero.hidden = false;
      tour.hidden = true;
      notes.hidden = true;
      panel.classList.remove('notes-open');
      reframe(false);
    },
    close() {
      cancelAnimationFrame(hourRaf);
      cancelAnimationFrame(tickRaf);
      cancelAnimationFrame(shiftRaf);
      scene?.dispose();
      scene = null;
      stop = -1;
      hovering = false;
      el('tourAnnounce').textContent = '';
      shift = { x: 0, y: 0 };
      world.setFrameShift(0, 0);
      panel.hidden = true;
      panel.inert = false;
    },
    userMoved() {
      world.view = 'overview'; // free looking: a resize must not snap back to the last preset
      press(viewButtons, () => false);
      holdTour();
    },
    updateExpansion() { scene?.updateExpansion(); },
    focusStart() {
      const target = [...panel.querySelectorAll<HTMLElement>('[data-start]')].find((b) => b.offsetParent !== null);
      target?.focus({ preventScroll: true });
    },
  };
}
