/** Shared clock for the charts and the 3-D replay. The scene reads `useReplay.getState()` every frame; the UI moves `t`. */
import { create } from 'zustand';
import type { FlightRecord, Telemetry } from '@/core/types';

export interface ReplayState {
  /** the flight being looked at, or null */
  flight: FlightRecord | null;
  /** seconds since ignition */
  t: number;
  playing: boolean;
  rate: number;
  /** true while the replay fills the screen (report folded away) */
  fullscreen: boolean;
  /** false until the player scrubs or plays, so the charts start without a crosshair on them */
  touched: boolean;
}
export const useReplay = create<ReplayState>()(() => ({ flight: null, t: 0, playing: false, rate: 1, fullscreen: false, touched: false }));

export const flightEnd = (f: FlightRecord): number => f.telemetry.t.at(-1) ?? f.summary.flightTime;

export function openReplayFor(flight: FlightRecord | null): void {
  if (useReplay.getState().flight?.id === flight?.id) return;
  useReplay.setState({ flight, t: flight ? flight.summary.timeToApogee : 0, playing: false, rate: 1, fullscreen: false, touched: false });
}
export function scrub(t: number): void {
  const { flight } = useReplay.getState();
  useReplay.setState({ t: Math.max(0, Math.min(flight ? flightEnd(flight) : t, t)), playing: false, touched: true });
}
export function togglePlay(): void {
  const s = useReplay.getState(); if (!s.flight) return;
  useReplay.setState({ playing: !s.playing, touched: true, t: !s.playing && s.t >= flightEnd(s.flight) - 0.05 ? 0 : s.t });
}
/** Moves the clock while playing. Mounted by the report; call it yourself if you show a replay without one. */
export function advanceReplay(dt: number): void {
  const s = useReplay.getState(); if (!s.playing || !s.flight) return;
  const end = flightEnd(s.flight), t = s.t + dt * s.rate;
  useReplay.setState(t >= end ? { t: end, playing: false } : { t });
}

/** index of the last sample at or before t */
export function sampleIndex(tl: Telemetry, t: number): number {
  let a = 0, b = tl.t.length - 1;
  if (b < 0) return 0;
  while (b - a > 1) { const m = (a + b) >> 1; if (tl.t[m]! <= t) a = m; else b = m; }
  return tl.t[b]! <= t ? b : a;
}
export function valueAt(tl: Telemetry, key: Exclude<keyof Telemetry, 'hz'>, t: number): number {
  const i = sampleIndex(tl, t), j = Math.min(i + 1, tl.t.length - 1), t0 = tl.t[i] ?? 0, t1 = tl.t[j] ?? 0, k = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
  return (tl[key][i] ?? 0) * (1 - k) + (tl[key][j] ?? 0) * k;
}
