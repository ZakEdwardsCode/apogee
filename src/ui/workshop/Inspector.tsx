/** Right-hand panel: everything you can change about the selected part. Essentials first, the rest behind "More". */
import { useContext, useMemo, useState, type ReactNode } from 'react';
import { editDesign, set, useGame } from '@/core/store';
import { MATERIALS, PROPELLANTS, makeStage } from '@/core/defaults';
import type { ChuteDesign, FinDesign, FinPlanform, FinSection, GrainShape, MaterialId, NoseShape, PartRef, PatternId, PayloadType, PropellantId, RocketDesign, StageDesign } from '@/core/types';
import { Icon, IconButton, LineChart, PartTag, cx, openEquation, quantityColour, toast, uiSound, useEquationBus, useFormat } from '@/ui/kit';
import { useLearnContext } from '@/learn/context';
import { PidResponse } from '@/learn/diagrams';
import { ChuteArt, FinArt, GrainArt, MaterialArt, NoseArt, PatternArt, PayloadArt, PropellantArt, SectionArt } from './art';
import { BAY, lockOn } from '@/career/parts';
import { useCareer } from '@/career/state';
import { Aside, Button, FinEditor, More, PickGrid, Segmented, SkinCtx, Slider, Stat, Swatches, TextField, Toggle } from './skin';
import { finsLike, maxGrainLength, maxMotorDiameter, minBodyDiameter } from './limits';
import { undo, useBench } from './state';

const edit = editDesign;
const NOSES: { id: NoseShape; label: string; note: string }[] = [
  { id: 'ogive', label: 'Ogive', note: 'The classic bullet curve. Good at every speed.' }, { id: 'haack', label: 'Haack', note: 'Worked out by maths to have the least drag near Mach 1.' }, { id: 'elliptical', label: 'Ellipse', note: 'Round and roomy. Best for slow, low flights.' },
  { id: 'parabolic', label: 'Parabola', note: 'A gentle blend that suits fast subsonic rockets.' }, { id: 'conical', label: 'Cone', note: 'Simple to make, and draggy until you are well past Mach 1.' }, { id: 'power', label: 'Power', note: 'Set how blunt it is yourself, from needle to nearly flat.' },
];
const PLANFORMS: { id: FinPlanform; label: string; note: string }[] = [
  { id: 'trapezoid', label: 'Classic', note: 'Strong, simple, works for nearly everything.' }, { id: 'swept', label: 'Swept', note: 'Moves the push further back, but bends more easily.' }, { id: 'delta', label: 'Delta', note: 'A long root to glue. Tough at high speed.' },
  { id: 'elliptical', label: 'Ellipse', note: 'Least drag for its size at low speed. Hard to make.' }, { id: 'grid', label: 'Grid', note: 'Waffle fins. Lots of grip in little length, lots of drag near Mach 1.' },
];
const SECTIONS: { id: FinSection; label: string; note: string }[] = [{ id: 'square', label: 'Flat', note: 'Straight off the saw. The draggiest edge.' }, { id: 'rounded', label: 'Rounded', note: 'A few minutes of sanding, a lot less drag.' }, { id: 'airfoil', label: 'Aerofoil', note: 'Slipperiest below the speed of sound.' }, { id: 'diamond', label: 'Diamond', note: 'Sharp edges for supersonic flight.' }];
const GRAINS: { id: GrainShape; label: string; note: string }[] = [
  { id: 'bates', label: 'Tube', note: 'Burns from the core and both ends. Fairly even thrust.' }, { id: 'star', label: 'Star', note: 'More surface at the start, for a hard early kick.' }, { id: 'moonburner', label: 'Moon', note: 'Off-centre core. A long burn that builds, then fades.' }, { id: 'endburner', label: 'End', note: 'Burns like a cigarette. Very long, very gentle.' },
];
const PATTERNS: { id: PatternId; label: string }[] = [{ id: 'solid', label: 'Plain' }, { id: 'bands', label: 'Bands' }, { id: 'stripes', label: 'Stripes' }, { id: 'checker', label: 'Checks' }, { id: 'spiral', label: 'Spiral' }, { id: 'flames', label: 'Flames' }, { id: 'split', label: 'Split' }];
const PAYLOADS: { id: PayloadType; label: string; note: string; mass: number; length: number }[] = [
  { id: 'none', label: 'Nothing', note: 'Fly empty and fly higher.', mass: 0, length: 0 }, { id: 'altimeter', label: 'Altimeter', note: 'Measures how high you went. Tiny and light.', mass: 0.15, length: 0.12 }, { id: 'camera', label: 'Camera', note: 'Films the whole trip.', mass: 0.2, length: 0.1 },
  { id: 'egg', label: 'Egg', note: 'Bring it home whole. It hates hard launches and hard landings.', mass: 0.06, length: 0.09 }, { id: 'weather', label: 'Weather', note: 'Wind, pressure and temperature sensors.', mass: 0.45, length: 0.18 }, { id: 'cubesat', label: 'Satellite', note: 'A real little spacecraft in a 10 cm cube.', mass: 1.33, length: 0.12 },
];
const matOptions = (ids?: MaterialId[]): { id: MaterialId; label: string; note: string }[] => (ids ?? (Object.keys(MATERIALS) as MaterialId[])).map((id) => ({ id, label: MATERIALS[id].name, note: MATERIALS[id].blurb }));
const MaterialPick = ({ value, onChange, label = 'Made of', ids, control }: { value: MaterialId; onChange: (m: MaterialId) => void; label?: string; ids?: MaterialId[]; control?: string }): ReactNode => <Spot id={control}><PickGrid lock="mat" label={label} columns={4} options={matOptions(ids)} value={value} onChange={onChange} draw={(id) => <MaterialArt id={id} />} /></Spot>;

