import type { Action, Garden } from './sim';
import { definition, mysteryItem, type QuestInstance, type QuestVerb, type MysteryGrant } from './mysteries';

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
    if (q.status === 'active') {
      if (q.questId === 'stone_secret') controls = q.progress.clue
        ? `<p class="quest-clue">叶形钥匙孔就在青铜包边的旧木箱上。用钥匙试试看。</p>${action('open', '开启宝箱')}` : action('clue', '查看线索');
      if (q.questId === 'two_stars') controls = mine < 0 ? `${itemIcon('starlight_seed')}${action('seed', '领取我的星光种子')}`
        : !q.progress[`water${suffix}`] ? `${itemIcon('starlight_seed')}${action('water', '为我的星光植物浇水')}` : '<p class="muted">你的小星星醒来了，等待另一位成员照顾自己的星光。</p>';
      if (q.questId === 'lost_map') {
        const all = [1, 2, 3].every((n) => q.progress[`map_fragment_${n}`]);
        controls = `<div class="map-pieces">${[1, 2, 3].map((n) => `<span class="${q.progress[`map_fragment_${n}`] ? '' : 'missing'}">${itemIcon(`map_fragment_${n}`)}</span>`).join('')}</div>`
          + (all ? `<img class="restored-map" src="${import.meta.env.BASE_URL}mysteries/restored_map.svg" alt="拼合的羊皮纸地图：草地、旧树和红色叉号">${action('dig', '挖掘宝藏')}` : '<p class="muted">碎片顺序自由；先前的有效种植和浇水也会计入。环境已全部整理时，种植或有效浇水可发现第一片。</p>');
      }
    } else if (q.status === 'claimable') controls = action('claim', '领取探索奖励');
    else controls = `<p class="quest-done">✓ 已领取 · ${new Date(q.completedAt!).toLocaleDateString('zh-CN')}</p>`;
    return `<article class="quest-card"><div class="quest-heading">${itemIcon(q.questId === 'stone_secret' ? 'rusty_key' : q.questId === 'two_stars' ? 'starlight_seed' : 'restored_map')}<div><h3>${d.title}</h3><small>${d.scope === 'personal' ? '单人 · 仅自己可见' : '双人协作 · 花园共享'}</small></div></div><p>${d.story}</p>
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
      const previous = new Set(before.mysteries?.instances.map((q) => q.id));
      const fresh = after.mysteries?.instances.filter((q) => !previous.has(q.id)) ?? [];
      const map = after.mysteries?.instances.find((q) => q.questId === 'lost_map');
      const previousMap = before.mysteries?.instances.find((q) => q.id === map?.id);
      const fragment = [1, 2, 3].find((n) => map?.progress[`map_fragment_${n}`] && !previousMap?.progress[`map_fragment_${n}`]);
      if (!fresh.length && !fragment) return;
      const iconId = fresh[0]?.questId === 'stone_secret' ? 'rusty_key' : fragment ? `map_fragment_${fragment}` : 'starlight_seed';
      options.toast('发现隐藏线索 ✨ 右上角旗帜里查看探索进度');
      const effect = document.createElement('div'); effect.className = 'mystery-discovery'; effect.setAttribute('role', 'status');
      effect.innerHTML = `${itemIcon(iconId)}<b>发现隐藏线索</b>`;
      effect.style.left = `${Math.max(80, Math.min(innerWidth - 80, at?.x ?? innerWidth / 2))}px`;
      effect.style.top = `${Math.max(100, Math.min(innerHeight - 100, at?.y ?? innerHeight / 2))}px`;
      document.body.append(effect); setTimeout(() => effect.remove(), 3800);
    },
  };
}
