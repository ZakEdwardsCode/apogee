import { test } from 'vitest';
import { SITES } from '../core/sites';
import type { SiteId } from '../core/types';
import { makeDefaultDesign } from '../core/defaults';
import { analyseDesign, createFlight } from './index';
import { STARTER_DESIGNS } from './starters';
import { makeLaunch } from './testkit';
test('table', async () => {
  const out: string[] = [];
  for (const d of [makeDefaultDesign(), ...STARTER_DESIGNS]) for (const site of Object.keys(SITES) as SiteId[]) {
    const L = makeLaunch(site), a = analyseDesign(d, L), p = a.predicted, f = createFlight(d, L, () => 0), s = f.finish(), T = f.telemetry;
    let ms = 1e9; for (let i = 0; i < 6; i++) { const c = performance.now(); analyseDesign(d, L); ms = Math.min(ms, performance.now() - c); } const ap = T.t.findIndex((x) => x > s.timeToApogee), aoa = Math.max(...T.aoa.slice(0, Math.max(1, ap)));
    const bo = f.events.filter(e => e.type === 'separation' || e.type==='breakup'||e.type==='burnout'||e.type==='chuteFail').map(e => `${e.type}@${e.t.toFixed(0)}s/${(e.altitude/1000).toFixed(1)}`).join(' ');
    const r = p.apogee / s.apogee - 1;
    out.push(`${Math.abs(r) > .1 || p.outcome !== s.outcome ? '!!' : '  '} ${d.name.slice(0, 16).padEnd(16)} ${site.padEnd(8)} pred ${p.apogee.toFixed(0).padStart(7)} fly ${s.apogee.toFixed(0).padStart(7)} ${(r * 100).toFixed(0).padStart(5)}% v ${p.maxSpeed.toFixed(0)}/${s.maxSpeed.toFixed(0)} M${s.maxMach.toFixed(1)} ${p.outcome}/${s.outcome} land ${p.landingSpeed.toFixed(1)}/${s.landingSpeed.toFixed(1)} aoa ${(aoa * 57.3).toFixed(0)} stab ${a.stages.map(x => x.stability.toFixed(1) + '>' + x.stabilityBurnout.toFixed(1)).join(',')} dt ${d.stages.map(x=>x.ignitionDelay)} W[${a.warnings.filter(w => w.level !== 'tip').map(w => w.code)}] ${ms.toFixed(1)}ms`);
  }
  (await import('node:fs')).writeFileSync('/tmp/claude-0/s/094239222660/scratchpad/tab.txt', out.join('\n'));
}, 110000);
