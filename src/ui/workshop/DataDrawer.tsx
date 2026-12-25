import { useMemo, useState, type ReactNode } from 'react';
import { set, useGame } from '@/core/store';
import { Icon, LineChart, Sheet, Tabs, cx, fmt, openEquation, quantityColour, useFormat } from '@/ui/kit';
import { EquationLibrary } from '@/learn';
import { interp } from '@/learn/context';
import { Stat } from './skin';
import { useBench } from './state';

export type DataTab = 'flight' | 'weight' | 'drag' | 'stages' | 'maths';
interface Row { label: string; v: number; text: string; run?: () => void }
function BarList({ rows, colour, total }: { rows: Row[]; colour: string; total: number }): ReactNode {
  const m = Math.max(...rows.map((r) => r.v), 1e-9);
  return <ul className="ws-bars">{rows.map((r, i) => { const inner = <><span>{r.label}</span><i><u style={{ width: `${Math.max(0.8, (r.v / m) * 100)}%`, background: colour }} /></i><em>{r.text}</em><small>{r.v / (total || 1) < 0.005 ? '<1' : Math.round((r.v / (total || 1)) * 100)}%</small></>; return <li key={r.label + i}>{r.run ? <button type="button" onClick={r.run}>{inner}</button> : <div>{inner}</div>}</li>; })}</ul>;
}
/** the figures on one tab */
export function DataBody({ tab }: { tab: DataTab }): ReactNode {
  const a = useGame((s) => s.analysis), launch = useGame((s) => s.launch); const F = useFormat(); const close = (): void => useBench.setState({ data: false });
  const masses = useMemo<Row[]>(() => [...(a?.masses ?? [])].filter((m) => m.mass > 0).sort((x, y) => y.mass - x.mass).map((m) => ({ label: (a?.stages.length ?? 1) > 1 && m.part.stage !== undefined && !/\d$/.test(m.label) ? `${m.label} ${m.part.stage + 1}` : m.label, v: m.mass, text: fmt(m.mass, 'mass'), run: () => { set({ selected: m.part }); close(); } })), [a]);
  const cd = useMemo(() => (a ? [{ id: 'cd', label: 'Drag coefficient', x: a.cdCurve.mach, y: a.cdCurve.cd, colour: quantityColour('drag').fill }] : []), [a]);
  if (!a) return null; const p = a.predicted, S = a.stages; const d = a.drag; const dr: [string, number][] = [['Skin friction', d.friction], ['Nose', d.nose], ['Flat tail', d.base], ['Fins', d.fins], ['Everything else', d.other]];
  return <>
      {tab === 'flight' && <><p className="ak-hint">What the simulation expects from the current site and weather.</p><div className="ws-grid2">
        <Stat label="Height" quantity="altitude" value={p.apogee} eq="coastHeight" /><Stat label="Time to the top" quantity="time" value={p.timeToApogee} /><Stat label="Top speed" quantity="speed" value={p.maxSpeed} eq="mach" /><Stat label="Mach number" quantity="ratio" value={p.maxMach} eq="mach" /><Stat label="Hardest push" quantity="accel" value={p.maxAccel} eq="newton2" note={`${F(p.maxAccel / 9.80665, 'gload').text} on board`} /><Stat label="Max Q" quantity="pressure" value={p.maxQ} eq="dynamicPressure" />
        <Stat label="Off the rail at" quantity="speed" value={a.railExitVelocity} eq="railExit" note={`${F(launch.railLength, 'length').text} rail`} /><Stat label="Lands at" quantity="speed" value={p.landingSpeed} eq="terminalVelocity" /><Stat label="Drifts" quantity="altitude" value={p.drift} eq="windDrift" /><Stat label="Whole flight" quantity="time" value={p.flightTime} /><Stat label="Speed budget (Δv)" quantity="speed" value={a.totalDeltaV} eq="tsiolkovsky" /><Stat label="Lost to gravity" quantity="speed" value={S.reduce((s, x) => s + x.motor.burnTime, 0) * 9.81} eq="gravityLoss" /></div></>}
      {tab === 'weight' && <><div className="ws-grid2"><Stat label="Ready to fly" quantity="mass" value={a.massWet} eq="weight" /><Stat label="Empty" quantity="mass" value={a.massDry} eq="tsiolkovsky" /><Stat label="Balance point" quantity="length" value={S[0].cg} eq="cg" note="up from the tail" /><Stat label="Pressure point" quantity="length" value={S[0].cp} eq="cp" note="up from the tail" /></div><h3>What weighs what</h3><BarList rows={masses} colour={quantityColour('mass').fill} total={masses.reduce((s, r) => s + r.v, 0)} /><p className="ak-hint">Tap a row to go to that part.</p></>}
      {tab === 'drag' && <><div className="ws-grid2"><Stat label="Drag number (Cd)" quantity="ratio" value={d.total} colour="drag" eq="dragCoefficient" note="at Mach 0.3" /><Stat label="Length to width" quantity="ratio" value={a.finenessRatio} dp={1} note="10 to 20 is slippery" /></div><h3>Where it comes from</h3><BarList rows={dr.map(([label, v]) => ({ label, v, text: v.toFixed(3) }))} colour={quantityColour('drag').fill} total={d.total} />
        <LineChart title="Drag number against Mach" series={cd} xQuantity="number" xLabel="Mach" yQuantity="ratio" height={210} events={a.cdCurve.mach[a.cdCurve.mach.length - 1] > 1 ? [{ x: 1, label: 'speed of sound' }] : []} point={p.maxMach > 0 ? { x: p.maxMach, y: interp(a.cdCurve.mach, a.cdCurve.cd, p.maxMach), label: 'your top speed' } : null} /></>}
      {tab === 'stages' && S.map((s, i) => <section key={i} className="ws-stagebox">{S.length > 1 && <h3>Stage {i + 1}</h3>}<div className="ws-grid2">
        <Stat label="Speed it can add" quantity="speed" value={s.deltaV} eq="tsiolkovsky" stage={i} /><Stat label="Mass ratio" quantity="ratio" value={s.massRatio} eq="tsiolkovsky" stage={i} note="full ÷ empty" /><Stat label="Thrust to weight" quantity="ratio" dp={1} value={s.twr} eq="twr" stage={i} /><Stat label="Specific impulse" quantity="isp" value={s.motor.isp} eq="isp" stage={i} /><Stat label="Peak thrust" quantity="force" value={s.motor.peakThrust} eq="thrust" stage={i} /><Stat label="Total push" quantity="impulse" value={s.motor.totalImpulse} eq="impulse" stage={i} /><Stat label="Peak pressure" quantity="pressure" value={s.motor.peakPressure} eq="chamberPressure" stage={i} note={`bursts at ${F(s.motor.burstPressure, 'pressure').text}`} /><Stat label="Exhaust speed" quantity="speed" value={s.motor.exitVelocity} eq="thrust" stage={i} />
        <Stat label="Stability, full" quantity="calibre" value={s.stability} dp={1} eq="stability" stage={i} /><Stat label="Stability, empty" quantity="calibre" value={s.stabilityBurnout} dp={1} eq="stability" stage={i} /><Stat label="Fins hold to" quantity="speed" value={s.finFlutterSpeed < 9e4 ? s.finFlutterSpeed : null} eq="flutter" stage={i} /><Stat label="Propellant" quantity="mass" value={s.motor.propellantMass} eq="tsiolkovsky" stage={i} /></div></section>)}
  </>;
}
export function DataDrawer(): ReactNode {
  const open = useBench((s) => s.data); const a = useGame((s) => s.analysis); const [tab, setTab] = useState<DataTab>('flight'); const close = (): void => useBench.setState({ data: false }); if (!a) return null; const S = a.stages;
  return <Sheet open={open} onClose={close} side title="All the numbers">
    <Tabs label="Kind of data" options={[{ id: 'flight', label: 'Flight' }, { id: 'weight', label: 'Weight' }, { id: 'drag', label: 'Drag' }, { id: 'stages', label: S.length > 1 ? 'Stages' : 'Motor' }, { id: 'maths', label: 'Equations' }]} value={tab} onChange={setTab} />
    <div className="ws-data">
      {tab === 'maths' ? <EquationLibrary /> : <DataBody tab={tab} />}
      <button type="button" className={cx('ws-lib')} onClick={(e) => openEquation('tsiolkovsky', { anchor: e.currentTarget })}><Icon name="func" />Tap any number to see where it comes from</button>
    </div></Sheet>;
}
