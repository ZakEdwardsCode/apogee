/** The save code: get one, type one in, and choose when two devices have gone separate ways. */
import { useState, type ReactNode } from 'react';
import { CloudError, forgetCode, goodCode, hasGame, keepMine, lookUp, send, showCode, startCode, takeTheirs, tidyCode, useCloud, type Note } from '@/data/cloud';
import { useCareer } from '@/career/state';
import { useStats } from '@/career/stats';
import { Button, Icon, Sheet, TextField, cx, toast } from '@/ui/kit';

const Game = ({ n, title }: { n: Note; title: string }): ReactNode => <div className="aa-game"><small>{title}</small><b>{n.company || 'No company yet'}</b><span>{n.company ? `Day ${n.day}, £${Math.round(n.cash).toLocaleString('en-GB')}. ` : ''}{n.launches} {n.launches === 1 ? 'launch' : 'launches'}</span></div>;
const useMine = (): Note => { const c = useCareer(), launches = useStats((s) => s.launches); return { company: c.company, day: c.day, cash: c.cash, launches }; };

export function SaveCode({ onDone }: { onDone: () => void }): ReactNode {
  const { code, status } = useCloud(), mine = useMine(), [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [found, setFound] = useState<{ note: Note; use: () => Promise<void> } | null>(null), [other, setOther] = useState(false);
  const run = async (f: () => Promise<void>): Promise<void> => { if (busy) return; setBusy(true); setError(null); try { await f(); } catch (e) { setError(e instanceof CloudError ? e.message : 'That did not work. Try again.'); } finally { setBusy(false); } };
  const use = async (f: { note: Note; use: () => Promise<void> }): Promise<void> => { await f.use(); toast(f.note.company ? `${f.note.company} is on this device now` : 'Your game is on this device now', { kind: 'good' }); onDone(); };
  const find = (): void => { if (!goodCode(typed)) { setError('A code has 8 letters and numbers.'); return; } void run(async () => { const f = await lookUp(typed); if (hasGame()) setFound(f); else await use(f); }); };
  const oops = error && <p className="aa-note is-bad" role="alert"><Icon name="warning" />{error}</p>;
  if (found) return <><p>This device already has a game. Using the code puts the other one in its place.</p><div className="aa-games"><Game n={found.note} title="With that code" /><Game n={mine} title="On this device, will be replaced" /></div>{oops}<div className="aa-row"><Button variant="primary" disabled={busy} onClick={() => void run(() => use(found))}>{busy ? 'One moment' : 'Use the code'}</Button><Button onClick={() => setFound(null)}>Keep this one</Button></div></>;
  const enter = <form className="aa-enter" onSubmit={(e) => { e.preventDefault(); find(); }}><TextField label="Type a code from another device" value={showCode(typed)} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="ABCD-2345" maxLength={9} onChange={(e) => { setTyped(tidyCode(e.target.value)); setError(null); }} /><Button type="submit" disabled={busy || !typed}>{busy && typed ? 'Looking' : 'Use it'}</Button></form>;
  if (!code) return <><p>Get a code to carry on with this game on another phone, computer or Xbox.</p><Button variant="primary" size="l" block disabled={busy} onClick={() => void run(startCode)}>{busy && !typed ? 'One moment' : 'Get my save code'}</Button>{enter}{oops}<p className="ak-hint">Without a code, your game is only kept in this browser.</p></>;
  return <><p>Open the game on another device, press the save button and type this in. After that, both keep up with each other.</p>
    <output className="aa-code" aria-label="Your save code">{showCode(code)}</output>
    <p className={cx('aa-note', status === 'saved' && 'is-good')} role="status"><Icon name={status === 'saved' ? 'check' : status === 'saving' ? 'refresh' : 'info'} />{status === 'saved' ? 'Your game is saved.' : status === 'saving' ? 'Saving now.' : status === 'lost' ? 'The game behind this code has gone. Stop using it and get a new one.' : 'Waiting for a connection. Your game is safe on this device.'}</p>
    <div className="aa-row"><Button icon="copy" onClick={() => { void navigator.clipboard?.writeText(showCode(code)).then(() => toast('Code copied', { kind: 'good' })).catch(() => toast('Copying is blocked here. Write it down instead.')); }}>Copy</Button><Button icon="refresh" disabled={status === 'saving'} onClick={() => void send(true)}>Save now</Button></div>
    <p className="ak-hint">Anyone with the code can open your game, so keep it to yourself.</p>{oops}
    {other ? <>{enter}<div className="aa-row"><Button variant="quiet" onClick={() => { forgetCode(); setOther(false); toast('This device is on its own again. Your game is still here.'); }}>Stop using a code here</Button></div></> : <div className="aa-row"><Button variant="quiet" onClick={() => setOther(true)}>Use a different code</Button></div>}</>;
}

/** both devices moved on without each other: only the player can say which one counts */
export function ClashSheet(): ReactNode {
  const clash = useCloud((s) => s.clash), mine = useMine(), [busy, setBusy] = useState(false); if (!clash) return null; const pick = (f: () => Promise<void>, say: string): void => { setBusy(true); void f().then(() => toast(say, { kind: 'good' })).catch((e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.', { kind: 'bad' })).finally(() => setBusy(false)); };
  return <Sheet open onClose={() => { /* a choice has to be made */ }} title="Which game do you want to keep?"><div className="aa-body"><p>You played on two devices without a connection between them. The one you do not pick will be gone.</p><div className="aa-games"><div><Game n={mine} title="On this device" /><Button block disabled={busy} onClick={() => pick(keepMine, 'Keeping this one')}>Keep this one</Button></div><div><Game n={clash.note} title="On the other device" /><Button block disabled={busy} onClick={() => pick(takeTheirs, 'Got it')}>Keep the other</Button></div></div></div></Sheet>;
}
