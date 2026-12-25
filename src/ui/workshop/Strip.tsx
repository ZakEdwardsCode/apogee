/** Bottom strip: five numbers that matter, live tips, and the way outside. */
import { useMemo, useState, type ReactNode } from 'react';
import { editDesign, emit, set, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { Button, Icon, IconButton, Stat, cx, openEquation, toast, useFormat, useMedia, type IconName } from '@/ui/kit';
import { useCareer } from '@/career/state';
import { LaunchCheck } from '@/ui/career';
import { fitTips, fixFor, type Tip } from './limits';
import { pickPart } from './Rail';
import { undo, useBench } from './state';

/** traffic light on a ruler. Green 1 to 3 calibres. */
export function StabilityGauge({ value, baseline, airless, compact }: { value: number; baseline?: number | null; airless?: boolean; compact?: boolean }): ReactNode {
  const F = useFormat(); const lo = -1, hi = 6; const X = (v: number): number => 4 + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 152; const word = airless ? 'No air to steer by' : value < 0 ? 'Will tumble' : value < 1 ? 'Twitchy' : value <= 3.5 ? 'Steady' : 'Turns into wind'; const tone = airless ? 'off' : value < 0 ? 'bad' : value < 1 || value > 3.5 ? 'warn' : 'good';
  const tilt = Math.max(-14, Math.min(14, (value - 2) * -4));
  return <button type="button" className={cx('ak-stat ws-stab', `is-${tone}`)} onClick={(e) => openEquation('stability', { anchor: e.currentTarget })} title="Tap to see where this number comes from">
    <span className="ak-stat-label"><i style={{ background: 'var(--q-lift)' }} />Stability<sup className="ak-f ws-f">ƒ</sup></span>
    {!compact && <svg viewBox="0 0 160 30" width="160" height="30" aria-hidden="true"><path d={`M${X(-1)} 22H${X(0) - 1}`} stroke="#e5295f" /><path d={`M${X(0) + 1} 22H${X(1) - 1}M${X(3.5) + 1} 22H${X(6)}`} stroke="#ffc61a" /><path d={`M${X(1) + 1} 22H${X(3.5) - 1}`} stroke="#17a865" />{baseline != null && Math.abs(baseline - value) > 0.03 && <path d={`M${X(baseline)} 16V28`} stroke="#8b98b3" style={{ strokeWidth: 2 }} />}<g style={{ transform: `translateX(${X(value)}px)`, transition: 'transform .3s cubic-bezier(.2,.8,.2,1)' }}><g transform={`translate(0 7) rotate(${tilt})`}><path d="M-13 0H9l5-2.500V2.500L9 0" stroke="#14213d" style={{ strokeWidth: 4 }} /></g><path d="M0 9l5 8h-10z" fill="#14213d" /></g></svg>}
    <span className="ws-stab-t"><Icon name={tone === 'good' ? 'check' : tone === 'bad' ? 'danger' : tone === 'off' ? 'info' : 'warning'} size={16} /><b>{word}</b>{!airless && <small>{F(value, 'calibre', { dp: 1 }).text}</small>}</span></button>;
}

const ICON: Record<Tip['level'], IconName> = { danger: 'danger', warn: 'warning', tip: 'tip' };
export function useTips(): Tip[] {
  const d = useGame((s) => s.design), a = useGame((s) => s.analysis);
  return useMemo(() => { const own = fitTips(d); const rest: Tip[] = (a?.warnings ?? []).map((w) => ({ ...w, fix: fixFor(w, d) })); const rank = { danger: 0, warn: 1, tip: 2 }; return [...own, ...rest].sort((x, y) => rank[x.level] - rank[y.level]); }, [d, a]);
}
export function Tips(): ReactNode {
  const tips = useTips(); const [i, setI] = useState(0); const [hidden, setHidden] = useState<string[]>([]); const list = tips.filter((t) => t.level === 'danger' || !hidden.includes(t.code)); const t = list[Math.min(i, list.length - 1)]; if (!t) return null; const n = Math.min(i, list.length - 1);
  return <div className={cx('ak-card ws-tip', `is-${t.level}`)} role="status"><Icon name={ICON[t.level]} size={24} /><p>{t.text}</p>
    {t.fix ? <Button size="s" variant="primary" onClick={() => { const f = t.fix!; editDesign(f.run); toast(`${f.label}. Done`, { kind: 'good', action: { label: 'Undo', run: undo } }); }}>{t.fix.label}</Button> : t.part && <Button size="s" onClick={() => pickPart(t.part!)}>Show me</Button>}
    {list.length > 1 && <button type="button" className="ws-next" aria-label={`Next tip, ${n + 1} of ${list.length}`} onClick={() => setI((n + 1) % list.length)}>{n + 1}/{list.length}<Icon name="right" size={16} /></button>}
    {t.level !== 'danger' && <IconButton icon="close" label="Hide this tip" variant="plain" tip={false} onClick={() => setHidden([...hidden, t.code])} />}</div>;
}

export function Strip(): ReactNode {
  const career = useCareer((c) => c.on), [check, setCheck] = useState(false);
  const a = useGame((s) => s.analysis), site = useGame((s) => s.launch.site); const b = useBench((s) => s.baseline); const phone = useMedia('(max-width: 760px), (max-height: 500px)'); const p = a?.predicted, q = b?.predicted, s = a?.stages[0], t = b?.stages[0]; const airless = !SITES[site].atmosphere; const F = useFormat();
  return <div className="ak-card ws-strip">
    <div className="ws-stats ak-scroll">
      <Stat label="Should reach" quantity="altitude" value={p?.apogee} baseline={q?.apogee} goodWhen="up" eq="coastHeight" size={phone ? 's' : 'm'} note={phone ? undefined : `from ${SITES[site].name}`} />
      <Stat label="Top speed" quantity="speed" value={p?.maxSpeed} baseline={q?.maxSpeed} goodWhen="up" eq="mach" size={phone ? 's' : 'm'} note={phone ? undefined : airless || !p ? undefined : F(p.maxMach, 'mach').text} />
      <StabilityGauge value={s?.stability ?? 0} baseline={t?.stability} airless={airless} compact={phone} />
      <Stat label="Thrust to weight" quantity="ratio" value={s?.twr} baseline={t?.twr} goodWhen="up" eq="twr" dp={1} size={phone ? 's' : 'm'} note={phone || !s ? undefined : s.twr < 1 ? 'Stuck on the pad' : s.twr < 4 ? 'A slow start' : s.twr > 25 ? 'Quite a kick' : 'Plenty'} />
      <Stat label="Weight" quantity="mass" value={a?.massWet} baseline={b?.massWet} goodWhen="down" eq="weight" size={phone ? 's' : 'm'} note={phone || !a ? undefined : `${F(a.massDry, 'mass').text} empty`} />
    </div>
    <div className="ws-strip-act">{!phone && <Button icon="data" onClick={() => useBench.setState({ data: true })}>All the numbers</Button>}<Button variant="primary" size={phone ? 'm' : 'l'} iconRight="arrowRight" onClick={() => { set({ selected: null }); if (career) setCheck(true); else emit('go', { phase: 'site' }); }}>Take it outside</Button></div><LaunchCheck open={check} onClose={() => setCheck(false)} />
  </div>;
}
