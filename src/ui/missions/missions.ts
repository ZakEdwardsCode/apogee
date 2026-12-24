/** Mission definitions and scoring. No React and no storage in here, so it can be tested on its own. */
import { PROPELLANTS } from '@/core/defaults';
import { SITES } from '@/core/sites';
import type { FlightRecord, LaunchConfig, RocketDesign, SiteId } from '@/core/types';
import type { EquationId } from '@/learn/ids';

/** Flights as history needs them: list rows without telemetry will do. */
export type PastFlight = Omit<FlightRecord, 'telemetry'>;
export interface Outcome { met: boolean; /** what actually happened, ready to print, SI */ actual: string }
export interface Goal { /** a height to show progress towards while flying */ height?: number; text: string; test: (f: FlightRecord, history: readonly PastFlight[]) => Outcome }
export interface Constraint { text: string; ok: (d: RocketDesign, l: LaunchConfig) => boolean }
export interface Mission {
  id: string; title: string; chapter: string;
  site?: SiteId; /** weather this mission sets up */ wind?: number;
  brief: string; teaches: EquationId; /** one line that points at the mechanic without giving the answer away */ hint: string;
  constraints: Constraint[];
  /** the first is the mission itself; the other two only count once it is met */
  stars: [Goal, Goal, Goal];
}

/* ---------- things worth measuring ---------- */
const int = (v: number): string => Math.round(v).toLocaleString('en-GB');
export const metres = (v: number): string => (v >= 10_000 ? `${(v / 1000).toLocaleString('en-GB', { maximumFractionDigits: 1 })} km` : `${int(v)} m`);
export const ms = (v: number): string => `${v.toFixed(1)} m/s`;
export const happened = (f: PastFlight, t: string): boolean => f.events.some((e) => e.type === t);
export const intact = (f: PastFlight): boolean => !['shredded', 'motorBurst', 'padFailure'].includes(f.summary.outcome);
const home = (f: PastFlight): boolean => f.summary.outcome === 'landed';

export function propellantMass(d: RocketDesign): number {
  return d.stages.reduce((sum, s) => {
    const m = s.motor, bore = m.grain === 'endburner' ? 0 : Math.min(m.coreDiameter, m.diameter);
    return sum + (Math.PI / 4) * (m.diameter ** 2 - bore ** 2) * m.grainLength * m.grainCount * PROPELLANTS[m.propellant].density * s.cluster;
  }, 0);
}
/** Largest angle of attack in degrees between leaving the rail and running out of puff near the top. */
export function worstWobble(f: FlightRecord): number {
  const rail = f.events.find((e) => e.type === 'railExit')?.t ?? 0, tl = f.telemetry;
  let worst = 0;
  for (let i = 0; i < tl.t.length; i++) {
    if (tl.t[i]! < rail + 0.1 || tl.t[i]! > f.summary.timeToApogee || tl.speed[i]! < 0.25 * f.summary.maxSpeed) continue;
    worst = Math.max(worst, Math.abs(tl.aoa[i]!));
  }
  return (worst * 180) / Math.PI;
}
/** the design as physics sees it: name, paint and dates do not count */
export function physicsKey(d: RocketDesign): string {
  return JSON.stringify(d, (k, v: unknown) => (['id', 'name', 'createdAt', 'updatedAt', 'finish', 'colour', 'colourA', 'colourB'].includes(k) ? undefined : v));
}

