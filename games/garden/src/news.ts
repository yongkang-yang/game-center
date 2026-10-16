import type { ChangeEntry } from './changelog';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!);

/** Release announcements and a garden's own events have independent read positions. */
export function hasUnreadNews(latestRelease: string, readRelease: string, latestEvent: string, readEvent: string): boolean {
  return (!!latestRelease && latestRelease !== readRelease) || (!!latestEvent && latestEvent !== readEvent);
}

/** Older clients put a completed event id in the release read key. */
export function previouslyReadEvent(eventRead: string, legacyRead: string): string {
  return eventRead || (legacyRead.startsWith('built:') ? legacyRead : '');
}

/** Only render text from the already public changelog, or from completed garden events. */
export function renderNewsEntries(entries: readonly ChangeEntry[]): string {
  return entries.map((entry) => {
    const [, month, day] = entry.date.split('-').map(Number);
    const date = `${month} 月 ${day} 日`;
    return `<section class="news-item"><h3><span>${escapeHtml(entry.title)}</span><small>${date}</small></h3><ul>${entry.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></section>`;
  }).join('');
}
