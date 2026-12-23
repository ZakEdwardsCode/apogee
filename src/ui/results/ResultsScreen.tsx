import { useEffect, type ReactNode } from 'react';
import { emit, useGame } from '@/core/store';
import type { FlightRecord } from '@/core/types';
import { Button, EquationToggle, cx, useMedia } from '@/ui/kit';
import { FlightReport } from './FlightReport';
import { openReplayFor, useReplay } from './replay';
import { ReplayBar, useReplayClock } from './ReplayDriver';
import './results.css';

/** Mount while phase === 'results'. The picture stays visible beside the report; "Watch replay" folds the report away. */
export function ResultsScreen(): ReactNode {
  const flight = useGame((s) => s.lastFlight), a = useGame((s) => s.analysis), design = useGame((s) => s.design), full = useReplay((s) => s.fullscreen), small = useMedia('(max-width: 720px)');
  useReplayClock();
  useEffect(() => { openReplayFor(flight); return () => openReplayFor(null); }, [flight]);
  if (!flight) return null;
  // the forecast only applies if the workshop still holds the rocket that flew
  const same = design.id === flight.design.id && design.updatedAt === flight.design.updatedAt;
  return (
    <div className={cx('ak-root ar-results', small && 'is-small', full && 'is-replay')}>
      {full ? <ReplayBar bar /> : (
        <section className="ak-card ar-panel" aria-label="Flight report">
          <div className="ar-func"><EquationToggle /></div>
          <div className="ar-scroll ak-scroll"><FlightReport flight={flight} predicted={same ? a?.predicted : null} /></div>
          <footer className="ar-actions"><Button variant="primary" size={small ? 'm' : 'l'} icon="rocket" onClick={() => emit('relaunch')}>Fly again</Button><Button size={small ? 'm' : 'l'} icon="settings" onClick={() => emit('go', { phase: 'workshop' })}>{small ? 'Workshop' : 'Back to the workshop'}</Button><Button size={small ? 'm' : 'l'} variant="quiet" icon="replay" onClick={() => watchReplay(flight)}>{small ? 'Replay' : 'Watch replay'}</Button></footer>
        </section>)}
    </div>
  );
}
export function watchReplay(flight: FlightRecord): void {
  openReplayFor(flight); useReplay.setState({ t: 0, playing: true, rate: 1, fullscreen: true }); emit('replay', { flight });
}
