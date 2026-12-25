/** The save code on a television: read yours out, or pick one letter by letter. */
import { useState, type ReactNode } from 'react';
import { useCareer } from '@/career/state';
import { useStats } from '@/career/stats';
import { CloudError, forgetCode, goodCode, hasGame, keepMine, lookUp, send, showCode, startCode, takeTheirs, useCloud, type Note } from '@/data/cloud';
import { cx, toast, uiSound } from '@/ui/kit';
import { Hints } from '../Glyph';
import { Layer } from '../Layer';
import { pounds } from './HubParts';
import { Keys } from './SaveCodeKeys';
import './Hub.css';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].filter((k) => goodCode(k.repeat(8)));
const Game = ({ n, title }: { n: Note; title: string }): ReactNode => <><small>{title}</small><b>{n.company || 'No company yet'}</b><span>{n.company ? `Day ${n.day}, ${pounds(n.cash)}. ` : ''}{n.launches} {n.launches === 1 ? 'launch' : 'launches'}</span></>;
const useMine = (): Note => { const c = useCareer(), launches = useStats((s) => s.launches); return { company: c.company, day: c.day, cash: c.cash, launches }; };
type Found = { note: Note; use: () => Promise<void> };
const SAY = { off: 'Waiting for a connection. Your game is safe on this Xbox.', waiting: 'Waiting for a connection. Your game is safe on this Xbox.', saved: 'Your game is saved.', saving: 'Saving now.', lost: 'The game behind this code has gone. Stop using it and get a new one.' } as const;

export function SaveCodeTv({ onClose }: { onClose: () => void }): ReactNode {
  const { code, status } = useCloud(), mine = useMine(), [entry, setEntry] = useState(false), [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [found, setFound] = useState<Found | null>(null);
  const run = async (f: () => Promise<void>): Promise<void> => { if (busy) return; setBusy(true); setError(''); try { await f(); } catch (e) { uiSound('error'); setError(e instanceof CloudError ? e.message : 'That did not work. Try again.'); } finally { setBusy(false); } };
  const use = async (f: Found): Promise<void> => { await f.use(); toast(f.note.company ? `${f.note.company} is on this Xbox now` : 'Your game is on this Xbox now', { kind: 'good' }); onClose(); };
  const find = (t = typed): void => { if (!goodCode(t)) { setError('A code has 8 letters and numbers.'); return; } void run(async () => { const f = await lookUp(t); if (hasGame()) setFound(f); else await use(f); }); };
  const oops = error && <p className="xk-bad" role="alert">{error}</p>;
  const drop = (): void => { setFound(null); setTyped(''); };
  if (found) return <Layer key="found" className="xh xn" on={{ b: drop }}><div className="xn-say"><h1>Use the other game?</h1><p>This Xbox already has a game. Using the code puts the other one in its place.</p>{oops}</div>
    <div className="xk-two"><button type="button" onClick={drop}><Game n={mine} title="Keep the one on this Xbox" /></button><button type="button" onClick={() => void run(() => use(found))}><Game n={found.note} title={busy ? 'One moment' : 'Use the one with that code'} /></button></div><footer className="xh-foot"><span /><Hints of={[['a', 'Choose'], ['b', 'Back']]} /></footer></Layer>;
  if (entry) return <Layer key="entry" className="xh xn" on={{ b: () => { setError(''); if (typed) setTyped(typed.slice(0, -1)); else setEntry(false); }, menu: () => find(), x: () => find() }}>
    <div className="xn-say"><h1>Enter a save code</h1><p>Pick the 8 letters and numbers shown on your other device.</p><output className="xk-slots" aria-label={showCode(typed)}>{Array.from({ length: 8 }, (_, i) => <i key={i} className={cx(i === typed.length && 'is-next', i === 4 && 'is-half')}>{typed[i] ?? ''}</i>)}</output>{busy ? <p>Looking for your game.</p> : oops}</div>
    <Keys letters={LETTERS} columns={7} onKey={(k) => { if (busy || typed.length > 7) return; setError(''); const t = typed + k; setTyped(t); if (t.length === 8) find(t); }} /><footer className="xh-foot"><span /><Hints of={[['a', 'Add'], ['b', typed ? 'Delete' : 'Back'], ['x', 'Use the code']]} /></footer></Layer>;
  return <Layer key={code ? 'have' : 'none'} className="xh xn" on={{ b: onClose }}><div className="xn-say"><h1>{code ? 'Your save code' : 'Save code'}</h1>{code ? <><output className="xk-code">{showCode(code)}</output><p>{SAY[status]}</p><p>Open the game on a phone or computer, press the save button and type this in. Both keep up with each other after that. Anyone with the code can open your game, so keep it to yourself.</p></> : <p>Get a code to carry on with this game on a phone, a computer or another Xbox. Without one, your game is only kept on this Xbox.</p>}{oops}</div>
    <div className="xn-names is-one">{code ? <button type="button" onClick={() => { uiSound('tap'); void send(true); }}>Save now</button> : <button type="button" onClick={() => void run(startCode)}>{busy ? 'One moment' : 'Get my save code'}</button>}<button type="button" onClick={() => { uiSound('open'); setTyped(''); setError(''); setEntry(true); }}>{code ? 'Use a different code' : 'I have a code'}</button>{code && <button type="button" onClick={() => { forgetCode(); toast('This Xbox is on its own again. Your game is still here.'); }}>Stop using a code here</button>}</div>
    <footer className="xh-foot"><span /><Hints of={[['a', 'Choose'], ['b', 'Back']]} /></footer></Layer>;
}
/** two devices moved on without each other: only the player can say which one counts */
export function ClashTv(): ReactNode {
  const clash = useCloud((s) => s.clash), mine = useMine(), [busy, setBusy] = useState(false); if (!clash) return null;
  const pick = (f: () => Promise<void>, say: string): void => { if (busy) return; setBusy(true); void f().then(() => toast(say, { kind: 'good' })).catch((e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.', { kind: 'bad' })).finally(() => setBusy(false)); };
  return <Layer className="xh xn is-over" on={{ b: () => { /* a choice has to be made */ } }}><div className="xn-say"><h1>Which game do you want to keep?</h1><p>You played on two devices without a connection between them. The one you do not pick will be gone.</p></div>
    <div className="xk-two"><button type="button" onClick={() => pick(keepMine, 'Keeping this one')}><Game n={mine} title="On this Xbox" /></button><button type="button" onClick={() => pick(takeTheirs, 'Got it')}><Game n={clash.note} title="On the other device" /></button></div><footer className="xh-foot"><span /><Hints of={[['a', 'Keep this one']]} /></footer></Layer>;
}
