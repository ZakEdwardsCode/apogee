import { test } from 'vitest';
import { Flight } from './flight';
import { STARTER_DESIGNS } from './starters';
import { makeLaunch } from './testkit';
test('trace', async () => {
  const out: string[] = [];
  for (const id of ['starter-double', 'starter-potato', 'starter-needle', 'starter-stairway', 'starter-tangerine']) {
    out.push(id);
    for (const v of ['base', 'h/2', 'h/4', 'nomis', 'nocant', 'nogust', 'nowind', 'nowind,nomis', 'nocant,nomis','nocant,nogust', 'seed2', 'seed3']) {
      const d = structuredClone(STARTER_DESIGNS.find((x) => x.id === id)!), L = makeLaunch('mars', { seed: v === 'seed2' ? 2 : v === 'seed3' ? 3 : 1 });
      if (v.includes('nocant')) d.stages.forEach((s) => s.fins && (s.fins.cant = 0));
      if (v.includes('nogust')) L.weather.gust = 0; if (v.includes('nowind')) { L.weather.gust = 0; L.weather.windSpeed = 0; }
      const f = new Flight(d, L, () => 0) as any; if (v.includes('nomis')) f.mis = [0, 0];
      const cs = f.chooseStep.bind(f); if (v[0] === 'h') f.chooseStep = () => cs() / Number(v[2]);
      let first = 0, peak = 0, roll = 0; const s = f.snapshot; let trail = '';
      let nx = 0.5;
      while (!f.done && s.phase !== 'descent' && s.t < 100) { f.step(0.02); const a = s.angleOfAttack * 57.3; peak = Math.max(peak, a); if (a > 45 && !first && s.t > 0.3) first = s.t; if (s.t > nx && trail.length < 150) { trail += `${nx}:${peak.toFixed(0)}/p${f.b0.p.toFixed(0)} `; peak = 0; nx *= 1.4; nx = Math.round(nx * 10) / 10; } }
      out.push(`  ${v.padEnd(14)} apo ${s.altitude.toFixed(0).padStart(7)} >45deg@${first.toFixed(1)}  ${trail}`);
    }
  }
  (await import('node:fs')).writeFileSync('/tmp/claude-0/s/094239222660/scratchpad/tr.txt', out.join('\n'));
}, 110000);
