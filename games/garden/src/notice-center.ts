import type { Action, Garden } from './sim';
import { homeNews, unreadHomeNews, type HomeNewsEntry } from './home-news';

interface Context {
  garden: () => Garden | null;
  me: () => string;
  homeHtml: () => string;
  constructionHtml: () => string;
  act: (a: Action[]) => Promise<boolean>;
  chalk: () => void;
  memos: () => void;
  album: () => void;
  stale: () => boolean;
}
type View = 'home' | 'messages' | 'construction' | 'memories' | 'unread';
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const $ = (id: string) => document.getElementById(id)!;
const PAGE = 8;

export function setupNoticeCenter(ctx: Context) {
  const modal = $('newsModal'), content = $('newsList'), tabs = $('newsTabs');
  let view: View = 'home', page = 0, returnFocus: HTMLElement | null = null;
  const expanded = new Set<string>();
  const pending = new Set<string>();
  let construction = '';
  let unreadIds = new Set<string>();
  const all = () => { const g = ctx.garden(); return g ? homeNews(g, ctx.me()) : []; };
  const unread = () => { const g = ctx.garden(); return g ? unreadHomeNews(g, ctx.me()) : []; };
  function sync() {
    const count = unread().length;
    const read = new Set(ctx.garden()?.newsRead?.[ctx.me()] ?? []);
    // A request can finish after navigation replaced its details node. Sync the current DOM,
    // including partner-device updates and rollback, without stealing focus or collapsing rows.
    content.querySelectorAll<HTMLDetailsElement>('details[data-news-id]').forEach(detail => {
      const badge = detail.querySelector('.news-new');
      if (read.has(detail.dataset.newsId!)) badge?.remove();
      else if (!badge) {
        const marker = document.createElement('small'); marker.className = 'news-new'; marker.textContent = ' 未读';
        detail.querySelector('summary span')?.appendChild(marker);
      }
    });
    for (const id of ['newsDot', 'moreDot']) $(id).hidden = !count;
    const note = $('boardNotice');
    note.classList.toggle('unread', count > 0);
    note.setAttribute('aria-label', count ? `小黑板纸条：有 ${count} 条新消息，打开未读消息` : '小黑板纸条：没有新消息，打开未读消息');
    const label = count ? `有 ${count} 条新消息` : '没有新消息';
    note.title = label;
    let paper = note.querySelector('span');
    if (!paper) { paper = document.createElement('span'); note.replaceChildren(paper); }
    paper.textContent = count ? label : '✉';
    paper.dataset.count = String(count);
    $('noticeCount').textContent = count ? `${count} 条未读` : '都读过啦';
    if (!modal.hidden && view === 'construction') {
      const next = ctx.constructionHtml();
      if (next !== construction) {
        const active = document.activeElement as HTMLElement | null;
        const command = active && content.contains(active) ? active.dataset.manor : undefined;
        construction = next; content.innerHTML = next;
        if (command) {
          const replacement = [...content.querySelectorAll<HTMLButtonElement>('[data-manor]')].find(b => b.dataset.manor === command && !b.disabled);
          (replacement ?? content.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? $('newsTitle')).focus();
        }
      }
    }
  }
  const entryHtml = (e: HomeNewsEntry) => {
    const read = ctx.garden()?.newsRead?.[ctx.me()]?.includes(e.id);
    const localAt = e.at + (e.category === 'memories' ? (ctx.garden()?.tz ?? 0) * 60_000 : 0);
    const date = new Date(localAt).toLocaleString('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric', ...(e.category === 'memories' ? { hour: '2-digit', minute: '2-digit' } as const : {}) });
    return `<details class="news-item" data-news-id="${esc(e.id)}" ${expanded.has(e.id) ? 'open' : ''}><summary><span>${esc(e.title)}${read ? '' : ' <small class="news-new">未读</small>'}</span><time datetime="${new Date(e.at).toISOString()}">${esc(date)}</time></summary><ul>${e.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></details>`;
  };
  function render() {
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach(b => {
      const on = b.dataset.notice === view;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    $('noticeBack').hidden = view === 'home';
    if (view === 'home') {
      content.innerHTML = ctx.homeHtml() + `<div class="notice-home"><button class="pill" data-notice="unread">查看未读消息（${unread().length}）</button><button class="pill" data-notice="construction">查看建设进度</button><button class="pill" data-notice="memories">回看花园纪事</button><button class="pill" data-notice-album>打开纪念册</button></div>`;
    } else if (view === 'construction') {
      construction = ctx.constructionHtml(); content.innerHTML = construction;
    } else {
      // Keep this visit's unread list stable as entries are read, so paging never skips a row.
      const entries = view === 'unread' ? all().filter(e => unreadIds.has(e.id)) : all().filter(e => e.category === view);
      const pages = Math.max(1, Math.ceil(entries.length / PAGE)); page = Math.min(page, pages - 1);
      content.innerHTML = `<h3 class="news-group-title">${view === 'unread' ? '未读消息 · 本次打开时' : view === 'memories' ? '花园纪事 · 已经发生' : '消息 · 更新与系统通知'}</h3>`
        + (view === 'messages' && ctx.stale() ? '<section class="news-item"><h3>有新版本可以刷新</h3><p>保存好手边的事后刷新，就能看到最新消息。</p><button class="primary" data-notice-refresh>刷新花园</button></section>' : '')
        + (entries.length ? entries.slice(page * PAGE, (page + 1) * PAGE).map(entryHtml).join('') : '<p class="muted">这里暂时没有消息，继续享受花园吧。</p>')
        + `<nav class="notice-pages" aria-label="消息历史分页"><button class="pill" data-news-page="-1" ${page ? '' : 'disabled'}>上一页</button><span>第 ${page + 1} / ${pages} 页</span><button class="pill" data-news-page="1" ${page + 1 < pages ? '' : 'disabled'}>下一页</button></nav>`;
    }
    sync();
  }
  function open(next: View = 'home') {
    if (!ctx.garden()) return;
    if (modal.hidden) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    view = next; page = 0; unreadIds = new Set(unread().map(e => e.id)); expanded.clear(); modal.hidden = false; render(); $('newsTitle').focus();
  }
  function close() { modal.hidden = true; returnFocus?.focus(); }
  modal.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (e.target === modal || b?.hasAttribute('data-close')) { close(); return; }
    if (!b) return;
    if (b.dataset.notice) { view = b.dataset.notice as View; page = 0; unreadIds = new Set(unread().map(e => e.id)); expanded.clear(); render(); }
    if (b.dataset.newsPage) { page += Number(b.dataset.newsPage); expanded.clear(); render(); content.querySelector<HTMLElement>('summary')?.focus(); }
    if (b.hasAttribute('data-notice-refresh')) location.reload();
    if (b.dataset.chalk) { close(); ctx.chalk(); }
    if (b.dataset.memos) { close(); ctx.memos(); }
    if (b.hasAttribute('data-notice-album')) { close(); ctx.album(); }
  });
  // Native details summaries provide keyboard, touch and screen-reader expansion.
  content.addEventListener('toggle', e => {
    const detail = e.target as HTMLDetailsElement, id = detail.dataset.newsId;
    if (!id || !detail.isConnected) return;
    if (!detail.open) { expanded.delete(id); return; }
    expanded.add(id);
    if (ctx.garden()?.newsRead?.[ctx.me()]?.includes(id) || pending.has(id)) return;
    pending.add(id);
    void ctx.act([{ op: 'readHomeNews', ids: [id] }]).then(ok => {
      if (ok && detail.isConnected) detail.querySelector('.news-new')?.remove();
    }).finally(() => { pending.delete(id); sync(); });
  }, true);
  modal.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key !== 'Tab') return;
    const nodes = [...modal.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [tabindex="0"]')].filter(el => !el.closest('[hidden]'));
    const first = nodes[0], last = nodes.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === $('newsTitle'))) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  });
  return { open, sync };
}
