/** The launch box on the Xbox: a last look, lift the cover, press the button, count. */
import { useEffect, useState, type ReactNode } from 'react';
import { emit, set, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { missionById } from '@/ui/missions/missions';
import { safeDistance, useFieldInfo } from '@/ui/field/state';
import { Icon, cx, uiSound, useFormat } from '@/ui/kit';
import { Glyph, Hints } from '../Glyph';
import { usePad } from '../pad';
import { clear, useSheets } from './Pause';
import './Field.css';

export function ArmedTv(): ReactNode {
  const n = useGame((s) => s.countdown), counting = n !== null, [open, setOpen] = useState(false), { menu, view, sheet } = useSheets(); useEffect(() => { if (counting) setOpen(false); }, [counting]);
  usePad({
    menu, view, a: () => { if (!clear() || counting) return; if (!open) { uiSound('open'); setOpen(true); } else emit('startCountdown'); },
    b: () => { if (!clear()) return; if (counting) emit('abort'); else if (open) { uiSound('close'); setOpen(false); } else { uiSound('tap'); set({ phase: 'field', fieldStep: 'walkBack' }); } },
  });
  return <div className="tf">{counting ? <Count n={n} /> : <Checks />}
    {!counting && <div className={cx('tf-now', open && 'is-hot')} key={String(open)} role="status"><Glyph b="a" /><b>{open ? 'Launch' : 'Lift the safety cover'}</b>{open && <span>Starts the countdown</span>}</div>}
    <div className="tf-foot"><Hints of={counting ? [['b', 'Stop the countdown'], ['menu', 'Pause']] : [['b', open ? 'Close the cover' : 'Back to the field'], ['view', 'The sums'], ['menu', 'Pause']]} /></div>{sheet}</div>;
}
function Count({ n }: { n: number }): ReactNode { const s = Math.max(0, Math.ceil(n)); return <div className="tf-count" role="timer" aria-live="assertive"><small>{s ? 'Launch in' : 'Ignition'}</small>{s > 0 && <b key={s}>{s}</b>}</div>; }
function Checks(): ReactNode {
  const l = useGame((s) => s.launch), d = useGame((s) => s.design), a = useGame((s) => s.analysis), dist = useFieldInfo((s) => s.distance), job = missionById(useGame((s) => s.missionId)), fmt = useFormat();
  const safe = safeDistance(a, d.stages.map((s) => s.cluster)), air = SITES[l.site].atmosphere !== null, twr = a?.stages[0]?.twr, st = a?.stages[0]?.stability, danger = a?.warnings.find((w) => w.level === 'danger'), chute = !!d.recovery.main || !!d.recovery.drogue, m = (v: number): string => fmt(v, 'altitude', { dp: 0 }).text;
  const list: [boolean, string, string][] = [
    [true, 'Rail', l.tilt < 0.005 ? 'Straight up' : `${((l.tilt * 180) / Math.PI).toFixed(1)}° lean`],
    [twr === undefined || twr > 2, 'Push', twr === undefined ? 'Not known' : `${twr.toFixed(1)} times its weight`],
    [st === undefined || st >= 1 || !air || d.control.type === 'tvc', 'Balance', !air ? 'No air to mind' : st === undefined ? 'Not known' : `${st.toFixed(1)} calibres`],
    [!air || chute, 'Parachute', !air ? 'No use here' : chute ? 'Packed' : 'None fitted'],
    [dist === null || dist >= safe, 'You', dist === null ? `Stay ${m(safe)} back` : `${m(dist)} away`],
  ];
  return <section className="tf-checks" aria-label="Last checks"><h1>{d.name || 'Your rocket'}</h1><ul>{list.map(([ok, k, v]) => <li key={k} className={cx(!ok && 'is-off')}><Icon name={ok ? 'check' : 'warning'} size={24} /><span>{k}</span><b>{v}</b></li>)}</ul>
    {danger ? <p className="is-bad">{danger.text}</p> : job && <div className="tf-goals"><h2>{job.title}</h2>{job.stars.map((g, i) => <p key={i}><Icon name="starOutline" size={20} />{g.text}</p>)}</div>}</section>;
}
