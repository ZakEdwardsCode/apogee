/**
 * The picture settings for our Xbox app on a Series S, in one place. Phones and computers never read these.
 * The rule: all the detail, none of the grit. Nothing is speckled to hide a shortcut, nothing is sharpened (see calm.ts), and edges and fading are smoothed by the chip's own four samples a pixel.
 */
import { isXboxApp } from './guard';

export const CONSOLE = isXboxApp() || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tv'));

/** near cascade, then one RATIO times wider; beyond that the ground's own baked shadows carry on */
export const CONSOLE_SHADOW = { size: 2048, count: 2, ratio: 8 };
export const CONSOLE_CLOUDS = { scale: 0.4, steps: 44, light: 3, rays: 170e3 };
