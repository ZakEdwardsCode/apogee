import type { IData, Progress } from '@/core/contracts';
import type { FlightRecord, RocketDesign } from '@/core/types';
import { packTelemetry, sparkline, unpackTelemetry } from './codec';
import { emptyProgress, mergeProgress, sameProgress } from './merge';
import { FriendlyError, RejectedError, type DbUser, type FlightListItem, type Remote } from './remote';
import type { LocalStore } from './store';

type Kind = 'design' | 'flight' | 'progress';
interface OutboxItem { kind: Kind; id: string; op: 'put' | 'del'; rev: string; rejected?: boolean }

export interface SyncState { status: 'local' | 'synced' | 'syncing' | 'waiting'; pending: number }

/** IData plus the extras the logbook and account sheet use. */
export interface ApogeeData extends IData {
  /** false when this copy of the game has no server: guest mode only */
  readonly accountsAvailable: boolean;
  /** false when the browser refuses to store anything (some private windows) */
  readonly durable: () => boolean;
  /** resolves once local storage is open and any saved session has been read */
  ready(): Promise<void>;
  listFlights(): Promise<FlightListItem[]>;
  saveNotes(id: string, notes: string): Promise<void>;
  /** the lot; flight recordings only as far as `room` characters go, newest first */
  shelf(room: number): Promise<Shelf>;
  /** replaces the lot */
  fill(s: Shelf): Promise<void>;
  sync(): Promise<void>;
  syncState(): SyncState;
  /** saved data or sync state changed */
  onChange(cb: () => void): () => void;
}

/** everything kept on this device, as one bundle */
export interface Shelf { designs: RocketDesign[]; progress: Progress; flights: { meta: FlightListItem; tape: string | null }[] }

export interface DbOptions {
  local: () => Promise<{ store: LocalStore; durable: boolean }>;
  /** null = no backend configured */
  remote: (() => Promise<Remote>) | null;
  /** remembers who was signed in, so the game opens on the right data while offline */
  session: { read(): DbUser | null; write(u: DbUser | null): void };
  shrink?: (dataUrl: string) => Promise<string | null>;
  retryMs?: number;
}

const GUEST = 'guest';
const rev = (): string => Math.random().toString(36).slice(2) + Date.now().toString(36);

