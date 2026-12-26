/** Keeps saved games under a code. One small file per code; nobody's name or address is ever asked for. */
import { createHash, randomInt } from 'node:crypto';
import { get, put } from '@vercel/blob';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LONG = 8, MAX = 3_500_000;
const clean = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const good = (c) => c.length === LONG && [...c].every((x) => LETTERS.includes(x));
const path = (c) => `saves/${createHash('sha256').update(`apogee:${c}`).digest('hex')}.json`;
async function read(c) {
  const r = await get(path(c), { access: 'private', useCache: false }); if (!r || r.statusCode === 404 || !r.stream) return null;
  return JSON.parse(await new Response(r.stream).text());
}
const write = (c, v) => put(path(c), JSON.stringify(v), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
const text = (v, n) => String(v ?? '').slice(0, n), num = (v) => (Number.isFinite(v) ? v : 0);
const note = (n) => ({ company: text(n?.company, 40), day: num(n?.day), cash: num(n?.cash), launches: num(n?.launches) });
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req) {
  try {
    const site = req.headers.get('sec-fetch-site'); if (site && site !== 'same-origin') return reply({ error: 'elsewhere' }, 403);
    const raw = await req.text(); if (raw.length > MAX) return reply({ error: 'big' }, 413);
    let b; try { b = JSON.parse(raw); } catch { return reply({ error: 'bad' }, 400); }
    const data = typeof b.data === 'string' ? b.data : null;
    if (b.op === 'new') {
      if (!data) return reply({ error: 'bad' }, 400);
      for (let i = 0; i < 4; i++) { const code = Array.from({ length: LONG }, () => LETTERS[randomInt(LETTERS.length)]).join(''); if (await read(code)) continue; await write(code, { rev: 1, at: Date.now(), note: note(b.note), data }); return reply({ code, rev: 1 }); }
      return reply({ error: 'busy' }, 503);
    }
    const code = clean(b.code); if (!good(code)) return reply({ error: 'code' }, 404);
    const now = await read(code); if (!now) return reply({ error: 'code' }, 404);
    if (b.op === 'get') return reply(b.rev === now.rev ? { rev: now.rev } : { rev: now.rev, note: now.note, data: now.data });
    if (b.op === 'put') {
      if (!data) return reply({ error: 'bad' }, 400); if (b.rev !== now.rev && !b.force) return reply({ rev: now.rev, note: now.note, error: 'newer' }, 409);
      const rev = now.rev + 1; await write(code, { rev, at: Date.now(), note: note(b.note), data }); return reply({ rev });
    }
    return reply({ error: 'bad' }, 400);
  } catch (e) { console.error(e); return reply({ error: 'server' }, 500); }
}
