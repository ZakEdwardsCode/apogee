// Creates a confirmed account straight away, so nobody waits for an e-mail to play a game.
// Deploy with verify_jwt = false (see supabase/config.toml).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkSignUp } from './validate.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};
const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function secretKey(): string {
  const old = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (old) return old;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  const k = keys.default ?? Object.values(keys)[0];
  if (!k) throw new Error('No service key in the environment');
  return k;
}

async function hashIp(req: Request, salt: string): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${ip}`));
  return [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method', message: 'Send a POST request.' });
  try {
    const text = await req.text();
    if (text.length > 2048) return reply(413, { error: 'too_big', message: 'That is far too much text.' });
    let body: unknown;
    try { body = JSON.parse(text); } catch { return reply(400, { error: 'bad_request', message: 'Something was missing. Fill in all three boxes.' }); }
    const c = checkSignUp(body);
    if (!c.ok) return reply(400, { error: c.error, message: c.message });

    const key = secretKey();
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });

    const gate = await admin.rpc('signup_allowed', { p_ip_hash: await hashIp(req, key) });
    if (gate.error) throw gate.error;
    if (!gate.data) return reply(429, { error: 'too_many', message: 'Too many new accounts from here in the last hour. Try again a bit later.' });

    const { error } = await admin.auth.admin.createUser({
      email: c.value.email, password: c.value.password, email_confirm: true, user_metadata: { name: c.value.name },
    });
    if (error) {
      const m = `${error.code ?? ''} ${error.message}`.toLowerCase();
      if (m.includes('exist') || m.includes('already')) return reply(409, { error: 'exists', message: 'There is already an account for that e-mail. Sign in instead.' });
      if (m.includes('password')) return reply(400, { error: 'weak_password', message: 'That password is too easy to guess. Try three random words.' });
      if (m.includes('email')) return reply(400, { error: 'bad_email', message: 'That e-mail address was not accepted. Try another.' });
      throw error;
    }
    return reply(200, { ok: true });
  } catch (e) {
    console.error('signup failed', e);
    return reply(500, { error: 'server', message: 'The account could not be made just now. Please try again in a minute.' });
  }
});
