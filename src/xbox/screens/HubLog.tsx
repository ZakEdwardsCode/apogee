/** What has happened so far: flights, numbers, trophies, the last payslip and letters. */
import { useState, type ReactNode } from 'react';
import { letters, useCareer } from '@/career/state';
import { jobById, PEOPLE } from '@/career/jobs';
import { TROPHIES } from '@/career/story';
import { emit } from '@/core/store';
import { Icon, cx, uiSound, type IconName } from '@/ui/kit';
import { Face } from '@/ui/career/BaseArt';
import { StatsBoard } from '@/ui/career/StatsBoard';
import { Group, pounds, Strip, Tile, Won } from './HubParts';

export function LogTab(): ReactNode {
  const c = useCareer(), s = c.slip, post = letters(c).filter((l) => c.read.includes(l.id)).reverse(), [sel, setSel] = useState('flights'), l = post.find((x) => x.id === sel), none = (): void => uiSound('tap');
  const tile = (id: string, title: string, icon: IconName, foot?: ReactNode): ReactNode => <Tile key={id} title={title} pic={<Icon name={icon} size={36} />} foot={foot} onLit={() => setSel(id)} onPick={none} />;
  return <div className="xh-page xg"><div className="xg-view" key={sel}>
      {sel === 'flights' && <div className="xh-card"><h1>Every flight you have made</h1><p>Look back at launches, watch them again, compare them, and bring old rockets back to the bench. The sandbox missions are in there too.</p></div>}
      {(sel === 'numbers' || sel === 'fuel' || sel === 'places') && <div className={cx('xh-card is-wide xg-stats', `is-${sel}`)}><StatsBoard career={!!c.company} /></div>}
      {sel === 'trophies' && <div className="xg-tro">{TROPHIES.map((t) => { const on = c.trophies.includes(t.id); return <article key={t.id} className={cx(on && 'is-on')}><Icon name={on ? t.icon as IconName : 'lock'} size={26} /><span><b>{t.name}</b><small>{t.text}</small></span></article>; })}</div>}
      {sel === 'slip' && s && <div className="xh-card"><header><span><small>Last payslip</small><h1>{jobById(s.jobId)?.title ?? 'Test flight'}</h1></span>{s.jobId && <Won n={s.stars} size={34} />}</header><ul className="xc-bill">{s.lines.map((x) => <li key={x.text}><span>{x.text}</span><b>{x.cash < 0 ? '−' : '+'}{pounds(Math.abs(x.cash))}</b></li>)}<li className="is-total"><span>Altogether</span><b>{pounds(s.total)}</b></li></ul>{(s.damage ?? s.event) && <p className="xh-note">{s.damage ?? s.event}</p>}</div>}
      {l && <div className="xh-card"><header><Face who={l.who} size={96} /><span><small>{PEOPLE[l.who].role}</small><h1>{PEOPLE[l.who].name}</h1></span></header><p>{l.text}</p></div>}</div>
    <Strip label="Logbook"><Group title="Logbook"><Tile first title="Flights and rockets" tone="go" pic={<Icon name="book" size={36} />} foot="Open" onLit={() => setSel('flights')} onPick={() => { uiSound('open'); emit('go', { phase: 'logbook' }); }} />{tile('numbers', 'Your numbers', 'data')}{tile('fuel', 'Fuel and materials', 'flame')}{tile('places', 'Best at each place', 'mountains')}{tile('trophies', 'Trophies', 'trophy', `${c.trophies.length} of ${TROPHIES.length}`)}{s && tile('slip', 'Last payslip', 'save', pounds(s.total))}</Group>
      {post.length > 0 && <Group title="Letters">{post.map((x) => <Tile key={x.id} title={PEOPLE[x.who].name} pic={<Face who={x.who} size={44} />} onLit={() => setSel(x.id)} onPick={none} />)}</Group>}</Strip></div>;
}
