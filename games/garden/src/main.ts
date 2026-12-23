import { replayReadyAt } from './airport-traffic';
import { setupShowcase } from './showcase';
import { setupTropical } from './tropical-island-ui';
import { setupAirport, airportPostcardsHtml } from './airport-ui';
import { airportFishReserved } from './airport-operations';
import { setupWarehouse } from './warehouse-ui';
import { setupIndustry } from './industry-ui';
import { setupSnow } from './snow-island-ui';
import { setupVolcano } from './volcano-island-ui';
import { setupResourceIsland } from './resource-island-ui';
import { setupWorkbench } from './workbench-ui';
import { setupLighthouse } from './lighthouse-ui';
import { setupDogFinds } from './dog-finds-ui';
import { setupGardenObservations } from './garden-observations-ui';
import { setupObservations } from './observations-ui';
import { chalkTextError, chalkTextKeep, chalkCharacters, sameChalkText, CHALK_TEXT_LIMIT, type ChalkText } from './chalk-text';
import { setupMysteries, collectionHtml } from './mysteries-ui';
import { setupManor } from './manor-ui';
import { digTarget, digNear, starlightSeedFor, nextQuestStep, visibleMarks } from './mysteries';
import { landscapeItem } from './landscape';
import { stockText } from './materials';
import { AVATARS, avatarSvg } from './avatars';
import { flowerThumb, fishThumb, decorThumb, dogThumb, isletThumb, treeThumb, img } from './scene/thumbs';
import './style.css';
import { Vector3 } from 'three';
import { World, SPOT_POS, CamView, plotCenter, type PlotMark } from './scene/world';
import { homeLv3Complete, homePondShape, homeTerrainLevel, pondCenter, liveHomeLv3Milestones, ManorCelebration } from './home-expansion';
import { pointWorld } from './islands';
import { COTTAGE_AT, cottageShift } from './layout';
import { buildPlant } from './scene/plants';
import {
  Garden, Action, Plant, SPECIES, SpeciesId, PLOTS, MAIN_PLOTS, HOUR, speciesOf, apply, progress, isWet, isThirsty, needsWaterFrom, raining,
  bloomsLeftOf, CROPS, cropOf, cropOpen, homeLevel, stageName, LEVEL_NAMES,
  partnerSummary, growthAt, GardenError, normalize, tick, signVisible, fishHungry, fishFeedsLeft, fishFeedNeed, FISH_FEED_HOURS, POND, ALL, PROBLEMS, HAPPENINGS, LEGACY_CAT_VISIT, legacyCatVisitActive, problemsAt,
  FISH, fishOf, fishCapacity, decorGap, DECOR, SHOP_DECOR, decorOf, have, DecorKind, decorSpotOk, SPOTS, ISLET_PRICE, plotOpen, giftReady, dailyGift, dayOf,
  Note, Problem, petAge, petHungry, PET_STAGES, PET_FOODS, FEED_HOURS, petFood, petMealsLeft, petTreatsLeft, petHealth, petSick, petLonely, petWaiting, VET_PRICE, WORKDAYS, type PetFoodId, CRITTERS,
  NOTE_AREA_R, NOTE_DECOYS, MAX_HIDDEN_NOTES, noteAreaCentre, noteAreas, noteSpotIsland, noteCircles, noteCircleAt, toWorld, type NoteCircle, HOME, FLOWER_ISLET, type IslandId,
  petBedSpotOk, ballSpotOk, petPropsClear, petDecorRadius, hiddenManorScenery, landscapeClearReason, landscapeCleanup, regrown, treeVariants,
  boardToday, upcomingMemos, nextMilestone, Memo, MemoKind, MAX_MEMOS, type Wish,
  CHALK_COLORS, CHALK_SIZES, CHALK_W, CHALK_H, MAX_CHALK_POINTS, MAX_CHALK_STROKES, type ChalkStroke,
  TREES, treeOf, saplingName, canWater, waterHours, WATERINGS_PER_BLOOM, treeAge, treeShakeReady, treeSpotOk, treeMoveOk, shakePetals, TreeKind, MAX_TREES, PETS_COUNTED, PLAYS_COUNTED, wxz, projectOf, shownIslands, type Island,
} from './sim';
import { occasionsOn, verseLines, type Occasion } from './almanac';
import { daylightText, termFor } from './solar-terms';
import { dayMinutes } from './solar';
import { previewDate } from './preview-date';
import { WEATHER_NAMES, WEATHER_ICONS, playableWeather, forcedWeatherKind } from './weather';
import { FramePacer, IDLE_MS } from './pacing';
import { api, getPlayer, ApiError, operator, operatorApi, identityApi } from './net';
import { setupNoticeCenter } from './notice-center';
import { loadProgress } from './loading';
import { goalHtml, goalNext, goalTitle, homeGoal } from './home-goal';
import { nextStep } from './construction-guide';
import { addNeeds, bindNeeds, renderNeeds, type Need } from './needs';
import { paintBoard, type BoardFace, type Rect } from './scene/blackboard';
import { sfx, unlockAudio, toggleSound, soundOn, setNight, setRain } from './sound';
import {
  PLAIN_STYLE, chosenId, noteCss, noteFoldClass, ownedLooks, paintNote, paintSign, paperMarkSvg, paperSafeArea, signCss, styleOptions,
  type MessageStyleKind, type NotePaint, type NoteStyleIds, type StyleLook, type StyleOption,
} from './message-styles';

const observationsUI = setupObservations();
const gardenObservations = setupGardenObservations(observationsUI);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** This browser's player id. Re-read before acting: another tab may have set it after this one loaded. */
let me = '';
// While viewing as operator, the page acts locally as the garden's first member (nothing is sent).
const syncMe = () => { me = operator.active && operator.viewAs ? operator.viewAs : getPlayer().id; };
addEventListener('storage', (e) => {
  if (e.key !== 'gamecenter:player' && e.key !== 'garden:code' && e.key !== null) return;
  if (e.key === 'garden:code') {
    if (operator.active) return;
    code = e.newValue ?? '';
    if (springDemo && code) { location.reload(); return; }
  }
  if (e.key === 'gamecenter:player' || e.key === null) { location.reload(); return; }
  syncMe(); garden = null; mysteriesUI.reset(); observationsUI.reset(); gardenObservations.reset(); dogFinds.sync('', '');
  manorCelebration.pause();
  document.querySelectorAll<HTMLElement>('.modal').forEach((el) => { el.hidden = true; });
  document.querySelectorAll('.mystery-discovery').forEach((el) => el.remove());
  if (!code) openWelcome();
  else { $('hud').hidden = true; void refresh(false); }
});
const CODE_KEY = 'garden:code';
const LAST_REGULAR_GARDEN_KEY = 'garden:last-regular-code';
const PAIRED_KEY = 'garden:just-paired';
const DEMO_ENTRY_KEY = 'garden:demo-entry';
let code = '';
try { code = localStorage.getItem(CODE_KEY) ?? ''; } catch { /* ignore */ }

// ---------- 3D ----------
const q = new URLSearchParams(location.search);
const joinCode = q.get('join')?.toUpperCase().replace(/[^0-9A-Z]/g, '');
const springDemo = !operator.active && !code && !joinCode && !justPaired() && !previewDate();
const world = new World($('stage'), springDemo ? 'spring' : undefined);
const dogFinds = setupDogFinds(world.dog, observationsUI);
world.dog.onFindTime = (dt) => dogFinds.advance(dt);
if (q.has('h')) { world.hourOverride = Number(q.get('h')); world.applyTime(true); }
// ?lat=&lon= previews another place's sunrise/sunset; ?date= or ?month= also previews that day's sun and solar term
const locPreview = q.has('lat') && q.has('lon');
if (locPreview) world.setLocation(Number(q.get('lat')), Number(q.get('lon')));
const previewDay = previewDate();
if (previewDay) { world.dateOverride = previewDay; world.applyTime(true); }
let lastBark = 0;
world.dog.observer = world.camera.position;
world.dog.onBark = () => { if (performance.now() - lastBark > 900) { lastBark = performance.now(); sfx.bark(); } };
world.wfx.onThunder = (d) => sfx.thunder(d);
const forcedWeather = forcedWeatherKind(q.get('w')); // ?w=snow etc. for previewing effects; legacy partly/cloudy play as clear, junk is ignored
const nav = navigator as Navigator & { deviceMemory?: number };
if (q.has('low')) world.setQuality(true);

// ---------- state ----------
let garden: Garden | null = null;
const seenManorCelebrations = new Set<string>();
let offset = 0; // server clock - local clock
const now = () => Date.now() + offset;
/** The moment the calendar goes by: now, or the previewed day. */
const calendarNow = () => previewDay?.getTime() ?? now();
/** Today's solar term, or the next one, on the garden's own calendar. */
const solarTerm = (g: Garden) => termFor(calendarNow(), (t) => dayOf(g, t));
const occasions = (g: Garden) => occasionsOn(calendarNow(), (t) => dayOf(g, t));
const manorCelebration = new ManorCelebration();
let calendarFireworks = false;

function toast(msg: string, kind: '' | 'bad' | 'love' = '', ms = 3200) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('toasts').appendChild(el);
  while ($('toasts').children.length > 4) $('toasts').firstElementChild!.remove();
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
const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
const spotName = (id: string) => SPOTS.find((s) => s.id === id)?.name ?? '某个地方';
/** A rough, friendly description of where a point is: the nearest landmark, never the exact spot. */
function noteLandmarks(): { x: number; z: number; name: string }[] {
  const shift = garden ? cottageShift(garden) : { x: 0, z: 0 }, pond = pondCenter(garden ? homePondShape(garden) : 1);
  return [
  { x: COTTAGE_AT.x + shift.x, z: COTTAGE_AT.z + shift.z, name: '小屋附近' },
  { ...pond, name: '池塘边' },
  ...(garden && homeLv3Complete(garden) ? [] : Array.from({ length: MAIN_PLOTS }, (_, i) => ({ x: plotCenter(i).x, z: plotCenter(i).z, name: '花圃附近' }))),
  { x: 5.2, z: -3.5, name: '大树附近' },
  { x: 8.65, z: 4.85, name: '吊桥附近' },
  ];
}
function areaName(island: IslandId, x: number, z: number) {
  if (island === FLOWER_ISLET) return '吊桥那边的小岛上';
  if (island !== HOME) return '另一座岛上';
  let best = '草地上', bestD = 4;
  for (const l of noteLandmarks()) { const d = Math.hypot(l.x - x, l.z - z); if (d < bestD) { best = l.name; bestD = d; } }
  return best;
}
/**
 * Where a note is, in words: its old hiding spot, or (for a picked point) the area around its real circle.
 * The partner's copy of an unfound note does not say which circle is real, so it gets no place name.
 */
const noteWhere = (n: Note) => (!n.place ? spotName(n.spot)
  : n.place.island && n.place.cx !== undefined && n.place.cz !== undefined ? areaName(n.place.island, n.place.cx, n.place.cz) : '岛上');
const groundY = (island: IslandId | undefined) => toWorld(island ?? HOME, 0, 0).y;
/** Circles this viewer already searched without luck (kept on this device only), so they dim and are not retried. */
const NOTE_GUESSES_KEY = 'garden:note-guesses';
const noteGuesses = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(NOTE_GUESSES_KEY) ?? '[]') as string[]; } catch { return []; } })());
const guessKey = (n: Note, c: NoteCircle) => `${n.id}@${c.x},${c.z}`;
function rememberGuess(n: Note, c: NoteCircle) {
  noteGuesses.add(guessKey(n, c));
  const live = new Set((garden?.notes ?? []).filter((x) => !x.foundAt).map((x) => x.id));
  try { localStorage.setItem(NOTE_GUESSES_KEY, JSON.stringify([...noteGuesses].filter((k) => live.has(k.split('@')[0])))); } catch { /* ignore */ }
}
const plotName = (i: number) => (i >= MAIN_PLOTS || (garden && homeLv3Complete(garden)) ? '小岛花圃' : '这块地');

// ---------- rendering the garden ----------
const shown: string[] = Array(PLOTS).fill('');
const heights: number[] = Array(PLOTS).fill(0);
const shownStage: (number | null)[] = Array(PLOTS).fill(undefined);
function plantKey(p: Plant | null, t: number, fallen: boolean) {
  if (!p) return '';
  const pr = progress(p, t);
  // rebuild the model only when it visibly changes (stage, ~3% growth steps, thirst, knocked over)
  return `${p.species}:${p.seed}:${p.cut ? 1 : 0}:${pr.stage}:${Math.round(pr.t * 32)}:${isThirsty(p, t) ? 1 : 0}:${fallen ? 1 : 0}`;
}

/** Partner's notes that are still hidden, and those that have been waiting long enough to sparkle. */
const hiddenForMe = () => (garden?.notes ?? []).filter((n) => !n.foundAt && n.by !== me);
const mineHidden = () => (garden?.notes ?? []).filter((n) => !n.foundAt && n.by === me);
/** Hiding a note: the point being chosen (tap, preview, then confirm) and the id the note will get. */
let noteDraft: { id: string; at: Vector3 | null; island: IslandId | null } | null = null;

const manorUI = setupManor({ garden: () => garden, me: () => me, now: () => now(), act: (a, ok, snd) => act(a, ok, snd), openInfo: (fn) => openInfo(fn), hideInfo: () => hideInfo(),
  openConstruction: () => { hideInfo(); noticeCenter.open('construction'); },
  toast: (m, k, ms) => toast(m, k, ms), openShop: (t) => openShop(t), flyToIsland: (id) => setView(`island:${id}`), sfx });
const mysteriesUI = setupMysteries({ state: () => ({ garden, me }), act: (actions) => act(actions), place: () => { if (world.insideHome) world.exitHome(); setTool('decor'); }, toast });

const warehouseUI = setupWarehouse({ garden: () => garden, me: () => me, now, act,
  place: (kind) => { if (world.insideHome) world.exitHome(); setTool('decor'); decorKind = kind; renderDecorBar(); updateHint(); },
  openShop: () => openShop('decor'), openPlan: () => manorUI.showPlan(),
  openWorkshops: () => { void industryUI.onPick('workshops'); },
  openPort: () => { void volcanoUI.onPick('show'); }, openRefinery: () => { void industryUI.onPick('factory:refinery'); },
});

const industryUI = setupIndustry({ garden: () => garden, me: () => me, now, act: (a, ok, snd) => act(a, ok, snd),
  openConstruction: () => noticeCenter.open('construction'),
  openWarehouse: () => warehouseUI.open(),
  openInfo, hideInfo, toast, openShop, flyToIsland: (id) => { if (world.insideHome) world.exitHome(); world.flyTo(`island:${id}`); }, sfx,
  followTrain: () => { world.followTrain(); $('btnReset').hidden = false; },
  collected: (id, material) => world.industry.collectFx(id, material),
});
const airportUI = setupAirport({ garden: () => garden, now, me: () => me, act, openInfo,
  visit: () => { hideInfo(); setView(`island:${(garden && shownIslands(garden).find((i) => i.theme === 'runway')?.id) ?? 'runway-1'}`); },
  replay: () => { const wait = garden ? replayReadyAt(garden, now()) - now() : 0; if (wait > 0) toast(`跑道正要起降飞机，约 ${Math.ceil(wait / 60_000)} 分钟后再回放`); else world.airport.replay(); }, construction: () => { hideInfo(); noticeCenter.open('construction'); },
  album: () => { hideInfo(); noticeCenter.open('album'); },
});
const lighthouseUI = setupLighthouse({ garden: () => garden, now, act, openInfo,
  visit: () => { hideInfo(); setView('lighthouse'); },
});
const workbenchUI = setupWorkbench({ garden: () => garden, me: () => me, now, act, openInfo, hideInfo, toast, openShop,
  openConstruction: () => noticeCenter.open('construction'),
  flyToIsland: (id) => { if (world.insideHome) world.exitHome(); world.flyTo(`island:${id}`); }, sfx,
  decorate: () => warehouseUI.open(3) });
const resourceUI = setupResourceIsland({ garden: () => garden, me: () => me, now, act, openInfo, hideInfo, toast, openShop,
  openConstruction: () => noticeCenter.open('construction'),
  flyToIsland: (id) => { if (world.insideHome) world.exitHome(); world.flyTo(`island:${id}`); },
  openWarehouse: () => warehouseUI.open(), openLighthouse: () => lighthouseUI.show(), sfx });
const volcanoUI = setupVolcano({ garden: () => garden, me: () => me, now, act, openInfo, hideInfo, toast, openShop,
  openConstruction: () => noticeCenter.open('construction'),
  flyToIsland: (id) => { if (world.insideHome) world.exitHome(); world.flyTo(`island:${id}`); },
  openWarehouse: () => warehouseUI.open(), openLighthouse: () => lighthouseUI.show(), sfx });

const snowUI = setupSnow({ garden: () => garden, me: () => me, now, act: (a, ok, snd) => act(a, ok, snd),
  openInfo, hideInfo, toast, openShop, sfx,
  openConstruction: () => noticeCenter.open('construction'), openWarehouse: () => warehouseUI.open(),
  flyToIsland: (id) => { if (world.insideHome) world.exitHome(); setView(`island:${id}`); },
});

const tropicalUI = setupTropical({ garden: () => garden, now, act, openInfo, hideInfo, toast, sfx,
  openConstruction: () => noticeCenter.open('construction'), openWarehouse: () => warehouseUI.open(),
  openLighthouse: () => lighthouseUI.show(), visitAirport: () => { hideInfo(); setView('island:runway-2'); },
  flyToIsland: id => { if (world.insideHome) world.exitHome(); setView(`island:${id}`); },
});

function render() {
  if (!garden) return;
  mysteriesUI.render();
  const t = now();
  normalize(garden, t);
  tick(garden, t);
  warehouseUI.render();
  resourceUI.sync();
  volcanoUI.sync();
  snowUI.sync();
  tropicalUI.sync();
  const night = world.night;
  setNight(night);

  world.setIsletOpen(garden.isletOpen);
  world.setHomeExpansion(garden);
  world.setIslands(shownIslands(garden)); // a new island under construction counts too
  world.syncManor(garden, t, !!garden.farm.cup && garden.farm.cup.by !== me);
  syncNewsDot();
  renderIslandButtons(shownIslands(garden));
  world.setFrost(garden.problems.some((p) => p.kind === 'frost'));
  garden.plots.forEach((p, i) => {
    const fallen = !!p && problemsAt(garden!, i).some((x) => x.kind === 'fallen');
    const key = plantKey(p, t, fallen);
    if (key !== shown[i]) {
      shown[i] = key;
      if (p) {
        const pr = progress(p, t);
        const { mesh, height } = buildPlant({ species: p.species, seed: p.seed, t: pr.t, stage: pr.stage, thirsty: isThirsty(p, t), cut: !!p.cut });
        heights[i] = height;
        // little animations when something visibly changes (not on the first draw)
        const prev = shownStage[i];
        const pop = prev === undefined ? null : prev === null ? 'new' : pr.stage === 4 && prev !== 4 ? 'bloom' : pr.stage > prev ? 'grow' : null;
        shownStage[i] = pr.stage;
        world.setPlant(i, mesh, height, fallen ? 0.85 : 0, pop, speciesOf(p.species).colors);
      } else { heights[i] = 0; shownStage[i] = null; world.setPlant(i, null); }
    }
    world.setSoil(i, !p ? 'empty' : isWet(p, t) ? 'wet' : 'dry');
  });

  // a sign stands in the bed until you've read it (your own stays until TA has read it); the rest live on the message board
  const latest = new Map<number, Garden['signs'][number]>();
  for (const s of garden.signs) if (signVisible(garden, s) && (!s.readBy.includes(me) || s.by === me)) latest.set(s.plot, s);
  const messageStyles = garden.messageStyles;
  world.setSigns([...latest.values()].slice(-12).map((s) => {
    const look = paintSign(messageStyles, s.styleId);
    return { id: s.id, plot: s.plot, text: s.text, unread: !s.readBy.includes(me), fill: look.fill, trim: look.trim, ink: look.ink, accent: look.accent, mark: look.mark };
  }));

  world.setFish(garden.fish, t, fishHungry(garden, t), garden.problems.some((p) => p.kind === 'dirty'), garden.problems.some((p) => p.kind === 'algae'));
  world.setProblems(garden.problems, (i) => heights[i] ?? 0);
  world.setPlotMarks(plotMarks(), (i) => heights[i] ?? 0);
  world.setHappenings(
    garden.happenings.flatMap((h) => h.kind === 'cat' || h.at > t || h.until <= t ? [] :
      [{ id: h.id, kind: h.kind, claimable: HAPPENINGS[h.kind].reward > 0 && !(h.claimedBy ?? []).includes(me) }]),
    garden.plots.map((p, i) => (p && progress(p, t).stage === 4 ? i : -1)).filter((i) => i >= 0),
    night,
  );
  world.setDecor(garden.decor);
  { const q = garden.mysteries?.instances.find((x) => x.questId === 'stone_secret' && x.ownerMemberId === me && x.status === 'active');
    world.setQuestMarks({ mound: q?.presentation?.digSpot, chest: q?.presentation?.chest });
    world.setQuestObjects(visibleMarks(garden, t)); }
  world.setLandscape([...garden.cleared, ...hiddenManorScenery(garden)], regrown(garden, t), treeVariants(garden, t));
  { // The chalkboard by the door, with fireworks on commemorative days.
    const bt = boardToday(garden, calendarNow());
    world.board.set(bt, garden.chalk);
    calendarFireworks = bt.fireworks;
    if (!document.hidden && navigator.onLine && !deviceInactive) manorCelebration.observe(garden, t, performance.now());
    if (bt.fireworks) {
      const key = `garden:festive:${code}`, today = String(dayOf(garden, t));
      let shown = '';
      try { shown = localStorage.getItem(key) ?? ''; } catch { /* ignore */ }
      if (shown !== today) {
        try { localStorage.setItem(key, today); } catch { /* ignore */ }
        setTimeout(() => toast(`🎆 ${bt.events.length ? bt.events.map((e) => e.line).join('、') : `${bt.big} · ${bt.small}`}！`, 'love', 7000), 1200);
      }
    }
  }
  world.setTrees(garden.trees.map((x) => ({ id: x.id, kind: x.kind, island: x.island, x: x.x, z: x.z, stage: treeAge(x, t).stage, ready: treeShakeReady(garden!, x, me, t) })));
  // notes in the old fixed hiding spots sparkle there; notes hidden at a picked point get a glowing circle
  world.showSpots(hiddenForMe().filter((n) => !n.place).map((n) => n.spot), 'hint');
  world.noteHints.setAreas(hiddenForMe().filter((n) => n.place).map((n) => {
    const circles = noteCircles(n);
    return {
      id: n.id, r: NOTE_AREA_R,
      circles: circles.map((c) => ({ ...c, dim: noteGuesses.has(guessKey(n, c)) })),
      label: n.hint ? `✉ ${n.hint}` : circles.length > 1 ? '✉ 纸条在其中一个圈里' : '✉ 纸条就在这一圈里',
    };
  }));
  world.noteHints.setOwn(tool === 'sign' && signMode === 'note'
    ? mineHidden().filter((n) => n.place?.x !== undefined && n.place.z !== undefined).map((n) => ({ id: n.id, x: n.place!.x!, y: n.place!.y ?? groundY(n.place!.island), z: n.place!.z! }))
    : []);
  world.setGift(giftReady(garden, me, t));

  // real weather from Buienradar (stored on the garden by the server)
  const w = garden.loc ? garden.weather : null;
  const recent = w && t - w.at < 3 * HOUR ? w : null; // an old reading says nothing about now
  // real weather always decides; only a garden without a weather location shows the term's own sky on its day
  const term = garden.loc ? null : solarTerm(garden);
  const kind = forcedWeather ?? (recent ? playableWeather(recent.kind) : term && !term.days ? term.term.sky : null);
  world.airTemp = forcedWeather ? null : recent?.temp ?? null;
  if (kind !== world.weather) world.setWeather(kind, forcedWeather ? (q.has('wind') ? Number(q.get('wind')) : 6) : w?.wind ?? 0);
  if (!locPreview) world.setLocation(garden.loc?.lat ?? null, garden.loc?.lon ?? null);
  setRain(kind === 'heavy' || kind === 'thunder' ? 1 : kind === 'rain' || kind === 'hail' ? 0.7 : kind === 'drizzle' || kind === 'sleet' ? 0.4 : 0);

  // the dog
  dogFinds.sync(code, me);
  const pet = garden.pet;
  let habitStore: Storage | undefined;
  try { habitStore = localStorage; } catch { /* local habits are optional */ }
  world.dog.setLifeContext(`${code}:${me}`, t, habitStore);
  world.dog.setGarden(garden);
  world.dog.setState({ visible: !!pet, age: pet ? petAge(pet, t).t : 0, hungry: petHungry(garden, t), night, waiting: !!petWaiting(garden, t), mopey: !!pet && (petSick(pet, t) || petLonely(pet, t)) });
  for (const h of garden.happenings) {
    if (h.kind !== 'chase' || (h.guard && h.guard !== 'dog') || seenChase.has(h.id)) continue;
    seenChase.add(h.id);
    if (t - h.at < 30 * 60_000) {
      const at = h.plot !== undefined ? world.plotCenter(h.plot) : undefined;
      world.dog.chase(at);
      const name = pet?.name ?? '小狗';
      toast(`${name}把${critterName(h.what)}赶跑了！`, 'love');
    }
  }

  renderHud();
  if (tool === 'decor') renderDecorBar();
  if (petInteraction) renderPetInteraction();
  if (info) info();
  if (!$('shopModal').hidden && shopTab === 'land') renderShop();
}

const seenChase = new Set<string>();
const critterName = (k?: string) => (k && CRITTERS.includes(k as never) ? PROBLEMS[k as keyof typeof PROBLEMS].name.replace(/^偷种子的|^偷吃的|^刨土的/, '') : '小动物');

