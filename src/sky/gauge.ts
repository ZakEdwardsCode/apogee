/** How long the graphics chip itself takes over a picture, asked now and then, never waited for. With the time the code takes, it says which of the two is holding things up. */
export class Gauge {
  private g: WebGL2RenderingContext; private e: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null; private q: WebGLQuery | null = null; private open = false; private n = 0; private seen: number[] = [];
  constructor(g: WebGL2RenderingContext, private every = 20) { this.g = g; this.e = g.getExtension('EXT_disjoint_timer_query_webgl2') as Gauge['e']; }
  start(): void { const { g, e } = this; if (!e) return; if (this.q) { if (!g.getQueryParameter(this.q, g.QUERY_RESULT_AVAILABLE)) return; if (!g.getParameter(e.GPU_DISJOINT_EXT)) this.seen.push(g.getQueryParameter(this.q, g.QUERY_RESULT) as number / 1e6); g.deleteQuery(this.q); this.q = null; } if (++this.n % this.every) return; this.q = g.createQuery(); if (this.q) { g.beginQuery(e.TIME_ELAPSED_EXT, this.q); this.open = true; } }
  stop(): void { if (this.open && this.e) { this.g.endQuery(this.e.TIME_ELAPSED_EXT); this.open = false; } }
  /** middle and near-worst since last asked, in ms; nothing if this machine will not say */
  take(): [number, number] | null { const s = this.seen.sort((a, b) => a - b); this.seen = []; return s.length ? [+s[s.length >> 1]!.toFixed(1), +s[Math.floor(s.length * .95)]!.toFixed(1)] : null; }
}
