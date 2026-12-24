/** Letters, the rival, small events, the base you build and the trophies. Words and conditions only. */
import type { Career } from './state';
import { big, CHAPTERS, type Who } from './jobs';
import type { Stats } from './stats';

export interface Letter { id: string; who: Who; text: string; when: (c: Career, s: Stats) => boolean }
const st = (c: Career, k: string): number => c.jobs[`c:${k}`]?.stars ?? 0;
const done = (c: Career, no: number): boolean => (c.jobs[big(no).id]?.stars ?? 0) > 0;
export const LETTERS: Letter[] = [
  { id: 'hello', who: 'nan', when: () => true, text: 'The shed is yours to use, and I have put in £100 to get you started. Your first job is on the board.' },
  { id: 'first', who: 'nan', when: (c) => st(c, 'lawn') > 0, text: 'Well done, it flew. More jobs are on the board now. The money you earn can buy better parts in the shop, and those open up harder jobs.' },
  { id: 'rex1', who: 'rex', when: (c) => c.launches >= 3, text: 'Hello, I am Rex Sterling. I sold my software company and put the money into rockets, and it took us a lot of failures to get anywhere. My record on your island is 420 metres. I would like to see you beat it.' },
  { id: 'crash', who: 'nan', when: (c) => c.lost >= 1, text: 'Do not worry about the crash. The report shows what went wrong. New parts cost money, but you can always borrow my rocket if you run short.' },
  { id: 'hands', who: 'moss', when: (c) => c.launches >= 5, text: 'You can open the parachute yourself on the way down. Opening it lower means less drift in the wind, and jobs pay extra when you do it.' },
  { id: 'blueprint', who: 'nan', when: (c) => st(c, 'fete') > 0 && st(c, 'gulls') > 0, text: 'I found your grandad’s drawing of a rocket meant to reach a kilometre. He never got to fly it. Earn enough stars and we can try it here.' },
  { id: 'rexbeat', who: 'rex', when: (c) => c.rex.includes(1), text: 'You beat my island record. Congratulations. We reached 2,600 metres in the desert, if you want the next one.' },
  { id: 'ch2', who: 'nan', when: (c) => done(c, 1), text: 'He would have been so proud of you. The desert range has offered you a place, with far more room to fly. I will look after the shed.' },
  { id: 'colonel', who: 'colonel', when: (c) => done(c, 1), text: 'Welcome to the range. The air is thinner here, so you will fly higher. White Lightning is now in the shop, and you will need something like it to break the sound barrier.' },
  { id: 'rex2', who: 'rex', when: (c) => st(c, 'range') > 0, text: 'We have just taken on more engineers, because every test flight teaches us something new. How are you finding the range?' },
  { id: 'nanjob', who: 'nan', when: (c) => st(c, 'range') > 0 && st(c, 'balloon') > 0, text: 'Rex rang to ask how you were getting on. He was very polite and asked good questions about your fins.' },
  { id: 'ch3', who: 'sefa', when: (c) => done(c, 2), text: 'We run mountain rescue up here and need to send supplies where helicopters cannot fly. We heard about your supersonic flight. Could you help us?' },
  { id: 'staging', who: 'dr', when: (c) => st(c, 'gale') > 0, text: 'I work on the lunar programme and have been following your landings. To fly on the Moon you will need to steer without fins and use more than one stage. You can practise both here.' },
  { id: 'rex3', who: 'rex', when: (c) => st(c, 'beacon') > 0, text: 'The rescue work is a good idea. We lost two rockets to the wind up there, so check your rail speed before you launch.' },
  { id: 'ch4', who: 'sefa', when: (c) => done(c, 3), text: 'Both climbers are safe, thanks to you. The lunar programme has been in touch, and we all think you should go.' },
  { id: 'moon', who: 'dr', when: (c) => done(c, 3), text: 'There is no air here, so leave the parachutes and fins behind and use the swivel nozzle. You will not get rockets back from the Moon, so keep them cheap.' },
  { id: 'rexfall', who: 'rex', when: (c) => st(c, 'hop') > 0, text: 'Our first lander tipped over after touchdown. We have changed the legs and will try again next month. I saw your hop, and it looked very steady.' },
  { id: 'ch5', who: 'nan', when: (c) => done(c, 4), text: 'I went out and looked at the Moon last night and thought of you up there. Mars next. You can afford to build a proper base now, so have a look at what is for sale.' },
  { id: 'rexhelp', who: 'rex', when: (c) => st(c, 'post') > 0, text: 'Our lander missed Mars, and we are working out why. Your delivery got there, so would you share your numbers with us? We will share ours.' },
  { id: 'end', who: 'nan', when: (c) => done(c, 5), text: 'They sent me a photograph of the house with your roof on it. You started here with £100 and one small rocket. I am very proud of you.' },
];