function renderHud() {
  if (!garden) return;
  const t = now();
  $('gName').textContent = garden.name;
  world.facade.setName(garden.name);
  const p = partner();
  const mine = garden.members.find((m) => m.id === me);
  const sub = `<span class="twosome">${avatarChip(mine, 'me')}<span class="heart">♥</span>${
    p ? avatarChip(p, 'ta') : '<span class="av empty" data-pair="1" title="邀请 TA">+</span>'}</span>${
    p ? `<span>和 <b>${esc(p.nick)}</b> 一起 · TA ${ago(p.lastSeen)}来过</span>` : '<span>等 TA 加入 · 点 + 邀请</span>'}`;
  if ($('gSub').innerHTML !== sub) $('gSub').innerHTML = sub;
  $('codeTag').textContent = code;
  $('locTag').textContent = garden.loc?.name ?? '关';
  const unread = garden.signs.filter((s) => !s.readBy.includes(me)).length;
  $('unread').hidden = !unread;
  $('unread').textContent = String(unread);
  $('petals').textContent = String(garden.petals);
  $('soundTag').textContent = soundOn() ? '开' : '关';

  // 「花园需要你」: what wants a hand right now (see needs.ts)
  renderNeeds($('chips'));

  // weather chip
  const w = garden.loc ? garden.weather : null;
  const wk = forcedWeather ?? playableWeather(w?.kind ?? null); // an old save can still say partly/cloudy
  const termName = occasions(garden).map((o) => o.name).join(' · '), day = solarTerm(garden), sky = day.days ? null : day.term.sky; // without a location only a term's own day has a sky
  $('weatherChip').hidden = !garden.loc && !forcedWeather && !termName;
  $('weatherChip').classList.toggle('term', !!termName);
  const lead = termName ? `<b>${termName}</b> · ` : '';
  const wh = !garden.loc && !forcedWeather ? `${sky ? `${WEATHER_ICONS[sky]} ` : ''}<b>${termName}</b>` : lead + (wk ? `${WEATHER_ICONS[wk]} <b>${WEATHER_NAMES[wk]}</b>${w?.temp != null ? ` ${Math.round(w.temp)}°` : ''} · ${esc(garden.loc?.name || w?.station || '')}`
    : `☁ 天气加载中 · ${esc(garden.loc?.name ?? '')}`);
  if ($('weatherChip').innerHTML !== wh) $('weatherChip').innerHTML = wh;
}

// ---------- 「花园需要你」 providers: one tap does it ----------
bindNeeds($('chips'));
const plotsWhere = (f: (p: Plant, i: number, t: number) => boolean) => {
  const t = now();
  return garden ? garden.plots.map((p, i) => (p && plotOpen(garden!, i) && f(p, i, t) ? i : -1)).filter((i) => i >= 0) : [];
};
const needsWater = (p: Plant, t: number) => needsWaterFrom(p, me, t, !!garden && raining(garden, t));
addNeeds(() => {
  if (!garden) return [];
  const t = now(), out: Need[] = [];
  // the quest's starlight is special, so it gets its own chips instead of being counted as 「花」
  const isStar = (i: number) => garden!.plots[i]!.species === 'starlight';
  const stars = (n: number) => `发光的小花${n > 1 ? ` ×${n}` : ''}`;
  const dryAll = plotsWhere((p, _i, tt) => needsWater(p, tt) && canWater(p, tt, garden!.droughtUntil > tt));
  const dry = dryAll.filter((i) => !isStar(i)), dryStars = dryAll.filter(isStar);
  if (dry.length) {
    const wilting = dry.some((i) => isThirsty(garden!.plots[i]!, t));
    out.push({ id: 'water', tone: wilting ? 'warn' : 'water', priority: wilting ? 90 : 70, text: `💧 ${dry.length} 株${dry.every((i) => cropOf(garden!.plots[i]!.species)) ? '菜' : dry.some((i) => cropOf(garden!.plots[i]!.species)) ? '花和菜' : '花'}${wilting ? '口渴了' : '要浇水'} · 一键浇`, run: () => waterPlots(dry) });
  }
  if (dryStars.length) out.push({ id: 'water-starlight', tone: 'water', priority: 88, text: `💧 你的${stars(dryStars.length)}口渴了 · 一键浇`, run: () => waterPlots(dryStars) });
  const ripeAll = plotsWhere((p, _i, tt) => progress(p, tt).stage === 4);
  const isCrop = (i: number) => !!cropOf(garden!.plots[i]!.species);
  const ripe = ripeAll.filter((i) => !isStar(i) && !isCrop(i)), ripeCrops = ripeAll.filter(isCrop), ripeStars = ripeAll.filter(isStar);
  if (ripe.length) out.push({ id: 'harvest', tone: 'gold', priority: 75, text: `✿ ${ripe.length} 株花开了 · 一键收获`, run: () => harvestPlots(ripe) });
  if (ripeCrops.length) out.push({ id: 'harvest-crops', tone: 'gold', priority: 74, text: `🧺 ${ripeCrops.length} 块地的菜熟了 · 一键收`, run: () => harvestPlots(ripeCrops) });
  const fresh = untriedCrops();
  if (fresh.length) out.push({ id: 'try-crops', tone: 'gold', priority: 42, text: `🥕 可以种${fresh[0].level === 2 ? '菜' : '新的菜'}了：${fresh.slice(0, 3).map((c) => c.name).join('、')}${fresh.length > 3 ? '…' : ''}`, run: () => { seed = fresh[0].id; seedGroup = 'crops'; setTool('plant'); } });
  if (ripeStars.length) out.push({ id: 'harvest-starlight', tone: 'gold', priority: 76, text: `✦ ${stars(ripeStars.length)}开了 · 一键收获`, run: () => harvestPlots(ripeStars) });
  const notes = hiddenForMe();
  if (notes.length) out.push({ id: 'note', tone: 'love', priority: 60, text: `✉ TA 藏了 ${notes.length} 张纸条`, run: () => {
    // each tap shows the next note: fly over its circle (or old hiding spot) and say where it is
    const n = notes[noteHintTurn++ % notes.length];
    const said = n.hint ? `TA 的提示：「${n.hint}」` : 'TA 没留提示';
    if (n.place) {
      setTool('look');
      // frame all of this note's circles, so the camera does not point at the real one
      const cs = noteCircles(n), mx = cs.reduce((a, c) => a + c.x, 0) / cs.length, mz = cs.reduce((a, c) => a + c.z, 0) / cs.length;
      const span = Math.max(0, ...cs.map((c) => Math.hypot(c.x - mx, c.z - mz))) + NOTE_AREA_R + 1.2;
      world.lookNear(mx, Math.max(...cs.map((c) => c.y)), mz, span);
      const left = cs.filter((c) => !noteGuesses.has(guessKey(n, c))).length;
      toast(cs.length > 1 ? `${said}。岛上亮起了 ${cs.length} 个发光圈，纸条藏在其中一个里${left < cs.length ? `（还剩 ${left} 个没找过）` : ''}，点圈里任意地方试试`
        : `${said}。点发光圈里任意地方就能找到`, 'love', 6000);
    } else {
      const sp = world.spotPosition(n.spot);
      if (sp) world.lookNear(sp.p.x, Math.min(sp.p.y, 1), sp.p.z);
      toast(`${said}。纸条藏在${spotName(n.spot)}，点一下闪光的地方`, 'love', 6000);
    }
  } });
  const eaten = garden.seedLosses?.find((h) => h.at + 12 * HOUR > t);
  if (eaten) out.push({ id: 'seed-eaten', tone: '', priority: 35, text: '小鸟吃了种子 · 可以重新播种', run: () => { setTool('plant'); toast('空下来的花圃可以重新播种，喂饱小狗或放稻草人能护住种子'); } });
  if (garden.problems.length) out.push({ id: 'problem', tone: 'warn', priority: 85, text: `! ${garden.problems.length} 个小麻烦`, run: () => {
    const pr = garden!.problems[0];
    toast(`${PROBLEMS[pr.kind].name}：${PROBLEMS[pr.kind].desc}。点一下花园里的红色标记来处理`, '', 5000);
  } });
  if (garden.pet && petHungry(garden, t)) out.push({ id: 'dog', tone: 'warn', priority: 80, text: `🐕 ${garden.pet.name}饿了`, run: () => showPet() });
  if (garden.pet && petSick(garden.pet, t)) out.push({ id: 'dogSick', tone: 'warn', priority: 78, text: `🤒 ${garden.pet.name}有点感冒`, run: () => showPet() });
  else if (garden.pet && petLonely(garden.pet, t)) out.push({ id: 'dogLonely', tone: 'love', priority: 60, text: `🥺 ${garden.pet.name}想要摸摸`, run: () => showPet() });
  if (fishFeedNeed(garden, me, t)) out.push({ id: 'fish', tone: 'warn', priority: 85, text: '🐟 鱼饿了 · 一键喂', run: () => feedFish() });
  if (garden.mysteries?.instances.some((q) => q.status === 'claimable')) out.push({ id: 'quest', tone: 'gold', priority: 55, text: '🏴 探索奖励可以领了', run: () => $('btnQuests').click() });
  const nudge = nextQuestStep(garden, me);
  if (nudge) out.push({ id: `quest-next:${nudge.questId}`, tone: '', priority: 30, text: nudge.text, run: () => {
    $('btnQuests').click();
  } });
  if (giftReady(garden, me, t)) out.push({ id: 'gift', tone: 'gold', priority: 40, text: '🎁 今日小惊喜', run: () => openGift() });
  for (const h of garden.happenings) {
    if (legacyCatVisitActive(h, t) && !h.claimedBy?.includes(me)) {
      out.push({ id: `legacy-visit:${h.id}`, tone: 'gold', priority: 55, text: `🐈 ${LEGACY_CAT_VISIT.name} · 领取花瓣`, run: () => claim(h.id) });
    }
  }
  if (!garden.pet) out.push({ id: 'adopt', tone: 'love', priority: 10, text: '🐕 领养小狗', run: () => openAdopt() });
  // later: farm animals (pet the cow, feed the pigs, collect eggs), materials and factories add their own providers
  return out;
});

/** The floating hints over beds (drop = needs water, flower = ready to pick); tapping one does it. */
function plotMarks(): { plot: number; kind: PlotMark }[] {
  if (!garden) return [];
  const t = now();
  const pond = fishFeedNeed(garden, me, t) && !problemsAt(garden, POND).length ? [{ plot: POND, kind: 'hungry' as PlotMark }] : [];
  return pond.concat(garden.plots.flatMap((p, i): { plot: number; kind: PlotMark }[] => {
    if (!p || !plotOpen(garden!, i) || problemsAt(garden!, i).length) return [];
    if (progress(p, t).stage === 4) return [{ plot: i, kind: cropOf(p.species) ? 'crop' as const : 'harvest' as const }];
    if (needsWater(p, t)) return [{ plot: i, kind: (isThirsty(p, t) ? 'thirsty' : 'water') as 'thirsty' | 'water' }];
    return [];
  }));
}

// ---------- server sync ----------
let busy = false;
let mutationRevision = 0;
let actionQueue: Promise<void> = Promise.resolve();
let firstAdopt = true;
/** Celebrate committed records once, after the server accepts the partner's action. */
function announceManorMilestones(events: ReturnType<typeof liveHomeLv3Milestones>) {
  for (const event of events) {
    const key = `garden:celebration:${code}:${me}:${event.id}`;
    if (seenManorCelebrations.has(key)) continue;
    seenManorCelebrations.add(key);
    let seen = false;
    try { seen = localStorage.getItem(key) === '1'; localStorage.setItem(key, '1'); } catch { /* Storage is optional. */ }
    if (seen) continue;
    toast(event.kind === 'completion' ? '🎆 主岛三级竣工啦！' : '🪨 主岛三级的奠基石放好啦！', 'love', 7000);
  }
}
function adopt(reply: { garden: Garden; now: number }) {
  syncMe();
  if (firstAdopt) { firstAdopt = false; for (const h of reply.garden.happenings ?? []) if (h.kind === 'chase' && reply.now - h.at > 30 * 60_000) seenChase.add(h.id); }
  if (!reply.garden.members.some((m) => m.id === me)) return;
  const leavingDemo = showcase.active;
  if (leavingDemo) closeDemo();
  $('hud').hidden = false;
  garden = reply.garden;
  offset = reply.now - Date.now();
  const milestones = liveHomeLv3Milestones(reply.garden, reply.now);
  render();
  if (leavingDemo) setView('overview', true);
  announceManorMilestones(milestones);
  noticeOperatorViews();
  testTools();
}

/** In an operator's test garden: a small panel of shortcuts that skip the normal limits (server-checked). */
let testPanel: HTMLDetailsElement | null = null;
function testTools() {
  const on = garden?.test === true && !operator.active;
  if (!on) { testPanel?.remove(); testPanel = null; return; }
  if (testPanel) return;
  testPanel = document.createElement('details');
  testPanel.className = 'test-tools';
  testPanel.style.cssText = 'position:fixed;right:12px;bottom:96px;z-index:40;background:rgba(255,248,236,.95);border-radius:14px;padding:10px;box-shadow:0 4px 18px rgba(0,0,0,.18);font:600 12px/1.2 sans-serif;color:#3b2f25';
  testPanel.innerHTML = '<summary>🧪 测试花园</summary>';
  const controls = document.createElement('div');
  controls.style.cssText = 'display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow-y:auto;margin-top:6px';
  testPanel.append(controls);
  const cheats: [string, import('./test-garden').TestCheat][] = [
    ['补满花瓣', { kind: 'petals' }], ['装满仓库', { kind: 'materials' }], ['直接建成下一个扩建', { kind: 'buildNext' }],
    ['主岛：地皮完成', { kind: 'homeStage', state: 'land' }], ['主岛：池塘完成', { kind: 'homeStage', state: 'pond' }], ['主岛：二级全部完工', { kind: 'homeStage', state: 'complete' }], ['主岛三级：开放最终地皮', { kind: 'homeStage', state: 'lv3ready' }], ['主岛三级：最终地皮', { kind: 'homeStage', state: 'lv3land' }], ['主岛三级：景观完工', { kind: 'homeStage', state: 'lv3complete' }], ['庄园：选建的三处设施', { kind: 'homeStage', state: 'lv3amenities' }],
    ['当前工地完工', { kind: 'finishSite' }], ['外围岛屿与设施升满', { kind: 'maxLevels' }],
    ['时间 +6 小时', { kind: 'skip', hours: 6 }], ['时间 +1 天', { kind: 'skip', hours: 24 }],
    ['工坊：一级配方', { kind: 'industry', level: 1 }],
    ['工坊：二级批量', { kind: 'industry', level: 2 }],
    ['工坊：三级批量', { kind: 'industry', level: 3 }],
    ['工业港：一级码头', { kind: 'harbor', state: 'lv1' }],
    ['工业港：二级平台', { kind: 'harbor', state: 'lv2' }],
    ['工业港：完整港区', { kind: 'harbor', state: 'lv3' }],
    ['灯塔：补满燃油', { kind: 'lighthouseFuel', state: 'full' }],
    ['灯塔：低油量', { kind: 'lighthouseFuel', state: 'low' }],
    ['灯塔：断油', { kind: 'lighthouseFuel', state: 'empty' }],
    ['天气：晴天', { kind: 'weather', state: 'clear' }], ['天气：雷雨', { kind: 'weather', state: 'thunder' }],
    ['货运：复现雷雨货损', { kind: 'freight', state: 'storm' }],
    ['货运：验证断油停航', { kind: 'freight', state: 'outage' }],
    ['热带岛：设施 Lv1', { kind: 'tropical', level: 1 }],
    ['热带岛：设施 Lv2', { kind: 'tropical', level: 2 }],
    ['热带岛：设施 Lv3', { kind: 'tropical', level: 3 }],
    ['冰雪岛：设施 Lv1', { kind: 'snow', level: 1 }],
    ['冰雪岛：设施 Lv2', { kind: 'snow', level: 2 }],
    ['冰雪岛：设施 Lv3', { kind: 'snow', level: 3 }],
    ['机场：航站楼与塔台', { kind: 'airport', state: 'ready' }],
    ['火山岛：设施 V1', { kind: 'volcano', level: 1 }],
    ['火山岛：设施 V2', { kind: 'volcano', level: 2 }],
    ['火山岛：设施 V3', { kind: 'volcano', level: 3 }],
    ['铁路：原木装车', { kind: 'railway', state: 'load' }],
    ['铁路：锯木订单', { kind: 'railway', state: 'produce' }],
    ['铁路：推进车次 30 分钟', { kind: 'railway', state: 'advance' }],
    ['仓储：填满剩余空间', { kind: 'warehouse', state: 'full' }],
    ['仓储：腾空普通材料', { kind: 'warehouse', state: 'empty' }],
    ['仓储：发出测试到货', { kind: 'warehouse', state: 'delivery' }],
    ['运输：时间 +1 分钟并结算', { kind: 'advanceMinute' }],
  ];
  const result = document.createElement('pre');
  result.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-width:260px;font:inherit';
  const run = async (button: HTMLButtonElement, action: () => Promise<string>) => {
    button.disabled = true;
    try { result.textContent = await action(); }
    catch (e) { result.textContent = (e as Error).message; toast((e as Error).message, 'bad'); }
    finally { button.disabled = false; }
  };
  const returnButton = document.createElement('button');
  returnButton.textContent = '返回原花园';
  returnButton.onclick = () => void run(returnButton, async () => {
    await returnToRegularGarden();
    return '';
  });
  controls.append(returnButton);
  for (const [label, cheat] of cheats) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:6px 10px;border-radius:9px;border:1px solid #d9c6a5;background:#fff;cursor:pointer;text-align:left';
    b.onclick = () => void run(b, async () => {
      const { message } = await operatorApi.cheat(code, cheat); toast(message); await refresh(false); return message;
    });
    controls.appendChild(b);
  }
  const inspect = document.createElement('button');
  inspect.textContent = '账本：查看测试花园余额与最近流水';
  inspect.onclick = () => void run(inspect, async () => JSON.stringify(await operatorApi.inspectTest(code), null, 2));
  controls.append(inspect, result);
  document.body.appendChild(testPanel);
}

async function returnToRegularGarden() {
  const saved = localStorage.getItem(LAST_REGULAR_GARDEN_KEY);
  let target = saved;
  if (saved) {
    try {
      if ((await api.get(saved)).garden.test) target = null;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
      target = null;
    }
  }
  if (!target) {
    const { gardens } = await api.mine(true);
    target = gardens[0]?.code ?? null;
    if (!target || target === code || (await api.get(target)).garden.test) throw new Error('当前账号没有可返回的普通花园');
  }
  localStorage.setItem(CODE_KEY, target);
  location.reload();
}

/** Members are told, once each, when an operator has opened their garden read-only, and why. */
let operatorNoticeShown = '';
function noticeOperatorViews() {
  if (operator.active || !garden) return;
  const unseen = (garden.operatorViews ?? []).filter((v) => !v.seenBy.includes(me));
  if (!unseen.length) return;
  const key = unseen.map((v) => v.id).join(',');
  if (key === operatorNoticeShown) return;
  operatorNoticeShown = key;
  const last = unseen[unseen.length - 1], when = new Date(last.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const more = unseen.length > 1 ? `（另有 ${unseen.length - 1} 次）` : '';
  toast(`运营人员在 ${when} 只读查看了这座花园${more}：${last.reason}。查看时没有改动任何东西。`, '', 9000);
  void act([{ op: 'ackOperatorViews' }]);
}

/** Another device is playing: stop polling until this one takes over (the page then reloads). */
let deviceInactive = false;
const isInactive = (e: unknown) => e instanceof ApiError && e.code === 'device_inactive';
async function refresh(quiet = true) {
  if (!code || busy || deviceInactive) return;
  const playerId = getPlayer().id, gardenCode = code, revision = mutationRevision;
  try { const reply = await api.get(gardenCode); if (getPlayer().id === playerId && code === gardenCode && revision === mutationRevision) adopt(reply); }
  catch (e) {
    if (getPlayer().id !== playerId || code !== gardenCode) return;
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) { forget(); openWelcome(e.message); }
    else if (!quiet && !isInactive(e)) toast((e as Error).message, 'bad');
  }
}

/** Apply locally right away, then on the server (whose answer wins). Returns false if the action was refused. */
function act(actions: Action[], ok?: string, sound?: () => void): Promise<boolean> {
  const playerId = getPlayer().id, gardenCode = code;
  const result = actionQueue.then(() => {
    if (getPlayer().id !== playerId || code !== gardenCode) return false;
    return performAct(actions, ok, sound);
  });
  actionQueue = result.then(() => undefined, () => undefined);
  return result;
}
async function performAct(actions: Action[], ok?: string, sound?: () => void): Promise<boolean> {
  if (!garden) return false;
  mutationRevision++;
  syncMe();
  const before = structuredClone(garden);
  const playerId = me, gardenCode = code;
  const copy = structuredClone(garden);
  try { for (const a of actions) apply(copy, a, me, now()); }
  catch (e) { if (e instanceof GardenError) { toast(e.message, 'bad'); sfx.bad(); return false; } throw e; }
  garden = copy;
  render();
  if (ok) toast(ok);
  sound?.();
  busy = true;
  try {
    const reply = await api.act(gardenCode, actions);
    syncMe();
    if (me !== playerId || code !== gardenCode) return false; // another tab switched player (or garden) meanwhile
    adopt(reply);
    observationsUI.show(reply.observations);
    const action = actions.find((a) => a.op === 'clearLandscape' || a.op === 'plant' || a.op === 'water');
    let at: { x: number; y: number } | undefined;
    if (action?.op === 'clearLandscape') { const item = landscapeItem(action.id); if (item) at = world.toScreen(new Vector3(item.x, .8, item.z)); }
    if (action?.op === 'plant' || action?.op === 'water') at = world.toScreen(world.plantTop(action.op === 'plant' ? action.plot : action.plots[0]));
    // Skip the discovery toast/badge when the action opens the quest modal directly (bottle search/find).
    const opensQuest = actions.some((a) => a.op === 'questSearch' || (a.op === 'quest' && (a.verb === 'find' || a.verb === 'read')));
    if (!opensQuest) mysteriesUI.discovery(before, reply.garden, at);
  }
  catch (e) {
    busy = false;
    // the dialog explains it; undo the optimistic change instead of asking the server again
    if (isInactive(e)) { garden = before; render(); return false; }
    toast((e as Error).message, 'bad'); await refresh(false); return false;
  }
  finally { busy = false; if (!garden && code) void refresh(false); }
  return true;
}

function forget() {
  const previous = code;
  code = ''; garden = null; mysteriesUI.reset(); observationsUI.reset(); dogFinds.sync('', '');
  manorCelebration.pause();
  if (operator.active) return; // the operator's own saved garden is never touched
  try { if (localStorage.getItem(CODE_KEY) === previous) localStorage.removeItem(CODE_KEY); } catch { /* ignore */ }
}

// ---------- tools ----------
// 种植 (plant) is one tool for the whole plot cycle: sow an empty plot, water a thirsty one, pick a ripe one.
type Tool = 'look' | 'plant' | 'sign' | 'feed' | 'decor' | 'dig';
const TOOLS: Tool[] = ['look', 'plant', 'sign', 'feed', 'decor', 'dig'];
let tool: Tool = 'look';
let seed: SpeciesId = 'tulip';
/** Which half of the seed bar is open. */
let seedGroup: 'flowers' | 'crops' = 'flowers';
let signMode: 'sign' | 'note' = 'sign';
let noteHintTurn = 0;
/** What the decor tool is holding: a decoration, or a tree sapling (`tree:sakura`). */
type Placeable = DecorKind | `tree:${TreeKind}`;
let decorKind: Placeable | null = null;
const isTree = (k: Placeable | null): k is `tree:${TreeKind}` => !!k && k.startsWith('tree:');
const placeName = (k: Placeable) => (isTree(k) ? saplingName(k.slice(5)) : decorOf(k).name);
let decorRot = 0;
let ghostAt: { x: number; z: number } | null = null;

const HINTS: Record<Tool, string> = {
  look: '点地块、池塘、装饰看看；拖动挪动视图，右键旋转，滚轮在指着的地方缩放',
  plant: '点空地种下选好的种子；点口渴的会浇水，点开好的花、熟了的菜会收获。按住拖过几块地可以一起浇或一起收',
  sign: '',
  feed: '点一下池塘撒鱼食',
  decor: '',
  dig: '点野花、石头、草丛或草坪整理换花瓣；种下自己的树后可移除原树。装饰仍可收回仓库',
};
function setTool(t: Tool) {
  world.stopFollowingDog();
  cancelPetInteraction();
  tool = t;
  document.querySelectorAll<HTMLButtonElement>('.tools button[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  $('seedBar').hidden = t !== 'plant';
  $('subBar').hidden = t !== 'sign' && t !== 'decor';
  document.body.dataset.tool = t;
  world.setPlotHints(t === 'plant');
  if (t !== 'decor') { decorKind = null; ghostAt = null; world.previewDecor(null); }
  if (t !== 'sign' || signMode !== 'note') clearNoteDraft();
  if (t === 'sign') renderSignBar();
  if (t === 'decor') renderDecorBar();
  if (t === 'plant') renderSeeds();
  if (t !== 'look') hideInfo();
  updateHint();
  render();
}
function updateHint() {
  if (world.insideHome) { $('hint').textContent='WASD / 方向键走动 · 拖动画面转头 · 点击或 E 开合';return; }
  let h = HINTS[tool];
  if (tool === 'sign') h = signMode === 'sign' ? '点一块地，在旁边插一块留言木牌' : '点岛上任意地方选藏纸条的位置，选好后点「藏在这里」';
  if (tool === 'decor') h = decorKind ? '移动到想放的位置，点一下放下（手机上点两次）；按 R 或「旋转」转方向' : '选一件仓库里的装饰；在商店买更多';
  $('hint').textContent = h;
}
document.querySelector('.tools')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tool]');
  if (b) { setTool(b.dataset.tool as Tool); sfx.tap(); }
});

