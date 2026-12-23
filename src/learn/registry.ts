import { airAt } from '@/sim/atmosphere';
/**
 * Every equation in the game. `tex` and `sub` use «key» for a symbol: `tex` prints the coloured letter,
 * `sub` prints the live number. calc(values) is evaluated on exactly the values printed, so the sum always works out;
 * when a simplified formula differs from the full simulation, `gap` says why.
 */
import type { ComponentType } from 'react';
import { MATERIALS, PROPELLANTS } from '@/core/defaults';
import type { PartRef } from '@/core/types';
import type { ColourKey, Quantity } from '@/ui/kit/format';
import { fmt, num } from '@/ui/kit/format';
import { CHUTE_CD, finGeom } from '@/sim/vehicle';
import type { LearnContext } from './context';
import type { EquationId } from './ids';
import * as D from './diagrams';

export interface SymbolDef { tex: string; name: string; /** SI unit printed after the number */ unit?: string; colour: ColourKey; /** how the symbol list shows it */ quantity?: Quantity }
export interface TryThis { text: string; control?: string; part?: PartRef }
export type Values = Record<string, number>;
export interface Equation {
  title: string; tex: string; sub: string; symbols: Record<string, SymbolDef>; /** key of the answer */ result: string;
  live: (c: LearnContext) => Values | null; calc: (v: Values) => number;
  /** the figure printed elsewhere on screen, if any */ shown?: (c: LearnContext) => number | null; gap?: (c: LearnContext) => string;
  explain: (c: LearnContext, r: number, v: Values) => string; tryThis: (c: LearnContext) => TryThis[];
  Diagram?: ComponentType<{ c: LearnContext; r: number; v: Values }>;
}

const { PI, sqrt, exp, log, log10 } = Math; const G0 = 9.80665;
const S = (tex: string, name: string, unit: string, colour: ColourKey, quantity?: Quantity): SymbolDef => ({ tex, name, unit, colour, quantity });
const fins = (c: LearnContext): PartRef => ({ kind: 'fins', stage: c.stage }); const motor = (c: LearnContext): PartRef => ({ kind: 'motor', stage: c.stage }); const body = (c: LearnContext): PartRef => ({ kind: 'body', stage: c.stage });
const noAir = (c: LearnContext): boolean => c.now.rho <= 0;
const isMoon = (c: LearnContext): boolean => c.site.body === 'moon';
const descent = (c: LearnContext): number => c.flight ? c.flight.summary.flightTime - c.flight.summary.timeToApogee : c.analysis.predicted.flightTime - c.analysis.predicted.timeToApogee;
const lowest = (c: LearnContext): number => (c.flight ? c.flight.summary.apogee : c.snap ? c.snap.altitude : c.analysis.predicted.apogee);

