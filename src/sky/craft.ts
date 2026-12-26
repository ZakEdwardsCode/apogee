/** What you gather, what you make from it, and what that does to the rocket. No drawing on screen in here, so all of it can be tested. */
import type { Fit } from './rocket';
export type Mat = 'timber' | 'cloth' | 'scrap' | 'copper' | 'salt' | 'resin' | 'glass' | 'alloy';
export interface MatInfo { name: string; /** kg each; you carry it, so the rocket carries it too */ kg: number; where: string; /** islands it lies on */ isles: string[]; col: string }
export const MATS: Record<Mat, MatInfo> = {
  timber: { name: 'Timber', kg: 1.2, where: 'the woods at home', isles: ['home', 'jungle'], col: '#c4925a' },
  cloth: { name: 'Sailcloth', kg: .5, where: 'the harbour', isles: ['harbour', 'ring', 'home'], col: '#efe4c8' },
  scrap: { name: 'Scrap steel', kg: 1.8, where: 'Moss’s Light and the old ship', isles: ['light', 'ring', 'harbour', 'mesa'], col: '#8fa3b0' },
  copper: { name: 'Copper', kg: 1.6, where: 'the Needles and Copper Flats', isles: ['needles', 'mesa'], col: '#e08a4e' },
  salt: { name: 'Saltpetre', kg: .7, where: 'the shore at home, and the Smoking Mountain', isles: ['home', 'light', 'volcano', 'ring'], col: '#f4f1ec' },
  resin: { name: 'Resin', kg: .8, where: 'the Green Deep', isles: ['jungle', 'snow'], col: '#e8a020' },
  glass: { name: 'Mountain glass', kg: 1.0, where: 'Sefa’s Peak', isles: ['snow', 'volcano'], col: '#7fd6e0' },
  alloy: { name: 'Space alloy', kg: 1.1, where: 'Sterling Point, where Rex’s boosters come down', isles: ['rex'], col: '#c9cfe0' },
};
export const MAT_IDS = Object.keys(MATS) as Mat[];
export type Need = Partial<Record<Mat, number>>;
/** what your hands do: cut it, squash it flat, or melt it */
export type Step = 'saw' | 'press' | 'melt';
export type Slot = 'motor' | 'fuel' | 'fins' | 'nose' | 'body' | 'stages' | 'wing' | 'push';
export interface Recipe { id: string; slot: Slot; name: string; need: Need; steps: Step[]; /** the lost rocket that has the drawing in it */ plan?: string; does: string }
export const RECIPES: Recipe[] = [
  { id: 'first', slot: 'fins', name: 'Your first rocket', need: { timber: 1, scrap: 1, cloth: 1, salt: 1 }, steps: ['saw', 'press', 'melt'], does: 'Timber for the fins and nose. Steel for the motor case. Sailcloth for the wing and parachute. Saltpetre, melted with sugar, for the fuel.' },
  { id: 'motor3', slot: 'motor', name: 'Three-block motor', plan: 'light', need: { scrap: 3, salt: 2 }, steps: ['press', 'melt'], does: 'More fuel burns at once, so it pushes harder.' },
  { id: 'wing', slot: 'wing', name: 'Long wing', plan: 'harbour', need: { cloth: 4, timber: 2 }, steps: ['saw', 'press'], does: 'You sink slower and glide a good deal further.' },
  { id: 'push2', slot: 'push', name: 'Two wing boosters', plan: 'needles', need: { copper: 2, salt: 2 }, steps: ['press', 'melt'], does: 'Two short pushes while you glide.' },
  { id: 'motor4', slot: 'motor', name: 'Four-block motor', plan: 'volcano', need: { scrap: 3, copper: 3 }, steps: ['press', 'melt'], does: 'The biggest push one casing can hold.' },
  { id: 'white', slot: 'fuel', name: 'White Lightning fuel', plan: 'jungle', need: { resin: 4, salt: 4 }, steps: ['melt', 'press'], does: 'It throws its gas out faster, so the same weight takes you higher.' },
  { id: 'quick', slot: 'fins', name: 'Quick fins', plan: 'ring', need: { scrap: 2, resin: 2 }, steps: ['saw', 'press'], does: 'The rocket turns where you lean, straight away.' },
  { id: 'two', slot: 'stages', name: 'Second stage', plan: 'mesa', need: { alloy: 3, copper: 3, scrap: 2 }, steps: ['press', 'melt', 'saw'], does: 'Drop the empty half, light the other one.' },
  { id: 'push4', slot: 'push', name: 'Four wing boosters', plan: 'snow', need: { glass: 3, copper: 2 }, steps: ['melt', 'press'], does: 'Two more pushes for the long flights.' },
  // shapes anybody can make, no drawing needed
  { id: 'ogive', slot: 'nose', name: 'Curved nose', need: { timber: 2 }, steps: ['saw'], does: 'Parts the air more gently than a plain cone.' },
  { id: 'haack', slot: 'nose', name: 'Long slim nose', need: { resin: 2, cloth: 1 }, steps: ['melt'], does: 'The least drag of the three, and a bit heavier.' },
  { id: 'slim', slot: 'body', name: 'Slim body', need: { cloth: 2, resin: 1 }, steps: ['press'], does: 'Less air to push out of the way, so it keeps its speed.' },
  { id: 'wide', slot: 'body', name: 'Wide body', need: { scrap: 2 }, steps: ['press'], does: 'Slower and very steady. It comes down gently.' },
  { id: 'small', slot: 'fins', name: 'Small fins', need: { timber: 1 }, steps: ['saw'], does: 'Less drag, but it can wobble.' },
  { id: 'big', slot: 'fins', name: 'Big fins', need: { timber: 3 }, steps: ['saw'], does: 'Flies dead straight, with more drag.' },
];
export const recipe = (id: string): Recipe => RECIPES.find(r => r.id === id)!;
/** Number 21: the giant he never finished. Five pieces, in order. */
export const GIANT: { name: string; after: number; need: Need; says: string }[] = [
  { name: 'the lower tank', after: 2, need: { timber: 4, scrap: 4 }, says: 'Would you look at that. It has a middle.' },
  { name: 'the upper tank', after: 4, need: { copper: 4, cloth: 4 }, says: 'I can see it from the kitchen now.' },
  { name: 'the fins', after: 5, need: { scrap: 4, resin: 4 }, says: 'He drew those fins on the back of my shopping list.' },
  { name: 'the engines', after: 7, need: { alloy: 4, salt: 6 }, says: 'Those are real engines. Listen to me, real engines, in my garden.' },
  { name: 'the nose', after: 8, need: { glass: 4, alloy: 2, copper: 2 }, says: 'That is the last piece. It is finished. He would not know what to say.' },
];
export interface Works { bag: Need; shed: Need; /** recipe id to how neatly it was made, 0 to 1 */ made: Record<string, number>; giant: number; /** the choices you have made at the bench */ pick: Fit }
export const works = (): Works => ({ bag: {}, shed: {}, made: {}, giant: 0, pick: { grains: 2, fuel: 'sugar', stages: 1, fins: 1, nose: 'conical', width: 1, finSize: 1, paint: 0 } });
export const has = (w: Works, m: Mat, home = true): number => (w.bag[m] ?? 0) + (home ? w.shed[m] ?? 0 : 0);
export const cargo = (w: Works): number => MAT_IDS.reduce((a, m) => a + (w.bag[m] ?? 0) * MATS[m].kg, 0);
export const lacks = (w: Works, n: Need): [Mat, number][] => (Object.entries(n) as [Mat, number][]).map(([m, k]): [Mat, number] => [m, k - has(w, m)]).filter(q => q[1] > 0);
export const knows = (r: Recipe, found: readonly string[]): boolean => !r.plan || found.includes(r.plan);
/** everything carried goes on the shelves; says how much there was */
export function unload(w: Works): number { let n = 0; for (const m of MAT_IDS) { const k = w.bag[m] ?? 0; if (k) { w.shed[m] = (w.shed[m] ?? 0) + k; n += k; } } w.bag = {}; return n; }
export function spend(w: Works, n: Need): boolean { if (lacks(w, n).length) return false; for (const [m, k] of Object.entries(n) as [Mat, number][]) { const a = Math.min(k, w.shed[m] ?? 0); w.shed[m] = (w.shed[m] ?? 0) - a; w.bag[m] = (w.bag[m] ?? 0) - (k - a); } return true; }
/** what you may choose from, given what you have made */
export const OPTIONS = {
  grains: (w: Works): number[] => [2, ...('motor3' in w.made ? [3] : []), ...('motor4' in w.made ? [4] : [])],
  fuel: (w: Works): Fit['fuel'][] => ['sugar', ...('white' in w.made ? ['apcp' as const] : [])],
  stages: (w: Works): (1 | 2)[] => [1, ...('two' in w.made ? [2 as const] : [])],
  nose: (w: Works): NonNullable<Fit['nose']>[] => ['conical', ...('ogive' in w.made ? ['ogive' as const] : []), ...('haack' in w.made ? ['haack' as const] : [])],
  width: (w: Works): number[] => [...('slim' in w.made ? [0] : []), 1, ...('wide' in w.made ? [2] : [])],
  finSize: (w: Works): number[] => [...('small' in w.made ? [0] : []), 1, ...('big' in w.made ? [2] : [])],
};
/** fits a new part straight on, the way you would */
export function finish(w: Works, id: string, q: number): void {
  w.made[id] = Math.max(w.made[id] ?? 0, q); const p = w.pick; if (id === 'motor3') p.grains = Math.max(3, p.grains); else if (id === 'motor4') p.grains = 4; else if (id === 'white') p.fuel = 'apcp'; else if (id === 'two') p.stages = 2; else if (id === 'quick') p.fins = 2; else if (id === 'ogive' || id === 'haack') p.nose = id; else if (id === 'slim') p.width = 0; else if (id === 'wide') p.width = 2; else if (id === 'small') p.finSize = 0; else if (id === 'big') p.finSize = 2; p.neat = neat(w); }