const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7.5a5 5 0 0 1 10 0V10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="4.5" y="10" width="15" height="11" rx="3" fill="currentColor"/></svg>';
/** Vegetables of the newest open level that nobody has planted yet. */
function untriedCrops() {
  if (!garden) return [];
  const g = garden, list = CROPS.filter((c) => c.level === homeLevel(g));
  return list.some((c) => g.album.bloomed[c.id] || g.plots.some((p) => p?.species === c.id)) ? [] : list;
}
const CLOCK = '<svg class="clock" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 7v5.4l3.4 2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
/** One packet in the seed tray: a picture, a name, and how long it takes and what it yields. */
function seedCard(s: { id: SpeciesId; name: string; hours: number; yield: number }, lock: '' | 'shop' | 'level', label = '', foot = '') {
  return `<button class="seed${s.id === seed ? ' on' : ''}${lock ? ' locked' : ''}" data-seed="${s.id}" aria-pressed="${s.id === seed}"${label ? ` aria-label="${label}"` : ''}>
    <span class="seed-art">${img(flowerThumb(s.id), s.name)}${lock ? LOCK : ''}</span>
    <b>${s.name}</b>${foot || `<span class="seed-facts"><i title="约 ${s.hours} 小时">${CLOCK}${s.hours}时</i><i title="每茬 ✿ ${s.yield}">✿ ${s.yield}</i></span>`}
  </button>`;
}
/** The vegetables, by the level that opens them. Locked ones stay visible and explain themselves when tapped. */
function cropCards() {
  const g = garden!, open = CROPS.filter((c) => cropOpen(g, c)), levels = [...new Set(CROPS.filter((c) => !cropOpen(g, c)).map((c) => c.level))];
  return open.map((c) => seedCard(c, '')).join('') + levels.map((level) => `<div class="seed-group" role="group" aria-label="主岛${LEVEL_NAMES[level]}解锁"><span class="seed-gate">${LOCK}主岛${LEVEL_NAMES[level]}解锁</span>
    ${CROPS.filter((c) => c.level === level).map((c) => seedCard(c, 'level', `${c.name}，主岛${LEVEL_NAMES[c.level]}解锁，点开看怎么解锁`)).join('')}</div>`).join('');
}
function seedTabs() {
  const g = garden, tab = (id: typeof seedGroup, name: string, icon: SpeciesId, extra = '') => `<button data-seedgroup="${id}" class="${seedGroup === id ? 'on' : ''}" aria-pressed="${seedGroup === id}">${img(flowerThumb(icon), '')}${name}${extra}</button>`;
  return `<div class="seed-tabs" role="group" aria-label="种什么">${tab('flowers', '花', 'tulip')}${tab('crops', '菜', 'carrot', g && homeLevel(g) < 2 ? LOCK : untriedCrops().length ? '<i class="fresh"></i>' : '')}</div>`;
}
/** The tray's heading: what is in hand and what a tap does. It takes the place of the floating hint. */
function seedHead() {
  const picked = seed === 'starlight' ? null : SPECIES.find((s) => s.id === seed) ?? cropOf(seed);
  const name = seed === 'starlight' ? garden?.mysteries?.catalog?.find((it) => it.id === 'starlight_seed')?.name ?? '收好的种子' : picked?.name ?? '';
  return `<div class="seed-head">${seedTabs()}<p class="seed-pick"><b>手里是${esc(name)}</b>${picked ? `<span>约 ${picked.hours} 小时${cropOf(seed) ? '成熟' : '开花'}，每茬 ✿ ${picked.yield}</span>` : ''}</p>
    <p class="seed-how">点空地种下 · 口渴的浇水 · 熟了的收获 · 按住可连着拖</p></div>`;
}
/** Why a vegetable is locked: the main island's checklist, what to do now, and a way there. */
function openUnlock(id: string) {
  const crop = cropOf(id);
  if (!garden || !crop) return;
  const goal = homeGoal(garden);
  if (!goal || cropOpen(garden, crop)) return;
  const next = goalNext(goal), step = next ? nextStep(garden, me, now()) : null;
  $('unlockBody').innerHTML = `<div class="unlock-head"><span class="seed-art">${img(flowerThumb(crop.id), crop.name)}${LOCK}</span><div><h2>${crop.name}还没解锁</h2>
      <p>${crop.blurb}。<b>主岛升到${LEVEL_NAMES[crop.level]}</b>就能种${crop.level > goal.level ? `，先升到${LEVEL_NAMES[goal.level]}` : ''}。</p></div></div>
    ${goalHtml(goal, false)}
    ${step && next ? `<p class="unlock-next"><b>现在做什么</b>${esc(step.project && step.project.id !== next.project.id && next.state !== 'ready' ? `${next.project.name}：${next.hint}` : `${step.title}${step.detail ? `。${step.detail}` : ''}`)}</p>` : ''}`;
  $('unlockModal').hidden = false;
}
$('unlockGo').addEventListener('click', () => { $('unlockModal').hidden = true; $('shopModal').hidden = true; noticeCenter.open('construction'); });
function renderSeeds() {
  const owned = garden?.species ?? [];
  const star = garden && starlightSeedFor(garden, me)
    ? `<button class="seed starlight${seed === 'starlight' ? ' on' : ''}" data-seed="starlight">${img(flowerThumb('starlight'), garden.mysteries?.catalog?.find(it => it.id === 'starlight_seed')?.name ?? '收好的种子')}<b>${esc(garden.mysteries?.catalog?.find(it => it.id === 'starlight_seed')?.name ?? '收好的种子')}</b><small>收好的种子</small></button>` : '';
  const row = garden && seedGroup === 'crops' ? cropCards() : star + SPECIES.map((s) => owned.includes(s.id) ? seedCard(s, '')
    : seedCard(s, 'shop', `${s.name}，花 ${s.price} 花瓣解锁`, `<span class="seed-price">✿ ${s.price}</span>`)).join('') + saplingCards();
  const bar = $('seedBar'), at = bar.querySelector('.seed-row')?.scrollLeft ?? 0;
  bar.innerHTML = `${seedHead()}<div class="seed-row">${row}</div>`;
  bar.querySelector('.seed-row')!.scrollLeft = at;
}
/** Saplings in the warehouse sit at the end of the 种植 bar; picking one starts placing it on the grass. */
function saplingCards() {
  const saps = garden ? TREES.filter((x) => (garden!.saplings[x.kind] ?? 0) > 0) : [];
  if (!saps.length) return '';
  return '<span class="seed-div" aria-hidden="true"></span>' + saps.map((x) => `<button class="seed" data-sapling="${x.kind}">${img(treeThumb(x.kind, 0), x.name)}<b>${saplingName(x.kind)}</b><small>树苗 · ${garden!.saplings[x.kind]} 棵</small></button>`).join('');
}
$('seedBar').addEventListener('click', (e) => {
  const group = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-seedgroup]');
  if (group) { seedGroup = group.dataset.seedgroup as typeof seedGroup; $('seedBar').querySelector('.seed-row')!.scrollLeft = 0; renderSeeds(); sfx.tap(); return; }
  const sap = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sapling]');
  if (sap) { setTool('decor'); decorKind = `tree:${sap.dataset.sapling as TreeKind}`; renderDecorBar(); updateHint(); return; }
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-seed]');
  if (!b || !garden) return;
  const id = b.dataset.seed as SpeciesId;
  const crop = cropOf(id);
  if (crop) { if (!cropOpen(garden, crop)) { openUnlock(id); return; } }
  else if (id !== 'starlight' && !garden.species.includes(id)) { openShop('seeds'); return; }
  seed = id;
  renderSeeds();
});

function renderSignBar() {
  $('subBar').innerHTML = `
    <button class="seed wide${signMode === 'sign' ? ' on' : ''}" data-mode="sign"><b>插木牌</b><small>大家都看得到，读过后收起</small></button>
    <button class="seed wide${signMode === 'note' ? ' on' : ''}" data-mode="note"><b>藏纸条</b><small>藏在岛上任意地方，TA 会看到提示</small></button>
    ${signMode === 'note' ? noteDraftBar() : ''}
    ${mineHidden().length ? `<div class="sub-note">你藏的 ${mineHidden().length} 张纸条还没被找到：${mineHidden().map((n) => esc(noteWhere(n))).join('、')}</div>` : ''}`;
}
function noteDraftOk() {
  const d = noteDraft;
  if (!d?.at || !d.island || !garden) return false;
  return !garden.notes.some((n) => n.place?.x !== undefined && !n.foundAt && Math.hypot(n.place.x - d.at!.x, n.place.z! - d.at!.z) < 0.8);
}
function noteDraftBar() {
  const d = noteDraft, ok = noteDraftOk();
  const full = mineHidden().filter((n) => n.place).length >= MAX_HIDDEN_NOTES;
  const status = full ? `你已经藏了 ${MAX_HIDDEN_NOTES} 张纸条，等 TA 找到几张再藏吧`
    : !d?.at ? '点岛上任意地方：草地、树下、屋顶、池塘边都可以。'
    : !d.island ? '这里不在岛上，换个地方吧。'
    : ok ? `TA 会看到 ${1 + NOTE_DECOYS} 个发光圈：亮绿的是真的（在${areaName(d.island, d.at.x, d.at.z)}），淡的是障眼法。点「藏在这里」写纸条。` : '这里已经藏了一张纸条，换个地方吧。';
  return `<div class="sub-note" role="status">${esc(status)}</div>
    <button class="pill" data-note-confirm ${!ok || full ? 'disabled' : ''}>藏在这里</button>`;
}
function clearNoteDraft() {
  if (!noteDraft) return;
  noteDraft = null;
  world.noteHints.setPreview(null, null, false);
}
/** Hiding a note: tap anywhere to move the preview; the circle shown is the one the partner will see. */
function pickNoteSpot(x: number, y: number) {
  if (!garden) return;
  const at = world.pickPoint(x, y) ?? world.pickGround(x, y);
  noteDraft ??= { id: uid(), at: null, island: null };
  noteDraft.at = at;
  noteDraft.island = at ? noteSpotIsland(garden, at.x, at.z) : null;
  if (at && noteDraft.island) {
    const ok = noteDraftOk(), c = noteAreaCentre(noteDraft.id, at.x, at.z);
    // the same decoys the server will store (deterministic per note id and garden layout)
    const decoys = noteAreas(garden, noteDraft.id, noteDraft.island, c.cx, c.cz).filter((q) => q.x !== c.cx || q.z !== c.cz);
    world.noteHints.setPreview({ x: at.x, y: at.y, z: at.z, groundY: groundY(noteDraft.island) }, { x: c.cx, z: c.cz, r: NOTE_AREA_R }, ok, decoys);
  } else world.noteHints.setPreview(at ? { x: at.x, y: at.y, z: at.z, groundY: at.y } : null, null, false);
  renderSignBar();
}
function renderDecorBar() {
  if (!garden) return;
  const inv = DECOR.filter((d) => (garden!.inventory[d.kind] ?? 0) > 0);
  const saps = TREES.filter((x) => (garden!.saplings[x.kind] ?? 0) > 0);
  const html = (inv.length || saps.length
    ? saps.map((x) => `<button class="seed${decorKind === `tree:${x.kind}` ? ' on' : ''}" data-decor="tree:${x.kind}">${img(treeThumb(x.kind, 0), x.name)}<b>${saplingName(x.kind)}</b><small>仓库里 ${garden!.saplings[x.kind]} 棵</small></button>`).join('')
      + inv.map((d) => `<button class="seed${decorKind === d.kind ? ' on' : ''}" data-decor="${d.kind}">${img(decorThumb(d.kind), d.name)}<b>${d.name}</b><small>仓库里 ${garden!.inventory[d.kind]} 个</small></button>`).join('')
    : `<div class="sub-note">仓库是空的。</div>`)
    + (decorKind ? `<button class="seed slim" data-rot="1"><b>↻</b><small>旋转</small></button>` : '')
    + `<button class="seed slim" data-shopdecor="1"><b>商店</b><small>买装饰</small></button>`;
  if ($('subBar').innerHTML !== html) $('subBar').innerHTML = html;
}
$('subBar').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const m = el.closest<HTMLElement>('[data-mode]');
  if (m) { signMode = m.dataset.mode as 'sign' | 'note'; if (signMode !== 'note') clearNoteDraft(); renderSignBar(); updateHint(); render(); return; }
  if (el.closest('[data-note-confirm]')) { if (noteDraft?.at && noteDraftOk()) openHide(); return; }
  const d = el.closest<HTMLElement>('[data-decor]');
  if (d) { decorKind = d.dataset.decor as Placeable; ghostAt = null; renderDecorBar(); updateHint(); return; }
  if (el.closest('[data-rot]')) { rotateGhost(); return; }
  if (el.closest('[data-shopdecor]')) openShop('decor');
});
function rotateGhost() {
  decorRot = (decorRot + Math.PI / 4) % (Math.PI * 2);
  if (decorKind && ghostAt) world.previewDecor(decorKind, ghostAt.x, ghostAt.z, decorRot, decorOk(ghostAt.x, ghostAt.z));
}
const decorOk = (x: number, z: number) => {
  if (!garden) return false;
  if (isTree(decorKind)) return treeSpotOk(garden, x, z);
  const terrainLevel = homeTerrainLevel(garden);
  const tooClose = (item: Parameters<typeof wxz>[0], distance: number) => {
    const point = wxz(item, terrainLevel);
    return Math.hypot(point.x - x, point.z - z) < distance;
  };
  return decorSpotOk(x, z, garden, petDecorRadius(decorKind as DecorKind) + .16)
    && petPropsClear(garden, x, z, petDecorRadius(decorKind as DecorKind))
    && !garden.decor.some(d => tooClose(d, decorGap(d.kind, decorKind as DecorKind)))
    && !garden.trees.some(t => tooClose(t, .9));
};

// ---------- info card ----------
let info: (() => void) | null = null;
function openInfo(fn: () => string) {
  $('info').classList.remove('cleanup');
  world.landscape.highlight(null);
  info = () => {
    const focused = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const field = focused?.dataset.airportField, start = focused?.selectionStart, end = focused?.selectionEnd;
    $('infoBody').innerHTML = fn();
    if (field) {
      const next = [...$('infoBody').querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-airport-field]')].find(el => el.dataset.airportField === field);
      next?.focus({ preventScroll: true });
      if (next && 'setSelectionRange' in next && start != null) next.setSelectionRange(start, end ?? start);
    }
  };
  info();
  $('info').hidden = false;
}
function hideInfo() { info = null; $('info').hidden = true; world.landscape.highlight(null); }
$('infoClose').addEventListener('click', hideInfo);

const problemRows = (list: Problem[]) => list.map((pr) => `
  <div class="problem"><b>${PROBLEMS[pr.kind].name}</b><span>${PROBLEMS[pr.kind].desc}</span>
  <button class="primary small" data-fix="${pr.id}">${PROBLEMS[pr.kind].fix}</button></div>`).join('');

function showPlot(i: number) {
  const fresh = new Set((garden?.signs ?? []).filter((s) => s.plot === i && !s.readBy.includes(me)).map((s) => s.id));
  openInfo(() => {
    if (!garden) return '';
    if (!plotOpen(garden, i)) return `<h3>小岛</h3><p>桥那边的小岛还没开垦。</p><button class="primary small" data-expand="1">花 ✿ ${ISLET_PRICE} 开垦</button>`;
    const p = garden.plots[i], t = now();
    const probs = problemsAt(garden, i);
    let html = '';
    if (!p) {
      html = `<h3>空地</h3><p>${plotName(i)}还空着。用<b>种植</b>工具种点什么吧。</p>`;
    } else {
      const sp = speciesOf(p.species), pr = progress(p, t);
      const wet = isWet(p, t);
      const rate = p.rate ?? 1;
      const left = (sp.hours - growthAt(p, t)) / Math.max(0.25, rate);
      const bloomsLeft = bloomsLeftOf(p);
      const capped = bloomsLeft !== Infinity;
      const crop = !!cropOf(p.species), again = bloomsLeft > 1, stem = stageName(p.species, pr.stage);
      const status = pr.stage === 4 ? `${crop ? '成熟了' : '开花了 ✿'}${capped && !again && !(crop && sp.cuts === 1) ? ' · 最后一茬' : ''}` : `${p.cut && pr.stage < 2 ? (crop ? '摘过一茬，正在再长' : '修剪后再长') : stem} · ${Math.round(pr.t * 100)}%${p.cut && capped ? ` · 还能${crop ? '收' : '开'} ${bloomsLeft} 次` : ''}`;
      const water = wet
        ? `土壤湿润，还能保持 <b>${Math.max(1, Math.round((p.wateredUntil - t) / HOUR))} 小时</b>`
        : `<span class="warn">口渴了</span>，${pr.stage === 4 ? (crop ? '不过已经熟了，随时可以收' : '浇点水让花开得更精神') : '浇水后才会继续长'}`;
      const after = crop
        ? again ? `摘完还会再结（还能收 ${bloomsLeft - 1} 次）。` : '收完这块地就空出来，又能重新种。'
        : !capped ? '收完会剪回一小丛，再浇 3 次水又会开。' : again ? `收完会剪回一小丛，再浇 3 次水又会开（还能再开 ${bloomsLeft - 1} 次）。` : '这是最后一茬，收完这株就谢了，这块地又能重新种。';
      const eta = pr.stage === 4 ? `<p class="muted">可以收获，${crop ? '能换' : ''} ✿ ${sp.yield} 片花瓣。${after}</p>`
        : rate === 0 ? '<p class="warn">有麻烦没处理，现在不长了。</p>'
        : `<p class="muted">保持土壤湿润，大约还要 ${left < 1 ? `${Math.max(5, Math.round(left * 60))} 分钟` : `${left.toFixed(1)} 小时`}${crop ? '成熟' : '开花'}。${crop && sp.cuts === 1 ? '收下来能换' : '每茬可收'} ${sp.yield} 片花瓣。</p>`;
      html = `<h3>${sp.name}<small>${status}</small></h3>
        <div class="bar"><i style="width:${Math.round(pr.t * 100)}%"></i></div>
        <p>${water}</p>${eta}${(() => { if (pr.stage === 4) return ''; const more = Math.max(0, Math.ceil((sp.hours - growthAt(p, t) - Math.max(0, p.wateredUntil - t) / HOUR) / waterHours(p) - 0.01)); return `<p class="muted small-print">每次浇水够长 ${Math.round(waterHours(p) * 10) / 10} 小时，${more ? `这一轮还要再浇大约 ${more} 次。` : '这一轮的水已经够了。'}</p>`; })()}
        <p class="muted">${nickOf(p.plantedBy)}在 ${ago(p.plantedAt)}种下${p.lastWateredBy ? `，上次是${nickOf(p.lastWateredBy)}浇的水` : ''}。</p>
        <div class="btns">${!wet ? `<button class="primary small" data-water="${i}">浇水</button>` : ''}${pr.stage === 4 ? `<button class="primary small gold" data-harvest="${i}">收获</button>` : ''}${pr.stage < 4 && !p.fertilized && (garden.warehouse.stock.fertilizer ?? 0) ? `<button class="primary small wood" data-manor="fert:${i}">施肥 💩</button>` : ''}${pr.stage < 4 && !p.tonic && have(garden.warehouse, 'spirit_herb') ? `<button class="primary small wood" data-manor="herb:${i}">用灵草催花 🌿</button>` : ''}</div>`;
    }
    html += problemRows(probs);
    // only messages you haven't read yet (as of opening this card); read ones are kept on the message board
    const signs = garden.signs.filter((s) => s.plot === i && fresh.has(s.id)).slice(-3).reverse();
    if (signs.length) html += `<div class="mini-signs">${signs.map((s) => signCard(s, '')).join('')}</div>`;
    return html;
  });
  if (!garden) return;
  const unread = [...fresh];
  if (unread.length) act([{ op: 'read', ids: unread }]);
}

function showPond() {
  openInfo(() => {
    if (!garden) return '';
    const t = now(), hungry = fishHungry(garden, t);
    const counts = new Map<string, number>();
    for (const f of garden.fish) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
    const fed = hungry ? '<span class="warn">鱼饿了</span>，都沉在水底不动' : `刚喂过，还能饱 <b>${Math.max(1, Math.round((garden.fedUntil - t) / HOUR))} 小时</b>`;
    const mine = fishFeedsLeft(garden, me, t) > 0, other = partner();
    const today = `${mine ? '你今天还能喂 1 次' : '你今天已经喂过了'}${other ? ` · ${esc(other.nick)}${fishFeedsLeft(garden, other.id, t) > 0 ? '今天还没喂' : '今天喂过了'}` : ''}`;
    return `<h3>小池塘<small>${garden.fish.length} / ${fishCapacity(garden!)} 条</small></h3>
      <p>${fed}</p>
      <p class="muted">${today} · 每人每天喂一次，一次饱 ${FISH_FEED_HOURS} 小时</p>
      <p class="muted">${[...counts].map(([k, n]) => `${fishOf(k).name}${n > 1 ? ` ×${n}` : ''}`).join('、') || '还没有鱼'}</p>
      <div class="btns">${garden.fedUntil <= t + 12 * HOUR && garden.fish.length && mine ? '<button class="primary small" data-feed="1">喂鱼</button>' : ''}<button class="pill small" data-shopfish="1">买鱼</button></div>
      ${problemRows(garden.problems.filter((p) => p.target === POND))}`;
  });
}

function shakeTree(id: string) {
  const tr = garden?.trees.find((x) => x.id === id);
  if (!tr || !garden) return;
  const got = shakePetals(garden, tr, me, now());
  world.shakeTree(id, tr.kind);
  const at = world.toScreen(new (world.plantTop(0).constructor as typeof import('three').Vector3)(tr.x, 2.2, tr.z));
  setTimeout(() => flyPetals(at, Math.min(5, got)), 350);
  act([{ op: 'shakeTree', id }], `摇下来 ${got} 片花瓣 ✿`, sfx.coin);
}
function showTree(id: string) {
  openInfo(() => {
    const tr = garden?.trees.find((x) => x.id === id);
    if (!tr || !garden) { setTimeout(hideInfo); return ''; }
    const t = now(), info = treeOf(tr.kind), age = treeAge(tr, t);
    const daysLeft = Math.max(0, info.days * (1 - age.f));
    const stageName = ['树苗', '小树', '大树'][age.stage];
    const shake = age.stage < 2 ? `<p class="muted">大约再过 ${daysLeft < 1 ? '不到 1' : Math.ceil(daysLeft)} 天长成大树，到时候每人每天可以摇一次，会掉下花瓣。</p>`
      : treeShakeReady(garden, tr, me, t) ? '<div class="btns"><button class="primary small gold" data-shake="' + tr.id + '">摇一摇</button></div>'
      : '<p class="muted">今天已经摇过了，明天再来。</p>';
    return `<h3>${info.name}<small>${stageName}</small></h3>
      <div class="bar"><i style="width:${Math.round(age.f * 100)}%"></i></div>
      <p class="muted">${info.blurb}。${nickOf(tr.by)}在 ${ago(tr.plantedAt)}种下的。</p>${shake}
      <div class="btns"><button class="pill small" data-movetree="${tr.id}">搬到别处</button></div>`;
  });
}

/** A festival or solar term with its poem, on the weather card and the notice board. */
const occasionHtml = (o: Occasion) => `<div class="term-card"><h3>今天是${o.name}<small>${o.kind}</small></h3><p>${o.line}</p>${poemHtml(o)}</div>`;
const poemHtml = ({ poem: [text, poet, title] }: Occasion) => `<blockquote class="poem">${(text.match(/[^，。？]+[，。？]+/g) ?? [text]).map((s) => `<span>${s}</span>`).join('')}<cite>${poet}《${title}》</cite></blockquote>`;
const KIND_NAME: Record<MemoKind, string> = { together: '在一起', birthday: '生日', day: '纪念日' };
function boardHomeHtml() {
    if (!garden) return '';
    const t = now(), bt = boardToday(garden, calendarNow()), up = upcomingMemos(garden, t, 5), nm = nextMilestone(bt.together);
    const days = up.map((u) => `<li class="day-row"><span class="day-date"><b>${u.da}</b><small>${u.mo} 月</small></span>
      <span class="day-t"><b>${esc(u.title)}</b><small>${KIND_NAME[u.kind]}${u.kind !== 'birthday' && u.years > 0 ? ` · ${u.years} 周年` : ''}</small></span>
      <span class="day-in${u.inDays === 0 ? ' today' : ''}">${u.inDays === 0 ? '就是今天' : `${u.inDays} 天后`}</span></li>`).join('');
    const sub = [bt.sub, nm ? `再过 ${nm.inDays} 天是第 ${nm.day} 天 · ${nm.label}` : ''].filter(Boolean).map(esc).join('<br>');
    return `<section class="chalk-hero theme-${bt.theme}">${bt.small ? `<small>${esc(bt.small)}</small>` : ''}<b>${esc(bt.big)}</b>${sub ? `<span>${sub}</span>` : ''}
        <div class="chalk-acts"><button class="chalk-btn" data-chalk="1">✎ 拿粉笔写写画画</button><button class="chalk-btn ghost" data-memos="1">编辑日子</button></div></section>
      ${occasions(garden).map(occasionHtml).join('')}
      <h4 class="panel-sub">接下来的日子</h4>
      ${days ? `<ul class="days">${days}</ul>` : '<p class="muted small-print">还没有记下日子，点「编辑日子」添加纪念日和生日。</p>'}
      ${garden.chalk ? `<p class="muted small-print">黑板上的作品是${esc(nickOf(garden.chalk.by))}${ago(garden.chalk.at)}留下的。</p>` : ''}`;
}
function showBoardCard() { hideInfo(); noticeCenter.open(); }

function showDecor(id: string) {
  openInfo(() => {
    const d = garden?.decor.find((x) => x.id === id);
    if (!d) { setTimeout(hideInfo); return ''; }
    const info = decorOf(d.kind);
    return `<h3>${info.name}</h3><p class="muted">${info.blurb}。${d.by ? `${nickOf(d.by)}在 ${ago(d.at)}摆的。` : '花园里原来就有的。'}</p>
      <div class="btns"><button class="pill small" data-pickup="${d.id}">收回仓库</button></div>`;
  });
}

$('info').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const b = el.closest<HTMLElement>('button');
  if (!b) return;
  if (b.dataset.shake) { shakeTree(b.dataset.shake); setTimeout(() => showTree(b.dataset.shake!), 300); return; }
  if (b.dataset.movetree) { startPetInteraction('tree', b.dataset.movetree); return; }
  if (b.dataset.chalk) { hideInfo(); openChalk(); return; }
  if (b.dataset.memos) { openSettings(); setTimeout(() => $('setMemos').scrollIntoView({ behavior: 'smooth', block: 'center' }), 120); return; }
  if (b.dataset.water) waterPlots([Number(b.dataset.water)]);
  if (b.dataset.harvest) harvestPlots([Number(b.dataset.harvest)]);
  if (b.dataset.fix) fixProblem(b.dataset.fix);
  if (b.dataset.feed) feedFish();
  if (b.dataset.shopfish) openShop('fish');
  if (b.dataset.expand) openExpand();
  if (b.dataset.pickup) { act([{ op: 'pickup', id: b.dataset.pickup }], '收回仓库了', sfx.tap); hideInfo(); }
});

// ---------- actions ----------
function waterPlots(list: number[]) {
  if (!garden) return;
  const t = now();
  const todo = [...new Set(list)].filter((i) => garden!.plots[i]);
  if (!todo.length) { toast('这里还没有种东西'); return; }
  const need = todo.filter((i) => canWater(garden!.plots[i]!, t, garden!.droughtUntil > t));
  if (!need.length) { toast('土还很湿，不用再浇啦'); return; }
  need.forEach((i) => world.splash(i));
  act([{ op: 'water', plots: need }], need.length > 1 ? `浇了 ${need.length} 株` : '浇好了', sfx.water);
}

/** What the 种植 tool does on a planted plot: pick it when ripe, water it when it can take water. */
function tendKind(i: number): 'harvest' | 'water' | null {
  const p = garden?.plots[i];
  if (!garden || !p) return null;
  const t = now();
  if (progress(p, t).stage === 4) return 'harvest';
  return canWater(p, t, garden.droughtUntil > t) ? 'water' : null;
}
function tendPlot(i: number) {
  const k = tendKind(i);
  if (k === 'harvest') harvestPlots([i]);
  else if (k === 'water') waterPlots([i]);
  else toast('土还很湿，它正在慢慢长');
}

