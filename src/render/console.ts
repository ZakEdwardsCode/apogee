/**
 * The picture settings for our Xbox app on a Series S at 1920x1080, in one place. Phones and computers never read these.
 * The rule: nothing is speckled to hide a shortcut. Edges and fading are smoothed by the chip's own four samples a pixel.
 */
import { isXboxApp } from './guard';

export const CONSOLE = isXboxApp() || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tv'));

/** near cascade, then one RATIO times wider; beyond that the ground's own baked shadows carry on */
export const CONSOLE_SHADOW = { size: 2048, count: 2, ratio: 8 };
export const CONSOLE_CLOUDS = { scale: 0.4, steps: 44, light: 3, rays: 170e3 };
/** sizes the picture may drop to while the console is behind, as a share of 1920x1080 along each side */
export const STEPS = [1, 0.9, 0.82, 0.75];

/**
 * Picks a step from STEPS. The screen shows a frame every 16.7 ms or skips a whole turn, so what counts is the share of late frames,
 * not an average. It drops within a second, climbs back only after a long clean run, and waits twice as long after each climb that failed.
 */
export class Pace {
  step = 0;
  private n = 0; private late = 0; private clock = 0; private clean = 0; private wait = 15; private climbedAt = -1e9; private before = 0; private stuck = false;
  reset(): void { this.step = this.n = this.late = this.clock = this.clean = 0; this.wait = 15; this.climbedAt = -1e9; this.before = 0; this.stuck = false; }
  /** seconds since the last frame; returns the scale to draw at */
  add(dt: number): number {
    if (dt <= 0 || dt > 0.25) return STEPS[this.step]!; // loading, or the app was away
    this.clock += dt; this.n++; if (dt > 0.0205) this.late++;
    if (this.n < 45) return STEPS[this.step]!;
    const share = this.late / this.n; this.n = this.late = 0;
    if (share > 0.25) {
      this.clean = 0;
      if (this.stuck) return STEPS[this.step]!;
      if (this.step === STEPS.length - 1) {
        // the smallest picture is no smoother than the largest was: the wait is elsewhere, so be sharp instead
        if (share > this.before * 0.8) { this.stuck = true; this.step = 0; }
        return STEPS[this.step]!;
      }
      if (this.step === 0) this.before = share;
      if (this.clock - this.climbedAt < 6) this.wait = Math.min(240, this.wait * 2);
      this.step++;
    } else if (share < 0.04) {
      this.clean += 0.75;
      if (this.step > 0 && this.clean > this.wait) { this.step--; this.clean = 0; this.climbedAt = this.clock; }
    } else this.clean = 0;
    return STEPS[this.step]!;
  }
}