/** lets "To change it" links land on a picker, not only on sliders */
function Spot({ id, children }: { id?: string; children: ReactNode }): ReactNode {
  const f = useEquationBus((s) => (id && s.focus?.control === id ? s.focus.nonce : 0)); return <div key={f || undefined} data-control={id} className={cx('ak-slider', !!f && 'is-flash')} ref={(e) => { if (e && f) e.scrollIntoView({ block: 'center' }); }}>{children}</div>;
}
/** opens "More" when a link points at something inside it */
function useOpenFor(...ids: string[]): { open: boolean; onToggle: (o: boolean) => void } {
  const [o, set_] = useState(false); const [seen, setSeen] = useState(0); const f = useEquationBus((s) => s.focus); if (f && f.nonce !== seen && ids.includes(f.control)) { setSeen(f.nonce); set_(true); } return { open: o, onToggle: set_ };
}

/* ---------- parts ---------- */
function Nose({ d }: { d: RocketDesign }): ReactNode {
  const n = d.nose, D = d.stages[d.stages.length - 1].body.diameter; const more = useOpenFor('nose.param', 'nose.wall', 'nose.material');
  return <>
    <PickGrid lock="nose" label="Shape" options={NOSES} value={n.shape} onChange={(s) => edit((x) => { x.nose.shape = s; if (s === 'haack') x.nose.param = 0; if (s === 'power') x.nose.param = 0.5; })} draw={(id, on) => <NoseArt shape={id} on={on} />} />
    <Slider id="nose.length" label="Length" quantity="length" value={n.length} min={D * 0.8} max={D * 8} sweet={[D * 3, D * 5.5]} onChange={(v) => edit((x) => { x.nose.length = v; })} eq="dragCoefficient" />
    <Slider id="nose.ballast" label="Weight in the tip" quantity="mass" value={n.ballast} min={0} max={Math.max(0.5, D * 8)} onChange={(v) => edit((x) => { x.nose.ballast = v; })} eq="cg" hint="Pulls the balance point forward, which steadies the rocket." />
    <Swatches label="Colour" value={n.colour} onChange={(c) => edit((x) => { x.nose.colour = c; })} />
    <More {...more}>
      {(n.shape === 'power' || n.shape === 'haack') && <Slider id="nose.param" label={n.shape === 'power' ? 'Bluntness curve' : 'Haack family'} quantity="ratio" value={n.param} min={n.shape === 'power' ? 0.2 : 0} max={n.shape === 'power' ? 1 : 0.67} step={0.01} onChange={(v) => edit((x) => { x.nose.param = v; })} hint={n.shape === 'power' ? '0.2 is nearly flat, 1 is a plain cone.' : '0 is least drag for its length. 0.33 is least drag for its volume.'} />}
      <MaterialPick value={n.material} onChange={(m) => edit((x) => { x.nose.material = m; })} />
      <Slider id="nose.wall" label="Wall thickness" quantity="small" value={n.wall} min={0.0005} max={0.008} step={0.0001} onChange={(v) => edit((x) => { x.nose.wall = v; })} />
    </More></>;
}
function Body({ d, i }: { d: RocketDesign; i: number }): ReactNode {
  const c = useCareer(), bay = c.on ? BAY[Math.max(...[1, 2, 3, 4].filter((n) => !lockOn(`bay:${n}`, c.owned)))]! : Infinity;
  const s = d.stages[i], b = s.body, lo = minBodyDiameter(s); const top = i === d.stages.length - 1; const F = useFormat(); const more = useOpenFor('body.wall', 'body.material', 'adapter.length', 'ignitionDelay');
  return <>
    <Slider id="body.diameter" label="Diameter" quantity="small" log value={b.diameter} min={0.018} max={0.8} limitMin={lo} {...(bay < 1 && { limitMax: bay - 0.0005 })} limitText={b.diameter > bay * 0.98 ? 'That is as wide as your workbench takes. The shop has a bigger one.' : `The motor${s.cluster > 1 ? 's need' : ' needs'} at least ${F(lo, 'small').text} of tube. Slim the motor to go narrower.`} onChange={(v) => edit((x) => { x.stages[i].body.diameter = v; })} eq="drag" stage={i} hint="A wider body meets more air. Double the width and drag goes up four times." />
    <Slider id="body.length" label="Length" quantity="length" log value={b.length} min={0.1} max={8} onChange={(v) => edit((x) => { x.stages[i].body.length = v; })} eq="inertia" stage={i} hint="Longer means steadier and roomier, with more skin for air to rub on." />
    <Resize />
    <More {...more}>
      <MaterialPick control="body.material" value={b.material} onChange={(m) => edit((x) => { x.stages[i].body.material = m; })} />
      <Slider id="body.wall" label="Wall thickness" quantity="small" value={b.wall} min={0.0005} max={Math.max(0.008, b.diameter * 0.06)} step={0.0001} sweet={[b.diameter * 0.01, b.diameter * 0.03]} onChange={(v) => edit((x) => { x.stages[i].body.wall = v; })} hint={MATERIALS[b.material].blurb} />
      {!top && <Slider id="adapter.length" label="Adapter to the next stage" quantity="small" value={s.adapterLength} min={0} max={0.6} onChange={(v) => edit((x) => { x.stages[i].adapterLength = v; })} />}
      {i > 0 && <Slider id="ignitionDelay" label="Wait before lighting" quantity="time" value={s.ignitionDelay} min={0} max={30} step={0.1} onChange={(v) => edit((x) => { x.stages[i].ignitionDelay = v; })} hint="Coasting first saves speed that drag would eat." />}
    </More></>;
}
export function scaleDesign(x: RocketDesign, k: number): void {
  x.nose.length *= k; x.nose.wall *= k; x.nose.ballast *= k ** 3; x.payload.length *= k > 1 ? 1 : k;
  for (const s of x.stages) { const m = s.motor; s.body.diameter *= k; s.body.length *= k; s.body.wall *= k; s.adapterLength *= k; m.diameter *= k; m.coreDiameter *= k; m.grainLength *= k; m.throat *= k; m.casingWall *= k; if (s.fins) { const f = s.fins; f.rootChord *= k; f.tipChord *= k; f.span *= k; f.sweep *= k; f.thickness *= k; f.offset *= k; } if (s.boatTail) { s.boatTail.length *= k; s.boatTail.aftDiameter *= k; } }
  // drag area has to follow weight, so canopies grow faster than the rocket
  if (x.recovery.main) x.recovery.main.diameter *= k ** 1.5; if (x.recovery.drogue) x.recovery.drogue.diameter *= k ** 1.5;
}
const Resize = (): ReactNode => { const Tv = useContext(SkinCtx)?.Resize; return Tv ? <Tv onChange={(k) => edit((x) => scaleDesign(x, k))} /> : <div className="ws-resize"><span>Whole rocket</span><Button size="s" icon="minus" onClick={() => edit((x) => scaleDesign(x, 1 / 1.1))}>10%</Button><Button size="s" icon="plus" onClick={() => edit((x) => scaleDesign(x, 1.1))}>10%</Button></div>; };