export const EQUATIONS: Record<EquationId, Equation> = {
  newton2: {
    title: 'Newton’s second law', tex: '«a» = \\dfrac{«F» - «W»}{«m»}', sub: '\\dfrac{«F» - «W»}{«m»}', result: 'a',
    symbols: { a: S('a', 'Acceleration off the pad', 'm/s²', 'velocity', 'accel'), F: S('F', 'Push from the motor', 'N', 'thrust', 'force'), W: S('W', 'Weight pulling back', 'N', 'weight', 'force'), m: S('m', 'Mass being pushed', 'kg', 'mass', 'mass') },
    live: (c) => ({ F: c.sa.clusterThrust, W: c.sa.massAtIgnition * c.g, m: c.sa.massAtIgnition }), calc: (v) => (v.F - v.W) / v.m,
    explain: (c, r) => r <= 0 ? 'Weight wins, so it stays put. The motor has to push harder than gravity pulls before anything moves.' : `Whatever push is left after beating gravity speeds the rocket up. Here it gains ${fmt(r, 'speed')} every second at first, about ${num(r / G0, 1)} times what a dropped ball gains.`,
    tryThis: (c) => [{ text: 'More propellant for more push', control: 'motor.grainLength', part: motor(c) }, { text: 'A lighter body', control: 'body.wall', part: body(c) }], Diagram: D.ForceArrows,
  },
  weight: {
    title: 'Weight, and how gravity fades', tex: '«W» = «m»\\,«g»\\left(\\dfrac{«R»}{«R» + «h»}\\right)^{2}', sub: '«m» \\times «g»\\left(\\dfrac{«R»}{«R» + «h»}\\right)^{2}', result: 'W',
    symbols: { W: S('W', 'Weight', 'N', 'weight', 'force'), m: S('m', 'Mass', 'kg', 'mass', 'mass'), g: S('g', 'Gravity at the pad', 'm/s²', 'weight', 'accel'), R: S('R', 'Radius of the planet or moon', 'm', 'size', 'altitude'), h: S('h', 'Height above the pad', 'm', 'altitude', 'altitude') },
    live: (c) => ({ m: c.snap ? c.now.mass : c.analysis.massWet, g: c.g, R: c.site.radius + c.site.elevation, h: c.snap ? Math.max(0, c.snap.altitude) : 0 }), calc: (v) => v.m * v.g * (v.R / (v.R + v.h)) ** 2, shown: (c) => (c.snap ? c.snap.weight : null),
    explain: (c, r) => `Mass is how much stuff there is. Weight is how hard ${c.site.body === 'earth' ? 'the Earth' : c.site.body === 'moon' ? 'the Moon' : 'Mars'} pulls on it. The same rocket would weigh ${fmt((r / c.g) * 1.62, 'force')} on the Moon and ${fmt((r / c.g) * G0, 'force')} on Earth. Even 100 km up, gravity is still 97% as strong.`,
    tryThis: (c) => [{ text: 'Thinner walls', control: 'body.wall', part: body(c) }, { text: 'Less ballast', control: 'nose.ballast', part: { kind: 'nose' } }], Diagram: D.GravityFade,
  },
  thrust: {
    title: 'Where the push comes from', tex: '«F» = «mdot»\\,«ve» + («pe» - «pa»)\\,«Ae»', sub: '«mdot» \\times «ve» + («pe» - «pa»)\\times «Ae»', result: 'F',
    symbols: { F: S('F', 'Peak thrust of one motor', 'N', 'thrust', 'force'), mdot: S('\\dot m', 'Gas thrown out each second', 'kg/s', 'mass', 'massflow'), ve: S('v_e', 'How fast it leaves', 'm/s', 'velocity', 'speed'), pe: S('p_e', 'Pressure at the nozzle exit', 'Pa', 'pressure', 'pressure'), pa: S('p_a', 'Pressure of the air outside', 'Pa', 'time', 'pressure'), Ae: S('A_e', 'Nozzle exit area', 'm²', 'size', 'area') },
    live: (c) => { const m = c.st.motor, p = PROPELLANTS[m.propellant]; const At = (PI / 4) * m.throat ** 2, Ae = At * m.expansion; const mdot = (c.motor.peakPressure * At) / (p.cstar * p.efficiency); if (!(mdot > 0)) return null; return { mdot, pe: c.motor.exitPressure, pa: c.air.pressure, Ae, ve: (c.motor.peakThrust - (c.motor.exitPressure - c.air.pressure) * Ae) / mdot }; },
    calc: (v) => v.mdot * v.ve + (v.pe - v.pa) * v.Ae, shown: (c) => c.motor.peakThrust,
    explain: (c, r, v) => `Throw something backwards and you get pushed forwards. This motor throws ${fmt(v.mdot, 'massflow')} of gas out at ${fmt(v.ve, 'speed')}. The second part is a small bonus or penalty from pressure at the nozzle: here it ${(v.pe - v.pa) * v.Ae >= 0 ? 'adds' : 'costs'} ${fmt(Math.abs((v.pe - v.pa) * v.Ae), 'force')}.`,
    tryThis: (c) => [{ text: 'Smaller throat, higher pressure', control: 'motor.throat', part: motor(c) }, { text: 'Longer grains, more gas', control: 'motor.grainLength', part: motor(c) }], Diagram: D.ThrustCurve,
  },
  twr: {
    title: 'Thrust-to-weight', tex: '\\mathrm{«T»} = \\dfrac{«F»}{«m»\\,«g»}', sub: '\\dfrac{«F»}{«m» \\times «g»}', result: 'T',
    symbols: { T: S('TWR', 'Thrust-to-weight ratio', '', 'plain', 'ratio'), F: S('F', 'Thrust in the first moments', 'N', 'thrust', 'force'), m: S('m', 'Mass at lift-off', 'kg', 'mass', 'mass'), g: S('g', 'Gravity here', 'm/s²', 'weight', 'accel') },
    live: (c) => ({ F: c.sa.twr * c.sa.massAtIgnition * c.g, m: c.sa.massAtIgnition, g: c.g }), calc: (v) => v.F / (v.m * v.g), shown: (c) => c.sa.twr,
    explain: (_c, r) => `The motor could lift ${num(r, 1)} rockets like this one. ${r < 1 ? 'Below 1 it cannot leave the pad.' : r < 4 ? 'It will climb, but slowly, and slow rockets get pushed around by wind. Five or more feels safe.' : r > 25 ? 'That is a hard kick. Check the fins and body can take it.' : 'Above 5 it leaves the rail quickly enough for the fins to steer.'}`,
    tryThis: (c) => [{ text: 'Fatter motor', control: 'motor.diameter', part: motor(c) }, { text: 'Lighter payload', control: 'payload.mass', part: { kind: 'payload' } }], Diagram: D.ForceArrows,
  },
  impulse: {
    title: 'Total impulse', tex: '«I» = «F»\\,«t»', sub: '«F» \\times «t»', result: 'I',
    symbols: { I: S('I', 'Total impulse of one motor', 'N·s', 'thrust', 'impulse'), F: S('\\bar F', 'Average thrust', 'N', 'thrust', 'force'), t: S('t_b', 'Burn time', 's', 'time', 'time') },
    live: (c) => ({ F: c.motor.avgThrust, t: c.motor.burnTime }), calc: (v) => v.F * v.t, shown: (c) => c.motor.totalImpulse,
    explain: (c, r) => `How hard, times how long. It is the shaded area under the thrust curve. Motor letters double each step, and ${fmt(r, 'impulse')} makes this ${/^[AEFHILMNORSX]/.test(c.motor.letterClass) ? 'an' : 'a'} ${c.motor.letterClass} motor.`,
    tryThis: (c) => [{ text: 'Add a grain', control: 'motor.grainCount', part: motor(c) }, { text: 'Longer grains', control: 'motor.grainLength', part: motor(c) }], Diagram: D.ThrustCurve,
  },
  isp: {
    title: 'Specific impulse', tex: '«s» = \\dfrac{«I»}{«m»\\,«g0»}', sub: '\\dfrac{«I»}{«m» \\times «g0»}', result: 's',
    symbols: { s: S('I_{sp}', 'Specific impulse', 's', 'thrust', 'isp'), I: S('I', 'Total impulse', 'N·s', 'thrust', 'impulse'), m: S('m_p', 'Propellant burnt', 'kg', 'mass', 'mass'), g0: S('g_0', 'Earth gravity, by convention', 'm/s²', 'weight', 'accel') },
    live: (c) => ({ I: c.motor.totalImpulse, m: c.motor.propellantMass, g0: G0 }), calc: (v) => v.I / (v.m * v.g0), shown: (c) => c.motor.isp,
    explain: (_c, r) => `The rocket version of miles per gallon. One kilogram of this propellant could hold up its own weight for ${num(r, 0)} seconds. Black powder manages about 80, the best solid boosters about 270, hydrogen engines about 450.`,
    tryThis: (c) => [{ text: 'A better propellant', control: 'motor.propellant', part: motor(c) }, { text: 'A nozzle that suits the air', control: 'motor.expansion', part: motor(c) }],
  },
  tsiolkovsky: {
    title: 'The rocket equation', tex: '«dv» = «isp»\\,«g0»\\,\\ln\\dfrac{«m0»}{«m1»}', sub: '«isp» \\times «g0» \\times \\ln\\dfrac{«m0»}{«m1»}', result: 'dv',
    symbols: { dv: S('\\Delta v', 'Speed you could gain in empty space', 'm/s', 'velocity', 'speed'), isp: S('I_{sp}', 'Specific impulse', 's', 'thrust', 'isp'), g0: S('g_0', 'Earth gravity, by convention', 'm/s²', 'weight', 'accel'), m0: S('m_0', 'Mass at ignition', 'kg', 'mass', 'mass'), m1: S('m_1', 'Mass at burnout', 'kg', 'mass', 'mass') },
    live: (c) => ({ isp: c.motor.isp, g0: G0, m0: c.sa.massAtIgnition, m1: c.sa.massAtBurnout }), calc: (v) => v.isp * v.g0 * log(v.m0 / v.m1), shown: (c) => c.sa.deltaV,
    explain: (c, r, v) => `Gas pushes the rocket, and as gas leaves there is less rocket to push. Propellant is ${num((1 - v.m1 / v.m0) * 100, 0)}% of ${c.design.stages.length > 1 ? 'this stage’s stack' : 'your rocket'}. The logarithm is cruel: doubling the propellant never doubles the speed. That is why big rockets drop stages.`,
    tryThis: (c) => [{ text: 'Shed dry weight', control: 'body.wall', part: body(c) }, { text: 'Pack more propellant', control: 'motor.grainCount', part: motor(c) }], Diagram: D.RocketEquation,
  },
  burnRate: {
    title: 'Burn rate', tex: '«r» = «a»\\,«P»^{\\,«n»}', sub: '«a» \\times «P»^{\\,«n»}', result: 'r',
    symbols: { r: S('r', 'How fast the surface burns away', 'mm/s', 'velocity'), a: S('a', 'Recipe number for this propellant', 'mm/s', 'plain'), P: S('P', 'Peak chamber pressure', 'MPa', 'pressure'), n: S('n', 'How touchy it is to pressure', '', 'plain') },
    live: (c) => { const p = PROPELLANTS[c.st.motor.propellant]; return { a: p.a * 1000, P: c.motor.peakPressure / 1e6, n: p.n }; }, calc: (v) => v.a * v.P ** v.n,
    explain: (c, r) => `Propellant burns from its open surface inwards, and pressure makes it burn faster. At peak it eats ${num(r, 1)} mm every second. ${PROPELLANTS[c.st.motor.propellant].name} has n = ${PROPELLANTS[c.st.motor.propellant].n}. If n ever reached 1, pressure would run away.`,
    tryThis: (c) => [{ text: 'Swap the propellant', control: 'motor.propellant', part: motor(c) }, { text: 'Open the throat to calm it', control: 'motor.throat', part: motor(c) }], Diagram: D.BurnRate,
  },
  chamberPressure: {
    title: 'Chamber pressure', tex: '«P» = \\left(\\dfrac{«rho»\\,«a»\\,«c»\\,«Kn»}{10^{6}}\\right)^{\\frac{1}{1-«n»}}', sub: '\\left(\\dfrac{«rho» \\times «a» \\times «c» \\times «Kn»}{10^{6}}\\right)^{\\frac{1}{1-«n»}}', result: 'P',
    symbols: { P: S('P', 'Peak chamber pressure', 'MPa', 'pressure'), Kn: S('K_n', 'Burning area ÷ throat area', '', 'thrust'), rho: S('\\rho', 'Propellant density', 'kg/m³', 'mass', 'density'), a: S('a', 'Burn-rate number', 'm/s', 'plain'), c: S('c^{*}', 'Energy in the propellant', 'm/s', 'velocity', 'speed'), n: S('n', 'Pressure touchiness', '', 'plain') },
    live: (c) => { const p = PROPELLANTS[c.st.motor.propellant]; return { rho: p.density, a: p.a, c: p.cstar * p.efficiency, Kn: c.motor.knMax, n: p.n }; }, calc: (v) => ((v.rho * v.a * v.c * v.Kn) / 1e6) ** (1 / (1 - v.n)), shown: (c) => c.motor.peakPressure / 1e6,
    gap: () => 'The simulation also counts ignition ramp-up and, for hybrids, a tank that slowly loses pressure.',
    explain: (c, r) => { const b = c.motor.burstPressure / 1e6; return `More burning surface makes more gas. A smaller throat makes it harder to get out. This casing bursts at ${num(b, 1)} MPa, so ${r > b ? 'it will not survive. Open the throat or thicken the wall.' : `you are using ${num((r / b) * 100, 0)}% of its strength.`}`; },
    tryThis: (c) => [{ text: 'Wider throat lowers it', control: 'motor.throat', part: motor(c) }, { text: 'Bigger core changes the burn', control: 'motor.coreDiameter', part: motor(c) }], Diagram: D.PressureKn,
  },
  nozzle: {
    title: 'Nozzle expansion', tex: '«e» = \\dfrac{«Ae»}{«At»} = \\left(\\dfrac{«de»}{«dt»}\\right)^{2}', sub: '\\left(\\dfrac{«de»}{«dt»}\\right)^{2}', result: 'e',
    symbols: { e: S('\\varepsilon', 'Expansion ratio', '', 'plain', 'ratio'), Ae: S('A_e', 'Exit area', 'm²', 'size', 'area'), At: S('A_t', 'Throat area', 'm²', 'thrust', 'area'), de: S('d_e', 'Exit diameter', 'm', 'size', 'small'), dt: S('d_t', 'Throat diameter', 'm', 'thrust', 'small') },
    live: (c) => { const m = c.st.motor, At = (PI / 4) * m.throat ** 2; return { de: m.throat * sqrt(m.expansion), dt: m.throat, At, Ae: At * m.expansion }; }, calc: (v) => (v.de / v.dt) ** 2, shown: (c) => c.st.motor.expansion,
    explain: (c) => { const k = c.motor.exitPressure, a = c.now.pressure; return `The bell turns hot squashed gas into fast gas. It works best when the gas leaves at the same pressure as the air outside. Yours leaves at ${fmt(k, 'pressure')} into ${a > 0 ? fmt(a, 'pressure') : 'nothing at all'}, so ${a <= 0 ? 'on the Moon an even bigger bell would pay off.' : k > a * 1.25 ? 'there is still push to be had from a bigger bell.' : k < a * 0.75 ? 'the bell is a little too big for this air. It would shine higher up.' : 'it is a near perfect match.'}`; },
    tryThis: (c) => [{ text: 'Change the bell', control: 'motor.expansion', part: motor(c) }], Diagram: D.NozzlePlume,
  },
  hoopStress: {
    title: 'Will the casing hold?', tex: '«s» = \\dfrac{«P»\\,«r»}{«t»}', sub: '\\dfrac{«P» \\times «r»}{«t»}', result: 's',
    symbols: { s: S('\\sigma', 'Stress trying to split the tube', 'Pa', 'drag', 'pressure'), P: S('P', 'Peak pressure inside', 'Pa', 'pressure', 'pressure'), r: S('r', 'Inside radius', 'm', 'size', 'small'), t: S('t', 'Wall thickness', 'm', 'size', 'small') },
    live: (c) => ({ P: c.motor.peakPressure, r: c.st.motor.diameter / 2, t: c.st.motor.casingWall }), calc: (v) => (v.P * v.r) / v.t,
    explain: (c, r) => { const y = MATERIALS[c.st.motor.casing]; return `Pressure tries to unzip the tube along its length, like an overfilled sausage. ${y.name} gives way at ${fmt(y.yield, 'pressure')}. You are at ${num((r / y.yield) * 100, 0)}% of that. ${r > y.yield ? 'It will burst.' : r > y.yield * 0.75 ? 'That is cutting it fine.' : 'Plenty in hand.'}`; },
    tryThis: (c) => [{ text: 'Thicker wall', control: 'motor.casingWall', part: motor(c) }, { text: 'Stronger casing', control: 'motor.casing', part: motor(c) }, { text: 'Narrower motor', control: 'motor.diameter', part: motor(c) }], Diagram: D.Hoop,
  },
  drag: {
    title: 'Drag', tex: '«D» = \\tfrac12\\,«rho»\\,«v»^{2}\\,«Cd»\\,«A»', sub: '\\tfrac12 \\times «rho» \\times («v»)^{2} \\times «Cd» \\times «A»', result: 'D',
    symbols: { D: S('D', 'Drag', 'N', 'drag', 'force'), rho: S('\\rho', 'Density of the air', 'kg/m³', 'size', 'density'), v: S('v', 'Speed', 'm/s', 'velocity', 'speed'), Cd: S('C_d', 'Shape number', '', 'drag', 'ratio'), A: S('A', 'Frontal area', 'm²', 'size', 'area') },
    live: (c) => ({ rho: c.now.rho, v: c.now.v, Cd: c.now.cd, A: c.area }), calc: (v) => 0.5 * v.rho * v.v ** 2 * v.Cd * v.A, shown: (c) => (c.mode === 'build' ? null : c.now.drag), gap: () => 'The full simulation also counts sideways air when the rocket flies at a slight angle.',
    explain: (c, r) => noAir(c) ? 'There is no air here, so there is no drag. A brick flies as well as a dart.' : `Drag ${c.when} is ${fmt(r, 'force')}. That is ${num(r / (c.sa.massAtIgnition * c.g), 1)} times the rocket’s own weight. Speed counts twice over: go twice as fast and it is four times as big.`,
    tryThis: (c) => [{ text: 'Slimmer body', control: 'body.diameter', part: body(c) }, { text: 'Longer nose', control: 'nose.length', part: { kind: 'nose' } }, { text: 'Thinner fins', control: 'fins.thickness', part: fins(c) }], Diagram: D.DragSpeed,
  },
  dragCoefficient: {
    title: 'What the drag is made of', tex: '«Cd» = «f» + «n» + «b» + «w» + «o»', sub: '«f» + «n» + «b» + «w» + «o»', result: 'Cd',
    symbols: { Cd: S('C_d', 'Drag coefficient at Mach 0.3', '', 'drag', 'ratio'), f: S('C_f', 'Air rubbing along the skin', '', 'velocity', 'ratio'), n: S('C_n', 'Nose pushing air aside', '', 'thrust', 'ratio'), b: S('C_b', 'Suction behind the flat tail', '', 'weight', 'ratio'), w: S('C_w', 'Fins', '', 'lift', 'ratio'), o: S('C_o', 'Rail buttons, joints and the rest', '', 'time', 'ratio') },
    live: (c) => { const d = c.analysis.drag; return { f: d.friction, n: d.nose, b: d.base, w: d.fins, o: d.other }; }, calc: (v) => v.f + v.n + v.b + v.w + v.o, shown: (c) => c.analysis.drag.total,
    explain: (c) => { const d = c.analysis.drag; const l = ([['skin friction', d.friction], ['the nose', d.nose], ['the flat tail', d.base], ['the fins', d.fins]] as [string, number][]).sort((a, b) => b[1] - a[1]); return `One number for how slippery the shape is, whatever its size. A tennis ball is about 0.5, a good rocket 0.3. Yours loses most to ${l[0][0]}, then ${l[1][0]}. Watch it jump near the speed of sound.`; },
    tryThis: (c) => [{ text: 'Add a boat tail', control: 'boatTail.length', part: { kind: 'boatTail', stage: c.stage } }, { text: 'Thinner fins', control: 'fins.thickness', part: fins(c) }], Diagram: D.CdMach,
  },
  reynolds: {
    title: 'Reynolds number and skin friction', tex: '«Re» = \\dfrac{«rho»\\,«v»\\,«L»}{«mu»}', sub: '\\dfrac{«rho» \\times «v» \\times «L»}{«mu»}', result: 'Re',
    symbols: { Re: S('Re', 'Reynolds number', '', 'plain'), rho: S('\\rho', 'Air density', 'kg/m³', 'size', 'density'), v: S('v', 'Speed', 'm/s', 'velocity', 'speed'), L: S('L', 'Length of the rocket', 'm', 'size', 'length'), mu: S('\\mu', 'Stickiness of the air', 'Pa·s', 'time') },
    live: (c) => (noAir(c) || c.now.viscosity <= 0 ? null : { rho: c.now.rho, v: c.now.v, L: c.analysis.length, mu: c.now.viscosity }), calc: (v) => (v.rho * v.v * v.L) / v.mu,
    explain: (_c, r) => r < 1 ? 'Not moving, so no flow to talk about yet.' : `It compares the air’s momentum with its stickiness. ${r > 5e5 ? 'Above about 500,000 the thin layer of air on the skin turns from smooth to swirly, and rubs harder.' : 'Down here the layer of air on the skin can stay smooth, which rubs less.'} At this value a perfectly smooth skin has a friction number near ${num(0.455 / log10(Math.max(10, r)) ** 2.58, 4)}. A rough one has more.`,
    tryThis: (c) => [{ text: 'A smoother, glossier skin', control: 'body.material', part: body(c) }, { text: 'Less length to rub', control: 'body.length', part: body(c) }],
  },
  mach: {
    title: 'Mach number', tex: '«M» = \\dfrac{«v»}{«c»}', sub: '\\dfrac{«v»}{«c»}', result: 'M',
    symbols: { M: S('M', 'Mach number', '', 'velocity', 'ratio'), v: S('v', 'Speed', 'm/s', 'velocity', 'speed'), c: S('c', 'Speed of sound there', 'm/s', 'time', 'speed') },
    live: (c) => (noAir(c) ? null : { v: c.now.v, c: c.now.sound }), calc: (v) => v.v / v.c, shown: (c) => (c.snap ? c.snap.mach : c.flight ? null : c.analysis.predicted.maxMach),
    explain: (_c, r) => r < 0.8 ? 'Below about Mach 0.8 the air hears you coming and slides out of the way.' : r < 1.2 ? 'Right in the awkward zone. The air cannot get out of the way in time, shock waves form and drag roughly doubles.' : 'Faster than sound. The rocket outruns its own noise and drags a cone of shock waves behind it.',
    tryThis: (c) => [{ text: 'More impulse', control: 'motor.grainCount', part: motor(c) }, { text: 'A sharper nose for Mach 1', control: 'nose.length', part: { kind: 'nose' } }], Diagram: D.CdMach,
  },
  soundSpeed: {
    title: 'Speed of sound', tex: '«c» = \\sqrt{«k»\\,«R»\\,«T»}', sub: '\\sqrt{«k» \\times «R» \\times «T»}', result: 'c',
    symbols: { c: S('c', 'Speed of sound', 'm/s', 'velocity', 'speed'), k: S('\\gamma', 'Springiness of the gas', '', 'plain', 'ratio'), R: S('R', 'Gas constant of this air', 'J/kg·K', 'plain', 'number'), T: S('T', 'Air temperature', 'K', 'thrust', 'temperature') },
    live: (c) => (c.site.atmosphere ? { k: c.site.atmosphere.gamma, R: c.site.atmosphere.R, T: c.now.temperature } : null), calc: (v) => sqrt(v.k * v.R * v.T), shown: (c) => (c.snap ? c.snap.soundSpeed : null),
    explain: (_c, r) => `Sound is a nudge passed from molecule to molecule, and warm molecules move faster. Only temperature matters, not pressure. It is why Mach 1 is easier to reach in the cold: here it takes ${fmt(r, 'speed')}.`,
    tryThis: () => [{ text: 'Try a colder day or a higher site' }], Diagram: D.SoundTemp,
  },
  dynamicPressure: {
    title: 'Dynamic pressure', tex: '«q» = \\tfrac12\\,«rho»\\,«v»^{2}', sub: '\\tfrac12 \\times «rho» \\times («v»)^{2}', result: 'q',
    symbols: { q: S('q', 'Dynamic pressure', 'Pa', 'pressure', 'pressure'), rho: S('\\rho', 'Air density up where it peaks', 'kg/m³', 'size', 'density'), v: S('v', 'Speed', 'm/s', 'velocity', 'speed') },
    live: (c) => ({ rho: c.now.rho, v: c.now.v }), calc: (v) => 0.5 * v.rho * v.v ** 2, shown: (c) => (c.snap ? c.snap.dynamicPressure : c.flight ? c.flight.summary.maxQ : c.analysis.predicted.maxQ), gap: () => 'Maximum pressure and maximum speed do not happen at quite the same instant.',
    explain: (_c, r) => `How hard the wind of flight leans on the rocket. ${fmt(r, 'pressure')} is like stacking ${num(r / G0, 0)} kg on every square metre. Early on speed grows and it rises. Higher up the air thins and it falls. The peak in between is “max Q”, when rockets are most likely to break.`,
    tryThis: (c) => [{ text: 'Gentler motor', control: 'motor.throat', part: motor(c) }, { text: 'Stiffer fins', control: 'fins.thickness', part: fins(c) }],
  },
  density: {
    title: 'Air thins with height', tex: '«rho» \\approx «r0»\\; e^{-«h»/«H»}', sub: '«r0» \\times e^{-«h»/«H»}', result: 'rho',
    symbols: { rho: S('\\rho', 'Air density at that height', 'kg/m³', 'size', 'density'), r0: S('\\rho_0', 'Density at the pad', 'kg/m³', 'size', 'density'), h: S('h', 'Height above the pad', 'm', 'altitude', 'altitude'), H: S('H', 'Height that thins it to 37%', 'm', 'time', 'altitude') },
    live: (c) => (c.site.atmosphere ? { r0: c.air.density, h: Math.max(0, lowest(c)), H: (c.site.atmosphere.R * c.air.temperature) / c.g } : null), calc: (v) => v.r0 * exp(-v.h / v.H), shown: (c) => (c.snap ? c.snap.airDensity : null), gap: () => 'This shortcut assumes the air stays one temperature. The game uses the full standard atmosphere, where it cools as you climb.',
    explain: (c, r, v) => `Air is squashed by the weight of the air above it. Every ${fmt(v.H * Math.LN2, 'altitude')} up, half of it is gone. At ${fmt(v.h, 'altitude')} there is ${num((r / v.r0) * 100, 0)}% left, so there is ${num((r / v.r0) * 100, 0)}% of the drag at the same speed.`,
    tryThis: () => [{ text: 'Launch from a higher site and start in thinner air' }], Diagram: D.DensityHeight,
  },
  cg: {
    title: 'Balance point (centre of gravity)', tex: '«x» = \\dfrac{\\sum m_i x_i}{\\sum m_i} = \\dfrac{«S»}{«m»}', sub: '\\dfrac{«S»}{«m»}', result: 'x',
    symbols: { x: S('x_{cg}', 'Balance point, measured up from the tail', 'm', 'mass', 'length'), S: S('\\sum m x', 'Every part’s mass times its position', 'kg·m', 'mass'), m: S('\\sum m', 'Total mass', 'kg', 'mass', 'mass') },
    live: (c) => { const l = c.analysis.masses; return { S: l.reduce((a, b) => a + b.mass * b.cg, 0), m: l.reduce((a, b) => a + b.mass, 0) }; }, calc: (v) => v.S / v.m, shown: (c) => (c.stage === 0 && !c.snap ? c.sa.cg : null), gap: () => 'Small bits such as glue and rail buttons are lumped together here.',
    explain: (c, r) => `Rest the rocket on one finger here and it stays level. It is ${num((r / c.analysis.length) * 100, 0)}% of the way up from the tail. As propellant burns away at the back, the balance point creeps towards the nose.`,
    tryThis: () => [{ text: 'Nose ballast pulls it forward', control: 'nose.ballast', part: { kind: 'nose' } }, { text: 'So does a heavier payload', control: 'payload.mass', part: { kind: 'payload' } }], Diagram: D.SeeSaw,
  },
  cp: {
    title: 'Pressure point (Barrowman)', tex: '«x» = \\dfrac{«Cn»\\,«xn» + «Cf»\\,«xf»}{«Cn» + «Cf»}', sub: '\\dfrac{«Cn» \\times «xn» + «Cf» \\times «xf»}{«Cn» + «Cf»}', result: 'x',
    symbols: { x: S('x_{cp}', 'Where sideways air seems to push', 'm', 'drag', 'length'), Cn: S('C_N', 'Side force on the nose', '', 'thrust', 'ratio'), xn: S('x_N', 'Where it pushes the nose', 'm', 'thrust', 'length'), Cf: S('C_F', 'Side force on the fins and tail', '', 'lift', 'ratio'), xf: S('x_F', 'Where it pushes them', 'm', 'lift', 'length') },
    live: (c) => { const L = c.sa.length, n = c.design.nose; const k = n.shape === 'conical' ? 2 / 3 : n.shape === 'elliptical' ? 1 / 3 : n.shape === 'parabolic' ? 0.5 : 0.466; const Cn = 2 * (c.design.stages[c.design.stages.length - 1].body.diameter / c.sa.refDiameter) ** 2, xn = L - k * n.length, Cf = c.analysis.cnAlpha - Cn; return Cf > 0.01 ? { Cn, xn, Cf, xf: (c.sa.cp * (Cn + Cf) - Cn * xn) / Cf } : null; },
    calc: (v) => (v.Cn * v.xn + v.Cf * v.xf) / (v.Cn + v.Cf), shown: (c) => (c.snap ? null : c.sa.cp),
    explain: () => 'Tilt the rocket in a breeze and air pushes on every part. The pressure point is the average place it pushes. Big fins at the back have a bigger vote than the nose, so they drag that point towards the tail, which is what you want.',
    tryThis: (c) => [{ text: 'Wider fins move it back', control: 'fins.span', part: fins(c) }, { text: 'More fins', control: 'fins.count', part: fins(c) }, { text: 'Sweep them backwards', control: 'fins.sweep', part: fins(c) }], Diagram: D.SeeSaw,
  },
  stability: {
    title: 'Stability margin', tex: '«S» = \\dfrac{«cg» - «cp»}{«d»}', sub: '\\dfrac{«cg» - «cp»}{«d»}', result: 'S',
    symbols: { S: S('S', 'Stability, in body widths (calibres)', '', 'lift', 'calibre'), cg: S('x_{cg}', 'Balance point, up from the tail', 'm', 'mass', 'length'), cp: S('x_{cp}', 'Pressure point, up from the tail', 'm', 'drag', 'length'), d: S('d', 'Body diameter', 'm', 'size', 'small') },
    live: (c) => ({ cg: c.snap ? c.snap.cg : c.sa.cg, cp: c.snap ? c.snap.cp : c.sa.cp, d: c.sa.refDiameter }), calc: (v) => (v.cg - v.cp) / v.d, shown: (c) => (c.snap ? c.snap.stability : c.sa.stability),
    explain: (_c, r) => r < 0 ? 'The pressure point is ahead of the balance point, so any wobble grows. This rocket will tumble.' : r < 1 ? 'The balance point is only just in front. A gust could turn it around. Aim for 1 to 3.' : r <= 3 ? 'The balance point sits in front of the pressure point, so air pushes the tail back in line like a weathercock. A sweet spot.' : 'Very stable, perhaps too much. It will turn its nose eagerly into any wind and fly off sideways.',
    tryThis: (c) => [{ text: 'Bigger fins', control: 'fins.span', part: fins(c) }, { text: 'Weight in the nose', control: 'nose.ballast', part: { kind: 'nose' } }], Diagram: D.SeeSaw,
  },
  flutter: {
    title: 'Fin flutter', tex: '«V» = «c»\\sqrt{\\dfrac{«G»}{\\dfrac{1.337\\,«AR»^{3}\\,«P»\\,(«l»+1)}{2\\,(«AR»+2)\\,«t»^{3}}}}', sub: '«c»\\sqrt{\\dfrac{«G»}{\\dfrac{1.337 \\times «AR»^{3} \\times «P»\\,(«l»+1)}{2\\,(«AR»+2) \\times «t»^{3}}}}', result: 'V',
    symbols: { V: S('V_f', 'Speed where the fins start to flap', 'm/s', 'velocity', 'speed'), c: S('c', 'Speed of sound', 'm/s', 'time', 'speed'), G: S('G', 'Twist stiffness of the material', 'Pa', 'lift', 'pressure'), AR: S('A\\!R', 'Aspect ratio: span² ÷ area', '', 'size', 'ratio'), P: S('P', 'Air pressure where this stage lights', 'Pa', 'pressure', 'pressure'), l: S('\\lambda', 'Tip chord ÷ root chord', '', 'plain', 'ratio'), t: S('t', 'Thickness ÷ root chord', '', 'size', 'ratio') },
    live: (c) => { const f = c.st.fins; if (!f || !(c.air.pressure > 0)) return null; const g = finGeom(f); if (g.grid) return null; // upper stages are judged in the thinner air where they light, so find that height from the simulator's own figure
      const k = MATERIALS[f.material].shear / ((1.337 * g.AR ** 3 * (g.taper + 1)) / (2 * (g.AR + 2) * (g.t / g.cr) ** 3)); let air = c.air;
      if (c.stage > 0) { let lo = 0, hi = 60000; for (let i = 0; i < 40; i++) { const h = (lo + hi) / 2; air = airAt(c.launch.site, h, c.launch.weather.temperature); if (air.sound * sqrt(k / air.pressure) < c.sa.finFlutterSpeed) lo = h; else hi = h; } }
      return { c: air.sound, G: MATERIALS[f.material].shear, AR: g.AR, P: air.pressure, l: g.taper, t: g.t / g.cr }; },
    calc: (v) => v.c * sqrt(v.G / ((1.337 * v.AR ** 3 * v.P * (v.l + 1)) / (2 * (v.AR + 2) * v.t ** 3))), shown: (c) => (Number.isFinite(c.sa.finFlutterSpeed) ? c.sa.finFlutterSpeed : null), gap: () => 'The weakest set of fins on the whole rocket sets the figure on screen.',
    explain: (c, r) => { const v = c.analysis.predicted.maxSpeed; return `Go fast enough and a thin fin flaps like a flag, then rips off. Yours is safe to about ${fmt(r, 'speed')} and you expect ${fmt(v, 'speed')}. ${v > r ? 'That will end badly.' : v > r * 0.8 ? 'That is a bit close.' : 'Plenty of margin.'} Thickness is cubed, so a little extra goes a very long way.`; },
    tryThis: (c) => [{ text: 'Thicker fins', control: 'fins.thickness', part: fins(c) }, { text: 'Stiffer material', control: 'fins.material', part: fins(c) }, { text: 'Shorter span', control: 'fins.span', part: fins(c) }], Diagram: D.Flutter,
  },
  inertia: {
    title: 'Moment of inertia', tex: '«I» = \\sum m_i\\,(x_i - «cg»)^{2}', sub: '\\sum m_i\\,(x_i - «cg»)^{2}', result: 'I',
    symbols: { I: S('I', 'Unwillingness to turn', 'kg·m²', 'mass', 'inertia'), cg: S('x_{cg}', 'Balance point', 'm', 'mass', 'length') },
    live: (c) => { const l = c.analysis.masses; const m = l.reduce((a, b) => a + b.mass, 0); return { cg: l.reduce((a, b) => a + b.mass * b.cg, 0) / m, ...Object.fromEntries(l.flatMap((x, i) => [[`_m${i}`, x.mass], [`_x${i}`, x.cg]])) }; },
    calc: (v) => { let s = 0; for (let i = 0; `_m${i}` in v; i++) s += v[`_m${i}`] * (v[`_x${i}`] - v.cg) ** 2; return s; },
    explain: (c, r) => { const l = c.analysis.masses; const top = [...l].sort((a, b) => b.mass * (b.cg - c.sa.cg) ** 2 - a.mass * (a.cg - c.sa.cg) ** 2)[0]; return `A long pole is harder to swing than a brick of the same weight, because its mass sits far from the middle and distance counts twice over. Yours is ${num(r, 2)} kg·m², and the biggest share comes from the ${top?.label.toLowerCase() ?? 'ends'}. High inertia means slow, lazy wobbles.`; },
    tryThis: (c) => [{ text: 'Longer body, lazier turns', control: 'body.length', part: body(c) }, { text: 'Weight at the nose', control: 'nose.ballast', part: { kind: 'nose' } }], Diagram: D.InertiaBars,
  },
  angularAcceleration: {
    title: 'How the fins straighten it up', tex: '«al» = \\dfrac{«q»\\,«A»\\,«Cn»\\,«th»\\,«arm»}{«I»}', sub: '\\dfrac{«q» \\times «A» \\times «Cn» \\times «th» \\times «arm»}{«I»}', result: 'al',
    symbols: { al: S('\\alpha', 'Turning acceleration', 'rad/s²', 'velocity', 'angaccel'), q: S('q', 'Dynamic pressure leaving the rail', 'Pa', 'pressure', 'pressure'), A: S('A', 'Frontal area', 'm²', 'size', 'area'), Cn: S('C_{N\\alpha}', 'Side force per radian', '', 'lift', 'ratio'), th: S('\\theta', 'Tilt to the airflow (5°)', 'rad', 'plain'), arm: S('\\ell', 'Balance point to pressure point', 'm', 'size', 'length'), I: S('I', 'Moment of inertia', 'kg·m²', 'mass', 'inertia') },
    live: (c) => { const l = c.analysis.masses; if (noAir(c)) return null; return { q: 0.5 * c.air.density * c.analysis.railExitVelocity ** 2, A: c.area, Cn: c.analysis.cnAlpha, th: (5 * PI) / 180, arm: c.sa.cg - c.sa.cp, I: l.reduce((s, m) => s + m.mass * (m.cg - c.sa.cg) ** 2, 0) }; },
    calc: (v) => (v.q * v.A * v.Cn * v.th * v.arm) / v.I,
    explain: (_c, r) => r > 0 ? `Knock the nose 5° sideways as it leaves the rail and air on the fins swings it back, gathering ${fmt(r, 'angaccel')}. One full wobble there would take about ${num((2 * PI) / sqrt(r / ((5 * PI) / 180)), 1)} seconds. Force times distance turns things, inertia resists.` : 'The arm is negative, so the air pushes the wrong way and a small tilt becomes a cartwheel.',
    tryThis: (c) => [{ text: 'Bigger fins push harder', control: 'fins.span', part: fins(c) }, { text: 'Leave the rail faster', control: 'motor.throat', part: motor(c) }], Diagram: D.SeeSaw,
  },
  railExit: {
    title: 'Speed leaving the rail', tex: '«v» = \\sqrt{2\\,«a»\\,«L»}', sub: '\\sqrt{2 \\times «a» \\times «L»}', result: 'v',
    symbols: { v: S('v', 'Speed at the top of the rail', 'm/s', 'velocity', 'speed'), a: S('a', 'Average acceleration on the rail', 'm/s²', 'thrust', 'accel'), L: S('L', 'Length of rail', 'm', 'size', 'length') },
    live: (c) => { const v = c.flight?.summary.railExitVelocity ?? c.analysis.railExitVelocity; return v > 0 ? { a: v ** 2 / (2 * c.launch.railLength), L: c.launch.railLength } : null; }, calc: (v) => sqrt(2 * v.a * v.L), shown: (c) => c.flight?.summary.railExitVelocity ?? c.analysis.railExitVelocity,
    explain: (c, r) => noAir(c) ? 'With no air, fins cannot steer at any speed. The rail only sets the starting direction.' : `Fins need moving air to steer, so the rail holds the rocket straight until it is quick enough. ${r < 15 ? 'This is on the slow side. Aim for 15 m/s or more.' : 'Fast enough for the fins to take over.'} The rail has to be four times longer to double the speed.`,
    tryThis: (c) => [{ text: 'More thrust', control: 'motor.diameter', part: motor(c) }, { text: 'Longer rail, on the launch site screen', control: 'launch.railLength' }], Diagram: D.RailSpeed,
  },
  terminalVelocity: {
    title: 'Landing speed under a parachute', tex: '«v» = \\sqrt{\\dfrac{2\\,«m»\\,«g»}{«rho»\\,«Cd»\\,«A»}}', sub: '\\sqrt{\\dfrac{2 \\times «m» \\times «g»}{«rho» \\times «Cd» \\times «A»}}', result: 'v',
    symbols: { v: S('v', 'Steady falling speed', 'm/s', 'velocity', 'speed'), m: S('m', 'Mass coming down', 'kg', 'mass', 'mass'), g: S('g', 'Gravity', 'm/s²', 'weight', 'accel'), rho: S('\\rho', 'Air density at the ground', 'kg/m³', 'size', 'density'), Cd: S('C_d', 'Grip of the canopy (and rocket)', '', 'drag', 'ratio'), A: S('A', 'Canopy area', 'm²', 'lift', 'area') },
    live: (c) => { const ch = c.design.recovery.main ?? c.design.recovery.drogue; const v = c.flight?.summary.landingSpeed ?? c.analysis.predicted.landingSpeed; if (!ch || noAir(c) || !(v > 0)) return null; const A = (PI / 4) * ch.diameter ** 2, m = c.analysis.stages[c.analysis.stages.length - 1].massAtBurnout, rho = c.air.density; const Cd = (2 * m * c.g) / (rho * A * v * v); const book = CHUTE_CD[ch.shape]; return { m, g: c.g, rho, Cd: Math.abs(Cd / book - 1) < 0.35 ? Cd : book, A }; },
    calc: (v) => sqrt((2 * v.m * v.g) / (v.rho * v.Cd * v.A)), shown: (c) => c.flight?.summary.landingSpeed ?? c.analysis.predicted.landingSpeed, gap: () => 'The parachute did not get the chance to do its job on this flight.',
    explain: (_c, r) => `Falling speeds up until drag equals weight, then it stays steady. ${fmt(r, 'speed')} is like stepping off a ${num(r ** 2 / (2 * G0), 1)} m wall. ${r < 7.5 ? 'Soft enough for an egg.' : r < 15 ? 'The rocket will survive with bruises. An egg will not.' : 'That will crack things.'} A canopy twice as wide halves it.`,
    tryThis: () => [{ text: 'Bigger main parachute', control: 'recovery.main', part: { kind: 'recovery' } }], Diagram: D.ChuteSpeed,
  },
  coastHeight: {
    title: 'How far it coasts', tex: '«h» = \\dfrac{«v»^{2}}{2\\,«g»}', sub: '\\dfrac{(«v»)^{2}}{2 \\times «g»}', result: 'h',
    symbols: { h: S('h', 'Coast height with no air', 'm', 'altitude', 'altitude'), v: S('v', 'Top speed', 'm/s', 'velocity', 'speed'), g: S('g', 'Gravity', 'm/s²', 'weight', 'accel') },
    live: (c) => ({ v: c.snap ? Math.max(0, c.snap.verticalSpeed) : c.now.v, g: c.g }), calc: (v) => v.v ** 2 / (2 * v.g),
    explain: (c, r) => { const real = c.flight?.summary.apogee ?? c.analysis.predicted.apogee; return c.snap ? `Speed is height you have not spent yet. From here, without air, it could still climb ${fmt(r, 'altitude')}.` : `Speed is height you have not spent yet. With no air it would coast ${fmt(r, 'altitude')} after the motor stops. ${noAir(c) ? '' : `The ${c.flight ? 'flight reached' : 'simulation says'} ${fmt(real, 'altitude')} in all. ${real < r ? 'Drag ate the difference.' : 'The climb under power makes up the rest.'}`}`; },
    tryThis: (c) => [{ text: 'Less drag, so more of it survives', control: 'body.diameter', part: body(c) }, { text: 'More speed', control: 'motor.grainCount', part: motor(c) }], Diagram: D.EnergyBars,
  },
  kineticEnergy: {
    title: 'Energy of movement', tex: '«E» = \\tfrac12\\,«m»\\,«v»^{2}', sub: '\\tfrac12 \\times «m» \\times («v»)^{2}', result: 'E',
    symbols: { E: S('E_k', 'Kinetic energy', 'J', 'velocity', 'energy'), m: S('m', 'Mass', 'kg', 'mass', 'mass'), v: S('v', 'Speed', 'm/s', 'velocity', 'speed') },
    live: (c) => ({ m: c.now.mass, v: c.now.v }), calc: (v) => 0.5 * v.m * v.v ** 2,
    explain: (c, r) => `The energy in its movement ${c.when}. ${fmt(r, 'energy')} would lift a 1,200 kg car ${num(r / (1200 * G0), r / (1200 * G0) < 10 ? 1 : 0)} m off the ground. Climbing trades it for height, and drag turns some into warm air.`,
    tryThis: (c) => [{ text: 'More impulse', control: 'motor.grainCount', part: motor(c) }], Diagram: D.EnergyBars,
  },
  potentialEnergy: {
    title: 'Energy of height', tex: '«E» = «m»\\,«g»\\,«h»', sub: '«m» \\times «g» \\times «h»', result: 'E',
    symbols: { E: S('E_p', 'Potential energy', 'J', 'altitude', 'energy'), m: S('m', 'Mass', 'kg', 'mass', 'mass'), g: S('g', 'Gravity', 'm/s²', 'weight', 'accel'), h: S('h', 'Height', 'm', 'altitude', 'altitude') },
    live: (c) => ({ m: c.snap ? c.now.mass : c.analysis.stages[c.analysis.stages.length - 1].massAtBurnout, g: c.g, h: Math.max(0, lowest(c)) }), calc: (v) => v.m * v.g * v.h,
    explain: (c, r) => `Height is stored energy. ${c.snap ? 'Right now it has' : 'At the top it has'} ${fmt(r, 'energy')} banked, and it all has to go somewhere on the way down. The parachute spends it gently, stirring the air.`,
    tryThis: () => [{ text: 'A bigger parachute spends it slower', control: 'recovery.main', part: { kind: 'recovery' } }], Diagram: D.EnergyBars,
  },
  windDrift: {
    title: 'Wind drift', tex: '«x» = «w»\\,«t» + «y»', sub: '«w» \\times «t» + («y»)', result: 'x',
    symbols: { x: S('x', 'Distance carried by the wind', 'm', 'altitude', 'altitude'), w: S('w', 'Wind speed', 'm/s', 'velocity', 'speed'), t: S('t', 'Time coming down', 's', 'time', 'time'), y: S('x_0', 'The rest: the climb, the lean of the rail, stronger wind up high', 'm', 'plain', 'altitude') },
    live: (c) => { if (noAir(c)) return null; const w = c.launch.weather.windSpeed, t = descent(c); return { w, t, y: (c.flight?.summary.drift ?? c.analysis.predicted.drift) - w * t }; }, calc: (v) => v.w * v.t + v.y, shown: (c) => c.flight?.summary.drift ?? c.analysis.predicted.drift,
    explain: (_c, r, v) => `Under a parachute the rocket moves with the air, like a leaf on a river. ${num(v.t, 0)} seconds in a ${fmt(v.w, 'speed')} breeze is ${fmt(v.w * v.t, 'altitude')}. Add what happened on the way up and it is ${fmt(r, 'altitude')} of walking. That is why the big parachute waits until the last few hundred metres.`,
    tryThis: () => [{ text: 'Open the main lower', control: 'recovery.mainAltitude', part: { kind: 'recovery' } }, { text: 'Smaller drogue', control: 'recovery.drogue', part: { kind: 'recovery' } }], Diagram: D.Drift,
  },
  gravityLoss: {
    title: 'Gravity’s toll', tex: '«dv» \\approx «g»\\,«t»', sub: '«g» \\times «t»', result: 'dv',
    symbols: { dv: S('\\Delta v_g', 'Speed lost to gravity while burning', 'm/s', 'weight', 'speed'), g: S('g', 'Gravity', 'm/s²', 'weight', 'accel'), t: S('t_b', 'Burn time', 's', 'time', 'time') },
    live: (c) => ({ g: c.g, t: c.flight?.summary.burnTime ?? c.analysis.stages.reduce((s, x) => s + x.motor.burnTime, 0) }), calc: (v) => v.g * v.t, shown: (c) => c.flight?.summary.gravityLoss ?? null, gap: () => 'The flight figure adds it up moment by moment, and counts less when the rocket leans over.',
    explain: (c, r) => `Every second spent burning, gravity takes back ${num(c.g, 1)} m/s. Your burn pays ${fmt(r, 'speed')} out of ${fmt(c.analysis.totalDeltaV, 'speed')}. Burning quicker costs less gravity but more drag. Good rockets balance the two.`,
    tryThis: (c) => [{ text: 'Shorter, harder burn', control: 'motor.coreDiameter', part: motor(c) }], Diagram: D.VelocityBudget,
  },
  pid: {
    title: 'Steering with feedback (PID)', tex: '«u» = «kp»\\,«e» + «ki»\\!\\int\\! e\\,dt + «kd»\\,\\dfrac{de}{dt}', sub: '«kp» \\times «e» + «ki» \\times «s» + «kd» \\times «r»', result: 'u',
    symbols: { u: S('u', 'Nozzle angle asked for', '°', 'thrust'), kp: S('K_p', 'React to how far off it is', '', 'velocity', 'ratio'), e: S('e', 'Tilt error, for example', '°', 'drag'), ki: S('K_i', 'React to error that lingers', '', 'lift', 'ratio'), s: S('\\int\\!e', 'Error added up over a second', '°·s', 'lift'), kd: S('K_d', 'React to how fast it changes', '', 'weight', 'ratio'), r: S('\\dot e', 'How fast the tilt is changing', '°/s', 'weight') },
    live: (c) => { const k = c.design.control; return { kp: k.kp, e: 5, ki: k.ki, s: 2.5, kd: k.kd, r: -4 }; }, calc: (v) => v.kp * v.e + v.ki * v.s + v.kd * v.r,
    explain: (c, r) => `How you balance a broom on your hand. P moves towards the lean, D stops you overshooting, I fixes a stubborn lean. For a 5° tilt that is already closing, it asks for ${num(r, 1)}° of nozzle. ${c.design.control.type === 'none' ? 'Your rocket steers with fins alone, so this is switched off.' : `The nozzle can only swing ${fmt(c.design.control.maxAngle, 'angle')}.`}`,
    tryThis: () => [{ text: 'More P: quicker, twitchier', control: 'control.kp', part: { kind: 'control' } }, { text: 'More D: calmer', control: 'control.kd', part: { kind: 'control' } }], Diagram: D.PidResponse,
  },
  moonFall: {
    title: 'Falling with no air', tex: '«t» = \\sqrt{\\dfrac{2\\,«h»}{«g»}}', sub: '\\sqrt{\\dfrac{2 \\times «h»}{«g»}}', result: 't',
    symbols: { t: S('t', 'Time to fall', 's', 'time', 'time'), h: S('h', 'Drop height', 'm', 'altitude', 'altitude'), g: S('g', 'Gravity', 'm/s²', 'weight', 'accel') },
    live: (c) => ({ h: 10, g: isMoon(c) ? c.g : 1.62 }), calc: (v) => sqrt((2 * v.h) / v.g),
    explain: (_c, r) => `Drop a hammer and a feather from 10 m on the Moon and they land together, ${num(r, 1)} seconds later. Mass is not in the formula. On Earth the hammer takes ${num(sqrt(20 / G0), 1)} seconds and the feather rather longer, but only because of air.`,
    tryThis: () => [{ text: 'Take the same rocket to Tranquil Base' }], Diagram: D.FallRace,
  },
  escapeVelocity: {
    title: 'Escape velocity', tex: '«v» = \\sqrt{2\\,«g»\\,«R»}', sub: '\\sqrt{2 \\times «g» \\times «R»}', result: 'v',
    symbols: { v: S('v_{esc}', 'Speed to never come back', 'm/s', 'velocity', 'speed'), g: S('g', 'Gravity at the pad', 'm/s²', 'weight', 'accel'), R: S('R', 'Distance to the centre', 'm', 'size', 'altitude') },
    live: (c) => ({ g: c.g, R: c.site.radius + c.site.elevation }), calc: (v) => sqrt(2 * v.g * v.R),
    explain: (c, r) => `Gravity fades with distance, so there is a speed at which it never quite wins. Here it is ${fmt(r, 'speed')}. Your rocket has ${fmt(c.analysis.totalDeltaV, 'speed')} to spend, ${c.analysis.totalDeltaV > r ? 'so it really could leave for good.' : `${num((c.analysis.totalDeltaV / r) * 100, 0)}% of the way there.`} Earth asks for 11,190 m/s, the Moon only 2,380.`,
    tryThis: () => [{ text: 'Add a stage and try the Moon' }], Diagram: D.EscapeBars,
  },
  gLoad: {
    title: 'G-force on board', tex: '«n» = \\dfrac{«F» - «D»}{«m»\\,«g0»}', sub: '\\dfrac{«F» - «D»}{«m» \\times «g0»}', result: 'n',
    symbols: { n: S('n', 'What an accelerometer reads', 'g', 'velocity', 'gload'), F: S('F', 'Thrust', 'N', 'thrust', 'force'), D: S('D', 'Drag', 'N', 'drag', 'force'), m: S('m', 'Mass', 'kg', 'mass', 'mass'), g0: S('g_0', 'One g', 'm/s²', 'weight', 'accel') },
    live: (c) => (c.snap ? { F: c.now.thrust, D: c.now.drag, m: c.now.mass, g0: G0 } : { F: c.motor.peakThrust * c.st.cluster, D: 0, m: c.sa.massAtIgnition, g0: G0 }), calc: (v) => (v.F - v.D) / (v.m * v.g0), shown: (c) => (c.snap ? c.snap.gLoad : null), gap: () => 'On the ground the pad or the parachute is pushing too, and the sensor feels that.',
    explain: (c, r) => `Scales feel pushes, not gravity. ${c.snap ? '' : 'At full thrust near the pad, '}${Math.abs(r) < 0.15 ? 'Coasting feels like floating, even while climbing.' : `everything on board feels ${num(Math.abs(r), 1)} times its Earth weight.`} Even a well packed egg gives up at about 35.`,
    tryThis: (c) => [{ text: 'Softer push with a wider throat', control: 'motor.throat', part: motor(c) }], Diagram: D.ForceArrows,
  },
};
