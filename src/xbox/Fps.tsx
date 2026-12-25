/** Frames a second, small, top left. On unless switched off in Settings. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
const KEY = 'apogee.fps';
export const fpsOn = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setFps(on: boolean): void { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } dispatchEvent(new Event('tv:fps')); }
export function Fps(): ReactNode {
  const el = useRef<HTMLElement>(null), [on, setOn] = useState(fpsOn);
  useEffect(() => { const f = (): void => setOn(fpsOn()); addEventListener('tv:fps', f); return () => removeEventListener('tv:fps', f); }, []);
  useEffect(() => { if (!on) return; let n = 0, t0 = performance.now(), raf = 0; const f = (t: number): void => { raf = requestAnimationFrame(f); n++; if (t - t0 >= 500) { if (el.current) el.current.textContent = `${Math.round(n * 1000 / (t - t0))} FPS`; n = 0; t0 = t; } }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [on]);
  return on ? <small ref={el} className="tv-fps" aria-hidden="true" /> : null;
}
