#!/usr/bin/env python3
"""The console's own pictures: twice as sharp as the website's, in the format its graphics chip reads directly (BC7), every size of each worked out here.
 Four times the detail in a quarter of the memory of plain pictures, and quicker to draw. Needs: pip install etcpak numpy pillow scipy
 usage: build_console.py <folder with <id>_diff/_nor_gl/_disp/_arm .jpg at 2k>
 -> public/assets/big/<set>_<c|n>_<layer>.bin  gzip of every size, largest first. Recipes are those of build_sky_textures.py and build_sky_materials.py"""
import sys, os, re, gzip, numpy as np, etcpak
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
from scipy.ndimage import gaussian_filter
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'big'); S = 2048
def recipe(f):  # the list of materials, read from the script that makes the website's pictures, so the two never drift apart
    t = open(os.path.join(HERE, f)).read(); return eval(re.search(r'^L = (\[.*?\)\])$', t, re.S | re.M).group(1))
lin = lambda a: np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4); srgb = lambda a: np.where(a <= .0031308, a*12.92, 1.055*np.maximum(a, 1e-9)**(1/2.4)-.055)
half = lambda a: (a[::2, ::2]+a[1::2, ::2]+a[::2, 1::2]+a[1::2, 1::2])/4
blur = lambda a, s: gaussian_filter(a[::4, ::4], s/4, mode='wrap').repeat(4, 0).repeat(4, 1)
def save(name, a, colour):
    out = []; m = a
    while True:
        p = srgb(np.clip(m, 0, 1)) if colour else np.clip(m, 0, 1); q = np.dstack([p, np.ones(p.shape[:2])]); q = (q*255+.5).astype(np.uint8)
        if q.shape[0] < 4: q = q.repeat(4//q.shape[0], 0).repeat(4//q.shape[1], 1)
        out.append(etcpak.compress_bc7(q.tobytes(), q.shape[1], q.shape[0]))
        if m.shape[0] == 1: break
        m = half(m)
        if not colour and '_n_' in name:
            v = m[..., :2]*2-1; k = np.maximum(1, np.sqrt((v**2).sum(-1, keepdims=True))); m = np.dstack([v/k*.5+.5, m[..., 2:]])
    b = gzip.compress(b''.join(out), 9, mtime=0); open(f'{OUT}/{name}.bin', 'wb').write(b); return len(b)
def one(job):
    IN, kind, i, r = job; id = r[0]; rd = lambda m: np.asarray(Image.open(f'{IN}/{id}_{m}.jpg').convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32)/255
    c = np.maximum(lin(rd('diff')), .002); arm = rd('arm'); k = S/1024; n = rd('nor_gl')
    lo = np.stack([blur(c[..., j], (90 if kind == 'ground' else 160)*k) for j in range(3)], -1); mix = .75 if kind == 'ground' else .7; c = c/lo*lo.mean((0, 1))*mix+c*(1-mix); lum = c@np.float32([.3, .5, .2]); m = lum.mean(); avg = c.mean((0, 1)); own = (c/lum[..., None])/(avg/m)
    if kind == 'ground':
        _, want, chroma, con = r; w = np.float32(want); rel = (lum/m)**con; rel /= rel.mean(); o = w*rel[..., None]*(1+(own-1)*chroma)*(.45+.55*arm[..., :1]**1.3); o *= w.mean()/o.mean()
        h = rd('disp')[..., 0]; h = h-blur(h, 120*k); a, b = np.percentile(h, [1, 99]); third = np.clip((h-a)/(b-a), 0, 1)
    else:
        _, chroma, con = r; rel = (lum/m)**con*(.4+.6*arm[..., 0]**1.4); rel /= rel.mean(); o = rel[..., None]*(1+(own-1)*chroma)*.42; third = arm[..., 1]
    return id, save(f'{kind}_c_{i:02d}', o, True)+save(f'{kind}_n_{i:02d}', np.dstack([n[..., :2], third]), False)
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); IN = sys.argv[1]; jobs = [(IN, k, i, r) for k, f in (('ground', 'build_sky_textures.py'), ('built', 'build_sky_materials.py')) for i, r in enumerate(recipe(f))]
    with ProcessPoolExecutor(4) as ex:
        t = 0
        for id, n in ex.map(one, jobs): t += n; print(id, n >> 10, 'KB', flush=True)
    print('all', t >> 20, 'MB')
