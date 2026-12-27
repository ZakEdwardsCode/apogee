/** The console's full-quality map and models. Downloaded once, kept on the console, and only fetched again when a file changes. If anything goes wrong the game simply uses the website's own pictures. */
import * as THREE from 'three';
type Big = Record<string, [string, number]>;
const BOX = 'apogee-big', key = (u: string, h: string): string => `${u}?v=${h}`;
let list: Big = {}, on = false;
/** true once every file is on this machine */
export const installed = (): boolean => on;
/** pure: what is missing, and what is old */
export function plan(want: Big, have: string[]): { get: string[]; drop: string[]; bytes: number } { const ok = new Set(Object.entries(want).map(([u, [h]]) => key(u, h))), got = new Set(have), get = Object.keys(want).filter(u => !got.has(key(u, want[u]![0]))); return { get, drop: have.filter(k => !ok.has(k)), bytes: get.reduce((s, u) => s + want[u]![1], 0) }; }
/** a dropped connection is tried again twice; whatever arrived is kept, so each try carries on from the last */
export async function install(tell: (done: number, all: number) => void): Promise<string> { let note = ''; for (let i = 0; i < 3 && !on; i++) { if (i) await new Promise(r => setTimeout(r, 2000)); note = await once(tell); } return note; }
async function once(tell: (done: number, all: number) => void): Promise<string> {
  try {
    const r = await fetch('/assets/big.json', { cache: 'no-cache', signal: AbortSignal.timeout(8000) }); if (!r.ok) return `list ${r.status}`; list = await r.json() as Big;
    const box = await caches.open(BOX), have = (await box.keys()).map(q => { const u = new URL(q.url); return u.pathname + u.search; }), p = plan(list, have); let done = 0, beat = performance.now(); const stop = new AbortController(), watch = setInterval(() => { if (performance.now() - beat > 25_000) stop.abort(); }, 1000); if (p.get.length) tell(0, p.bytes);
    try { const todo = [...p.get]; await Promise.all(Array.from({ length: 6 }, async () => { for (let u = todo.shift(); u; u = todo.shift()) { const [h, size] = list[u]!, a = await fetch(key(u, h), { signal: stop.signal }); if (!a.ok || !a.body) throw new Error(`${u} ${a.status}`); const parts: Uint8Array<ArrayBuffer>[] = [], rd = a.body.getReader(); let n = 0; for (let q = await rd.read(); !q.done; q = await rd.read()) { parts.push(q.value); n += q.value.length; done += q.value.length; beat = performance.now(); tell(done, p.bytes); } if (n !== size) throw new Error(`${u} is ${n}, not ${size}`); await box.put(key(u, h), new Response(new Blob(parts))); } })); }
    finally { clearInterval(watch); stop.abort(); }
    await Promise.all(p.drop.map(k => box.delete(k))); on = Object.keys(list).length > 0; return `${p.get.length} new of ${Object.keys(list).length}`;
  } catch (e) { return String(e).slice(0, 200); }
}
/** one installed file */
export async function big(u: string): Promise<ArrayBuffer> { const h = list[u]?.[0]; if (!h) throw new Error(`not listed: ${u}`); const r = await (await caches.open(BOX)).match(key(u, h)); if (!r) throw new Error(`not here: ${u}`); return r.arrayBuffer(); }
/** a set of materials, ready for the graphics chip as it is: nothing to unpack into plain pixels, a quarter of the memory, and quicker to read while drawing */
export async function bigStack(set: string, n: number, srgb: boolean, aniso: number, W = 2048): Promise<THREE.CompressedArrayTexture> {
  const sizes: number[] = []; for (let w = W; w >= 1; w >>= 1) sizes.push(Math.max(1, w >> 2) ** 2 * 16); const all = sizes.map(s => new Uint8Array(s * n));
  await Promise.all(Array.from({ length: n }, async (_, i) => { const d = new Uint8Array(await new Response(new Blob([await big(`/assets/big/${set}_${String(i).padStart(2, '0')}.bin`)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); let at = 0; if (d.length !== sizes.reduce((a, b) => a + b, 0)) throw new Error(`${set} ${i}: ${d.length}`); sizes.forEach((s, m) => { all[m]!.set(d.subarray(at, at + s), s * i); at += s; }); }));
  const t = new THREE.CompressedArrayTexture(all.map((data, m) => ({ data, width: Math.max(1, W >> m), height: Math.max(1, W >> m) })) as unknown as THREE.CompressedTextureMipmap[], W, W, n, THREE.RGBA_BPTC_Format, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { for (const m of t.mipmaps as unknown as { data: unknown }[]) m.data = null; t.onUpdate = null; }; return t; }
