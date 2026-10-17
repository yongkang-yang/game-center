import type { Action, Garden } from './sim';
import { homeNews, unreadHomeNews, type HomeNewsEntry } from './home-news';

type AlbumPage = 'overview' | 'flowers' | 'fish' | 'keepsakes' | 'built';
interface Context {
  garden: () => Garden | null;
  me: () => string;
  homeHtml: () => string;
  constructionHtml: () => string;
  albumHtml: (page: AlbumPage) => string;
  act: (a: Action[]) => Promise<boolean>;
  chalk: () => void;
  memos: () => void;
  stale: () => boolean;
}
/** The notice center's pages. 'unread' is kept as an entry point: it opens 消息 filtered to unread. */
type View = 'home' | 'messages' | 'construction' | 'memories' | 'album';
type OpenAs = View | 'unread';
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const $ = (id: string) => document.getElementById(id)!;
const PAGE = 8;
const ENVELOPE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12.5" rx="2"/><path d="m4.5 7.5 7.5 6 7.5-6"/></svg>';

export function setupNoticeCenter(ctx: Context) {
  const modal = $('newsModal'), content = $('newsList'), tabs = $('newsTabs');
  let view: View = 'home', page = 0, unreadOnly = false, album: AlbumPage = 'overview', returnFocus: HTMLElement | null = null;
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
    content.querySelectorAll<HTMLDetailsElement>('details[data-news-id]').forEach(detail => detail.classList.toggle('unread', !read.has(detail.dataset.newsId!)));
    for (const id of ['newsDot', 'moreDot']) $(id).hidden = !count;
    const tabCount = $('newsTabCount');
    tabCount.hidden = !count; tabCount.textContent = count > 99 ? '99+' : String(count);
    const readAll = content.querySelector<HTMLButtonElement>('[data-read-all]');
    if (readAll) readAll.disabled = !count;
    const note = $('boardNotice');
    note.classList.toggle('unread', count > 0);
    note.setAttribute('aria-label', count ? `小黑板：有 ${count} 条新消息，打开未读消息` : '小黑板：没有新消息，打开消息');
    note.title = count ? `有 ${count} 条新消息` : '没有新消息';
    const key = count > 99 ? '99+' : String(count);
    if (note.dataset.count !== key) {
      note.dataset.count = key;
      note.innerHTML = `<span class="board-env">${ENVELOPE}${count ? `<i>${key}</i>` : ''}</span>`;
    }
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
    const date = new Date(localAt).toLocaleString('zh-CN', { timeZone: 'UTC', month: 'numeric', day: 'numeric', ...(e.category === 'memories' ? { year: 'numeric', hour: '2-digit', minute: '2-digit' } as const : {}) });
    return `<details class="news-item${read ? '' : ' unread'}" data-news-id="${esc(e.id)}" ${expanded.has(e.id) ? 'open' : ''}><summary><i class="news-mark" aria-hidden="true"></i><span>${esc(e.title)}${read ? '' : '<small class="sr-only">（未读）</small>'}</span><time datetime="${new Date(e.at).toISOString()}">${esc(date)}</time></summary><ul>${e.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></details>`;
  };
  function listHtml(entries: HomeNewsEntry[], label: string) {
    const pages = Math.max(1, Math.ceil(entries.length / PAGE)); page = Math.min(page, pages - 1);
    return (entries.length ? entries.slice(page * PAGE, (page + 1) * PAGE).map(entryHtml).join('') : `<p class="muted small-print news-empty">${unreadOnly && view === 'messages' ? '没有未读消息啦。' : '这里暂时没有内容，继续享受花园吧。'}</p>`)
      + (pages > 1 ? `<nav class="notice-pages" aria-label="${label}分页"><button class="pill small" data-news-page="-1" ${page ? '' : 'disabled'}>上一页</button><span>${page + 1} / ${pages}</span><button class="pill small" data-news-page="1" ${page + 1 < pages ? '' : 'disabled'}>下一页</button></nav>` : '');
  }
  function render() {
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach(b => {
      const on = b.dataset.notice === view;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    if (view === 'home') content.innerHTML = ctx.homeHtml();
    else if (view === 'construction') { construction = ctx.constructionHtml(); content.innerHTML = construction; }
    else if (view === 'album') content.innerHTML = ctx.albumHtml(album);
    else if (view === 'messages') {
      // Keep this visit's unread list stable as entries are read, so paging never skips a row.
      const entries = unreadOnly ? all().filter(e => unreadIds.has(e.id)) : all().filter(e => e.category === 'messages');
      content.innerHTML = `<div class="news-filter"><div class="seg mini"><button data-unread="0" class="${unreadOnly ? '' : 'on'}" aria-pressed="${!unreadOnly}">全部更新</button><button data-unread="1" class="${unreadOnly ? 'on' : ''}" aria-pressed="${unreadOnly}">本次未读 ${unreadIds.size}</button></div><button class="pill small" data-read-all>全部标为已读</button></div>`
        + (ctx.stale() ? '<section class="news-refresh"><b>有新版本可以刷新</b><span>保存好手边的事后刷新，就能看到最新消息。</span><button class="primary small" data-notice-refresh>刷新花园</button></section>' : '')
        + listHtml(entries, '消息');
    } else content.innerHTML = listHtml(all().filter(e => e.category === 'memories'), '花园纪事');
    content.scrollTop = 0;
    sync();
  }
  function go(next: OpenAs) {
    unreadOnly = next === 'unread';
    view = next === 'unread' ? 'messages' : next;
    page = 0; unreadIds = new Set(unread().map(e => e.id)); expanded.clear();
  }
  function open(next: OpenAs = 'home') {
    if (!ctx.garden()) return;
    if (modal.hidden) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    go(next);
    // Opening 消息 with unread entries shows those first; the filter switches back to everything.
    if (view === 'messages' && next === 'messages' && unreadIds.size) unreadOnly = true;
    modal.hidden = false; render(); $('newsTitle').focus();
  }
  function close() { modal.hidden = true; returnFocus?.focus(); }
  async function readAll() {
    const ids = unread().map(e => e.id).filter(id => !pending.has(id));
    if (!ids.length) return;
    ids.forEach(id => pending.add(id));
    try { await ctx.act([{ op: 'readHomeNews', ids }]); } finally { ids.forEach(id => pending.delete(id)); sync(); }
  }
  modal.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (e.target === modal || el.closest('[data-close]')) { close(); return; }
    const a = el.closest<HTMLElement>('[data-album]');
    if (a) { album = a.dataset.album as AlbumPage; render(); return; }
    const b = el.closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.notice) { go(b.dataset.notice as View); if (view === 'messages' && unreadIds.size) unreadOnly = true; render(); }
    if (b.dataset.unread) { unreadOnly = b.dataset.unread === '1'; page = 0; expanded.clear(); render(); }
    if (b.hasAttribute('data-read-all')) void readAll();
    if (b.dataset.newsPage) { page += Number(b.dataset.newsPage); expanded.clear(); render(); content.querySelector<HTMLElement>('summary')?.focus(); }
    if (b.hasAttribute('data-notice-refresh')) location.reload();
    if (b.dataset.chalk) { close(); ctx.chalk(); }
    if (b.dataset.memos) { close(); ctx.memos(); }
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
      if (ok && detail.isConnected) detail.classList.remove('unread');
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
