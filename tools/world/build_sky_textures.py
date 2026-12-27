#!/usr/bin/env python3
"""The twelve photographed materials of the islands (Poly Haven, CC0), stacked in two tall pictures for a texture array.
 usage: build_sky_textures.py <folder with <id>_diff/_nor_gl/_disp/_arm .jpg at 1k>
 -> public/assets/sky/ground_c.webp  colour, brought to the brightness the islands are lit for, with its small shadows
 -> public/assets/sky/ground_n.webp  r,g = normal, b = height"""
import sys, os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
IN = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'sky')
#        id, wanted average (linear), how much of its own colour variation to keep, contrast
L = [('rocky_terrain_02', (.145, .225, .045), .8, 1.0), ('forrest_ground_01', (.105, .115, .045), .8, 1.1), ('sand_01', (.60, .485, .31), .6, .85), ('marble_cliff_03', (.29, .255, .21), .55, 1.05),
     ('aerial_rocks_02', (.17, .185, .085), .8, 1.0), ('red_mud_stones', (.47, .19, .085), .8, 1.0), ('cliff_side', (.47, .215, .105), 1.0, 1.1), ('snow_02', (.80, .85, .93), .3, .3),
     ('marble_cliff_02', (.092, .084, .083), .35, 1.1), ('terrain_red_01', (.105, .085, .078), .5, 1.0), ('rock_ground', (.25, .225, .195), .7, 1.0), ('marble_cliff_06', (.30, .295, .295), .3, 1.0)]
lin = lambda a: np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4); srgb = lambda a: np.where(a <= .0031308, a*12.92, 1.055*np.maximum(a, 1e-9)**(1/2.4)-.055)
C, N = [], []
for id, want, chroma, con in L:
    rd = lambda m: np.asarray(Image.open(f'{IN}/{id}_{m}.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float64)/255
    c = np.maximum(lin(rd('diff')), .002); ao = rd('arm')[..., 0]; lum = c@[.3, .5, .2]
    lo = np.stack([gaussian_filter(c[..., i], 90, mode='wrap') for i in range(3)], -1); c = c/lo*lo.mean((0, 1))*.75+c*.25   # no dark corner that would show as a repeating patch
    lum = c@[.3, .5, .2]; m = lum.mean(); avg = c.mean((0, 1)); w = np.array(want); own = (c/lum[..., None])/(avg/m); rel = (lum/m)**con; rel /= rel.mean()
    o = w*rel[..., None]*(1+(own-1)*chroma)*(.45+.55*ao[..., None]**1.3); o *= w.mean()/o.mean(); C.append((srgb(np.clip(o, 0, 1))*255+.5).astype(np.uint8))
    n = rd('nor_gl'); h = rd('disp')[..., 0]; h = h-gaussian_filter(h, 120, mode='wrap'); a, b = np.percentile(h, [1, 99]); h = np.clip((h-a)/(b-a), 0, 1); N.append((np.dstack([n[..., 0], n[..., 1], h])*255+.5).astype(np.uint8)); print(id, o.mean((0, 1)).round(3))
Image.fromarray(np.vstack(C)).save(f'{OUT}/ground_c.webp', quality=88, method=6); Image.fromarray(np.vstack(N)).save(f'{OUT}/ground_n.webp', quality=82, method=6)
