// Reads the noise the game used to make on the graphics chip and keeps it as a file: node tools/bake-noise.cjs <url of a build with ?debug>
const { chromium } = require('playwright'), zlib = require('zlib'), fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.setDefaultTimeout(100000);
  await p.goto(process.argv[2]); await p.waitForFunction(() => window.__apogee?.ready?.());
  const get = (what) => p.evaluate(async (w) => {
    const e = window.__apogee.game.engine, r = e.renderer, gl = r.getContext(), n = e.environment.noise, t = r.properties.get(w === 'vol' ? n.vol : n.flat).__webglTexture, N = w === 'vol' ? 128 : 512, D = w === 'vol' ? 128 : 1;
    const out = new Uint8Array(N * N * 4 * D), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    for (let i = 0; i < D; i++) { if (w === 'vol') gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('fb'); const q = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, q); out.set(q, i * N * N * 4); }
    let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000)); return btoa(s);
  }, what);
  // each channel on its own, as steps from its neighbour: packs far smaller and comes back exactly
  const vol = Buffer.from(await get('vol'), 'base64'), flat = Buffer.from(await get('flat'), 'base64'), all = Buffer.concat([vol, flat]), n = all.length / 4, out = Buffer.alloc(all.length);
  for (let c = 0; c < 4; c++) { let last = 0; for (let i = 0; i < n; i++) { const v = all[i * 4 + c]; out[c * n + i] = v - last; last = v; } }
  const z = zlib.gzipSync(out, { level: 9 }); fs.writeFileSync('public/assets/render/noise.bin', z); console.log('raw', all.length, 'packed', z.length, 'sample', [...all.subarray(4e6, 4e6 + 8)]); await b.close();
})();
