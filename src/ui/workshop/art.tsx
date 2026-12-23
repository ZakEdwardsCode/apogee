/** Little drawings for pickers and the parts rail. All drawn from the same geometry the real rocket uses. */
import type { ReactNode } from 'react';
import type { ChuteDesign, FinDesign, FinPlanform, FinSection, GrainShape, MaterialId, NoseShape, PartRef, PatternId, PayloadType, PropellantId, RocketDesign } from '@/core/types';
import { PROPELLANTS } from '@/core/defaults';
import { finPath, nosePath } from '@/ui/kit';

const INK = '#14213d';
const line = { stroke: INK, strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const Box = ({ w = 44, h = 34, children }: { w?: number; h?: number; children: ReactNode }): ReactNode => <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">{children}</svg>;

export const NoseArt = ({ shape, on }: { shape: NoseShape; on?: boolean }): ReactNode => <Box><g transform="translate(40 17) rotate(-90)"><path d={nosePath({ shape, length: 34, param: shape === 'power' ? 0.5 : 0 }, 11, 0, -36)} fill={on ? '#ff5a1f' : '#c3cde0'} {...line} /></g></Box>;

const FINS: Record<FinPlanform, Pick<FinDesign, 'planform' | 'rootChord' | 'tipChord' | 'span' | 'sweep'>> = {
  trapezoid: { planform: 'trapezoid', rootChord: 24, tipChord: 11, span: 19, sweep: 9 }, delta: { planform: 'delta', rootChord: 26, tipChord: 0, span: 20, sweep: 26 },
  swept: { planform: 'swept', rootChord: 19, tipChord: 10, span: 20, sweep: 19 }, elliptical: { planform: 'elliptical', rootChord: 25, tipChord: 0, span: 19, sweep: 0 }, grid: { planform: 'grid', rootChord: 26, tipChord: 26, span: 24, sweep: 0 },
};
export const FinArt = ({ planform, on }: { planform: FinPlanform; on?: boolean }): ReactNode => { const f = FINS[planform]; return <Box><path d="M10 1V33" stroke="#8b98b3" strokeWidth="5" strokeLinecap="round" /><g transform="translate(13 3)"><path d={finPath(f)} fill={on ? '#ff5a1f' : '#c3cde0'} {...line} />{planform === 'grid' && <path d="M6 9.100v6.500M12 9.100v6.500M18 9.100v6.500M0 12.300h24" {...line} strokeWidth={1.200} fill="none" />}</g></Box>; };
export const SectionArt = ({ section, on }: { section: FinSection; on?: boolean }): ReactNode => { const d = { square: 'M3 12h38v10H3z', rounded: 'M8 12h28a5 5 0 010 10H8a5 5 0 010-10z', airfoil: 'M3 18C5 10 14 9 22 11.500C30 13.500 38 16 42 18C32 21.500 10 25 3 18z', diamond: 'M3 17L22 11l19 6-19 6z' }[section]; return <Box><path d={d} fill={on ? '#ff5a1f' : '#c3cde0'} {...line} /></Box>; };

/** end-on view of the propellant */
export const GrainArt = ({ grain, on, size = 34, core = 0.36, fill }: { grain: GrainShape; on?: boolean; size?: number; core?: number; fill?: string }): ReactNode => {
  const r = 14 * core + 1; const star = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? r * 0.550 : r * 1.250; return `${17 + q * Math.cos(a)} ${17 + q * Math.sin(a)}`; }).join('L');
  return <Box w={34} h={34}><g transform={size === 34 ? undefined : ''}><circle cx="17" cy="17" r="15" fill={fill ?? (on ? '#ff5a1f' : '#c3cde0')} stroke={INK} strokeWidth="2.600" />{grain === 'bates' && <circle cx="17" cy="17" r={r} fill="#fff" {...line} />}{grain === 'star' && <path d={`M${star}Z`} fill="#fff" {...line} />}{grain === 'moonburner' && <circle cx={17 + Math.max(0, 12.500 - r) * 0.700} cy="17" r={r} fill="#fff" {...line} />}{grain === 'endburner' && <path d="M9 13q4-4 8 0t8 0M9 20q4-4 8 0t8 0" stroke="#fff" strokeWidth="2.200" fill="none" strokeLinecap="round" />}</g></Box>;
};
export const PropellantArt = ({ id }: { id: PropellantId }): ReactNode => { const p = PROPELLANTS[id]; return <Box><path d="M3 9h8l3 4v8l-3 4H3z" fill="#4a5878" /><path d={`M14 14C22 8 32 12 41 17C32 22 22 26 14 20z`} fill={p.flame} stroke="#14213d55" /><path d="M14 15.500C20 13 25 15 29 17C25 19 20 21 14 18.500z" fill="#fff" />{p.smoke > 0.500 && <g fill="#c3cde0"><circle cx="35" cy="9" r="4" /><circle cx="40" cy="26" r="3.500" /><circle cx="29" cy="27" r="2.500" /></g>}</Box>; };

