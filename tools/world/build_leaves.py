#!/usr/bin/env python3
"""Leaf cards for the garden and the jungle. Needs tools/world/fetch.py model 1k pachira_aquatica_01 island_tree_02 first.
 -> sprites/leaf_clump.webp  two round clumps side by side, drawn from scanned leaves (Poly Haven, CC0)
 -> sprites/banana_leaf.webp drawn here"""
import os, json, math, random, numpy as np, numba as nb
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); M = R+'/.asset-cache/ph/model'; OUT = R+'/public/assets/world/sprites'
def bleed(a):
    rgb = a[..., :3]*(a[..., 3:]/255.); w = a[..., 3]/255.; acc = rgb.copy(); aw = w.copy()
    for r in (2, 6, 18, 60):
        b = np.stack([gaussian_filter(rgb[..., i], r) for i in range(3)], -1); bw = gaussian_filter(w, r); k = 1-np.clip(aw*8, 0, 1); acc += b*k[..., None]; aw += bw*k
    c = acc/np.maximum(aw, 1e-4)[..., None]; return Image.fromarray(np.dstack([c.clip(0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')
def load(mid, pick, mat):
    g = json.load(open(f'{M}/{mid}/{mid}.gltf')); bins = [np.fromfile(f"{M}/{mid}/{b['uri']}", np.uint8) for b in g['buffers']]; T = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; t = T[a['componentType']]; o = v.get('byteOffset', 0)+a.get('byteOffset', 0); return np.frombuffer(bins[v['buffer']][o:o+a['count']*n*np.dtype(t).itemsize].tobytes(), t).reshape(-1, n)
    for n in g['nodes']:
        if n.get('name') == pick:
            for p in g['meshes'][n['mesh']]['primitives']:
                if g['materials'][p['material']]['name'] == mat: return acc(p['attributes']['POSITION']).astype(np.float64), acc(p['attributes']['TEXCOORD_0']).astype(np.float64), acc(p['attributes']['NORMAL']).astype(np.float64), acc(p['indices']).reshape(-1, 3).astype(np.int64)
@nb.njit(fastmath=True)
def raster(P, U, NZ, I, tex, img, zb):
    H, W = zb.shape; th, tw = tex.shape[:2]
    for t in range(I.shape[0]):
        a, b, c = I[t]; x0, y0, x1, y1, x2, y2 = P[a, 0], P[a, 1], P[b, 0], P[b, 1], P[c, 0], P[c, 1]; d = (x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if abs(d) < 1e-9: continue
        for y in range(max(0, int(min(y0, y1, y2))), min(H-1, int(max(y0, y1, y2))+1)+1):
            for x in range(max(0, int(min(x0, x1, x2))), min(W-1, int(max(x0, x1, x2))+1)+1):
                w1 = ((x+.5-x0)*(y2-y0)-(x2-x0)*(y+.5-y0))/d; w2 = ((x1-x0)*(y+.5-y0)-(x+.5-x0)*(y1-y0))/d; w0 = 1-w1-w2
                if w0 < 0 or w1 < 0 or w2 < 0: continue
                z = w0*P[a, 2]+w1*P[b, 2]+w2*P[c, 2]
                if z <= zb[y, x]: continue
                u = (w0*U[a, 0]+w1*U[b, 0]+w2*U[c, 0]) % 1.; v = (w0*U[a, 1]+w1*U[b, 1]+w2*U[c, 1]) % 1.; q = tex[int(v*th) % th, int(u*tw) % tw]
                if q[3] < 110: continue
                zb[y, x] = z; k = .72+.28*abs(w0*NZ[a]+w1*NZ[b]+w2*NZ[c]); img[y, x, 0] = q[0]*k; img[y, x, 1] = q[1]*k; img[y, x, 2] = q[2]*k; img[y, x, 3] = 255
def rot(r):
    q = r.normal(size=4); q /= np.linalg.norm(q); w, x, y, z = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def clump(src, tex, n, size, seed, S=1024):
    P, U, N, I = src; c = (P.min(0)+P.max(0))/2; P = (P-c)/np.abs(P-c).max(); r = np.random.default_rng(seed); img = np.zeros((S, S, 4), np.float32); zb = np.full((S, S), -1e9)
    for k in range(n):
        a = r.uniform(0, 6.283); d = math.sqrt(r.uniform(0, 1))*(1-size)*.98; m = rot(r); Q = P@m.T*size*r.uniform(.8, 1.1); Q[:, 0] += math.cos(a)*d; Q[:, 1] += math.sin(a)*d; Q[:, 2] += r.uniform(-.3, .3)+(1-d)*.5; s = Q.copy(); s[:, 0] = (Q[:, 0]*.5+.5)*S; s[:, 1] = (.5-Q[:, 1]*.5)*S; raster(s, U, (N@m.T)[:, 2], I, tex, img, zb)
    z = np.where(img[..., 3] > 0, zb, np.nan); lo, hi = np.nanpercentile(z, [3, 97]); img[..., :3] *= (.42+.66*np.clip((np.nan_to_num(z, nan=lo)-lo)/(hi-lo), 0, 1))[..., None]
    ys, xs = np.nonzero(img[..., 3] > 0); y0, y1, x0, x1 = *np.percentile(ys, [.6, 99.4]).astype(int), *np.percentile(xs, [.6, 99.4]).astype(int); f = img[y0:y1, x0:x1].copy(); f[..., :3] *= f[..., 3:]/255; f = np.stack([np.asarray(Image.fromarray(f[..., i]).resize((S-24, S-24), Image.LANCZOS)) for i in range(4)], -1).clip(0, 255); f = np.pad(f, ((12, 12), (12, 12), (0, 0))); f = f.reshape(S//2, 2, S//2, 2, 4).mean((1, 3)); f[..., :3] /= np.maximum(f[..., 3:]/255, 1e-3); print('cover %.2f' % (f[..., 3] > 127).mean()); return f
def tex(mid, col, al):
    c = Image.open(f'{M}/{mid}/{col}').convert('RGB'); a = Image.open(f'{M}/{mid}/{al}').convert('L').resize(c.size) if al else None; return np.dstack([np.asarray(c), np.asarray(a) if a else np.full(c.size[::-1], 255)]).astype(np.float32)
if __name__ == '__main__':
    import sys
    tx = lambda mid, m: tex(mid, *m)
    p = clump(load('pachira_aquatica_01', 'pachira_aquatica_01_leaves_d', 'pachira_aquatica_01_leaves'), tx('pachira_aquatica_01', PA:=('textures/pachira_aquatica_01_leaves_diff_1k.jpg', next((f for f in os.listdir(M+'/pachira_aquatica_01') if 'alpha' in f.lower() and 'lea' in f.lower()), None))), 15, .58, 3)
    i = clump(load('island_tree_02', 'island_tree_02_LOD0', 'island_tree_02_leaves'), tx('island_tree_02', ('textures/island_tree_02_leaves_diff_1k.jpg', next((f for f in os.listdir(M+'/island_tree_02') if 'alpha' in f.lower() and 'lea' in f.lower()), None))), 3, .8, 5)
    def norm(a, want):   # same brightness for both, so one tint serves
        w = a[..., 3] > 127; m = a[..., :3][w].mean(0); a = a.copy(); a[..., :3] = (a[..., :3]*(np.array(want)/m)**.75).clip(0, 255); return a
    bleed(np.concatenate([norm(p, (74, 112, 40)), norm(i, (92, 126, 44))], 1)).save(f'{OUT}/leaf_clump.webp', quality=84, method=6, exact=True)
    # banana leaf: stem at the left, tip at the right, a few tears down to the rib
    W, H = 2048, 640; r = random.Random(6); c = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(c); half = lambda t: H*.47*(1-max(0, 1-t/.26)**2.3)*(1-max(0, (t-.55)/.45)**2.6)**.7 if t > 0 else 0
    tears = {s: [(r.uniform(.12, .95), r.uniform(.004, .016), r.uniform(.25, .95)) for _ in range(9)] for s in (-1, 1)}
    n = 520
    for s in (-1, 1):
        for q in range(n):
            t = .035+q/n*.96; w = half(t); 
            if w < 2: continue
            v = .92+.10*math.sin(q*.9)+.07*math.sin(q*.23+s)+r.uniform(-.03, .03); reach = 1.
            for (a, b, k) in tears[s]:
                if abs(t-a) < b: reach = min(reach, 1-k*(1-abs(t-a)/b)**.5)
            m = 10; sl = 64
            for j in range(m):
                u0, u1 = j/m*reach, (j+1)/m*reach; sh = v*(1.10-.24*abs(j/m-.35)); e = max(0, (j/m-.86))*2.4; col = (int((96+e*90)*sh), int((146+e*20)*sh), int(44*sh)); x = t*W
                d.polygon([(x+u0*sl, H/2+s*w*u0), (x+W/n*1.15+u0*sl, H/2+s*w*u0), (x+W/n*1.15+u1*sl, H/2+s*w*u1), (x+u1*sl, H/2+s*w*u1)], fill=tuple(min(255, k) for k in col)+(255,))
    for q in range(200): x = W*.985*q/200; w = 13*(1-q/210)+2; d.rectangle([x, H/2-w, x+W/200, H/2+w], fill=(176, 194, 98, 255))
    bleed(np.asarray(c.resize((1024, 320), Image.LANCZOS)).astype(np.float32)).save(f'{OUT}/banana_leaf.webp', quality=84, method=6, exact=True)
