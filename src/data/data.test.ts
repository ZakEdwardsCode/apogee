import { describe, expect, it } from 'vitest';
import type { Progress } from '@/core/contracts';
import { makeDefaultDesign, uid } from '@/core/defaults';
import type { FlightRecord, RocketDesign, Telemetry } from '@/core/types';
import { mockFlight } from '../../dev/ui-flight-mock';
import { checkSignUp } from '../../supabase/functions/signup/validate';
import { decodeRaw, encodeRaw, packTelemetry, sparkline, STEPS, unpackTelemetry } from './codec';
import { createDb, type ApogeeData } from './db';
import { mergeProgress } from './merge';
import { FriendlyError, RejectedError, type DbUser, type FlightListItem, type Remote } from './remote';
import { MemoryStore } from './store';

describe('telemetry codec', () => {
  const tl = mockFlight().telemetry;
  it('round-trips within the quantisation step', async () => {
    const packed = await packTelemetry(tl);
    const back = await unpackTelemetry(packed);
    expect(back.hz).toBe(tl.hz);
    for (const [c, step] of Object.entries(STEPS) as [Exclude<keyof Telemetry, 'hz'>, number | null][]) {
      expect(back[c].length).toBe(tl[c].length);
      const tol = (step ?? Math.max(...tl[c].map(Math.abs)) / 1e6) * 0.51 + 1e-9;
      let worst = 0;
      tl[c].forEach((v, i) => { worst = Math.max(worst, Math.abs(v - back[c][i]!)); });
      expect(worst, c).toBeLessThanOrEqual(tol);
    }
    const json = JSON.stringify(tl).length;
    console.info(`telemetry ${tl.t.length} samples: ${json} B JSON -> ${packed.length} B packed`);
    expect(packed.length).toBeLessThan(json / 4);
  });
  it('is stable when packed twice', () => { const a = encodeRaw(tl); expect(encodeRaw(decodeRaw(a))).toEqual(a); });
  it('survives holes, huge jumps and nothing at all', () => {
    const cols = Object.fromEntries(Object.keys(STEPS).map((k) => [k, [0, NaN, 3e6, -3e6, Infinity]]));
    const b = decodeRaw(encodeRaw({ hz: 20, ...cols } as unknown as Telemetry));
    expect(b.x).toEqual([0, 0, 3e6, -3e6, -3e6]);
    const none = Object.fromEntries(Object.keys(STEPS).map((k) => [k, []]));
    expect(decodeRaw(encodeRaw({ hz: 20, ...none } as unknown as Telemetry)).t).toEqual([]);
    expect(sparkline([])).toEqual([]);
  });
  it('refuses damaged data', () => { expect(() => decodeRaw(encodeRaw(tl).slice(0, 900))).toThrow(); });
});

describe('progress merge', () => {
  const m = (stars: 0 | 1 | 2 | 3, at: number) => ({ stars, at, flightId: 'f' + at });
  it('keeps the best result, in either order', () => {
    const a: Progress = { missions: { a: m(1, 5), b: m(3, 9) }, seenEquations: ['x'] };
    const b: Progress = { missions: { a: m(2, 7), b: m(3, 4), c: m(1, 1) }, seenEquations: ['y', 'x'] };
    expect(mergeProgress(a, b).missions).toEqual({ a: m(2, 7), b: m(3, 4), c: m(1, 1) });
    expect(mergeProgress(b, a).missions).toEqual(mergeProgress(a, b).missions);
    expect(mergeProgress(a, b).seenEquations).toEqual(['x', 'y']);
  });
});

/** A server in memory, shared by several "devices". */
class FakeServer {
  designs = new Map<string, RocketDesign>(); flights = new Map<string, FlightListItem>(); tele = new Map<string, string>();
  progress: Progress | null = null; online = true; reject = false; writes = 0;
  remote(): Remote {
    const net = (): void => { if (!this.online) throw new Error('fetch failed'); };
    const wr = (): void => { net(); this.writes++; if (this.reject) throw new RejectedError('check constraint'); };
    const u: DbUser = { id: 'u1', email: 'a@b.co', name: 'Ada' };
    return {
      signUp: async () => { net(); return u; }, signIn: async () => { net(); return u; }, signOut: async () => { net(); },
      restore: async () => { net(); return u; }, onSignedOut: () => {},
      pullDesigns: async () => { net(); return structuredClone([...this.designs.values()]); },
      pullFlights: async () => { net(); return structuredClone([...this.flights.values()]); },
      pullTelemetry: async (id) => { net(); return this.tele.get(id) ?? null; },
      pullProgress: async () => { net(); return structuredClone(this.progress); },
      pushDesign: async (_u, d) => { wr(); this.designs.set(d.id, structuredClone(d)); },
      pushFlight: async (_u, f, t) => { wr(); this.flights.set(f.id, structuredClone(f)); if (t) this.tele.set(f.id, t); },
      pushProgress: async (_u, p) => { wr(); this.progress = structuredClone(p); },
      dropDesign: async (id) => { wr(); this.designs.delete(id); },
      dropFlight: async (id) => { wr(); this.flights.delete(id); this.tele.delete(id); },
    };
  }
}
function device(server: FakeServer | null, store = new MemoryStore(), was: DbUser | null = null): { db: ApogeeData; store: MemoryStore; session: { u: DbUser | null } } {
  const session = { u: was };
  return { store, session, db: createDb({
    local: async () => ({ store, durable: true }), remote: server ? async () => server.remote() : null,
    session: { read: () => session.u, write: (u) => { session.u = u; } }, retryMs: 1e6,
  }) };
}
const flight = (over: Partial<FlightRecord> = {}): FlightRecord => ({ ...mockFlight(), id: uid(), ...over });

