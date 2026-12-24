import { useState, type ReactNode } from 'react';
import { makeLaunch, set, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { Button, Icon, PartTag, Sheet, cx, uiSound } from '@/ui/kit';
import { MISSIONS, type Mission } from './missions';
import { useProgress } from './progress';
import './missions.css';

export function Stars({ n, size = 18, label = true }: { n: number; size?: number; label?: boolean }): ReactNode {
  return <span className="am-stars" role={label ? 'img' : undefined} aria-label={label ? `${n} of 3 stars` : undefined}>{[0, 1, 2].map((i) => <Icon key={i} name={i < n ? 'star' : 'starOutline'} size={size} className={i < n ? 'is-won' : ''} />)}</span>;
}
const CHAPTERS = [...new Set(MISSIONS.map((m) => m.chapter))];
export const missionNumber = (m: Mission): string => m.id.startsWith('c:') ? 'JOB' : `M${String(MISSIONS.indexOf(m) + 1).padStart(2, '0')}`;

/** Takes the mission on and moves the launch to where it needs to be. */
export function chooseMission(m: Mission | null): void {
  set((s) => {
    if (!m) return { missionId: null };
    const launch = m.site && m.site !== s.launch.site ? makeLaunch(m.site) : { ...s.launch, weather: { ...s.launch.weather } };
    if (m.wind) launch.weather.windSpeed = Math.max(m.wind, m.id === 'first-light' ? 0 : launch.weather.windSpeed);
    return { missionId: m.id, launch };
  });
}

/** Compact list for the site screen. It has no card of its own: put it in one. */
export function MissionPicker({ className, onChoose }: { className?: string; onChoose?: (m: Mission | null) => void }): ReactNode {
  const chosen = useGame((s) => s.missionId), progress = useProgress();
  const next = MISSIONS.find((m) => !progress.missions[m.id]?.stars) ?? null;
  const [open, setOpen] = useState<string | null>(chosen);
  const pick = (m: Mission | null): void => { uiSound('snap'); setOpen(m?.id ?? null); chooseMission(m); onChoose?.(m); };
  return (
    <div className={cx('am-picker', className)}>
      <button type="button" className={cx('am-free', !chosen && 'is-on')} aria-pressed={!chosen} onClick={() => pick(null)}><Icon name="rocket" /><span><b>Free flight</b><small>No goals. Go anywhere, try anything.</small></span>{!chosen && <Icon name="check" />}</button>
      {CHAPTERS.map((c) => (
        <section key={c}><h3>{c}</h3><ul>{MISSIONS.filter((m) => m.chapter === c).map((m) => {
          const on = chosen === m.id, stars = progress.missions[m.id]?.stars ?? 0;
          return <li key={m.id} className={cx(on && 'is-on')}>
            <button type="button" aria-expanded={open === m.id} aria-pressed={on} onClick={() => pick(m)}><PartTag on={on}>{missionNumber(m)}</PartTag><span>{m.title}{next === m && !on && <em>Next up</em>}</span><Stars n={stars} /></button>
            {open === m.id && on && <MissionBrief m={m} />}
          </li>; })}</ul></section>))}
    </div>
  );
}
export function MissionBrief({ m }: { m: Mission }): ReactNode {
  return (
    <div className="am-brief"><p>{m.brief}</p>
      <ol>{m.stars.map((g, i) => <li key={i}><Icon name="starOutline" size={16} />{g.text}</li>)}</ol>
      {m.constraints.length > 0 && <p className="am-rules"><b>Rules</b> {m.constraints.map((c) => c.text).join('. ')}.</p>}
      <p className="am-hint"><Icon name="tip" size={18} />{m.hint}</p></div>
  );
}

/** Big grid of every mission, for the logbook. */
export function MissionBoard({ onStart }: { onStart: (m: Mission) => void }): ReactNode {
  const progress = useProgress(), total = Object.values(progress.missions).reduce((s, m) => s + m.stars, 0);
  const [open, setOpen] = useState<Mission | null>(null);
  const won = open ? progress.missions[open.id]?.stars ?? 0 : 0;
  return (
    <div className="am-board">
      <p className="am-total"><Icon name="star" size={26} /><b>{total}</b> of {MISSIONS.length * 3} stars</p>
      {CHAPTERS.map((c) => <section key={c}><h3>{c}</h3><div className="am-grid">{MISSIONS.filter((m) => m.chapter === c).map((m) => {
        const stars = progress.missions[m.id]?.stars ?? 0;
        return <article key={m.id} className={cx('am-tile', stars === 3 && 'is-full')}>
          <button type="button" aria-haspopup="dialog" onClick={() => { uiSound('tap'); setOpen(m); }}><span className="am-tile-top"><PartTag>{missionNumber(m)}</PartTag><Stars n={stars} size={20} /></span><b>{m.title}</b><small>{m.site ? SITES[m.site].name : 'Any site'}</small></button>
        </article>; })}</div></section>)}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''}
        footer={open && <Button variant="primary" size="l" block icon="rocket" onClick={() => { onStart(open); setOpen(null); }}>{won ? 'Fly it again' : 'Take it on'}</Button>}>
        {open && <><p className="am-where"><PartTag>{missionNumber(open)}</PartTag>{open.site ? SITES[open.site].name : 'Any site'}<Stars n={won} size={22} /></p><MissionBrief m={open} /></>}</Sheet>
    </div>
  );
}
