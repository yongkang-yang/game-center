import { DogFindSession, type DogFindDelivery } from './dog-finds';
import type { NarrationSink } from './garden-observations-ui';
import type { Dog } from './scene/dog';

const TEASER = '小狗在身旁放下了什么。';

/** Things the dog brings back, shown through the shared narration as a teaser with a 「看看」 button. */
export function setupDogFinds(dog: Dog, narration: NarrationSink) {
  const session = new DogFindSession();
  let n = 0;
  const show = (line: string) => narration.show([{ id: `find:${++n}`, teaser: TEASER, text: line }]);
  dog.onFindSniff = () => {
    // never cut in on a line that is already showing
    if (narration.busy || document.hidden) return;
    const line = session.ordinary(Math.random);
    if (line) dog.returnFind(() => { if (!document.hidden && !narration.busy) show(line); });
  };
  return {
    sync(gardenCode: string, memberId: string) {
      if (session.setScope(gardenCode, memberId)) dog.cancelFind();
    },
    advance(seconds: number) { if (!document.hidden) session.advance(seconds); },
    /** Reserved for BD-283's authenticated personal response adapter. No caller yet. */
    deliver(delivery: DogFindDelivery) {
      if (narration.busy || document.hidden) return false;
      const line = session.accept(delivery);
      if (!line) return false;
      show(line); return true;
    },
  };
}
