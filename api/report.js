/** What a console says about its picture: chip name, how far it got, and what went wrong. Nothing about the player. */
import { put } from '@vercel/blob';
export async function POST(req) {
  try {
    const site = req.headers.get('sec-fetch-site'); if (site && site !== 'same-origin') return new Response(null, { status: 403 });
    const raw = await req.text(); if (raw.length > 4000) return new Response(null, { status: 413 }); const b = JSON.parse(raw); if (b?.app !== 'apogee') return new Response(null, { status: 400 });
    console.log('PICTURE ' + JSON.stringify(b)); await put(`reports/${new Date().toISOString().replace(/[:.]/g, '-')}-${String(b.kind).replace(/[^a-z]/g, '').slice(0, 12)}.json`, raw, { access: 'private', addRandomSuffix: true, contentType: 'application/json' }); return new Response(null, { status: 204 });
  } catch (e) { console.error(e); return new Response(null, { status: 500 }); }
}
