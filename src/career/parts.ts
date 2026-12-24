/** What things cost, what the shop sells, and which bits of a design need something you have not bought. No React, no storage. */
import { MATERIALS, PROPELLANTS } from '@/core/defaults';
import type { MaterialId, PropellantId, RocketDesign } from '@/core/types';

/* ---------- prices ---------- */
/** pounds per kg, finished and cut to shape */
export const MATERIAL_PRICE: Record<MaterialId, number> = { cardboard: 25, plywood: 45, plastic: 40, fibreglass: 95, carbon: 340, aluminium: 80, titanium: 460, steel: 30 };
export const FUEL_PRICE: Record<PropellantId, number> = { blackpowder: 40, sugar: 24, apcp: 85, apcpHot: 130, hybrid: 50 };

export interface PartCost { key: string; name: string; material: MaterialId | null; kg: number; price: number; hash: string }
const PAINT = new Set(['colour', 'colourA', 'colourB', 'finish']);
const hash = (x: unknown): string => JSON.stringify(x, (k, v: unknown) => (PAINT.has(k) ? undefined : typeof v === 'number' ? Number(v.toPrecision(5)) : v));

/** Every part you pay for. Thin shells, so this follows the weights the simulator uses closely enough to be fair. */
export function partCosts(d: RocketDesign): PartCost[] {
  const out: PartCost[] = [], many = d.stages.length > 1;
  const put = (key: string, name: string, material: MaterialId | null, kg: number, extra: number, of: unknown): void => { out.push({ key, name, material, kg, price: Math.round(((material ? MATERIAL_PRICE[material] * kg : 0) + extra) * 10) / 10, hash: hash(of) }); };
  const R = d.stages[d.stages.length - 1]!.body.diameter / 2, n = d.nose;
  put('nose', 'Nose cone', n.material, 0.65 * 2 * Math.PI * R * Math.hypot(R, n.length) * n.wall * MATERIALS[n.material].density, 1 + n.ballast * 4, n);
  d.stages.forEach((s, i) => {
    const b = s.body, tag = many ? ` ${i + 1}` : '', m = s.motor, L = m.grainCount * m.grainLength + 0.8 * m.diameter;
    put(`body${i}`, `Body tube${tag}`, b.material, Math.PI * b.diameter * (b.length + (s.boatTail?.length ?? 0) + (i < d.stages.length - 1 ? s.adapterLength : 0)) * b.wall * MATERIALS[b.material].density, 1.5, { b, t: s.boatTail, a: s.adapterLength });
    if (s.fins) { const f = s.fins; put(`fins${i}`, `Fins${tag}`, f.material, f.count * 0.5 * (f.rootChord + f.tipChord) * f.span * f.thickness * MATERIALS[f.material].density, 1 + (f.section === 'airfoil' || f.section === 'diamond' ? 3 : 0), f); }
    put(`motor${i}`, `Motor casing${tag}`, m.casing, s.cluster * Math.PI * (m.diameter + m.casingWall) * L * m.casingWall * MATERIALS[m.casing].density, s.cluster * (2 + 900 * m.throat), { ...m, propellant: 0, cluster: s.cluster });
  });
  const c = d.recovery, area = (c.main?.diameter ?? 0) ** 2 + (c.drogue?.diameter ?? 0) ** 2;
  if (area > 0) put('recovery', 'Parachutes', null, 0.045 * area, 2 + 9 * area, { m: c.main && { d: c.main.diameter, s: c.main.shape }, g: c.drogue && { d: c.drogue.diameter, s: c.drogue.shape } });
  if (d.control.type === 'tvc') put('control', 'Swivel nozzle', null, 0.3, 120, 'tvc');
  return out;
}
export function fuelUse(d: RocketDesign): { propellant: PropellantId; kg: number }[] {
  return d.stages.map((s) => { const m = s.motor, bore = m.grain === 'endburner' ? 0 : Math.min(m.coreDiameter, m.diameter); return { propellant: m.propellant, kg: (Math.PI / 4) * (m.diameter ** 2 - bore ** 2) * m.grainLength * m.grainCount * PROPELLANTS[m.propellant].density * s.cluster }; });
}
export const fuelCost = (d: RocketDesign): number => fuelUse(d).reduce((a, f) => a + f.kg * FUEL_PRICE[f.propellant], 0);