/** the motor is packed tighter when the pressing went well: a little more fuel in the same case */
export const neat = (w: Works): number => w.made[w.pick.grains === 4 ? 'motor4' : w.pick.grains === 3 ? 'motor3' : 'first'] ?? 0;
export const pushers = (w: Works): number => 'push4' in w.made ? 4 : 'push2' in w.made ? 2 : 0;
export interface Next { text: string; /** where to go: the workshop, the pad, a lost rocket, or an island with the stuff */ to: 'shop' | 'pad' | 'gather' | 'find' | 'sky' | 'none'; mat?: Mat; find?: string; id?: string }
const list = (l: [Mat, number][]): string => l.map(([m, k]) => `${k} ${MATS[m].name.toLowerCase()}`).join(', ').replace(/, ([^,]*)$/, ' and $1');
/** one plain sentence: the most useful thing to do now */
export function next(w: Works, found: readonly string[], flown: number, done: boolean, clue: (left: string[]) => [string, string] | null): Next {
  if (!('first' in w.made)) { const l = lacks(w, recipe('first').need); return l.length ? { text: `Pick up ${list(l)} by the shed`, to: 'gather', mat: l[0]![0], id: 'first' } : { text: 'Take it into the workshop and build your rocket', to: 'shop', id: 'first' }; }
  if (!flown) return { text: 'Go outside and launch', to: 'sky' };
  const plans = RECIPES.filter(r => r.plan && knows(r, found) && !(r.id in w.made)); const ready = plans.find(r => !lacks(w, r.need).length); if (ready) return { text: `Go home and make the ${ready.name.toLowerCase()}`, to: 'shop', id: ready.id };
  const g = GIANT[w.giant], open = g && found.length >= g.after; if (open && !lacks(w, g.need).length) return { text: `Fit ${g.name} to Number 21, on the pad at home`, to: 'pad' };
  const p = plans[0]; if (p) { const l = lacks(w, p.need); return { text: `${p.name}: find ${list(l.slice(0, 2))}`, to: 'gather', mat: l[0]![0], id: p.id }; }
  const left = clue([]); if (left) return { text: left[1], to: 'find', find: left[0] };
  if (open) { const l = lacks(w, g.need); return { text: `Number 21 needs ${list(l.slice(0, 2))}`, to: 'gather', mat: l[0]![0] }; }
  if (w.giant >= GIANT.length && !done) return { text: 'Number 21 is ready. Climb on, at the pad', to: 'pad' }; return { text: '', to: 'none' }; }