function Fins({ d, i }: { d: RocketDesign; i: number }): ReactNode {
  const s = d.stages[i], f = s.fins, D = s.body.diameter; const more = useOpenFor('fins.rootChord', 'fins.tipChord', 'fins.sweep', 'fins.cant', 'fins.offset', 'fins.material'); const ed = (fn: (f: FinDesign) => void): void => edit((x) => { const t = x.stages[i].fins; if (t) fn(t); });
  const flutter = useGame((g) => g.analysis?.stages[i]?.finFlutterSpeed); const vmax = useGame((g) => g.analysis?.predicted.maxSpeed);
  if (!f) return <div className="ws-empty"><p>No fins on this stage. Without them, or a steering nozzle, air will flip the rocket round.</p><Button variant="primary" icon="plus" onClick={() => edit((x) => { x.stages[i].fins = finsLike(x.stages[i]); })}>Add fins</Button></div>;
  return <>
    <PickGrid lock="fin" label="Shape" options={PLANFORMS} columns={5} value={f.planform} onChange={(p) => ed((t) => { t.planform = p; if (p === 'swept' && t.sweep < t.rootChord * 0.7) t.sweep = t.rootChord; if (p === 'trapezoid' && t.sweep > t.rootChord) t.sweep = t.rootChord * 0.5; if (p === 'grid') t.rootChord = Math.min(t.rootChord, D * 0.8); if ((p === 'trapezoid' || p === 'swept') && t.tipChord < t.rootChord * 0.1) t.tipChord = t.rootChord * 0.4; })} draw={(id, on) => <FinArt planform={id} on={on} />} />
    <Aside><FinEditor stage={s} fin={f} onChange={ed} /></Aside>
    <Slider id="fins.span" label="Span" quantity="small" value={f.span} min={D * 0.15} max={D * 4} sweet={[D * 0.8, D * 1.6]} onChange={(v) => ed((t) => { t.span = v; })} eq="cp" stage={i} hint="Reaching further out steadies the rocket more than anything else." />
    <Spot id="fins.count"><Segmented showLabel label="How many" options={(['3', '4', '5', '6', '8'] as const).map((x) => ({ id: x, label: x }))} value={String(f.count) as '3'} onChange={(v) => ed((t) => { t.count = Number(v); })} /></Spot>
    <Slider id="fins.thickness" label="Thickness" quantity="small" value={f.thickness} min={0.0008} max={Math.max(0.012, D * 0.12)} step={0.0001} onChange={(v) => ed((t) => { t.thickness = v; })} eq="flutter" stage={i} hint={flutter && flutter < 9e4 && vmax ? <FlutterNote safe={flutter} v={vmax} /> : 'Thicker fins stay stiff at speed but weigh and drag more.'} />
    <More {...more}>
      <Slider id="fins.rootChord" label="Root (along the body)" quantity="small" value={f.rootChord} min={D * 0.2} max={D * 8} limitMax={Math.max(D * 0.2, s.body.length - f.offset)} limitText="That is all the tube there is to glue to." onChange={(v) => ed((t) => { t.rootChord = v; })} />
      {(f.planform === 'trapezoid' || f.planform === 'swept') && <><Slider id="fins.tipChord" label="Tip" quantity="small" value={f.tipChord} min={D * 0.05} max={D * 6} onChange={(v) => ed((t) => { t.tipChord = v; })} /><Slider id="fins.sweep" label="Sweep back" quantity="small" value={f.sweep} min={-D} max={D * 6} onChange={(v) => ed((t) => { t.sweep = v; })} /></>}
      <PickGrid lock="edge" label="Edge" columns={4} options={SECTIONS} value={f.section} onChange={(v) => ed((t) => { t.section = v; })} draw={(id, on) => <SectionArt section={id} on={on} />} />
      <Slider id="fins.offset" label="Height above the tail" quantity="small" value={f.offset} min={0} max={Math.max(0.05, s.body.length * 0.8)} limitMax={Math.max(0, s.body.length - f.rootChord)} limitText="The fins would run off the top of this stage." onChange={(v) => ed((t) => { t.offset = v; })} />
      <Slider id="fins.cant" label="Twist" quantity="angle" value={f.cant} min={-0.087} max={0.087} step={0.00175} onChange={(v) => ed((t) => { t.cant = v; })} hint="Sets the fins at a slant so the rocket spins like an arrow." />
      <MaterialPick control="fins.material" value={f.material} onChange={(m) => ed((t) => { t.material = m; })} />
      <Swatches label="Colour" value={f.colour} onChange={(c) => ed((t) => { t.colour = c; })} />
      <Button variant="danger" icon="trash" size="s" onClick={() => { edit((x) => { x.stages[i].fins = null; }); toast('Fins removed', { action: { label: 'Undo', run: undo } }); }}>Remove these fins</Button>
    </More></>;
}
const FlutterNote = ({ safe, v }: { safe: number; v: number }): ReactNode => { const F = useFormat(); return <span className={cx('ws-inline', v > safe && 'is-bad')}>{v > safe ? <Icon name="danger" size={16} /> : v > safe * 0.8 ? <Icon name="warning" size={16} /> : <Icon name="check" size={16} />}Stiff up to {F(safe, 'speed').text}. You expect {F(v, 'speed').text}.</span>; };