function harvestPlots(list: number[]) {
  if (!garden) return;
  const t = now();
  const ready = [...new Set(list)].filter((i) => { const p = garden!.plots[i]; return p && progress(p, t).stage === 4; });
  if (!ready.length) { toast('还没有可以收的'); return; }
  const got = ready.reduce((s, i) => s + speciesOf(garden!.plots[i]!.species).yield, 0);
  for (const i of ready) {
    world.burst(world.plantTop(i), speciesOf(garden.plots[i]!.species).colors, 10, 0.45, 1.3);
    flyPetals(world.toScreen(world.plantTop(i)), Math.min(5, speciesOf(garden.plots[i]!.species).yield));
  }
  const spent = ready.filter((i) => bloomsLeftOf(garden!.plots[i]!) <= 1).length;
  const crops = ready.filter((i) => cropOf(garden!.plots[i]!.species));
  const names = [...new Set(crops.map((i) => speciesOf(garden!.plots[i]!.species).name))].join('、');
  act([{ op: 'harvest', plots: ready }], crops.length === ready.length ? `收了${names}，换来 ✿ ${got}${spent ? `，空出 ${spent} 块地` : ''}`
    : `收获了 ${ready.length} 株，✿ +${got}${spent ? `，空出 ${spent} 块地` : ''}`, sfx.harvest);
}

