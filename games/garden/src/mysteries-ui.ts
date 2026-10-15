import type { Action, Garden } from './sim';
import { definition, mysteryItem, MAP_X, type QuestInstance, type QuestVerb, type MysteryGrant } from './mysteries';
import { COTTAGE_AT } from './layout';

/** The restored treasure map: the island seen from above, with its landmarks and a red X. */
function islandMap() {
  const sx = (x: number) => 110 + x * 11.5, sy = (z: number) => 86 + z * 11.5;
  const c = COTTAGE_AT, rot = (-c.rot * 180) / Math.PI;
  const tree = (x: number, z: number, r: number) => `<circle cx="${sx(x)}" cy="${sy(z)}" r="${r}" fill="#7d9a52" stroke="#5d6f3a" stroke-width="1.2"/><circle cx="${sx(x) - r * .3}" cy="${sy(z) - r * .3}" r="${r * .45}" fill="#93ad62"/>`;
  return `<svg class="island-map" viewBox="0 0 220 172" role="img" aria-label="拼好的藏宝图：浮岛俯视图，红色叉号在池塘和小路之间">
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
export const itemIcon = (id: string) => `<img class="mystery-icon" src="${import.meta.env.BASE_URL}${mysteryItem(id).icon}" alt="${mysteryItem(id).name}" width="52" height="52">`;
const rarity = { common: '普通', rare: '稀有', legendary: '传说' };
export function collectionHtml(g: Garden) {
  const grants = g.mysteries?.grants ?? [];
  return `<h3 class="sec">秘境收藏 · ${grants.length}</h3><div class="mystery-collection">${grants.map(grantHtml).join('') || '<p class="muted">整理、种植与浇水，看看会发现什么。</p>'}</div>`;
}
function grantHtml(x: MysteryGrant) {
  const it = mysteryItem(x.itemId);
  return `<article class="mystery-item ${it.rarity}">${itemIcon(it.id)}<div><b>${it.name}</b><small>${rarity[it.rarity]} · ${x.scope === 'shared' ? '花园共享' : '仅自己可见'}</small><p>${it.description}</p><small>${new Date(x.claimedAt).toLocaleDateString('zh-CN')}${it.placeable ? x.placedAt ? ' · 已放置' : ' · 装饰仓库中' : ' · 永久收藏'}</small>${x.nicknameSnapshot?.length ? `<small>一起点亮：${x.nicknameSnapshot.map(esc).join('、')}</small>` : ''}</div></article>`;
}
export function setupMysteries(options: {
  state: () => { garden: Garden | null; me: string }; act: (actions: Action[]) => Promise<boolean>;
  place: () => void; toast: (message: string) => void;
}) {
  const button = $('btnQuests'), modal = $('questModal'), body = $('questBody'), receipt = $('questReward');
  receipt.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) receipt.hidden = true; });
  let pending = false;
  function close() { receipt.hidden = true; modal.hidden = true; button.setAttribute('aria-expanded', 'false'); button.focus(); }
  $('questClose').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const list = Array.from(modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  });
  function card(q: QuestInstance, g: Garden, me: string) {
    const d = definition(q), mine = q.participants.indexOf(me), suffix = mine === 0 ? 'A' : 'B';
    const action = (verb: QuestVerb, label: string) => `<button class="primary small" data-quest="${esc(q.id)}" data-verb="${verb}" ${pending ? 'disabled' : ''}>${label}</button>`;
    let controls = '';
    const nick = (id: string) => esc(g.members.find((m) => m.id === id)?.nick ?? '花园成员');
    if (q.status === 'active') {
      if (q.questId === 'stone_secret') controls = !q.progress.dig
        ? '<p class="quest-clue">钥匙柄是一片叶子。大树底下有一小堆冒着微光的土，拿上「铲除」去挖开看看。</p>'
        : '<p class="quest-clue">旧木箱挖出来了！到大树下点一下木箱，用钥匙打开它。</p>';
      if (q.questId === 'two_stars') {
        const line = (id: string | undefined, k: 'A' | 'B') => {
          const who = id ? (id === me ? '你' : nick(id)) : '另一位';
          const st = !id || !q.progress[`seed${k}`] ? '还没找到种子（晚上 8 点后浇花才可能发现）'
            : !q.progress[`plant${k}`] ? '找到了种子，还没种下（在「种花」里）'
            : !q.progress[`bloom${k}`] ? '种下了，要亲手浇水让它开花（下雨不算）' : '星光开了 ✦';
          return `<li class="${q.progress[`bloom${k}`] ? 'done' : ''}"><b>${who}</b>：${st}</li>`;
        };
        controls = `<ul class="star-status">${line(q.participants[0], 'A')}${line(q.participants[1], 'B')}</ul>`
          + (mine >= 0 && q.progress[`seed${suffix}`] && !q.progress[`plant${suffix}`] ? `<div class="quest-seed">${itemIcon('starlight_seed')}<span>你的星光种子在「种花」工具里，选一块空花圃种下。</span></div>` : '');
      }
      if (q.questId === 'lost_map') {
        const all = [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`]);
        controls = `<div class="map-pieces">${[1, 2, 3].map((n) => `<span class="${q.progress[`map_fragment_${n}`] ? '' : 'missing'}">${itemIcon(`map_fragment_${n}`)}</span>`).join('')}</div>`
          + (all ? `${islandMap()}<p class="quest-clue">地图拼好了。叉号在池塘和石板小路之间，带上「铲除」去那里挖。</p>` : '');
      }
    } else if (q.status === 'claimable') controls = action('claim', '领取探索奖励');
    else controls = `<p class="quest-done">✓ 已领取 · ${new Date(q.completedAt!).toLocaleDateString('zh-CN')}</p>`;
    return `<article class="quest-card"><div class="quest-heading">${itemIcon(q.questId === 'stone_secret' ? 'rusty_key' : q.questId === 'two_stars' ? 'starlight_seed' : 'restored_map')}<div><h3>${d.title} <span class="quest-diff d${['简单', '中等', '较难'].indexOf(d.difficulty)}">${d.difficulty}</span></h3><small>${d.scope === 'personal' ? '单人 · 仅自己可见' : '双人协作 · 花园共享'}</small></div></div><p>${d.story}</p>${q.status === 'active' ? `<p class="small-print muted">提示：${d.hint}</p>` : ''}
      <ol class="quest-steps">${d.steps.map((s) => `<li class="${q.progress[s.id] ? 'done' : ''}">${q.progress[s.id] ? '✓' : '○'} ${s.title}${q.progress[s.id] ? ` · ${esc(g.members.find((m) => m.id === q.progress[s.id].memberId)?.nick ?? '花园成员')}` : ''}</li>`).join('')}</ol>
      <p class="small-print muted">参与人：${q.participants.map((id) => esc(g.members.find((m) => m.id === id)?.nick ?? '花园成员')).join('、') || '等待探索'}</p>
      <div class="quest-rewards">${d.rewards.map((id) => `<span class="${mysteryItem(id).rarity}">${itemIcon(id)}<b>${mysteryItem(id).name}</b><small>${rarity[mysteryItem(id).rarity]}</small></span>`).join('')}</div>
      <p class="small-print muted">装饰领取后进入花园共享仓库，摆放后双方可见；${d.scope === 'personal' ? '个人收藏和任务记录只有你可见。' : '徽章由花园永久共享。'}</p><div class="quest-controls">${controls}</div></article>`;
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
    }).join('') + collectionHtml(g) + '<button class="pill" data-quest-place>去装饰仓库摆放奖励</button>';
    if (body.innerHTML !== html) body.innerHTML = html;
  }
  button.addEventListener('click', async () => {
    modal.hidden = false; button.setAttribute('aria-expanded', 'true'); render(); $('questClose').focus();
    const { garden } = options.state();
    const at = Math.max(0, ...(garden?.mysteries?.instances.map((q) => q.updatedAt) ?? []));
    await options.act([{ op: 'questRead', at }]);
  });
  body.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el || pending) return;
    if (el.hasAttribute('data-quest-place')) { close(); options.place(); return; }
    if (!el.dataset.quest) return;
    pending = true; render();
    try {
      const ok = await options.act([{ op: 'quest', instanceId: el.dataset.quest, verb: el.dataset.verb as QuestVerb }]);
      if (ok && el.dataset.verb === 'claim') {
        const g = options.state().garden;
        const q = g?.mysteries?.instances.find((q) => q.id === el.dataset.quest);
        if (g && q) {
          receipt.innerHTML = `<div class="row"><h3>探索奖励收好啦 ✨</h3><span class="spacer"></span><button class="pill small" aria-label="收起奖励">收好</button></div><div class="mystery-collection">${definition(q).rewards.map((id) => g.mysteries!.grants.find((x) => x.itemId === id && x.sourceInstanceId === q.id)).filter((x): x is MysteryGrant => !!x).map(grantHtml).join('')}</div>`;
          receipt.hidden = false;
        }
      }
    } finally { pending = false; render(); }
  });
  return { render, reset: () => { modal.hidden = true; button.hidden = true; body.innerHTML = ''; receipt.innerHTML = ''; receipt.hidden = true; },
    discovery(before: Garden, after: Garden, at?: { x: number; y: number }) {
      // any new step I just found in the garden: the key, a starlight seed, a map piece, a dig
      const me = options.state().me;
      const icons: Record<string, string> = { key: 'rusty_key', seedA: 'starlight_seed', seedB: 'starlight_seed', map_fragment_1: 'map_fragment_1', map_fragment_2: 'map_fragment_2', map_fragment_3: 'map_fragment_3' };
      let iconId = '';
      for (const q of after.mysteries?.instances ?? []) {
        const prev = before.mysteries?.instances.find((x) => x.id === q.id);
        for (const [step, c] of Object.entries(q.progress)) if (!prev?.progress[step] && c.memberId === me && icons[step]) iconId = icons[step];
      }
      if (!iconId) return;
      options.toast(`${iconId === 'rusty_key' ? '石头下面压着一把旧钥匙' : iconId === 'starlight_seed' ? '泥土里闪着一颗星光种子' : '翻出了一片旧地图'} ✨ 右上角旗帜里看看`);
      const effect = document.createElement('div'); effect.className = 'mystery-discovery'; effect.setAttribute('role', 'status');
      effect.innerHTML = `${itemIcon(iconId)}<b>发现隐藏线索</b>`;
      effect.style.left = `${Math.max(80, Math.min(innerWidth - 80, at?.x ?? innerWidth / 2))}px`;
      effect.style.top = `${Math.max(100, Math.min(innerHeight - 100, at?.y ?? innerHeight / 2))}px`;
      document.body.append(effect); setTimeout(() => effect.remove(), 3800);
    },
  };
}