/** semicircle dial: pressure now against the pressure that bursts the casing */
export function PressureGauge({ peak, burst }: { peak: number; burst: number }): ReactNode {
  const F = useFormat(); const k = burst > 0 ? peak / burst : 0; const A = (t: number): [number, number] => { const a = Math.PI * (1 - Math.min(1.25, Math.max(0, t)) / 1.25); return [70 + 54 * Math.cos(a), 66 - 54 * Math.sin(a)]; }; const arc = (a: number, b: number): string => { const [x, y] = A(a), [u, v] = A(b); return `M${x} ${y}A54 54 0 0 1 ${u} ${v}`; }; const a = -90 + (Math.min(1.25, k) / 1.25) * 180;
  const word = k > 1 ? 'Will burst' : k > 0.8 ? 'Too close' : k > 0.6 ? 'Working hard' : 'Safe';
  return <button type="button" className="ws-gauge" onClick={(e) => openEquation('chamberPressure', { anchor: e.currentTarget })} aria-label={`Chamber pressure ${F(peak, 'pressure').text}, bursts at ${F(burst, 'pressure').text}. ${word}.`}>
    <svg viewBox="0 0 140 78" aria-hidden="true"><path d={arc(0, 0.6)} stroke="#17a865" /><path d={arc(0.625, 0.8)} stroke="#ffc61a" /><path d={arc(0.825, 1.25)} stroke="#e5295f" /><g transform={`rotate(${a} 70 66)`} style={{ transition: 'transform .25s' }}><path d="M70 66V22" stroke="#14213d" strokeWidth="4" strokeLinecap="round" /></g><circle cx="70" cy="66" r="6" fill="#14213d" /></svg>
    <b>{F(peak, 'pressure').text}</b><span className={cx(k > 1 && 'is-bad')}>{word}. Bursts at {F(burst, 'pressure').text}</span></button>;
}

