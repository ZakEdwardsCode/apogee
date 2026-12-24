/** The work: five chapters of jobs, the odd jobs that never run out, and one daily challenge. Pure data and scoring. */
import { SITES } from '@/core/sites';
import type { FlightRecord, PayloadType, SiteId } from '@/core/types';
import { addMissionSource, apogee, at, happened, intact, mach, metres, ms, propellantMass, recovered, softer, windy, within, worstWobble, type Constraint, type Goal, type Mission } from '@/ui/missions/missions';

export type Who = 'nan' | 'rex' | 'bea' | 'moss' | 'colonel' | 'sefa' | 'dr';
export const PEOPLE: Record<Who, { name: string; role: string }> = {
  nan: { name: 'Nan', role: 'Owner of the shed' }, rex: { name: 'Rex Sterling', role: 'Founder, Sterling Space' }, bea: { name: 'Bea', role: 'Cake stall and village fête' }, moss: { name: 'Moss', role: 'Birdwatcher' },
  colonel: { name: 'The Colonel', role: 'Copper Flats range' }, sefa: { name: 'Sefa', role: 'Mountain rescue' }, dr: { name: 'Dr Okoro', role: 'Lunar programme' },
};
export interface Job extends Mission { chapter: string; no: number; who: Who; pay: number; big?: boolean; site: SiteId; kind: 'story' | 'odd' | 'daily' }
export interface Chapter { no: number; name: string; site: SiteId; base: string; line: string; /** stars needed in this chapter before the big launch */ gate: number; bonus: number; rex: { height: number; prize: number; says: string } }

export const CHAPTERS: Chapter[] = [
  { no: 1, name: 'The shed', site: 'coast', base: 'Nan’s shed', line: 'Learn the basics and get your first rocket past a kilometre.', gate: 8, bonus: 250, rex: { height: 420, prize: 120, says: '420 metres was my first record too. See if you can pass it.' } },
  { no: 2, name: 'Desert range', site: 'desert', base: 'A yard with a fence', line: 'Bigger motors, more room, and the sound barrier.', gate: 7, bonus: 1500, rex: { height: 2600, prize: 700, says: 'We reached 2,600 metres here after a year of testing.' } },
  { no: 3, name: 'The mountain', site: 'alpine', base: 'A hangar of your own', line: 'Thin air and strong wind. Accuracy matters here.', gate: 7, bonus: 5000, rex: { height: 9000, prize: 3000, says: 'Nine kilometres, on two stages. Staging is worth learning.' } },
  { no: 4, name: 'The Moon', site: 'moon', base: 'A launch complex', line: 'No air, so fins and parachutes do nothing.', gate: 6, bonus: 25000, rex: { height: 60000, prize: 12000, says: '60 kilometres on our second attempt. The first one tipped over.' } },
  { no: 5, name: 'Mars', site: 'mars', base: 'Starbase', line: 'Heavy cargo and very thin air.', gate: 6, bonus: 100000, rex: { height: 30000, prize: 40000, says: '30 kilometres above Mars. I hope you beat it.' } },
];

/* ---------- goals ---------- */
const int = (v: number): string => Math.round(v).toLocaleString('en-GB');
const between = (a: number, b: number): Goal => ({ height: a, text: `Stop between ${metres(a)} and ${metres(b)}`, test: (f) => ({ met: f.summary.apogee >= a && f.summary.apogee <= b, actual: metres(f.summary.apogee) }) });
const onePiece: Goal = { text: 'Stay in one piece', test: (f) => ({ met: intact(f), actual: intact(f) ? 'in one piece' : 'came apart' }) };
const gentle = (g: number): Goal => ({ text: `Never exceed ${g} g`, test: (f) => ({ met: f.summary.maxGLoad <= g, actual: `${f.summary.maxGLoad.toFixed(1)} g` }) });
const steady = (deg: number): Goal => ({ text: `Wobble less than ${deg}° on the way up`, test: (f) => { const w = worstWobble(f); return { met: happened(f, 'railExit') && w < deg, actual: `${w.toFixed(1)}°` }; } });
const eggSafe: Goal = { text: 'Land with the egg whole', test: (f) => { const ok = f.summary.payloadSurvived && ['landed', 'hardLanding'].includes(f.summary.outcome); return { met: ok, actual: ok ? 'whole' : 'scrambled' }; } };
const under = (kg: number): Constraint => ({ text: `No more than ${int(kg * 1000)} g of propellant`, ok: (d) => propellantMass(d) <= kg * 1.0001 });
const carry = (type: PayloadType, name: string, kg: number): Constraint => ({ text: `Carry ${name}, ${kg < 1 ? `${int(kg * 1000)} g` : `${kg} kg`} or more`, ok: (d) => d.payload.type === type && d.payload.mass >= kg * 0.999 });
const upAnd = (m: number, v: number): Goal => ({ height: m, text: `Climb past ${metres(m)}, then land slower than ${v} m/s`, test: (f) => ({ met: f.summary.apogee >= m && f.summary.landingSpeed <= v && ['landed', 'hardLanding'].includes(f.summary.outcome), actual: `${metres(f.summary.apogee)}, ${f.summary.landingSpeed > 0 ? ms(f.summary.landingSpeed) : 'did not land'}` }) });
const aloft = (s: number): Goal => ({ text: `Stay up for ${Math.round(s / 60)} minutes`, test: (f) => ({ met: f.summary.flightTime >= s, actual: `${Math.floor(f.summary.flightTime / 60)} min ${Math.round(f.summary.flightTime % 60)} s` }) });

