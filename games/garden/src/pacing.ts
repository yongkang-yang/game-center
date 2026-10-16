// Frame pacing for the main loop: half-rate drawing while nobody touches the garden, and the
// slow-device detector that switches to low quality. Kept pure so it can be tested without a browser.

/** No input for this long → draw every other frame. */
export const IDLE_MS = 20_000;
/** A drawn frame slower than this counts as slow (the target is ~30 fps or better). */
export const SLOW_DT = 1 / 28;
const WINDOW = 240, SLOW_LIMIT = 150;

export class FramePacer {
  private skip = false;
  private sampled = 0;
  private slowFrames = 0;

  /**
   * Whether to skip drawing this frame. While idle, every other frame is skipped on purpose,
   * which doubles the time between drawn frames.
   */
  shouldSkip(idle: boolean): boolean {
    if (!idle) { this.skip = false; return false; }
    this.skip = !this.skip;
    return this.skip;
  }

  /**
   * Feed one drawn frame; returns true once the device looks too slow for high quality.
   * Idle half-rate frames are deliberately long, so they must not count (issue #39: they used to,
   * which switched idle desktops to low quality — camera jumped closer and the picture got brighter).
   */
  sample(dt: number, idle: boolean): boolean {
    if (idle || dt >= 1) return false;
    this.sampled++;
    if (dt > SLOW_DT) this.slowFrames++;
    if (this.sampled < WINDOW) return false;
    const slow = this.slowFrames > SLOW_LIMIT;
    this.sampled = 0; this.slowFrames = 0;
    return slow;
  }
}