function Motor({ d, i }: { d: RocketDesign; i: number }): ReactNode {
  const s = d.stages[i], m = s.motor; const a = useGame((g) => g.analysis?.stages[i]); const before = useBench((b) => b.baseline?.stages[i]?.motor); const mx = maxMotorDiameter(s), gl = maxGrainLength(d, i); const F = useFormat();
  const more = useOpenFor('motor.coreDiameter', 'motor.expansion', 'motor.casing', 'motor.casingWall', 'cluster'); const em = (fn: (m: StageDesign['motor']) => void): void => edit((x) => fn(x.stages[i].motor));
  const c = a?.motor; const series = useMemo(() => (c ? [...(before && Math.abs(before.totalImpulse - c.totalImpulse) > c.totalImpulse * 0.004 ? [{ id: 'b', label: 'Before', x: before.t, y: before.thrust, colour: '#8b98b3', dash: true }] : []), { id: 'n', label: 'Now', x: c.t, y: c.thrust, colour: quantityColour('thrust').fill, area: true }] : []), [c, before]);
  const solid = m.propellant !== 'hybrid';
  return <>
    <Aside>{c && <div className="ws-motor"><div className="ws-class"><b>{c.letterClass}</b><span>{s.cluster > 1 ? `${s.cluster} of these` : 'motor class'}</span></div><PressureGauge peak={c.peakPressure} burst={c.burstPressure} /></div>}
    {c && <LineChart series={series} yQuantity="force" height={138} title="Thrust" table={false} />}
    {c && <div className="ws-row3"><Stat size="s" label="Average" quantity="force" value={c.avgThrust} eq="thrust" stage={i} /><Stat size="s" label="Burns for" quantity="time" value={c.burnTime} eq="impulse" stage={i} /><Stat size="s" label="Total push" quantity="impulse" value={c.totalImpulse} eq="impulse" stage={i} /></div>}</Aside>
    <Spot id="motor.propellant"><PickGrid lock="fuel" label="Propellant" columns={3} options={(Object.keys(PROPELLANTS) as PropellantId[]).map((id) => ({ id, label: PROPELLANTS[id].name, note: PROPELLANTS[id].blurb }))} value={m.propellant} onChange={(p) => em((t) => { t.propellant = p; })} draw={(id) => <PropellantArt id={id} />} /></Spot>
    <PickGrid lock="grain" label="Core shape" columns={4} options={GRAINS} value={m.grain} onChange={(g) => em((t) => { t.grain = g; })} draw={(id, on) => <GrainArt grain={id} on={on} />} />
    <Slider id="motor.diameter" label="Width" quantity="small" log value={m.diameter} min={0.01} max={Math.max(0.6, mx)} limitMax={mx} limitText={`${s.cluster > 1 ? 'Each motor' : 'The motor'} has to fit inside the ${F(s.body.diameter, 'small').text} body. Widen the body for more.`} onChange={(v) => em((t) => { const k = v / t.diameter; t.diameter = v; t.coreDiameter *= k; })} eq="impulse" stage={i} />
    <Slider id="motor.grainLength" label="Grain length" quantity="small" log value={m.grainLength} min={0.01} max={2} limitMax={gl} limitText="No room left in the body for more. Lengthen the tube or use fewer grains." onChange={(v) => em((t) => { t.grainLength = v; })} eq="impulse" stage={i} />
    <Slider id="motor.grainCount" label="Number of grains" quantity="count" value={m.grainCount} min={1} max={8} step={1} dp={0} limitMax={Math.max(1, Math.floor((gl * m.grainCount) / m.grainLength + 1e-6))} limitText="No room for another. Lengthen the body first." onChange={(v) => em((t) => { t.grainCount = Math.round(v); })} />
    <Slider id="motor.throat" label="Nozzle throat" quantity="small" log value={m.throat} min={0.002} max={0.3} limitMax={m.diameter * 0.9} limitText="The throat has to be narrower than the motor." step={0.0001} onChange={(v) => em((t) => { t.throat = v; })} eq="chamberPressure" stage={i} hint="Narrower squeezes harder: more thrust, more pressure. The main thing to balance." />
    <More {...more}>
      {m.grain !== 'endburner' && <Slider id="motor.coreDiameter" label="Core width" quantity="small" value={m.coreDiameter} min={0.002} max={m.diameter * 0.95} sweet={[m.diameter * 0.25, m.diameter * 0.45]} step={0.0001} onChange={(v) => em((t) => { t.coreDiameter = v; })} hint="A wider core burns faster and holds less propellant." />}
      <Slider id="motor.expansion" label="Nozzle bell" quantity="ratio" value={m.expansion} min={1.2} max={60} log onChange={(v) => em((t) => { t.expansion = v; })} eq="nozzle" stage={i} sweet={[4, 9]} hint="Exit area over throat area. Bigger bells suit thin air." />
      <Slider id="cluster" label="Motors side by side" quantity="count" value={s.cluster} min={1} max={7} step={1} dp={0} display={(v) => String(v)} onChange={(v) => edit((x) => { const t = x.stages[i]; const ok = [1, 2, 3, 4, 5, 7]; const n = ok.includes(v) ? v : v > t.cluster ? 7 : 5; t.cluster = n; const w = maxMotorDiameter(t); if (t.motor.diameter > w) { const k = w / t.motor.diameter; t.motor.diameter = w; t.motor.coreDiameter *= k; t.motor.throat *= k; } })} hint="Adding motors slims each one so they all fit." />
      <MaterialPick control="motor.casing" label="Casing" ids={['cardboard', 'plastic', 'fibreglass', 'carbon', 'aluminium', 'titanium', 'steel']} value={m.casing} onChange={(v) => em((t) => { t.casing = v; })} />
      <Slider id="motor.casingWall" label="Casing thickness" quantity="small" value={m.casingWall} min={0.0005} max={Math.max(0.012, m.diameter * 0.12)} step={0.0001} onChange={(v) => em((t) => { t.casingWall = v; })} eq="hoopStress" stage={i} />
      {!solid && <p className="ak-hint">A hybrid’s tank slowly loses pressure, so its thrust sags towards the end.</p>}
    </More></>;
}
function Recovery({ d }: { d: RocketDesign }): ReactNode {
  const r = d.recovery; const v = useGame((g) => g.analysis?.predicted.landingSpeed); const D = d.stages[d.stages.length - 1].body.diameter; const more = useOpenFor('recovery.mainShape'); const shapes = (['hemispherical', 'cruciform', 'toroidal'] as const).map((id) => ({ id, label: { hemispherical: 'Dome', cruciform: 'Cross', toroidal: 'Ring' }[id], note: { hemispherical: 'Good grip, swings a little.', cruciform: 'Less grip, falls very straight.', toroidal: 'The most grip for its size.' }[id] }));
  const big = Math.max(4, Math.min(40, D * 60)); const mk = (k: number, a: string, b: string, shape: ChuteDesign['shape']): ChuteDesign => ({ diameter: Math.max(0.2, D * k), shape, colourA: a, colourB: b });
  return <>
    <Aside>{v !== undefined && <Stat label="Landing speed" quantity="speed" value={v} eq="terminalVelocity" note={v < 7.5 ? 'Soft enough for an egg.' : v < 15 ? 'A bump. Fine for the rocket, not for an egg.' : 'Too fast. Something will break.'} />}</Aside>
    <Toggle label="Main parachute" hint="The big one, for a gentle landing" checked={!!r.main} onChange={(on) => edit((x) => { x.recovery.main = on ? mk(19, '#ff5a1f', '#ffffff', 'hemispherical') : null; })} />
    {r.main && <><Slider id="recovery.main" label="Main width" quantity="length" log value={r.main.diameter} min={0.2} max={big} onChange={(w) => edit((x) => { if (x.recovery.main) x.recovery.main.diameter = w; })} eq="terminalVelocity" hint="Twice as wide lands half as fast." /><Slider id="recovery.mainAltitude" label="Open at" quantity="altitude" log value={r.mainAltitude} min={50} max={3000} onChange={(w) => edit((x) => { x.recovery.mainAltitude = w; })} eq="windDrift" hint="Lower means less drifting and less walking." /></>}
    <Toggle label="Drogue" hint="A small one at the top, to fall fast but tidily" checked={!!r.drogue} onChange={(on) => edit((x) => { x.recovery.drogue = on ? mk(4.5, '#ffd21f', '#ff5a1f', 'cruciform') : null; })} />
    {r.drogue && <Slider id="recovery.drogue" label="Drogue width" quantity="length" log value={r.drogue.diameter} min={0.1} max={big / 3} onChange={(w) => edit((x) => { if (x.recovery.drogue) x.recovery.drogue.diameter = w; })} />}
    <More {...more} label="Shapes and colours">
      {r.main && <><PickGrid lock="chute" label="Main shape" options={shapes} value={r.main.shape} onChange={(s) => edit((x) => { if (x.recovery.main) x.recovery.main.shape = s; })} draw={(id, on) => <ChuteArt shape={id} on={on} />} /><Swatches label="Main colour" value={r.main.colourA} onChange={(c) => edit((x) => { if (x.recovery.main) x.recovery.main.colourA = c; })} /><Swatches label="Second colour" value={r.main.colourB} onChange={(c) => edit((x) => { if (x.recovery.main) x.recovery.main.colourB = c; })} /></>}
      {r.drogue && <><PickGrid label="Drogue shape" options={shapes} value={r.drogue.shape} onChange={(s) => edit((x) => { if (x.recovery.drogue) x.recovery.drogue.shape = s; })} draw={(id, on) => <ChuteArt shape={id} on={on} />} /><Slider label="Wait after the top" quantity="time" value={r.drogueDelay} min={0} max={10} step={0.1} onChange={(w) => edit((x) => { x.recovery.drogueDelay = w; })} /></>}
    </More></>;
}
function Payload({ d }: { d: RocketDesign }): ReactNode {
  const p = d.payload; return <>
    <PickGrid label="Carry" options={PAYLOADS} value={p.type} onChange={(t) => edit((x) => { const o = PAYLOADS.find((q) => q.id === t)!; x.payload = { type: t, mass: o.mass, length: o.length }; })} draw={(id, on) => <PayloadArt type={id} on={on} />} />
    {p.type !== 'none' && <><Slider id="payload.mass" label="Mass" quantity="mass" log value={p.mass} min={0.01} max={50} onChange={(v) => edit((x) => { x.payload.mass = v; })} eq="twr" hint="Costs height, but sits near the nose, so it also steadies the rocket." /><Slider id="payload.length" label="Bay length" quantity="small" value={p.length} min={0.03} max={Math.max(0.5, d.stages[d.stages.length - 1].body.length * 0.5)} onChange={(v) => edit((x) => { x.payload.length = v; })} /></>}</>;
}
function BoatTail({ d, i }: { d: RocketDesign; i: number }): ReactNode {
  const s = d.stages[i], t = s.boatTail; const lo = Math.min(s.body.diameter, minBodyDiameter({ ...s, boatTail: null }));
  return <>
    <p className="ws-lede">A tapered tail lets air close up gently behind the rocket. Less empty wake, less suction pulling back.</p>
    <Toggle label="Fit a boat tail" checked={!!t} onChange={(on) => edit((x) => { const q = x.stages[i]; q.boatTail = on ? { length: q.body.diameter * 1.1, aftDiameter: Math.max(lo, q.body.diameter * 0.72) } : null; })} />
    {t && <><Slider id="boatTail.length" label="Length" quantity="small" value={t.length} min={s.body.diameter * 0.2} max={s.body.diameter * 3} sweet={[s.body.diameter, s.body.diameter * 1.8]} onChange={(v) => edit((x) => { const q = x.stages[i].boatTail; if (q) q.length = v; })} eq="dragCoefficient" /><Slider id="boatTail.aftDiameter" label="Width at the back" quantity="small" value={t.aftDiameter} min={s.body.diameter * 0.35} max={s.body.diameter} limitMin={lo} limitText="The motor has to poke through. Slim the motor to go narrower." onChange={(v) => edit((x) => { const q = x.stages[i].boatTail; if (q) q.aftDiameter = v; })} /></>}</>;
}
function Control({ d }: { d: RocketDesign }): ReactNode {
  const c = d.control; const ctx = useLearnContext(PIDT); return <>
    <p className="ws-lede">A swivelling nozzle steers by pointing the thrust, like balancing a broom on your hand. Handy on the Moon, where fins do nothing.</p>
    <Segmented label="Steering" options={[{ id: 'none', label: 'Fins only' }, { id: 'tvc', label: 'Swivel nozzle' }]} value={c.type} onChange={(t) => edit((x) => { x.control.type = t; })} />
    {c.type === 'tvc' && <><Aside>{ctx && <PidResponse c={ctx} r={0} v={{}} />}</Aside>
      <Slider id="control.kp" label="React to lean (P)" quantity="ratio" value={c.kp} min={0} max={5} step={0.05} onChange={(v) => edit((x) => { x.control.kp = v; })} eq="pid" /><Slider id="control.kd" label="Calm the swing (D)" quantity="ratio" value={c.kd} min={0} max={3} step={0.05} onChange={(v) => edit((x) => { x.control.kd = v; })} eq="pid" />
      <Slider id="control.ki" label="Fix a lasting lean (I)" quantity="ratio" value={c.ki} min={0} max={2} step={0.02} onChange={(v) => edit((x) => { x.control.ki = v; })} eq="pid" /><Slider id="control.maxAngle" label="Furthest swivel" quantity="angle" value={c.maxAngle} min={0.0175} max={0.262} step={0.00875} onChange={(v) => edit((x) => { x.control.maxAngle = v; })} /></>}</>;
}
const PIDT = { mode: 'build' as const };
function Paint({ d, i }: { d: RocketDesign; i: number }): ReactNode {
  const many = d.stages.length > 1; const [scope, setScope] = useState<string>('all'); const j = scope === 'all' ? i : Math.min(d.stages.length - 1, Number(scope)); const f = d.stages[j].body.finish;
  const ef = (fn: (f: StageDesign['body']['finish']) => void): void => edit((x) => x.stages.forEach((s, k) => { if (scope === 'all' || k === j) fn(s.body.finish); }));
  return <>
    {many && <Segmented label="Paint which part" options={[{ id: 'all', label: 'Everything' }, ...d.stages.map((_, k) => ({ id: String(k), label: `Stage ${k + 1}` }))]} value={scope} onChange={setScope} />}
    <PickGrid label="Pattern" columns={4} options={PATTERNS} value={f.pattern} onChange={(p) => ef((t) => { t.pattern = p; })} draw={(id) => <PatternArt id={id} base={f.base} accent={f.accent} />} />
    <Swatches label="Main colour" value={f.base} onChange={(c) => ef((t) => { t.base = c; })} /><Swatches label="Second colour" value={f.accent} onChange={(c) => ef((t) => { t.accent = c; })} />
    <Swatches label="Nose" value={d.nose.colour} onChange={(c) => edit((x) => { x.nose.colour = c; })} /><Swatches label="Fins" value={d.stages[j].fins?.colour ?? '#ffffff'} onChange={(c) => edit((x) => x.stages.forEach((s, k) => { if (s.fins && (scope === 'all' || k === j)) s.fins.colour = c; }))} />
    <Slider label="Shine" quantity="percent" value={f.gloss} min={0} max={1} step={0.01} dp={0} onChange={(v) => ef((t) => { t.gloss = v; })} hint="A glossier coat is smoother, so air slides along it more easily." />
    <TextField label="Name up the side" value={f.decal} maxLength={18} placeholder="APOGEE" onChange={(e) => { const v = e.target.value; ef((t) => { t.decal = v; }); }} /></>;
}
/** first thing a newcomer sees: four sliders that change everything that matters */
function Basics({ d }: { d: RocketDesign }): ReactNode {
  const s = d.stages[0], m = s.motor, gl = maxGrainLength(d, 0); return <>
    <p className="ws-lede">Tap any part to change it, or start with these.</p>
    <Slider label="Fuel length" quantity="small" value={m.grainLength} min={0.015} max={Math.max(gl, m.grainLength)} onChange={(v) => edit((x) => { x.stages[0].motor.grainLength = v; })} hint="More propellant, more push, more height." />
    <Slider label="Body length" quantity="length" log value={s.body.length} min={0.2} max={6} onChange={(v) => edit((x) => { x.stages[0].body.length = v; })} />
    {s.fins && <Slider label="Fin size" quantity="small" value={s.fins.span} min={s.body.diameter * 0.3} max={s.body.diameter * 3} sweet={[s.body.diameter * 0.8, s.body.diameter * 1.6]} onChange={(v) => edit((x) => { const f = x.stages[0].fins; if (f) f.span = v; })} hint="Keeps the pointy end forward." />}
    {d.recovery.main && <Slider label="Parachute" quantity="length" log value={d.recovery.main.diameter} min={0.3} max={12} onChange={(v) => edit((x) => { if (x.recovery.main) x.recovery.main.diameter = v; })} hint="Bigger lands softer and drifts further." />}
    <Swatches label="Paint" value={s.body.finish.accent} onChange={(c) => edit((x) => { x.nose.colour = c; for (const t of x.stages) { t.body.finish.accent = c; if (t.fins) t.fins.colour = c; } })} />
    <Resize /></>;
}