type Draft = Omit<Job, 'id' | 'no' | 'site' | 'chapter' | 'kind' | 'constraints'> & { key: string; constraints?: Constraint[] };
const story = (no: number, list: Draft[]): Job[] => list.map(({ key, constraints = [], ...j }) => ({ ...j, id: `c:${key}`, no, site: CHAPTERS[no - 1]!.site, chapter: CHAPTERS[no - 1]!.name, kind: 'story' as const, constraints: [at(CHAPTERS[no - 1]!.site), ...constraints] }));

export const JOBS: Job[] = [
  ...story(1, [
    { key: 'lawn', title: 'Off the lawn', who: 'nan', pay: 40, wind: 2, brief: 'There is a small rocket ready on the bench. Take it outside and see if it flies.', teaches: 'thrust', hint: 'The motor pushes gas down, and that pushes the rocket up.',
      stars: [{ text: 'Get off the launch rail', test: (f) => ({ met: happened(f, 'railExit') && f.summary.apogee > 8, actual: happened(f, 'railExit') ? `${ms(f.summary.railExitVelocity)} off the rail` : 'still on the rail' }) }, recovered, apogee(60)] },
    { key: 'fete', title: 'The village fête', who: 'bea', pay: 55, brief: 'We would like a rocket to open the fête. It needs to be high enough for everyone to see, but not so high that we lose it.', teaches: 'coastHeight', hint: 'Speed at burnout decides the height. A touch more fuel goes a long way.', stars: [apogee(130), recovered, between(150, 190)] },
    { key: 'gulls', title: 'Counting gulls', who: 'moss', pay: 70, brief: 'I count the gulls on the cliff every year. A camera above them would be much easier than climbing.', teaches: 'twr', hint: 'Weight up top steadies a rocket and slows it down. You will need more push.', constraints: [carry('camera', 'the camera', 0.05)], stars: [apogee(140), recovered, softer(5)] },
    { key: 'egg', title: 'The egg wager', who: 'bea', pay: 85, brief: 'I have a bet with my brother that you can fly an egg and bring it back whole.', teaches: 'gLoad', hint: 'Hard acceleration breaks the egg. A gentler, longer burn reaches the same speed with less force.', constraints: [carry('egg', 'the egg', 0.05)], stars: [eggSafe, apogee(180), gentle(15)] },
    { key: 'breeze', title: 'Not in the sea, please', who: 'nan', pay: 90, wind: 5, brief: 'It is windy today, and the last one ended up in the sea. Please land this one nearby.', teaches: 'windDrift', hint: 'Lean into the wind when you aim, and take over the parachute by hand. Open late, drift less.', constraints: [windy(5)], stars: [within(90), { height: 120, text: 'Do it from above 120 m', test: (f) => ({ met: f.summary.apogee >= 120, actual: metres(f.summary.apogee) }) }, within(40)] },
    { key: 'ration', title: 'Pocket money rocket', who: 'moss', pay: 110, brief: 'I can only afford 80 grams of propellant. How high can you go with that?', teaches: 'drag', hint: 'Slimmer, smoother, lighter. Every gram and every millimetre counts.', constraints: [under(0.08)], stars: [apogee(250), recovered, apogee(420)] },
    { key: 'kilometre', title: 'One kilometre', who: 'nan', pay: 300, big: true, brief: 'Your grandad designed a rocket to reach a kilometre from this beach, and never got to fly it. I would love to see you do it.', teaches: 'tsiolkovsky', hint: 'More propellant, a stronger casing, and a shape the air likes. Check the forecast before you go out.', stars: [apogee(1000), recovered, within(400)] },
  ]),
  ...story(2, [
    { key: 'range', title: 'Range day', who: 'colonel', pay: 450, brief: 'Before you use the range, show me you can launch safely and land close by.', teaches: 'density', hint: 'The air is thinner up here, so the same rocket goes higher and falls faster.', stars: [apogee(800), recovered, within(300)] },
    { key: 'balloon', title: 'Cheaper than a balloon', who: 'dr', pay: 650, brief: 'I need temperature and pressure readings from the ground up. A rocket gets them in seconds, where a balloon takes hours.', teaches: 'twr', hint: 'Nearly half a kilo of instruments. Bring more thrust, and a bigger parachute.', constraints: [carry('weather', 'the weather station', 0.4)], stars: [apogee(1000), recovered, softer(5)] },
    { key: 'hush', title: 'Quiet hours', who: 'colonel', pay: 800, brief: 'There are houses nearby. I need 1,200 metres without a sonic boom.', teaches: 'dynamicPressure', hint: 'Going fast low down is expensive. Spread the push over a longer burn.', stars: [{ height: 1200, text: 'Pass 1,200 m below Mach 1', test: (f) => ({ met: f.summary.apogee >= 1200 && f.summary.maxMach < 1, actual: `${metres(f.summary.apogee)}, Mach ${f.summary.maxMach.toFixed(2)}` }) }, recovered, { text: 'Keep below Mach 0.7', test: (f) => ({ met: f.summary.maxMach < 0.7, actual: `Mach ${f.summary.maxMach.toFixed(2)}` }) }] },
    { key: 'feather', title: 'Like a feather', who: 'dr', pay: 900, brief: 'The next instrument is made of glass. I need to know you can land very softly.', teaches: 'terminalVelocity', hint: 'A bigger canopy lands softer but drifts further. Open it low.', stars: [upAnd(800, 4), upAnd(800, 3), within(250)] },
    { key: 'boom', title: 'The sound barrier', who: 'colonel', pay: 2200, big: true, brief: 'The range is clear and the farms have been warned. You can go supersonic today.', teaches: 'mach', hint: 'Drag roughly doubles on the way through, so bring plenty of push. Check those fins for flutter.', stars: [mach(1), onePiece, mach(1.4)] },
  ]),
  ...story(3, [
    { key: 'gale', title: 'Strong wind test', who: 'sefa', pay: 1500, wind: 9, brief: 'Rescues happen in bad weather. Show us you can fly straight in a 9 m/s wind.', teaches: 'railExit', hint: 'The faster you leave the rail, the less the wind can turn you.', constraints: [windy(9)], stars: [apogee(500), steady(12), within(250)] },
    { key: 'beacon', title: 'Beacon on the ridge', who: 'sefa', pay: 2100, brief: 'Our radio cannot reach the next valley. Carry the beacon above the ridge so we can pick up signals.', teaches: 'density', hint: 'Up here the air is thin. The rocket goes higher, but the parachute works less well.', constraints: [carry('cubesat', 'the beacon', 1.3)], stars: [apogee(2500), recovered, softer(6)] },
    { key: 'broom', title: 'Balancing a broom', who: 'dr', pay: 2600, brief: 'Fins do nothing on the Moon. Fly one without any, steering with the nozzle.', teaches: 'pid', hint: 'Too little correction and it falls over. Too much and it shakes.', constraints: [{ text: 'No fins', ok: (d) => d.stages.every((s) => !s.fins) }, { text: 'Swivel nozzle fitted', ok: (d) => d.control.type === 'tvc' }], stars: [apogee(300), onePiece, recovered] },
    { key: 'weight', title: 'Drop the dead weight', who: 'dr', pay: 3400, brief: 'Dropping the empty motor makes the rest go much further. Show me a two-stage flight and I can put you forward for the Moon.', teaches: 'tsiolkovsky', hint: 'What matters is full mass over empty mass. Staging improves that ratio.', stars: [{ height: 5000, text: 'Reach 5 km on two stages', test: (f) => ({ met: f.summary.apogee >= 5000 && happened(f, 'stageIgnition'), actual: metres(f.summary.apogee) }) }, recovered, apogee(12_000)] },
    { key: 'line', title: 'Bullseye in a gale', who: 'sefa', pay: 9000, big: true, wind: 9, brief: 'Two climbers are stuck on the glacier and need medicine. There is one flat place to land it, and it is very windy.', teaches: 'windDrift', hint: 'Lean into it, climb hard, open late. Opening the parachute yourself helps.', constraints: [windy(9)], stars: [{ text: 'Over 600 m up, then land within 200 m', test: (f) => ({ met: f.summary.apogee >= 600 && f.summary.drift <= 200 && ['landed', 'hardLanding'].includes(f.summary.outcome), actual: `${metres(f.summary.apogee)} up, ${int(f.summary.drift)} m away` }) }, recovered, within(100)] },
  ]),
  ...story(4, [
    { key: 'hop', title: 'Moon hop', who: 'dr', pay: 9000, brief: 'Your rocket is at Tranquil Base. There is no air and a sixth of the gravity, so start with a simple hop.', teaches: 'moonFall', hint: 'With no drag, all your speed turns into height. Only a swivel nozzle can steer you here.', stars: [apogee(10_000), apogee(30_000), apogee(100_000)] },
    { key: 'relay', title: 'Far side relay', who: 'dr', pay: 14_000, brief: 'The far side of the Moon cannot see Earth. Keep a relay up long enough to pass on a message.', teaches: 'moonFall', hint: 'Time in the air comes from speed at burnout. Twice the speed, twice the time.', constraints: [carry('cubesat', 'the relay', 1.3)], stars: [aloft(600), aloft(1200), apogee(100_000)] },
    { key: 'straight', title: 'Straight as a die', who: 'sefa', pay: 16_000, brief: 'The crew need a flight that goes straight up and comes down close to the base.', teaches: 'pid', hint: 'Set the swivel to react firmly and calm the swing, or it will wander off sideways.', stars: [apogee(8000), { text: 'Come down within 2 km', test: (f) => ({ met: f.summary.apogee >= 8000 && f.summary.drift <= 2000, actual: metres(f.summary.drift) }) }, { text: 'Come down within 500 m', test: (f) => ({ met: f.summary.apogee >= 8000 && f.summary.drift <= 500, actual: metres(f.summary.drift) }) }] },
    { key: 'leave', title: 'Never come back', who: 'dr', pay: 60_000, big: true, brief: 'Reach escape velocity and leave the Moon for good. This is the last step before Mars.', teaches: 'escapeVelocity', hint: 'About 2.4 km/s. Strip everything you do not need: fins and parachutes are only weight here.', stars: [{ text: 'Reach escape velocity', test: (f) => ({ met: f.summary.outcome === 'escaped', actual: `${int(f.summary.maxSpeed)} m/s` }) }, { text: 'Top 2,500 m/s', test: (f) => ({ met: f.summary.maxSpeed >= 2500, actual: `${int(f.summary.maxSpeed)} m/s` }) }, { text: 'Do it with two stages', test: (f) => ({ met: f.design.stages.length <= 2 && f.summary.outcome === 'escaped', actual: `${f.design.stages.length} stages` }) }] },
  ]),
  ...story(5, [
    { key: 'post', title: 'Mars post', who: 'dr', pay: 40_000, brief: 'This is the first delivery. Mars has about a hundredth of our air, so you will need a very big parachute.', teaches: 'terminalVelocity', hint: 'Landing speed goes with the square root of weight over canopy area and air density.', constraints: [{ text: 'Carry something', ok: (d) => d.payload.type !== 'none' && d.payload.mass > 0.04 }], stars: [softer(15), apogee(2000), softer(9)] },
    { key: 'dust', title: 'Dust devils', who: 'sefa', pay: 55_000, wind: 12, brief: 'There is a dust storm in the valley. Fly above it and bring back the readings.', teaches: 'density', hint: 'Fast wind, thin air. It pushes less than you would expect.', constraints: [windy(12)], stars: [apogee(3000), softer(15), apogee(6000)] },
    { key: 'pan', title: 'Food for the crew', who: 'nan', pay: 50_000, brief: 'I have packed two kilos of food for the crew. Please land it gently.', teaches: 'gLoad', hint: 'Heavy cargo and a soft landing. Keep the acceleration low, as you did with the egg.', constraints: [carry('cubesat', 'the food', 2)], stars: [softer(12), gentle(12), apogee(3000)] },
    { key: 'home', title: 'The first house', who: 'nan', pay: 250_000, big: true, brief: 'This is the roof for the first house on Mars. It weighs five kilos, the heaviest thing you have carried.', teaches: 'tsiolkovsky', hint: 'The heaviest load, the thinnest air. Build the biggest canopy you can carry.', constraints: [carry('cubesat', 'the roof', 5)], stars: [upAnd(1500, 15), upAnd(1500, 10), apogee(5000)] },
  ]),
];
export const big = (no: number): Job => JOBS.find((j) => j.no === no && j.big)!;

