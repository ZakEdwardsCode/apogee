/** Turns a flight into a headline and a few plain sentences that say why it went the way it did. */
import { SITES } from '@/core/sites';
import type { FlightOutcome, FlightRecord } from '@/core/types';
import type { EquationId } from '@/learn/ids';
import { compass, fmt } from '@/ui/kit/format';
import { worstWobble } from '@/ui/missions/missions';

export interface Sentence { text: string; /** equation that explains this sentence */ eq?: EquationId; tone?: 'good' | 'bad' | 'tip' }
export interface Story { headline: string; sentences: Sentence[] }

export const OUTCOMES: Record<FlightOutcome, { label: string; tone: 'good' | 'warn' | 'bad' }> = {
  landed: { label: 'Landed safely', tone: 'good' }, hardLanding: { label: 'Hard landing', tone: 'warn' }, crashed: { label: 'Crashed', tone: 'bad' },
  shredded: { label: 'Broke up', tone: 'bad' }, motorBurst: { label: 'Motor burst', tone: 'bad' }, padFailure: { label: 'Never left', tone: 'bad' }, escaped: { label: 'Gone for good', tone: 'good' },
};

export interface Budget { ideal: number; speed: number; gravity: number; drag: number }
/** ideal = speed gained + gravity loss + drag loss, forced to add up even if the integration drifted a little */
export function velocityBudget(f: FlightRecord): Budget {
  const s = f.summary, ok = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0), gravity = ok(s.gravityLoss), drag = ok(s.dragLoss), ideal = Math.max(ok(s.idealDeltaV), gravity + drag, 0.001);
  return { ideal, gravity, drag, speed: ideal - gravity - drag };
}
const m = (v: number): string => fmt(v, 'altitude');
const sp = (v: number): string => fmt(v, 'speed', { dp: v < 20 ? 1 : 0 });

function headline(f: FlightRecord): string {
  const s = f.summary, h = m(s.apogee);
  switch (s.outcome) {
    case 'landed': return s.apogee >= 100_000 && SITES[f.launch.site].body === 'earth' ? `To space and back: ${h}` : s.maxMach >= 1 ? `Supersonic, ${h} up, and home again` : `Up ${h} and home in one piece`;
    case 'hardLanding': return `${h} up, and a bump at the end`;
    case 'crashed': return f.launch.site === 'moon' ? `${h} above the Moon, then straight down` : `${h} up, then a hole in the ground`;
    case 'shredded': return `It came apart at ${sp(lastSpeed(f))}`;
    case 'motorBurst': return 'The motor burst';
    case 'padFailure': return 'It never left the rail';
    case 'escaped': return 'It is never coming back';
  }
}
const lastSpeed = (f: FlightRecord): number => f.events.find((e) => e.type === 'breakup' || e.type === 'flutter')?.speed ?? f.summary.maxSpeed;

