import { ObservationPacing, ordinaryObservation, ignoreObservationSuggestion, type ObservationSuggestionPort, type ObservationTarget } from './garden-observations';
import type { Narration } from './observations-ui';
import type { Garden } from './sim';

/** The shared narration (observations-ui.ts); this module only decides what to say and how often. */
export interface NarrationSink { show(entries: Narration[]): void; hide(): void; readonly busy: boolean }

export function setupGardenObservations(narration: NarrationSink, suggest: ObservationSuggestionPort = ignoreObservationSuggestion) {
  const pacing = new ObservationPacing();
  let n = 0;
  return {
    hide: () => narration.hide(),
    reset() { pacing.reset(); },
    observe(g: Garden, target: ObservationTarget, now: number, motion: (kind: 'sniff') => boolean) {
      const observation = ordinaryObservation(g, target, now);
      // a line already on screen (a server observation, the dog…) keeps the floor
      if (!observation || narration.busy || !pacing.ready(performance.now())) return;
      // The dog joins in with a short sniff if it is idle nearby; the line stands on its own either way.
      if (observation.motion) motion(observation.motion);
      pacing.take(performance.now());
      narration.show([{ id: `look:${++n}`, text: observation.line }]);
      // Optional transport failure must never interrupt garden controls.
      try { void Promise.resolve(suggest(target)).catch(() => {}); } catch { /* suggestions are disposable */ }
    },
  };
}
