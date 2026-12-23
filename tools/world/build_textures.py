#!/usr/bin/env python3
"""Packs scanned CC0 texture sets. Ground layer <id>: <id>_c.webp (1k colour, AO baked in lightly) and
<id>_d.webp, a 2k GREY image holding four 1k planes (nx | ny / roughness | height) so chroma subsampling cannot hurt them.
Prop material <id>: _c, _n, _r webp."""
import os, sys, glob, numpy as np
from PIL import Image
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); SRC = R+'/.asset-cache/ph/tex'; OUT = R+'/public/assets/world/tex'; os.makedirs(OUT, exist_ok=True)
GROUND = 'aerial_beach_01 coast_sand_01 leafy_grass seaside_rock coast_land_rocks_01 mud_cracked_dry_03 red_laterite_soil_stones dry_ground_rocks cliff_side aerial_grass_rock rocky_trail rock_face_03 snow_02 moon_dusted_03 moon_01 moon_footprints_01 red_sand tiger_rock moon_macro_01 forrest_ground_01 rock_boulder_dry aerial_rocks_02'.split()
PROP = dict(concrete_floor_worn_001=1024, white_planks_clean=1024, weathered_planks=1024, corrugated_iron_02=512, blue_metal_plate=512, metal_plate=512, rough_wood=512, wood_planks=1024, rough_linen=512, pine_bark=512, tree_bark_03=512, thatch_roof_angled=1024, concrete_pavement=1024)
def im(i, k, s, mode):
    f = glob.glob(f'{SRC}/{i}/{k}.*')
    if not f: return None
    a = Image.open(f[0])
    if mode == 'L' and a.mode in ('I', 'I;16'): a = Image.fromarray((np.asarray(a).astype(np.float32)/257).astype(np.uint8))
    return a.convert(mode).resize((s, s), Image.LANCZOS)
def main():
    tot = 0
    for i in GROUND:
        S = 1024; c = np.asarray(im(i, 'Diffuse', S, 'RGB')).astype(np.float32); ao = im(i, 'AO', S, 'L')
        if ao is not None: c = c*(.55+.45*np.asarray(ao)[..., None]/255.)
        Image.fromarray(c.clip(0, 255).astype(np.uint8)).save(f'{OUT}/{i}_c.webp', quality=78, method=6)
        n = np.asarray(im(i, 'nor_gl', S, 'RGB')); r = np.asarray(im(i, 'Rough', S, 'L')); h = np.asarray(im(i, 'Displacement', S, 'L')).astype(np.float32)
        lo, hi = np.percentile(h, [1, 99]); h = ((h-lo)/max(hi-lo, 1)*255).clip(0, 255).astype(np.uint8)
        a = np.zeros((2*S, 2*S), np.uint8); a[:S, :S] = n[..., 0]; a[:S, S:] = n[..., 1]; a[S:, :S] = r; a[S:, S:] = h
        Image.fromarray(a).save(f'{OUT}/{i}_d.webp', quality=72, method=6)
        s = [os.path.getsize(f'{OUT}/{i}_{k}.webp')//1024 for k in 'cd']; tot += sum(s); print(i, s)
    for i, S in PROP.items():
        im(i, 'Diffuse', S, 'RGB').save(f'{OUT}/{i}_c.webp', quality=80, method=6); im(i, 'nor_gl', S, 'RGB').save(f'{OUT}/{i}_n.webp', quality=80, method=6); im(i, 'Rough', S//2, 'L').save(f'{OUT}/{i}_r.webp', quality=75, method=6)
        s = [os.path.getsize(f'{OUT}/{i}_{k}.webp')//1024 for k in 'cnr']; tot += sum(s); print(i, s)
    print('total KB', tot)
main()
