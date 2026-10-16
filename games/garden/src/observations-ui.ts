import type { Observation } from './stories';

/** A bounded, dismissible queue. It never captures focus or blocks a care action. */
export function setupObservations() {
  let box: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queue: Observation[] = [], shown = new Set<string>();
  const clear = () => {
    clearTimeout(timer); box?.remove(); box = null; queue.length = 0;
  };
  const next = () => {
    clearTimeout(timer); box?.remove(); box = null;
    const entry = queue.shift();
    if (!entry) return;
    box = document.createElement('aside'); box.className = 'garden-observation';
    const text = document.createElement('p'); text.setAttribute('role', 'status'); text.textContent = entry.text;
    const close = document.createElement('button'); close.textContent = '×'; close.setAttribute('aria-label', '略过旁白');
    close.addEventListener('click', clear);
    box.append(text, close); document.body.append(box);
    timer = setTimeout(next, 9000);
  };
  return {
    show(entries: Observation[] = []) {
      for (const entry of entries) if (!shown.has(entry.id)) {
        shown.add(entry.id);
        if (queue.length === 2) queue.shift();
        queue.push(entry);
      }
      if (!box) next();
    },
    reset() { clear(); shown.clear(); },
  };
}