/** Little ✿ that fly from a point on screen into the petal counter, which then gives a small bounce. */
function flyPetals(from: { x: number; y: number }, n: number) {
  const target = $('btnShop').getBoundingClientRect();
  const tx = target.left + 22, ty = target.top + target.height / 2;
  for (let k = 0; k < n; k++) {
    const el = document.createElement('div');
    el.className = 'fly-petal';
    el.textContent = '✿';
    el.style.left = `${from.x}px`; el.style.top = `${from.y}px`;
    document.body.appendChild(el);
    const dx = tx - from.x, dy = ty - from.y, wob = (Math.random() - 0.5) * 120;
    el.animate([
      { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.3 + wob}px), calc(-50% + ${dy * 0.3 - 40}px)) scale(1.1)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`, opacity: 0.9 },
    ], { duration: 750 + k * 90, delay: k * 70, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).onfinish = () => {
      el.remove();
      $('btnShop').classList.remove('bump'); void $('btnShop').offsetWidth; $('btnShop').classList.add('bump');
    };
  }
}

function fixProblem(id: string) {
  const pr = garden?.problems.find((p) => p.id === id);
  if (!pr) return;
  act([{ op: 'fix', id }], `${PROBLEMS[pr.kind].fix}，搞定！✿ +3`, sfx.fix);
}

function feedFish(at?: Vector3) {
  if (!garden) return;
  if (!garden.fish.length) { toast('池塘里还没有鱼，去商店买几条吧'); return; }
  act([{ op: 'feed' }], '鱼儿们游过来吃东西了').then((ok) => { if (ok) { world.feedFx(at); sfx.feed(); } });
}

function claim(id: string) {
  const h = garden?.happenings.find((x) => x.id === id);
  if (!h) return;
  if (h.kind === 'cat') {
    if (!legacyCatVisitActive(h, now())) { toast('已经结束了'); return; }
    if (!h.claimedBy?.includes(me)) act([{ op: 'claim', id }], `${LEGACY_CAT_VISIT.name} ✿ +${LEGACY_CAT_VISIT.reward}`, sfx.coin);
    return;
  }
  const info = HAPPENINGS[h.kind];
  if (!info.reward) { toast(`${info.name}：${info.desc}`); return; }
  if ((h.claimedBy ?? []).includes(me)) { toast(`${info.name}：你已经来过了`); return; }
  act([{ op: 'claim', id }], h.kind === 'rainbow' ? `对着彩虹许了个愿 ✿ +${info.reward}` : `${info.name} ✿ +${info.reward}`, sfx.coin);
}

function findNote(n: Note, at?: { x: number; z: number }, circle?: NoteCircle) {
  act([{ op: 'find', id: n.id, ...(n.place && at ? { x: at.x, z: at.z } : {}) }], undefined, n.place ? undefined : sfx.paper).then((ok) => {
    if (!ok || !garden) return;
    const found = garden.notes.find((x) => x.id === n.id);
    if (n.place && found?.foundBy !== me) {
      // one of the decoys: the server found nothing here
      if (circle) rememberGuess(n, circle);
      render();
      toast('这里没有，换个发光圈找找', 'love');
      return;
    }
    if (n.place) sfx.paper();
    $('foundMeta').textContent = `${nickOf(n.by)} ${ago(n.at)}藏在${noteWhere(n)}的纸条 · ✿ +5`;
    $('foundText').textContent = found?.text ?? '';
    paintFound(found);
    $('foundModal').hidden = false;
  });
}

const NOTE_STYLE_KINDS = ['paper', 'border', 'fold', 'stamp', 'signature'] as const;
const STYLE_GROUP_LABEL: Record<MessageStyleKind, string> = {
  sign: '木牌', paper: '纸张', border: '边框', fold: '折叠', stamp: '印章', signature: '落款',
};
let signChoice = '';
const noteChoice: NoteStyleIds = {};

function syncStyleChoices() {
  signChoice = chosenId(garden?.messageStyles, me, 'sign');
  for (const kind of NOTE_STYLE_KINDS) noteChoice[kind] = chosenId(garden?.messageStyles, me, kind);
}

function renderStyleChooser(host: HTMLElement, kinds: readonly MessageStyleKind[], selected: (kind: MessageStyleKind) => string) {
  const groups = kinds.map((kind) => {
    const options = styleOptions(garden?.messageStyles, me, kind);
    const looks = options.map((option) => option.look);
    if (looks.length < 2) return '';
    const chips = options.map(({ look, owned, requirement }) => `<button type="button" class="style-pick${owned && selected(kind) === look.id ? ' on' : ''}${owned ? '' : ' locked'}" aria-pressed="${owned && selected(kind) === look.id}" data-locked="${!owned}" data-requirement="${esc(requirement)}" data-style-kind="${kind}" data-style-id="${esc(look.id)}" data-frame="${look.frame}" style="${signCss({ fill: look.fill, trim: look.trim, ink: look.ink, accent: look.accent, mark: look.mark })}">${owned ? '' : '🔒 '}${esc(look.label || '样子')}</button>`).join('');
    return `<div class="style-group"><span>${STYLE_GROUP_LABEL[kind]}</span><div class="style-picks">${chips}</div></div>`;
  }).join('');
  host.hidden = !groups;
  host.innerHTML = groups;
}

function renderSignStyles() {
  renderStyleChooser($('signStyles'), ['sign'], () => signChoice);
  const preview = $('signPreview');
  const looks = ownedLooks(garden?.messageStyles, me, 'sign');
  if (looks.length < 2) { preview.hidden = true; return; }
  const paint = paintSign(garden?.messageStyles, signChoice);
  const label = looks.find((look) => look.id === signChoice)?.label || '普通木牌';
  preview.hidden = false;
  preview.style.background = paint.fill;
  preview.style.color = paint.ink;
  preview.style.borderColor = paint.trim;
  preview.textContent = label;
}

function safeCss(frame: string): string {
  const safe = paperSafeArea(frame);
  return `--safe-top:${safe.top};--safe-right:${safe.right};--safe-bottom:${safe.bottom};--safe-left:${safe.left}`;
}

function mountPaper(el: HTMLElement, paint: NotePaint) {
  el.classList.add('paper-face', 'letter');
  el.dataset.frame = paint.frame;
  const safe = paperSafeArea(paint.frame);
  el.style.setProperty('--safe-top', String(safe.top));
  el.style.setProperty('--safe-right', String(safe.right));
  el.style.setProperty('--safe-bottom', String(safe.bottom));
  el.style.setProperty('--safe-left', String(safe.left));
  el.style.setProperty('--paper-fill', paint.fill);
  el.style.setProperty('--paper-trim', paint.trim);
  el.style.setProperty('--paper-ink', paint.ink);
  el.style.color = paint.ink;
  el.style.background = '';
  el.style.border = '';
  el.classList.toggle('fold-soft', paint.fold === 'soft');
  el.classList.toggle('fold-pressed', paint.fold === 'pressed');
  let ornament = el.querySelector<HTMLElement>(':scope > .paper-ornament');
  if (!ornament) {
    ornament = document.createElement('span');
    ornament.className = 'paper-ornament';
    ornament.setAttribute('aria-hidden', 'true');
    el.prepend(ornament);
  }
  ornament.innerHTML = paperMarkSvg(paint.frame);
}

// The note editor is a stack of whole sheets, one per paper this member owns. The centred sheet is the
// one being written on; the next sheets wait underneath and slide up with a vertical swipe.
const NOTE_LOOK_KINDS = ['fold', 'stamp', 'signature'] as const;
const NOTE_PLACEHOLDER = '写给 TA 的悄悄话……';
const noteText = $('noteText') as HTMLTextAreaElement;
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
world.dog.reducedMotion = calmMotion.matches;
calmMotion.addEventListener('change', () => { world.dog.reducedMotion = calmMotion.matches; });
let paperLooks: StyleLook[] = [];
let paperOptions: StyleOption[] = [];
let paperIndex = 0;
let stackFrame = 0;
let stackSettle = 0;

const stackSlides = () => [...$('paperStack').querySelectorAll<HTMLElement>(':scope > .paper-slide')];

function buildPaperStack() {
  const stack = $('paperStack');
  const text = noteText;
  const plainPaper = PLAIN_STYLE.paper;
  paperOptions = styleOptions(garden?.messageStyles, me, 'paper').sort((x, y) => Number(y.look.id === plainPaper) - Number(x.look.id === plainPaper));
  paperLooks = paperOptions.map((option) => option.look);
  paperIndex = Math.max(0, paperLooks.findIndex((look) => look.id === noteChoice.paper));
  text.remove();
  stack.innerHTML = paperLooks.map((look, i) => `<div class="paper-slide" role="option" data-index="${i}" aria-label="${esc(look.label || '普通信纸')}">`
    + '<div class="letter paper-face"><div class="paper-body"><div class="paper-ghost" aria-hidden="true"></div></div></div></div>').join('');
  stack.classList.toggle('single', paperLooks.length < 2);
  $('paperPager').hidden = paperLooks.length < 2;
  paintPaperStack();
  placeWriter();
}

function paintPaperStack() {
  stackSlides().forEach((slide, i) => {
    const face = slide.querySelector<HTMLElement>('.letter');
    const look = paperLooks[i];
    if (!face || !look) return;
    const previewState = { ...garden!.messageStyles!, looks: { ...garden?.messageStyles?.looks, [look.id]: look } };
    const paint = paintNote(previewState, { ...noteChoice, paper: look.id });
    mountPaper(face, paint);
    const option = paperOptions[i];
    let lock = face.querySelector<HTMLButtonElement>(':scope > .paper-lock');
    if (!option.owned && !lock) {
      lock = document.createElement('button');
      lock.type = 'button';
      lock.className = 'paper-lock';
      lock.textContent = '🔒 点此查看解锁条件';
      face.append(lock);
    }
    if (option.owned) lock?.remove();
    const body = face.querySelector<HTMLElement>('.paper-body');
    if (!body) return;
    let extras = body.querySelector<HTMLElement>(':scope > .paper-extras');
    if (!extras) {
      extras = document.createElement('div');
      extras.className = 'paper-extras';
      body.append(extras);
    }
    extras.hidden = !paint.accent && !paint.signoff;
    extras.innerHTML = (paint.accent ? `<i class="style-stamp" aria-label="印章" style="background:${paint.accent}"></i>` : '')
      + (paint.signoff ? `<div class="style-signoff" style="color:${paint.signoffInk}">${esc(garden?.members.find((m) => m.id === me)?.nick ?? '你')}</div>` : '');
  });
}

function syncGhosts() {
  const value = noteText.value;
  for (const ghost of $('paperStack').querySelectorAll<HTMLElement>('.paper-ghost')) {
    ghost.textContent = value || NOTE_PLACEHOLDER;
    ghost.classList.toggle('empty', !value);
  }
}

function placeWriter() {
  const text = noteText;
  const slides = stackSlides();
  const body = slides[paperIndex]?.querySelector('.paper-body');
  if (!body) return;
  const locked = !paperOptions[paperIndex]?.owned;
  text.hidden = locked;
  ($('noteOk') as HTMLButtonElement).disabled = locked;
  if (text.parentElement !== body) {
    const focused = document.activeElement === text;
    body.insertBefore(text, body.querySelector(':scope > .paper-extras'));
    if (focused) text.focus({ preventScroll: true });
  }
  slides.forEach((slide, i) => {
    slide.classList.toggle('active', i === paperIndex);
    slide.setAttribute('aria-selected', String(i === paperIndex && !locked));
  });
  syncGhosts();
  $('paperName').textContent = `${locked ? '🔒 ' : ''}${paperLooks[paperIndex]?.label || '普通信纸'}`;
  $('paperCount').textContent = `${paperIndex + 1} / ${paperLooks.length}`;
}

/**
 * Sheets above the centre scroll away untouched; sheets below tuck in behind it, a little smaller.
 * Only the inner sheet moves: the slide box is the scroll-snap area and must stay where layout put it.
 */
function layoutStack() {
  stackFrame = 0;
  const stack = $('paperStack');
  const mid = stack.scrollTop + stack.clientHeight / 2;
  const peek = parseFloat(getComputedStyle(stack).paddingTop) || 14;
  for (const slide of stackSlides()) {
    const h = slide.offsetHeight || 1;
    const centre = slide.offsetTop + h / 2;
    const d = (centre - mid) / h;
    const face = slide.firstElementChild as HTMLElement | null;
    if (!face) continue;
    const a = Math.min(Math.abs(d), 2);
    // Neighbours show a plain sliver; their decoration fades in as they reach the centre.
    face.style.setProperty('--ornament', Math.min(1, Math.max(0, (0.92 - a) / 0.4)).toFixed(2));
    if (d <= 0) {
      face.style.transform = a > 0.01 ? `scale(${(1 - Math.min(a, 1) * 0.03).toFixed(3)})` : '';
      face.classList.toggle('lifted', a > 0.02 && a < 0.98);
      slide.style.zIndex = '200';
      continue;
    }
    face.classList.remove('lifted');
    // Each sheet underneath sticks out a little further than the one above it: two visible slivers.
    const scale = 1 - a * 0.045;
    const reach = Math.min(a, 1) * peek * 0.5 + Math.max(0, a - 1) * peek * 0.42;
    const offset = (h / 2) * (1 - scale) + reach;
    face.style.transform = `translateY(${(offset - (centre - mid)).toFixed(1)}px) scale(${scale.toFixed(3)})`;
    slide.style.zIndex = String(100 - Math.round(a * 20));
  }
}

function nearestSlide(): number {
  const stack = $('paperStack');
  const mid = stack.scrollTop + stack.clientHeight / 2;
  let best = paperIndex;
  let gap = Infinity;
  stackSlides().forEach((slide, i) => {
    const dist = Math.abs(slide.offsetTop + slide.offsetHeight / 2 - mid);
    if (dist < gap) { gap = dist; best = i; }
  });
  return best;
}

function settleStack() {
  clearTimeout(stackSettle);
  const i = nearestSlide();
  if (i === paperIndex) return;
  paperIndex = i;
  placeWriter();
  const id = paperLooks[i]?.id;
  if (id && paperOptions[i]?.owned && id !== noteChoice.paper) chooseStyle('paper', id);
}

function scrollToPaper(i: number, smooth: boolean) {
  const stack = $('paperStack');
  const slide = stackSlides()[i];
  if (!slide) return;
  stack.scrollTo({ top: slide.offsetTop - (stack.clientHeight - slide.offsetHeight) / 2, behavior: smooth && !calmMotion.matches ? 'smooth' : 'auto' });
  layoutStack();
}

function renderNoteStyles(repaint = true) {
  renderStyleChooser($('noteStyles'), NOTE_LOOK_KINDS, (kind) => noteChoice[kind as Exclude<MessageStyleKind, 'sign'>] ?? '');
  if (repaint) paintPaperStack();
}

function showStyleRequirement(requirement: string) {
  $('styleRequirementText').textContent = requirement || '暂未开放';
  $('styleRequirementModal').hidden = false;
}

function chooseStyle(kind: MessageStyleKind, id: string) {
  const option = styleOptions(garden?.messageStyles, me, kind).find((option) => option.look.id === id);
  if (!option?.owned) { showStyleRequirement(option?.requirement ?? '暂未开放'); return; }
  if (kind === 'sign') signChoice = id;
  else noteChoice[kind] = id;
  renderSignStyles();
  renderNoteStyles(kind !== 'paper');
  void act([{ op: 'setMessageStyle', kind, styleId: id }]).then((ok) => {
    if (!ok) {
      syncStyleChoices();
      if (kind === 'paper' && !$('noteModal').hidden) {
        buildPaperStack();
        scrollToPaper(paperIndex, false);
      }
    }
    renderSignStyles();
    renderNoteStyles(!ok || kind !== 'paper');
  });
}

function signCard(s: { by: string; at: number; text: string; styleId?: string; readBy?: string[] }, extra: string, meta?: string) {
  const paint = paintSign(garden?.messageStyles, s.styleId);
  const fresh = s.readBy ? !s.readBy.includes(me) : false;
  const head = meta ?? `<b>${esc(nickOf(s.by))}</b> · ${ago(s.at)}`;
  return `<div class="note styled${fresh ? ' new' : ''} ${extra}" data-look="${esc(s.styleId ?? '')}" style="${signCss(paint)}">${head}<div class="text">${esc(s.text)}</div></div>`;
}

function paperCard(meta: string, text: string, styleIds: NoteStyleIds | undefined, by: string, extra = '') {
  const paint = paintNote(garden?.messageStyles, styleIds);
  const stamp = paint.accent ? `<i class="style-stamp" style="background:${paint.accent}"></i>` : '';
  const signoff = paint.signoff ? `<div class="style-signoff" style="color:${paint.signoffInk}">${esc(nickOf(by))}</div>` : '';
  return `<div class="note paperish styled letter paper-face ${noteFoldClass(paint)} ${extra}" data-frame="${paint.frame}" style="${noteCss(paint)};${safeCss(paint.frame)}"><span class="paper-ornament" aria-hidden="true">${paperMarkSvg(paint.frame)}</span><div class="paper-body">${stamp}<div class="meta">${meta}</div><div class="text">${esc(text)}</div>${signoff}</div></div>`;
}

function paintFound(note: Note | undefined) {
  const sheet = $('foundSheet');
  const paint = paintNote(garden?.messageStyles, note?.styleIds);
  mountPaper(sheet, paint);
  const stamp = $('foundStamp');
  stamp.hidden = !paint.accent;
  if (paint.accent) stamp.style.background = paint.accent;
  const signoff = $('foundSignoff');
  signoff.hidden = !paint.signoff;
  signoff.textContent = paint.signoff && note ? nickOf(note.by) : '';
  if (paint.signoff) signoff.style.color = paint.signoffInk;
}

let signPlot = -1, digPlot = -1;
function plotAction(i: number) {
  if (!garden) return;
  if (!plotOpen(garden, i)) { openExpand(); return; }
  const p = garden.plots[i];
  switch (tool) {
    case 'look': showPlot(i); break;
    case 'plant':
      if (p) { tendPlot(i); return; }
      if (seed === 'starlight' && !starlightSeedFor(garden, me)) seed = 'tulip';
      act([{ op: 'plant', plot: i, species: seed, seed: Math.floor(Math.random() * 1e9) }], seed === 'starlight' ? '种下了，记得照顾它' : `种下了${speciesOf(seed).name}，记得浇水`, sfx.plant)
        .then((ok) => { if (ok && seed === 'starlight') { seed = 'tulip'; renderSeeds(); } });
      break;
    case 'sign':
      signPlot = i;
      $('signWhere').textContent = p ? `插在这株${speciesOf(p.species).name}旁边` : `插在${plotName(i)}旁边`;
      ($('signText') as HTMLTextAreaElement).value = '';
      $('signCount').textContent = '0 / 80';
      syncStyleChoices();
      renderSignStyles();
      $('signModal').hidden = false;
      setTimeout(() => $('signText').focus(), 50);
      break;
    case 'feed': toast('点池塘喂鱼'); break;
    case 'decor': break;
    case 'dig':
      if (!p) { toast('这里本来就是空的'); return; }
      digPlot = i;
      $('digText').textContent = `这株${speciesOf(p.species).name}是${nickOf(p.plantedBy)}种的，铲掉就没有了。`;
      $('digModal').hidden = false;
      break;
  }
}

function openHide() {
  if (!noteDraft?.at || !noteDraft.island) return;
  $('noteWhere').textContent = `藏在你选的地方 · ${areaName(noteDraft.island, noteDraft.at.x, noteDraft.at.z)}`;
  noteText.value = '';
  ($('noteHint') as HTMLInputElement).value = '';
  syncStyleChoices();
  $('noteModal').hidden = false;
  buildPaperStack();
  renderNoteStyles(false);
  scrollToPaper(paperIndex, false);
  setTimeout(() => noteText.focus({ preventScroll: true }), 50);
}
$('paperStack').addEventListener('scroll', () => {
  if (!stackFrame) stackFrame = requestAnimationFrame(layoutStack);
  clearTimeout(stackSettle);
  stackSettle = window.setTimeout(settleStack, 140);
}, { passive: true });
$('paperStack').addEventListener('scrollend', settleStack);
$('paperStack').addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const slide = target.closest<HTMLElement>('.paper-slide');
  const option = paperOptions[Number(slide?.dataset.index)];
  if (slide?.classList.contains('active') && option && !option.owned) {
    showStyleRequirement(option.requirement);
    return;
  }
  if (slide && !slide.classList.contains('active')) scrollToPaper(Number(slide.dataset.index), true);
});
$('paperStack').addEventListener('keydown', (e) => {
  if (e.target !== e.currentTarget || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  e.preventDefault();
  scrollToPaper(paperIndex + (e.key === 'ArrowDown' ? 1 : -1), true);
});
$('paperPrev').addEventListener('click', () => scrollToPaper(paperIndex - 1, true));
$('paperNext').addEventListener('click', () => scrollToPaper(paperIndex + 1, true));
noteText.addEventListener('input', syncGhosts);
window.addEventListener('resize', () => {
  if (!$('noteModal').hidden) scrollToPaper(paperIndex, false);
});
$('noteOk').addEventListener('click', () => {
  settleStack();
  if (!paperOptions[paperIndex]?.owned) { showStyleRequirement(paperOptions[paperIndex]?.requirement ?? '暂未开放'); return; }
  const text = noteText.value.trim();
  if (!text) { toast('写点什么吧', 'bad'); return; }
  $('noteModal').hidden = true;
  const styleIds: NoteStyleIds = {};
  for (const kind of NOTE_STYLE_KINDS) styleIds[kind] = noteChoice[kind];
  const d = noteDraft;
  if (!d?.at || !d.island) return;
  const where = areaName(d.island, d.at.x, d.at.z);
  act([{ op: 'hide', id: d.id, x: d.at.x, y: d.at.y, z: d.at.z, text, hint: ($('noteHint') as HTMLInputElement).value, styleIds }], `藏好了，在${where}，等 TA 来找`, sfx.paper)
    .then((ok) => { if (ok) clearNoteDraft(); if (tool === 'sign') renderSignBar(); render(); });
});
$('signStyles').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-style-id]');
  if (!btn?.dataset.styleKind || !btn.dataset.styleId) return;
  chooseStyle(btn.dataset.styleKind as MessageStyleKind, btn.dataset.styleId);
});
$('noteStyles').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-style-id]');
  if (!btn?.dataset.styleKind || !btn.dataset.styleId) return;
  chooseStyle(btn.dataset.styleKind as MessageStyleKind, btn.dataset.styleId);
});

// ---------- pointer on the island ----------
const canvas = world.renderer.domElement;
let down: { x: number; y: number; id: number; painting: boolean; paint?: 'water' | 'harvest' | null; plots: number[] } | null = null;
let indoorDrag: {x:number;y:number} | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!garden) return;
  world.dog.clearPointer();
  if (!e.isPrimary && !world.insideHome) { down = null;indoorDrag=null;world.controls.enabled = true;return; }
  if(world.insideHome && indoorDrag)return;
  if (e.button !== 0) return;
  unlockAudio();
  const hit = world.pick(e.clientX, e.clientY);
  // dragging across plots with the watering can (or while harvesting) does them all, instead of rotating the view
  const paint = !world.dogObservation.active && tool === 'plant' && hit?.kind === 'plot' ? tendKind(hit.plot) : null;
  const painting = paint === 'water' || paint === 'harvest';
  down = { x: e.clientX, y: e.clientY, id: e.pointerId, painting, paint, plots: painting ? [hit!.plot] : [] };
  if(world.insideHome) { indoorDrag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return; }
  if (painting) { world.controls.enabled = false; world.highlight(hit!.plot); }
});
let hover: Pick<PointerEvent, 'clientX' | 'clientY'> | null = null;
canvas.addEventListener('pointerleave', () => { hover = null; });
canvas.addEventListener('pointermove', (e) => {
  if (!garden) return;
  if(world.insideHome) {
    if(indoorDrag && down?.id===e.pointerId) {
      world.indoorWalk?.look(e.clientX-indoorDrag.x,e.clientY-indoorDrag.y);
      indoorDrag={x:e.clientX,y:e.clientY};
    }
    return;
  }
  if (!down && e.pointerType === 'mouse' && world.dog.visible && !calmMotion.matches) {
    const at = world.pickPlane(e.clientX, e.clientY, world.dog.position.y);
    if (at) world.dog.pointAt(at.x, at.y, at.z);
    else world.dog.clearPointer();
  }
  if (petInteraction && e.pointerType === 'mouse' && !down) {
    if (!petInteraction.at) previewPetAt(pickInteractionGround(e.clientX, e.clientY));
    return;
  }
  if (down?.painting && e.pointerId === down.id) {
    const hit = world.pick(e.clientX, e.clientY);
    if (hit?.kind === 'plot' && !down.plots.includes(hit.plot)) { down.plots.push(hit.plot); world.highlight(hit.plot); }
    return;
  }
  if (tool === 'decor' && decorKind && e.pointerType === 'mouse' && !down) {
    const g = world.pickDecorGround(e.clientX, e.clientY);
    if (g) { ghostAt = { x: g.x, z: g.z }; world.previewDecor(decorKind, g.x, g.z, decorRot, decorOk(g.x, g.z)); }
    return;
  }
  if (!down && e.pointerType === 'mouse') {
    hover = e;
  }
});
const up = (e: PointerEvent) => {
  if (!down || e.pointerId !== down.id) return;
  const d = down; down = null;indoorDrag=null;
  world.controls.enabled = !world.insideHome;
  if (d.painting) { world.highlight(-1); if (d.paint === 'water') waterPlots(d.plots); else harvestPlots(d.plots); return; }
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) { if(!world.insideHome)userMovedView(); return; } // that was a drag to rotate
  tap(e.clientX, e.clientY, e.pointerType);
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointerleave', () => world.dog.clearPointer());
canvas.addEventListener('pointercancel', () => { down = null;indoorDrag=null;world.controls.enabled = !world.insideHome;world.highlight(-1); });

function tap(x: number, y: number, pointer: string) {
  if (world.dogObservation.active) return;
  if (!garden) return;
  const homeHit = world.pick(x,y);
  if (world.insideHome) {
    if (homeHit?.kind==='home') useHomePart(homeHit.id!);
    return;
  }
  if (petInteraction) {
    if (petInteraction.pending) return;
    petInteraction.at = pickInteractionGround(x, y);
    renderPetInteraction();
    return;
  }
  if (homeHit?.kind==='home') {
    if (homeHit.id==='entry_front_hinge') void enterHome();
    else { const message=world.home.toggle(homeHit.id!);if(message)toast(message); }
    return;
  }
  // decorations: first tap (touch) shows where it goes, the next tap there places it
  if (tool === 'decor') {
    const hit = world.pick(x, y);
    if (!decorKind) {
      if (hit?.kind === 'decor') showDecor(hit.id!);
      else toast('先在下面选一件装饰');
      return;
    }
    const g = world.pickDecorGround(x, y);
    if (!g) return;
    const near = ghostAt && Math.hypot(ghostAt.x - g.x, ghostAt.z - g.z) < 0.6;
    if (pointer !== 'mouse' && !near) { ghostAt = { x: g.x, z: g.z }; world.previewDecor(decorKind, g.x, g.z, decorRot, decorOk(g.x, g.z)); return; }
    const at = pointer === 'mouse' || !ghostAt ? { x: g.x, z: g.z } : ghostAt;
    if (!decorOk(at.x, at.z)) { toast(isTree(decorKind) ? '这里种不下，树要离别的树、装饰和岛边远一点' : '这里放不下，换个草地上的位置', 'bad'); sfx.bad(); return; }
    const kind = decorKind;
    const tk = isTree(kind) ? (kind.slice(5) as TreeKind) : null;
    if (tk && (garden?.trees.length ?? 0) >= MAX_TREES) { toast(`岛上最多种 ${MAX_TREES} 棵树`, 'bad'); return; }
    const action: Action = tk ? { op: 'plantTree', id: uid(), kind: tk, x: at.x, z: at.z } : { op: 'place', id: uid(), kind: kind as DecorKind, x: at.x, z: at.z, rot: decorRot };
    act([action], tk ? `种下了一棵${treeOf(tk).name}，过几天就长大了` : `摆好了${placeName(kind)}`, sfx.plant).then(() => {
      const left = tk ? garden?.saplings[tk] ?? 0 : garden?.inventory[kind as DecorKind] ?? 0;
      if (left <= 0) { decorKind = null; world.previewDecor(null); updateHint(); }
      ghostAt = null;
      renderDecorBar();
    });
    return;
  }

  // hiding a note: tap anywhere on an island to choose the point, then confirm in the bar
  if (tool === 'sign' && signMode === 'note') { pickNoteSpot(x, y); return; }

  // finding a note: a tap anywhere inside a glowing circle, or on one of the old hiding spots
  const hidden = hiddenForMe();
  if (hidden.length && (tool === 'look' || tool === 'sign')) {
    // circles are drawn over everything on the grass, so test the tap against each circle's own ground plane
    let inArea: { note: Note; index: number } | null = null, pt: Vector3 | null = null;
    if (garden) for (const level of new Set(hidden.flatMap((n) => noteCircles(n).map((c) => c.y)))) {
      const p = world.pickPlane(x, y, level), hit = p ? noteCircleAt(garden.notes, me, p.x, p.z, (n, c) => noteGuesses.has(guessKey(n, c))) : null;
      if (hit && noteCircles(hit.note)[hit.index].y === level) { inArea = hit; pt = p; break; }
    }
    if (inArea && pt) {
      const circle = noteCircles(inArea.note)[inArea.index];
      if (noteGuesses.has(guessKey(inArea.note, circle))) { toast('这个圈已经找过了，去别的发光圈看看', 'love'); return; }
      findNote(inArea.note, { x: pt.x, z: pt.z }, circle);
      return;
    }
    const spot = world.spotAt(x, y, hidden.filter((n) => !n.place).map((n) => n.spot));
    if (spot) { findNote(hidden.find((n) => n.spot === spot && !n.place)!); return; }
  }

  // digging for a mystery: the buried chest, the treasure map's X
  if (tool === 'dig' && garden) {
    const ground = world.pickGround(x, y);
    if (ground && digTarget(garden, me, ground.x, ground.z)) {
      act([{ op: 'questDig', x: ground.x, z: ground.z }], '挖到了！✨ 右上角旗帜里看看', sfx.harvest);
      return;
    }
  }

  const hit = world.pick(x, y);
  if (tool === 'look' && !document.querySelector('.modal:not([hidden])')) {
    const at = !hit ? world.pickPoint(x, y) ?? world.pickPetGround(x, y) : null;
    const target = hit?.kind === 'landscape' ? { kind: 'landscape' as const, id: hit.id! }
      : at ? { kind: 'ground' as const, x: at.x, z: at.z } : null;
    if (target) gardenObservations.observe(garden, target, now(), kind => {
      const point = target.kind === 'landscape' ? landscapeItem(target.id) : target;
      return !!point && world.dog.observeNearby(kind, point);
    });
  }
  if (!hit) {
    if (tool === 'dig' && garden) {
      const ground = world.pickGround(x, y);
      if (ground && digNear(garden, me, ground.x, ground.z) < 2.2) { toast('铲子碰到了什么……好像就在附近，再找找'); return; }
    }
    if (tool === 'dig') {
      const ground = world.pickGround(x, y);
      const id = ground && world.landscape.grassAt(ground.x, ground.z);
      if (id) { showLandscape(id); return; }
      // Search the chosen ground on the server; unknown locations are never preloaded.
      if (ground && garden?.mysteries?.instances.some(q => q.status === 'active')) {
        const before = garden.mysteries.instances.filter(q => q.progress.dig).length;
        void act([{ op: 'questSearch', x: ground.x, z: ground.z }]).then(ok => {
          if (ok && (garden?.mysteries?.instances.filter(q => q.progress.dig).length ?? 0) > before) {
            toast('挖到了！✨ 右上角旗帜里看看'); sfx.harvest();
          }
        });
      }
    }
    // looking around under stones etc.: a gentle nudge when nothing is there
    if (tool === 'look' && hidden.length && world.spotAt(x, y, Object.keys(SPOT_POS))) toast('这里什么也没有……');
    hideInfo(); return;
  }
  switch (hit.kind) {
    case 'landscape':
      if (tool === 'look' || tool === 'dig') showLandscape(hit.id!);
      return;
    case 'construction': manorUI.showPlan(); return;
    case 'amenity':
      if (hit.id === 'observatory') {
        openInfo(() => '<h2>小观星台</h2><p>沿着小径来这里坐一会儿，等夜空中的星星亮起来。</p>');
        return;
      }
      if(hit.id==='fountain') {hideInfo();world.amenities.toggleFountain();sfx.water();return;}
      workbenchUI.showBench();
      return;
    case 'gift': openGift(); return;
    case 'industry': if (hit.id === 'airport') { airportUI.show(); return; } void industryUI.onPick(hit.id!); return;
    case 'tropical': void tropicalUI.onPick(hit.id!); return;
    case 'snow': void snowUI.onPick(hit.id!); return;
    case 'volcano': void volcanoUI.onPick(hit.id!); return;
    case 'resource': void resourceUI.onPick(hit.id!); return;
    // the first tap flies over to the lighthouse island; a tap there opens its panel
    case 'lighthouse': if (world.view !== 'lighthouse') setView('lighthouse'); else lighthouseUI.show(); return;
    case 'farm': void manorUI.onPick(hit.id!); return;
    case 'petBed': startPetInteraction('bed'); return;
    case 'dog':
      if (tool === 'feed') feedPet(); else {
        // same 8-second window → same line; don't stack it while one is already on screen
        const observation = world.dog.observe();
        if (observation && !observationsUI.busy) observationsUI.show([{ id: `dog:${Date.now()}`, text: observation }]);
        showPet();
      }
      return;
    case 'problem': if (tool !== 'dig') fixProblem(hit.id!); return;
    case 'happening': claim(hit.id!); return;
    case 'islet': openExpand(); return;
    case 'pond':
      if (tool === 'feed') feedFish(world.pickPoint(x, y) ?? undefined); else if (tool === 'look') showPond();
      return;
    case 'decor':
      if (tool === 'dig') { act([{ op: 'pickup', id: hit.id! }], '收回仓库了', sfx.tap); return; }
      if (tool === 'look') showDecor(hit.id!);
      return;
    case 'mark':
      if (hit.id === 'hungry') feedFish(); else if (hit.id === 'harvest' || hit.id === 'crop') harvestPlots([hit.plot]); else waterPlots([hit.plot]);
      return;
    case 'questChest': {
      const q = garden.mysteries?.instances.find((x) => x.questId === 'stone_secret' && x.ownerMemberId === me);
      if (q) act([{ op: 'quest', instanceId: q.id, verb: 'open' }], '打开了，去记录里看看 ✨', sfx.harvest);
      return;
    }
    case 'questMark': {
      const k = visibleMarks(garden, now()).find((x) => x.id === hit.id);
      if (!k) return;
      const w = pointWorld(k.at, homeTerrainLevel(garden));
      // Quest actions are validated only on the server; play feedback after confirmation so refusals (e.g. a
      // freshly planted sprout) never flash a success toast first.
      if (k.verb === 'dig') {
        void act([{ op: 'questDig', x: w.x, z: w.z }]).then((ok) => { if (ok) { toast('挖到了！✨ 右上角旗帜里看看'); sfx.harvest(); } });
        return;
      }
      if (k.verb === 'search') {
        // the empty bottle on the shore: pick it up, then write a line into it in the quest panel
        void act([{ op: 'questSearch', x: w.x, z: w.z }]).then((ok) => { if (ok) { sfx.tap(); mysteriesUI.open(); } });
        return;
      }
      const picked = k.verb === 'find' || k.verb === 'read';
      void act([{ op: 'quest', instanceId: k.instanceId, verb: k.verb }]).then((ok) => {
        if (!ok) return;
        sfx.harvest();
        if (picked) mysteriesUI.open(); else toast('✨ 右上角旗帜里看看');
      });
      return;
    }
    case 'chalk': showBoardCard(); return;
    case 'board': showBoardCard(); return;
    case 'mailbox': openMailbox(); return;
    case 'tree': {
      const tr = garden.trees.find((x) => x.id === hit.id);
      if (!tr) return;
      if (tool === 'dig') {
        confirmBox(`挖起${treeOf(tr.kind).name}？`, '挖起来会变回一棵树苗放回仓库，重新种下后要从头长。想换个地方又不想重新长，用「看看」点这棵树，选「搬到别处」。', '挖起来', () => act([{ op: 'moveTree', id: tr.id }], '树苗放回仓库了', sfx.tap));
        return;
      }
      // a ready tree shakes first; its card (with 「搬到别处」) follows, as with the card's own shake button
      if (treeShakeReady(garden, tr, me, now())) { shakeTree(tr.id); setTimeout(() => showTree(tr.id), 300); } else showTree(tr.id);
      return;
    }
    case 'sign': if (tool === 'look' || tool === 'sign') { openBoard(hit.id); return; } break;
    case 'spot': return;
  }
  if (hit.plot >= 0) plotAction(hit.plot);
}

// ---------- shared landscape cleanup ----------
let cleanupPending = false;
function showLandscape(id: string) {
  const item = landscapeItem(id);
  if (!garden || !item) return;
  openInfo(() => {
    if (!garden) return '';
    const c = landscapeCleanup(garden, item, now()), reason = c.reason, mats = stockText(c.materials);
    world.landscape.highlight(reason === '这里已经整理过了' ? null : id);
    const sized = c.regrown ? `又长出来的${item.name.replace(/^原来的/, '')}` : item.name;
    return `<h3>${esc(sized)}<small>花园整理</small></h3>
      <p>${item.kind === 'grass' ? '修掉选中范围内的草叶，留下平整的草地。' : '移除选中的环境对象，腾出位置布置花园。'}过几天会在原地慢慢长回来，最多长到原来那么大；放了装饰或种了树的地方就不会再长。</p>
      ${c.regrown ? `<p class="muted">现在大约是原来的 ${Math.round(c.regrown * 100)}%，越大整理得越多。</p>` : ''}
      <p>整理可获得 <b>✿ ${c.petals} 片花瓣</b>${mats ? ` · <b>${mats}</b>` : ''}${item.kind === 'tree' && !c.regrown ? ' · 已种下自己的树，就能替换原树' : ''}</p>
      ${reason ? `<p class="muted" role="status">${esc(reason)}</p>` : ''}
      <div class="btns"><button class="primary small" data-cleanup="${esc(id)}" ${reason || cleanupPending ? 'disabled' : ''}>整理这里 · ✿ +${c.petals}</button>
      <button class="pill small" data-cancel-cleanup>取消</button></div>`;
  });
  $('info').classList.add('cleanup');
}
$('info').addEventListener('click', async (e) => {
  const el = e.target as HTMLElement;
  if (el.closest('[data-cancel-cleanup]')) { hideInfo(); return; }
  const button = el.closest<HTMLButtonElement>('[data-cleanup]');
  if (!button || button.disabled || cleanupPending || busy || !garden) return;
  const id = button.dataset.cleanup!, item = landscapeItem(id);
  const c = item && landscapeCleanup(garden, item, now());
  if (!item || !c || c.reason) return;
  cleanupPending = true; button.disabled = true;
  const currentInfo = info;
  try {
    const ok = await act([{ op: 'clearLandscape', id }]);
    if (ok) {
      const mats = stockText(c.materials);
      toast(`整理了${item.name} · ✿ +${c.petals}${mats ? ` ${mats}` : ''}`); sfx.coin();
      if (info === currentInfo) hideInfo();
    }
  } finally { cleanupPending = false; if (info) info(); }
});

// ---------- signs & message board ----------
$('signText').addEventListener('input', () => { $('signCount').textContent = `${($('signText') as HTMLTextAreaElement).value.length} / 80`; });
$('signOk').addEventListener('click', () => {
  const text = ($('signText') as HTMLTextAreaElement).value.trim();
  if (!text) { toast('写点什么吧', 'bad'); return; }
  $('signModal').hidden = true;
  act([{ op: 'sign', plot: signPlot, text, id: uid(), styleId: signChoice || undefined }], 'TA 下次打开就能看到', sfx.plant);
});

function openBoard(focus?: string) {
  if (!garden) return;
  type Item = { at: number; html: string };
  const items: Item[] = garden.signs.map((s) => ({
    at: s.at,
    html: signCard(s, s.id === focus ? 'focus' : '', `<div class="meta"><b>${esc(nickOf(s.by))}</b> · ${ago(s.at)} · 木牌${signVisible(garden!, s) ? '' : '（已收起）'}</div>`),
  }));
  for (const n of garden.notes) {
    if (n.foundAt) items.push({ at: n.foundAt, html: paperCard(`<b>${esc(nickOf(n.by))}</b> 藏在${esc(noteWhere(n))}的纸条 · ${esc(nickOf(n.foundBy!))}${ago(n.foundAt)}找到`, n.text, n.styleIds, n.by) });
    else if (n.by === me) items.push({ at: n.at, html: paperCard(`你藏在${esc(noteWhere(n))}的纸条 · ${ago(n.at)} · TA 还没找到`, n.text, n.styleIds, n.by, 'pending') });
  }
  items.sort((a, b) => b.at - a.at);
  $('boardList').innerHTML = items.length ? items.map((x) => x.html).join('')
    : '<p class="muted">还没有留言。用<b>留言</b>工具插一块小木牌，或者藏一张纸条吧。</p>';
  boardTab('notes');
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

// ---------- shop ----------
type ShopTab = 'seeds' | 'fish' | 'decor' | 'tree' | 'land' | 'pet';
let shopTab: ShopTab = 'seeds';
function openShop(tab: ShopTab = shopTab) {
  shopTab = tab;
  renderShop();
  $('shopModal').hidden = false;
}
function renderShop() {
  if (!garden) return;
  const g = garden;
  $('shopPetals').textContent = String(g.petals);
  document.querySelectorAll<HTMLButtonElement>('#shopTabs button').forEach((b) => b.classList.toggle('on', b.dataset.shop === shopTab));
  const card = (title: string, sub: string, price: number, btn: string, attrs: string, disabled = false, swatch = '') => `
    <div class="item">${swatch}<div class="item-t"><b>${title}</b><small>${sub}</small></div>
    <button class="primary small${disabled ? ' off' : ''}" ${attrs} ${disabled ? 'disabled' : ''}>${btn}${price ? ` ✿ ${price}` : ''}</button></div>`;
  let html = '';
  switch (shopTab) {
    case 'seeds':
      html = SPECIES.filter((s) => s.price > 0).map((s) => {
        const owned = g.species.includes(s.id);
        return card(s.name, `${s.blurb} · 约 ${s.hours} 小时开花 · 每茬 ✿ ${s.yield}`, owned ? 0 : s.price, owned ? '已解锁' : '解锁', `data-unlock="${s.id}"`, owned,
          img(flowerThumb(s.id), s.name));
      }).join('') + `<p class="muted small-print">基础花种（雏菊、郁金香、薰衣草、百合、绣球、玫瑰、向日葵）一直免费。</p>`
        + `<h3 class="sec">蔬菜<small>跟着主岛的等级解锁，不用花瓣</small></h3>` + CROPS.map((c) => {
          const open = cropOpen(g, c);
          return `<div class="item${open ? '' : ' is-locked'}"><span class="seed-art">${img(flowerThumb(c.id), c.name)}${open ? '' : LOCK}</span><div class="item-t"><b>${c.name}</b><small>${c.blurb} · 约 ${c.hours} 小时成熟 · ${c.cuts === 1 ? '收一次' : `每茬`} ✿ ${c.yield}</small></div>
            <button class="${open ? 'primary small off' : 'pill small'}" ${open ? 'disabled' : `data-whylocked="${c.id}"`}>${open ? '已解锁' : `主岛${LEVEL_NAMES[c.level]}`}</button></div>`;
        }).join('');
      break;
    case 'fish':
      html = FISH.map((f) => card(f.name, `${f.blurb}${g.fish.some((x) => x.kind === f.kind) ? ' · 池塘里有' : ''}`, f.price, f.price ? '买一条' : '领一条', `data-fish="${f.kind}"`, g.fish.length + airportFishReserved(g) >= fishCapacity(g), img(fishThumb(f.kind), f.name)))
        .join('') + `<p class="muted small-print">池塘最多 ${fishCapacity(garden!)} 条，现在 ${g.fish.length} 条。鱼要每天喂，不喂会不动，但不会死。</p>`;
      break;
    case 'decor':
      html = SHOP_DECOR.map((d) => card(d.name, `${d.blurb}${g.inventory[d.kind] ? ` · 仓库里 ${g.inventory[d.kind]} 个` : ''}`, d.price, '买', `data-buydecor="${d.kind}"`, false, img(decorThumb(d.kind), d.name))).join('')
        + `<p class="muted small-print">买来的装饰放在仓库里，从<b>仓库 → 装饰</b>选择摆放。稻草人能防偷种子的鸟。</p>`;
      break;
    case 'tree':
      html = TREES.map((x) => card(saplingName(x.kind), `${x.blurb} · 种在草地上，约 ${x.days} 天长成 · 长大后每人每天摇一次掉 ✿ ${x.shake[0]}–${x.shake[1]}${g.saplings[x.kind] ? ` · 仓库里 ${g.saplings[x.kind]} 棵` : ''}`, x.price, '买', `data-buytree="${x.kind}"`, false, img(treeThumb(x.kind, 2), x.name)))
        .join('') + `<p class="muted small-print">树苗放在仓库里，从<b>仓库 → 装饰</b>选择种到草地上；岛上最多 ${MAX_TREES} 棵，现在 ${g.trees.length} 棵。</p>`;
      break;
    case 'pet':
      html = g.pet ? card(g.pet.name, `你们的金毛 · ${PET_STAGES[petAge(g.pet, now()).stage]}`, 0, '看看它', 'data-showpet="1"', false, img(dogThumb(), '金毛'))
        : card('金毛小狗', '会慢慢长大，要每天喂；吃饱了会帮忙赶走偷吃的鸟、兔子、松鼠', 0, '免费领养', 'data-adopt="1"', false, img(dogThumb(), '金毛'));
      if (g.pet) html += PET_FOODS.filter((f) => f.treat).map((f) => card(`${f.icon} ${f.name}`, `${f.blurb} · 亲密度 +${f.love}${g.pet!.pantry?.[f.id] ? ` · 储物柜里 ${g.pet!.pantry[f.id]} 份` : ''}`, f.price, '买一份', `data-buytreat="${f.id}"`)).join('')
        + `<p class="muted small-print">零食放在储物柜里，在小狗面板里给它；每人每天最多给 2 次。</p>`;
      break;
    case 'land':
      // Only what the shop sells here; building projects live on the blackboard's 建设 page.
      html = `<div class="item shop-link"><div class="item-t"><b>${(() => { const goal = homeGoal(g); return goal ? `${goalTitle(goal.level)} · ${goal.done} / ${goal.total}` : '主岛已经是三级'; })()}</b><small>${(() => { const goal = homeGoal(g); return goal ? `升级以后：${goal.gains.join('；')}` : '还可以在建设页添置庄园设施'; })()}</small></div><button class="pill small" data-open-construction="1">看进度</button></div>` + card('小岛花圃', '吊桥那边的小岛，多 4 块地', g.isletOpen ? 0 : ISLET_PRICE, g.isletOpen ? '已开垦' : '开垦', 'data-expand="1"', g.isletOpen, img(isletThumb(), '小岛'))
        + `<div class="item shop-link"><div class="item-t"><b>庄园与工厂建设</b><small>两人各放一块奠基石、一起送材料来建造。进度和材料都在门口小黑板的「建设」页。</small></div><button class="pill small" data-open-construction="1">去看看</button></div>`;
      break;
  }
  $('shopList').innerHTML = html;
}
$('shopTabs').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-shop]');
  if (b) { shopTab = b.dataset.shop as ShopTab; renderShop(); }
});
$('shopList').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b || b.disabled || !garden) return;
  if (b.dataset.whylocked) { openUnlock(b.dataset.whylocked); return; }
  if (b.dataset.unlock) {
    const sp = speciesOf(b.dataset.unlock);
    if (await act([{ op: 'unlock', species: sp.id }], `解锁了${sp.name}，去种吧`, sfx.coin)) seed = sp.id;
  }
  if (b.dataset.fish) await act([{ op: 'buyFish', kind: b.dataset.fish as never, id: uid() }], `${fishOf(b.dataset.fish).name}游进了池塘`, sfx.coin);
  if (b.dataset.buytree) await act([{ op: 'buyTree', kind: b.dataset.buytree as TreeKind }], `买了一棵${saplingName(b.dataset.buytree)}，用装饰工具种到草地上`, sfx.coin);
  if (b.dataset.buytreat) await act([{ op: 'buyTreat', food: b.dataset.buytreat as PetFoodId }], `买了${petFood(b.dataset.buytreat)!.name}，放进了储物柜`, sfx.coin);
  if (b.dataset.buydecor) await act([{ op: 'buyDecor', kind: b.dataset.buydecor as DecorKind }], `买了${decorOf(b.dataset.buydecor).name}，去仓库的装饰分类摆出来`, sfx.coin);
  if (b.dataset.expand) { $('shopModal').hidden = true; openExpand(); }
  if (b.dataset.openConstruction) { $('shopModal').hidden = true; noticeCenter.open('construction'); return; }
  if (b.dataset.adopt) { $('shopModal').hidden = true; openAdopt(); return; }
  if (b.dataset.showpet) { $('shopModal').hidden = true; showPet(); return; }
  renderShop();
  if (tool === 'plant') renderSeeds();
});
$('btnShop').addEventListener('click', () => openShop());

let confirmFn: (() => void) | null = null;
function confirmBox(title: string, text: string, ok: string, fn: () => void) {
  $('confirmTitle').textContent = title;
  $('confirmText').textContent = text;
  $('confirmOk').textContent = ok;
  confirmFn = fn;
  $('confirmModal').hidden = false;
}
$('confirmOk').addEventListener('click', () => { $('confirmModal').hidden = true; confirmFn?.(); confirmFn = null; });
function openExpand() {
  if (!garden || garden.isletOpen) return;
  confirmBox('开垦小岛花圃', `吊桥那边的小岛可以再种 4 株。要花 ✿ ${ISLET_PRICE}（现在有 ${garden.petals}）。`, `开垦 ✿ ${ISLET_PRICE}`,
    () => act([{ op: 'expand' }], '小岛开垦好了！', sfx.harvest));
}

// ---------- moving the dog's bed or a tree, aiming the ball (the same select / confirm flow for touch and mouse) ----------
let petInteraction: { kind: 'bed' | 'ball' | 'tree'; at: Vector3 | null; pending: boolean; treeId?: string } | null = null;
/** Moving a tree only goes on the main island's grass; the dog's things can also go to the other islands. */
const pickInteractionGround = (x: number, y: number) => petInteraction?.kind === 'tree' ? world.pickDecorGround(x, y) : world.pickPetGround(x, y);

function cancelPetInteraction() {
  if (!petInteraction) return;
  petInteraction = null;
  delete document.body.dataset.petInteraction;
  world.dog.previewBed(null);
  world.dog.previewBall(null);
  world.previewDecor(null);
  $('subBar').hidden = true;
  canvas.style.cursor = '';
  updateHint();
}

function startPetInteraction(kind: 'bed' | 'ball' | 'tree', treeId?: string) {
  if (!garden || busy) return;
  if (kind === 'tree' ? !garden.trees.some((t) => t.id === treeId) : !garden.pet) return;
  if (kind === 'ball' && petHungry(garden, now())) { toast('小狗饿得没力气玩了，先喂点吃的', 'bad'); return; }
  setTool('look');
  hideInfo();
  petInteraction = { kind, at: null, pending: false, treeId };
  document.body.dataset.petInteraction = kind;
  canvas.style.cursor = 'crosshair';
  renderPetInteraction();
}

function previewPetAt(at: Vector3 | null) {
  if (!petInteraction || !garden) return false;
  if (petInteraction.kind === 'tree') {
    const tr = garden.trees.find((t) => t.id === petInteraction!.treeId);
    const ok = !!tr && !!at && treeMoveOk(garden, tr.id, at.x, at.z);
    if (tr && at) world.previewDecor(`tree:${tr.kind}`, at.x, at.z, 0, ok, treeAge(tr, now()).stage); else world.previewDecor(null);
    return ok;
  }
  const ok = !!at && (petInteraction.kind === 'bed' ? petBedSpotOk(garden, at.x, at.z) : ballSpotOk(garden, at.x, at.z));
  if (petInteraction.kind === 'bed') world.dog.previewBed(at, ok);
  else world.dog.previewBall(at, ok);
  return ok;
}

function renderPetInteraction() {
  if (!petInteraction) return;
  const { kind, at, pending } = petInteraction;
  const ok = previewPetAt(at);
  $('hint').textContent = kind === 'bed' ? '点草地选择狗窝的新位置，绿色可以放；选好后点「放在这里」'
    : kind === 'tree' ? '点草地选择树的新位置，绿色可以种；选好后点「种在这里」'
    : '点草地选择球的落点，弧线就是飞行轨迹；选好后点「扔到这里」';
  $('subBar').hidden = false;
  const lead = kind === 'bed' ? '点草地预览狗窝的位置，绿色可以放。' : kind === 'tree' ? '点草地预览树的新位置，绿色可以种。树会保留现在的大小。' : '点草地选择落点，弧线就是球的飞行轨迹。';
  const bad = kind === 'tree' ? '这里种不下，树要离别的树、装饰和岛边远一点。' : '这里不合适，请选空旷的草地。';
  const html = `<div class="sub-note"><div>${lead}</div>
    <div role="status">${pending ? '正在保存…' : !at ? '选好位置后，再点下面的按钮确认。' : ok ? '位置已选好，可以确认或点别处调整。' : bad}</div></div>
    <button class="pill" data-pet-confirm ${!ok || pending ? 'disabled' : ''}>${kind === 'bed' ? '放在这里' : kind === 'tree' ? '种在这里' : '扔到这里'}</button>
    <button class="pill" data-pet-cancel>取消</button>`;
  if ($('subBar').innerHTML !== html) $('subBar').innerHTML = html;
}

$('subBar').addEventListener('click', async (e) => {
  const el = e.target as HTMLElement;
  if (el.closest('[data-pet-cancel]')) { cancelPetInteraction(); return; }
  if (!el.closest('[data-pet-confirm]') || !petInteraction?.at || petInteraction.pending || busy || !garden) return;
  const interaction = petInteraction, { kind, at } = interaction;
  if (kind === 'tree') {
    const tr = garden.trees.find((t) => t.id === interaction.treeId);
    if (!tr || !previewPetAt(at)) return;
    interaction.pending = true;
    renderPetInteraction();
    const ok = await act([{ op: 'relocateTree', id: tr.id, x: at!.x, z: at!.z }], `${treeOf(tr.kind).name}搬好家了`, sfx.plant);
    if (petInteraction !== interaction) return;
    interaction.pending = false;
    if (ok) cancelPetInteraction(); else renderPetInteraction();
    return;
  }
  if (!garden.pet || !previewPetAt(at)) return;
  if (!(kind==='bed'?world.dog.canReach(at!):world.dog.canFetch(at!))) { toast('小狗走不到这里，换个更空旷的位置吧', 'bad'); return; }
  interaction.pending = true;
  renderPetInteraction();
  const action: Action = { op: kind === 'bed' ? 'movePetBed' : 'ball', x: at!.x, z: at!.z };
  const ok = await act([action], kind === 'bed' ? '狗窝搬好了，晚上小狗会在这里睡觉' : `${garden.pet.name}冲出去追球了！`, kind === 'bed' ? sfx.plant : undefined);
  if (ok && kind === 'ball') world.dog.throwBall(at!);
  if (petInteraction !== interaction) return;
  interaction.pending = false;
  if (ok) cancelPetInteraction(); else renderPetInteraction();
});

// ---------- the dog ----------
function openAdopt() {
  if (!garden || garden.pet) return;
  ($('petName') as HTMLInputElement).value = '';
  $('petTitle').textContent = '领养一只小金毛';
  $('petOk').dataset.mode = 'adopt';
  $('petModal').hidden = false;
  setTimeout(() => $('petName').focus(), 50);
}
function openRename() {
  if (!garden?.pet) return;
  ($('petName') as HTMLInputElement).value = garden.pet.name;
  $('petTitle').textContent = '给小狗改个名字';
  $('petOk').dataset.mode = 'rename';
  $('petModal').hidden = false;
}
$('petOk').addEventListener('click', async () => {
  const name = ($('petName') as HTMLInputElement).value.trim();
  if (!name) { toast('给它起个名字吧', 'bad'); return; }
  $('petModal').hidden = true;
  if ($('petOk').dataset.mode === 'rename') { act([{ op: 'renamePet', name }], `现在它叫${name}了`); return; }
  if (await act([{ op: 'adopt', name }], `${name}来到了花园！`, sfx.bark)) { world.dog.happy(); setTimeout(showPet, 600); }
});

function showPet() {
  openInfo(() => {
    const p = garden?.pet;
    if (!p || !garden) return '';
    const t = now(), age = petAge(p, t), hungry = petHungry(garden, t);
    const hearts = Math.min(5, Math.round(p.affection / 20));
    const day = dayOf(garden, t);
    const pets = p.pets?.[me]?.[0] === day ? p.pets[me][1] : 0, plays = p.plays?.[me]?.[0] === day ? p.plays[me][1] : 0;
    const canPet = true, canBall = !hungry && !petSick(p, t);
    const full = Math.max(0, Math.round((p.fedUntil - t) / HOUR));
    return `<h3>${esc(p.name)}<small>${PET_STAGES[age.stage]} · 第 ${Math.floor(age.days) + 1} 天</small></h3>
      <div class="bar"><i style="width:${Math.round(age.t * 100)}%"></i></div>
      <p class="muted">${age.stage < 2 ? `还在长个子，大约 ${Math.max(1, Math.ceil(14 - age.days))} 天后长成大狗狗` : '已经是一只大金毛了'}</p>
      <p>${hungry ? '<span class="warn">饿了</span>，趴在饭盆边上没精神，也没力气赶小动物' : `吃饱了，还能撑 <b>${full} 小时</b>，会帮你们看着花园`}</p>
      ${petCareLine(p, t)}
      ${petFoodSection(p, t)}
      <div class="pet-card">
        <div class="sec-h"><b>💗 亲密度</b><span class="hearts">${'♥'.repeat(hearts)}${'♡'.repeat(5 - hearts)}</span></div>
        <div class="pet-actions">
          <button class="primary small${canPet ? '' : ' off'}" data-pet="pet">摸摸${pets === 0 ? ' <small>+2✿</small>' : ''}</button>
          <button class="primary small gold${canBall ? '' : ' off'}" data-pet="ball">扔球</button>
          <button class="primary small wood" data-pet="bed">移动狗窝</button>
          <button class="primary small wood" data-pet="rename">改名</button>
          <button class="primary small wood" data-pet="follow">跟它看看</button>
        </div>
        <div class="sec-foot">${pets >= PETS_COUNTED && plays >= PLAYS_COUNTED ? '今天的亲密度加满了，想摸多少都可以' : `今天计入亲密度：摸摸 ${Math.min(pets, PETS_COUNTED)}/${PETS_COUNTED} · 玩球 ${Math.min(plays, PLAYS_COUNTED)}/${PLAYS_COUNTED}`}</div>
      </div>
      ${commuteSection(p)}`;
  });
}
/** Fitness, a cold, sulking, and who it's waiting for at the door. */
function petCareLine(p: NonNullable<Garden['pet']>, t: number) {
  const g = garden!, hp = petHealth(p), sick = petSick(p, t), wait = petWaiting(g, t);
  const fit = sick ? '感冒了，歇两天' : hp >= 80 ? '结实得很' : hp >= 50 ? '挺健康' : '还可以多运动';
  const lines = [`<p>体质 <span class="hearts">${'●'.repeat(Math.round(hp / 20))}${'○'.repeat(5 - Math.round(hp / 20))}</span> <span class="muted">${fit} · 多玩球更结实</span></p>`];
  if (sick) lines.push(`<p><span class="warn">🤒 有点感冒</span>，没精神玩球，大约 ${Math.max(1, Math.ceil((p.sickUntil! - t) / HOUR))} 小时后自己会好，也可以带它看医生马上好</p><div class="btns"><button class="primary small" data-pet="vet">看医生 ✿ ${VET_PRICE}</button></div>`);
  else if (petLonely(p, t)) lines.push('<p>🥺 好久没人摸它了，有点闹情绪，摸一摸就好</p>');
  if (wait) {
    const nick = wait.who === me ? '你' : g.members.find((m) => m.id === wait.who)?.nick ?? 'TA';
    lines.push(`<p>🚪 正在门口${wait.kind === 'back' ? `等${esc(nick)}回家` : `送${esc(nick)}出门`}</p>`);
  }
  return lines.join('');
}
/** Meals and treats in the pet panel: each of you can give one meal a day; treats come from the shop. */
function petFoodSection(p: NonNullable<Garden['pet']>, t: number) {
  const g = garden!, canEat = petMealsLeft(g, p, me, t) > 0, treatsLeft = Math.max(0, petTreatsLeft(g, p, me, t));
  const meal = p.meal && petFood(p.meal.food);
  const who = p.meal && (p.meal.by === me ? '你' : g.members.find((m) => m.id === p.meal!.by)?.nick ?? 'TA');
  const meals = PET_FOODS.filter((f) => !f.treat).map((f) =>
    `<button class="pill small food${!canEat || g.petals < f.price ? ' off' : ''}" data-food="${f.id}" title="${esc(f.blurb)}">${f.icon} ${f.name} ${f.price ? `✿${f.price}` : '免费'}</button>`).join('');
  const stock = PET_FOODS.filter((f) => f.treat && p.pantry?.[f.id]);
  const treats = stock.map((f) => `<button class="pill small food${treatsLeft ? '' : ' off'}" data-food="${f.id}" title="${esc(f.blurb)}">${f.icon} ${f.name} ×${p.pantry![f.id]}</button>`).join('');
  // one header line per card (title left, status right), chips below, nothing in between
  return `<div class="pet-card">
      <div class="sec-h"><b>🍽️ 吃饭</b><span>${canEat ? '今天还能喂 1 顿' : '今天喂过了'} · 饱 ${FEED_HOURS} 小时</span></div>
      <div class="food-chips">${meals}</div>
      ${meal ? `<div class="sec-foot">上一顿 ${meal.icon} ${meal.name} · ${esc(who!)} · ${ago(p.meal!.at)}</div>` : ''}
    </div>
    <div class="pet-card">
      <div class="sec-h"><b>🦴 零食</b><span>不算正餐 · 今天还能给 ${treatsLeft} 次</span></div>
      <div class="food-chips">${treats}<button class="pill small food add" data-shoptreats="1">＋ 买零食</button></div>
    </div>`;
}
const hhmm = (m: number | null | undefined) => m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
/** Each of you sets your own leave / home times; the dog waits at the door then. */
function commuteSection(p: NonNullable<Garden['pet']>) {
  const g = garden!, mine = p.commute?.[me];
  const days = mine?.days ?? WORKDAYS;
  const others = Object.entries(p.commute ?? {}).filter(([id]) => id !== me).map(([id, c]) => {
    const nick = g.members.find((m) => m.id === id)?.nick;
    return nick ? `<div>${esc(nick)}：${c.leave != null ? `${hhmm(c.leave)} 出门` : ''}${c.leave != null && c.back != null ? '，' : ''}${c.back != null ? `${hhmm(c.back)} 回家` : ''} · 周${c.days.map((d) => WEEK[d]).join('、')}</div>` : '';
  }).join('');
  return `<div class="pet-card commute">
      <div class="sec-h"><b>🚪 上下班</b><span>到点${esc(p.name)}会在门口送你、等你</span></div>
      <div class="commute-row">
        <label>出门 <input type="time" id="commuteLeave" value="${hhmm(mine?.leave)}"></label>
        <label>回家 <input type="time" id="commuteBack" value="${hhmm(mine?.back)}"></label>
      </div>
      <div class="commute-days">${WEEK.map((w, d) => `<label><input type="checkbox" data-commuteday="${d}"${days.includes(d) ? ' checked' : ''}>${w}</label>`).join('')}</div>
      <div class="btns"><button class="primary small" data-pet="commute">保存</button>${mine ? '<button class="pill small" data-pet="commuteOff">不用等我</button>' : ''}</div>
      ${others ? `<div class="sec-foot">${others}</div>` : ''}
    </div>`;
}
const parseHHMM = (v: string) => { const m = /^(\d{2}):(\d{2})$/.exec(v); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function saveCommute(off: boolean) {
  const p = garden?.pet;
  if (!p) return;
  const leave = off ? null : parseHHMM(($('commuteLeave') as HTMLInputElement).value);
  const back = off ? null : parseHHMM(($('commuteBack') as HTMLInputElement).value);
  const days = [...document.querySelectorAll<HTMLInputElement>('[data-commuteday]')].filter((x) => x.checked).map((x) => Number(x.dataset.commuteday));
  if (!off && leave == null && back == null) { toast('先填出门或回家的时间', 'bad'); return; }
  const tz = -new Date().getTimezoneOffset(); // your own time zone, so the two of you can live in different ones
  act([{ op: 'setCommute', leave, back, days, tz }], off ? `${p.name}不会在门口等你了` : `记住啦，${p.name}会在门口等你`).then((ok) => { if (ok && info) info(); });
}
function feedPet(food: PetFoodId = 'kibble') {
  const p = garden?.pet, f = petFood(food);
  if (!p || !f) return;
  act([{ op: 'feedPet', food }], f.treat ? `${p.name}叼走了${f.name}，开心地摇尾巴 ♥` : `${p.name}把${f.name}吃得香香的`).then((ok) => {
    if (!ok) return;
    sfx.feed();
    if (f.treat) { world.dog.happy(); world.hearts(world.dog.position.clone().setY(0.4), 2); } else world.dog.feed();
    if (info) info();
  });
}
$('info').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-food]');
  if (b && !b.classList.contains('off')) feedPet(b.dataset.food as PetFoodId);
  if ((e.target as HTMLElement).closest('[data-shoptreats]')) { hideInfo(); openShop('pet'); }
});
$('info').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pet]');
  const p = garden?.pet;
  if (!b || !p) return;
  switch (b.dataset.pet) {
    case 'pet': {
      const day = dayOf(garden!, now());
      const n = (p.pets?.[me]?.[0] === day ? p.pets[me][1] : 0) + 1;
      const msg = n === 1 ? `${p.name}开心地摇尾巴 ♥ +2 花瓣` : n <= PETS_COUNTED ? `${p.name}开心地摇尾巴 ♥` : ['蹭了蹭你的手', '翻过来露出肚皮', '舒服地眯起眼睛', '尾巴摇成了螺旋桨'][n % 4];
      world.hearts(world.dog.position.clone().setY(0.4), n <= PETS_COUNTED ? 4 : 2);
      act([{ op: 'petPet' }], n > PETS_COUNTED ? `${p.name}${msg}` : msg).then((ok) => { if (ok) { world.dog.pet(); showPet(); } });
      break;
    }
    case 'follow':
      cancelPetInteraction(); setTool('look'); hideInfo(); closePops();
      if (world.followDog()) $('dogFollowExit').focus({ preventScroll: true });
      break;
    case 'ball': startPetInteraction('ball'); break;
    case 'bed': startPetInteraction('bed'); break;
    case 'rename': openRename(); break;
    case 'vet':
      act([{ op: 'vetPet' }], `看过医生，${p.name}又精神起来了`, sfx.coin).then((ok) => { if (ok) { world.dog.happy(); if (info) info(); } });
      break;
    case 'commute': saveCommute(false); break;
    case 'commuteOff': saveCommute(true); break;
  }
});

// ---------- weather ----------
/** How long the day is, next to yesterday; empty without a weather location. */
function daylight(g: Garden) {
  const s = solarTerm(g), day = new Date(calendarNow()), loc = g.loc, light = loc && dayMinutes(loc.lat, loc.lon, day);
  return light ? daylightText(light, dayMinutes(loc.lat, loc.lon, new Date(day.getTime() - 24 * HOUR)), s.days ? undefined : s.term.name) : '';
}
/** The top of the weather card: today's festival or solar term, how long the day is, and the term to come. */
function sunHtml(g: Garden) {
  const s = solarTerm(g), long = daylight(g), d = new Date(dayOf(g, s.at) * 24 * HOUR);
  const next = s.days ? `下一个节气是${s.term.name}，${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日。` : '';
  return `${occasions(g).map(occasionHtml).join('')}${long || next ? `<p class="sun-line">${long ? `${long}。` : ''}${next}</p>` : ''}`;
}
/** The first time someone comes in on a festival or solar term, its name and a poem are written down the sky, like an
 *  inscription on a painting. They never block the garden: play goes on underneath, and a click or Escape lets them
 *  fade early. A previewed day always shows them. */
let verseTimer: ReturnType<typeof setTimeout> | undefined, verseSince = 0;
function greetDay() {
  if (!garden || showcase.active || operator.active || !occasions(garden).length) return;
  if (!$('loading').classList.contains('gone')) { clearTimeout(verseTimer); verseTimer = setTimeout(greetDay, 400); return; }
  const list = occasions(garden), key = `garden:day:${code}:${me}`, today = String(dayOf(garden, calendarNow()));
  if (document.querySelector('.modal:not([hidden])')) return;
  if (!previewDay) {
    try { if (localStorage.getItem(key) === today) return; localStorage.setItem(key, today); } catch { return; }
  }
  const [first, ...rest] = list, [text, poet, title] = first.poem, el = $('dayVerse');
  const columns = [...verseLines(text).map((s) => `<span>${s}</span>`), `<cite>${poet}《${title}》</cite>`];
  el.innerHTML = `<h2>${first.name}</h2>${rest.map((o) => `<small>又逢${o.name}</small>`).join('')}<p>${columns.join('')}</p>`;
  // the brush fonts are small; if they are slow or missing, the system's own Kaiti takes over
  void Promise.race([Promise.all([document.fonts.load('60px "Duet Garden Brush"', first.name), document.fonts.load('30px "Duet Garden Kai"', text)]), new Promise((done) => setTimeout(done, 1500))]).catch(() => {}).then(() => {
    el.classList.toggle('light', world.skyBrightness < 0.55);
    el.classList.remove('out');
    el.hidden = false;
    verseSince = performance.now();
    clearTimeout(verseTimer);
    verseTimer = setTimeout(endVerse, 16_000);
  });
}
function endVerse() {
  const el = $('dayVerse');
  if (el.hidden || el.classList.contains('out')) return;
  el.classList.add('out');
  clearTimeout(verseTimer);
  verseTimer = setTimeout(() => { el.hidden = true; }, 1200);
}
// the lines take a moment to appear, so an early click does not send them off unread
addEventListener('pointerdown', () => { if (performance.now() - verseSince > 4000) endVerse(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape') endVerse(); }, true);
$('weatherChip').addEventListener('click', () => {
  openInfo(() => {
    if (!garden) return '';
    const w = garden.weather;
    const sun = sunHtml(garden);
    if (!garden.loc) return `${sun}<h3>真实天气</h3><p>已关闭。</p><button class="pill small" data-loc="1">选一个气象站</button>`;
    if (!w) return `${sun}<h3>${esc(garden.loc.name)}</h3><p class="muted">正在从 Buienradar 读取天气……</p><button class="pill small" data-loc="1">换地点</button>`;
    const fmt = (v: number | null, unit: string) => (v == null ? '—' : `${Math.round(v * 10) / 10}${unit}`);
    return `${sun}<h3>${WEATHER_ICONS[playableWeather(w.kind)]} ${WEATHER_NAMES[playableWeather(w.kind)]}<small>${esc(garden.loc.name)}</small></h3>
      <p>${esc(w.desc || '')}</p>
      <p class="muted">气温 ${fmt(w.temp, '°C')} · 风速 ${fmt(w.wind, ' m/s')}${w.gust ? `（阵风 ${fmt(w.gust, '')}）` : ''} · 降水 ${fmt(w.rain, ' mm/h')}</p>
      <p class="muted small-print">来自 Buienradar 气象站 ${esc(w.station)} · ${ago(w.at)}更新${garden.rainAt && now() - garden.rainAt < 6 * HOUR ? ` · ${ago(garden.rainAt)}的雨给花园浇过水` : ''}</p>
      <button class="pill small" data-loc="1">换地点</button>`;
  });
});
$('info').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-loc]')) openLoc(); });

let stations: { name: string; lat: number; lon: number; region: string }[] = [];
async function openLoc() {
  $('locModal').hidden = false;
  const sel = $('locSelect') as HTMLSelectElement;
  if (!stations.length) {
    sel.innerHTML = '<option>正在读取气象站……</option>';
    try { stations = (await api.stations()).stations; }
    catch (e) { sel.innerHTML = `<option>${esc((e as Error).message)}</option>`; return; }
  }
  sel.innerHTML = stations.map((s, i) => `<option value="${i}"${garden?.loc?.name === s.name ? ' selected' : ''}>${esc(s.name)}${s.region && s.region !== s.name ? ` · ${esc(s.region)}` : ''}</option>`).join('');
}
$('locOk').addEventListener('click', () => {
  const s = stations[Number(($('locSelect') as HTMLSelectElement).value)];
  if (!s) return;
  $('locModal').hidden = true;
  act([{ op: 'setLoc', loc: { lat: s.lat, lon: s.lon, name: s.name } }], `天气换成了${s.name}`).then(() => setTimeout(() => refresh(), 500));
});
$('locOff').addEventListener('click', () => {
  $('locModal').hidden = true;
  act([{ op: 'setLoc', loc: null }], '关掉了真实天气，回到随机的晴雨');
});
$('locMine').addEventListener('click', () => {
  if (!navigator.geolocation) { toast('这个浏览器拿不到位置', 'bad'); return; }
  navigator.geolocation.getCurrentPosition((pos) => {
    const lat = pos.coords.latitude, lon = pos.coords.longitude;
    const near = [...stations].sort((a, b) => Math.hypot(a.lat - lat, a.lon - lon) - Math.hypot(b.lat - lat, b.lon - lon))[0];
    $('locModal').hidden = true;
    act([{ op: 'setLoc', loc: { lat, lon, name: near?.name ?? '我的位置' } }], '天气会跟着你现在的位置').then(() => setTimeout(() => refresh(), 500));
  }, () => toast('没拿到位置权限', 'bad'), { timeout: 10_000 });
});

// ---------- wishes (GitHub issues; 'planned' label = planned, closed = done) ----------
const WISH_KEY = 'garden:wishSeen';
const STATE_LABEL: Record<string, string> = { triage: '收到了', backlog: '收到了', unstarted: '计划中', started: '计划中', completed: '做好了', canceled: '没做' };
let wishLinked = true;
const BUG_LABEL: Record<string, string> = { ...STATE_LABEL, unstarted: '修复中', started: '修复中', completed: '修好了', canceled: '没修' };
const wishCard = (w: Wish, labels: Record<string, string>) => `
    <div class="wish"><div class="w-t"><b>${esc(w.title)}</b><small>${esc(nickOf(w.by))} · ${ago(w.at)} · ${esc(w.identifier)}</small>${w.body ? `<p>${esc(w.body)}</p>` : ''}</div>
    <span class="state ${esc(w.stateType)}">${labels[w.stateType] ?? esc(w.state)}</span></div>`;
function renderWishes() {
  if (!garden) return;
  const wishes = [...garden.wishes].reverse().filter((w) => w.kind !== 'bug');
  const bugs = [...garden.wishes].reverse().filter((w) => w.kind === 'bug');
  $('wishList').innerHTML = wishes.length ? wishes.map((w) => wishCard(w, STATE_LABEL)).join('') : '<p class="muted">还没有许过愿。</p>';
  $('bugList').innerHTML = bugs.length ? bugs.map((w) => wishCard(w, BUG_LABEL)).join('') : '<p class="muted">还没有反馈过问题。</p>';
  $('wishNote').textContent = wishLinked ? '' : '许愿板暂时连不上，稍后再试';
  $('bugNote').textContent = wishLinked ? '' : '暂时连不上，稍后再试';
  ($('wishOk') as HTMLButtonElement).disabled = !wishLinked;
  ($('bugOk') as HTMLButtonElement).disabled = !wishLinked;
}
function rememberWishStates(announce: boolean) {
  if (!garden) return;
  let seen: Record<string, string> = {};
  try { seen = JSON.parse(localStorage.getItem(WISH_KEY) ?? '{}'); } catch { /* ignore */ }
  for (const w of garden.wishes) {
    const before = seen[w.id];
    if (announce && before && before !== w.stateType && (w.stateType === 'started' || w.stateType === 'completed')) {
      toast(w.kind === 'bug'
        ? (w.stateType === 'completed' ? `问题「${w.title}」修好了 🛠️` : `问题「${w.title}」正在修 🛠️`)
        : (w.stateType === 'completed' ? `愿望「${w.title}」实现啦 ✨` : `愿望「${w.title}」排进计划了 🌱`), 'love', 6000);
    }
    seen[w.id] = w.stateType;
  }
  try { localStorage.setItem(WISH_KEY, JSON.stringify(seen)); } catch { /* ignore */ }
}
async function syncWishes(announce: boolean) {
  if (!garden || !code) return;
  try {
    const r = await api.wishes(code);
    wishLinked = r.linked;
    garden.wishes = r.wishes;
  } catch { return; }
  renderWishes();
  rememberWishStates(announce);
}
type BoardTab = 'notes' | 'wishes' | 'bugs';
function boardTab(tab: BoardTab) {
  document.querySelectorAll<HTMLButtonElement>('#boardTabs button').forEach((b) => b.classList.toggle('on', b.dataset.board === tab));
  $('boardNotes').hidden = tab !== 'notes';
  $('boardWishes').hidden = tab !== 'wishes';
  $('boardBugs').hidden = tab !== 'bugs';
  if (tab !== 'notes') { renderWishes(); syncWishes(true); }
}
$('boardTabs').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-board]');
  if (b) boardTab(b.dataset.board as BoardTab);
});
$('wishForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = ($('wishTitle') as HTMLInputElement).value.trim();
  if (!title || !garden) { toast('写一下想要什么功能', 'bad'); return; }
  const btn = $('wishOk') as HTMLButtonElement;
  btn.disabled = true;
  try {
    const r = await api.wish(code, title, ($('wishBody') as HTMLTextAreaElement).value.trim());
    garden.wishes = r.wishes;
    ($('wishTitle') as HTMLInputElement).value = ''; ($('wishBody') as HTMLTextAreaElement).value = '';
    const w = r.wishes[r.wishes.length - 1];
    toast(`许好了，记成了 ${w?.identifier ?? '一条需求'}`, 'love');
    sfx.gift();
    renderWishes();
    rememberWishStates(false);
  } catch (err) { toast((err as Error).message, 'bad'); }
  finally { btn.disabled = !wishLinked; }
});
$('bugForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = ($('bugTitle') as HTMLInputElement).value.trim();
  if (!title || !garden) { toast('写一下遇到了什么问题', 'bad'); return; }
  const btn = $('bugOk') as HTMLButtonElement;
  btn.disabled = true;
  try {
    const r = await api.wish(code, title, ($('bugBody') as HTMLTextAreaElement).value.trim(), 'bug');
    garden.wishes = r.wishes;
    ($('bugTitle') as HTMLInputElement).value = ''; ($('bugBody') as HTMLTextAreaElement).value = '';
    const w = r.wishes[r.wishes.length - 1];
    toast(`收到了，记成了 ${w?.identifier ?? '一条反馈'}，谢谢你`, 'love');
    renderWishes();
    rememberWishStates(false);
  } catch (err) { toast((err as Error).message, 'bad'); }
  finally { btn.disabled = !wishLinked; }
});

// ---------- daily surprise ----------
function openGift() {
  if (!garden) return;
  if (!giftReady(garden, me, now())) { toast('今天的惊喜已经拆过啦，明天再来'); return; }
  $('giftText').textContent = '是什么呢……';
  $('giftModal').hidden = false;
  sfx.gift();
  const gift = dailyGift(garden, me, dayOf(garden, now()));
  setTimeout(() => { $('giftText').textContent = gift.text; }, 450);
}
$('giftOk').addEventListener('click', () => {
  const r = $('giftOk').getBoundingClientRect();
  $('giftModal').hidden = true;
  if (garden) flyPetals({ x: r.left + r.width / 2, y: r.top }, Math.min(6, dailyGift(garden, me, dayOf(garden, now())).petals));
  act([{ op: 'daily' }], undefined, sfx.coin);
});

// ---------- 纪念册 (keepsake album, a page of the notice center) ----------
type AlbumPage = 'overview' | 'flowers' | 'fish' | 'keepsakes' | 'built' | 'postcards';
const ALBUM_PAGES: [AlbumPage, string][] = [['overview', '概览'], ['flowers', '花和菜'], ['fish', '鱼'], ['keepsakes', '收藏'], ['built', '扩建'], ['postcards', '明信片']];
function albumHtml(page: AlbumPage) {
  if (!garden) return '';
  const a = garden.album;
  const nav = `<nav class="seg mini album-tabs" aria-label="纪念册分类">${ALBUM_PAGES.filter(([id]) => id !== 'postcards' || garden!.airport.postcards.length > 0).map(([id, name]) => `<button data-album="${id}" class="${page === id ? 'on' : ''}" aria-pressed="${page === id}">${name}</button>`).join('')}</nav>`;
  let body = '';
  if (page === 'overview') {
    const days = Math.max(1, Math.ceil((now() - garden.createdAt) / (24 * HOUR)));
    const bloomed = SPECIES.filter((s) => a.bloomed[s.id]).length, keep = garden.mysteries?.grants?.length ?? 0;
    body = `<div class="stats">
      <div><b>${days}</b><small>天</small></div><div><b>${a.harvested}</b><small>次收获</small></div>
      <div><b>${a.fixed}</b><small>个麻烦</small></div><div><b>${a.notesFound}</b><small>张纸条</small></div><div><b>${a.claimed}</b><small>次奇遇</small></div></div>
      <ul class="album-sum">
        <li data-album="flowers"><b>花</b><span>${bloomed} / ${SPECIES.length}</span></li>
        <li data-album="flowers"><b>菜</b><span>${CROPS.filter((c) => a.bloomed[c.id]).length} / ${CROPS.length}</span></li>
        <li data-album="fish"><b>鱼</b><span>${a.fishKinds.length} / ${FISH.length}</span></li>
        <li data-album="keepsakes"><b>收藏</b><span>${keep} 件</span></li>
        <li data-album="built"><b>扩建</b><span>${garden.expansion.built.length} 处</span></li></ul>`;
  } else if (page === 'flowers') {
    body = `<div class="album">${SPECIES.map((s) => {
      const n = a.bloomed[s.id] ?? 0;
      return `<div class="al${n ? '' : ' none'}"><span class="sw big">${s.colors.slice(0, 3).map((c) => `<i style="background:${n ? c : '#d8cbb4'}"></i>`).join('')}</span><b>${s.name}</b><small>${n ? `开过 ${n} 次` : garden!.species.includes(s.id) ? '还没开过' : '未解锁'}</small></div>`;
    }).join('')}</div><h3 class="sec">菜</h3><div class="album">${CROPS.map((c) => {
      const n = a.bloomed[c.id] ?? 0;
      return `<div class="al${n ? '' : ' none'}"><span class="sw big">${c.colors.map((x) => `<i style="background:${n ? x : '#d8cbb4'}"></i>`).join('')}</span><b>${c.name}</b><small>${n ? `熟过 ${n} 次` : cropOpen(garden!, c) ? '还没种熟过' : `主岛${LEVEL_NAMES[c.level]}解锁`}</small></div>`;
    }).join('')}</div>`;
  } else if (page === 'fish') {
    body = `<div class="album">${FISH.map((f) => { const has = a.fishKinds.includes(f.kind); return `<div class="al${has ? '' : ' none'}"><b>${has ? f.name : '？？？'}</b><small>${has ? f.blurb : '还没养过'}</small></div>`; }).join('')}</div>`;
  } else if (page === 'postcards') {
    body = airportPostcardsHtml(garden);
  } else if (page === 'keepsakes') {
    body = collectionHtml(garden) || '<p class="muted small-print album-empty">探索时收好的小物件会按稀有度放在这里。</p>';
  } else {
    body = (garden.expansion.built.length || garden.expansion.lv3Foundation) ? manorUI.builtList(garden) : '<p class="muted small-print album-empty">还没有完成的扩建。</p>';
  }
  return nav + body;
}
const openAlbum = () => { hideInfo(); noticeCenter.open('album'); };
$('btnAlbum').addEventListener('click', openAlbum);
$('btnSound').addEventListener('click', () => { const on = toggleSound(); $('soundTag').textContent = on ? '开' : '关'; toast(on ? '声音开了' : '声音关了'); });
$('btnLoc').addEventListener('click', () => openLoc());
$('gSub').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-pair]')) $('btnCode').click(); });

// ---------- 花园设置: name, members, nickname, avatar ----------
/** A member's little round portrait: their preset avatar, or the first character of their nickname. */
function avatarChip(m: { nick: string; avatar?: string } | null | undefined, cls: string) {
  if (!m) return '';
  return m.avatar ? `<span class="av pic" title="${esc(m.nick)}">${avatarSvg(m.avatar)}</span>`
    : `<span class="av ${cls}" title="${esc(m.nick)}">${esc([...(m.nick || '?').trim()][0] ?? '?')}</span>`;
}
const fmtDate = (t: number) => new Date(t).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
function renderSettings() {
  if (!garden) return;
  const mine = garden.members.find((m) => m.id === me);
  const rows = garden.members.map((m) => `<div class="member">${avatarChip(m, m.id === me ? 'me' : 'ta')}
    <div class="m-t"><b>${esc(m.nick)}${m.id === me ? '<span class="me-tag">我</span>' : ''}</b>
    <small>${fmtDate(m.joinedAt)}加入 · ${m.id === me ? '现在在这里' : `上次来是${ago(m.lastSeen)}`}</small></div></div>`);
  if (garden.members.length < 2) rows.push(`<div class="member empty"><span class="av empty">+</span><div class="m-t"><b>还空着</b><small>把配对码 <b class="mono">${code}</b> 发给 TA，加入后会出现在这里</small></div></div>`);
  $('setMembers').innerHTML = rows.join('');
  const pick = (g: 'boy' | 'girl') => AVATARS.filter((a) => a.group === g).map((a) =>
    `<button type="button" class="av-opt${mine?.avatar === a.id ? ' on' : ''}" data-av="${a.id}" title="${a.name}">${avatarSvg(a.id)}</button>`).join('');
  $('avBoys').innerHTML = pick('boy');
  $('avGirls').innerHTML = pick('girl');
}
let memoDraft: Memo[] = [];
function renderMemos() {
  $('setMemos').innerHTML = memoDraft.map((m, i) => `<div class="memo-edit" data-i="${i}">
    <input data-f="title" maxlength="16" value="${esc(m.title)}" placeholder="比如：初见">
    <input data-f="date" type="date" value="${esc(m.date)}">
    <select data-f="kind">${(['together', 'birthday', 'day'] as MemoKind[]).map((k) => `<option value="${k}"${m.kind === k ? ' selected' : ''}>${KIND_NAME[k]}</option>`).join('')}</select>
    <button type="button" class="x-btn" data-del="${i}" aria-label="删除">×</button></div>`).join('')
    || '<p class="muted small-print">还没有记下日子。加一个「在一起」的日子，小黑板会每天显示在一起多少天。</p>';
  ($('memoAdd') as HTMLButtonElement).disabled = memoDraft.length >= MAX_MEMOS;
}
function openSettings() {
  if (!garden) return;
  ($('setName') as HTMLInputElement).value = garden.name;
  ($('setNick') as HTMLInputElement).value = garden.members.find((m) => m.id === me)?.nick ?? '';
  renderSettings();
  memoDraft = garden.memos.map((m) => ({ ...m }));
  renderMemos();
  $('setModal').hidden = false;
}
$('setMemos').addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement, row = el.closest<HTMLElement>('[data-i]');
  if (!row) return;
  const m = memoDraft[Number(row.dataset.i)];
  (m as unknown as Record<string, string>)[el.dataset.f!] = el.value;
});
$('setMemos').addEventListener('click', (e) => {
  const d = (e.target as HTMLElement).closest<HTMLElement>('[data-del]');
  if (d) { memoDraft.splice(Number(d.dataset.del), 1); renderMemos(); }
});
$('memoAdd').addEventListener('click', () => {
  const hasTogether = memoDraft.some((m) => m.kind === 'together');
  memoDraft.push({ id: uid().slice(0, 12), title: hasTogether ? '' : '在一起', date: '', kind: hasTogether ? 'day' : 'together' });
  renderMemos();
  ($('setMemos').querySelector<HTMLInputElement>('.memo-edit:last-child input[data-f="title"]'))?.focus();
});
$('memoSave').addEventListener('click', async () => {
  if (await act([{ op: 'setMemos', memos: memoDraft }], '日子记好了，小黑板更新了 ✎')) { memoDraft = garden!.memos.map((m) => ({ ...m })); renderMemos(); }
});
$('btnSettings').addEventListener('click', openSettings);
$('setNameForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = ($('setName') as HTMLInputElement).value.trim();
  if (await act([{ op: 'rename', name }], `花园改名为「${name}」`)) renderSettings();
  else if (garden) ($('setName') as HTMLInputElement).value = garden.name;
});
$('setNickForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nick = ($('setNick') as HTMLInputElement).value.trim();
  if (await act([{ op: 'nick', nick }], `昵称改成「${nick}」了`)) renderSettings();
  else if (garden) ($('setNick') as HTMLInputElement).value = garden.members.find((m) => m.id === me)?.nick ?? '';
});
$('setModal').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-av]');
  if (!b) return;
  if (await act([{ op: 'avatar', avatar: b.dataset.av! }], '头像换好了', sfx.tap)) renderSettings();
});


// ---------- chalk: draw on the blackboard with the sticks from its tray ----------
const chalkCv = $('chalkCanvas') as HTMLCanvasElement;
const chalkCtx = chalkCv.getContext('2d')!;
let chalkDraft: ChalkStroke[] = [], chalkHist: ChalkStroke[][] = [], chalkCur: ChalkStroke | null = null;
let chalkColor = 0, chalkSize = 0, chalkErase = false, chalkDown = false, chalkKeep: Rect[] = [];
let chalkOriginalText: ChalkText | null = null;
let chalkText: ChalkText | null = null, chalkTextMode = false, chalkBaseRevision = 0, chalkSaving = false;
const chalkInput = $('chalkTextInput') as HTMLTextAreaElement;
let chalkTextX = 16, chalkTextY = 8;
let chalkFace: BoardFace = { small: '', big: '', sub: '', theme: 'plain' };
const chalkPoints = (list: ChalkStroke[]) => list.reduce((n, s) => n + s.p.length / 2, 0);
function chalkDraw() {
  chalkKeep = paintBoard(chalkCtx, chalkFace, chalkCur ? [...chalkDraft, chalkCur] : chalkDraft, true, chalkText);
  if (chalkTextMode) {
    chalkCtx.save(); chalkCtx.setLineDash([6, 6]); chalkCtx.strokeStyle = "rgba(244,241,230,.35)";
    for (const r of chalkTextKeep(chalkFace)) chalkCtx.strokeRect(r.x, r.y, r.w, r.h);
    chalkCtx.restore();
  }
}
function chalkTools() {
  $('chalkTools').querySelectorAll<HTMLElement>('[data-c]').forEach((b) => b.classList.toggle('on', !chalkErase && Number(b.dataset.c) === chalkColor));
  $('chalkTools').querySelectorAll<HTMLElement>('[data-w]').forEach((b) => b.classList.toggle('on', Number(b.dataset.w) === chalkSize));
  $('chalkEraser').classList.toggle('on', chalkErase);
  ($('chalkUndo') as HTMLButtonElement).disabled = !chalkHist.length;
  $('chalkTools').querySelectorAll<HTMLElement>('[data-w], #chalkEraser, #chalkUndo, #chalkClear').forEach(b => { b.hidden = chalkTextMode; });
}
function openChalk() {
  if (!garden) return;
  const bt = boardToday(garden, now());
  chalkFace = { small: bt.small, big: bt.big, sub: bt.sub, theme: bt.theme };
  chalkDraft = (garden.chalk?.strokes ?? []).map((s) => ({ ...s, p: [...s.p] }));
  chalkHist = []; chalkCur = null; chalkErase = false; chalkDown = false;
  chalkBaseRevision = garden.chalkRevision ?? 0;
  chalkText = garden.chalk?.text ? { ...garden.chalk.text } : null;
  chalkOriginalText = chalkText ? { ...chalkText } : null;
  chalkInput.value = chalkText?.text ?? '';
  ($('chalkTextSize') as HTMLSelectElement).value = String(chalkText?.size ?? 18);
  ($('chalkTextColumns') as HTMLInputElement).value = String(chalkText?.columns ?? 20);
  const special = chalkFace.theme !== 'plain';
  if (!chalkText && special) {
    ($('chalkTextSize') as HTMLSelectElement).value = '14';
    ($('chalkTextColumns') as HTMLInputElement).value = '2';
  }
  chalkTextX = chalkText?.x ?? (special ? 8 : 16); chalkTextY = chalkText?.y ?? (special ? 120 : 8);
  if (!$('chalkTools').childElementCount) {
    $('chalkTools').innerHTML = CHALK_COLORS.map((c, i) => `<button type="button" class="chalk-sw" data-c="${i}" style="--c:${c}" aria-label="粉笔颜色 ${i + 1}"></button>`).join('')
      + '<span class="chalk-gap"></span>'
      + CHALK_SIZES.map((w, i) => `<button type="button" class="chalk-size" data-w="${i}" aria-label="${i ? '粗' : '细'}"><i style="width:${w + 2}px;height:${w + 2}px"></i></button>`).join('')
      + '<span class="chalk-gap"></span><button type="button" class="pill small" id="chalkEraser">板擦</button><button type="button" class="pill small" id="chalkUndo">撤销</button><button type="button" class="pill small" id="chalkClear">擦净手绘</button>';
  }
  setChalkMode(false);
  chalkTools(); chalkDraw();
  $('chalkModal').hidden = false;
  sfx.tap();
}
const inKeep = (x: number, y: number) => chalkKeep.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
function chalkAt(e: PointerEvent) {
  const r = chalkCv.getBoundingClientRect();
  // Canvas has a CSS border; map only its actual content box to slate pixels.
  const style = getComputedStyle(chalkCv), bx = parseFloat(style.borderLeftWidth), by = parseFloat(style.borderTopWidth);
  return [Math.round((e.clientX - r.left - bx) / (r.width - bx * 2) * CHALK_W), Math.round((e.clientY - r.top - by) / (r.height - by * 2) * CHALK_H)] as const;
}
function chalkEraseAt(x: number, y: number) {
  const before = chalkDraft.length;
  chalkDraft = chalkDraft.filter((s) => { const rr = (CHALK_SIZES[s.w] ?? 5) / 2 + 12; for (let k = 0; k < s.p.length; k += 2) if (Math.hypot(s.p[k] - x, s.p[k + 1] - y) < rr) return false; return true; });
  if (chalkDraft.length !== before) chalkDraw();
}
/** Ends the stroke in progress (also when the chalk runs into today's words: those stay clear). */
function chalkEnd() {
  if (chalkCur) chalkDraft.push(chalkCur);
  chalkCur = null;
}
chalkCv.addEventListener('pointerdown', (e) => {
  if (chalkSaving) return;
  if (chalkTextMode) {
    e.preventDefault();
    [chalkTextX, chalkTextY] = chalkAt(e);
    updateChalkText(); chalkInput.focus(); return;
  }
  e.preventDefault();
  chalkCv.setPointerCapture(e.pointerId);
  chalkDown = true;
  chalkHist.push(chalkDraft.slice());
  if (chalkHist.length > 60) chalkHist.shift();
  const [x, y] = chalkAt(e);
  if (chalkErase) { chalkEraseAt(x, y); return; }
  if (chalkDraft.length >= MAX_CHALK_STROKES || chalkPoints(chalkDraft) >= MAX_CHALK_POINTS) { toast('黑板画满啦，擦掉一些再画', 'bad'); chalkDown = false; return; }
  if (!inKeep(x, y)) chalkCur = { c: chalkColor, w: chalkSize, p: [x, y] };
  chalkDraw();
});
chalkCv.addEventListener('pointermove', (e) => {
  if (!chalkDown) return;
  const [x, y] = chalkAt(e);
  if (chalkErase) { chalkEraseAt(x, y); return; }
  if (inKeep(x, y)) { if (chalkCur) { chalkEnd(); chalkDraw(); } return; }
  if (!chalkCur) { chalkCur = { c: chalkColor, w: chalkSize, p: [x, y] }; return; }
  const p = chalkCur.p;
  if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 3) return;
  if (chalkPoints(chalkDraft) + p.length / 2 >= MAX_CHALK_POINTS) { chalkEnd(); chalkDown = false; toast('黑板画满啦，擦掉一些再画', 'bad'); return; }
  p.push(x, y);
  chalkDraw();
});
const chalkUp = () => {
  if (!chalkDown) return;
  chalkDown = false;
  chalkEnd();
  // nothing changed (a tap on the words, an eraser pass over nothing): don't keep an empty undo step
  const last = chalkHist[chalkHist.length - 1];
  if (last && last.length === chalkDraft.length && last.every((s, i) => s === chalkDraft[i])) chalkHist.pop();
  chalkTools(); chalkDraw();
};
chalkCv.addEventListener('keydown', (e) => {
  if (!chalkTextMode || chalkSaving) return;
  const step = e.shiftKey ? 10 : 1;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'ArrowLeft') chalkTextX -= step;
  if (e.key === 'ArrowRight') chalkTextX += step;
  if (e.key === 'ArrowUp') chalkTextY -= step;
  if (e.key === 'ArrowDown') chalkTextY += step;
  updateChalkText();
});
chalkCv.addEventListener('pointerup', chalkUp);
chalkCv.addEventListener('pointercancel', chalkUp);
$('chalkTools').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!b || chalkSaving) return;
  if (b.dataset.c) { chalkColor = Number(b.dataset.c); chalkErase = false; }
  else if (b.dataset.w) chalkSize = Number(b.dataset.w);
  else if (b.id === 'chalkEraser') chalkErase = !chalkErase;
  else if (b.id === 'chalkUndo') { const prev = chalkHist.pop(); if (prev) chalkDraft = prev; }
  else if (b.id === 'chalkClear') { if (chalkDraft.length) { chalkHist.push(chalkDraft.slice()); chalkDraft = []; } }
  if (chalkTextMode) updateChalkText();
  sfx.tap(); chalkTools(); chalkDraw();
});
function setChalkMode(text: boolean) {
  chalkUp(); chalkTextMode = text;
  $('chalkTextEditor').hidden = !text;
  for (const [id, on] of [['chalkTextMode', text], ['chalkDrawMode', !text]] as const) {
    $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', String(on));
  }
  if (text && chalkText) chalkColor = chalkText.c;
  chalkTools(); updateChalkText();
}
function updateChalkText() {
  chalkText = chalkInput.value.length ? { text: chalkInput.value, x: chalkTextX, y: chalkTextY, size: Number(($('chalkTextSize') as HTMLSelectElement).value), columns: Number(($('chalkTextColumns') as HTMLInputElement).value), c: chalkTextMode ? chalkColor : (chalkText?.c ?? chalkColor) } : null;
  const error = chalkText ? chalkTextError(chalkText, chalkFace) : '';
  const changed = !sameChalkText(chalkText, chalkOriginalText);
  const hint = error && !changed ? '今天的版面有变化，原文字会避让保留；重新排版后可修改文字。' : error;
  $('chalkTextStatus').textContent = `${chalkCharacters(chalkInput.value).length}/${CHALK_TEXT_LIMIT} · ${hint || '点黑板空白处放置；聚焦黑板后方向键微调（Shift 加速）。回车换行，每字一格。'}`;
  ($('chalkSave') as HTMLButtonElement).disabled = (!!error && changed) || chalkSaving;
  chalkDraw();
}
$('chalkDrawMode').addEventListener('click', () => setChalkMode(false));
$('chalkTextMode').addEventListener('click', () => { setChalkMode(true); chalkInput.focus(); });
for (const id of ['chalkTextInput', 'chalkTextSize', 'chalkTextColumns']) $(id).addEventListener('input', updateChalkText);
$('chalkTextDelete').addEventListener('click', () => { chalkInput.value = ''; updateChalkText(); chalkInput.focus(); });
$('chalkSave').addEventListener('click', async () => {
  if (chalkSaving) return;
  chalkUp(); updateChalkText();
  const textChanged = !sameChalkText(chalkText, chalkOriginalText);
  if (textChanged && chalkText && chalkTextError(chalkText, chalkFace)) return;
  chalkSaving = true;
  const had = !!garden?.chalk, empty = !chalkDraft.length && !chalkText;
  const controls = $('chalkModal').querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement | HTMLSelectElement>('button, input, textarea, select');
  controls.forEach(c => { c.disabled = true; });
  try {
    if (await act([{ op: 'chalk', strokes: chalkDraft, ...(textChanged ? { text: chalkText } : {}), expectedRevision: chalkBaseRevision }])) {
      $('chalkModal').hidden = true; toast(empty ? (had ? '黑板擦干净了' : '黑板还是空的') : '保存好了，黑板上留着呢 ✎');
    }
  } finally {
    chalkSaving = false; controls.forEach(c => { c.disabled = false; }); chalkTools(); updateChalkText();
  }
});

// ---------- a newer version is live: offer a refresh (and take it quietly when you come back to the tab) ----------
let stale = false;
addEventListener('garden:stale', () => {
  if (stale) return;
  stale = true;
  const b = document.createElement('button');
  b.className = 'update-bar';
  b.textContent = '花园有新版本了 · 点这里刷新';
  b.addEventListener('click', () => location.reload());
  document.body.appendChild(b);
  syncNewsDot();
});
const pageBusy = () => [...document.querySelectorAll<HTMLElement>('.modal')].some((m) => !m.hidden) || document.body.dataset.home === 'inside';
document.addEventListener('visibilitychange', () => { if (stale && document.visibilityState === "visible" && !pageBusy()) location.reload(); });

// ---------- one home notice center, shared by the blackboard and 最近更新 ----------
const noticeCenter = setupNoticeCenter({ garden: () => garden, me: () => me, homeHtml: boardHomeHtml,
  constructionHtml: () => manorUI.planHtml() + industryUI.shopHtml(true), albumHtml, act: a => act(a), chalk: openChalk,
  memos: () => { openSettings(); setTimeout(() => $('setMemos').scrollIntoView({ block: 'center' }), 120); },
  stale: () => stale,
  unreadChanged: count => world.mailbox.setUnread(count),
});
function syncNewsDot() { noticeCenter.sync(); }
$('btnNews').addEventListener('click', showBoardCard);
$('boardRead').addEventListener('click', showBoardCard);
function openMailbox() { hideInfo(); noticeCenter.open('unread'); }
$('mailboxAccess').addEventListener('click', openMailbox);
$('boardAccess').addEventListener('pointerdown', e => e.stopPropagation());
// The board keeps its native hit target; the mailbox button appears on keyboard focus.
function positionBoardAccess() {
  const access = $('boardAccess');
  const hidden = !garden || world.insideHome || world.dogObservation.active || document.body.classList.contains('clean');
  access.hidden = hidden;
  const mailboxAccess = $('mailboxAccess');
  mailboxAccess.hidden = hidden;
  if (!hidden) {
    const point = world.mailbox.group.localToWorld(new Vector3(0, 1.1, .35));
    const clip = point.clone().project(world.camera);
    mailboxAccess.hidden = clip.z < -1 || clip.z > 1 || Math.abs(clip.x) > 1 || Math.abs(clip.y) > 1;
    const at = world.toScreen(point);
    mailboxAccess.style.left = `${at.x}px`; mailboxAccess.style.top = `${at.y}px`;
  }
  if (access.hidden) return;
  const board = world.board.group;
  const local = new Vector3(0, .96, .07), wp = board.localToWorld(local);
  const projected = wp.clone().project(world.camera);
  if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) { access.hidden = true; return; }
  const pos = world.toScreen(wp);
  $('boardRead').style.left = `${pos.x}px`; $('boardRead').style.top = `${pos.y}px`;
}
syncNewsDot();

// ---------- glass popovers: ⋯ menu (top-right) and 镜头 (bottom dock) ----------
function setPop(btn: string, pop: string, open: boolean) {
  $(pop).hidden = !open;
  $(btn).setAttribute('aria-expanded', String(open));
}
const closePops = () => { setPop('btnMore', 'moreMenu', false); setPop('btnCam', 'camPop', false); };
$('btnMore').addEventListener('click', (e) => { e.stopPropagation(); const o = $('moreMenu').hidden; closePops(); setPop('btnMore', 'moreMenu', o); sfx.tap(); });
$('moreMenu').addEventListener('click', () => setPop('btnMore', 'moreMenu', false));
$('btnCam').addEventListener('click', (e) => { e.stopPropagation(); const o = $('camPop').hidden; closePops(); if (o && tool !== 'look') setTool('look'); setPop('btnCam', 'camPop', o); sfx.tap(); });
$('camPop').addEventListener('click', (e) => e.stopPropagation());
addEventListener('pointerdown', (e) => {
  const t = e.target as HTMLElement;
  if (!t.closest('#moreMenu, #btnMore')) setPop('btnMore', 'moreMenu', false);
  if (!t.closest('#camPop, #btnCam')) setPop('btnCam', 'camPop', false);
});

// ---------- camera: preset views, slow spin, 留影 (photo), 沉浸 (no UI) ----------
function setView(v: CamView, instant = false) {
  world.flyTo(v, instant);
  $('btnReset').hidden = v === 'overview';
  document.querySelectorAll<HTMLButtonElement>('#camSeg button, #islandSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  setSpin(false);
}

async function enterHome() {
  try { await world.enterHome();sfx.tap(); }
  catch { toast('小屋暂时没打开，点房门再试一次','bad'); }
}
function useHomePart(id:string) {
  const message=world.home.toggle(id);
  if(message) { $('homeStatus').textContent=message;sfx.tap(); }
}
function homeTarget(): string | null {
  const rect=canvas.getBoundingClientRect();
  const hit=world.pick(rect.left+rect.width/2,rect.top+rect.height/2);
  return hit?.kind==='home'?hit.id!:null;
}
function updateHomeTarget() {
  const room=world.home.manifest!.rooms[world.currentHomeRoom];
  const label=room?.label ?? '玄关';
  if($('homeRoomLabel').textContent!==label)$('homeRoomLabel').textContent=label;
  const id=homeTarget();
  const part=world.home.interactions?.available.find(part=>part.id===id);
  const button=$('homeToggle') as HTMLButtonElement;
  if(button.disabled===!!part)button.disabled=!part;
  const text=part?`${world.home.interactions!.isOpen(part.id)?'关':'开'}${part.label} · E`:'对准门窗或柜门';
  if(button.textContent!==text)button.textContent=text;
}
world.onHomeChange=(inside)=>{
  document.body.dataset.home=inside?'inside':'outside';
  $('homePanel').hidden=!inside;
  $('homeMovePad').hidden=!inside;
  $('homeCrosshair').hidden=!inside;
  down=null;indoorDrag=null;
  if(inside) {
    gardenObservations.hide();
    setTool('look');hideInfo();closePops();
    $('btnReset').hidden=true;
    $('homeStatus').textContent='到家了，沿玄关向前走';
    updateHomeTarget();
  }
  (document.querySelector('.tools') as HTMLElement).hidden=inside;
  $('seedBar').hidden=true;$('subBar').hidden=true;
  updateHint();
};
$('homeToggle').addEventListener('click',()=>{const id=homeTarget();if(id)useHomePart(id);});
world.onDogObservationChange = active => {
  $('dogFollowPanel').hidden = !active;
  document.body.toggleAttribute('data-dog-follow', active);
  if (!active) {
    $('dogFollowDetail').textContent = '';
    $('btnSpin').classList.toggle('on', world.spin);
    if (document.activeElement?.closest('#dogFollowPanel')) $('btnReset').focus({ preventScroll: true });
  }
};
world.onDogObservationDetail = text => { $('dogFollowDetail').textContent = text; };
$('dogFollowExit').addEventListener('click', () => world.stopFollowingDog());
$('dogFollowLeft').addEventListener('click', () => world.dogObservation.orbit(-1));
$('dogFollowRight').addEventListener('click', () => world.dogObservation.orbit(1));

$('homeExit').addEventListener('click',()=>{world.exitHome();sfx.tap();});
const homeDirections:Record<string,[number,number]>={w:[0,-1],ArrowUp:[0,-1],s:[0,1],ArrowDown:[0,1],a:[-1,0],ArrowLeft:[-1,0],d:[1,0],ArrowRight:[1,0]};
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-home-move]')) {
  button.addEventListener('pointerdown',e=>{
    e.preventDefault();button.setPointerCapture(e.pointerId);
    world.indoorWalk?.input(`touch:${e.pointerId}`,homeDirections[button.dataset.homeMove!]);
  });
  const release=(e:PointerEvent)=>world.indoorWalk?.input(`touch:${e.pointerId}`,null);
  button.addEventListener('pointerup',release);
  button.addEventListener('pointercancel',release);
  button.addEventListener('lostpointercapture',release);
}
addEventListener('keyup',e=>world.indoorWalk?.input(`key:${e.key.toLowerCase()}`,null));
addEventListener('blur',()=>{world.indoorWalk?.clear();down=null;indoorDrag=null;});
document.addEventListener('visibilitychange',()=>{if(document.hidden)world.indoorWalk?.clear();});
function setSpin(on: boolean) { if (on) world.stopFollowingDog(); world.spin = on; $('btnSpin').classList.toggle('on', on); }
for (const id of ['camSeg', 'islandSeg']) $(id).addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-view]');
  if (b) { setView(b.dataset.view as CamView); sfx.tap(); }
});
/**
 * One button per place in the camera panel, added as each one opens: the islands the garden has (built or
 * under construction) and the lighthouse islet once the garden has a lighthouse.
 */
const ISLAND_NAMES: Record<string, string> = { home: '主岛', 'flower-islet': '花圃小岛', 'garden-islet': '花园小岛', farm: '农场岛', factory: '工厂岛', mine: '矿洞岛', runway: '跑道岛', 'resource-beach': '海滩山林岛', 'resource-volcano': '火山金属岛', 'resource-snow': '冰雪矿产岛', 'resource-tropical': '热带种子岛' };
let islandButtonsKey = '';
function renderIslandButtons(list: Island[]) {
  // the three runway segments share one button that frames the whole airport
  const places = list.filter((i) => i.theme !== 'runway' || list.find((x) => x.theme === 'runway') === i)
    .map((i) => ({ view: `island:${i.id}`, name: i.theme === 'runway' ? '云间跑道' : ISLAND_NAMES[i.theme] ?? i.id }));
  if (garden?.lighthouse) places.push({ view: 'lighthouse', name: '灯塔岛' });
  const key = places.map((p) => p.view).join(',');
  if (key === islandButtonsKey) return;
  islandButtonsKey = key;
  const seg = $('islandSeg');
  seg.innerHTML = places.map((p) => `<button data-view="${p.view}"${world.view === p.view ? ' class="on"' : ''}>${p.name}</button>`).join('');
  seg.hidden = places.length < 2;
}
$('btnSpin').addEventListener('click', () => { setSpin(!world.spin); sfx.tap(); });
$('btnReset').addEventListener('click', () => { if (world.dogObservation.active) world.stopFollowingDog(); else setView('overview'); sfx.tap(); });
// zooming with the wheel or a pinch also counts as looking around freely
world.onUserMove = () => {
  if (showcase.active) showcase.userMoved();
  else if (garden && !down?.painting) { $('btnReset').hidden = false; setSpin(false); }
};
/** After the player drags the view themselves, no preset is selected any more. */
function userMovedView() {
  if (world.dogObservation.active) return;
  $('btnReset').hidden = false;
  setSpin(false);
  world.view = 'overview';
  document.querySelectorAll<HTMLButtonElement>('#camSeg button, #islandSeg button').forEach((b) => b.classList.remove('on'));
}
const pad = (n: number) => String(n).padStart(2, '0');
async function takePhoto() {
  const flash = $('flash');
  flash.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove('on')));
  sfx.shutter();
  const d = new Date();
  const who = garden ? garden.members.map((m) => m.nick).join(' & ') : '';
  const stamp = `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const canvas = world.snapshot(garden?.name ?? 'Duet Garden', [who, stamp, 'Duet Garden'].filter(Boolean).join('  ·  '));
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) { toast('留影没成功，再试一次', 'bad'); return; }
  const name = `duet-garden-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  // on phones, the share sheet lets you save to Photos or send it straight to TA
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: garden?.name ?? 'Duet Garden' }); } catch { /* closed the sheet */ }
    return;
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  toast('留影已保存 📷', 'love');
}
$('btnShot').addEventListener('click', takePhoto);
$('btnClean').addEventListener('click', () => { hideInfo(); closePops(); document.body.classList.add('clean'); });
$('btnUnclean').addEventListener('click', () => document.body.classList.remove('clean'));

// ---------- device sign-in ----------
let pairingEnabled = false;
let pairExpiresAt = 0;
function setPairingEnabled(enabled: boolean) {
  pairingEnabled = enabled;
  $('pairSettings').hidden = !enabled;
  $('pairLogin').hidden = !enabled;
  if (!enabled) { $('pairDisplay').hidden = true; $('pairForm').hidden = true; }
}
async function checkIdentity() {
  try {
    const status = await identityApi.status();
    setPairingEnabled(status.enabled);
    if (status.revoked) {
      // this browser's credential was removed (device cap): keep a copy, start over and offer pairing
      try {
        localStorage.setItem('gamecenter:player:revoked', localStorage.getItem('gamecenter:player') ?? '');
        localStorage.removeItem('gamecenter:player'); localStorage.removeItem(CODE_KEY);
        localStorage.removeItem(LAST_REGULAR_GARDEN_KEY);
      } catch { /* storage blocked */ }
      location.reload(); return;
    }
    if (status.enabled && !status.active) dispatchEvent(new CustomEvent('garden:device-inactive'));
  } catch { setPairingEnabled(false); }
}
const inactiveDialog = $('deviceInactive') as HTMLDialogElement;
inactiveDialog.addEventListener('cancel', (e) => e.preventDefault());
addEventListener('garden:device-inactive', () => {
  deviceInactive = true;
  manorCelebration.pause();
  if (!inactiveDialog.open) inactiveDialog.showModal();
});
$('deviceContinue').addEventListener('click', async () => {
  const button = $('deviceContinue') as HTMLButtonElement;
  button.disabled = true;
  try { await identityApi.takeover(); location.reload(); }
  catch (e) { $('takeoverError').textContent = (e as Error).message; button.disabled = false; }
});
$('pairStart').addEventListener('click', async () => {
  const button = $('pairStart') as HTMLButtonElement;
  button.disabled = true; $('pairError').hidden = true;
  try {
    const pair = await identityApi.start();
    pairExpiresAt = Date.now() + pair.expiresIn; // a TTL, so a skewed local clock can't expire it early
    $('pairCode').textContent = pair.code;
    $('pairDisplay').hidden = false;
    updatePairCountdown();
  } catch (e) {
    if ((e as { status?: number }).status === 503) setPairingEnabled(false);
    $('pairError').textContent = (e as Error).message; $('pairError').hidden = false;
  } finally { button.disabled = false; }
});
function updatePairCountdown() {
  if (!pairExpiresAt) return;
  const seconds = Math.max(0, Math.ceil((pairExpiresAt - Date.now()) / 1000));
  $('pairCountdown').textContent = seconds ? `有效期还剩 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '配对码已过期，请重新生成';
  ($('pairCopy') as HTMLButtonElement).disabled = !seconds;
  if (!seconds) $('pairCode').textContent = '已过期';
}
setInterval(updatePairCountdown, 1000);
$('pairCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('pairCode').textContent!); toast('配对码已复制'); }
  catch { toast('请手动抄下配对码', 'bad'); }
});
$('pairLogin').addEventListener('click', () => {
  if (!pairingEnabled) return;
  $('createForm').hidden = true; $('joinForm').hidden = true;
  document.querySelector<HTMLElement>('#welcome .tabs')!.hidden = true;
  $('pairLogin').hidden = true; $('pairForm').hidden = false; $('welcomeErr').hidden = true;
  $('pairInput').focus();
});
$('pairBack').addEventListener('click', () => { switchTab('create'); });
function justPaired() {
  try { return sessionStorage.getItem(PAIRED_KEY) === '1'; } catch { return false; }
}
async function recoverGarden() {
  const { gardens } = await api.mine();
  if (!gardens.length) { openWelcome('账号已登录，还没有花园，可以创建或加入。'); switchTab('create'); return; }
  code = gardens[0].code;
  await enter(await api.get(code), null);
  // cleared only now: if loading failed (network, another device), a reload tries again
  try { sessionStorage.removeItem(PAIRED_KEY); } catch { /* ignore */ }
}
$('pairForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = $('pairRedeem') as HTMLButtonElement;
  button.disabled = true;
  try {
    // A consumed code cannot be retried. Reload after persisting so garden lookup can be retried independently.
    await identityApi.redeem(($('pairInput') as HTMLInputElement).value);
    localStorage.removeItem(CODE_KEY);
    localStorage.removeItem(LAST_REGULAR_GARDEN_KEY);
    try { sessionStorage.setItem(PAIRED_KEY, '1'); } catch { /* storage blocked: the welcome page still works */ }
    location.assign(location.pathname);
  } catch (err) {
    if ((err as { status?: number }).status === 503) { setPairingEnabled(false); switchTab('create'); }
    $('welcomeErr').textContent = (err as Error).message; $('welcomeErr').hidden = false;
  } finally { button.disabled = false; }
});