export const MaterialArt = ({ id }: { id: MaterialId }): ReactNode => {
  const base: Record<MaterialId, string> = { cardboard: '#c69a63', plywood: '#e2bd84', plastic: '#ff8a4a', fibreglass: '#cfe3d0', carbon: '#2a3346', aluminium: '#cdd6e2', titanium: '#9aa3b3', steel: '#76839b' };
  const over: Record<MaterialId, ReactNode> = {
    cardboard: <path d="M-4 34L22-2M8 36L36-2M24 36L50 0" stroke="#a87c46" strokeWidth="2" />, plywood: <path d="M0 8c12-4 20 5 44 0M0 17c14 4 24-6 44 1M0 26c10-3 26 4 44-1" stroke="#bd8f50" strokeWidth="1.600" fill="none" />,
    plastic: <path d="M0 5h44M0 10h44M0 15h44M0 20h44M0 25h44M0 30h44" stroke="#d9611f" strokeWidth="1.200" />, fibreglass: <path d="M0 6h44M0 14h44M0 22h44M0 30h44M6 0v34M15 0v34M24 0v34M33 0v34M42 0v34" stroke="#9fc2a4" strokeWidth="2.400" opacity=".7" />,
    carbon: <g fill="#4a566f">{Array.from({ length: 24 }, (_, i) => <path key={i} d="M0 0h5.500l-5.500 5.500zM11 0v5.500H5.500z" transform={`translate(${(i % 4) * 11} ${Math.floor(i / 4) * 5.700})`} />)}</g>,
    aluminium: <path d="M0 4h44M0 9h30M10 13h34M0 19h44M0 24h26M14 29h30" stroke="#eef2f8" strokeWidth="1.400" />, titanium: <path d="M0 34L14 0h9L9 34z" fill="#c9b8ef" opacity=".6" />, steel: <><path d="M4 34L20 0h7L11 34zM30 34L44 4V0h-2L26 34z" fill="#a9b5ca" opacity=".7" /></>,
  };
  return <svg viewBox="0 0 44 34" width="44" height="30" aria-hidden="true"><defs><clipPath id={`mat-${id}`}><rect width="44" height="34" rx="8" /></clipPath></defs><g clipPath={`url(#mat-${id})`}><rect width="44" height="34" fill={base[id]} />{over[id]}</g></svg>;
};
export const PatternArt = ({ id, base, accent }: { id: PatternId; base: string; accent: string }): ReactNode => {
  const o: Record<PatternId, ReactNode> = { solid: null, bands: <path d="M6 0h7v34H6zM16 0h3v34h-3zM34 0h5v34h-5z" />, stripes: <path d="M0 11h44v4H0zM0 19h44v4H0z" />, checker: <g>{Array.from({ length: 12 }, (_, i) => <rect key={i} width="7.400" height="11" x={(i % 6) * 7.400} y={(i % 2) * 11} />)}<path d="M0 22h7.400v12H0zM14.800 22h7.400v12h-7.400zM29.600 22H37v12h-7.400z" /></g>, spiral: <path d="M0 34L12 0h8L8 34zM22 34L34 0h8L30 34z" />, flames: <path d="M0 0H16Q34 4 22 8Q42 12 24 16Q38 20 20 24Q34 29 14 34H0z" />, split: <path d="M0 17h44v17H0z" /> };
  return <svg viewBox="0 0 44 34" width="44" height="30" aria-hidden="true"><defs><clipPath id={`pat-${id}`}><rect x="1" y="5" width="42" height="24" rx="12" /></clipPath></defs><g clipPath={`url(#pat-${id})`}><rect width="44" height="34" fill={base} /><g fill={accent}>{o[id]}</g></g><rect x="1" y="5" width="42" height="24" rx="12" fill="none" stroke={INK} strokeWidth="1.600" /></svg>;
};
export const PayloadArt = ({ type, on }: { type: PayloadType; on?: boolean }): ReactNode => {
  const f = on ? '#ff5a1f' : '#c3cde0'; const a: Record<PayloadType, ReactNode> = {
    none: <><circle cx="22" cy="17" r="11" fill="none" {...line} stroke="#8b98b3" strokeDasharray="4 4" /></>, altimeter: <><rect x="8" y="8" width="28" height="18" rx="3" fill={f} {...line} /><path d="M13 21l5-7 4 4 5-6" fill="none" {...line} /><circle cx="31" cy="21" r="1.500" fill={INK} /></>,
    camera: <><rect x="6" y="10" width="26" height="17" rx="3" fill={f} {...line} /><path d="M32 15l7-3v13l-7-3z" fill={f} {...line} /><circle cx="17" cy="18.500" r="5" fill="#fff" {...line} /></>, egg: <path d="M22 4c6 0 10 9 10 15s-4 11-10 11-10-5-10-11S16 4 22 4z" fill={on ? '#ffd9a8' : '#eef2f8'} {...line} />,
    weather: <><path d="M10 25h24M22 25V9" fill="none" {...line} /><path d="M12 9h20M12 9a3 3 0 106 0M26 9a3 3 0 106 0" fill={f} {...line} /></>, cubesat: <><rect x="16" y="10" width="13" height="14" fill={f} {...line} /><path d="M2 12h12v10H2zM31 12h12v10H31zM8 12v10M37 12v10" fill="#8fc7ff" {...line} /></>,
  }; return <Box>{a[type]}</Box>;
};
export const ChuteArt = ({ c, shape, on }: { c?: ChuteDesign; shape?: ChuteDesign['shape']; on?: boolean }): ReactNode => {
  const s = shape ?? c?.shape ?? 'hemispherical'; const A = c?.colourA ?? (on ? '#ff5a1f' : '#c3cde0'), B = c?.colourB ?? '#fff';
  if (s === 'cruciform') return <Box><path d="M4 12Q22-1 40 12L34 17Q22 9 10 17z" fill={A} {...line} /><path d="M17 5.500h10l1 11H16z" fill={B} {...line} /><path d="M4 12L22 32L40 12M10 17l12 15 12-15" fill="none" {...line} strokeWidth={1.100} /></Box>;
  return <Box><path d="M4 16C5-1 39-1 40 16Q34 12 28 16Q22 12 16 16Q10 12 4 16z" fill={A} {...line} /><path d="M16 16Q17 5 22 3.500Q27 5 28 16Q22 12 16 16z" fill={B} {...line} />{s === 'toroidal' && <ellipse cx="22" cy="5" rx="6" ry="2.400" fill={INK} />}<path d="M4 16L22 32L40 16M16 16l6 16 6-16" fill="none" {...line} strokeWidth={1.100} /></Box>;
};