export function tellStory(f: FlightRecord, predictedApogee?: number | null): Story {
  const s = f.summary, d = f.design, site = SITES[f.launch.site], b = velocityBudget(f), out: Sentence[] = [];
  const add = (text: string, eq?: EquationId, tone?: Sentence['tone']): void => { out.push({ text, eq, tone }); };
  const has = (t: string): boolean => f.events.some((e) => e.type === t);
  const top = d.stages[d.stages.length - 1]!, twr = f.telemetry.mass[0] ? Math.max(0, ...f.telemetry.thrust.slice(0, Math.max(5, Math.round(f.telemetry.hz / 2)))) / (f.telemetry.mass[0] * site.g0) : 0;

  const motors = d.stages.length > 1 || d.stages[0]!.cluster > 1 ? 'the motors' : 'the motor';

  // 1. what ended the flight
  if (s.outcome === 'padFailure') {
    add(twr > 0 && twr < 1.1 ? `The motor pushed with only ${twr.toFixed(1)} times the rocket’s weight, so gravity won.` : 'The rocket did not reach a safe speed before the top of the rail.', 'twr', 'bad');
    add('Make it lighter, or give the motor more burning surface: a longer grain stack does it.', 'thrust', 'tip');
    return { headline: headline(f), sentences: out };
  }
  if (s.outcome === 'motorBurst') {
    add(`Pressure inside the casing passed what the wall could hold, ${s.flightTime.toFixed(1)} s after ignition.`, 'hoopStress', 'bad');
    add('Pressure climbs when a lot of propellant burns behind a small throat. Open the throat, or use fewer grains.', 'chamberPressure', 'tip');
    add('A thicker or stronger casing also works, but you will be carrying it.', 'hoopStress');
    return { headline: headline(f), sentences: out };
  }
  if (s.outcome === 'shredded') {
    add(has('flutter') ? `At ${sp(lastSpeed(f))} the fins began to flap like a flag, and tore off.` : `Air was pushing at ${fmt(s.maxQ, 'pressure')} when the airframe gave way.`, has('flutter') ? 'flutter' : 'dynamicPressure', 'bad');
    add(has('flutter') ? 'Thicker, shorter or stiffer fins can take more speed. Doubling the thickness nearly triples the limit.' : 'A stronger body, or a gentler motor that saves its speed for thinner air, would have survived.', has('flutter') ? 'flutter' : 'dynamicPressure', 'tip');
  } else if (s.outcome === 'escaped') {
    add(`At ${sp(s.maxSpeed)} it was moving faster than the Moon can ever pull back.`, 'escapeVelocity', 'good');
  } else if (s.outcome === 'crashed') {
    if (!site.atmosphere) add(`There is no air here for a parachute to catch, so it fell back as fast as it left and hit at ${sp(s.landingSpeed)}.`, 'moonFall', 'bad');
    else if (!d.recovery.main && !d.recovery.drogue) add(`It carried no parachute, so it hit the ground at ${sp(s.landingSpeed)}.`, 'terminalVelocity', 'bad');
    else if ((has('main') || has('drogue')) && !has('chuteFail')) {
      const c = d.recovery.main ?? d.recovery.drogue!;
      add(`The parachute opened, but ${site.id === 'mars' ? 'the air here is so thin that' : ''} it still hit the ground at ${sp(s.landingSpeed)}.`.replace('  ', ' '), 'terminalVelocity', 'bad');
      add(`A canopy ${fmt(c.diameter * (s.landingSpeed / 9), 'length')} across would bring that down to 9 m/s.`, 'terminalVelocity', 'tip');
    } else add(`${has('chuteFail') ? 'The parachute failed' : 'The parachute did not open in time'}, and it hit the ground at ${sp(s.landingSpeed)}.`, 'terminalVelocity', 'bad');
  }

  // 2. where the speed went
  if (b.ideal > 5 && s.outcome !== 'shredded') {
    const worst = b.drag > b.gravity ? 'drag' : 'gravity', share = Math.max(b.drag, b.gravity) / b.ideal;
    add(site.atmosphere ? `You lost ${sp(b.gravity)} to gravity and ${sp(b.drag)} to drag, out of the ${sp(b.ideal)} ${motors} had to give.` : `You lost ${sp(b.gravity)} to gravity and nothing at all to drag, out of the ${sp(b.ideal)} ${motors} had to give.`, 'gravityLoss');
    if (share > 0.12) {
      if (worst === 'drag') {
        const fins = d.stages.find((x) => x.fins && (x.fins.section === 'square' || x.fins.section === 'rounded'));
        const slim = d.nose.length / top.body.diameter;
        add(d.nose.shape === 'conical' && s.maxMach < 0.9 ? 'A rounder nose would claw some back: a cone is a poor shape below the speed of sound.' : slim < 3 ? 'A longer nose would claw some back.'
          : fins ? 'Sharper fin edges would claw some back: try an aerofoil section.' : !d.stages[0]!.boatTail ? 'A tapered tail would claw some back, because much of the drag is suction behind that flat base.' : 'A slimmer body would claw some back: drag goes with the area you push through the air.', 'dragCoefficient', 'tip');
      } else add('A harder push gets the climb over sooner, which leaves gravity less time to take its cut.', 'gravityLoss', 'tip');
    }
  }

  // 3. how it flew
  if (!site.atmosphere && d.control.type === 'none' && s.apogee > 100 && s.drift > s.apogee * 0.5) add('It wandered off sideways, because fins have nothing to push against here. A gimballed nozzle can hold it upright.', 'angularAcceleration', 'tip');
  if (site.atmosphere && s.apogee > 20 && s.outcome !== 'shredded') {
    const w = worstWobble(f);
    if (w > 60) { add('It tumbled end over end, which wasted most of the push.', 'stability', 'bad'); add('The middle of the drag was ahead of the middle of the weight. Bigger fins or a heavier nose put them the right way round.', 'stability', 'tip'); }
  }
  if (s.maxMach >= 1 && s.outcome !== 'shredded') add(`It went through the sound barrier and touched Mach ${s.maxMach.toFixed(2)}.`, 'mach', 'good');
  else if (s.railExitVelocity > 0 && s.railExitVelocity < 15 && site.atmosphere) add(`It left the rail at only ${sp(s.railExitVelocity)}, too slow for the fins to bite, so the wind could push it about.`, 'railExit', 'bad');

  // 4. coming home
  if (s.outcome === 'landed' || s.outcome === 'hardLanding') {
    const main = d.recovery.main;
    if (s.outcome === 'hardLanding' && main) add(`It came down at ${sp(s.landingSpeed)}. A parachute ${fmt(main.diameter * (s.landingSpeed / 5), 'length')} across would make that 5 m/s.`, 'terminalVelocity', 'tip');
    else if (s.outcome === 'hardLanding') add(`It came down at ${sp(s.landingSpeed)}, faster than it likes. It needs a main parachute.`, 'terminalVelocity', 'bad');
    const down = s.flightTime - s.timeToApogee, w = f.launch.weather.windSpeed, tMain = f.events.find((e) => e.type === 'main')?.t;
    if (s.drift > 60 && w > 0.5) {
      const mainTime = tMain === undefined ? 0 : s.flightTime - tMain;
      const tip = s.drift < 400 ? `, to the ${compass(landingBearing(f))}` : mainTime > down / 2 ? '. Opening the main parachute lower would shorten the walk' : d.recovery.drogue ? '. A smaller drogue would bring it down quicker and shorten the walk' : '';
      add(`The wind had ${down < 100 ? `${Math.round(down)} seconds` : `${(down / 60).toFixed(down < 600 ? 1 : 0)} minutes`} to carry it on the way down, so it landed ${m(s.drift)} away${tip}.`, 'windDrift');
    }
    else if (s.outcome === 'landed') add(`It touched down at ${sp(s.landingSpeed)}, ${m(s.drift)} from the pad.`, 'terminalVelocity', 'good');
  }
  if (d.payload.type === 'egg' && s.outcome !== 'escaped') add(s.payloadSurvived ? `The egg took ${s.maxGLoad.toFixed(1)} g and is still an egg.` : `The egg did not enjoy ${s.maxGLoad.toFixed(1)} g.`, 'gLoad', s.payloadSurvived ? 'good' : 'bad');

  // 5. against the forecast
  if (out.length < 4 && predictedApogee && predictedApogee > 20 && s.outcome !== 'shredded') {
    const r = s.apogee / predictedApogee - 1;
    add(Math.abs(r) < 0.03 ? `The workshop said ${m(predictedApogee)}, so the sums were right.` : `That is ${Math.round(Math.abs(r) * 100)}% ${r < 0 ? 'below' : 'above'} the ${m(predictedApogee)} the workshop predicted${r < 0 ? '. Wind and wobble cost a little every time' : ''}.`, 'coastHeight');
  }
  return { headline: headline(f), sentences: out.slice(0, 5) };
}

