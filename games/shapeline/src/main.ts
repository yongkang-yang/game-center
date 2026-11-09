import { devicePrompt } from '../../../lib/identity-client';
import './style.css';
import { Renderer } from './render/renderer';
import {
  Factory, BType, Building, Entity, DEFS, DX, DY, MAP, LEVELS, newFactory, place, remove, canPlace, step, entityAt, cellIdx, inMap,
  toSave, fromSave, SaveData, tunnelKind, tunnelExit, copyArea, rotateBlueprint, BlueprintPart,
  UPGRADE_CLASSES, UPGRADE_INFO, upgradeCost, buyUpgrade, canUpgrade, speedMult, MAX_TIER, SpeedClass,
} from './sim/factory';
import { describeShape } from './sim/shape';
import { Demo, DEMOS } from './demo';
import { getPlayer, setPlayer, syncCode, playerFromCode, cloudLoad, cloudSave } from './cloud';

const SAVE_KEY = 'shapeline:save:v1';
const HELP_KEY = 'shapeline:helpSeen';
const STEP = 1 / 60;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Tool = Building | 'delete' | 'select' | 'paste' | null;
// Toolbar groups. Number key selects the group; T cycles through its unlocked variants.
const GROUPS: { key: string; variants: Building[] }[] = [
  { key: '1', variants: ['belt'] },
  { key: '2', variants: ['extractor'] },
  { key: '3', variants: ['cutter', 'cutterQuad'] },
  { key: '4', variants: ['rotator', 'rotatorCCW', 'rotator180'] },
  { key: '5', variants: ['stacker'] },
  { key: '6', variants: ['painter', 'painterDouble'] },
  { key: '7', variants: ['mixer'] },
  { key: '8', variants: ['balancer'] },
  { key: '9', variants: ['tunnelIn'] },
  { key: '0', variants: ['trash'] },
];
const TOOL_ORDER: Building[] = GROUPS.flatMap((g) => g.variants);
const DIR_NAME = ['上', '右', '下', '左'];

const ICONS: Record<string, string> = {
  belt: '<svg viewBox="0 0 32 32"><rect x="3" y="9" width="26" height="14" rx="2" fill="#2b3545"/><path d="M8 12l4 4-4 4M16 12l4 4-4 4" stroke="#8fa2bd" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  extractor: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="22" height="22" rx="5" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><circle cx="16" cy="16" r="6" fill="#4a5870"/><circle cx="16" cy="16" r="2.6" fill="#f2b134"/><path d="M27 12l3 4-3 4z" fill="#f2b134"/></svg>',
  cutter: '<svg viewBox="0 0 32 32"><rect x="3" y="7" width="26" height="18" rx="4" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M16 9v3M16 15v3M16 21v2" stroke="#d9534f" stroke-width="2.4"/></svg>',
  rotator: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="22" height="22" rx="5" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M11 13a6 6 0 1 1 1 7" stroke="#2c3646" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M9 18l3 3 2-4z" fill="#2c3646"/></svg>',
  stacker: '<svg viewBox="0 0 32 32"><rect x="3" y="7" width="26" height="18" rx="4" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><rect x="10" y="16" width="12" height="6" rx="1.5" fill="#8796ab"/><rect x="11.5" y="10" width="9" height="5" rx="1.5" fill="#5c6c84"/></svg>',
  painter: '<svg viewBox="0 0 32 32"><rect x="3" y="7" width="26" height="18" rx="4" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><circle cx="10" cy="16" r="3.4" fill="#ff6b6b"/><circle cx="16" cy="16" r="3.4" fill="#74d67a"/><circle cx="22" cy="16" r="3.4" fill="#5da8ff"/></svg>',
  trash: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="22" height="22" rx="5" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M11 11l10 10M21 11L11 21" stroke="#2c3646" stroke-width="2.6" stroke-linecap="round"/></svg>',
  delete: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="22" height="22" rx="5" fill="none" stroke="#e25b5b" stroke-width="2" stroke-dasharray="4 3"/><path d="M12 12l8 8M20 12l-8 8" stroke="#e25b5b" stroke-width="2.6" stroke-linecap="round"/></svg>',
  cutterQuad: '<svg viewBox="0 0 32 32"><rect x="2" y="9" width="28" height="14" rx="3" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M9 11v2M9 16v2M9 21v1M16 11v2M16 16v2M16 21v1M23 11v2M23 16v2M23 21v1" stroke="#d9534f" stroke-width="2"/></svg>',
  rotatorCCW: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="22" height="22" rx="5" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M21 13a6 6 0 1 0-1 7" stroke="#2c3646" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M23 18l-3 3-2-4z" fill="#2c3646"/></svg>',
  rotator180: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="22" height="22" rx="5" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M10 16a6 6 0 0 1 12 0" stroke="#2c3646" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M19 15h6l-3 4z" fill="#2c3646"/><path d="M22 19a6 6 0 0 1-12 0" stroke="#2c3646" stroke-width="1.5" fill="none"/></svg>',
  painterDouble: '<svg viewBox="0 0 32 32"><rect x="2" y="8" width="28" height="16" rx="4" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><circle cx="8" cy="16" r="3" fill="#ff6b6b"/><circle cx="14" cy="16" r="3" fill="#74d67a"/><circle cx="20" cy="16" r="3" fill="#5da8ff"/><circle cx="26" cy="16" r="2.4" fill="#ffd84a"/></svg>',
  mixer: '<svg viewBox="0 0 32 32"><rect x="3" y="7" width="26" height="18" rx="4" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><circle cx="12" cy="14" r="4" fill="#ff6b6b"/><circle cx="20" cy="14" r="4" fill="#5da8ff"/><circle cx="16" cy="20" r="4" fill="#c98bff"/></svg>',
  balancer: '<svg viewBox="0 0 32 32"><rect x="3" y="7" width="26" height="18" rx="4" fill="#d5dbe3" stroke="#8794a6" stroke-width="1.6"/><path d="M16 22v-6l-6-6M16 16l6-6" stroke="#2c3646" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tunnelIn: '<svg viewBox="0 0 32 32"><rect x="3" y="9" width="10" height="14" rx="3" fill="#2b3545"/><rect x="19" y="9" width="10" height="14" rx="3" fill="#2b3545"/><path d="M13 16h6" stroke="#55657c" stroke-width="3" stroke-dasharray="2 2"/><path d="M6 12l4 4-4 4M22 12l4 4-4 4" stroke="#aebbd0" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  select: '<svg viewBox="0 0 32 32"><rect x="5" y="7" width="22" height="18" rx="2" fill="#5da8ff" fill-opacity=".15" stroke="#3b82d6" stroke-width="2" stroke-dasharray="4 3"/><rect x="11" y="12" width="6" height="6" rx="1" fill="#3b82d6"/></svg>',
  paste: '<svg viewBox="0 0 32 32"><rect x="8" y="5" width="16" height="22" rx="3" fill="none" stroke="#2c3646" stroke-width="2"/><rect x="12" y="3" width="8" height="5" rx="1.5" fill="#2c3646"/><path d="M12 15h8M12 20h8" stroke="#3b82d6" stroke-width="2.2" stroke-linecap="round"/></svg>',
  upgrade: '<svg viewBox="0 0 32 32"><path d="M16 5l8 9h-5v12h-6V14H8z" fill="#f2b134" stroke="#2c3646" stroke-width="1.6" stroke-linejoin="round"/></svg>',
};
ICONS.tunnelOut = ICONS.tunnelIn;

function storageGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function storageSet(k: string, v: string) { try { localStorage.setItem(k, v); return true; } catch { return false; } }
function storageDel(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } }

/** Local save: { savedAt, data }. Older builds stored the bare SaveData, which counts as savedAt 0. */
function loadLocal(): { f: Factory; savedAt: number } {
  const s = storageGet(SAVE_KEY);
  if (s) {
    try {
      const raw = JSON.parse(s);
      if (raw && raw.data) return { f: fromSave(raw.data as SaveData), savedAt: raw.savedAt ?? 0 };
      if (raw && raw.v === 1) return { f: fromSave(raw as SaveData), savedAt: 0 };
    } catch { /* fall through */ }
  }
  return { f: newFactory(), savedAt: 0 };
}

async function boot() {
  const r = new Renderer();
  await r.init($('stage'));
  const localSave = loadLocal();
  let f = localSave.f;
  let localSavedAt = localSave.savedAt;
  let tool: Tool = null;
  let rot = 1;
  let selection: [number, number, number, number] | null = null; // x0, y0, x1, y1
  let clipboard: BlueprintPart[] = [];
  const seenTools = new Set<string>(TOOL_ORDER.filter((t) => f.unlocked.has(t)));
  const imgCache = new Map<string, string>();
  const img = async (item: string) => {
    if (!imgCache.has(item)) imgCache.set(item, await r.itemImage(item));
    return imgCache.get(item)!;
  };

  function start(nf: Factory) {
    f = nf;
    r.setFactory(f);
    r.camera.scale.set(window.innerWidth < 720 ? 0.62 : 0.9);
    r.centerOn(MAP / 2, MAP / 2);
    buildToolbar();
    refreshGoal();
  }

  // ---------- HUD ----------
  const toasts = $('toasts');
  function toast(msg: string, bad = false) {
    const el = document.createElement('div');
    el.className = 'toast' + (bad ? ' bad' : '');
    el.textContent = msg;
    toasts.appendChild(el);
    setTimeout(() => el.remove(), 2700);
    while (toasts.children.length > 3) toasts.firstElementChild!.remove();
  }

  let shownGoal = '';
  async function refreshGoal() {
    const g = f.goal;
    const free = f.level >= LEVELS.length;
    $('goalLevel').textContent = free ? `自由模式 · 第 ${f.level - LEVELS.length + 1} 轮` : `第 ${f.level + 1} 关 / ${LEVELS.length}`;
    $('goalDesc').textContent = describeShape(g.goal);
    $('goalHint').textContent = g.hint;
    updateCount();
    if (shownGoal !== g.goal) { shownGoal = g.goal; $<HTMLImageElement>('goalImg').src = await img(g.goal); }
    r.updateHub();
  }
  let lastCount = -1;
  function updateCount() {
    if (lastCount === f.delivered) return;
    lastCount = f.delivered;
    $('goalCount').textContent = `${f.delivered} / ${f.goal.amount}`;
    $('goalBar').style.width = Math.min(100, (f.delivered / f.goal.amount) * 100) + '%';
    r.updateHub();
  }

  // Which variant of each group is selected (index into the group's unlocked variants).
  const variantOf = new Map<string, number>();
  const unlockedVariants = (g: typeof GROUPS[number]) => g.variants.filter((v) => f.unlocked.has(v));
  const currentVariant = (g: typeof GROUPS[number]) => {
    const vs = unlockedVariants(g);
    return vs[(variantOf.get(g.key) ?? 0) % Math.max(1, vs.length)];
  };
  const groupOf = (t: Tool) => GROUPS.find((g) => g.variants.includes(t as Building));
  const toolName = (t: Building) => (t === 'tunnelIn' ? '隧道' : DEFS[t].name);

  function selectGroup(g: typeof GROUPS[number]) {
    const t = currentVariant(g);
    if (!t) return;
    setTool(tool === t ? null : t);
    seenTools.add(t);
  }
  function cycleVariant() {
    const g = groupOf(tool);
    if (!g) return;
    const vs = unlockedVariants(g);
    if (vs.length < 2) { toast(`${toolName(tool as Building)}没有其他样式`); return; }
    variantOf.set(g.key, ((variantOf.get(g.key) ?? 0) + 1) % vs.length);
    buildToolbar();
    setTool(currentVariant(g));
  }

  function buildToolbar() {
    const bar = $('toolbar');
    bar.innerHTML = '';
    for (const g of GROUPS) {
      const t = currentVariant(g);
      if (!t) continue;
      const multi = unlockedVariants(g).length > 1;
      const fresh = g.variants.some((v) => f.unlocked.has(v) && !seenTools.has(v));
      const b = document.createElement('button');
      b.className = 'tool' + (fresh ? ' new' : '') + (multi ? ' multi' : '');
      b.dataset.tool = t;
      b.title = `${toolName(t)}（${g.key}${multi ? '，T 切换样式' : ''}）：${DEFS[t].desc}`;
      b.innerHTML = `<kbd>${g.key}</kbd>${ICONS[t]}<span>${toolName(t)}</span>${multi ? '<em>T</em>' : ''}`;
      b.addEventListener('click', () => {
        if (multi && tool === t) { cycleVariant(); return; }
        selectGroup(g);
        g.variants.forEach((v) => seenTools.add(v));
        b.classList.remove('new');
      });
      bar.appendChild(b);
    }
    const sep = document.createElement('div'); sep.className = 'sep'; bar.appendChild(sep);
    const sb = document.createElement('button');
    sb.className = 'tool'; sb.dataset.tool = 'select'; sb.title = '框选（B，或按住 Ctrl 拖动）：选中后可复制、剪切、删除';
    sb.innerHTML = `<kbd>B</kbd>${ICONS.select}<span>框选</span>`;
    sb.addEventListener('click', () => setTool(tool === 'select' ? null : 'select'));
    bar.appendChild(sb);
    if (clipboard.length) {
      const pb = document.createElement('button');
      pb.className = 'tool'; pb.dataset.tool = 'paste'; pb.title = '粘贴（Ctrl+V）：R 旋转，点击放下';
      pb.innerHTML = `<kbd>V</kbd>${ICONS.paste}<span>粘贴</span>`;
      pb.addEventListener('click', () => setTool(tool === 'paste' ? null : 'paste'));
      bar.appendChild(pb);
    }
    const rb = document.createElement('button');
    rb.className = 'tool'; rb.id = 'rotBtn'; rb.title = '旋转方向（R）';
    bar.appendChild(rb);
    rb.addEventListener('click', () => {
      if (tool === 'paste') { clipboard = rotateBlueprint(clipboard); refreshPreview(); return; }
      rot = (rot + 1) & 3; updateRotBtn(); refreshPreview();
    });
    updateRotBtn();
    const db = document.createElement('button');
    db.className = 'tool'; db.dataset.tool = 'delete'; db.title = '拆除（X），也可以直接右键';
    db.innerHTML = `<kbd>X</kbd>${ICONS.delete}<span>拆除</span>`;
    db.addEventListener('click', () => setTool(tool === 'delete' ? null : 'delete'));
    bar.appendChild(db);
    const ub = document.createElement('button');
    ub.className = 'tool'; ub.title = '撤销（Ctrl+Z）';
    ub.innerHTML = '<kbd>Z</kbd><svg viewBox="0 0 32 32"><path d="M11 9l-5 5 5 5" stroke="#2c3646" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 14h12a7 7 0 0 1 0 14h-6" stroke="#2c3646" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg><span>撤销</span>';
    ub.addEventListener('click', () => undo());
    bar.appendChild(ub);
    markTool();
  }
  function updateRotBtn() {
    const rb = $('rotBtn');
    if (!rb) return;
    const deg = [-90, 0, 90, 180][rot];
    rb.innerHTML = `<kbd>R</kbd><svg viewBox="0 0 32 32"><g transform="rotate(${deg} 16 16)"><path d="M7 16h15" stroke="#2c3646" stroke-width="3" stroke-linecap="round"/><path d="M19 10l7 6-7 6z" fill="#f2b134" stroke="#2c3646" stroke-width="1.2" stroke-linejoin="round"/></g></svg><span>朝${DIR_NAME[rot]}</span>`;
  }
  function markTool() {
    document.querySelectorAll<HTMLButtonElement>('.tool[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
  }
  function setTool(t: Tool) {
    tool = t;
    if (t !== 'select') selection = null;
    markTool();
    refreshPreview();
    showInfo();
  }

  // ---------- info panel ----------
  async function showInfo(cx?: number, cy?: number) {
    const box = $('info');
    let title = '', body = '';
    if (tool === 'select') {
      title = '框选';
      body = selection
        ? `选中了 <b>${copyArea(f, ...selection).length}</b> 个建筑。<div class="sel-actions"><button class="chip" data-sel="copy">复制</button><button class="chip" data-sel="move">移动</button><button class="chip" data-sel="cut">剪切</button><button class="chip danger" data-sel="delete">删除</button></div>`
        : '拖动画一个框，选中里面的建筑。也可以在任何时候按住 Ctrl 拖动。';
    } else if (tool === 'paste') {
      title = '粘贴蓝图'; body = `${clipboard.length} 个建筑。<kbd>R</kbd> 旋转，点击放下，红色的位置放不下会被跳过。<kbd>Esc</kbd> 取消。`;
    } else if (tool && tool !== 'delete') {
      const g = groupOf(tool);
      const more = g && unlockedVariants(g).length > 1 ? `，<kbd>T</kbd> 切换样式` : '';
      title = toolName(tool);
      body = `${DEFS[tool].desc}<br>方向：朝${DIR_NAME[rot]}（<kbd>R</kbd> 旋转${more}）`;
    } else if (tool === 'delete') {
      title = '拆除'; body = '点击或拖动框选来拆除。枢纽不能拆。';
    } else if (cx !== undefined && cy !== undefined && inMap(cx, cy)) {
      const e = entityAt(f, cx, cy);
      const res = f.resources[cellIdx(cx, cy)];
      if (e?.type === 'hub') { title = '枢纽'; body = '把目标形状送到这里。四面都能接收，别的形状也会收下，但不计入目标。'; }
      else if (e?.type === 'belt') { title = '传送带'; body = e.items.length ? `正在运送：<b>${describeShape2(e.items[0].item)}</b>` : '空的。'; }
      else if (e) { title = DEFS[e.type].name; body = `${DEFS[e.type].desc}<br><span class="move-hint">按住拖动可以挪到别处，拖动时按 <kbd>R</kbd> 旋转（手机：长按后拖动）</span>`; }
      else if (res) {
        const im = await img(res);
        title = `<img src="${im}" alt="">${res[0] === '#' ? '颜料矿' : '形状矿'}`;
        body = `产出：<b>${describeShape2(res)}</b>。放一个采集器上去。`;
      }
    }
    box.hidden = !title;
    if (title) { $('infoTitle').innerHTML = title; $('infoBody').innerHTML = body; }
    let demoType: Building | null = null;
    if (title && tool && tool !== 'delete' && tool !== 'select' && tool !== 'paste') demoType = tool;
    else if (title && !tool && cx !== undefined && cy !== undefined) {
      const e = entityAt(f, cx, cy);
      if (e && e.type !== 'hub' && e.type !== 'belt') demoType = e.type;
    }
    updateDemo(demoType);
  }

  // ---------- live demo in the info panel ----------
  let demo: Demo | null = null;
  let demoType: Building | null = null, demoIdx = 0;
  let demoOff = false;
  try { demoOff = localStorage.getItem('shapeline:demo') === 'off'; } catch { /* ignore */ }
  function updateDemo(type: Building | null) {
    const scenes = type ? DEMOS[type] : undefined;
    $('demoWrap').hidden = !scenes;
    if (!scenes) { if (demoType) { demoType = null; demo?.show(null); } return; }
    const sameScenes = demoType && DEMOS[demoType] === scenes;
    demoType = type;
    if (sameScenes) return;
    demoIdx = 0;
    renderDemo();
  }
  function renderDemo() {
    const scenes = demoType ? DEMOS[demoType] ?? [] : [];
    $('demoTabs').innerHTML = scenes.length > 1
      ? scenes.map((sc, i) => `<button class="demo-tab${i === demoIdx ? ' on' : ''}" data-demo="${i}">${sc.label}</button>`).join('')
      : '<span class="demo-label">实际运行演示</span>';
    $('demoToggle').textContent = demoOff ? '显示演示' : '隐藏演示';
    $('infoDemo').hidden = demoOff;
    if (demoOff) { demo?.show(null); return; }
    demo ??= new Demo($('infoDemo'), r);
    demo.show(scenes[demoIdx] ?? null);
  }
  $('demoTabs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-demo]');
    if (!b) return;
    demoIdx = Number(b.dataset.demo);
    renderDemo();
  });
  $('demoToggle').addEventListener('click', () => {
    demoOff = !demoOff;
    try { localStorage.setItem('shapeline:demo', demoOff ? 'off' : 'on'); } catch { /* ignore */ }
    renderDemo();
  });
  const describeShape2 = (it: string) => it[0] === '#'
    ? ({ r: '红色颜料', g: '绿色颜料', b: '蓝色颜料', y: '黄色颜料', p: '紫色颜料', c: '青色颜料', w: '白色颜料' } as Record<string, string>)[it[1]] ?? '颜料'
    : describeShape(it);

  // ---------- level-up ----------
  function onLevelUp(done: typeof LEVELS[number]) {
    const idx = f.level - 1;
    $('lvEyebrow').textContent = idx < LEVELS.length ? `第 ${idx + 1} 关完成` : '本轮完成';
    const body = $('lvBody');
    body.innerHTML = '';
    const shown = done.unlock.filter((u) => u !== 'tunnelOut');
    if (shown.length) {
      $('lvTitle').textContent = '解锁：' + shown.map((u) => toolName(u)).join('、');
      shown.forEach((u) => {
        const d = DEFS[u];
        const g = groupOf(u);
        const where = g && g.variants[0] !== u ? `（在 ${toolName(g.variants[0])} 上按 T 切换）` : g ? `（快捷键 ${g.key}）` : '';
        const el = document.createElement('div');
        el.className = 'lv-item';
        el.innerHTML = `${ICONS[u]}<div><b>${toolName(u)}${where}</b><span>${d.desc}</span></div>`;
        body.appendChild(el);
      });
    } else if (f.level === LEVELS.length) {
      $('lvTitle').textContent = '进入自由模式';
      body.innerHTML = '<div class="lv-item"><div><span>之后的目标会随机生成，数量越来越多。试着把产线做大、做整齐。</span></div></div>';
    } else {
      $('lvTitle').textContent = '下一个目标';
      body.innerHTML = `<div class="lv-item"><div><span>${describeShape(f.goal.goal)}</span></div></div>`;
    }
    $('levelModal').hidden = false;
    buildToolbar();
    refreshGoal();
    save();
  }
  $('lvOk').addEventListener('click', () => { $('levelModal').hidden = true; });

  // ---------- save (local + cloud) ----------
  let player = getPlayer();
  let cloudState: 'checking' | 'synced' | 'pending' | 'offline' | 'error' = 'checking';
  let lastJson = '';      // last snapshot written locally
  let uploadedJson = '';  // last snapshot the cloud accepted
  const setCloud = (s: typeof cloudState) => {
    cloudState = s;
    const chip = $('btnCloud');
    chip.dataset.state = s;
    $('cloudLabel').textContent = { checking: '云存档…', synced: '已同步', pending: '待同步', offline: '仅本机', error: '同步出错' }[s];
    $('cloudStatus').textContent = {
      checking: '正在连接云存档…',
      synced: '进度已经保存在云端。换台设备时，在那边输入下面的同步码就能接着玩。',
      pending: '有新进度还没上传，几秒后会自动同步。',
      offline: '现在连不上云存档（例如在预览页里打开），进度只保存在这台设备的浏览器里。',
      error: '云存档同步失败，进度仍然保存在本机，稍后会重试。',
    }[s];
  };

  function save() {
    const data = toSave(f);
    const json = JSON.stringify(data);
    if (json !== lastJson) { localSavedAt = Date.now(); lastJson = json; }
    const ok = storageSet(SAVE_KEY, JSON.stringify({ savedAt: localSavedAt, data }));
    if (cloudState !== 'offline' && cloudState !== 'checking' && json !== uploadedJson) setCloud('pending');
    return ok;
  }

  let inactive = false;
  const showInactive = devicePrompt(async (p) => {
    player = p; setPlayer(p); inactive = false;
    // newest save wins, as on any other sync: progress made on either device is not discarded
    await syncFromCloud();
  });
  function pauseDevice(p = player) { inactive = true; setCloud('error'); showInactive(p); }
  let uploading = false;
  async function upload(keepalive = false) {
    if (inactive || cloudState === 'offline' || cloudState === 'checking' || uploading) return;
    save();
    if (lastJson === uploadedJson) { setCloud('synced'); return; }
    uploading = true;
    const snapshot = lastJson;
    const ok = await cloudSave(player, JSON.parse(snapshot), localSavedAt, keepalive);
    uploading = false;
    if (ok === 'device_inactive') { pauseDevice(); return; }
    if (ok) { uploadedJson = snapshot; setCloud(lastJson === uploadedJson ? 'synced' : 'pending'); }
    else setCloud('error');
  }

  /** Compare with the cloud on start: the newer save wins. */
  async function syncFromCloud(force = false) {
    setCloud('checking');
    const res = await cloudLoad(player);
    if (!res.ok && res.inactive) { pauseDevice(); return; }
    if (!res.ok) { setCloud(res.offline ? 'offline' : 'error'); if (!res.offline) toast(res.error, true); return; }
    const remote = res.save;
    if (remote && (force || remote.savedAt > localSavedAt + 1000)) {
      try {
        start(fromSave(remote.data as SaveData));
        localSavedAt = remote.savedAt;
        lastJson = uploadedJson = JSON.stringify(toSave(f));
        storageSet(SAVE_KEY, JSON.stringify({ savedAt: localSavedAt, data: remote.data }));
        setTool(null);
        toast(`已载入云端存档（${f.level >= LEVELS.length ? '自由模式' : `第 ${f.level + 1} 关`}）`);
      } catch { toast('云端存档读不了，继续用本机进度', true); }
      setCloud('synced');
      return;
    }
    if (force && !remote) toast('这个同步码还没有云端存档，将把当前进度上传上去');
    setCloud('pending');
    await upload();
  }

  $('btnSave').addEventListener('click', async () => {
    const ok = save();
    if (!ok) { toast('保存失败：浏览器禁止了本地存储', true); return; }
    if (cloudState === 'offline') { toast('已保存到本机浏览器'); return; }
    await upload();
    toast(cloudState === 'synced' ? '已保存，并同步到云端' : '已保存到本机，云端同步失败，稍后重试', cloudState !== 'synced');
  });
  $('btnReset').addEventListener('click', () => { $('resetModal').hidden = false; });
  $('resetCancel').addEventListener('click', () => { $('resetModal').hidden = true; });
  $('resetOk').addEventListener('click', () => {
    $('resetModal').hidden = true;
    storageDel(SAVE_KEY);
    seenTools.clear(); TOOL_ORDER.slice(0, 2).forEach((t) => seenTools.add(t));
    start(newFactory()); setTool(null); save(); upload();
  });
  $('btnHelp').addEventListener('click', () => { $('help').hidden = false; });
  $('helpClose').addEventListener('click', () => { $('help').hidden = true; storageSet(HELP_KEY, '1'); });
  if (!storageGet(HELP_KEY)) $('help').hidden = false;

  if (location.pathname.startsWith('/shapeline')) $('btnHome').hidden = false;

  // Cloud panel
  $('btnCloud').addEventListener('click', () => {
    $<HTMLInputElement>('syncCode').value = syncCode(player);
    $<HTMLInputElement>('syncInput').value = '';
    $('syncError').hidden = true;
    $('cloudModal').hidden = false;
  });
  $('cloudClose').addEventListener('click', () => { $('cloudModal').hidden = true; });
  $('copyCode').addEventListener('click', async () => {
    const input = $<HTMLInputElement>('syncCode');
    try { await navigator.clipboard.writeText(input.value); toast('同步码已复制'); }
    catch { input.select(); toast('已选中同步码，请手动复制'); }
  });
  $('useCode').addEventListener('click', async () => {
    const p = playerFromCode($<HTMLInputElement>('syncInput').value);
    const err = $('syncError');
    if (!p) { err.textContent = '同步码应该是 80 位字母和数字（可以带短横线），请检查后再试。'; err.hidden = false; return; }
    if (p.id === player.id && p.secret === player.secret) { err.textContent = '这就是本机正在用的同步码。'; err.hidden = false; return; }
    const res = await cloudLoad(p);
    if (!res.ok && res.inactive) { pauseDevice(p); return; }
    if (!res.ok) { err.textContent = res.offline ? '现在连不上云存档，请稍后再试。' : res.error; err.hidden = false; return; }
    player = p; setPlayer(p);
    $('cloudModal').hidden = true;
    uploadedJson = '';
    await syncFromCloud(true);
  });

  setInterval(save, 10000);
  setInterval(() => { void upload(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); void upload(true); } });
  window.addEventListener('pagehide', () => { save(); void upload(true); });
  setCloud('checking');
  lastJson = JSON.stringify(toSave(f));
  void syncFromCloud();

  // ---------- input ----------
  const canvas = r.app.canvas as HTMLCanvasElement;
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: 'none' | 'pan' | 'belt' | 'build' | 'delete' | 'pinch' | 'select' | 'move' = 'none';

  // ---------- moving a placed machine ----------
  // Grab a machine with an empty hand and drag it somewhere else; R rotates it while held. It is lifted off the
  // map during the drag, and dropped back where it was if the new spot is blocked.
  let moving: { e: Entity; grab: number; rot: number } | null = null;
  const movable = (e: Entity | null): e is Entity => !!e && e.type !== 'hub' && e.type !== 'belt';
  const moveAnchor = (c: [number, number], rr: number, grab: number): [number, number] => {
    const d = (rr + 1) & 3;
    return [c[0] - DX[d] * grab, c[1] - DY[d] * grab];
  };
  function startMove(e: Entity, c: [number, number]) {
    beginEdit();
    const grab = Math.max(0, e.cells.findIndex(([x, y]) => x === c[0] && y === c[1]));
    remove(f, e.x, e.y);
    moving = { e, grab, rot: e.rot };
    mode = 'move';
    dirty = true;
    canvas.style.cursor = 'grabbing';
    previewMove(c);
  }
  function previewMove(c: [number, number]) {
    if (!moving) return;
    const [ax, ay] = moveAnchor(c, moving.rot, moving.grab);
    r.previewBuilding(moving.e.type as Building, ax, ay, moving.rot);
  }
  function dropMove(c: [number, number] | null) {
    if (!moving) return;
    const { e, grab, rot: rr } = moving;
    moving = null;
    canvas.style.cursor = '';
    let target: [number, number, number] = [e.x, e.y, e.rot];
    if (c) {
      const [ax, ay] = moveAnchor(c, rr, grab);
      const chk = canPlace(f, e.type as Building, ax, ay, rr);
      if (chk.ok) target = [ax, ay, rr];
      else if (ax !== e.x || ay !== e.y || rr !== e.rot) toast(`${chk.reason || '这里放不下'}，已放回原处`, true);
    }
    const n = place(f, e.type as Building, ...target);
    if (n) {
      // keep whatever the machine was holding or working on
      n.inBuf = e.inBuf; n.outBuf = e.outBuf; n.pending = e.pending; n.progress = e.progress; n.items = e.items; n.toggle = e.toggle;
    }
    dirty = true;
    endEdit();
  }
  let last: [number, number] = [0, 0];
  let delStart: [number, number] = [0, 0];
  let hover: [number, number] = [-1, -1];
  let pinch = { d: 0, mx: 0, my: 0 };
  let dirty = false;

  // ----- undo / redo: whole-layout snapshots taken around each edit -----
  const layout = () => JSON.stringify(toSave(f).ents);
  const undoStack: string[] = [];
  const redoStack: string[] = [];
  let before: string | null = null;
  function beginEdit() { before = layout(); }
  function endEdit() {
    if (before === null) return;
    if (layout() !== before) { undoStack.push(before); if (undoStack.length > 60) undoStack.shift(); redoStack.length = 0; }
    before = null;
  }
  function restoreLayout(json: string) {
    for (const e of [...f.entities.values()]) if (e.type !== 'hub') remove(f, e.x, e.y);
    for (const [t, x, y, rr] of JSON.parse(json) as BlueprintPart[]) place(f, t, x, y, rr);
    dirty = true;
  }
  function undo() {
    const s = undoStack.pop();
    if (!s) { toast('没有可以撤销的操作'); return; }
    redoStack.push(layout()); restoreLayout(s); toast('已撤销');
  }
  function redo() {
    const s = redoStack.pop();
    if (!s) return;
    undoStack.push(layout()); restoreLayout(s); toast('已重做');
  }

  const local = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const cellOf = (p: { x: number; y: number }) => r.screenToCell(p.x, p.y);
  const rectCells = (a: [number, number], b: [number, number]) => {
    const out: [number, number][] = [];
    for (let y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++)
      for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) if (inMap(x, y)) out.push([x, y]);
    return out;
  };

  /** A tunnel dropped onto a belt takes the belt's direction, so it never cuts the line by facing sideways. */
  const toolRot = (t: Building, x: number, y: number, d: number) => {
    if (t !== 'tunnelIn') return d;
    const e = entityAt(f, x, y);
    return e && e.type === 'belt' ? e.rot : d;
  };
  /** The tunnel tool decides by itself whether this spot becomes an entrance or an exit. */
  const resolve = (t: Building, x: number, y: number, d: number): Building => (t === 'tunnelIn' ? tunnelKind(f, x, y, d) : t);

  function tryPlace(t0: Building, x: number, y: number, d0: number, quiet = false) {
    const d = quiet ? d0 : toolRot(t0, x, y, d0);
    const t = resolve(t0, x, y, d);
    const chk = canPlace(f, t, x, y, d);
    if (!chk.ok) { if (!quiet && chk.reason) toast(chk.reason, true); return false; }
    const e = place(f, t, x, y, d);
    dirty = true;
    if (!quiet && e && t === 'tunnelIn') toast('隧道入口已放下：沿箭头方向往前 1–5 格再放一次，就是出口');
    if (!quiet && e && t === 'tunnelOut') { const pr = [...f.entities.values()].find((q) => q.type === 'tunnelIn' && tunnelExit(f, q)?.exit === e); if (pr) toast(`隧道接通了，地下走 ${tunnelExit(f, pr)!.dist} 格`); }
    return true;
  }

  function pasteAt(x: number, y: number) {
    beginEdit();
    let ok = 0;
    for (const [t, dx, dy, rr] of clipboard) if (tryPlace(t, x + dx, y + dy, rr, true)) ok++;
    endEdit();
    toast(ok === clipboard.length ? `放下了 ${ok} 个建筑` : `放下了 ${ok} 个，${clipboard.length - ok} 个位置被占用`, ok < clipboard.length);
  }

  function refreshPreview() {
    const [x, y] = hover;
    if (mode === 'delete' || mode === 'select') return;
    if (tool === 'paste') r.previewBlueprint(clipboard, x, y);
    else if (tool === 'select') { if (selection) r.previewSelection(...selection); else r.hoverCell(x, y); }
    else if (tool && tool !== 'delete') { const d = toolRot(tool, x, y, rot); r.previewBuilding(resolve(tool, x, y, d), x, y, d); }
    else if (tool === 'delete') r.previewDelete(entityAt(f, x, y)?.cells ?? (inMap(x, y) ? [[x, y]] : []));
    else r.hoverCell(x, y);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      endEdit();
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      mode = 'pinch';
      return;
    }
    const c = cellOf(p);
    if (e.button === 0 && (tool === 'select' || e.ctrlKey || e.metaKey)) {
      if (tool !== 'select') setTool('select');
      mode = 'select'; delStart = c; selection = [c[0], c[1], c[0], c[1]]; r.previewSelection(...selection);
      return;
    }
    if (e.button === 0 && tool === 'paste') { pasteAt(c[0], c[1]); return; }
    if (e.button === 0 && tool === null && e.pointerType === 'mouse' && movable(entityAt(f, c[0], c[1]))) {
      startMove(entityAt(f, c[0], c[1])!, c);
      return;
    }
    if (e.button === 1 || (e.button === 0 && tool === null)) {
      mode = 'pan';
      if (e.pointerType !== 'mouse') {
        pressStart = p;
        clearTimeout(pressTimer);
        pressTimer = window.setTimeout(() => {
          hover = c; refreshPreview(); showInfo(c[0], c[1]);
          // touch: long-press a machine, then keep dragging to move it
          const m = entityAt(f, c[0], c[1]);
          if (mode === 'pan' && movable(m)) { startMove(m, c); navigator.vibrate?.(15); }
        }, 450);
      }
      return;
    }
    if (e.button === 2 || tool === 'delete') { mode = 'delete'; delStart = c; r.previewDelete(rectCells(c, c)); return; }
    beginEdit();
    if (tool === 'belt') {
      mode = 'belt'; last = c;
      tryPlace('belt', c[0], c[1], rot, true);
    } else if (tool && tool !== 'select' && tool !== 'paste') {
      mode = 'build'; last = c;
      tryPlace(tool, c[0], c[1], rot);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    const prev = pointers.get(e.pointerId);
    if (prev) pointers.set(e.pointerId, p);
    if (mode === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      r.pan(mx - pinch.mx, my - pinch.my);
      if (pinch.d > 0) r.zoomAt(mx, my, d / pinch.d);
      pinch = { d, mx, my };
      return;
    }
    if (mode === 'pan' && prev) {
      if (Math.hypot(p.x - pressStart.x, p.y - pressStart.y) > 8) clearTimeout(pressTimer);
      r.pan(p.x - prev.x, p.y - prev.y); return;
    }
    const c = cellOf(p);
    if (mode === 'move') { hover = c; previewMove(c); return; }
    if (mode === 'belt') {
      // Walk cell by cell toward the pointer, turning belts to follow the path.
      while (last[0] !== c[0] || last[1] !== c[1]) {
        const dx = c[0] - last[0], dy = c[1] - last[1];
        const d = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
        const prevE = entityAt(f, last[0], last[1]);
        if (prevE?.type === 'belt') { prevE.rot = d; dirty = true; }
        last = [last[0] + DX[d], last[1] + DY[d]];
        rot = d; updateRotBtn();
        if (inMap(last[0], last[1])) tryPlace('belt', last[0], last[1], d, true);
      }
      return;
    }
    if (mode === 'build') {
      if (c[0] !== last[0] || c[1] !== last[1]) { last = c; if (tool && tool !== 'delete' && tool !== 'select' && tool !== 'paste') tryPlace(tool, c[0], c[1], rot, true); }
      if (tool && tool !== 'delete' && tool !== 'select' && tool !== 'paste') r.previewBuilding(resolve(tool, c[0], c[1], rot), c[0], c[1], rot);
      return;
    }
    if (mode === 'delete') { r.previewDelete(rectCells(delStart, c)); return; }
    if (mode === 'select') { selection = [delStart[0], delStart[1], c[0], c[1]]; r.previewSelection(...selection); return; }
    if (c[0] !== hover[0] || c[1] !== hover[1]) {
      hover = c;
      refreshPreview();
      if (!tool) showInfo(c[0], c[1]);
      canvas.style.cursor = !tool && e.pointerType === 'mouse' && movable(entityAt(f, c[0], c[1])) ? 'grab' : '';
    }
  });

  let pressTimer = 0;
  let pressStart = { x: 0, y: 0 };
  function endPointer(e: PointerEvent) {
    clearTimeout(pressTimer);
    pointers.delete(e.pointerId);
    if (mode === 'pinch') { if (pointers.size === 0) mode = 'none'; return; }
    if (mode === 'move') {
      dropMove(e.type === 'pointercancel' ? null : cellOf(local(e)));
      mode = 'none';
      refreshPreview();
      return;
    }
    if (mode === 'delete') {
      const c = cellOf(local(e));
      beginEdit();
      let n = 0;
      for (const [x, y] of rectCells(delStart, c)) if (remove(f, x, y)) n++;
      if (n) dirty = true;
      endEdit();
    }
    if (mode === 'select') showInfo();
    endEdit();
    mode = 'none';
    refreshPreview();
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => { if (mode === 'none') { hover = [-1, -1]; r.clearOverlay(); } });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const b = canvas.getBoundingClientRect();
    r.zoomAt(e.clientX - b.left, e.clientY - b.top, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  function copySelection(cut: boolean, quiet = false) {
    if (!selection) { toast('先用框选（B）选中一片区域'); return; }
    const parts = copyArea(f, ...selection);
    if (!parts.length) { toast('框里没有建筑'); return; }
    clipboard = parts;
    if (cut) deleteSelection(true);
    buildToolbar();
    if (!quiet) toast(`${cut ? '已剪切' : '已复制'} ${parts.length} 个建筑，Ctrl+V 粘贴`);
  }
  function deleteSelection(quiet = false) {
    if (!selection) return;
    beginEdit();
    const ids = new Set(copyArea(f, ...selection).map(([, dx, dy]) => `${dx},${dy}`));
    const [x0, y0] = [Math.min(selection[0], selection[2]), Math.min(selection[1], selection[3])];
    let n = 0;
    for (const e of [...f.entities.values()]) if (e.type !== 'hub' && ids.has(`${e.x - x0},${e.y - y0}`) && remove(f, e.x, e.y)) n++;
    endEdit();
    dirty = true;
    if (!quiet) toast(`删除了 ${n} 个建筑`);
    selection = null; refreshPreview(); showInfo();
  }

  $('info').addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-sel]');
    if (!b) return;
    if (b.dataset.sel === 'copy') copySelection(false);
    else if (b.dataset.sel === 'cut') copySelection(true);
    else if (b.dataset.sel === 'move') { copySelection(true, true); if (clipboard.length) { setTool('paste'); toast('拿起来了：点击放下，R 旋转，Ctrl+Z 可以撤销'); } }
    else deleteSelection();
  });

  const held = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'c') { e.preventDefault(); copySelection(false); return; }
    if (mod && k === 'x') { e.preventDefault(); copySelection(true); return; }
    if (mod && k === 'v') { e.preventDefault(); if (clipboard.length) setTool('paste'); else toast('还没有复制任何建筑'); return; }
    if (mod) return;
    const g = GROUPS.find((gg) => gg.key === k);
    if (g) { selectGroup(g); return; }
    if (k === 'r' && moving) { moving.rot = (moving.rot + (e.shiftKey ? 3 : 1)) & 3; previewMove(hover); return; }
    if (k === 'escape' && moving) { dropMove(null); mode = 'none'; refreshPreview(); return; }
    if (k === 'r') {
      if (tool === 'paste') { clipboard = rotateBlueprint(clipboard); refreshPreview(); return; }
      rot = (rot + (e.shiftKey ? 3 : 1)) & 3; updateRotBtn(); refreshPreview(); showInfo();
    }
    else if (k === 't') cycleVariant();
    else if (k === 'b') setTool(tool === 'select' ? null : 'select');
    else if (k === 'x') setTool(tool === 'delete' ? null : 'delete');
    else if (k === 'delete' || k === 'backspace') { if (selection) deleteSelection(); }
    else if (k === 'u') openUpgrades();
    else if (k === 'escape') { setTool(null); ['help', 'levelModal', 'resetModal', 'cloudModal', 'upgradeModal'].forEach((id) => { $(id).hidden = true; }); }
    else held.add(k);
  });
  window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  // ---------- upgrades ----------
  const fmt = (n: number) => (n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(n));
  async function renderUpgrades() {
    const list = $('upgradeList');
    const rows = await Promise.all(UPGRADE_CLASSES.map(async (cls) => {
      const tier = f.upg[cls];
      const cost = upgradeCost(cls, tier);
      const info = UPGRADE_INFO[cls];
      const have = cost ? f.stock.get(cost.shape) ?? 0 : 0;
      const costHtml = cost
        ? `<img src="${await img(cost.shape)}" alt=""><span class="${have >= cost.amount ? 'ok' : ''}">${fmt(have)} / ${fmt(cost.amount)}</span>`
        : '<span class="ok">已满级</span>';
      return `<div class="upg-row">
        <div class="upg-name"><b>${info.name}</b><span>${info.desc}</span></div>
        <div class="upg-tier">等级 ${tier}${tier >= MAX_TIER ? '' : ` → ${tier + 1}`}<small>速度 ×${speedMult(tier).toFixed(1)}</small></div>
        <div class="upg-cost">${costHtml}</div>
        <button class="primary" data-upg="${cls}" ${cost && have >= cost.amount ? '' : 'disabled'}>升级</button>
      </div>`;
    }));
    // Only touch the DOM when something changed, so buttons aren't swapped out under the pointer.
    const html = rows.join('');
    if (list.dataset.html !== html) { list.innerHTML = html; list.dataset.html = html; }
  }
  $('upgradeList').addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-upg]');
    if (!b || b.disabled) return;
    const cls = b.dataset.upg as SpeedClass;
    if (buyUpgrade(f, cls)) { toast(`${UPGRADE_INFO[cls].name}升到 ${f.upg[cls]} 级`); save(); renderUpgrades(); updateUpgradeBadge(); }
  });
  function openUpgrades() { $('upgradeModal').hidden = false; renderUpgrades(); }
  function updateUpgradeBadge() { $('btnUpgrade').classList.toggle('ready', UPGRADE_CLASSES.some((c) => canUpgrade(f, c))); }
  $('btnUpgrade').addEventListener('click', openUpgrades);
  $('upgradeClose').addEventListener('click', () => { $('upgradeModal').hidden = true; });
  setInterval(() => { updateUpgradeBadge(); if (!$('upgradeModal').hidden) renderUpgrades(); }, 1000);

  // ---------- loop ----------
  let acc = 0;
  r.app.ticker.add((t) => {
    const v = 0.7 * t.deltaMS;
    let dx = 0, dy = 0;
    if (held.has('a') || held.has('arrowleft')) dx += v;
    if (held.has('d') || held.has('arrowright')) dx -= v;
    if (held.has('w') || held.has('arrowup')) dy += v;
    if (held.has('s') || held.has('arrowdown')) dy -= v;
    if (dx || dy) r.pan(dx, dy);

    acc += Math.min(t.deltaMS / 1000, 0.25);
    let n = 0;
    while (acc >= STEP && n < 8) { step(f, STEP); acc -= STEP; n++; }
    if (n === 8) acc = 0;
    if (dirty) { r.redrawStatic(); dirty = false; }
    r.drawItems();
    updateCount();
    if (f.events.levelUp) { const done = f.events.levelUp; f.events.levelUp = undefined; onLevelUp(done); }
  });

  start(f);
  setTool(null);
  (window as unknown as { shapeline: unknown }).shapeline = {
    get f() { return f; }, r, setTool,
    // test hooks
    place: (t: Building, x: number, y: number, d: number) => { const e = place(f, t, x, y, d); dirty = true; return !!e; },
  };
}

boot();
