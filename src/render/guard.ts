/** Remembers when a device dropped the picture, so the next start asks less of it. */
import type { Quality } from '@/core/contracts';

const TIERS: Quality[] = ['low', 'medium', 'high', 'ultra'], DAY = 864e5;
interface Kept { /** never above this */ max?: Quality; /** smaller textures as well */ lite?: boolean; at?: number; /** set while something big is loading */ busy?: Quality; /** times of the latest drops */ drops?: number[] }
export const isXbox = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean => /Xbox/i.test(ua);
/** our own app on the console: it has the whole machine, unlike the browser there */
export const isXboxApp = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean => /ApogeeXbox/.test(ua);
/** our app says how much memory the console gives it, in MB. 0 when nobody said. As an App it gets 1000, as a Game 5000. */
export const room = (q = typeof location === 'undefined' ? '' : location.search): number => Number(new URLSearchParams(q).get('room')) || 0;
export const cramped = (): boolean => isXboxApp() && room() > 0 && room() < 2000;
/** what went wrong as an App says nothing about how it does as a Game */
const KEY = !isXboxApp() ? 'apogee.gpu2' : cramped() ? 'apogee.gpu3.app' : 'apogee.gpu3';
const read = (): Kept => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kept; } catch { return {}; } };
const write = (k: Kept): void => { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* private mode */ } };
/** pure, so it can be tested: what to allow after a drop at `q` */
export function stepDown(k: Kept, q: Quality, now: number): Kept { const i = TIERS.indexOf(q); return { max: TIERS[Math.max(0, i - 1)], lite: k.lite || i === 0, at: now, drops: [...(k.drops ?? []), now].slice(-5) }; }

const trail: string[] = [];
export const guard = {
  /** the page ended without a goodbye while loading: count it as a drop */
  open(): void { const k = read(); if (k.busy) write(k.busy === 'low' && !k.at ? { at: Date.now() } /* once may just be the console being switched off */ : stepDown(k, k.busy, Date.now())); else if (k.at && Date.now() - k.at > (isXbox() ? 14 : 1) * DAY) write({}); },
  dropped(q: Quality): void { write(stepDown(read(), q, Date.now())); },
  cap(q: Quality): Quality { const m = read().max; return m && TIERS.indexOf(m) < TIERS.indexOf(q) ? m : q; },
  /** a device with little room: keep one place in memory at a time */
  lean(): boolean { return (isXbox() && !isXboxApp()) || cramped() || !!read().max; },
  /** longest side of a picture on the graphics chip, or 0 for no limit */
  textures(): number { return read().lite ? 512 : guard.lean() ? 1024 : 0; },
  /** dropped in the last few minutes: browsers then refuse new pictures for a while */
  recent(): boolean { const k = read(); return !!k.at && Date.now() - k.at < 6 * 60_000; },
  /** it keeps happening, so stop reopening by itself */
  looping(): boolean { return (read().drops ?? []).filter((t) => Date.now() - t < 10 * 60_000).length > (isXbox() && !isXboxApp() ? 1 : 3); }, // a console's browser gives up on pictures altogether after a few, until it is restarted
  /** where we are, for the report */
  mark(at: string): void { trail.push(`${at}@${Math.round(performance.now())}`); },
  /** consoles only: says how it went, so it can be fixed without one here. Nothing about the player. */
  report(kind: string, more: object = {}): void { if (!isXbox()) return; try { void fetch('/api/report', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app: 'apogee', kind, ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, room: room(), trail: trail.slice(-30), kept: read(), mem: (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory?.usedJSHeapSize, pads: navigator.getGamepads?.().filter(Boolean).length, ...more }) }).catch(() => { /* never in the way */ }); } catch { /* never in the way */ } },
  /** only consoles are watched this way: elsewhere closing a page mid-load is ordinary */
  busy(q: Quality | null): void { if (!isXbox()) return; const k = read(); if (q) k.busy = q; else delete k.busy; write(k); },
  /** chosen by hand, so forget the past */
  forget(): void { write({}); },
};