export function landingBearing(f: FlightRecord): number { const x = f.telemetry.x.at(-1) ?? 0, z = f.telemetry.z.at(-1) ?? 0; return Math.atan2(x, -z); }

export function toCsv(f: FlightRecord): string {
  const tl = f.telemetry;
  const cols: [string, number[]][] = [
    ['time_s', tl.t], ['altitude_m', tl.altitude], ['speed_m_s', tl.speed], ['vertical_speed_m_s', tl.verticalSpeed], ['acceleration_m_s2', tl.acceleration], ['felt_g', tl.gLoad], ['mach', tl.mach],
    ['thrust_N', tl.thrust], ['drag_N', tl.drag], ['mass_kg', tl.mass], ['dynamic_pressure_Pa', tl.dynamicPressure], ['air_density_kg_m3', tl.airDensity], ['angle_of_attack_rad', tl.aoa], ['stability_cal', tl.stability], ['drag_coefficient', tl.cd],
    ['east_m', tl.x], ['up_m', tl.y], ['north_m', tl.z.map((v) => -v)],
  ];
  const lines = [cols.map((c) => c[0]).join(',')];
  for (let i = 0; i < tl.t.length; i++) lines.push(cols.map(([, a]) => +(a[i] ?? 0).toPrecision(7)).join(','));
  return lines.join('\n') + '\n';
}