/* ---------- goal builders ---------- */
export const apogee = (m: number): Goal => ({ height: m, text: `Climb past ${metres(m)}`, test: (f) => ({ met: f.summary.apogee >= m, actual: metres(f.summary.apogee) }) });
export const softer = (v: number, text = `Land slower than ${v} m/s`): Goal => ({ text, test: (f) => ({ met: f.summary.landingSpeed <= v && ['landed', 'hardLanding'].includes(f.summary.outcome), actual: f.summary.landingSpeed > 0 ? ms(f.summary.landingSpeed) : 'did not land' }) });
export const within = (m: number): Goal => ({ text: `Land within ${m} m of the pad`, test: (f) => ({ met: f.summary.drift <= m && ['landed', 'hardLanding'].includes(f.summary.outcome), actual: `${int(f.summary.drift)} m away` }) });
export const recovered: Goal = { text: 'Bring it home under a parachute', test: (f) => ({ met: home(f), actual: home(f) ? 'home safe' : 'not this time' }) };
export const mach = (m: number): Goal => ({ text: m === 1 ? 'Break Mach 1' : `Reach Mach ${m}`, test: (f) => ({ met: f.summary.maxMach >= m, actual: `Mach ${f.summary.maxMach.toFixed(2)}` }) });
export const fuel = (kg: number): Goal => ({ text: `Burn no more than ${int(kg * 1000)} g of propellant`, test: (f) => { const m = propellantMass(f.design); return { met: m <= kg * 1.0001, actual: `${int(m * 1000)} g` }; } });
export const at = (site: SiteId): Constraint => ({ text: `Fly from ${SITES[site].name}`, ok: (_, l) => l.site === site });
export const windy = (v: number): Constraint => ({ text: `Wind of ${v} m/s or more`, ok: (_, l) => l.weather.windSpeed >= v - 1e-6 });
export const stages = (n: number): Constraint => ({ text: `At least ${n} stages`, ok: (d) => d.stages.length >= n });

