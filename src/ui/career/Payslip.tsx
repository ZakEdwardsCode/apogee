/** What the flight earned, counted up line by line, at the top of the report. */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useGame } from '@/core/store';
import { useCareer } from '@/career/state';
import { CHAPTERS, jobById } from '@/career/jobs';
import { TROPHIES } from '@/career/story';
import { Icon, cx, uiSound, useTween } from '@/ui/kit';
import { Face } from './BaseArt';
import { pounds } from './Hq';
import './career.css';

export function Payslip(): ReactNode {
  const s = useCareer((c) => c.slip), on = useCareer((c) => c.on), cash = useCareer((c) => c.cash), f = useGame((g) => g.lastFlight), [n, setN] = useState(0); const mine = on && s && f && s.flightId === f.id ? s : null, id = mine?.flightId;
  useEffect(() => { if (!id) return; setN(0); const stars = mine!.stars, t = Array.from({ length: stars }, (_, i) => window.setTimeout(() => uiSound('star'), 500 + i * 300)); const c = window.setTimeout(() => { setN(1); if (mine!.total > 0) uiSound('success'); }, 500 + stars * 300); return () => { t.forEach(clearTimeout); clearTimeout(c); }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useTween(n ? cash : mine?.before ?? cash); if (!mine) return null; const job = jobById(mine.jobId), ch = mine.chapterUp;
  return <section className="hp" aria-label="Payslip">
    {ch !== null && <div className="hp-up"><small>Chapter {ch} finished</small><h2>{CHAPTERS[ch] ? `Next stop: ${CHAPTERS[ch]!.name}` : 'You finished the career'}</h2><p>{CHAPTERS[ch] ? CHAPTERS[ch]!.line : 'There is still the rest of the base to build, and records to beat.'}</p></div>}
    <header><span className="hq-stars" aria-label={job ? `${mine.stars} of 3 stars` : undefined}>{job && [0, 1, 2].map((i) => <Icon key={i} name={i < mine.stars ? 'star' : 'starOutline'} size={34} className={cx(i < mine.stars && 'is-won is-pop')} style={{ animationDelay: `${0.5 + i * 0.3}s` } as CSSProperties} />)}{!job && <b>Test flight</b>}</span><b className="hp-cash">{pounds(shown)}</b></header>
    {mine.lines.length > 0 ? <ul>{mine.lines.map((l) => <li key={l.text} className={cx(l.cash < 0 && 'is-minus')}><span>{l.text}</span><b>{l.cash < 0 ? '−' : '+'}{pounds(Math.abs(l.cash))}</b></li>)}</ul> : job && <p className="hp-none">No pay this time. The goals are below.</p>}
    {mine.damage && <p className="hp-note"><Icon name="warning" size={18} />{mine.damage}</p>}{mine.event && <p className="hp-note"><Icon name="info" size={18} />{mine.event}</p>}
    {mine.trophies.map((t) => { const x = TROPHIES.find((q) => q.id === t); return x && <p key={t} className="hp-note is-trophy"><Icon name="trophy" size={18} /><b>{x.name}</b>{x.text}</p>; })}
    <div className="hp-nan"><Face who={mine.rex ? 'rex' : 'nan'} size={42} /><p>“{mine.rex ? 'Well flown. You have beaten my record.' : mine.quip}”</p></div>
  </section>;
}
