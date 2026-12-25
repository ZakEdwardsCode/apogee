/** Our Xbox app carries the big files (pictures, models, land) on the console. Each is used only while it matches the website's copy, so an update still arrives by itself. */
import { DefaultLoadingManager } from 'three';
import { guard, isXboxApp } from '@/render/guard';

const HOME = 'https://apogee.example', OFF = 'apogee.nolocal';
export const here = { host: HOME, files: [] as string[] };
type List = Record<string, string>;
/** pure: which files are the same in both places */
export const same = (mine: List, live: List): string[] => Object.keys(mine).filter((k) => mine[k] === live[k]);
let have = new Set<string>();
/** where to read a file from. Takes and gives back addresses such as /assets/world/tex/a.webp */
export const local = (url: string): string => have.has(url) ? HOME + url : url;

/** `again` starts the game over; it is only called while the game is still opening */
export async function findLocal(again: () => void): Promise<void> {
  if (!isXboxApp() || !/ApogeeXbox\/[2-9]/.test(navigator.userAgent)) return;
  try {
    if (sessionStorage.getItem(OFF)) { guard.report('files', { note: 'using the website' }); return; }
    const get = (u: string): Promise<List> => fetch(u, { signal: AbortSignal.timeout(6000), cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json() as Promise<List>; });
    const [mine, live] = await Promise.all([get(`${HOME}/files.json`), get('/assets/files.json')]); here.files = same(mine, live); have = new Set(here.files);
    DefaultLoadingManager.setURLModifier(local); DefaultLoadingManager.onError = (u) => { if (!u.startsWith(HOME) && !have.has(u)) return; guard.report('files', { note: `would not open ${u}` }); if (dropLocal()) again(); }; guard.report('files', { local: here.files.length, of: Object.keys(live).length });
  } catch (e) { guard.report('files', { note: String(e).slice(0, 200) }); }
}
/** a file on the console would not open: read everything from the website instead. True when it is worth starting again. */
export function dropLocal(): boolean { if (!have.size) return false; try { sessionStorage.setItem(OFF, '1'); return true; } catch { return false; } }
