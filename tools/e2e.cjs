// Plays the built game the way a person would and fails on any console error.
//   npm run build && python3 -m http.server -d dist 5209 &  then  node tools/e2e.cjs [url] [--sites=coast,moon] [--walk] [--shots=dir]
// The default run only presses real on-screen buttons. --walk adds a second pass that steers the engineer
// from step to step with the ?debug hooks, to cover the walking, planting and carrying.
const { chromium } = require('playwright');
const args = process.argv.slice(2), opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}`)); return a ? (a.split('=')[1] ?? true) : d; };
const URL0 = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:5209/', ALL = ['coast', 'desert', 'alpine', 'moon', 'mars'], SITES = String(opt('sites', 'coast')).split(',').flatMap((s) => (s === 'all' ? ALL : [s])), SHOTS = opt('shots', '');
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0).padStart(5) + 's', ...a); const T0 = Date.now(); let shot = 0;

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] }), bad = [];
  const open = async (query = '') => {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.setDefaultTimeout(300000);
    p.on('console', (m) => { if (m.type() === 'error' && !/GPU stall|GL Driver Message|swiftshader/i.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', (e) => bad.push('page: ' + String(e.stack || e).slice(0, 800))); p.on('requestfailed', (r) => { if (!/ERR_ABORTED/.test(r.failure()?.errorText || '')) bad.push(`request: ${r.url()} ${r.failure()?.errorText}`); }); p.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
    await p.addInitScript(() => { if (!localStorage.getItem('apogee.settings')) localStorage.setItem('apogee.settings', JSON.stringify({ quality: 'low' })); }); await p.goto(URL0 + query, { waitUntil: 'domcontentloaded' }); return p;
  };
  const snap = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-${n}.png`, timeout: 180000 }); };
  // clicks go through the DOM's own hit test, so a covered or disabled button fails the run
  const press = async (p, name, o = {}) => { const l = p.getByRole(o.role || 'button', { name, exact: o.exact }).first(); await l.waitFor({ state: 'visible' }); await l.click({ timeout: o.timeout || 120000 }); log('pressed', String(name)); };
  const clear = (p) => p.waitForFunction(() => document.querySelector('.gx-cover')?.classList.contains('is-clear'), null, { polling: 300 });
  const must = (ok, what) => { if (!ok) throw new Error(what); log('ok', what); };

  try {
    const p = await open(); await press(p, 'Play'); await p.locator('.ws-inspector').waitFor(); await clear(p); await p.waitForTimeout(2500); await snap(p, 'workshop');
    // a slider moves the numbers
    const strip = () => p.locator('.ws-strip').innerText(), before = await strip(), slider = p.locator('.ws-inspector input[type=range], .ws-inspector [role=slider]').first(); await slider.focus(); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight'); await p.waitForFunction((t) => document.querySelector('.ws-strip').innerText !== t, before, { polling: 200 }); must(true, 'slider changes the forecast');
    for (const [n, site] of SITES.entries()) {
      await press(p, /Take it outside/); await p.locator('.si-site').first().waitFor(); const i = ALL.indexOf(site); await p.locator('.si-site').nth(i).click();
      await p.waitForFunction((k) => { const e = document.querySelectorAll('.si-site')[k]; return e.classList.contains('is-on') && /\d/.test(e.innerText) && /\d/.test(document.querySelector('.si-foot').innerText); }, i, { polling: 300 }); must(true, `${site}: forecast fills in`); await snap(p, `${site}-site`);
      await press(p, 'Head out'); await p.getByRole('button', { name: /Plant it for me/ }).waitFor(); await clear(p); await p.waitForTimeout(1500); await snap(p, `${site}-field`);
      await p.keyboard.down('w'); await p.waitForTimeout(1500); await p.keyboard.up('w');
      await press(p, /Plant it for me/); await p.waitForTimeout(3000); await snap(p, `${site}-aim`); await press(p, 'Lock it in place');
      await press(p, /Fetch it for me/); await press(p, /Load it for me/); await p.waitForTimeout(1500); await snap(p, `${site}-load`); await press(p, /Take me to a safe spot/); await p.getByText('Get ready to launch').waitFor(); await clear(p); await p.waitForTimeout(800); await snap(p, `${site}-ready`); await p.getByText('Get ready to launch').click();
      await press(p, /Lift the safety cover/); await snap(p, `${site}-armed`); await press(p, 'Launch', { exact: true }); await p.waitForTimeout(3500); await snap(p, `${site}-count`);
      await p.getByRole('button', { name: /Skip to landing/ }).waitFor(); await p.waitForTimeout(1200); await snap(p, `${site}-flight`); if (!n && opt('live', false)) { await p.locator('.ar-panel').waitFor({ timeout: 900000 }); } else { await p.waitForTimeout(3500); await snap(p, `${site}-flight2`); await press(p, /Skip to landing/); }
      await p.locator('.ar-panel').waitFor(); await clear(p); await p.waitForTimeout(3500); must(/\d/.test(await p.locator('.ar-panel').innerText()), `${site}: report has numbers`); await snap(p, `${site}-results`);
      if (!n) {
        await press(p, 'Fly again'); await p.getByRole('button', { name: /Lift the safety cover/ }).waitFor(); await clear(p); must(true, 'fly again goes straight to the launch box'); await snap(p, 'again'); await press(p, /Lift the safety cover/); await press(p, 'Launch', { exact: true }); await p.getByRole('button', { name: /Skip to landing/ }).waitFor(); await p.waitForTimeout(500); await press(p, /Skip to landing/); await p.locator('.ar-panel').waitFor(); await clear(p); await p.waitForTimeout(1200);
        await press(p, /Watch replay/); await p.waitForTimeout(4000); await snap(p, 'replay'); const x = p.getByRole('button', { name: /Close|Back to the report|Exit/i }).first(); if (await x.count()) await x.click();
      }
      await press(p, /Back to the workshop|Workshop/); await p.locator('.ws-inspector').waitFor(); await clear(p);
    }
    await press(p, 'Logbook'); await p.locator('[class*=lb-]').first().waitFor(); await p.waitForTimeout(2500); const text = await p.locator('body').innerText(); must(/Marmalade/.test(text), 'logbook lists the flights'); await snap(p, 'logbook');
    await p.reload({ waitUntil: 'domcontentloaded' }); await press(p, 'Logbook'); await p.waitForTimeout(2500); must(/Marmalade/.test(await p.locator('body').innerText()), 'flights survive a reload'); await p.close();

    if (opt('walk', false)) {
      const q = await open('?debug&manual'); await q.waitForFunction(() => window.__apogee?.shell().booted, null, { polling: 500 }); const run = (f, a) => q.evaluate(f, a); await run(async () => { await __apogee.field('coast'); __apogee.step(1); });
      const go = async (what, want) => { const r = await run(async (w) => { const A = __apogee, F = A.game.site.flow, D = F.d, s = w === 'rack' ? D.rack.position : w === 'stand' ? D.stand.position : w === 'rail' ? F.railFoot : F.bestSpot(); const d = await A.walkTo(s.x + 1.2, s.z + 0.8); A.step(0.5); const P = A.game.site.player.pos, g = D.world.heightAt(P.x, P.z); return { d, prompt: A.get().prompt?.text, lift: P.y - g }; }, what); must(r.d < 0.6 && Math.abs(r.lift) < 0.05, `walked to the ${what}, feet on the ground`); must(want.test(r.prompt || ''), `prompt reads "${r.prompt}"`); await run(() => { __apogee.use(); __apogee.step(1.4); }); await snap(q, 'walk-' + what); };
      await go('rack', /Pick up/); await go('spot', /Plant/); await run(() => __apogee.step(2)); must((await run(() => __apogee.get().fieldStep)) === 'aimRail', 'aiming'); await run(() => { __apogee.use(); __apogee.step(0.5); }); await go('stand', /Lift/); await go('rail', /Slide/); await run(() => __apogee.step(5)); must((await run(() => __apogee.get().fieldStep)) === 'walkBack', 'rocket is on the rail'); await run(async () => { const A = __apogee, f = A.game.site.flow.railFoot; for (let i = 0; i < 6 && A.get().fieldStep !== 'ready'; i++) await A.walkTo(f.x + 6, f.z + 15 + i * 12); A.step(0.5); }); must((await run(() => __apogee.get().fieldStep)) === 'ready', 'walked clear, ready to launch'); await q.close();
    }
  } catch (e) { bad.push('FAILED: ' + String(e.stack || e).slice(0, 900)); for (const c of b.contexts()) for (const p of c.pages()) try { await p.screenshot({ path: `${SHOTS || '/tmp'}/e2e-fail.png`, timeout: 60000 }); console.log((await p.locator('body').innerText()).slice(0, 800)); } catch { /* page gone */ } }
  await b.close(); console.log(bad.length ? 'RED\n' + [...new Set(bad)].join('\n') : 'GREEN'); process.exit(bad.length ? 1 : 0);
})();
