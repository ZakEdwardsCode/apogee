import { test } from 'vitest';
import { analyseDesign } from './index';
import { Flight } from './flight';
import { randomDesign, randomLaunch } from './testkit';
import { STARTER_DESIGNS } from './starters';
import { makeLaunch } from './testkit';
import { SITES } from '../core/sites';
import { Rng } from './vec';
test('trace', async () => {
  const out: string[] = []; const R = new Rng(77);
  const ts: number[] = []; const bad: string[] = []; let n = 0, w = 0;
  const t1 = performance.now();
  while (performance.now() - t1 < 45000 && n < 400) {
    const d = randomDesign(R), L = randomLaunch(R), c = process.cpuUsage().user; const a = analyseDesign(d, L); ts.push((process.cpuUsage().user - c) / 1000);
    const f = new Flight(d, L, () => L.position[1]), s = f.finish(), p = a.predicted; n++;
    if (Math.abs(p.apogee - s.apogee) > Math.max(5, 0.1 * s.apogee)) { w++; bad.push(`#${n} ${L.site} n${d.stages.length} ${d.control.type} pred ${p.apogee.toFixed(0)} fly ${s.apogee.toFixed(0)} ${p.outcome}/${s.outcome} [${a.warnings.filter((x) => x.level !== 'tip').map((x) => x.code)}] ${f.events.filter(e=>['breakup','flutter','motorBurst','separation'].includes(e.type)).map(e=>e.type+e.t.toFixed(1))}`); }
  }
  ts.sort((x, y) => x - y); out.push(`${n} random, ${w} off >10%; analysis cpu p50 ${ts[n >> 1]} p95 ${ts[Math.floor(n * .95)]} max ${ts[n - 1]}`, ...bad.slice(0, 60));
  // other seeds on starters
  let off = 0, tot = 0; for (const d of STARTER_DESIGNS) for (const site of ['coast', 'alpine', 'mars'] as const) for (const seed of [2, 3]) for (const windSpeed of [0, SITES[site].windRange[1]]) { const L = makeLaunch(site, { seed }); L.weather.windSpeed = windSpeed; const p = analyseDesign(d, L).predicted.apogee, f = new Flight(d, L, () => 0).finish().apogee; tot++; if (Math.abs(p - f) > Math.max(5, .1 * f)) { off++; out.push(`${d.name} ${site} seed${seed} w${windSpeed} ${p.toFixed(0)} ${f.toFixed(0)}`); } }
  out.push(`starters ${off}/${tot} off`);
  (await import('node:fs')).writeFileSync('/tmp/claude-0/s/094239222660/scratchpad/tr.txt', out.join('\n'));
}, 170000);
