/** What is different between rockets, in words a player uses. */
import { MATERIALS, PROPELLANTS } from '@/core/defaults';
import type { ChuteDesign, RocketDesign } from '@/core/types';
import { fmt } from '@/ui/kit/format';

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const chute = (c: ChuteDesign | null): string => (c ? `${fmt(c.diameter, 'length')} ${c.shape}` : 'none');
const GRAIN = { bates: 'tube', star: 'star', endburner: 'end burner', moonburner: 'moon burner' } as const;

export function designFacts(d: RocketDesign): [string, string][] {
  const out: [string, string][] = [['Stages', String(d.stages.length)], ['Nose', `${cap(d.nose.shape)}, ${fmt(d.nose.length, 'length')}`], ['Nose ballast', d.nose.ballast ? fmt(d.nose.ballast, 'mass') : 'none']];
  d.stages.forEach((s, i) => {
    const p = d.stages.length > 1 ? `Stage ${i + 1} ` : '', L = (n: string): string => (p ? p + n.toLowerCase() : n), m = s.motor;
    out.push([L('Body'), `${fmt(s.body.diameter, 'small')} × ${fmt(s.body.length, 'length')}`], [L('Body material'), `${MATERIALS[s.body.material].name}, ${fmt(s.body.wall, 'small')} wall`]);
    out.push([L('Fins'), s.fins ? `${s.fins.count} ${s.fins.planform}, ${fmt(s.fins.span, 'small')} span` : 'none'], [L('Fin edge'), s.fins ? `${cap(s.fins.section)}, ${fmt(s.fins.thickness, 'small')} ${MATERIALS[s.fins.material].name.toLowerCase()}` : '–']);
    out.push([L('Propellant'), `${PROPELLANTS[m.propellant].name}, ${m.grainCount} ${GRAIN[m.grain]}`], [L('Grain size'), `${fmt(m.diameter, 'small')} × ${fmt(m.grainLength, 'small')}, ${fmt(m.coreDiameter, 'small')} core`]);
    out.push([L('Nozzle'), `${fmt(m.throat, 'small')} throat, ×${m.expansion.toFixed(1)}`], [L('Motors'), String(s.cluster)], [L('Tail'), s.boatTail ? 'tapered' : 'square']);
  });
  out.push(['Payload', d.payload.type === 'none' ? 'none' : `${cap(d.payload.type)}, ${fmt(d.payload.mass, 'mass')}`], ['Drogue', chute(d.recovery.drogue)], ['Main parachute', chute(d.recovery.main)], ['Main opens at', d.recovery.main ? fmt(d.recovery.mainAltitude, 'altitude') : '–'], ['Steering', d.control.type === 'tvc' ? 'gimballed nozzle' : 'fins only']);
  return out;
}

export interface DiffRow { label: string; values: string[]; differs: boolean }
export function diffDesigns(ds: RocketDesign[]): DiffRow[] {
  const facts = ds.map((d) => new Map(designFacts(d))), labels = [...new Set(facts.flatMap((f) => [...f.keys()]))];
  return labels.map((label) => { const values = facts.map((f) => f.get(label) ?? '–'); return { label, values, differs: new Set(values).size > 1 }; });
}
