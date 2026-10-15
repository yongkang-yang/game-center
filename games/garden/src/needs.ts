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
let current: Need[] = [];

/** Renders the chips into `host` (only touching the DOM when something changed). */
export function renderNeeds(host: HTMLElement) {
  current = providers.flatMap((p) => p()).sort((a, b) => b.priority - a.priority);
  const html = current.map((n) => `<button class="chip${n.tone ? ' ' + n.tone : ''}" data-need="${esc(n.id)}">${esc(n.text)}</button>`).join('');
  if (host.innerHTML !== html) host.innerHTML = html;
}

export function bindNeeds(host: HTMLElement) {
  host.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-need]');
    current.find((n) => n.id === b?.dataset.need)?.run();
  });
}