/* ---------- work that never runs out ---------- */
const ODD: { kind: string; who: Who; title: string; brief: string }[] = [
  { kind: 'height', who: 'bea', title: 'Birthday launch', brief: 'A customer wants a rocket launch for a birthday.' }, { kind: 'exact', who: 'moss', title: 'Match the kite', brief: 'I need a rocket at one exact height for a photograph.' },
  { kind: 'close', who: 'nan', title: 'Land it close', brief: 'Fly it and land it near the pad.' }, { kind: 'soft', who: 'dr', title: 'Handle with care', brief: 'This is a sensor test, so it needs a soft landing.' },
];
/** An id carries everything the job needs, so an old flight in the logbook can always be scored again. */
export const oddId = (no: number, kind: number, height: number, n: number): string => `c:odd:${no}:${kind}:${Math.round(height)}:${n}`;
const odd = (id: string): Job | null => {
  const [, , a, b, c] = id.split(':'), no = Number(a), t = ODD[Number(b)], h = Number(c), ch = CHAPTERS[no - 1]; if (!t || !ch || !(h > 0)) return null;
  const airless = !SITES[ch.site].atmosphere, kind = airless && t.kind !== 'exact' ? 'height' : t.kind; const back = airless ? apogee(h * 1.15) : recovered;
  const stars: Job['stars'] = kind === 'exact' ? [between(h * 0.8, h * 1.2), back, between(h * 0.94, h * 1.06)] : kind === 'close' ? [upAnd(h, 12), within(Math.max(80, Math.round(h / 40) * 10)), within(Math.max(40, Math.round(h / 80) * 10))] : kind === 'soft' ? [upAnd(h, 6), softer(4.5), softer(3.5)] : [apogee(h), back, apogee(h * 1.3)];
  return { id, no, site: ch.site, chapter: 'Odd jobs', kind: 'odd', who: t.who, title: t.title, brief: t.brief, pay: [60, 420, 1500, 7000, 26_000][no - 1]!, teaches: 'coastHeight', hint: 'Odd jobs are a steady way to earn between bigger ones.', constraints: [at(ch.site)], stars };
};
const hash = (s: string): number => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** one height, the same for everybody playing that day */
const daily = (id: string): Job | null => {
  const day = id.slice(8); if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null; const h = 100 + Math.round(hash(`apogee ${day}`) * 200), off = (k: number): Goal => ({ height: h * (1 - k), text: `Within ${k * 100}% of ${h} m`, test: (f) => ({ met: Math.abs(f.summary.apogee / h - 1) <= k && home(f), actual: `${metres(f.summary.apogee)}${home(f) ? '' : ', and not home safe'}` }) });
  return { id, no: 1, site: 'coast', chapter: 'Daily challenge', kind: 'daily', who: 'moss', wind: 3, title: `Exactly ${h} metres`, brief: `Today’s height is ${h} m, for everyone, everywhere. Get as close as you can and bring it home.`, pay: 80, teaches: 'coastHeight', hint: 'Trust the forecast, then trim the fuel a millimetre at a time.', constraints: [at('coast')], stars: [off(0.2), off(0.08), off(0.03)] };
};
const home = (f: Pick<FlightRecord, 'summary'>): boolean => f.summary.outcome === 'landed';
const cache = new Map<string, Job | null>();
export function jobById(id: string | null | undefined): Job | null {
  if (!id?.startsWith('c:')) return null; if (cache.has(id)) return cache.get(id)!;
  const j = JOBS.find((x) => x.id === id) ?? (id.startsWith('c:odd:') ? odd(id) : id.startsWith('c:daily:') ? daily(id) : null); cache.set(id, j); return j;
}
export const dailyId = (d?: Date): string => `c:daily:${today(d)}`;
/** Three odd jobs, pitched at a height you have shown you can reach. */
export function offers(no: number, best: number, n: number): string[] {
  const base = [70, 500, 700, 4000, 1500][no - 1]!, top = Math.max(base, best * 0.8), round = (h: number): number => { const s = h < 400 ? 10 : h < 4000 ? 50 : 500; return Math.max(s, Math.round(h / s) * s); };
  return [0, 1, 2].map((i) => no === 1 && i === 0 ? oddId(1, 0, 80 + 10 * (n % 4), n) : oddId(no, (n + i) % ODD.length, round(top * (0.55 + 0.4 * hash(`${no}/${n}/${i}`))), n));
}
addMissionSource(jobById);
export const metresText = metres;
