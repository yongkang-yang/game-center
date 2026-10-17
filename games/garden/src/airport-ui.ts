import type { Garden } from './sim';
import { RUNWAYS } from './islands';
import { airportOpened, isBuilt, projectOf } from './expansion';
import { addNeeds } from './needs';

export function setupAirport(ctx: {
  garden: () => Garden | null; openInfo: (body: () => string) => void;
  visit: () => void; replay: () => void; construction: () => void;
}) {
  const visible = (g: Garden) => RUNWAYS.some(id => g.islands.some(i => i.id === id))
    || !!g.expansion.site && RUNWAYS.some(id => id === projectOf(g.expansion.site!.project)?.island);
  const show = () => ctx.openInfo(() => {
    const g = ctx.garden(); if (!g || !visible(g)) return '';
    const opening = airportOpened(g), count = [1, 2, 3].filter(n => isBuilt(g, `runway_${n}` as 'runway_1')).length;
    return `<h3>云间跑道 <small>${count} / 3 段</small></h3>
      <p>${opening ? `跑道通航啦 · ${new Date(opening.at).toLocaleDateString('zh-CN')}` : '每段各自放奠基石、送材料，三段接成一条跑道。'}</p>
      <div class="btns"><button class="pill" data-airport="visit">靠近看看</button>${opening ? '<button class="primary" data-airport="replay">重看第一次起降</button>' : '<button class="primary" data-airport="build">查看建设</button>'}</div>
      ${opening ? '<p class="muted">错过当天也能重看；纪念日期不会改变。</p>' : ''}`;
  });
  document.addEventListener('click', e => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-airport]');
    if (!button || button.disabled) return;
    if (button.dataset.airport === 'visit') ctx.visit();
    if (button.dataset.airport === 'replay') { ctx.visit(); ctx.replay(); }
    if (button.dataset.airport === 'build') ctx.construction();
  });
  addNeeds(() => {
    const g = ctx.garden();
    return g && visible(g) ? [{ id: 'airport', tone: '' as const, priority: 8, text: airportOpened(g) ? '✈ 云间跑道 · 看看通航纪念' : '✈ 云间跑道 · 查看建设', run: show }] : [];
  });
  return { show };
}
