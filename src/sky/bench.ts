/** Runs once per version on the console, behind the loading screen: how fast its graphics chip really is for us, and what each part of the picture costs. Nothing about the player, and nothing on screen changes. */
import * as THREE from 'three';
import type { Post } from './post';
export const BENCH = '3';
const KEY = 'apogee.bench';
export const benchDue = (on: boolean): boolean => { try { return on && localStorage.getItem(KEY) !== BENCH; } catch { return false; } };
export interface Look { name: string; at: () => void }
export async function bench(R: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, post: Post, parts: Record<string, THREE.Object3D[]>, looks: Look[], cut: { value: number }, sharp: THREE.Texture[], /** one go at each, for trying this out on a slow computer */ quick = false): Promise<Record<string, unknown>> {
  try { localStorage.setItem(KEY, BENCH); } catch { /* private mode */ } // set first: if this ever goes wrong it is not tried again
  const g = R.getContext() as WebGL2RenderingContext, t00 = performance.now(), px = new Uint8Array(4), out: Record<string, unknown> = {}, late = (): boolean => performance.now() - t00 > (quick ? 70_000 : 14_000);
  // reading one dot back makes us wait until the chip has truly finished
  const done = (): void => { g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }, best = (f: () => void, n = 3): number => { let b = 1e9; if (quick) n = 1; for (let i = 0; i < n; i++) { const t = performance.now(); f(); done(); b = Math.min(b, performance.now() - t); } return +b.toFixed(1); };
  const info = g.getExtension('WEBGL_debug_renderer_info'); out.chip = info ? g.getParameter(info.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  // how often the screen itself comes round when almost nothing is drawn
  const beat = async (draw: () => void): Promise<number> => { const t: number[] = []; let was = performance.now(); for (let i = 0; i < 24; i++) { await new Promise<void>(r => requestAnimationFrame(() => r())); draw(); const n = performance.now(); if (i > 3) t.push(n - was); was = n; } t.sort((a, b) => a - b); return +t[t.length >> 1]!.toFixed(1); };
  const s2 = new THREE.Scene(), c2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', mk = (f: string): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false });
  const paint = mk('void main(){ gl_FragColor = vec4(.001); }'), think = mk('void main(){ vec4 a = gl_FragCoord.xyxy * vec4(.001, .0013, .0007, .0017) + vec4(.1, .2, .3, .4), b = a.wzyx * vec4(.9, .7, .8, .6); for (int i = 0; i < 1024; i++) { a = a * b + vec4(.37, .31, .29, .23); b = b * a.yzwx - vec4(.21, .17, .13, .11); } gl_FragColor = clamp(a, 0.0, .001); }'), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint); quad.frustumCulled = false; s2.add(quad);
  const keep = R.autoClear, all = (m: THREE.ShaderMaterial, n: number): void => { quad.material = m; R.autoClear = false; R.setRenderTarget(null); for (let i = 0; i < n; i++) R.render(s2, c2); R.autoClear = keep; };
  best(() => all(paint, 1), 1); best(() => all(think, 1), 1); out.empty = best(() => undefined); out.paint100 = best(() => all(paint, 100)); out.think = best(() => all(think, 1)); out.beat = await beat(() => all(paint, 1));
  for (const l of looks) {
    if (late()) break; l.at(); const go = (): void => { R.info.reset(); post.render(scene, cam); }, r: Record<string, number> = {}; best(go, 2); r.all = best(go, 4); r.calls = R.info.render.calls;
    { let js = 0; for (let i = 0; i < 6; i++) { const t = performance.now(); go(); js += performance.now() - t; done(); } r.js = +(js / 6).toFixed(1); } // how long our own side takes to hand the picture over
    for (const [k, os] of Object.entries(parts)) { if (late()) break; const was = os.map(o => o.visible); if (!was.some(Boolean)) continue; os.forEach(o => { o.visible = false; }); r['no ' + k] = best(go); os.forEach((o, i) => { o.visible = was[i]!; }); }
    if (!late()) { const a = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; r['no shadow drawing'] = best(go); R.shadowMap.autoUpdate = a; }
    for (const [v, k] of [[1, 'no stone depth'], [2, 'plain ground']] as const) if (!late()) { cut.value = v; r[k] = best(go); } cut.value = 0;
    if (!late()) { const was = sharp.map(t => t.anisotropy), set = (n: number[]): void => sharp.forEach((t, i) => { t.anisotropy = n[i]!; g.bindTexture(g.TEXTURE_2D_ARRAY, (R.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture); const e = g.getExtension('EXT_texture_filter_anisotropic'); if (e) g.texParameterf(g.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, n[i]!); R.resetState(); }); set(was.map(() => 1)); r['no slant reading'] = best(go); set(was); }
    const n = post.edges; for (const e of [2, 0]) if (!late()) { post.smooth(e); best(go, 1); r['edges ' + e] = best(go); } post.smooth(n);
    r.again = best(go, 3); out[l.name] = r; await new Promise<void>(q => requestAnimationFrame(() => q()));
  }
  paint.dispose(); think.dispose(); quad.geometry.dispose(); R.setRenderTarget(null); out.took = Math.round(performance.now() - t00); return out;
}
/** how long the graphics chip itself is busy with a picture during real play: one in every fifteen is timed, and the answer is collected later so nothing ever waits for it */
export function chipClock(g: WebGL2RenderingContext, on: boolean): { start(): boolean; stop(): void; /** middle and slowest, in ms, since last asked */ read(): [number, number] | null } {
  const e = on ? g.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null : null, seen: number[] = []; let q: WebGLQuery | null = null, busy = false, n = 0;
  return { start() { if (!e) return false; if (q && !busy && g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE)) { if (!g.getParameter(e.GPU_DISJOINT_EXT)) seen.push(g.getQueryParameter(q, g.QUERY_RESULT) / 1e6); g.deleteQuery(q); q = null; } if (q || ++n % 15) return false; q = g.createQuery(); if (!q) return false; g.beginQuery(e.TIME_ELAPSED_EXT, q); busy = true; return true; },
    stop() { g.endQuery(e!.TIME_ELAPSED_EXT); busy = false; }, read() { if (!seen.length) return null; const s = seen.splice(0).sort((a, b) => a - b); return [+s[s.length >> 1]!.toFixed(1), +s[s.length - 1]!.toFixed(1)]; } };
}