export const partName = (p: PartRef): string => ({ nose: 'Nose cone', payload: 'Payload', recovery: 'Parachutes', body: 'Body tube', fins: 'Fins', motor: 'Motor', boatTail: 'Boat tail', adapter: 'Stage adapter', control: 'Steering', finish: 'Paint' })[p.kind];
export const partTag = (p: PartRef): string => { const L = 'BCD'[p.stage ?? 0]; return { nose: 'A1', payload: 'A2', recovery: 'A3', body: `${L}1`, fins: `${L}2`, motor: `${L}3`, boatTail: `${L}4`, adapter: `${L}5`, control: 'S1', finish: 'P1' }[p.kind]; };

/** every setting for the selected part, or the basics when nothing is selected */
export function PartSettings(): ReactNode {
  const d = useGame((s) => s.design), sel = useGame((s) => s.selected); const i = Math.min(d.stages.length - 1, sel?.stage ?? 0);
  const body: Record<PartRef['kind'], ReactNode> = { nose: <Nose d={d} />, payload: <Payload d={d} />, recovery: <Recovery d={d} />, body: <Body d={d} i={i} />, fins: <Fins d={d} i={i} />, motor: <Motor d={d} i={i} />, boatTail: <BoatTail d={d} i={i} />, adapter: <Body d={d} i={i} />, control: <Control d={d} />, finish: <Paint d={d} i={i} /> };
  return sel ? body[sel.kind] : <Basics d={d} />;
}
export function Inspector({ className }: { className?: string }): ReactNode {
  const d = useGame((s) => s.design), sel = useGame((s) => s.selected); const i = Math.min(d.stages.length - 1, sel?.stage ?? 0); const last = d.stages.length - 1;
  const perStage = sel && ['body', 'fins', 'motor', 'boatTail', 'adapter'].includes(sel.kind) && d.stages.length > 1;
  return (
    <section className={cx('ak-card ws-inspector', className)} aria-label={sel ? `${partName(sel)} settings` : 'Basics'}>
      <header>{sel ? <PartTag on>{partTag(sel)}</PartTag> : <Icon name="rocket" />}<h2>{sel ? partName(sel) : 'The basics'}{perStage && <small>Stage {i + 1}{i === 0 ? ', fires first' : i === last ? ', at the top' : ''}</small>}</h2>
        {sel && <IconButton icon="close" label="Back to the basics" variant="plain" onClick={() => { uiSound('close'); set({ selected: null }); }} />}</header>
      <div className="ws-scroll ak-scroll" key={sel ? `${sel.kind}${i}` : 'b'}><PartSettings /></div>
    </section>
  );
}
export function addStage(): void {
  const n = useGame.getState().design.stages.length; if (n >= 3) return; const gone = (): boolean => useGame.getState().design.stages.length === n;
  edit((x) => { const b = x.stages[0]; const s = makeStage(structuredClone({ ...b, id: undefined })); s.id = crypto.randomUUID(); s.boatTail = null; s.adapterLength = 0.06; s.motor.expansion = Math.min(s.motor.expansion, 7); if (!s.fins) s.fins = finsLike(s); s.fins.span *= 1.25; s.fins.rootChord *= 1.15; s.body.length = Math.max(0.2, s.motor.grainCount * s.motor.grainLength + s.motor.diameter * 1.4); x.stages.unshift(s); if (x.stages.length > 1 && x.stages[1].ignitionDelay < 0.3) x.stages[1].ignitionDelay = 0.8; });
  if (gone()) return; set({ selected: { kind: 'motor', stage: 0 } }); toast('Booster stage added underneath', { action: { label: 'Undo', run: undo } });
}
export function removeStage(i: number): void { edit((x) => { if (x.stages.length > 1) x.stages.splice(i, 1); }); set({ selected: null }); toast(`Stage ${i + 1} removed`, { action: { label: 'Undo', run: undo } }); }
