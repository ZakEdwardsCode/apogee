import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { db, FriendlyError, type SyncState } from '@/data';
import { Button, Icon, Segmented, Sheet, TextField, cx, toast, uiSound } from '@/ui/kit';
import { SaveCode } from './SaveCode';
import { useCloud } from '@/data/cloud';
import './account.css';

export function useUser(): ReturnType<typeof db.user> { return useSyncExternalStore((f) => db.onUser(f), () => db.user()); }
export function useSync(): SyncState { return useSyncExternalStore((f) => db.onChange(f), () => db.syncState()); }

const syncText = (s: SyncState): string => (s.status === 'synced' ? 'Everything is saved to your account.' : s.status === 'syncing' ? 'Saving to your account.' : s.pending ? `${s.pending} ${s.pending === 1 ? 'change is' : 'changes are'} waiting for a connection. They are safe in this browser.` : 'Waiting for a connection. Your work is safe in this browser.');

/** Small corner button. Opens the account sheet by itself. */
export function AccountButton({ className }: { className?: string }): ReactNode {
  const u = useUser(), s = useSync(), [open, setOpen] = useState(false), coded = useCloud((q) => !!q.code), late = useCloud((q) => q.status === 'waiting' || q.status === 'lost');
  return <><button type="button" className={cx('aa-button', className)} onClick={() => { uiSound('tap'); setOpen(true); }}><span className="aa-face">{u ? (u.name.trim()[0] ?? '?').toUpperCase() : <Icon name={db.accountsAvailable ? 'user' : 'save'} size={20} />}{(u ? s.status === 'waiting' : late) && <i title="Waiting for a connection" />}</span><span>{u ? u.name : db.accountsAvailable ? 'Sign in' : coded ? 'Saved' : 'Save code'}</span></button><AccountSheet open={open} onClose={() => setOpen(false)} /></>;
}

export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }): ReactNode {
  const u = useUser();
  return <Sheet open={open} onClose={onClose} title={u ? 'Your account' : db.accountsAvailable ? 'Keep your flights' : 'Your saved game'}>{u ? <SignedIn onClose={onClose} /> : <SignedOut onClose={onClose} />}</Sheet>;
}

function useCounts(): { flights: number; designs: number } | null {
  const [n, set] = useState<{ flights: number; designs: number } | null>(null);
  useEffect(() => { let live = true; const load = (): void => { void Promise.all([db.listFlights(), db.listDesigns()]).then(([f, d]) => { if (live) set({ flights: f.length, designs: d.length }); }).catch(() => { /* leave the last count */ }); }; load(); const off = db.onChange(load); return () => { live = false; off(); }; }, []);
  return n;
}
const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;

function SignedIn({ onClose }: { onClose: () => void }): ReactNode {
  const u = useUser(), s = useSync(), n = useCounts(), [busy, setBusy] = useState(false); if (!u) return null;
  return (
    <div className="aa-body">
      <div className="aa-who"><span className="aa-face">{(u.name.trim()[0] ?? '?').toUpperCase()}</span><div><b>{u.name}</b><span>{u.email}</span></div></div>
      {n && <p className="aa-count">{plural(n.flights, 'launch', 'launches')} and {plural(n.designs, 'rocket')} in your logbook.</p>}
      <p className={cx('aa-note', s.status === 'synced' && 'is-good')} role="status"><Icon name={s.status === 'synced' ? 'check' : s.status === 'syncing' ? 'refresh' : 'info'} />{syncText(s)}</p>
      <div className="aa-row">{s.status === 'waiting' && <Button icon="refresh" onClick={() => void db.sync()}>Try now</Button>}
        <Button icon="logout" disabled={busy} onClick={() => { setBusy(true); void db.signOut().then(() => { toast('Signed out. Your flights are waiting in your account.'); onClose(); }).catch(() => toast('Could not sign out just now. Try again in a moment.', { kind: 'bad' })).finally(() => setBusy(false)); }}>{busy ? 'Signing out' : 'Sign out'}</Button></div>
    </div>
  );
}

function SignedOut({ onClose }: { onClose: () => void }): ReactNode {
  const n = useCounts(), [mode, setMode] = useState<'up' | 'in'>('up'), [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false), [error, setError] = useState<string | null>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const guest = <p className="aa-note"><Icon name="save" /><span>{db.durable() ? <>Your flights are saved in this browser{n && n.flights + n.designs > 0 ? `: ${plural(n.flights, 'launch', 'launches')} and ${plural(n.designs, 'rocket')} so far` : ''}.{db.accountsAvailable && ' Make an account to keep them anywhere.'}</> : 'This browser is not letting the game save anything, perhaps because the window is private. Your flights will vanish when you close it.'}</span></p>;
  if (!db.accountsAvailable) return <div className="aa-body">{!db.durable() && guest}<SaveCode onDone={onClose} /></div>;
  const bad = { name: mode === 'up' && !name.trim() ? 'What should we call you?' : undefined, email: !/^\S+@\S+\.\S+$/.test(email.trim()) ? 'That e-mail address does not look right.' : undefined, password: mode === 'up' ? (password.length < 8 ? 'Use at least 8 characters.' : undefined) : !password ? 'Type your password.' : undefined };
  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault(); setTried(true); setError(null); if (bad.name || bad.email || bad.password || busy) return; setBusy(true);
    try {
      const had = n?.flights ?? 0; if (mode === 'up') await db.signUp(email, password, name); else await db.signIn(email, password);
      toast(had ? `Hello, ${db.user()?.name}. The flights from this browser are in your account now.` : `Hello, ${db.user()?.name}.`, { kind: 'good' }); onClose();
    } catch (x) { if (alive.current) setError(x instanceof FriendlyError ? x.message : 'That did not work. Check your connection and try again.'); } finally { if (alive.current) setBusy(false); }
  };
  return (
    <form className="aa-body" onSubmit={(e) => void submit(e)} noValidate>
      {guest}
      <Segmented label="New or returning" value={mode} onChange={(m) => { setMode(m); setTried(false); setError(null); }} options={[{ id: 'up', label: 'Make an account' }, { id: 'in', label: 'Sign in' }]} />
      {mode === 'up' && <TextField label="Name" autoComplete="nickname" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} error={tried ? bad.name : undefined} />}
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} error={tried ? bad.email : undefined} />
      <TextField label="Password" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} error={tried ? bad.password : undefined} hint={mode === 'up' ? 'At least 8 characters. Three random words work well.' : undefined} />
      {error && <p className="aa-note is-bad" role="alert"><Icon name="warning" />{error}</p>}
      <Button type="submit" variant="primary" size="l" block disabled={busy}>{busy ? 'One moment' : mode === 'up' ? 'Make my account' : 'Sign in'}</Button>
      {mode === 'up' && <p className="ak-hint">No e-mail to confirm. You can carry on flying straight away.</p>}
    </form>
  );
}
