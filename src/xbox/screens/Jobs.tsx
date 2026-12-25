/** The job board: the job you are looking at fills the left, the row along the bottom is what else is on. */
import { useState, type ReactNode } from 'react';
import { bigOpen, jobOpen, oddJobs, starsIn, takeJob, testFlight, useCareer } from '@/career/state';
import { CHAPTERS, dailyId, jobById, JOBS, PEOPLE, type Job } from '@/career/jobs';
import { SITES } from '@/core/sites';
import { emit } from '@/core/store';
import { Icon, cx, toast, uiSound, useFormat } from '@/ui/kit';
import { Face } from '@/ui/career/BaseArt';
import { usePad } from '../pad';
import { chapter, Group, Meter, pounds, Strip, Tile, toCareer, Won } from './HubParts';

export function JobsTab(): ReactNode {
  const c = useCareer(), F = useFormat(), top = chapter(c), going = jobById(c.job), [no, setNo] = useState(going && going.kind === 'story' ? Math.min(top, going.no) : top), C = CHAPTERS[no - 1]!;
  const story = JOBS.filter((j) => j.no === no), odd = oddJobs(c, no).map((id) => jobById(id)!), day = jobById(dailyId())!, all = [...story, ...odd, day], start = all.find((j) => j.id === c.job) ?? story.find((j) => jobOpen(c, j) && !c.jobs[j.id]?.stars) ?? story[0]!;
  const [sel, setSel] = useState<string>(start.id), job = sel === 'test' ? null : all.find((j) => j.id === sel) ?? start, have = starsIn(c, no), best = c.best[C.site] ?? 0, beat = c.rex.includes(no);
  const flip = (by: number): void => { const n = no + by; if (n < 1 || n > top) { uiSound('error'); return; } uiSound('slide'); setNo(n); setSel(''); }; usePad({ lt: () => flip(-1), rt: () => flip(1) });
  const take = (j: Job): void => { if (!jobOpen(c, j)) { toast(`${C.gate - have} more ${C.gate - have === 1 ? 'star' : 'stars'} opens this one`, { kind: 'warn' }); return; } toCareer(); takeJob(j.id); toast(`${j.title} is on`, { kind: 'good' }); emit('go', { phase: 'workshop' }); };
  const tile = (j: Job): ReactNode => { const open = jobOpen(c, j), won = c.jobs[j.id]?.stars ?? 0; return <Tile key={j.id} title={j.title} first={j.id === start.id} off={!open} on={c.job === j.id} tone={j.big ? 'big' : undefined} pic={open ? <Face who={j.who} size={44} /> : <Icon name="lock" size={36} />} foot={<>{pounds(j.pay)}{j.kind !== 'odd' && open && <Won n={won} size={20} />}</>} onLit={() => setSel(j.id)} onPick={() => take(j)} />; };
  return <div className="xh-page xj">
    <div className="xh-split">{job ? <JobCard j={job} on={c.job === job.id} won={c.jobs[job.id]?.stars ?? 0} open={jobOpen(c, job)} left={C.gate - have} /> : <div className="xh-card"><h1>A test flight at {SITES[C.site].name}</h1><p>Try something out. It does not pay, and nobody is watching.</p></div>}
      <aside className="xh-side"><div><b>{C.name}</b><small>Chapter {no} of {CHAPTERS.length}. {C.line}</small><Meter k={have / C.gate} /><small>{bigOpen(c, no) ? 'The big launch is open.' : `${have} of ${C.gate} stars for the big launch.`}</small></div>
        <div className="xj-rex"><Face who="rex" size={56} /><span><b>{beat ? 'You beat Rex here' : `Rex’s record: ${F(C.rex.height, 'altitude').text}`}</b><Meter tone="rex" k={best / C.rex.height} /><small>{best > 0 ? `Your best: ${F(best, 'altitude').text}. ` : ''}{!beat && `Beat him for ${pounds(C.rex.prize)}.`}</small></span></div></aside></div>
    <Strip label="Jobs" key={no}><Group title={C.name}>{story.map(tile)}</Group><Group title="Odd jobs">{odd.map(tile)}</Group><Group title="Today’s challenge">{tile(day)}</Group><Group title="No job"><Tile title="Just a test flight" pic={<Icon name="rocket" size={36} />} foot="Does not pay" onLit={() => setSel('test')} onPick={() => { toCareer(); testFlight(C.site); toast('Test flight. This one does not pay.'); emit('go', { phase: 'workshop' }); }} /></Group></Strip>
  </div>;
}
function JobCard({ j, on, won, open, left }: { j: Job; on: boolean; won: number; open: boolean; left: number }): ReactNode {
  return <div className={cx('xh-card', j.big && 'is-big')} key={j.id}><header><Face who={j.who} size={64} /><span><small>{on ? 'On the go, for ' : j.big ? 'Big launch, for ' : 'For '}{PEOPLE[j.who].name}</small><h1>{j.title}</h1></span><strong>{pounds(j.pay)}</strong></header>
    {open ? <><p>{j.brief}</p><ul className="xj-goals">{j.stars.map((g, i) => <li key={i}><Icon name={won > i ? 'star' : 'starOutline'} size={26} className={cx(won > i && 'is-won')} />{g.text}</li>)}</ul>{j.constraints.length > 1 && <p className="xj-rule"><Icon name="info" size={24} />{j.constraints.slice(1).map((x) => x.text).join('. ')}.</p>}<p className="xj-hint"><Icon name="tip" size={24} />{j.hint}</p></> : <p>{left} more {left === 1 ? 'star' : 'stars'} from the other jobs here opens the big launch.</p>}</div>;
}
