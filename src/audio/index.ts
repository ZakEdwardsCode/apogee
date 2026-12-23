/** Web Audio front end. Nothing sounds, and nothing is created, until `unlock()` is called from a click or key press. */
import type { IAudio } from '../core/contracts';
import type { SiteId } from '../core/types';
import { AudioCore } from './core';
import type { Mood } from './music';
import type { Handling } from './oneshots';

export type { Mood } from './music';
export type { Handling } from './oneshots';
export { AudioCore } from './core';

let core: AudioCore | null = null, live: AudioContext | null = null;
let vol: [number, number] = [.8, .5], place: SiteId | 'workshop' | null = null, wind = 0, mood: Mood | null = null, autoMood: Mood = 'none';

const sync = (): void => { if (!core) return; core.volume(...vol); core.place(place, wind); core.music(mood ?? autoMood); };

/** Choose the music. Left alone, it follows `ambience()`: workshop music indoors, field music at a launch site. null = back to that. */
export function music(m: Mood | null): void { mood = m; core?.music(m ?? autoMood); }
/** Extra sounds for carrying the rail and rocket about. */
export function handling(s: Handling): void { if (live?.state === 'running') core?.handling(s); }
/** Optional launch siren. */
export function siren(on: boolean): void { core?.siren(on); }

const ready = (): AudioCore | null => (live && live.state === 'running' ? core : null);

export const audio: IAudio = {
  unlock() {
    if (!live) {
      try { live = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
      core = new AudioCore(live, (Date.now() & 0xffff) + 1); sync();
      setInterval(() => { if (live?.state === 'running') core?.tick(); }, 120);
      document.addEventListener('visibilitychange', () => { if (!live) return; if (document.hidden) void live.suspend(); else void live.resume(); });
    }
    if (live.state !== 'running' && !document.hidden) void live.resume();
  },
  setVolume(master, m) { vol = [master, m]; core?.volume(master, m); },
  ui(s) { ready()?.ui(s); },
  footstep(s) { ready()?.footstep(s); },
  countdown(n) { ready()?.countdown(n); },
  ambience(site, windSpeed) {
    place = site; wind = windSpeed; autoMood = site === 'workshop' ? 'workshop' : site ? 'field' : 'none';
    if (core) { core.place(site, windSpeed); if (mood === null) core.music(autoMood); }
  },
  engine(s) { if (s) ready()?.engine(s); else core?.engine(null); },
  event(e, distance) { ready()?.event(e, distance); },
};
