// Ephemeral presentation only. No story catalogue, reward, Note, or saved discovery state.
export const ORDINARY_FINDS = [
  '它叼来一片卷边的叶子，轻轻放下，又闻了闻。',
  '它带回一颗圆石子。石子还带着一点泥土。',
  '它叼来一小截枯枝，放下后便去看别处了。',
] as const;

/** BD-283 integration seam: deliver only text already authorized for this member.
 * receiptId identifies this presentation (a later reunion gets a new receipt).
 * This is NOT an observation request or proof of a permanent discovery.
 */
export interface DogFindDelivery {
  receiptId: string;
  memberId: string;
  gardenCode: string;
  text: string;
}

export class DogFindSession {
  private scope = '';
  private memberId = '';
  private gardenCode = '';
  private elapsed = 0;
  private nextAt = 90;
  private ordinaryCount = 0;
  private receipts = new Set<string>();

  setScope(gardenCode: string, memberId: string): boolean {
    const scope = JSON.stringify([gardenCode, memberId]);
    if (scope === this.scope) return false;
    this.scope = scope; this.memberId = memberId; this.gardenCode = gardenCode;
    this.elapsed = 0; this.nextAt = 90; this.ordinaryCount = 0; this.receipts.clear();
    return true;
  }

  advance(seconds: number) { this.elapsed += Math.max(0, Math.min(seconds, 0.1)); }

  ordinary(random: () => number): string | null {
    if (!this.gardenCode || this.elapsed < this.nextAt || this.ordinaryCount >= 3) return null;
    // At most one roll per eight minutes of foreground play, never every frame.
    this.nextAt = this.elapsed + 8 * 60;
    if (random() >= 0.35) return null;
    this.ordinaryCount++;
    return ORDINARY_FINDS[Math.floor(random() * ORDINARY_FINDS.length) % ORDINARY_FINDS.length];
  }

  accept(delivery: DogFindDelivery): string | null {
    if (!this.gardenCode || delivery.gardenCode !== this.gardenCode || delivery.memberId !== this.memberId ||
      !delivery.receiptId || this.receipts.has(delivery.receiptId) || !delivery.text.trim() || delivery.text.length > 500) return null;
    this.receipts.add(delivery.receiptId);
    return delivery.text;
  }
}