describe('guest and account storage', () => {
  it('works with no server', async () => {
    const { db } = device(null);
    const f = flight(); await db.saveFlight(f, 'data:image/jpeg;base64,xx');
    const [row] = await db.listFlights();
    expect(row).not.toHaveProperty('telemetry');
    expect(row!.thumbnail).toContain('data:');
    expect((await db.getFlight(f.id)).telemetry.t.length).toBe(f.telemetry.t.length);
    await db.saveFlight({ ...f, notes: 'hi' });
    expect((await db.listFlights())[0]!.thumbnail).toContain('data:'); // re-saving keeps the picture
    await db.deleteFlight(f.id);
    await expect(db.getFlight(f.id)).rejects.toBeInstanceOf(FriendlyError);
    await expect(db.signIn('a', 'b')).rejects.toBeInstanceOf(FriendlyError);
    expect(db.accountsAvailable).toBe(false);
  });

  it('moves guest work into the account once, and a second device sees it', async () => {
    const s = new FakeServer(), a = device(s);
    const d = makeDefaultDesign(), f = flight();
    await a.db.saveDesign(d); await a.db.saveFlight(f);
    await a.db.saveProgress({ missions: { m: { stars: 2, flightId: f.id, at: 1 } }, seenEquations: ['thrust'] });
    await a.db.signIn('a@b.co', 'x');
    expect([s.designs.size, s.flights.size, s.tele.size, s.progress?.missions.m?.stars]).toEqual([1, 1, 1, 2]);
    expect(a.db.syncState()).toEqual({ status: 'synced', pending: 0 });
    await a.db.signOut();
    expect(await a.db.listFlights()).toEqual([]);
    await a.db.signIn('a@b.co', 'x');
    expect((await a.db.listFlights()).length).toBe(1);
    expect(s.flights.size).toBe(1);
    const b = device(s); await b.db.signIn('a@b.co', 'x');
    expect((await b.db.listDesigns()).map((x) => x.id)).toEqual([d.id]);
    expect((await b.db.getFlight(f.id)).telemetry.t.length).toBe(f.telemetry.t.length); // fetched on demand
    const n = s.writes; await b.db.sync(); expect(s.writes).toBe(n); // nothing to say, nothing sent
  });

  it('queues offline work and sends it later', async () => {
    const s = new FakeServer(), a = device(s);
    await a.db.signIn('a@b.co', 'x');
    s.online = false;
    const d = makeDefaultDesign(); await a.db.saveDesign(d); await a.db.saveFlight(flight());
    await a.db.sync();
    expect(a.db.syncState()).toEqual({ status: 'waiting', pending: 2 });
    expect((await a.db.listDesigns()).length).toBe(1);
    // the page is reloaded while still offline
    const a2 = device(s, a.store, a.session.u); await a2.db.ready();
    expect(a2.db.user()?.name).toBe('Ada');
    expect((await a2.db.listFlights()).length).toBe(1);
    s.online = true; await a2.db.sync();
    expect([s.designs.size, s.flights.size]).toEqual([1, 1]);
    expect(a2.db.syncState().status).toBe('synced');
  });

  it('spreads deletes, lets the newest edit win, and does not resurrect', async () => {
    const s = new FakeServer(), a = device(s), b = device(s);
    await a.db.signIn('a@b.co', 'x'); await b.db.signIn('a@b.co', 'x');
    const d1 = makeDefaultDesign(), d2 = makeDefaultDesign();
    await a.db.saveDesign(d1); await a.db.saveDesign(d2); await a.db.sync(); await b.db.sync();
    expect((await b.db.listDesigns()).length).toBe(2);
    s.online = false; await a.db.saveDesign({ ...d2, name: 'old edit', updatedAt: d2.updatedAt + 1 }); await a.db.sync();
    s.online = true; await b.db.deleteDesign(d1.id); await b.db.saveDesign({ ...d2, name: 'new edit', updatedAt: d2.updatedAt + 9 }); await b.db.sync();
    await a.db.sync();
    expect((await a.db.listDesigns()).map((x) => x.name)).toEqual(['new edit']);
    expect([...s.designs.values()].map((x) => x.name)).toEqual(['new edit']);
  });

  it('keeps what the server refuses, without retrying for ever', async () => {
    const s = new FakeServer(), a = device(s);
    await a.db.signIn('a@b.co', 'x'); s.reject = true;
    await a.db.saveDesign(makeDefaultDesign()); await a.db.sync();
    const n = s.writes; await a.db.sync(); await a.db.sync();
    expect(s.writes).toBe(n);
    expect((await a.db.listDesigns()).length).toBe(1);
  });
});

describe('sign-up checks', () => {
  const ok = { email: ' Ada@Example.com ', password: 'three random words', name: '  Ada   L ' };
  it('accepts and tidies', () => { expect(checkSignUp(ok)).toEqual({ ok: true, value: { email: 'ada@example.com', password: 'three random words', name: 'Ada L' } }); });
  it.each([[null], [{}], [{ ...ok, email: 'nope' }], [{ ...ok, email: 'a@b' }], [{ ...ok, password: 'short' }], [{ ...ok, password: 'Password1' }],
    [{ ...ok, password: 'é'.repeat(40) }], [{ ...ok, name: ' ' }], [{ ...ok, name: 'x'.repeat(41) }], [{ ...ok, name: 4 }]])('refuses %j', (b) => { expect(checkSignUp(b).ok).toBe(false); });
});
