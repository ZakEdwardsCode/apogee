"""Grows eight clouds as real volumes, lets light sink into them from above, the right and the left, and paints each to a picture.
R lit from above, G from the right, B from the left, A how thick. The game mixes the three by where the sun is.  python3 build_sky_clouds.py out.webp"""
import sys, numpy as np
from scipy.ndimage import zoom, gaussian_filter
from PIL import Image
W, H, D = 384, 240, 192
def noise(sx, sy, sz):  # smooth lattice noise, 0..1
    g = rng.random((sy + 3, sx + 3, sz + 3)).astype(np.float32)
    z = zoom(g, ((H) / sy, (W) / sx, (D) / sz), order=2 if sx < 40 else 1)
    return z[:H, :W, :D]
def cloud(kind):
    global rng; rng = np.random.default_rng(11 + kind)
    y, x, z = np.meshgrid(np.linspace(1, -1, H, dtype=np.float32) * H / W, np.linspace(-1, 1, W, dtype=np.float32), np.linspace(-1, 1, D, dtype=np.float32) * D / W, indexing='ij')
    field = np.full(x.shape, -9, np.float32); foot = -.40
    if kind < 4:  # a whole cloud: flat foot, heaped towers
        n = 34; two = rng.uniform(-.35, .35)
        for i in range(n):
            u = rng.uniform(-.72, .72); hump = max(0, 1 - abs(u - two) * 1.9); r = rng.uniform(.09, .15) + .10 * hump; cy = foot + r * .55 + rng.random() ** 1.3 * hump * .52; cz = rng.uniform(-.24, .24) * (1 - abs(u))
            field = np.maximum(field, 1 - np.sqrt((x - u) ** 2 + ((y - cy) * 1.06) ** 2 + (z - cz) ** 2) / r) if i == 0 else np.logaddexp(field * 9, (1 - np.sqrt((x - u) ** 2 + ((y - cy) * 1.06) ** 2 + (z - cz) ** 2) / r) * 9) / 9
    else:         # one heap on its own, to give the big ones depth as you fly by
        for i in range(14):
            a = rng.uniform(0, 6.28); q = rng.random() ** .6 * .34; r = rng.uniform(.10, .20)
            f = 1 - np.sqrt((x - np.cos(a) * q * 1.3) ** 2 + (y + .06 - np.sin(a) * q * .7) ** 2 + (z - rng.uniform(-.2, .2)) ** 2) / r
            field = f if i == 0 else np.logaddexp(field * 9, f * 9) / 9
    bill = lambda n: 1 - np.abs(n * 2 - 1)
    e = bill(noise(9, 6, 5)) * .5 + bill(noise(20, 13, 10)) * .27 + bill(noise(44, 28, 22)) * .17 + noise(96, 60, 48) * .12
    d = field * 1.25 + (e - .47) * 1.95
    if kind < 4: d -= np.clip((foot + .05 - y) * 14, 0, 3) * (.7 + .6 * noise(14, 3, 8))
    edge = np.minimum(np.minimum(1 - np.abs(x), (H / W - np.abs(y))), D / W - np.abs(z)); d = np.minimum(d, edge * 14 - .5)
    d = np.clip(d * 1.9, 0, 1) ** 1.4
    s = 30.0 / W
    def lit(c): return .62 * np.exp(-c * s * 1.1) + .38 * np.exp(-c * s * .22)
    top = lit(np.cumsum(d, 0)); right = lit(np.cumsum(d[:, ::-1], 1)[:, ::-1]); left = lit(np.cumsum(d, 1))
    t = np.exp(-np.cumsum(d, 2) * s * 1.25); before = np.concatenate([np.ones_like(t[:, :, :1]), t[:, :, :-1]], 2); w = before - t; a = w.sum(2)
    ch = [(q * w).sum(2) / np.maximum(a, 1e-3) for q in (top, right, left)]
    m = a > .02
    for i in range(3):  # carry the edge colour out past the edge
        k = gaussian_filter(m.astype(np.float32), 6) + 1e-3; ch[i] = np.where(m, ch[i], gaussian_filter(np.where(m, ch[i], 0), 6) / k)
    print(kind, 'cover', a.mean().round(3), 'top', ch[0][m].min().round(2), ch[0][m].max().round(2)); return np.stack(ch + [a], 2)
sheet = np.zeros((4 * 320, 2 * 512, 4), np.uint8)
from multiprocessing import Pool
for k, got in enumerate(Pool(4).imap(cloud, range(8))):
    p = Image.fromarray((np.clip(got, 0, 1) * 255).astype(np.uint8), 'RGBA').resize((512, 320), Image.LANCZOS); c = k // 4; r = k % 4; sheet[r * 320:r * 320 + 320, c * 512:c * 512 + 512] = np.asarray(p)
Image.fromarray(sheet, 'RGBA').save(sys.argv[1], quality=90, method=6, exact=True); Image.fromarray(sheet, 'RGBA').save(sys.argv[2]) if len(sys.argv) > 2 else None
