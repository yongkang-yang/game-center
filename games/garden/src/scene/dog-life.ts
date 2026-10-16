/** Client presentation habits only. Never evidence of a witnessed story event. */
export type LifePoint = { x: number; z: number };
type Habits = { bed?: LifePoint; oldBed?: LifePoint & { at: number }; next: number; visits: Record<string, number> };
export interface HabitStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
const DAY = 86400000;
export class DogLife {
  private data: Habits = { next: 0, visits: {} };
  constructor(private key: string, private store?: HabitStore, private random = Math.random) {
    try {
      const d = JSON.parse(store?.getItem(key) ?? 'null');
      const point = (p: LifePoint) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
      if (d && Number.isFinite(d.next) && d.visits && typeof d.visits === 'object') {
        this.data = { next: d.next, visits: Object.fromEntries(Object.entries(d.visits).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))),
          ...(point(d.bed) ? { bed: d.bed } : {}), ...(point(d.oldBed) && Number.isFinite(d.oldBed.at) ? { oldBed: d.oldBed } : {}) };
      }
    } catch { /* Private browsing or damaged local habits: ordinary life continues. */ }
  }
  private save() { try { this.store?.setItem(this.key, JSON.stringify(this.data)); } catch { /* optional */ } }
  /** Called on every render: only writes to storage when something actually changed. */
  bed(at: LifePoint, now: number) {
    const before = JSON.stringify([this.data.bed, this.data.oldBed]);
    const previous = this.data.bed;
    if (previous && Math.hypot(previous.x - at.x, previous.z - at.z) > .1) this.data.oldBed = { ...previous, at: now };
    this.data.bed = { ...at };
    if (this.data.oldBed && Math.hypot(this.data.oldBed.x - at.x, this.data.oldBed.z - at.z) < .1) delete this.data.oldBed;
    if (this.data.oldBed && now - this.data.oldBed.at >= 3 * DAY) delete this.data.oldBed;
    if (JSON.stringify([this.data.bed, this.data.oldBed]) !== before) this.save();
  }
  oldBed(now: number) {
    const old = this.data.oldBed;
    return old && now >= old.at && this.random() < Math.max(0, 1 - (now - old.at) / (3 * DAY)) ? old : null;
  }
  /** Reserve before choosing a destination, suppressing repeated passes and reloads. */
  ready(now: number) {
    if (!this.data.next) { this.data.next = now + (45 + this.random() * 75) * 1000; this.save(); return false; }
    if (now < this.data.next) return false;
    this.data.next = now + (90 + this.random() * 90) * 1000; this.save(); return true;
  }
  available(id: string, now: number) { return now - (this.data.visits[id] ?? -Infinity) >= 10 * 60000; }
  visit(id: string, now: number) { this.data.visits[id] = now; this.save(); }
}
/** BD-283 adapter input. Caller must supply a currently authorized, personal cue.
 * This module neither discovers story conditions nor writes permanent facts. */
export interface DogStoryCue { token: string; point: LifePoint }
