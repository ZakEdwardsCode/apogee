#!/usr/bin/env python3
"""Composes the fir branch card from scanned twigs and draws the palm frond card. -> public/assets/world/sprites"""
import os, math, random, numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); M = R+'/.asset-cache/ph/model'; OUT = R+'/public/assets/world/sprites'; os.makedirs(OUT, exist_ok=True)
def bleed(im, it=24):   # push colour out under transparent texels so mips do not go black
    a = np.asarray(im).astype(np.float32); rgb = a[..., :3]*(a[..., 3:]/255); w = a[..., 3]/255; acc = rgb.copy(); aw = w.copy()
    for r in (2, 6, 18, 60):
        b = np.stack([gaussian_filter(rgb[..., i], r) for i in range(3)], -1); bw = gaussian_filter(w, r)
        k = (1-np.clip(aw*8, 0, 1)); acc += b*k[..., None]; aw += bw*k
    c = acc/np.maximum(aw, 1e-4)[..., None]; mean = rgb.sum((0, 1))/w.sum(); c = np.where(aw[..., None] > 1e-3, c, mean); return Image.fromarray(np.dstack([c.clip(0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')
# ---- fir branch
d = Image.open(f'{M}/fir_sapling_medium/textures/fir_sapling_medium_twigs_diff_1k.jpg').convert('RGB'); al = Image.open(f'{M}/fir_sapling_medium/alpha_twigs_alpha.png').convert('L').resize(d.size); d.putalpha(al)
k = d.size[0]/420   # sheet coordinates measured on a 420 px thumbnail: (x0, y0, x1, y1), stem end at the bottom
TW = [d.crop(tuple(int(v*k) for v in b)) for b in [(127, 170, 270, 326), (265, 190, 402, 350), (274, 18, 395, 156), (78, 20, 176, 132)]]
random.seed(4); W, H = 1536, 1024; c = Image.new('RGBA', (W, H)); dr = ImageDraw.Draw(c); dr.line([(0, H/2), (W*.93, H/2)], fill=(84, 66, 46, 255), width=13)
items = []
for i in range(26):
    t = (i+.5)/26; x = W*(.03+.90*t); L = H*.56*(1-t)**.62*(.55+.45*min(1, t*5+.25)); s = 1 if i % 2 else -1; items.append((x, L, s*(62-20*t)+random.uniform(-7, 7)))
for j in range(14): x = W*(.05+.9*random.random()); items.append((x, H*.30*(1-x/W)+H*.06, random.uniform(-38, 38)))
items.append((W*.80, H*.30, 0)); random.shuffle(items)
for x, L, a in items:
    t = TW[random.randrange(4)]; s = L/t.size[1]; t = t.resize((max(2, int(t.size[0]*s)), max(2, int(L))), Image.LANCZOS); sz = int(L*2.6)+8; q = Image.new('RGBA', (sz, sz)); q.alpha_composite(t, (sz//2-t.size[0]//2, sz//2-t.size[1])); q = q.rotate(-90+a, Image.BICUBIC)
    b = random.uniform(.78, 1.15); r, g, bl, aa = q.split(); q = Image.merge('RGBA', [r.point(lambda v: min(255, int(v*b))), g.point(lambda v: min(255, int(v*b*1.03))), bl.point(lambda v: min(255, int(v*b))), aa])
    X, Y = int(x-sz/2), int(H/2-sz/2); full = Image.new('RGBA', (W, H)); full.paste(q, (X, Y)); c = Image.alpha_composite(c, full)
c = c.resize((768, 512), Image.LANCZOS); bleed(c).save(f'{OUT}/fir_branch.webp', quality=84, method=6, exact=True)
# ---- palm frond
S = 2; W, H = 2048*S//2, 800*S//2; random.seed(9)
def frond(cols, name, dead=False):
    c = Image.new('RGBA', (W, H)); dr = ImageDraw.Draw(c); N = 78
    order = [(i, s) for i in range(N) for s in (-1, 1)]; random.shuffle(order)
    for i, s in order:
        t = i/(N-1); x0 = W*(.10+.86*t); L = H*.5*(.42+.75*math.sin(math.pi*min(1, .16+t*.80))**.8)*(1 if t < .9 else 1-.35*(t-.9)*10); a = math.radians(66-42*t+random.uniform(-6, 6)); L *= random.uniform(.86, 1.02); L = min(L, H*.49/max(.2, math.sin(a))) if not dead else L*random.uniform(.5, .9)
        base = cols[random.randrange(len(cols))]; b = random.uniform(.80, 1.15); w = H*.0145*(1.25-.5*t); n = 16; pts = []; bend = random.uniform(.02, .20)
        for q in range(n+1):
            u = q/n; aa = a*(1-bend*u); pts.append((x0+math.cos(aa)*L*u, H/2+s*math.sin(aa)*L*u, w*(min(1, u*7+.45))*(1-u**2.4)))
        for q in range(n):
            (xa, ya, wa), (xb, yb, wb) = pts[q], pts[q+1]; nx, ny = -(yb-ya), xb-xa; l = math.hypot(nx, ny) or 1; nx /= l; ny /= l; u = q/n; g = b*(.72+.42*u)
            for side, m in ((1, 1.10), (-1, .84)):
                col = tuple(int(max(0, min(255, v*g*m))) for v in base); dr.polygon([(xa, ya), (xb, yb), (xb+nx*wb*side, yb+ny*wb*side), (xa+nx*wa*side, ya+ny*wa*side)], fill=col+(255,))
        dr.line([(p[0], p[1]) for p in pts[:-3]], fill=tuple(int(min(255, v*b*1.35+14)) for v in base)+(255,), width=3)
    for q in range(100): x = W*.97*q/100; w = H*.017*(1-q/100)+3; dr.rectangle([x, H/2-w, x+W*.0099, H/2+w], fill=tuple(int(v) for v in ((150, 158, 74) if not dead else (140, 104, 62)))+(255,))
    c = c.resize((1024, 400), Image.LANCZOS); c = bleed(c); c.save(f'{OUT}/{name}.webp', quality=84, method=6, exact=True)
frond([(92, 138, 38), (112, 156, 46), (78, 124, 34), (134, 168, 58), (100, 146, 40)], 'palm_frond'); frond([(150, 112, 62), (168, 130, 78), (128, 92, 52)], 'palm_dead', True)
