import './style.css';
import { Renderer } from './render/renderer';
import {
  Factory, BType, DEFS, DX, DY, MAP, LEVELS, newFactory, place, remove, canPlace, step, entityAt, cellIdx, inMap,
  toSave, fromSave, SaveData,
} from './sim/factory';
import { describeShape } from './sim/shape';
import { getPlayer, setPlayer, syncCode, playerFromCode, cloudLoad, cloudSave } from './cloud';

const SAVE_KEY = 'shapeline:save:v1';
const HELP_KEY = 'shapeline:helpSeen';
const STEP = 1 / 60;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Tool = Exclude<BType, 'hub'> | 'delete' | null;
const TOOL_ORDER: Exclude<BType, 'hub'>[] = ['belt', 'extractor', 'cutter', 'rotator', 'stacker', 'painter', 'trash'];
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
};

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

  function buildToolbar() {
    const bar = $('toolbar');
    bar.innerHTML = '';
    TOOL_ORDER.forEach((t, i) => {
      if (!f.unlocked.has(t)) return;
      const b = document.createElement('button');
      b.className = 'tool' + (seenTools.has(t) ? '' : ' new');
      b.dataset.tool = t;
      b.title = `${DEFS[t].name}（${i + 1}）：${DEFS[t].desc}`;
      b.innerHTML = `<kbd>${i + 1}</kbd>${ICONS[t]}<span>${DEFS[t].name}</span>`;
      b.addEventListener('click', () => { setTool(tool === t ? null : t); b.classList.remove('new'); seenTools.add(t); });
      bar.appendChild(b);
    });
    const sep = document.createElement('div'); sep.className = 'sep'; bar.appendChild(sep);
    const rb = document.createElement('button');
    rb.className = 'tool'; rb.id = 'rotBtn'; rb.title = '旋转方向（R）';
    bar.appendChild(rb);
    rb.addEventListener('click', () => { rot = (rot + 1) & 3; updateRotBtn(); refreshPreview(); });
    updateRotBtn();
    const db = document.createElement('button');
    db.className = 'tool'; db.dataset.tool = 'delete'; db.title = '拆除（X），也可以直接右键';
    db.innerHTML = `<kbd>X</kbd>${ICONS.delete}<span>拆除</span>`;
    db.addEventListener('click', () => setTool(tool === 'delete' ? null : 'delete'));
    bar.appendChild(db);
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
    markTool();
    refreshPreview();
    showInfo();
  }

  // ---------- info panel ----------
  async function showInfo(cx?: number, cy?: number) {
    const box = $('info');
    let title = '', body = '';
    if (tool && tool !== 'delete') {
      title = DEFS[tool].name;
      body = `${DEFS[tool].desc}<br>方向：朝${DIR_NAME[rot]}（按 R 旋转）`;
    } else if (tool === 'delete') {
      title = '拆除'; body = '点击或拖动框选来拆除。枢纽不能拆。';
    } else if (cx !== undefined && cy !== undefined && inMap(cx, cy)) {
      const e = entityAt(f, cx, cy);
      const res = f.resources[cellIdx(cx, cy)];
      if (e?.type === 'hub') { title = '枢纽'; body = '把目标形状送到这里。四面都能接收，别的形状也会收下，但不计入目标。'; }
      else if (e?.type === 'belt') { title = '传送带'; body = e.items.length ? `正在运送：<b>${describeShape2(e.items[0].item)}</b>` : '空的。'; }
      else if (e) { title = DEFS[e.type].name; body = DEFS[e.type].desc; }
      else if (res) {
        const im = await img(res);
        title = `<img src="${im}" alt="">${res[0] === '#' ? '颜料矿' : '形状矿'}`;
        body = `产出：<b>${describeShape2(res)}</b>。放一个采集器上去。`;
      }
    }
    box.hidden = !title;
    if (title) { $('infoTitle').innerHTML = title; $('infoBody').innerHTML = body; }
  }
  const describeShape2 = (it: string) => it[0] === '#' ? ({ r: '红色颜料', g: '绿色颜料', b: '蓝色颜料' } as Record<string, string>)[it[1]] ?? '颜料' : describeShape(it);

  // ---------- level-up ----------
  function onLevelUp(done: typeof LEVELS[number]) {
    const idx = f.level - 1;
    $('lvEyebrow').textContent = idx < LEVELS.length ? `第 ${idx + 1} 关完成` : '本轮完成';
    const body = $('lvBody');
    body.innerHTML = '';
    if (done.unlock.length) {
      $('lvTitle').textContent = '解锁：' + done.unlock.map((u) => DEFS[u as Exclude<BType, 'hub'>].name).join('、');
      done.unlock.forEach((u) => {
        const d = DEFS[u as Exclude<BType, 'hub'>];
        const el = document.createElement('div');
        el.className = 'lv-item';
        el.innerHTML = `${ICONS[u]}<div><b>${d.name}</b><span>${d.desc}</span></div>`;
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

  let uploading = false;
  async function upload(keepalive = false) {
    if (cloudState === 'offline' || cloudState === 'checking' || uploading) return;
    save();
    if (lastJson === uploadedJson) { setCloud('synced'); return; }
    uploading = true;
    const snapshot = lastJson;
    const ok = await cloudSave(player, JSON.parse(snapshot), localSavedAt, keepalive);
    uploading = false;
    if (ok) { uploadedJson = snapshot; setCloud(lastJson === uploadedJson ? 'synced' : 'pending'); }
    else setCloud('error');
  }

  /** Compare with the cloud on start: the newer save wins. */
  async function syncFromCloud(force = false) {
    setCloud('checking');
    const res = await cloudLoad(player);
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
    if (p.id === player.id) { err.textContent = '这就是本机正在用的同步码。'; err.hidden = false; return; }
    const res = await cloudLoad(p);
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
  let mode: 'none' | 'pan' | 'belt' | 'build' | 'delete' | 'pinch' = 'none';
  let last: [number, number] = [0, 0];
  let delStart: [number, number] = [0, 0];
  let hover: [number, number] = [-1, -1];
  let pinch = { d: 0, mx: 0, my: 0 };
  let dirty = false;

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

  function tryPlace(t: Exclude<BType, 'hub'>, x: number, y: number, d: number, quiet = false) {
    const chk = canPlace(f, t, x, y, d);
    if (!chk.ok) { if (!quiet && chk.reason) toast(chk.reason, true); return false; }
    place(f, t, x, y, d);
    dirty = true;
    return true;
  }

  function refreshPreview() {
    const [x, y] = hover;
    if (mode === 'delete') return;
    if (tool && tool !== 'delete') r.previewBuilding(tool, x, y, rot);
    else if (tool === 'delete') r.previewDelete(entityAt(f, x, y)?.cells ?? (inMap(x, y) ? [[x, y]] : []));
    else r.hoverCell(x, y);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      mode = 'pinch';
      return;
    }
    const c = cellOf(p);
    if (e.button === 1 || (e.button === 0 && tool === null)) { mode = 'pan'; return; }
    if (e.button === 2 || tool === 'delete') { mode = 'delete'; delStart = c; r.previewDelete(rectCells(c, c)); return; }
    if (tool === 'belt') {
      mode = 'belt'; last = c;
      tryPlace('belt', c[0], c[1], rot, true);
    } else if (tool) {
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
    if (mode === 'pan' && prev) { r.pan(p.x - prev.x, p.y - prev.y); return; }
    const c = cellOf(p);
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
      if (c[0] !== last[0] || c[1] !== last[1]) { last = c; if (tool && tool !== 'delete') tryPlace(tool, c[0], c[1], rot, true); }
      r.previewBuilding(tool as Exclude<BType, 'hub'>, c[0], c[1], rot);
      return;
    }
    if (mode === 'delete') { r.previewDelete(rectCells(delStart, c)); return; }
    if (c[0] !== hover[0] || c[1] !== hover[1]) {
      hover = c;
      refreshPreview();
      if (!tool) showInfo(c[0], c[1]);
    }
  });

  function endPointer(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (mode === 'pinch') { if (pointers.size === 0) mode = 'none'; return; }
    if (mode === 'delete') {
      const c = cellOf(local(e));
      let n = 0;
      for (const [x, y] of rectCells(delStart, c)) if (remove(f, x, y)) n++;
      if (n) dirty = true;
    }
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

  const held = new Set<string>();
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '7') {
      const t = TOOL_ORDER[Number(k) - 1];
      if (f.unlocked.has(t)) setTool(tool === t ? null : t);
    } else if (k === 'r') { rot = (rot + (e.shiftKey ? 3 : 1)) & 3; updateRotBtn(); refreshPreview(); showInfo(); }
    else if (k === 'x') setTool(tool === 'delete' ? null : 'delete');
    else if (k === 'escape') { setTool(null); ['help', 'levelModal', 'resetModal'].forEach((id) => { $(id).hidden = true; }); }
    else held.add(k);
  });
  window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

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
  (window as unknown as { shapeline: unknown }).shapeline = { get f() { return f; }, r, setTool };
}

boot();