/** the parts you already own: what they cost, which version, and what shape they are in (0..1) */
export type Kit = Record<string, { hash: string; price: number; cond: number }>;
export interface BillLine { name: string; what: 'fuel' | 'new' | 'swap' | 'repair'; price: number }
export interface Bill { lines: BillLine[]; total: number; /** the parts as they stand on the pad once paid for */ kit: Kit; value: number }
/** Unchanged parts are free unless damaged. A changed part is bought new, less half of what the old one is worth. */
export function quote(d: RocketDesign, kit: Kit): Bill {
  const lines: BillLine[] = [{ name: 'Fuel', what: 'fuel', price: Math.max(1, Math.round(fuelCost(d))) }], next: Kit = {}; let value = 0;
  for (const p of partCosts(d)) {
    const own = kit[p.key]; let price = p.price, what: BillLine['what'] = 'new';
    if (own && own.hash === p.hash) { price = p.price * (1 - own.cond); what = 'repair'; } else if (own) { price = Math.max(0, p.price - 0.5 * own.price * own.cond); what = 'swap'; }
    price = Math.round(price); if (price > 0) lines.push({ name: p.name, what, price }); next[p.key] = { hash: p.hash, price: p.price, cond: 1 }; value += p.price;
  }
  return { lines, total: lines.reduce((a, l) => a + l.price, 0), kit: next, value: Math.round(value) };
}
export const ownKit = (d: RocketDesign): Kit => quote(d, {}).kit;

