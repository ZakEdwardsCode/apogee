/** Photographs of the game that a console takes while testing itself. Kept private: each can only be read by its long random name, which is written nowhere but the private log. */
import { randomBytes } from 'node:crypto'; import { del, get, list, put } from '@vercel/blob';
const word = (s) => String(s ?? '').replace(/[^a-z]/g, '').slice(0, 12) || 'x', MOST = 300;
export async function POST(req) {
  try {
    const site = req.headers.get('sec-fetch-site'); if (site && site !== 'same-origin') return new Response(null, { status: 403 });
    if (Number(req.headers.get('content-length')) > 3e6) return new Response(null, { status: 413 });
    const b = Buffer.from(await req.arrayBuffer()); if (b.length > 3e6) return new Response(null, { status: 413 }); if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return new Response(null, { status: 400 });
    const q = new URL(req.url).searchParams, id = `${Date.now()}-${word(q.get('try'))}-${word(q.get('spot'))}-${randomBytes(16).toString('hex')}`; await put(`trial/${id}.webp`, b, { access: 'private', addRandomSuffix: false, contentType: 'image/webp' }); console.log('PICTURE SHOT ' + id);
    const { blobs } = await list({ prefix: 'trial/', limit: 1000 }); if (blobs.length > MOST) await del(blobs.sort((a, c) => a.pathname < c.pathname ? -1 : 1).slice(0, blobs.length - MOST).map((x) => x.url)); // only ever the oldest photographs from here
    return new Response('sent');
  } catch (e) { console.error(e); return new Response(null, { status: 500 }); }
}
export async function GET(req) {
  try { const id = new URL(req.url).searchParams.get('id') ?? ''; if (!/^\d{13}-[a-z]{1,12}-[a-z]{1,12}-[0-9a-f]{32}$/.test(id)) return new Response(null, { status: 404 }); const r = await get(`trial/${id}.webp`, { access: 'private' }); if (!r?.stream) return new Response(null, { status: 404 }); return new Response(r.stream, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } }); } catch (e) { console.error(e); return new Response(null, { status: 500 }); }
}
