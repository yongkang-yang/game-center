import type { Observation } from './stories';

/**
 * The garden's one place for short, skippable lines: server observations (BD-283), ordinary scene
 * descriptions (BD-287), the dog's reactions (BD-284) and things it brings back (BD-286).
 * A `teaser` entry first shows only the teaser with a 「看看」 button; the text appears when asked for.
 */
export interface Narration extends Observation { teaser?: string }

const SHOW_MS = 9000, TEASER_MS = 20_000, READ_MS = 30_000;

/** A bounded, dismissible queue. It never captures focus or blocks a care action. */
export function setupObservations() {
  let box: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queue: Narration[] = [], shown = new Set<string>();
  const close = () => { clearTimeout(timer); box?.remove(); box = null; };
  const clear = () => { close(); queue.length = 0; };
  const next = () => {
    close();
    const entry = queue.shift();
    if (!entry) return;
    box = document.createElement('aside'); box.className = 'garden-observation';
    const text = document.createElement('p'); text.setAttribute('role', 'status');
    text.textContent = entry.teaser ?? entry.text;
    const dismiss = document.createElement('button'); dismiss.className = 'dismiss'; dismiss.textContent = '×'; dismiss.setAttribute('aria-label', '略过旁白');
    dismiss.addEventListener('click', clear);
    box.append(text);
    if (entry.teaser) {
      const look = document.createElement('button'); look.className = 'pill small look'; look.textContent = '看看';
      look.addEventListener('click', () => {
        text.textContent = entry.text; look.remove();
        clearTimeout(timer); timer = setTimeout(next, READ_MS);
      });
      box.append(look);
    }
    box.append(dismiss); document.body.append(box);
    timer = setTimeout(next, entry.teaser ? TEASER_MS : SHOW_MS);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  return {
    show(entries: Narration[] = []) {
      for (const entry of entries) if (!shown.has(entry.id)) {
        shown.add(entry.id);
        if (queue.length === 2) queue.shift();
        queue.push(entry);
      }
      if (!box) next();
    },
    /** Whether a line is on screen (callers that pace themselves can wait for a quiet moment). */
    get busy() { return !!box; },
    /** Put the current line and anything queued away, e.g. when stepping into the cottage. */
    hide: clear,
    reset() { clear(); shown.clear(); },
  };
}
