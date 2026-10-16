import { DogFindSession, type DogFindDelivery } from './dog-finds';
import type { Dog } from './scene/dog';

export function setupDogFinds(dog: Dog) {
  const session = new DogFindSession();
  const card = document.createElement('aside');
  card.className = 'dog-find'; card.hidden = true;
  card.setAttribute('aria-label', '小狗带回的东西');
  const summary = document.createElement('span');
  summary.textContent = '小狗在身旁放下了什么。';
  const look = document.createElement('button'); look.textContent = '看看'; look.className = 'pill small';
  const close = document.createElement('button'); close.textContent = '关闭'; close.className = 'pill small';
  close.setAttribute('aria-label', '忽略小狗带回的东西');
  const text = document.createElement('p'); text.hidden = true;
  card.append(summary, look, close, text); document.body.append(card);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hide = () => { card.hidden = true; clearTimeout(timer); };
  close.onclick = hide;
  look.onclick = () => { text.hidden = false; look.hidden = true; clearTimeout(timer); timer = setTimeout(hide, 30_000); };
  function show(line: string) {
    hide(); text.textContent = line; text.hidden = true; look.hidden = false;
    card.hidden = false; timer = setTimeout(hide, 20_000);
  }
  dog.onFindSniff = () => {
    if (!card.hidden || document.hidden) return;
    const line = session.ordinary(Math.random);
    if (line) dog.returnFind(() => { if (!document.hidden && card.hidden) show(line); });
  };
  return {
    sync(gardenCode: string, memberId: string) {
      if (session.setScope(gardenCode, memberId)) { hide(); dog.cancelFind(); }
    },
    advance(seconds: number) { if (!document.hidden) session.advance(seconds); },
    /** Reserved for BD-283's authenticated personal response adapter. No caller yet. */
    deliver(delivery: DogFindDelivery) {
      if (!card.hidden || document.hidden) return false;
      const line = session.accept(delivery);
      if (!line) return false;
      show(line); return true;
    },
  };
}