/** the actual part, drawn small, for the sprue */
export function PartThumb({ part, design: d }: { part: PartRef; design: RocketDesign }): ReactNode {
  const s = d.stages[part.stage ?? 0] ?? d.stages[0]; const f = s.fins;
  switch (part.kind) {
    case 'nose': { const r = d.stages[d.stages.length - 1].body.diameter / 2; const k = Math.min(38 / d.nose.length, 13 / r); return <Box><g transform={`translate(${22 - (d.nose.length * k) / 2} 17) rotate(-90) scale(${k})`}><path d={nosePath(d.nose, r)} transform={`translate(0 0)`} fill={d.nose.colour} stroke={INK} strokeWidth={1.600 / k} /></g></Box>; }
    case 'payload': return <PayloadArt type={d.payload.type} />;
    case 'recovery': return <ChuteArt c={d.recovery.main ?? d.recovery.drogue ?? undefined} />;
    case 'body': { const k = Math.min(40 / s.body.length, 80 / s.body.diameter); const h = Math.max(9, Math.min(24, s.body.diameter * k * 1.500)); const w = Math.min(40, Math.max(16, s.body.length * k)); return <Box><rect x={22 - w / 2} y={17 - h / 2} width={w} height={h} rx="2" fill={s.body.finish.base} {...line} /><path d={`M${22 - w / 2 + 5} ${17 - h / 2}h5v${h}h-5z`} fill={s.body.finish.accent} /></Box>; }
    case 'fins': { if (!f) return <Box><path d="M10 6v22h16l-6-13z" fill="none" stroke="#8b98b3" strokeWidth="1.600" strokeDasharray="4 4" /></Box>; const H = Math.max(f.rootChord, f.sweep + f.tipChord); const k = Math.min(29 / H, 34 / f.span); return <Box><g transform={`translate(${22 - (f.span * k) / 2} ${17 - (H * k) / 2}) scale(${k})`}><path d={finPath(f)} fill={f.colour} stroke={INK} strokeWidth={1.600 / k} strokeLinejoin="round" /></g></Box>; }
    case 'motor': return <GrainArt grain={s.motor.grain} core={Math.min(0.700, s.motor.coreDiameter / s.motor.diameter)} fill="#a3b0c9" />;
    case 'boatTail': return s.boatTail ? <Box><path d="M8 6h28L31 28H13z" fill="#c3cde0" {...line} /></Box> : <Box><path d="M8 6h28L31 28H13z" fill="none" stroke="#8b98b3" strokeWidth="1.600" strokeDasharray="4 4" /></Box>;
    case 'adapter': return <Box><path d="M14 5h16l6 24H8z" fill="#8b98b3" {...line} /></Box>;
    case 'control': return <Box><path d="M16 4h12v10H16z" fill="#c3cde0" {...line} /><path d="M19 14h6l7 13-9 4z" fill={d.control.type === 'tvc' ? '#ff5a1f' : '#e4eaf4'} {...line} /><path d="M10 25q2 5 7 6" fill="none" {...line} /></Box>;
    case 'finish': return <PatternArt id={s.body.finish.pattern} base={s.body.finish.base} accent={s.body.finish.accent} />;
  }
}