export const MISSIONS: Mission[] = [
  {
    id: 'first-light', title: 'First light', chapter: 'First flights', site: 'coast', wind: 3,
    brief: 'Marmalade is built and ready. Carry it to the pad, light it and see what happens.',
    teaches: 'thrust', hint: 'Hot gas goes down, rocket goes up. That is the whole trick.', constraints: [],
    stars: [
      { text: 'Get off the launch rail', test: (f) => ({ met: happened(f, 'railExit') && f.summary.apogee > 10, actual: happened(f, 'railExit') ? `${ms(f.summary.railExitVelocity)} at the top of the rail` : 'still on the rail' }) },
      apogee(200), recovered,
    ],
  },
  {
    id: 'half-kilometre', title: 'Half a kilometre', chapter: 'First flights', site: 'coast',
    brief: 'Reach 500 m, then try to stop just above it. Hitting a height on purpose is harder than going high.',
    teaches: 'coastHeight', hint: 'Speed at burnout decides the height. Twice the speed is nearly four times the climb.', constraints: [at('coast')],
    stars: [apogee(500), recovered, { text: 'Stop between 500 and 600 m', test: (f) => ({ met: f.summary.apogee >= 500 && f.summary.apogee <= 600, actual: metres(f.summary.apogee) }) }],
  },
  {
    id: 'push-harder', title: 'Push harder than you weigh', chapter: 'First flights',
    brief: 'Propellant is rationed. Make a light rocket leave the rail quickly on a small motor.',
    teaches: 'twr', hint: 'Thrust divided by weight is what counts. You can win by losing weight.', constraints: [{ text: 'No more than 400 g of propellant', ok: (d) => propellantMass(d) <= 0.40004 }],
    stars: [
      { text: 'Leave the rail faster than 18 m/s', test: (f) => ({ met: f.summary.railExitVelocity >= 18, actual: ms(f.summary.railExitVelocity) }) },
      apogee(400), fuel(0.25),
    ],
  },
  {
    id: 'home-by-tea', title: 'Home by tea', chapter: 'First flights', site: 'coast', wind: 5,
    brief: 'A steady breeze is blowing out to sea. Land close enough to fetch your rocket without a boat.',
    teaches: 'windDrift', hint: 'Drift is wind speed times minutes in the air. Lean into the wind, or fall faster for longer.', constraints: [windy(5)],
    stars: [within(80), { text: 'Do it from above 300 m', test: (f) => ({ met: f.summary.apogee >= 300, actual: metres(f.summary.apogee) }) }, within(30)],
  },
  {
    id: 'egg-run', title: 'Egg run', chapter: 'First flights',
    brief: 'There is a raw egg in the nose. It does not care how high you go, only how hard you shove it.',
    teaches: 'gLoad', hint: 'A gentler, longer burn gives the same speed with less squash.', constraints: [{ text: 'Carry the egg', ok: (d) => d.payload.type === 'egg' }],
    stars: [
      { text: 'Land with the egg whole', test: (f) => ({ met: f.summary.payloadSurvived && ['landed', 'hardLanding'].includes(f.summary.outcome), actual: f.summary.payloadSurvived ? 'whole' : 'scrambled' }) },
      { text: 'Never exceed 15 g', test: (f) => ({ met: f.summary.maxGLoad <= 15, actual: `${f.summary.maxGLoad.toFixed(1)} g` }) }, apogee(500),
    ],
  },
  {
    id: 'straight-and-steady', title: 'Straight and steady', chapter: 'Speed and shape',
    brief: 'Someone has handed you tiny fins and a rocket that wants to swap ends. Tame it.',
    teaches: 'stability', hint: 'Balance point ahead of pressure point. If you cannot move the pressure back, move the weight forward.',
    constraints: [{ text: 'No fin longer than 60 mm from the body', ok: (d) => d.stages.every((s) => !s.fins || s.fins.span <= 0.06001) }, { text: 'No gimballed nozzle', ok: (d) => d.control.type === 'none' }],
    stars: [
      { text: 'Reach 300 m without coming apart', test: (f) => ({ met: f.summary.apogee >= 300 && intact(f), actual: intact(f) ? metres(f.summary.apogee) : 'came apart' }) },
      { text: 'Wobble less than 10° on the way up', test: (f) => { const w = worstWobble(f); return { met: happened(f, 'railExit') && w < 10, actual: `${w.toFixed(1)}°` }; } }, recovered,
    ],
  },
  {
    id: 'slippery', title: 'Slippery customer', chapter: 'Speed and shape', site: 'coast',
    brief: 'The air at Pelican Key is thick as soup. Shape a rocket that hardly notices.',
    teaches: 'drag', hint: 'Drag grows with speed squared and with the area you push through the air. Look at the nose, the tail and the fin edges.', constraints: [at('coast'), { text: 'No more than 400 g of propellant', ok: (d) => propellantMass(d) <= 0.40004 }],
    stars: [apogee(1400), {
      text: 'Lose under 10% of your speed budget to drag', test: (f) => { const k = f.summary.dragLoss / Math.max(1, f.summary.idealDeltaV); return { met: k < 0.1, actual: `${(k * 100).toFixed(1)}% lost` }; },
    }, apogee(1500)],
  },
  {
    id: 'sound-barrier', title: 'The sound barrier', chapter: 'Speed and shape',
    brief: 'Go faster than your own noise. Drag roughly doubles on the way through, so bring plenty of push.',
    teaches: 'mach', hint: 'More propellant, less frontal area. And check those fins for flutter.', constraints: [],
    stars: [mach(1), { text: 'Stay in one piece', test: (f) => ({ met: intact(f), actual: intact(f) ? 'in one piece' : 'came apart' }) }, mach(1.5)],
  },
  {
    id: 'quiet-climb', title: 'Quiet climb', chapter: 'Speed and shape',
    brief: 'The neighbours have complained about sonic booms. Get past 1,500 m without ever going supersonic.',
    teaches: 'dynamicPressure', hint: 'Going fast low down is expensive. Spread the push over a longer burn.', constraints: [],
    stars: [
      { text: 'Pass 1,500 m below Mach 1', test: (f) => ({ met: f.summary.apogee >= 1500 && f.summary.maxMach < 1, actual: `${metres(f.summary.apogee)}, Mach ${f.summary.maxMach.toFixed(2)}` }) },
      recovered, { text: 'Keep below Mach 0.75', test: (f) => ({ met: f.summary.maxMach < 0.75, actual: `Mach ${f.summary.maxMach.toFixed(2)}` }) },
    ],
  },
  {
    id: 'soft-touch', title: 'Soft touch', chapter: 'Harder ground', site: 'desert',
    brief: 'Copper Flats has thin, hot air that parachutes find hard to grab. Set down gently anyway.',
    teaches: 'terminalVelocity', hint: 'A falling rocket stops speeding up when drag equals weight. A bigger canopy slows you sooner, but gives the wind longer to carry you off.', constraints: [at('desert')],
    stars: [softer(3), { text: 'Do it from above 800 m', test: (f) => ({ met: f.summary.apogee >= 800, actual: metres(f.summary.apogee) }) }, within(200)],
  },
  {
    id: 'thin-air', title: 'Same rocket, thinner air', chapter: 'Harder ground', site: 'alpine',
    brief: 'Fly a rocket at Pelican Key, then carry the very same one up to Edelhorn. Compare.',
    teaches: 'density', hint: 'Change nothing but the place. Repainting is allowed.', constraints: [at('alpine')],
    stars: [
      { text: 'Beat that rocket’s own height at Pelican Key', test: (f, h) => vsCoast(f, h, 1) },
      { text: 'Beat it by 10%', test: (f, h) => vsCoast(f, h, 1.1) }, recovered,
    ],
  },
  {
    id: 'mountain-wind', title: 'Into the teeth of it', chapter: 'Harder ground', site: 'alpine', wind: 9,
    brief: 'The meadow at Edelhorn is blowing a gale. Rockets turn to face the wind, so plan for it.',
    teaches: 'railExit', hint: 'The faster you leave the rail, the less the wind can turn you.', constraints: [at('alpine'), windy(9)],
    stars: [apogee(500), { text: 'Wobble less than 12° on the way up', test: (f) => { const w = worstWobble(f); return { met: w < 12, actual: `${w.toFixed(1)}°` }; } }, within(250)],
  },
  {
    id: 'balancing-act', title: 'Balancing act', chapter: 'Harder ground',
    brief: 'No fins at all. Steer with the nozzle, like balancing a broom on your palm.',
    teaches: 'pid', hint: 'Too little correction and it falls over. Too much and it shakes itself silly.',
    constraints: [{ text: 'No fins', ok: (d) => d.stages.every((s) => !s.fins) }, { text: 'Gimballed nozzle fitted', ok: (d) => d.control.type === 'tvc' }],
    stars: [apogee(300), { text: 'Stay within 10° while the motor burns', test: (f) => { const w = burnWobble(f); return { met: w < 10, actual: `${w.toFixed(1)}°` }; } }, recovered],
  },
  {
    id: 'drop-the-dead-weight', title: 'Drop the dead weight', chapter: 'Space', site: 'desert',
    brief: 'An empty motor is just luggage. Throw it away halfway and let a second stage finish the job.',
    teaches: 'tsiolkovsky', hint: 'What matters is full mass over empty mass. Staging lets you reset the sum.', constraints: [stages(2)],
    stars: [{ text: 'Reach 10 km with two stages', test: (f) => ({ met: f.summary.apogee >= 10_000 && happened(f, 'stageIgnition'), actual: metres(f.summary.apogee) }) }, recovered, apogee(25_000)],
  },
  {
    id: 'moon-hop', title: 'Moon hop', chapter: 'Space', site: 'moon',
    brief: 'No air, and a sixth of the pull. The rocket that managed a kilometre at home is about to surprise you.',
    teaches: 'moonFall', hint: 'With no drag, all your speed turns into height. Fins do nothing here, so only a gimballed nozzle can steer.', constraints: [at('moon')],
    stars: [apogee(10_000), apogee(100_000), { text: 'Stay up for twenty minutes', test: (f) => ({ met: f.summary.flightTime >= 1200, actual: `${Math.floor(f.summary.flightTime / 60)} min ${Math.round(f.summary.flightTime % 60)} s` }) }],
  },
  {
    id: 'mars-post', title: 'Mars post', chapter: 'Space', site: 'mars',
    brief: 'Deliver a parcel to Ares Vallis. The air is a hundredth of ours, so bring a very large parachute.',
    teaches: 'terminalVelocity', hint: 'Landing speed goes with the square root of weight over canopy area and air density.', constraints: [at('mars'), { text: 'Carry something', ok: (d) => d.payload.type !== 'none' }],
    stars: [softer(15), { text: 'Do it from above 2 km', test: (f) => ({ met: f.summary.apogee >= 2000, actual: metres(f.summary.apogee) }) }, softer(9)],
  },
  {
    id: 'edge-of-space', title: 'Edge of space', chapter: 'Space',
    brief: 'The Kármán line is 100 km up. The sky goes black, the drag goes away, and you may call yourself a space agency.',
    teaches: 'gravityLoss', hint: 'Every second spent climbing slowly costs you 9.8 m/s. Get going, but not where the air is thickest.',
    constraints: [{ text: 'Launch from Earth', ok: (_, l) => SITES[l.site].body === 'earth' }],
    stars: [{ text: 'Cross 100 km', test: (f) => ({ met: f.summary.apogee >= 100_000, actual: metres(f.summary.apogee) }) }, recovered, apogee(150_000)],
  },
  {
    id: 'never-come-back', title: 'Never come back', chapter: 'Space', site: 'moon',
    brief: 'Leave the Moon so fast that it can never pull you down again.',
    teaches: 'escapeVelocity', hint: 'You need about 2.4 km/s. Three stages is not cheating.', constraints: [at('moon')],
    stars: [{ text: 'Reach escape velocity', test: (f) => ({ met: f.summary.outcome === 'escaped', actual: `${int(f.summary.maxSpeed)} m/s` }) },
      { text: 'Top 2,600 m/s', test: (f) => ({ met: f.summary.maxSpeed >= 2600, actual: `${int(f.summary.maxSpeed)} m/s` }) },
      { text: 'Do it with two stages or fewer', test: (f) => ({ met: f.design.stages.length <= 2, actual: `${f.design.stages.length} ${f.design.stages.length === 1 ? 'stage' : 'stages'}` }) }],
  },
];