/* ---------- the shop ---------- */
export interface Upgrade { id: string; name: string; price: number; chapter: number; group: 'Workshop' | 'Fuel' | 'Shape' | 'Material' | 'Recovery' | 'Clever bits'; icon: string; blurb: string; opens: string[] }
/** `opens` holds "kind:value" keys, matched by needs() below */
export const UPGRADES: Upgrade[] = [
  { id: 'sugar', name: 'Rocket candy', price: 45, chapter: 1, group: 'Fuel', icon: 'flame', blurb: 'A sugar propellant. Cheaper than black powder and it burns longer.', opens: ['fuel:sugar'] },
  { id: 'noses', name: 'Nose cone moulds', price: 40, chapter: 1, group: 'Shape', icon: 'nose', blurb: 'Ogive and parabola. Less drag than a cone.', opens: ['nose:ogive', 'nose:parabolic'] },
  { id: 'fins', name: 'Fin jigs', price: 40, chapter: 1, group: 'Shape', icon: 'fins', blurb: 'Swept and elliptical fins, and an aerofoil edge for less drag.', opens: ['fin:swept', 'fin:elliptical', 'edge:airfoil'] },
  { id: 'drogue', name: 'Drogue parachute', price: 60, chapter: 1, group: 'Recovery', icon: 'chute', blurb: 'Fall fast and tidy, then open the big one low. Much less of a walk.', opens: ['drogue:yes'] },
  { id: 'bay2', name: 'Longer workbench', price: 110, chapter: 1, group: 'Workshop', icon: 'ruler', blurb: 'Room for rockets up to 130 mm across. You start at 60 mm.', opens: ['bay:2'] },
  { id: 'metal', name: 'Second-hand lathe', price: 130, chapter: 1, group: 'Material', icon: 'settings', blurb: 'Aluminium. Motor casings that take far more pressure than cardboard.', opens: ['mat:aluminium', 'mat:steel'] },
  { id: 'crew', name: 'Pad crew', price: 90, chapter: 1, group: 'Workshop', icon: 'walk', blurb: 'They carry everything out and set it up for you. You still choose the angle.', opens: [] },
  { id: 'glass', name: 'Fibreglass kit', price: 180, chapter: 1, group: 'Material', icon: 'xray', blurb: 'Strong and fairly light. A good all-round material.', opens: ['mat:fibreglass'] },
  { id: 'apcp', name: 'White Lightning', price: 420, chapter: 2, group: 'Fuel', icon: 'flame', blurb: 'Composite propellant, the same family as the Shuttle’s boosters. Over half as much push again from every kilo.', opens: ['fuel:apcp'] },
  { id: 'haack', name: 'Haack curves', price: 260, chapter: 2, group: 'Shape', icon: 'nose', blurb: 'A nose worked out by maths to have the least drag near the speed of sound.', opens: ['nose:haack', 'nose:power'] },
  { id: 'sharp', name: 'Supersonic edges', price: 240, chapter: 2, group: 'Shape', icon: 'fins', blurb: 'Diamond-edged fins, with less drag above Mach 1.', opens: ['edge:diamond'] },
  { id: 'tail', name: 'Boat tails', price: 220, chapter: 2, group: 'Shape', icon: 'boatTail', blurb: 'A tapered tail, so the air closes up gently behind you.', opens: ['tail:yes'] },
  { id: 'grains', name: 'Fancy cores', price: 320, chapter: 2, group: 'Fuel', icon: 'target', blurb: 'Star and moon cores. They change how the thrust builds and fades.', opens: ['grain:star', 'grain:moonburner'] },
  { id: 'bay3', name: 'The hangar', price: 1100, chapter: 2, group: 'Workshop', icon: 'ruler', blurb: 'Room for rockets up to 300 mm across.', opens: ['bay:3'] },
  { id: 'carbon', name: 'Carbon fibre oven', price: 950, chapter: 2, group: 'Material', icon: 'xray', blurb: 'Very stiff and light, and expensive.', opens: ['mat:carbon'] },
  { id: 'cluster', name: 'Clustering', price: 700, chapter: 2, group: 'Clever bits', icon: 'more', blurb: 'Up to seven motors side by side. More thrust from the same length.', opens: ['cluster:yes'] },
  { id: 'chutes', name: 'Cross and ring canopies', price: 380, chapter: 3, group: 'Recovery', icon: 'chute', blurb: 'Steadier in a wind than a plain dome.', opens: ['chute:toroidal', 'chute:cruciform'] },
  { id: 'hot', name: 'Blue Thunder', price: 1500, chapter: 3, group: 'Fuel', icon: 'flame', blurb: 'Burns fast and nearly smokeless. It runs at high pressure, so use a strong casing.', opens: ['fuel:apcpHot'] },
  { id: 'hybrid', name: 'Hybrid motors', price: 1300, chapter: 3, group: 'Fuel', icon: 'flame', blurb: 'A long, gentle and efficient burn.', opens: ['fuel:hybrid'] },
  { id: 'gimbal', name: 'Swivel nozzle', price: 2200, chapter: 3, group: 'Clever bits', icon: 'target', blurb: 'Steers by turning the thrust. The only way to steer where there is no air.', opens: ['steer:tvc'] },
  { id: 'grid', name: 'Grid fins', price: 800, chapter: 3, group: 'Shape', icon: 'fins', blurb: 'Lattice fins, like the ones on boosters that land themselves.', opens: ['fin:grid'] },
  { id: 'stage2', name: 'Staging', price: 3200, chapter: 3, group: 'Clever bits', icon: 'stage', blurb: 'Drop the empty stage and light the next one.', opens: ['stages:2'] },
  { id: 'bay4', name: 'The high bay', price: 9000, chapter: 4, group: 'Workshop', icon: 'ruler', blurb: 'No size limit.', opens: ['bay:4'] },
  { id: 'titan', name: 'Titanium forge', price: 7000, chapter: 4, group: 'Material', icon: 'xray', blurb: 'Very strong, and it copes well with heat.', opens: ['mat:titanium'] },
  { id: 'stage3', name: 'Three stages', price: 12000, chapter: 4, group: 'Clever bits', icon: 'stage', blurb: 'For the longest flights. The Saturn V had three.', opens: ['stages:3'] },
];
export const upgradeById = (id: string): Upgrade | undefined => UPGRADES.find((u) => u.id === id);
const FREE = new Set(['fuel:blackpowder', 'nose:conical', 'nose:elliptical', 'fin:trapezoid', 'fin:delta', 'edge:square', 'edge:rounded', 'mat:cardboard', 'mat:plywood', 'mat:plastic', 'grain:bates', 'grain:endburner', 'chute:hemispherical', 'bay:1', 'stages:1']);
const OPENER = new Map(UPGRADES.flatMap((u) => u.opens.map((o) => [o, u] as const)));
/** the upgrade that unlocks this choice, or null when it is free or already yours */
export function lockOn(key: string, owned: readonly string[]): Upgrade | null { if (FREE.has(key)) return null; const u = OPENER.get(key); const [kind, n] = key.split(':'); if ((kind === 'bay' || kind === 'stages') && owned.some((o) => upgradeById(o)?.opens.some((x) => x.startsWith(`${kind}:`) && Number(x.split(':')[1]) >= Number(n)))) return null; return !u || owned.includes(u.id) ? null : u; }

