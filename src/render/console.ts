/**
 * The picture settings for our Xbox app on a Series S, in one place. Phones and computers never read these.
 * The rule: all the detail, none of the grit. Nothing is speckled to hide a shortcut, nothing is sharpened (see calm.ts), and edges and fading are smoothed by the chip's own four samples a pixel.
 */
import { isXboxApp } from './guard';

export const CONSOLE = isXboxApp() || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tv'));

/** near cascade, then one RATIO times wider; beyond that the ground's own baked shadows carry on */
export const CONSOLE_SHADOW = { size: 2048, count: 2, ratio: 8 };
export const CONSOLE_CLOUDS = { scale: 0.4, steps: 44, light: 3, rays: 170e3 };
/**
 * Sizes the picture is drawn at, as a share of 2560x1440 along each side: 1080p, 1200p, 1300p, 1440p. The owner's rule: never under 1080p, whatever the frame rate.
 * More pixels than the television signal still count, because they are averaged down into smoother edges.
 */
export const STEPS = [0.75, 0.834, 0.9, 1];

/**
 * Picks a step from STEPS, starting at 1080p. The screen shows a frame every 16.7 ms or skips a whole turn, so what counts is the share of late frames,
 * not an average. It drops within a second, climbs only after a long clean run, and waits twice as long after each climb that failed.
 */
export class Pace {
  step = 0;
  private n = 0; private late = 0; private clock = 0; private clean = 0; private wait = 8; private climbedAt = -1e9;
  reset(): void { this.step = this.n = this.late = this.clock = this.clean = 0; this.wait = 8; this.climbedAt = -1e9; }
  /** seconds since the last frame; returns the scale to draw at */
  add(dt: number): number {
    if (dt <= 0 || dt > 0.25) return STEPS[this.step]!; // loading, or the app was away
    this.clock += dt; this.n++; if (dt > 0.0205) this.late++;
    if (this.n < 45) return STEPS[this.step]!;
    const share = this.late / this.n; this.n = this.late = 0;
    if (share > 0.25) {
      this.clean = 0;
      if (this.step > 0) { if (this.clock - this.climbedAt < 10) this.wait = Math.min(600, this.wait * 3); this.step--; }
    } else if (share < 0.04) {
      this.clean += 0.75;
      if (this.step < STEPS.length - 1 && this.clean > this.wait) { this.step++; this.clean = 0; this.climbedAt = this.clock; }
    } else this.clean = 0;
    return STEPS[this.step]!;
  }
}