/* ---------- small things that happen between flights ---------- */
export const EVENTS: { text: string; cash: number }[] = [
  { text: 'The local paper ran a story about you and sold some posters.', cash: 12 },
  { text: 'The parachute wadding got wet and had to be replaced.', cash: -4 },
  { text: 'Nan sold some old tools and gave you the money.', cash: 20 },
  { text: 'A school visited and paid for a tour.', cash: 15 },
  { text: 'You sold some leftover tubing.', cash: 10 },
  { text: 'A drill bit broke.', cash: -8 },
  { text: 'A visitor bought a model rocket.', cash: 9 },
  { text: 'A seagull has started nesting on the workshop roof.', cash: 0 },
  { text: 'A video of your last launch did well online.', cash: 18 },
  { text: 'You needed another tin of paint.', cash: -5 },
];
export const QUIPS: Record<string, string[]> = {
  landed: ['Safe landing. All your parts are ready to use again.', 'That was a good flight.', 'Nicely landed.'],
  hardLanding: ['It came down too fast. Try a bigger parachute.'],
  crashed: ['Check whether the parachute opened, and how fast it was falling.'],
  shredded: ['It went too fast for its fins. Make them thicker, or fly slower.'],
  motorBurst: ['The pressure was too high. Try a thicker casing or a wider nozzle throat.'],
  padFailure: ['It never left the pad. The thrust has to be more than the weight.'],
  escaped: ['It reached escape velocity and will not come back down.'],
};

/* ---------- the base ---------- */
export interface Extra { id: string; name: string; price: number; chapter: number; blurb: string }
export const EXTRAS: Extra[] = [
  { id: 'kettle', name: 'A proper kettle', price: 15, chapter: 1, blurb: 'Tea for the workshop.' }, { id: 'bunting', name: 'Bunting', price: 25, chapter: 1, blurb: 'From the village fête.' }, { id: 'duck', name: 'Duck pond', price: 60, chapter: 1, blurb: 'A small pond with a duck.' },
  { id: 'sock', name: 'Windsock', price: 90, chapter: 1, blurb: 'Shows which way the wind is blowing.' }, { id: 'telescope', name: 'Little observatory', price: 450, chapter: 2, blurb: 'For watching launches and the night sky.' }, { id: 'garden', name: 'Rocket garden', price: 900, chapter: 2, blurb: 'Some of your old rockets on display.' },
  { id: 'dish', name: 'Tracking dish', price: 2400, chapter: 3, blurb: 'Follows your rockets on long flights.' }, { id: 'heli', name: 'Helipad', price: 4000, chapter: 3, blurb: 'So Sefa’s team can visit.' }, { id: 'tank', name: 'Fuel farm', price: 9000, chapter: 4, blurb: 'Storage tanks for bigger launches.' },
  { id: 'tower', name: 'The launch tower', price: 40_000, chapter: 4, blurb: 'A tall steel tower with arms to catch a booster.' }, { id: 'ship', name: 'Heavy rocket', price: 120_000, chapter: 5, blurb: 'A full-size stainless steel rocket.' }, { id: 'nan', name: 'Statue of Nan', price: 60_000, chapter: 5, blurb: 'For the person who lent you the shed.' },
];