// ---------- garden invitations ----------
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

const demoPanel = $('gardenDemo');
const showcase = setupShowcase(world, () => {
  openWelcome();
  switchTab('create');
  $('cName').focus();
  void checkIdentity();
});
function openDemo() {
  showcase.open(forcedWeather);
  $('demoBack').hidden = false;
}
function closeDemo() {
  showcase.close();
  $('demoBack').hidden = true;
  $('welcome').hidden = true;
}
function returnToDemo() {
  $('welcome').hidden = true;
  demoPanel.inert = false;
  showcase.focusStart();
}
$('demoBack').addEventListener('click', returnToDemo);

function openWelcome(err?: string, joinCode?: string) {
  $('hud').hidden = true;
  demoPanel.inert = true;
  $('welcome').hidden = false;
  $('welcomeErr').hidden = !err;
  if (err) $('welcomeErr').textContent = err;
  if (joinCode) { switchTab('join'); ($('jCode') as HTMLInputElement).value = joinCode; }
}
function switchTab(t: 'create' | 'join') {
  $('pairForm').hidden = true; $('pairLogin').hidden = !pairingEnabled;
  document.querySelector<HTMLElement>('#welcome .tabs')!.hidden = false;
  document.querySelectorAll<HTMLButtonElement>('.tabs button[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('createForm').hidden = t !== 'create';
  $('joinForm').hidden = t !== 'join';
}
document.querySelector('#welcome .tabs')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
  if (b) switchTab(b.dataset.tab as 'create' | 'join');
});