export const BAY = [0, 0.0605, 0.1305, 0.3005, Infinity];
/** every "kind:value" this design relies on */
export function needs(d: RocketDesign): string[] {
  const k = new Set<string>([`nose:${d.nose.shape}`, `mat:${d.nose.material}`, `stages:${d.stages.length}`]); let wide = 0;
  for (const s of d.stages) {
    wide = Math.max(wide, s.body.diameter); k.add(`mat:${s.body.material}`).add(`mat:${s.motor.casing}`).add(`fuel:${s.motor.propellant}`).add(`grain:${s.motor.grain}`);
    if (s.fins) k.add(`fin:${s.fins.planform}`).add(`edge:${s.fins.section}`).add(`mat:${s.fins.material}`); if (s.cluster > 1) k.add('cluster:yes'); if (s.boatTail) k.add('tail:yes');
  }
  k.add(`bay:${BAY.findIndex((b, i) => i > 0 && wide <= b)}`); if (d.recovery.drogue) k.add('drogue:yes'); if (d.recovery.main) k.add(`chute:${d.recovery.main.shape}`); if (d.control.type === 'tvc') k.add('steer:tvc');
  return [...k];
}
export const missing = (d: RocketDesign, owned: readonly string[]): Upgrade[] => [...new Set(needs(d).map((n) => lockOn(n, owned)).filter((u): u is Upgrade => !!u))];

/** the rocket Nan hands you: everything on it is free from the start */
export function shedSpecial(): RocketDesign {
  const now = Date.now();
  return {
    schema: 1, id: crypto.randomUUID(), name: 'Shed Special', createdAt: now, updatedAt: now,
    nose: { shape: 'elliptical', length: 0.08, param: 0.5, material: 'plastic', wall: 0.0012, ballast: 0, colour: '#ff5a1f' },
    stages: [{
      id: crypto.randomUUID(), body: { diameter: 0.04, length: 0.42, wall: 0.0009, material: 'cardboard', finish: { base: '#ffffff', accent: '#1f8fff', pattern: 'bands', gloss: 0.5, decal: 'SHED 1' } },
      fins: { planform: 'trapezoid', section: 'rounded', count: 3, rootChord: 0.058, tipChord: 0.032, span: 0.042, sweep: 0.03, thickness: 0.0022, cant: 0, offset: 0.005, material: 'plywood', colour: '#1f8fff' },
      motor: { propellant: 'blackpowder', grain: 'bates', grainCount: 1, diameter: 0.0175, coreDiameter: 0.0068, grainLength: 0.036, throat: 0.0052, expansion: 3, casing: 'cardboard', casingWall: 0.0028 },
      cluster: 1, boatTail: null, adapterLength: 0.06, ignitionDelay: 0.5,
    }],
    payload: { type: 'none', mass: 0, length: 0 },
    recovery: { drogue: null, drogueDelay: 0.6, main: { diameter: 0.42, shape: 'hemispherical', colourA: '#ff5a1f', colourB: '#ffffff' }, mainAltitude: 1000 },
    control: { type: 'none', kp: 1.2, ki: 0.1, kd: 0.4, maxAngle: 0.1 },
  };
}
