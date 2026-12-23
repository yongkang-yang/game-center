// 「花园需要你」: everything that wants a hand right now, as one list of chips under the garden's name —
// so opening the garden tells you what to do. Each system adds a provider (flowers today; farm animals,
// materials and factories later) and the chips are sorted by how much they matter.
export type NeedTone = '' | 'warn' | 'love' | 'gold' | 'water';
export interface Need {
  id: string;
  text: string;      // short, with an icon in front: "💧 3 株花要浇水"
  tone: NeedTone;
  priority: number;  // higher first: urgent care > rewards waiting > invitations
  run: () => void;   // one tap does it (or opens the right place)
}
export type NeedProvider = () => Need[];

const providers: NeedProvider[] = [];
export const addNeeds = (p: NeedProvider) => { providers.push(p); };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
let current: Need[] = [], drawn = '', open = false;

/** Clear space kept under the list. */
const BOTTOM = 28;
/** Shows as many chips as the window has room for; the rest wait behind one last chip, most important first. */
function fit(host: HTMLElement) {
  const chips = [...host.querySelectorAll<HTMLElement>('[data-need]')], more = host.querySelector<HTMLElement>('[data-needs-more]');
  if (!more || !chips.length) return;
  const room = innerHeight - BOTTOM - host.getBoundingClientRect().top;
  for (const c of chips) c.hidden = false;
  more.hidden = false; host.scrollTop = 0;
  const bottom = (e: HTMLElement) => e.offsetTop + e.offsetHeight - chips[0].offsetTop;
  const all = bottom(chips.at(-1)!), step = all / chips.length;
  if (all <= room) { more.hidden = true; host.style.maxHeight = ''; host.classList.remove('open'); return; }
  host.classList.toggle('open', open); host.style.maxHeight = open ? `${Math.floor(room)}px` : '';
  more.setAttribute('aria-expanded', String(open));
  if (open) { more.textContent = '收起'; return; }
  let hidden = 0;
  for (const c of chips) if (bottom(c) > room - step) { c.hidden = true; hidden++; }
  more.textContent = `还有 ${hidden} 条`;
}

/** Renders the chips into `host` (only touching the DOM when something changed). */
export function renderNeeds(host: HTMLElement) {
  current = providers.flatMap((p) => p()).sort((a, b) => b.priority - a.priority);
  const html = current.map((n) => `<button class="chip${n.tone ? ' ' + n.tone : ''}" data-need="${esc(n.id)}">${esc(n.text)}</button>`).join('');
  const key = `${html}|${open}|${globalThis.innerHeight}`;
  if (key === drawn && host.childElementCount) return;
  drawn = key; const at = host.scrollTop;
  host.innerHTML = html + '<button class="chip more" data-needs-more hidden></button>';
  if (globalThis.innerHeight) { fit(host); host.scrollTop = at; }
}

export function bindNeeds(host: HTMLElement) {
  globalThis.addEventListener?.('resize', () => renderNeeds(host));
  host.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-need], [data-needs-more]');
    if (b?.dataset.needsMore !== undefined) { open = !open; renderNeeds(host); return; }
    current.find((n) => n.id === b?.dataset.need)?.run();
  });
}
