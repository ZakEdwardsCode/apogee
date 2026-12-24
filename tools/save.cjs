// Two devices, one save code, real taps: node tools/save.cjs [url]
const { chromium } = require('playwright'), URL0 = (process.argv[2] || 'http://localhost:5311/') + '?debug&manual', T0 = Date.now(), log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0).padStart(4) + 's', ...a), bad = [];
const must = (ok, t) => { log(ok ? 'ok ' : 'BAD', t); if (!ok) bad.push(t); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const device = async (name, w, h, career) => { const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true }), p = await c.newPage(); p.setDefaultTimeout(60000); p.on('pageerror', (e) => bad.push(name + ' ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/GPU|GL Driver|404|409/.test(m.text())) bad.push(name + ' ' + m.text().slice(0, 200)); });
    await p.addInitScript((q) => { if (location.protocol === 'about:') return; localStorage.setItem('apogee.settings', JSON.stringify({ quality: 'low', volume: 0, music: 0 })); if (q && !localStorage.getItem('apogee.career.v1')) localStorage.setItem('apogee.career.v1', JSON.stringify(q)); }, career); await p.goto(URL0, { waitUntil: 'domcontentloaded' }); return { c, p, tap: async (n, exact = true) => { await p.getByRole('button', { name: n, exact }).first().tap(); } }; };
  const cash = async (d, v, t) => { const ok = await d.p.waitForFunction((q) => { try { return JSON.parse(localStorage.getItem('apogee.career.v1')).cash === q; } catch { return false; } }, v, { timeout: 60000 }).then(() => true, () => false); must(ok, t); };
  try {
    const [A, B] = await Promise.all([device('phone', 390, 780, { company: 'Test Rockets', cash: 512, day: 4, read: ['hello'], launches: 3 }), device('xbox', 960, 600)]);
    await A.tap('Save code'); await A.tap('Get my save code'); const code = (await A.p.locator('.aa-code').innerText()).trim(); must(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), 'the phone got a code'); await A.p.keyboard.press('Escape');
    await B.tap('Save code'); await B.p.locator('.aa-enter input').fill('ABCD-2222'); await B.tap('Use it'); must(await B.p.getByText('No game has that code', { exact: false }).waitFor().then(() => true, () => false), 'a wrong code is turned away');
    await B.p.locator('.aa-enter input').fill(code.toLowerCase()); await B.tap('Use it'); await cash(B, 512, 'the other device has the same company'); await B.tap('Carry on'); await B.p.locator('.hq-cash').waitFor();
    // spend money there, and see it here
    await B.p.getByRole('tab', { name: 'Base' }).tap(); await B.p.getByRole('button', { name: /^Build/ }).first().tap(); const left = Number((await B.p.locator('.hq-cash b').innerText()).replace(/\D/g, '')); must(left < 512, `built something, £${left} left`);
    await B.p.waitForFunction(() => JSON.parse(localStorage.getItem('apogee.cloud')).rev > 1, null, { timeout: 55000 }); await A.p.reload({ waitUntil: 'domcontentloaded' }); await cash(A, left, 'the phone caught up by itself');
    // both move on without a connection
    await A.p.waitForTimeout(500); await A.p.evaluate(() => { const k = 'apogee.career.v1', c = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...c, cash: 77 })); }); await A.p.goto('about:blank'); await B.p.evaluate(() => { const k = 'apogee.career.v1', c = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...c, cash: 99 })); }); await B.p.reload({ waitUntil: 'domcontentloaded' }); await B.p.waitForFunction(() => JSON.parse(localStorage.getItem('apogee.cloud')).rev > 2, null, { timeout: 55000 });
    await A.p.goto(URL0, { waitUntil: 'domcontentloaded' }); await A.p.getByText('Which game do you want to keep?').waitFor(); must(true, 'asked which one to keep'); await A.p.waitForTimeout(500); await A.tap('Keep the other'); await cash(A, 99, 'kept the one that was picked'); must(await A.p.getByText('Which game').waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false), 'and the question went away');
  } catch (e) { bad.push(String(e.stack || e).slice(0, 600)); }
  await b.close(); console.log(bad.length ? 'RED\n' + bad.join('\n') : 'GREEN'); process.exit(bad.length ? 1 : 0);
})();
