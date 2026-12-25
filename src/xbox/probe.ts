/** Times each part of the drawing on a real console and sends it home every so often, because nobody building this has one on the desk. Nothing about the player. */
import type * as THREE from 'three';
import { guard, isXboxApp } from '@/render/guard';
import { get } from '@/core/store';
interface Ext { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
interface Eng { renderer: THREE.WebGLRenderer; composer: { passes: { name: string; enabled: boolean; render: (...a: never[]) => void }[] }; environment: { prepare: (...a: never[]) => void }; quality: string; render: (c: never) => void }
export function startProbe(engine: unknown): void {
  if (!isXboxApp() && !new URLSearchParams(location.search).has('probe')) return;
  const e = engine as Eng, gl = e.renderer.getContext() as WebGL2RenderingContext, x = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Ext | null;
  const sums: Record<string, [number, number]> = {}, wait: [string, WebGLQuery][] = []; let open: string | null = null, frame = 0, cpu = 0, cpuN = 0, long = 0, gaps: number[] = [], last = 0, sent = 0, from = performance.now();
  const add = (k: string, ms: number): void => { const s = sums[k] ??= [0, 0]; s[0] += ms; s[1]++; };
  const end = (): void => { if (open && x) gl.endQuery(x.TIME_ELAPSED_EXT); open = null; };
  const begin = (k: string): void => { end(); if (!x || frame % 6 || wait.length > 60) return; const q = gl.createQuery(); if (!q) return; gl.beginQuery(x.TIME_ELAPSED_EXT, q); wait.push([k, q]); open = k; };
  const seen = new WeakSet<object>();
  const hook = (): void => e.composer.passes.forEach((p, i) => { if (seen.has(p)) return; seen.add(p); const f = p.render; p.render = function (this: unknown, ...a: never[]) { begin(`${i}.${p.name}`); try { f.apply(this, a); } finally { end(); } }; });
  const sh = e.renderer.shadowMap as unknown as { render: (...a: never[]) => void }, shadow = sh.render; sh.render = function (this: unknown, ...a: never[]) { const was = open; if (was) begin('shadow'); shadow.apply(this, a); if (was) begin(was); };
  const pre = e.environment.prepare; e.environment.prepare = function (this: unknown, ...a: never[]) { begin('sky'); try { pre.apply(this, a); } finally { end(); } };
  const draw = e.render; e.render = function (this: unknown, c: never) {
    hook(); frame++; const t = performance.now(); if (last) { const g = t - last; if (g < 500) { gaps.push(g); if (g > 25) long++; } } last = t;
    draw.call(this, c); cpu += performance.now() - t; cpuN++;
    if (x && wait.length && frame % 6 === 3) { const bad = gl.getParameter(x.GPU_DISJOINT_EXT) as boolean; while (wait.length && gl.getQueryParameter(wait[0]![1], gl.QUERY_RESULT_AVAILABLE)) { const [k, q] = wait.shift()!; if (!bad) add(k, (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6); gl.deleteQuery(q); } }
    if (t - from > 15_000 && gaps.length > 60 && sent < 40) {
      gaps.sort((a, b) => a - b); const i = e.renderer.info.render, r = (v: number): number => Math.round(v * 100) / 100, n = Math.max(1, frame / 6);
      guard.report('speed', { phase: get().phase, step: get().fieldStep, tier: e.quality, size: [gl.drawingBufferWidth, gl.drawingBufferHeight], mid: r(gaps[gaps.length >> 1]!), worst: r(gaps[Math.floor(gaps.length * .99)]!), late: r(long / gaps.length), code: r(cpu / cpuN), calls: i.calls, tris: i.triangles, timer: !!x, gpu: Object.fromEntries(Object.entries(sums).map(([k, s]) => [k, r(s[0] / Math.min(n, s[1]))])) });
      for (const k of Object.keys(sums)) delete sums[k]; gaps = []; long = cpu = cpuN = 0; frame = 0; from = t; sent++;
    }
  };
}