export function createDb(o: DbOptions): ApogeeData {
  let current: DbUser | null = null;
  let durable = true;
  let remoteP: Promise<Remote> | null = null;
  let syncing: Promise<void> | null = null, again = false, timer: ReturnType<typeof setTimeout> | null = null, fails = 0;
  let state: SyncState = { status: 'local', pending: 0 };
  const userCbs = new Set<() => void>(), changeCbs = new Set<() => void>();

  const localP = o.local().then((r) => { durable = r.durable; return r.store; });
  const owner = (): string => current?.id ?? GUEST;
  const key = (own: string, id: string): string => `${own}/${id}`;
  const changed = (): void => changeCbs.forEach((c) => c());
  const setState = (s: SyncState): void => { state = s; changed(); };

  function remote(): Promise<Remote> {
    if (!o.remote) return Promise.reject(new FriendlyError('Accounts are not switched on in this copy of the game. Your flights are still saved in this browser.'));
    remoteP ??= o.remote().then((r) => { r.onSignedOut(() => { if (current) setUser(null); }); return r; })
      .catch((e: unknown) => { remoteP = null; throw e; });
    return remoteP;
  }
  function setUser(u: DbUser | null): void {
    current = u; o.session.write(u);
    if (!u) { if (timer) clearTimeout(timer); timer = null; fails = 0; state = { status: 'local', pending: 0 }; }
    userCbs.forEach((c) => c()); changed();
  }

  async function enqueue(own: string, kind: Kind, id: string, op: 'put' | 'del'): Promise<void> {
    if (own === GUEST) return;
    const item: OutboxItem = { kind, id, op, rev: rev() };
    await (await localP).put('outbox', key(own, `${kind}:${id}`), item);
  }
  const kick = (): void => { if (current) void sync(); };

  /** Guest rows move into the account. Ids stay the same, so doing it twice cannot duplicate anything. */
  async function adoptGuest(uid: string): Promise<void> {
    const s = await localP;
    for (const d of await s.all<RocketDesign>('designs', GUEST + '/')) {
      const mine = await s.get<RocketDesign>('designs', key(uid, d.id));
      if (!mine || mine.updatedAt < d.updatedAt) { await s.put('designs', key(uid, d.id), d); await enqueue(uid, 'design', d.id, 'put'); }
      await s.del('designs', key(GUEST, d.id));
    }
    for (const f of await s.all<FlightListItem>('flights', GUEST + '/')) {
      if (!await s.get('flights', key(uid, f.id))) {
        const tl = await s.get<string>('telemetry', key(GUEST, f.id));
        if (tl) await s.put('telemetry', key(uid, f.id), tl);
        await s.put('flights', key(uid, f.id), f);
        await enqueue(uid, 'flight', f.id, 'put');
      }
      await s.del('flights', key(GUEST, f.id)); await s.del('telemetry', key(GUEST, f.id));
    }
    const g = await s.get<Progress>('progress', key(GUEST, 'me'));
    if (g) {
      const mine = await s.get<Progress>('progress', key(uid, 'me')) ?? emptyProgress();
      await s.put('progress', key(uid, 'me'), mergeProgress(mine, g));
      await enqueue(uid, 'progress', 'me', 'put');
      await s.del('progress', key(GUEST, 'me'));
    }
  }

  async function pull(r: Remote, uid: string): Promise<void> {
    const s = await localP;
    const [designs, flights, progress] = await Promise.all([r.pullDesigns(), r.pullFlights(), r.pullProgress()]);
    if (current?.id !== uid) return;
    const waiting = async (kind: Kind, id: string): Promise<OutboxItem | undefined> => s.get('outbox', key(uid, `${kind}:${id}`));

    const seen = new Set(designs.map((d) => d.id));
    for (const d of designs) {
      const w = await waiting('design', d.id);
      const mine = await s.get<RocketDesign>('designs', key(uid, d.id));
      if (w?.op === 'del') continue;
      if (w && mine && mine.updatedAt >= d.updatedAt) continue;
      if (w) await s.del('outbox', key(uid, `design:${d.id}`)); // another device saved a newer version
      await s.put('designs', key(uid, d.id), d);
    }
    for (const d of await s.all<RocketDesign>('designs', uid + '/')) {
      if (!seen.has(d.id) && !await waiting('design', d.id)) await s.del('designs', key(uid, d.id)); // deleted elsewhere
    }
    const seenF = new Set(flights.map((f) => f.id));
    for (const f of flights) if (!await waiting('flight', f.id)) await s.put('flights', key(uid, f.id), f);
    for (const f of await s.all<FlightListItem>('flights', uid + '/')) {
      if (!seenF.has(f.id) && !await waiting('flight', f.id)) { await s.del('flights', key(uid, f.id)); await s.del('telemetry', key(uid, f.id)); }
    }
    const mine = await s.get<Progress>('progress', key(uid, 'me')) ?? emptyProgress();
    const both = mergeProgress(mine, progress ?? emptyProgress());
    await s.put('progress', key(uid, 'me'), both);
    if (!sameProgress(both, progress ?? emptyProgress())) await enqueue(uid, 'progress', 'me', 'put');
  }

  async function push(r: Remote, uid: string): Promise<void> {
    const s = await localP;
    for (const it of await s.all<OutboxItem>('outbox', uid + '/')) {
      if (current?.id !== uid) return;
      if (it.rejected) continue;
      const k = key(uid, `${it.kind}:${it.id}`);
      try {
        if (it.op === 'del') await (it.kind === 'design' ? r.dropDesign(it.id) : r.dropFlight(it.id));
        else if (it.kind === 'design') { const d = await s.get<RocketDesign>('designs', key(uid, it.id)); if (d) await r.pushDesign(uid, d); }
        else if (it.kind === 'flight') {
          const f = await s.get<FlightListItem>('flights', key(uid, it.id));
          if (f) await r.pushFlight(uid, f, await s.get<string>('telemetry', key(uid, it.id)) ?? null);
        } else { const p = await s.get<Progress>('progress', key(uid, 'me')); if (p) await r.pushProgress(uid, p); }
      } catch (e) {
        if (!(e instanceof RejectedError)) throw e;
        // keep it on this device and stop asking; a later edit queues it afresh
        const now = await s.get<OutboxItem>('outbox', k);
        if (now?.rev === it.rev) await s.put('outbox', k, { ...it, rejected: true });
        console.warn(`[data] ${it.kind} ${it.id} was refused by the server:`, e.message);
        continue;
      }
      const now = await s.get<OutboxItem>('outbox', k);
      if (now?.rev === it.rev) await s.del('outbox', k); // unless it was edited again meanwhile
    }
  }

  const pending = async (uid: string): Promise<number> => (await (await localP).all<OutboxItem>('outbox', uid + '/')).filter((i) => !i.rejected).length;

  function sync(): Promise<void> {
    if (syncing) { again = true; return syncing; }
    if (!current) return Promise.resolve();
    const uid = current.id;
    if (timer) { clearTimeout(timer); timer = null; }
    syncing = (async () => {
      setState({ status: 'syncing', pending: state.pending });
      try {
        const r = await remote();
        do { again = false; await pull(r, uid); await push(r, uid); } while (again && current?.id === uid);
        fails = 0;
      } catch {
        fails++;
        if (current?.id === uid) timer = setTimeout(() => { timer = null; void sync(); }, Math.min((o.retryMs ?? 5000) * 2 ** (fails - 1), 300_000));
      }
      if (current?.id === uid) { const n = await pending(uid); setState({ status: fails || n ? 'waiting' : 'synced', pending: n }); }
    })().finally(() => {
      syncing = null;
      if (current && (current.id !== uid || (again && !fails))) { again = false; void sync(); }
    });
    return syncing;
  }

  const readyP = (async () => {
    await localP;
    const was = o.remote ? o.session.read() : null;
    if (!was) return;
    current = was; userCbs.forEach((c) => c());
    void (async () => {
      try {
        const u = await (await remote()).restore();
        if (!u) { if (current?.id === was.id) setUser(null); return; }
        if (current?.id === was.id) { current = u; o.session.write(u); userCbs.forEach((c) => c()); }
      } catch { /* offline: carry on with the local copy */ }
      kick();
    })();
  })();

  async function entered(u: DbUser): Promise<void> {
    await readyP;
    await adoptGuest(u.id);
    setUser(u);
    await sync();
  }

  return {
    accountsAvailable: o.remote !== null,
    durable: () => durable,
    ready: () => readyP,
    user: () => current,
    onUser(cb) { userCbs.add(cb); return () => { userCbs.delete(cb); }; },
    onChange(cb) { changeCbs.add(cb); return () => { changeCbs.delete(cb); }; },
    syncState: () => state,
    sync,
    async signUp(email, password, name) { await entered(await (await remote()).signUp(email.trim(), password, name.trim())); },
    async signIn(email, password) { await entered(await (await remote()).signIn(email.trim(), password)); },
    async signOut() {
      if (!current) return;
      await sync(); // last chance to send anything still waiting
      const r = await remote();
      setUser(null);
      await r.signOut().catch(() => { /* the local session is gone either way */ });
    },

    async listDesigns() {
      await readyP;
      return (await (await localP).all<RocketDesign>('designs', owner() + '/')).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async saveDesign(d) {
      await readyP; const own = owner();
      await (await localP).put('designs', key(own, d.id), structuredClone(d));
      await enqueue(own, 'design', d.id, 'put'); changed(); kick();
    },
    async deleteDesign(id) {
      await readyP; const own = owner();
      await (await localP).del('designs', key(own, id));
      await enqueue(own, 'design', id, 'del'); changed(); kick();
    },
    async listFlights() {
      await readyP;
      return (await (await localP).all<FlightListItem>('flights', owner() + '/')).sort((a, b) => b.createdAt - a.createdAt);
    },
    async getFlight(id) {
      await readyP; const s = await localP, own = owner();
      const f = await s.get<FlightListItem>('flights', key(own, id));
      if (!f) throw new FriendlyError('That flight is not in your logbook any more.');
      let packed = await s.get<string>('telemetry', key(own, id));
      if (!packed && current) {
        packed = await (await remote()).pullTelemetry(id).catch(() => null) ?? undefined;
        if (packed) await s.put('telemetry', key(own, id), packed);
      }
      if (!packed) throw new FriendlyError(current ? 'The data for that flight could not be fetched. Check your connection and try again.' : 'The recording of that flight stayed on the device it was flown on.');
      const { thumbnail: _t, spark: _s, ...rest } = f;
      return { ...rest, telemetry: await unpackTelemetry(packed) };
    },
    async saveFlight(f, thumbnail) {
      await readyP; const s = await localP, own = owner();
      const old = await s.get<FlightListItem>('flights', key(own, f.id));
      const { telemetry, ...meta } = f;
      const thumb = thumbnail ? (o.shrink ? await o.shrink(thumbnail) : thumbnail) : old?.thumbnail ?? null;
      await s.put('telemetry', key(own, f.id), await packTelemetry(telemetry));
      await s.put('flights', key(own, f.id), { ...meta, thumbnail: thumb, spark: sparkline(telemetry.altitude) } satisfies FlightListItem);
      await enqueue(own, 'flight', f.id, 'put'); changed(); kick();
    },
    async saveNotes(id, notes) {
      await readyP; const s = await localP, own = owner();
      const f = await s.get<FlightListItem>('flights', key(own, id));
      if (!f) return;
      await s.put('flights', key(own, id), { ...f, notes: notes.slice(0, 2000) });
      await enqueue(own, 'flight', id, 'put'); changed(); kick();
    },
    async deleteFlight(id) {
      await readyP; const s = await localP, own = owner();
      await s.del('flights', key(own, id)); await s.del('telemetry', key(own, id));
      await enqueue(own, 'flight', id, 'del'); changed(); kick();
    },
    async shelf(room) {
      await readyP; const s = await localP, own = owner(); const list = (await s.all<FlightListItem>('flights', own + '/')).sort((a, b) => b.createdAt - a.createdAt).slice(0, 200); let left = room;
      const flights: Shelf['flights'] = []; for (const f of list) { let meta = f, tape: string | null = null; if (room > 0) { tape = await s.get<string>('telemetry', key(own, f.id)) ?? null; const n = (tape?.length ?? 0) + (f.thumbnail?.length ?? 0); if (n > left) { tape = null; meta = { ...f, thumbnail: null }; } else left -= n; } flights.push({ meta, tape }); }
      return { designs: await s.all<RocketDesign>('designs', own + '/'), progress: await s.get<Progress>('progress', key(own, 'me')) ?? emptyProgress(), flights };
    },
    async fill(x) {
      await readyP; const s = await localP, own = owner(); const keep = new Set(x.flights.map((f) => f.meta.id)), kept = new Set(x.designs.map((d) => d.id));
      for (const f of await s.all<FlightListItem>('flights', own + '/')) if (!keep.has(f.id)) { await s.del('flights', key(own, f.id)); await s.del('telemetry', key(own, f.id)); }
      for (const d of await s.all<RocketDesign>('designs', own + '/')) if (!kept.has(d.id)) await s.del('designs', key(own, d.id));
      for (const d of x.designs) await s.put('designs', key(own, d.id), d);
      for (const f of x.flights) { const old = await s.get<FlightListItem>('flights', key(own, f.meta.id)); await s.put('flights', key(own, f.meta.id), { ...f.meta, thumbnail: f.meta.thumbnail ?? old?.thumbnail ?? null }); if (f.tape) await s.put('telemetry', key(own, f.meta.id), f.tape); }
      await s.put('progress', key(own, 'me'), x.progress); changed();
    },
    async getProgress() {
      await readyP;
      return await (await localP).get<Progress>('progress', key(owner(), 'me')) ?? emptyProgress();
    },
    async saveProgress(p) {
      await readyP; const own = owner();
      await (await localP).put('progress', key(own, 'me'), structuredClone(p));
      await enqueue(own, 'progress', 'me', 'put'); changed(); kick();
    },
  };
}
export type { FlightRecord };