/* ---------- trophies ---------- */
export interface Trophy { id: string; name: string; text: string; icon: string; test: (s: Stats, c: Career) => boolean }
const n = (s: Stats, k: keyof Stats['outcomes']): number => s.outcomes[k] ?? 0;
export const TROPHIES: Trophy[] = [
  { id: 'up', name: 'First launch', text: 'Launch a rocket', icon: 'rocket', test: (s) => s.launches >= 1 }, { id: 'down', name: 'First landing', text: 'Land one safely', icon: 'chute', test: (s) => n(s, 'landed') >= 1 },
  { id: 'oops', name: 'First loss', text: 'Lose a rocket', icon: 'danger', test: (s) => n(s, 'crashed') + n(s, 'shredded') + n(s, 'motorBurst') >= 1 }, { id: 'set', name: 'Every kind of failure', text: 'Crash one, shred one and burst one', icon: 'flame', test: (s) => n(s, 'crashed') > 0 && n(s, 'shredded') > 0 && n(s, 'motorBurst') > 0 },
  { id: 'ten', name: 'Ten launches', text: 'Launch ten rockets', icon: 'refresh', test: (s) => s.launches >= 10 }, { id: 'fifty', name: 'Fifty launches', text: 'Launch fifty rockets', icon: 'refresh', test: (s) => s.launches >= 50 }, { id: 'hundred', name: 'A hundred launches', text: 'Launch a hundred rockets', icon: 'refresh', test: (s) => s.launches >= 100 },
  { id: 'km', name: 'Grandad’s kilometre', text: 'Reach 1 km', icon: 'mountains', test: (s) => s.highest >= 1000 }, { id: 'everest', name: 'Above Everest', text: 'Reach 8,849 m', icon: 'mountains', test: (s) => s.highest >= 8849 }, { id: 'space', name: '100 kilometres', text: 'Reach 100 km, anywhere', icon: 'star', test: (s) => s.highest >= 100_000 },
  { id: 'mach', name: 'Supersonic', text: 'Break the sound barrier', icon: 'speed', test: (s) => s.mach >= 1 }, { id: 'mach3', name: 'Mach 3', text: 'Reach Mach 3', icon: 'speed', test: (s) => s.mach >= 3 },
  { id: 'five', name: 'Five in a row', text: 'Five safe landings in a row in your career', icon: 'check', test: (_, c) => c.bestStreak >= 5 }, { id: 'twenty', name: 'Twenty in a row', text: 'Twenty safe landings in a row in your career', icon: 'check', test: (_, c) => c.bestStreak >= 20 },
  { id: 'hand', name: 'Steady hands', text: 'Open the parachute yourself and land', icon: 'chute', test: (s) => s.hands >= 1 }, { id: 'nerve', name: 'Low opening', text: 'Open it below 60 m and still land safely', icon: 'chute', test: (s) => s.lowest > 0 && s.lowest < 60 },
  { id: 'omelette', name: 'Broken egg', text: 'Break an egg', icon: 'payload', test: (s) => s.eggs.broken >= 1 }, { id: 'eggs', name: 'Safe eggs', text: 'Bring five eggs home whole', icon: 'payload', test: (s) => s.eggs.saved >= 5 },
  { id: 'worlds', name: 'Three worlds', text: 'Fly on Earth, the Moon and Mars', icon: 'cloud', test: (s) => !!s.sites.moon && !!s.sites.mars && !!(s.sites.coast ?? s.sites.desert ?? s.sites.alpine) }, { id: 'rex', name: 'Record breaker', text: 'Beat one of Rex Sterling’s records', icon: 'trophy', test: (_, c) => c.rex.length >= 1 }, { id: 'rexall', name: 'Every record', text: 'Beat all of Rex’s records', icon: 'trophy', test: (_, c) => c.rex.length >= CHAPTERS.length },
  { id: 'rich', name: 'In profit', text: 'Hold £10,000', icon: 'data', test: (_, c) => c.cash >= 10_000 }, { id: 'skint', name: 'Nearly out of money', text: 'Have less than £5 left', icon: 'data', test: (_, c) => c.launches > 0 && c.cash < 5 }, { id: 'base', name: 'Starbase', text: 'Build everything there is to build', icon: 'stage', test: (_, c) => c.extras.length >= EXTRAS.length },
];
