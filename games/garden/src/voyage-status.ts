// One line about a craft on its way, matching what the scene shows: under way first, then at the berth handling cargo.
import type { Voyage } from './lighthouse-freight';
import { stockText } from './materials';
import { lanePhase, type Lane } from './vehicle-lanes';

const minutes = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} 分钟`;
export function voyageStatus(lane: Lane, v: Voyage, now: number, heading: string, berth: string) {
  const cargo = stockText(v.cargo) || '空载调位';
  if (v.settledAt !== undefined || now >= v.arrivesAt) return `停在${berth} · ${cargo} · 等接收的一方腾出空间`;
  return lanePhase(lane, v, now) === 'sailing' ? `${heading} · ${cargo} · 约 ${minutes(v.arrivesAt - now)}后装卸完`
    : `停靠${berth}，正在装卸 · ${cargo} · 还要 ${minutes(v.arrivesAt - now)}`;
}
