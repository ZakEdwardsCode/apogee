"""python build_far.py  -> sprites/fir_far.webp, palm_far.webp (needs the dev server on 5451: npx vite --config dev/world.vite.config.ts --port 5451 and node+playwright)"""
import subprocess, json, base64, io, os, sys
import numpy as np, scipy.ndimage as nd
from PIL import Image
ROOT = os.path.abspath(os.path.dirname(__file__)+'/../..'); JS = r"""
const { chromium } = require('playwright'); (async () => { const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] }); try { const p = await b.newPage(); p.setDefaultTimeout(300000); p.on('pageerror', e => console.error(e.message)); await p.goto('http://localhost:5451/dev/world-bake.html'); await p.waitForFunction(() => window.__ready); const o = {}; for (const k of (process.env.KINDS||'fir,palm,broad').split(',')) o[k] = await p.evaluate(k => window.__bake(k), k); process.stdout.write(JSON.stringify(o)); } finally { await b.close(); } })();"""
env = dict(os.environ, NODE_PATH=subprocess.check_output(['npm', 'root', '-g'], text=True).strip())
o = json.loads(subprocess.run(['node', '-e', JS], capture_output=True, text=True, env=env, check=True).stdout)
im = lambda s: Image.open(io.BytesIO(base64.b64decode(s.split(',')[1]))).convert('RGB')
for k, (c, m) in o.items():
    c = np.asarray(im(c)).astype(float); m = np.asarray(im(m)).astype(float)[..., 0]/255; w = nd.gaussian_filter(m, 6)+1e-4; bl = np.stack([nd.gaussian_filter(c[..., i]*m, 6)/w for i in range(3)], -1); c = np.where(m[..., None] > .5, c, np.where(w[..., None] > .01, bl, c))
    f = lambda a: a.reshape(a.shape[0]//2, 2, a.shape[1]//2, 2, *a.shape[2:]).mean((1, 3)); rgba = np.dstack([f(c), f(m)*255]).clip(0, 255).astype(np.uint8); Image.fromarray(rgba).save(f'{ROOT}/public/assets/world/sprites/{k}_far.webp', quality=88, method=6, exact=True)
    v = np.full(rgba.shape[:2]+(3,), 200.); a = rgba[..., 3:]/255; Image.fromarray((rgba[..., :3]*a+v*(1-a)).astype(np.uint8)).save(f'{ROOT}/.asset-cache/prev/{k}_far.jpg')
