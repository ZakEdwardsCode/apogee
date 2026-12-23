/** Loaded only when somebody signs in or has a saved session. */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Progress } from '@/core/contracts';
import type { RocketDesign } from '@/core/types';
import { FriendlyError, RejectedError, type DbUser, type FlightListItem, type Remote } from './remote';

export const AUTH_KEY = 'apogee.auth';
const iso = (ms: number): string => new Date(ms).toISOString();
const asUser = (u: User): DbUser => ({
  id: u.id, email: u.email ?? '', name: String(u.user_metadata?.name ?? '') || (u.email ?? '').split('@')[0] || 'Pilot',
});

function check(e: { message: string; code?: string } | null, status = 0): void {
  if (!e) return;
  // 22/23 = bad or refused data, 42501 = policy. Anything else (network, expired token, 5xx) is worth retrying.
  if (/^(22|23)/.test(e.code ?? '') || (e.code === '42501' && status !== 401)) throw new RejectedError(e.message);
  throw new Error(e.message);
}

export function friendlyAuthError(e: { message?: string; code?: string; status?: number }): FriendlyError {
  const m = `${e.code ?? ''} ${e.message ?? ''}`.toLowerCase();
  if (m.includes('invalid_credentials') || m.includes('invalid login')) return new FriendlyError('That e-mail and password do not match. Check both and try again.');
  if (m.includes('exist') || m.includes('already')) return new FriendlyError('There is already an account for that e-mail. Sign in instead.');
  if (m.includes('weak') || m.includes('password')) return new FriendlyError('That password is too easy to guess. Use at least 8 characters.');
  if (e.status === 429 || m.includes('rate')) return new FriendlyError('Too many tries in a row. Wait a few minutes, then try again.');
  if (m.includes('fetch') || m.includes('network')) return new FriendlyError('No connection just now. Your flights are safe in this browser; try again when you are online.');
  return new FriendlyError('That did not work. Please try again in a moment.');
}

export function supabaseRemote(url: string, anonKey: string): Remote {
  const sb: SupabaseClient = createClient(url, anonKey, { auth: { storageKey: AUTH_KEY, detectSessionInUrl: false } });

  async function page<T>(run: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<T[]> {
    const out: T[] = [], size = 200;
    for (let from = 0; ; from += size) {
      const { data, error } = await run(from, from + size - 1);
      check(error);
      const rows = (data ?? []) as T[];
      out.push(...rows);
      if (rows.length < size) return out;
    }
  }

  async function signIn(email: string, password: string): Promise<DbUser> {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw friendlyAuthError(error);
    return asUser(data.user);
  }

  return {
    signIn,
    async signUp(email, password, name) {
      let res: Response | null = null;
      try {
        res = await fetch(`${url}/functions/v1/signup`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anonKey },
          body: JSON.stringify({ email, password, name }),
        });
      } catch { throw friendlyAuthError({ message: 'network' }); }
      if (res.ok) return signIn(email, password);
      const body = await res.json().catch(() => ({})) as { error?: string; message?: string };
      if (body.error && body.message) throw new FriendlyError(body.message);
      if (res.status !== 404) throw friendlyAuthError({ status: res.status });
      // the function is not deployed: ordinary sign-up, which may ask for an e-mail confirmation
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
      if (error) throw friendlyAuthError(error);
      if (!data.session || !data.user) throw new FriendlyError('Check your e-mail for a link to confirm the account, then sign in.');
      return asUser(data.user);
    },
    async signOut() { await sb.auth.signOut({ scope: 'local' }); },
    async restore() {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      return data.session ? asUser(data.session.user) : null;
    },
    onSignedOut(cb) { sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') cb(); }); },

    async pullDesigns() {
      const rows = await page<{ design: RocketDesign }>((a, b) => sb.from('designs').select('design').order('edited_at', { ascending: false }).order('id').range(a, b));
      return rows.map((r) => r.design);
    },
    async pullFlights() {
      interface Row { id: string; flown_at: string; design: RocketDesign; launch: FlightListItem['launch']; summary: FlightListItem['summary']; events: FlightListItem['events']; mission_id: string | null; notes: string; thumbnail: string | null; spark: number[] }
      const rows = await page<Row>((a, b) => sb.from('flights')
        .select('id,flown_at,design,launch,summary,events,mission_id,notes,thumbnail,spark').order('flown_at', { ascending: false }).order('id').range(a, b));
      return rows.map((r) => ({
        id: r.id, createdAt: Date.parse(r.flown_at), design: r.design, launch: r.launch, summary: r.summary, events: r.events,
        missionId: r.mission_id, notes: r.notes, thumbnail: r.thumbnail, spark: r.spark,
      }));
    },
    async pullTelemetry(id) {
      const { data, error } = await sb.from('flight_telemetry').select('data').eq('flight_id', id).maybeSingle();
      check(error);
      return (data as { data: string } | null)?.data ?? null;
    },
    async pullProgress() {
      const { data, error } = await sb.from('progress').select('missions,seen_equations').maybeSingle();
      check(error);
      const p = data as { missions: Progress['missions']; seen_equations: string[] } | null;
      return p ? { missions: p.missions, seenEquations: p.seen_equations } : null;
    },
    async pushDesign(uid, d) {
      const { error, status } = await sb.from('designs').upsert({ user_id: uid, id: d.id, name: d.name.slice(0, 80), design: d, edited_at: iso(d.updatedAt) });
      check(error, status);
    },
    async pushFlight(uid, f, telemetry) {
      const s = f.summary;
      const { error, status } = await sb.from('flights').upsert({
        user_id: uid, id: f.id, flown_at: iso(f.createdAt), rocket_name: f.design.name.slice(0, 80), site: f.launch.site, outcome: s.outcome,
        mission_id: f.missionId, apogee: s.apogee, max_speed: s.maxSpeed, max_mach: s.maxMach, flight_time: s.flightTime,
        landing_speed: s.landingSpeed, drift: s.drift, design: f.design, launch: f.launch, summary: s, events: f.events,
        spark: f.spark, thumbnail: f.thumbnail, notes: f.notes,
      });
      check(error, status);
      if (telemetry) {
        const t = await sb.from('flight_telemetry').upsert({ user_id: uid, flight_id: f.id, data: telemetry });
        check(t.error, t.status);
      }
    },
    async pushProgress(uid, p) {
      const { error, status } = await sb.from('progress').upsert({ user_id: uid, missions: p.missions, seen_equations: p.seenEquations });
      check(error, status);
    },
    async dropDesign(id) { const { error, status } = await sb.from('designs').delete().eq('id', id); check(error, status); },
    async dropFlight(id) { const { error, status } = await sb.from('flights').delete().eq('id', id); check(error, status); },
  };
}
