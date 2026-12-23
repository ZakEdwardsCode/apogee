import type { IAudio } from '@/core/contracts';
type Sfx = Parameters<IAudio['ui']>[0];
let sink: (s: Sfx) => void = () => {};
/** Integration calls this once: setUiSound((s) => audio.ui(s)) */
export function setUiSound(fn: (s: Sfx) => void): void { sink = fn; }
export const uiSound = (s: Sfx): void => { try { sink(s); } catch { /* audio not unlocked yet */ } };
