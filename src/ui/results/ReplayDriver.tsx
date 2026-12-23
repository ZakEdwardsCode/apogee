import { useEffect, type ReactNode } from 'react';
import { emit } from '@/core/store';
import { Icon, IconButton, Segmented, cx, uiSound, useMedia } from '@/ui/kit';
import { liveAltitude, Num, signedClock, useScale } from '../flight/bits';
import { EVENT_NAMES, evTone } from '../flight/events';
import { useGame } from '@/core/store';
import { advanceReplay, flightEnd, scrub, togglePlay, useReplay, valueAt } from './replay';

/** Keeps the replay clock ticking while something is playing. */
export function useReplayClock(): void {
  const playing = useReplay((s) => s.playing);
  useEffect(() => {
    if (!playing) return; let id = 0, last = performance.now();
    const f = (now: number): void => { advanceReplay(Math.min(0.1, (now - last) / 1000)); last = now; id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  }, [playing]);
}

/** Film-strip control. `bar` = across the bottom of the full-screen replay; otherwise a slim row for the report. */
export function ReplayBar({ bar }: { bar?: boolean }): ReactNode {
  const { flight, t, playing, rate } = useReplay(); const small = useMedia('(max-width: 720px)'), imperial = useGame((s) => s.settings.imperial), scale = useScale();
  if (!flight) return null;
  const end = flightEnd(flight), k = t / end, tl = flight.telemetry, alt = liveAltitude(valueAt(tl, 'altitude', t), imperial), sp = scale('speed');
  const strip = (
    <div className="ar-strip">
      <div className="ar-strip-track"><i style={{ width: `${k * 100}%` }} />{flight.events.filter((e) => e.bodyId === 0 && e.t <= end).map((e) => <span key={e.type + e.t} className={`is-${evTone(e.type)}`} style={{ left: `${(e.t / end) * 100}%` }} title={EVENT_NAMES[e.type]} />)}</div>
      <input type="range" min={0} max={end} step={end / 1000} value={t} aria-label="Time in the flight" aria-valuetext={signedClock(t)} onChange={(e) => scrub(+e.target.value)} />
    </div>);
  const play = <button type="button" className="ar-play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { uiSound('tap'); togglePlay(); }}><Icon name={playing ? 'pause' : 'play'} size={24} /></button>;
  if (!bar) return <div className="ar-replay-row">{play}{strip}<time>{signedClock(t)}</time></div>;
  return (
    <div className={cx('ak-card ar-replaybar', small && 'is-small')}>
      <div className="ar-replaybar-top">{play}{strip}<IconButton icon="close" label="Back to the report" variant="plain" onClick={() => { useReplay.setState({ fullscreen: false, playing: false }); emit('exitReplay'); }} /></div>
      <div className="ar-replaybar-low"><Num v={t} dp={1} unit="s" ch={6} /><Num v={alt.v} dp={alt.dp} unit={alt.unit} ch={6} /><Num v={valueAt(tl, 'speed', t) * sp.mul} unit={sp.unit} ch={5} />
        <Segmented label="Replay speed" value={String(rate)} onChange={(v) => useReplay.setState({ rate: +v })} options={[{ id: '0.25', label: '¼×' }, { id: '1', label: '1×' }, { id: '4', label: '4×' }, { id: '16', label: '16×' }]} /></div>
    </div>
  );
}