/** What happened while you were away (besides the partner): events and problems. */
function awaySummary(since: number): string | null {
  if (!garden) return null;
  const parts: string[] = [];
  for (const h of garden.happenings) if (h.at > since && h.kind !== 'cat' && (!h.guard || h.guard === 'dog')) parts.push(HAPPENINGS[h.kind].name);
  const probs = garden.problems.filter((p) => p.at > since);
  if (probs.length) parts.push(`出现了${[...new Set(probs.map((p) => PROBLEMS[p.kind].name))].join('、')}`);
  return parts.length ? `你不在的时候：${[...new Set(parts)].slice(0, 4).join('，')}` : null;
}

async function enter(reply: { garden: Garden; now: number; code?: string }, fresh: 'created' | 'joined' | null, persistCode = true) {
  if (reply.code) code = reply.code;
  if (!operator.active) {
    try {
      if (persistCode) localStorage.setItem(CODE_KEY, code);
      if (!reply.garden.test && localStorage.getItem(CODE_KEY) === code) {
        localStorage.setItem(LAST_REGULAR_GARDEN_KEY, code);
      }
    } catch { /* ignore */ }
  }
  history.replaceState(null, '', location.pathname + (q.has('h') ? `?h=${q.get('h')}` : ''));
  if (springDemo && showcase.active && fresh) {
    // Rebuild the world with the real season while retaining the fresh-entry invitation or welcome.
    try {
      if (localStorage.getItem(CODE_KEY) === code) {
        sessionStorage.setItem(DEMO_ENTRY_KEY, `${code}:${fresh}`);
        location.reload();
        return;
      }
    } catch { /* Continue in this page when storage is unavailable. */ }
  }
  $('welcome').hidden = true;
  $('hud').hidden = false;
  adopt(reply);
  const mine = garden!.members.find((m) => m.id === me);
  const since = mine?.lastSeen ?? now();
  const summary = mine ? partnerSummary(garden!, me, since) : null;
  if (fresh === 'created') { $('btnCode').click(); }
  else if (fresh === 'joined') toast(`欢迎来到「${garden!.name}」`, 'love', 4500);
  else {
    if (summary) toast(summary, 'love', 6000);
    const away = awaySummary(since);
    if (away && now() - since > HOUR) setTimeout(() => toast(away, '', 5500), 700);
  }
  const unread = garden!.signs.filter((s) => !s.readBy.includes(me)).length;
  if (unread && !fresh) setTimeout(() => toast(`有 ${unread} 条新留言，点右上角的留言看看`, 'love', 5000), 1400);
  if (hiddenForMe().length && !fresh) setTimeout(() => toast('TA 在岛上藏了纸条，去找找看 ✉', 'love', 5000), 2100);
  if (!fresh) greetDay();
  act([{ op: 'seen' }]);
  syncWishes(true);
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
  if (e.key === 'Escape' && showcase.active && !$('welcome').hidden && !inactiveDialog.open) {
    e.preventDefault();
    returnToDemo();
    return;
  }
  if ((e.target as HTMLElement).matches('input, textarea, select')) return;
  if (!garden) return;
  unlockAudio();
  if (e.key !== 'Escape' && document.querySelector('.modal:not([hidden])')) return;
  if (world.insideHome) {
    if(e.key==='Escape') { world.exitHome();return; }
    const direction=homeDirections[e.key] ?? homeDirections[e.key.toLowerCase()];
    if(direction) { e.preventDefault();world.indoorWalk?.input(`key:${e.key.toLowerCase()}`,direction); }
    if(e.key.toLowerCase()==='e' && !e.repeat) { e.preventDefault();const id=homeTarget();if(id)useHomePart(id); }
    return;
  }
  if (world.dogObservation.active) {
    if (e.key === 'Escape') { world.stopFollowingDog(); e.preventDefault(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); world.dogObservation.orbit(e.key === 'ArrowLeft' ? -1 : 1); return;
    }
  }
  const n = Number(e.key);
  if (n >= 1 && n <= TOOLS.length) setTool(TOOLS[n - 1]);
  if ((e.key === 'r' || e.key === 'R') && tool === 'decor') rotateGhost();
  if (e.key === 'Escape' && document.body.classList.contains('clean')) { document.body.classList.remove('clean'); return; }
  if (e.key === 'Escape') {
    cancelPetInteraction();
    closePops();
    document.querySelectorAll<HTMLElement>('.modal:not(#welcome)').forEach((m) => { m.hidden = true; });
    hideInfo();
    if (tool === 'decor' && decorKind) { decorKind = null; world.previewDecor(null); renderDecorBar(); updateHint(); }
  }
});