function burnWobble(f: FlightRecord): number {
  const rail = f.events.find((e) => e.type === 'railExit')?.t ?? 0, tl = f.telemetry; let w = 0;
  for (let i = 0; i < tl.t.length; i++) if (tl.t[i]! > rail + 0.1 && tl.t[i]! < f.summary.burnTime) w = Math.max(w, Math.abs(tl.aoa[i]!));
  return (w * 180) / Math.PI;
}
function vsCoast(f: FlightRecord, history: readonly PastFlight[], factor: number): Outcome {
  const key = physicsKey(f.design);
  const best = Math.max(0, ...history.filter((h) => h.id !== f.id && h.launch.site === 'coast' && physicsKey(h.design) === key).map((h) => h.summary.apogee));
  if (!best) return { met: false, actual: 'fly this same rocket at Pelican Key first' };
  return { met: f.summary.apogee > best * factor, actual: `${metres(f.summary.apogee)} against ${metres(best)}` };
}

export interface MissionResult {
  mission: Mission; stars: 0 | 1 | 2 | 3;
  goals: { text: string; met: boolean; actual: string }[];
  /** rules that were broken: no stars until these are fixed */
  broken: string[];
}
let extra: (id: string) => Mission | null = () => null;
/** the career adds its own jobs here, scored exactly like the sandbox missions */
export function addMissionSource(f: (id: string) => Mission | null): void { extra = f; }
export const missionById = (id: string | null | undefined): Mission | null => (id ? MISSIONS.find((m) => m.id === id) ?? extra(id) : null);

export function evaluateMission(id: string, flight: FlightRecord, history: readonly PastFlight[] = []): MissionResult | null {
  const mission = missionById(id);
  return mission && evaluate(mission, flight, history);
}
export function evaluate(mission: Mission, flight: FlightRecord, history: readonly PastFlight[] = []): MissionResult {
  const broken = mission.constraints.filter((c) => !c.ok(flight.design, flight.launch)).map((c) => c.text);
  const raw = mission.stars.map((g) => ({ text: g.text, ...g.test(flight, history) }));
  const counts = !broken.length && raw[0]!.met;
  const goals = raw.map((g, i) => ({ ...g, met: g.met && (i === 0 ? !broken.length : counts) }));
  return { mission, goals, broken, stars: goals.filter((g) => g.met).length as 0 | 1 | 2 | 3 };
}
