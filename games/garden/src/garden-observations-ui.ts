import { ObservationPacing, ordinaryObservation, ignoreObservationSuggestion, type ObservationSuggestionPort, type ObservationTarget } from './garden-observations';
import type { Garden } from './sim';

export function setupGardenObservations(suggest: ObservationSuggestionPort = ignoreObservationSuggestion) {
  const pacing = new ObservationPacing();
  const panel = document.createElement('aside');
  panel.className = 'garden-observation'; panel.hidden = true;
  const line = document.createElement('span');
  line.setAttribute('role', 'status');
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', '收起这句话');
  panel.append(line, close); document.body.append(panel);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hide = () => { panel.hidden = true; line.textContent = ''; clearTimeout(timer); };
  close.onclick = hide;
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  return {
    hide,
    reset() { hide(); pacing.reset(); },
    observe(g: Garden, target: ObservationTarget, now: number, motion: (kind: 'sniff' | 'glance') => boolean) {
      const observation = ordinaryObservation(g, target, now);
      if (!observation || !pacing.ready(performance.now())) return;
      // Door text must describe an action actually performed. Other observations stand alone.
      const performed = observation.motion && motion(observation.motion);
      if (observation.motion === 'glance' && !performed) return;
      pacing.take(performance.now());
      hide(); line.textContent = observation.line; panel.hidden = false;
      timer = setTimeout(hide, 6500);
      // Optional transport failure must never interrupt garden controls.
      try { void Promise.resolve(suggest(target)).catch(() => {}); } catch { /* suggestions are disposable */ }
    },
  };
}