// ---------- loop (with automatic low-quality fallback on slow devices) ----------
let last = performance.now();
// when nobody has touched the garden for a while, draw at half rate (the island moves slowly anyway):
// less GPU, cooler laptops, longer phone batteries
const pacer = new FramePacer();
// Frames behind the loading screen (model parsing, shader compiles) say nothing about the device.
let judging = false;
let lastInput = performance.now();
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true });
function frame(t: number) {
  const idle = t - lastInput > IDLE_MS && !world.insideHome;
  if (pacer.shouldSkip(idle)) { requestAnimationFrame(frame); return; }
  // A delayed first frame may have a timestamp from before module initialization finished.
  const dt = Math.max(0, (t - last) / 1000);
  last = t;
  world.fireworks.active = !!garden && (calendarFireworks || manorCelebration.active(t));
  if (hover) {
    if (!down && !world.insideHome && !petInteraction && !(tool === 'decor' && decorKind)) {
      const hit = world.pick(hover.clientX, hover.clientY);
      world.highlight(hit?.kind === 'plot' ? hit.plot : -1);
      canvas.style.cursor = hit ? 'pointer' : '';
    }
    hover = null;
  }
  world.update(Math.min(0.1, dt));
  positionBoardAccess();
  if(world.insideHome)updateHomeTarget();
  if (!judging && $('loading').classList.contains('gone')) { judging = true; pacer.hold(90); }
  if (judging && !world.lowQuality && document.visibilityState === 'visible' && pacer.sample(dt, idle)) {
    // Slow at these settings: fewer pixels first (keeps shadows and the warm grade), low quality last.
    if (world.stepDown()) console.info('[garden] lowered resolution');
    else {
      world.setQuality(true);
      if (garden) world.setHomeExpansion(garden);
      else showcase.updateExpansion();
      console.info('[garden] switched to low quality');
    }
    pacer.hold(60);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 20_000);
setInterval(render, 60_000); // growth, thirst and events move with the clock
document.addEventListener('visibilitychange', () => {
  if (document.hidden) manorCelebration.pause();
  else { refresh(); if (!previewDay) greetDay(); } // a page left open overnight
});
addEventListener('offline', () => manorCelebration.pause());

// ---------- boot ----------
function isCurrentGardenRequest(requestedCode: string) {
  if (code !== requestedCode) return false;
  try { return localStorage.getItem(CODE_KEY) === requestedCode; }
  catch { return true; }
}

(async () => {
  $('btnHome').hidden = !location.pathname.startsWith('/garden');
  setTool('look');
  if (operator.active) { code = ''; await operatorBoot(); return; }
  if (code || joinCode || justPaired()) void checkIdentity();
  let requestedCode: string | null = null;
  try {
    if (joinCode && joinCode !== code) { openWelcome(undefined, joinCode); return; }
    if (!code) { if (justPaired()) await recoverGarden(); else openDemo(); return; }
    requestedCode = code;
    const reply = await api.get(requestedCode);
    if (!isCurrentGardenRequest(requestedCode)) return;
    loadProgress.set('garden', 1);
    let fresh: 'created' | 'joined' | null = null;
    try {
      const entry = sessionStorage.getItem(DEMO_ENTRY_KEY);
      if (entry === `${code}:created`) fresh = 'created';
      if (entry === `${code}:joined`) fresh = 'joined';
      sessionStorage.removeItem(DEMO_ENTRY_KEY);
    } catch { /* Storage is optional. */ }
    await enter(reply, fresh, false);
    if (!reply.garden.pet) loadProgress.skip('dog');
    // show the garden once the cottage (and the dog) have arrived and a couple of frames are drawn —
    // but never keep people waiting on a slow model: the simple stand-ins are fine to start with
    await Promise.race([loadProgress.when('cottage', 'dog'), new Promise((r) => setTimeout(r, 12_000))]);
    await world.warmUp();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  } catch (e) {
    if (requestedCode !== null && !isCurrentGardenRequest(requestedCode)) return;
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) { forget(); openWelcome(e.message); }
    // another device is playing: only the "continue here" dialog shows; the garden itself is fine
    else if (e instanceof ApiError && e.code === 'device_inactive') { /* dialog already open */ }
    else openWelcome((e as Error).message);
  } finally {
    loadProgress.finish();
  }
})();

/** ?operator: pick any garden to open read-only. Opening is recorded and shown to its members. */
async function operatorBoot() {
  const banner = document.createElement('div');
  banner.className = 'operator-banner';
  banner.textContent = '运营面板 · 查看花园会记录并告知玩家';
  banner.style.cssText = 'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:60;background:#7a3b2e;color:#fff6e7;font:600 13px/1 sans-serif;padding:7px 14px;border-radius:0 0 12px 12px;pointer-events:none';
  document.body.appendChild(banner);
  try {
    const { gardens } = await operatorApi.list();
    const panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;inset:48px 16px auto;max-width:560px;margin:auto;max-height:75vh;overflow:auto;z-index:59;background:#fff8ec;color:#3b2f25;border-radius:16px;padding:16px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:14px/1.5 sans-serif';
    panel.innerHTML = '<b>选择要查看的花园</b><p style="margin:4px 0 10px;opacity:.75">打开后，两位成员下次进入时会看到「运营人员只读查看了花园」以及你填写的原因。</p>';
    // A test garden is played normally (not in this read-only view); its 测试工具 panel skips the limits.
    const create = document.createElement('button');
    create.textContent = '＋ 新建测试花园（无限花瓣、材料，可直接建成扩建、跳过时间）';
    create.style.cssText = 'display:block;width:100%;margin:0 0 10px;padding:10px;border-radius:10px;border:0;background:#5b8a45;color:#fff;font-weight:600;cursor:pointer';
    create.onclick = async () => {
      try {
        const { code: testCode } = await operatorApi.createTest('测试花园', '测试');
        try { localStorage.setItem(CODE_KEY, testCode); } catch { /* ignore */ }
        location.href = location.pathname;
      } catch (e) { toast((e as Error).message, 'bad'); }
    };
    panel.appendChild(create);
    for (const gd of gardens) {
      const b = document.createElement('button');
      b.style.cssText = 'display:block;width:100%;text-align:left;margin:4px 0;padding:8px 10px;border-radius:10px;border:1px solid #d9c6a5;background:#fff;cursor:pointer';
      b.textContent = `${gd.test ? '🧪 ' : ''}${gd.name || '（未命名）'} · ${gd.code} · ${gd.members} 人 · ${new Date(gd.updatedAt).toLocaleString('zh-CN')}`;
      b.onclick = async () => {
        const reason = (prompt('查看原因（玩家会看到这条原因）', '排查玩家反馈的问题') ?? '').trim();
        if (!reason) return;
        try { const reply = await operatorApi.open(gd.code, reason); panel.remove(); code = reply.code; syncMe(); await enter(reply, null); }
        catch (e) { toast((e as Error).message, 'bad'); }
      };
      if (!gd.canDelete) { panel.appendChild(b); continue; }
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '删除';
      remove.setAttribute('aria-label', `删除测试花园 ${gd.name || '（未命名）'} ${gd.code}`);
      remove.style.cssText = 'flex-shrink:0;padding:8px 10px;border:1px solid #d9c6a5;border-radius:10px;background:#fff;color:#8b3529;cursor:pointer';
      remove.onclick = async () => {
        if (!confirm(`永久删除测试花园「${gd.name || '（未命名）'}」（${gd.code}）？花园进度将无法恢复。`)) return;
        b.disabled = remove.disabled = true;
        try {
          const deletingCurrent = localStorage.getItem(CODE_KEY) === gd.code;
          let previous = deletingCurrent ? localStorage.getItem(LAST_REGULAR_GARDEN_KEY) : null;
          if (deletingCurrent && !previous) previous = (await api.mine(true)).gardens[0]?.code ?? null;
          await operatorApi.deleteTest(gd.code);
          row.remove();
          try {
            const current = localStorage.getItem(CODE_KEY);
            if (deletingCurrent && (current === gd.code || !current)) {
              if (previous) localStorage.setItem(CODE_KEY, previous);
              else localStorage.removeItem(CODE_KEY);
            }
          } catch { /* Storage is optional. */ }
          toast('测试花园已删除');
        } catch (e) {
          b.disabled = remove.disabled = false;
          toast((e as Error).message, 'bad');
        }
      };
      row.append(b, remove);
      panel.appendChild(row);
    }
    document.body.appendChild(panel);
  } catch (e) { toast((e as Error).message, 'bad', 8000); }
  finally { loadProgress.finish(); }
}

(window as unknown as { garden: unknown }).garden = { world, get state() { return garden; }, act, setTool, plotAction, refresh, tap, openShop, openAlbum, openBoard, openNotices: noticeCenter.open };
void ALL;
