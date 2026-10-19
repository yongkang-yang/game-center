// Frame pacing for the main loop: half-rate drawing while nobody touches the garden, and the
// slow-device detector that steps the picture down. Kept pure so it can be tested without a browser.

/** No input for this long → draw every other frame. */
export const IDLE_MS = 20_000;
/** A drawn frame slower than this counts as slow (the target is ~30 fps or better). */
export const SLOW_DT = 1 / 28;
const WINDOW = 240, SLOW_LIMIT = 150;

/**
 * Drawing-buffer pixel budget for high quality. A 2x laptop screen would otherwise render about
 * 5 million pixels per frame through shadows, AO and bloom (issue #71: the first seconds stuttered,
 * then the low-quality switch flashed the picture). Below the budget the full device ratio is kept.
 */
export const PIXEL_BUDGET = 2_600_000;
/** Each slow window scales the resolution by this before low quality is considered. */
export const RES_STEP = 0.8;

/** Device pixel ratio for a CSS-pixel canvas size: never above 2, the budget or below 1. */
export function pixelRatioFor(dpr: number, w: number, h: number, scale = 1, budget = PIXEL_BUDGET): number {
  const cap = Math.sqrt(budget / Math.max(1, w * h));
  return Math.max(1, Math.min(dpr || 1, 2, cap) * scale);
}

export class FramePacer {
  private skip = false;
  private sampled = 0;
  private slowFrames = 0;
  private held = 0;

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
   * Ignore the next `frames` drawn frames and start a fresh window: used while the loading screen
   * is up (models parse, shaders compile) and right after the resolution changed.
   */
  hold(frames: number) {
    this.held = frames;
    this.sampled = 0; this.slowFrames = 0;
  }

  /**
   * Feed one drawn frame; returns true once the device looks too slow for the current settings.
   * Idle half-rate frames are deliberately long, so they must not count (issue #39: they used to,
   * which switched idle desktops to low quality — camera jumped closer and the picture got brighter).
   */
  sample(dt: number, idle: boolean): boolean {
    if (this.held > 0) { this.held--; return false; }
    if (idle || dt >= 1) return false;
    this.sampled++;
    if (dt > SLOW_DT) this.slowFrames++;
    if (this.sampled < WINDOW) return false;
    const slow = this.slowFrames > SLOW_LIMIT;
    this.sampled = 0; this.slowFrames = 0;
    return slow;
  }
}
