import { createDb, type ApogeeData } from './db';
import type { DbUser } from './remote';
import { openLocal } from './store';

export type { ApogeeData, SyncState } from './db';
export type { FlightListItem } from './remote';
export { FriendlyError } from './remote';
export { packTelemetry, unpackTelemetry } from './codec';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const USER_KEY = 'apogee.user';

/** Keeps thumbnails small enough for lists: 320 px wide JPEG, or nothing. */
async function shrink(dataUrl: string): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const w = Math.min(320, bmp.width), h = Math.round((bmp.height / bmp.width) * w);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h); bmp.close();
    for (const q of [0.75, 0.5]) { const s = c.toDataURL('image/jpeg', q); if (s.length < 60_000) return s; }
  } catch { /* a missing picture is fine */ }
  return null;
}

export const db: ApogeeData = createDb({
  local: openLocal,
  remote: url && anon ? async () => (await import('./supabase')).supabaseRemote(url, anon) : null,
  session: {
    read() { try { return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as DbUser | null; } catch { return null; } },
    write(u) { try { if (u) localStorage.setItem(USER_KEY, JSON.stringify(u)); else localStorage.removeItem(USER_KEY); } catch { /* private mode */ } },
  },
  shrink,
});

if (typeof window !== 'undefined') window.addEventListener('online', () => { void db.sync(); });
