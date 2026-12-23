import { useEffect, useRef, useState, type ReactNode } from 'react';
import { emit, set, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { Button, EquationToggle, Icon, cx, uiSound, useFormat, useMedia } from '@/ui/kit';
import { MissionChip } from '@/ui/missions/MissionChip';
import { safeDistance, useFieldInfo } from '../field/state';
import './overlay.css';
import './armed.css';

/** Launch console and countdown. Mount while phase === 'armed'. */
export function ArmedHud(): ReactNode {
  const n = useGame((s) => s.countdown), small = useMedia('(max-width: 720px)'), counting = n !== null;
  return (
    <div className={cx('ak-root af-armed', small && 'is-small')}>
      {!counting && <div className="af-armed-mission"><MissionChip defaultOpen={!small} /></div>}
      <div className="af-corner"><EquationToggle onPicture /></div>
      {counting ? <Count n={n} /> : <Console />}
      {counting && <div className="af-abort"><Button size="l" variant="danger" icon="abort" onClick={() => emit('abort')}>Abort</Button></div>}
    </div>
  );
}

function Count({ n }: { n: number }): ReactNode {
  const s = Math.max(0, Math.ceil(n));
  return (
    <div className="af-count" role="timer" aria-live="assertive" aria-label={s ? `${s}` : 'Ignition'}>
      <small>{s > 0 ? 'T minus' : 'Ignition'}</small>
      {s > 0 && <b key={s}>{s}</b>}
      <svg viewBox="0 0 320 8" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <rect key={i} x={i * 32.4} width={28} height={8} rx={4} opacity={i < 10 - s ? 1 : 0.34} />)}</svg>
    </div>
  );
}

function Console(): ReactNode {
  const l = useGame((s) => s.launch), d = useGame((s) => s.design), a = useGame((s) => s.analysis), dist = useFieldInfo((s) => s.distance); const fmt = useFormat();
  const [open, setOpen] = useState(false); const btn = useRef<HTMLButtonElement>(null);
  const safe = safeDistance(a, d.stages.map((s) => s.cluster)), air = SITES[l.site].atmosphere !== null, twr = a?.stages[0]?.twr, danger = a?.warnings.find((w) => w.level === 'danger');
  useEffect(() => { if (open) btn.current?.focus({ preventScroll: true }); }, [open]);
  const checks: { ok: boolean; name: string; say: string }[] = [
    { ok: true, name: 'Rail', say: l.tilt < 0.005 ? 'Straight up' : `${((l.tilt * 180) / Math.PI).toFixed(1)}° lean` },
    { ok: twr === undefined || twr > 2, name: 'Push', say: twr === undefined ? '–' : `${twr.toFixed(1)}× its weight` },
    { ok: a ? a.stages[0]!.stability >= 1 || !air || d.control.type === 'tvc' : true, name: 'Balance', say: !air ? 'No air to mind' : a ? `${a.stages[0]!.stability.toFixed(1)} calibres` : '–' },
    { ok: !air || !!d.recovery.main || !!d.recovery.drogue, name: 'Parachute', say: !air ? 'No use here' : d.recovery.main || d.recovery.drogue ? 'Packed' : 'None fitted' },
    { ok: dist === null || dist >= safe, name: 'You', say: dist === null ? `Stay ${fmt(safe, 'altitude', { dp: 0 }).text} back` : `${fmt(dist, 'altitude', { dp: 0 }).text} away` },
  ];
  const launch = (): void => { if (open) emit('startCountdown'); };
  return (
    <section className="ak-card af-console" aria-label="Launch box">
      <div className="af-console-list"><h2>{d.name || 'Your rocket'}</h2>
        <ul>{checks.map((c) => <li key={c.name} className={cx(!c.ok && 'is-off')}><Icon name={c.ok ? 'check' : 'warning'} size={20} /><span>{c.name}</span><b>{c.say}</b></li>)}</ul>
        {danger && <p className="ak-hint is-bad">{danger.text}</p>}
      </div>
      <div className="af-key">
        <div className={cx('af-switch', open && 'is-open')}>
          <button ref={btn} type="button" className="af-fire" disabled={!open} aria-label="Launch" onClick={launch}><span>Launch</span></button>
          <button type="button" className="af-cover" aria-expanded={open} aria-label={open ? 'Close the safety cover' : 'Lift the safety cover'} onClick={() => { uiSound(open ? 'close' : 'open'); setOpen(!open); }}><i /><span>Lift</span></button>
        </div>
        <p>{open ? 'Press to start the countdown' : 'Lift the cover first'}</p>
      </div>
      <Button size="s" variant="quiet" icon="arrowLeft" className="af-console-back" onClick={() => set({ phase: 'field', fieldStep: 'walkBack' })}>Back to the field</Button>
    </section>
  );
}
