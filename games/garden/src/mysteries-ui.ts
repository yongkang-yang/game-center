import type { Action, Garden } from './sim';
import { BOTTLE_TEXT_MAX, type QuestInstance, type QuestVerb, type MysteryGrant, type MysteryItem } from './mysteries';
import type { IslandPoint } from './islands';
import { COTTAGE_AT } from './layout';

/** The restored treasure map: the island seen from above, with its landmarks and a red X. */
function islandMap(MAP_X: IslandPoint) {
  const sx = (x: number) => 110 + x * 11.5, sy = (z: number) => 86 + z * 11.5;
  const c = COTTAGE_AT, rot = (-c.rot * 180) / Math.PI;
  const tree = (x: number, z: number, r: number) => `<circle cx="${sx(x)}" cy="${sy(z)}" r="${r}" fill="#7d9a52" stroke="#5d6f3a" stroke-width="1.2"/><circle cx="${sx(x) - r * .3}" cy="${sy(z) - r * .3}" r="${r * .45}" fill="#93ad62"/>`;
  return `<svg class="island-map" viewBox="0 0 220 172" role="img" aria-label="拼合的旧地图：图上的红色叉号">
    <defs><filter id="rough"><feTurbulence baseFrequency=".04" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter></defs>
    <rect x="3" y="3" width="214" height="166" rx="10" fill="#f1dfb7" stroke="#b58b55" stroke-width="2" filter="url(#rough)"/>
    <ellipse cx="${sx(0)}" cy="${sy(0)}" rx="${8.2 * 11.5}" ry="${7 * 11.5}" fill="#cfe0a6" stroke="#8b6b3f" stroke-width="1.6" stroke-dasharray="5 3"/>
    <rect x="${sx(-3.12)}" y="${sy(-2.42)}" width="${6.24 * 11.5}" height="${6.24 * 11.5}" fill="#c9a476" stroke="#8b6b3f" stroke-width="1"/>
    <path d="M${sx(-3.12)} ${sy(0.7)}h${6.24 * 11.5}M${sx(0)} ${sy(-2.42)}v${6.24 * 11.5}" stroke="#a88459" stroke-width=".8"/>
    <ellipse cx="${sx(-4.7)}" cy="${sy(3.7)}" rx="${1.7 * 11.5}" ry="${1.35 * 11.5}" fill="#9cc7d8" stroke="#6b9bb0" stroke-width="1.2"/>
    <g transform="rotate(${rot} ${sx(c.x)} ${sy(c.z)})"><rect x="${sx(c.x) - 18}" y="${sy(c.z) - 15}" width="36" height="26" fill="#d98b6a" stroke="#8b4f3a" stroke-width="1.2"/><path d="M${sx(c.x) - 18} ${sy(c.z) - 2}h36" stroke="#8b4f3a"/></g>
    ${[0, 1, 2, 3].map((i) => `<rect x="${sx(-0.3)}" y="${sy(4.25 + i * 0.8)}" width="7" height="5" rx="1.5" fill="#b9ad98"/>`).join('')}
    ${tree(5.2, -3.5, 9)}${tree(6.6, -1.2, 6)}
    <path d="M${sx(MAP_X.x) - 6} ${sy(MAP_X.z) - 6}l12 12m0-12l-12 12" stroke="#c8352b" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M${sx(MAP_X.x) + 9} ${sy(MAP_X.z) - 2}q12-16 34-14" stroke="#c8352b" stroke-width="1.2" fill="none" stroke-dasharray="3 3"/>
    <g transform="translate(196 26)"><circle r="12" fill="none" stroke="#8b6b3f"/><path d="M0-10l3 10-3 10-3-10z" fill="#8b6b3f"/><text y="-14" font-size="8" text-anchor="middle" fill="#8b6b3f">北</text></g>
  </svg>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const $ = (id: string) => document.getElementById(id)!;
const knownItem = (g: Garden, id: string) => g.mysteries?.catalog?.find(it => it.id === id);
export const itemIcon = (it: MysteryItem) => `<img class="mystery-icon" src="${import.meta.env.BASE_URL}${esc(it.icon)}" alt="${esc(it.name)}" width="52" height="52">`;
const rarity = { common: '普通', rare: '稀有', legendary: '传说' };
/** Keepsakes grouped by rarity, rarest first; each group folds so a long collection stays one screen tall. */
export function collectionHtml(g: Garden) {
  const grants = (g.mysteries?.grants ?? []).filter(x => knownItem(g, x.itemId));
  if (!grants.length) return '';
  const order = ['legendary', 'rare', 'common'] as const;
  const groups = order.map(r => [r, grants.filter(x => knownItem(g, x.itemId)!.rarity === r)] as const).filter(([, list]) => list.length);
  return `<div class="keepsakes">${groups.map(([r, list], i) => `<details class="keep-group ${r}"${i === 0 ? ' open' : ''}><summary><b>${rarity[r]}</b><span>${list.length} 件</span></summary>
    <div class="mystery-collection">${list.map(x => grantHtml(x, g)).join('')}</div></details>`).join('')}</div>`;
}
function grantHtml(x: MysteryGrant, g: Garden) {
  const it = knownItem(g, x.itemId); if (!it) return '';
  const meta = [x.scope === 'shared' ? '花园共享' : '仅自己可见', new Date(x.claimedAt).toLocaleDateString('zh-CN'), it.placeable ? x.placedAt ? '已放置' : '在装饰仓库' : '永久收藏'];
  return `<article class="mystery-item ${it.rarity}">${itemIcon(it)}<div><b>${esc(it.name)}</b><small>${meta.join(' · ')}</small><p>${esc(it.description)}</p>${x.nicknameSnapshot?.length ? `<small>一起点亮：${x.nicknameSnapshot.map(esc).join('、')}</small>` : ''}</div></article>`;
}
export function setupMysteries(options: {
  state: () => { garden: Garden | null; me: string }; act: (actions: Action[]) => Promise<boolean>;
  place: () => void; toast: (message: string) => void;
}) {
  const button = $('btnQuests'), modal = $('questModal'), body = $('questBody'), receipt = $('questReward');
  receipt.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) receipt.hidden = true; });
  let pending = false, lastHtml = '';
  function close() { receipt.hidden = true; modal.hidden = true; button.setAttribute('aria-expanded', 'false'); button.focus(); }
  $('questClose').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const list = Array.from(modal.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled)'));
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  });
  function card(q: QuestInstance, g: Garden, me: string) {
    const p = q.presentation;
    if (!p) return '';
    const action = (verb: QuestVerb, label: string) => `<button class="primary small" data-quest="${esc(q.id)}" data-verb="${verb}"${pending ? ' disabled' : ''}>${label}</button>`;
    const clues = p.clueItems.flatMap(id => { const it = knownItem(g, id); return it ? [itemIcon(it)] : []; }).join('');
    const level = p.hintLevel + 1;
    const help = q.status === 'active' && level <= 3
      ? `<button class="pill" data-quest="${esc(q.id)}" data-help="${level}" data-help-key="${esc(p.helpKey)}"${pending ? ' disabled' : ''}>${['', '想要一点轻提示', '再看看中提示', '明确查看直接答案'][level]}</button>` : '';
    const write = p.write ? `<div class="quest-write"><textarea id="questText-${esc(q.id)}" maxlength="${BOTTLE_TEXT_MAX}" rows="2" placeholder="写一句话（最多 ${BOTTLE_TEXT_MAX} 个字）"></textarea>
      <button class="primary small" data-quest="${esc(q.id)}" data-verb="${p.write}" data-write="1"${pending ? ' disabled' : ''}>${p.write === 'throw' ? '扔进海里' : '扔回海里'}</button></div>` : '';
    const controls = q.status === 'claimable' ? action('claim', '收好这次的发现') : q.status === 'completed'
      ? '<p class="quest-done">✓ 已收好</p>' : help;
    const letter = p.letter ? `<blockquote class="quest-letter">${p.letter.map((line) => `<p>${esc(line)}</p>`).join('')}</blockquote>` : '';
    const notes = p.messages?.length ? `<div class="quest-notes">${p.messages.map((m) => `<p class="quest-note ${m.mine ? 'mine' : 'theirs'}"><small>${m.mine ? '你写的' : 'TA 写的'}</small>${esc(m.text)}</p>`).join('')}</div>` : '';
    const rewards = (g.mysteries?.grants ?? []).filter(x => x.sourceInstanceId === q.id).map(x => grantHtml(x, g)).join('');
    return `<article class="quest-card"><div class="quest-heading">${clues}<h3>${esc(p.title)}</h3></div>
      ${p.lines.map(line => `<p class="quest-clue">${esc(line)}</p>`).join('')}
      ${p.map ? islandMap(p.map) : ''}${letter}${notes}${write}${p.hint ? `<p class="quest-hint" role="status">${esc(p.hint)}</p>` : ''}
      <div class="mystery-collection">${rewards}</div><div class="quest-controls">${controls}</div></article>`;
  }

  function render() {
    const { garden: g, me } = options.state(), quests = g?.mysteries?.instances ?? [];
    button.hidden = !quests.length;
    const unread = quests.some((q) => q.updatedAt > (g?.mysteries?.seen[me] ?? 0));
    $('questDot').hidden = !unread;
    button.classList.toggle('has-news', unread);
    if (!g || modal.hidden) return;
    const html = (['active', 'claimable', 'completed'] as const).map((status, i) => {
      const list = quests.filter((q) => q.status === status);
      return `<section><h3 class="sec">${['进行中', '可领取', '已完成'][i]} · ${list.length}</h3>${list.map((q) => card(q, g, me)).join('') || '<p class="muted small-print">这里暂时没有任务。</p>'}</section>`;
    }).join('') + (collectionHtml(g) ? `<h3 class="sec">秘境收藏</h3>${collectionHtml(g)}` : '') + ((g.mysteries?.grants ?? []).some(x => knownItem(g, x.itemId)?.placeable && !x.placedAt) ? '<button class="pill" data-quest-place>去装饰仓库</button>' : '');
    // Compare against the previous template string rather than body.innerHTML, which the browser normalises
    // (dropping trailing spaces and rewriting boolean attributes), otherwise every poll tears down the textarea.
    if (html !== lastHtml) {
      const drafts = Array.from(body.querySelectorAll('textarea')).map((t) => [t.id, t.value] as const);
      const active = document.activeElement instanceof HTMLTextAreaElement && body.contains(document.activeElement)
        ? { id: document.activeElement.id, start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd } : null;
      lastHtml = html;
      body.innerHTML = html;
      for (const [id, value] of drafts) { const t = document.getElementById(id) as HTMLTextAreaElement | null; if (t) t.value = value; }
      if (active) {
        const t = document.getElementById(active.id) as HTMLTextAreaElement | null;
        if (t) { t.focus(); t.setSelectionRange(active.start, active.end); }
      }
    }
  }
  async function open() {
    if (!modal.hidden) { render(); return; }
    modal.hidden = false; button.setAttribute('aria-expanded', 'true'); render(); $('questClose').focus();
    const { garden } = options.state();
    const at = Math.max(0, ...(garden?.mysteries?.instances.map((q) => q.updatedAt) ?? []));
    await options.act([{ op: 'questRead', at }]);
  }
  button.addEventListener('click', () => { void open(); });
  body.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el || pending) return;
    if (el.hasAttribute('data-quest-place')) { close(); options.place(); return; }
    if (!el.dataset.quest) return;
    let text: string | undefined;
    if (el.dataset.write) {
      text = (document.getElementById(`questText-${el.dataset.quest}`) as HTMLTextAreaElement | null)?.value.trim() ?? '';
      if (!text) { options.toast('先写一句话再放进瓶子'); return; }
    }
    pending = true; render();
    try {
      const ok = await options.act([el.dataset.help ? { op: 'questHelp', instanceId: el.dataset.quest, level: Number(el.dataset.help), key: el.dataset.helpKey ?? '' } : { op: 'quest', instanceId: el.dataset.quest, verb: el.dataset.verb as QuestVerb, ...(text ? { text } : {}) }]);
      if (ok && el.dataset.write) options.toast(el.dataset.verb === 'throw' ? '瓶子漂远了……' : '回信装好，瓶子又漂走了');
      if (ok && el.dataset.verb === 'claim') {
        const g = options.state().garden;
        const q = g?.mysteries?.instances.find((q) => q.id === el.dataset.quest);
        if (g && q) {
          receipt.innerHTML = `<div class="row"><h3>探索奖励收好啦 ✨</h3><span class="spacer"></span><button class="pill small" aria-label="收起奖励">收好</button></div><div class="mystery-collection">${g.mysteries!.grants.filter(x => x.sourceInstanceId === q.id).map(x => grantHtml(x, g)).join('')}</div>`;
          receipt.hidden = false;
        }
      }
    } finally { pending = false; render(); }
  });
  return { render, open, reset: () => { modal.hidden = true; button.hidden = true; lastHtml = ''; body.innerHTML = ''; receipt.innerHTML = ''; receipt.hidden = true; },
    discovery(before: Garden, after: Garden, at?: { x: number; y: number }) {
      // any new step I just found in the garden: the key, a starlight seed, a map piece, a dig
      const me = options.state().me;
      const icons: Record<string, string> = { key: 'rusty_key', seedA: 'starlight_seed', seedB: 'starlight_seed', map_fragment_1: 'map_fragment_1', map_fragment_2: 'map_fragment_2', map_fragment_3: 'map_fragment_3' };
      // the later quests: a quest newly in my view shows its first clue, and a few later finds their own
      const later: Record<string, string> = { shake3: 'golden_fruit', findA: 'drift_bottle' };
      let iconId = '';
      for (const q of after.mysteries?.instances ?? []) {
        const prev = before.mysteries?.instances.find((x) => x.id === q.id);
        const legacy = ['stone_secret', 'two_stars', 'lost_map'].includes(q.questId);
        if (!prev && !legacy && q.presentation?.clueItems[0]) iconId = q.presentation.clueItems[0];
        for (const [step, c] of Object.entries(q.progress)) if (!prev?.progress[step] && c.memberId === me && (legacy ? icons[step] : later[step])) iconId = legacy ? icons[step] : later[step];
      }
      if (!iconId) return;
      options.toast(`发现了${knownItem(after, iconId)?.name ?? '一点小东西'} ✨ 右上角旗帜里看看`);
      const effect = document.createElement('div'); effect.className = 'mystery-discovery'; effect.setAttribute('role', 'status');
      effect.innerHTML = `${itemIcon(knownItem(after, iconId)!)}<b>发现隐藏线索</b>`;
      effect.style.left = `${Math.max(80, Math.min(innerWidth - 80, at?.x ?? innerWidth / 2))}px`;
      effect.style.top = `${Math.max(100, Math.min(innerHeight - 100, at?.y ?? innerHeight / 2))}px`;
      document.body.append(effect); setTimeout(() => effect.remove(), 3800);
    },
  };
}
