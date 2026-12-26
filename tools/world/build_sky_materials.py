#!/usr/bin/env python3
"""What the buildings are made of (Poly Haven, CC0), as two tall pictures for a texture array.
 usage: build_sky_materials.py <folder with <id>_diff/_nor_gl/_arm .jpg at 1k>
 -> public/assets/sky/built_c.webp  colour relative to its own average, so one plaster can be any paint (1024 a side)
 -> public/assets/sky/built_n.webp  r,g = normal, b = roughness (512 a side)"""
import sys, os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
IN = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'sky')
#     id, how much of its own colour to keep, contrast
L = [('painted_plaster_wall', .5, 2.2), ('brown_planks_09', .5, 1.1), ('blue_metal_plate', .1, 1.0), ('rustic_stone_wall_02', .8, .9), ('rough_linen', .3, 1.0), ('clay_roof_tiles_02', .5, .75), ('concrete_layers_02', .6, 1.4),
     ('weathered_plank_siding', .3, .9), ('medieval_blocks_03', .7, 1.0), ('rusty_metal_02', 1.0, 1.0), ('cobblestone_floor_08', .8, .9), ('corrugated_iron_02', .4, .8), ('cliff_side', .7, 1.0)]
lin = lambda a: np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4); srgb = lambda a: np.where(a <= .0031308, a*12.92, 1.055*np.maximum(a, 1e-9)**(1/2.4)-.055)
C, N = [], []
for id, chroma, con in L:
    rd = lambda m, s: np.asarray(Image.open(f'{IN}/{id}_{m}.jpg').convert('RGB').resize((s, s), Image.LANCZOS)).astype(np.float64)/255
    c = np.maximum(lin(rd('diff', 1024)), .002); arm = rd('arm', 1024)
    lo = np.stack([gaussian_filter(c[..., i], 160, mode='wrap') for i in range(3)], -1); c = c/lo*lo.mean((0, 1))*.7+c*.3
    lum = c@[.3, .5, .2]; m = lum.mean(); avg = c.mean((0, 1)); own = (c/lum[..., None])/(avg/m); rel = (lum/m)**con*(.4+.6*arm[..., 0]**1.4); rel /= rel.mean()
    o = rel[..., None]*(1+(own-1)*chroma)*.42; C.append((srgb(np.clip(o, 0, 1))*255+.5).astype(np.uint8))
    n = rd('nor_gl', 512); r = rd('arm', 512)[..., 1]; N.append((np.dstack([n[..., 0], n[..., 1], r])*255+.5).astype(np.uint8)); print(id, r.mean().round(2))
Image.fromarray(np.vstack(C)).save(f'{OUT}/built_c.webp', quality=86, method=6); Image.fromarray(np.vstack(N)).save(f'{OUT}/built_n.webp', quality=84, method=6)
