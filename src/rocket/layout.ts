/** Turns a RocketDesign into axial positions. Everything is in the full-stack rocket frame (origin = aft plane, +Y nose). */
import type { DesignAnalysis, NoseDesign, RocketDesign, StageDesign } from '../core/types';

export interface StageLayout {
  index: number;
  /** aft plane of the stage (bottom of its boat tail, if any) */
  y0: number;
  /** aft / forward end of the cylindrical tube */
  tube0: number; tube1: number;
  radius: number; wall: number;
  aftRadius: number;          // at y0
  adapter: { y0: number; y1: number; r0: number; r1: number } | null;
  motorRadius: number; motorLength: number;
  throatR: number; exitR: number;
  /** distance the nozzle exit hangs below y0 */
  poke: number;
  bell: number;               // throat to exit
  /** x,z of each motor in the cluster */
  motors: [number, number][];
}
export interface Layout {
  stages: StageLayout[];
  payload: { y0: number; y1: number };
  recovery: { y0: number; y1: number };
  avionics: { y0: number; y1: number };
  noseY0: number; noseR: number; length: number;
  maxBodyR: number; maxR: number;
}

export function clusterOffsets(n: number, rm: number, bodyInner: number): [number, number][] {
  if (n <= 1) return [[0, 0]];
  const ring = n === 5 ? 4 : n === 7 ? 6 : n;
  const centre = n === 5 || n === 7;
  let rr = (rm * 1.06) / Math.sin(Math.PI / ring);
  if (centre) rr = Math.max(rr, rm * 2.1);
  rr = Math.min(rr, Math.max(bodyInner - rm, rm * 0.5));
  const out: [number, number][] = centre ? [[0, 0]] : [];
  for (let i = 0; i < ring; i++) {
    const a = ((i + 0.5) / ring) * Math.PI * 2;
    out.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return out;
}

function stageLength(s: StageDesign, top: boolean): number {
  return s.body.length + (s.boatTail ? s.boatTail.length : 0) + (top ? 0 : s.adapterLength);
}

export function computeLayout(d: RocketDesign, a?: DesignAnalysis): Layout {
  const n = d.stages.length;
  const base = d.stages.reduce((L, s, i) => L + stageLength(s, i === n - 1), 0) + d.nose.length;
  const pay = d.payload.type === 'none' ? 0 : d.payload.length;
  // The sim is the authority on whether the payload bay lives inside the top tube or adds a section.
  const external = a !== undefined && pay > 1e-4 && Math.abs(a.length - (base + pay)) < Math.abs(a.length - base);

  const stages: StageLayout[] = [];
  let y = 0, maxBodyR = 0, maxR = 0;
  d.stages.forEach((s, i) => {
    const y0 = y;
    const tail = s.boatTail ? s.boatTail.length : 0;
    const R = s.body.diameter / 2;
    const tube0 = y0 + tail, tube1 = tube0 + s.body.length;
    const up = d.stages[i + 1];
    let adapter: StageLayout['adapter'] = null;
    y = tube1;
    if (up) {
      const r1 = (up.boatTail ? up.boatTail.aftDiameter : up.body.diameter) / 2;
      adapter = { y0: tube1, y1: tube1 + s.adapterLength, r0: R, r1 };
      y = adapter.y1;
    }
    const m = s.motor;
    const rm = m.diameter / 2 + m.casingWall;
    const throatR = m.throat / 2;
    const exitR = throatR * Math.sqrt(Math.max(1.05, m.expansion));
    const bell = Math.max((exitR - throatR) / Math.tan(0.27), exitR * 0.8);
    const aftRadius = s.boatTail ? s.boatTail.aftDiameter / 2 : R;
    stages.push({
      index: i, y0, tube0, tube1, radius: R, wall: s.body.wall, aftRadius, adapter,
      motorRadius: rm, motorLength: m.grainLength * m.grainCount + rm * 1.2,
      throatR, exitR, bell,
      poke: exitR > rm * 0.86 ? bell * 0.92 : bell * 0.62,
      motors: clusterOffsets(s.cluster, Math.max(rm, exitR * 1.02), (s.boatTail ? Math.min(R, aftRadius) : R) - s.body.wall),
    });
    maxBodyR = Math.max(maxBodyR, R, aftRadius);
    maxR = Math.max(maxR, R + (s.fins ? s.fins.span : 0), aftRadius);
  });
  const top = stages[n - 1];
  if (external) y += pay;
  const payload = { y0: y - pay, y1: y };
  // chute pack sits under the payload; the avionics/control bay under that
  const motorTop = top.tube0 + top.motorLength;
  const free = Math.max(payload.y0 - motorTop, top.radius);
  const dia = Math.max(d.recovery.main?.diameter ?? 0, (d.recovery.drogue?.diameter ?? 0) * 0.8);
  const packed = Math.min(Math.max(dia * dia * 0.012 / Math.max(top.radius, 0.01) + top.radius * 1.6, top.radius * 2), free * 0.62);
  const recovery = { y0: payload.y0 - packed - free * 0.04, y1: payload.y0 - free * 0.04 };
  const avLen = Math.min(top.radius * 1.8, free * 0.25);
  const avionics = { y0: recovery.y0 - avLen - free * 0.03, y1: recovery.y0 - free * 0.03 };
  return { stages, payload, recovery, avionics, noseY0: y, noseR: top.radius, length: y + d.nose.length, maxBodyR, maxR };
}

/** Radius at distance x behind the tip, before tip blunting. */
export function noseRadiusAt(n: Pick<NoseDesign, 'shape' | 'length' | 'param'>, R: number, x: number): number {
  const L = n.length, t = Math.min(1, Math.max(0, x / L));
  switch (n.shape) {
    case 'conical': return R * t;
    case 'elliptical': return R * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    case 'parabolic': return R * (2 * t - t * t);
    case 'power': return R * Math.pow(t, Math.min(1, Math.max(0.2, n.param)));
    case 'haack': {
      const th = Math.acos(1 - 2 * t);
      const C = Math.min(1, Math.max(0, n.param));
      return R * Math.sqrt(Math.max(0, (th - Math.sin(2 * th) / 2 + C * Math.sin(th) ** 3) / Math.PI));
    }
    default: {
      if (L <= R) return R * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
      const rho = (R * R + L * L) / (2 * R);
      return Math.sqrt(Math.max(0, rho * rho - (L - x) * (L - x))) + R - rho;
    }
  }
}

/** Profile [r, y] from the base (y = 0) to the tip (y = L), with a machined tip radius. */
export function noseProfile(n: NoseDesign, R: number, rings: number): [number, number][] {
  const L = n.length;
  const f = (x: number) => noseRadiusAt(n, R, x);
  const rt = Math.min(R * 0.5, R * 0.045 + 0.0006);
  // find where a sphere of radius rt is tangent to the curve
  let xt = 0, xc = 0, rs = 0;
  const N = 200;
  for (let i = 1; i < N; i++) {
    const x = L * 0.4 * (i / N) ** 2;
    const h = Math.max(x * 0.02, 1e-6);
    const dr = (f(x + h) - f(x - h)) / (2 * h);
    const sr = f(x) * Math.sqrt(1 + dr * dr);
    if (sr >= rt) { xt = x; xc = x + f(x) * dr; rs = sr; break; }
  }
  const x0 = xc - rs;                        // new tip, slightly behind the ideal point
  const k = L / (L - x0);
  const out: [number, number][] = [];
  const cap = 7;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const x = xt + (L - xt) * (1 - Math.sin(t * Math.PI / 2) * 0.35 - t * 0.65);
    out.push([Math.max(0, f(x)), L - (x - x0) * k]);
  }
  const phi = Math.acos(Math.min(1, Math.max(-1, (xc - xt) / rs)));
  for (let i = 1; i <= cap; i++) {
    const p = phi * (1 - i / cap);
    out.push([rs * Math.sin(p), L - (xc - rs * Math.cos(p) - x0) * k]);
  }
  out[0] = [R, 0];
  out[out.length - 1] = [0, L];
  return out;
}
