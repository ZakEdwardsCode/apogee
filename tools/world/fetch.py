#!/usr/bin/env python3
"""Downloads raw Poly Haven assets (CC0) into .asset-cache/ph. usage: fetch.py tex|model res id..."""
import json, os, sys, subprocess, concurrent.futures as cf
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '.asset-cache', 'ph')
def dl(url, path, size=None):
    if os.path.exists(path) and (size is None or os.path.getsize(path) == size): return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(['curl', '-sf', '--retry', '4', '-o', path, url], check=True)
def meta(i):
    p = f'{ROOT}/meta/{i}.json'; dl(f'https://api.polyhaven.com/files/{i}', p); return json.load(open(p))
kind, res, ids = sys.argv[1], sys.argv[2], sys.argv[3:]
jobs = []
for i in ids:
    m = meta(i)
    if kind == 'tex':
        for k in ('Diffuse', 'nor_gl', 'Rough', 'Displacement', 'AO'):
            if k not in m: print('no', k, i); continue
            r = res if res in m[k] else '1k'; f = m[k][r].get('jpg') or m[k][r].get('png')
            jobs.append((f['url'], f'{ROOT}/tex/{i}/{k}.' + f['url'].split('.')[-1], f['size']))
    else:
        g = m['gltf'][res if res in m['gltf'] else '1k']['gltf']
        jobs.append((g['url'], f'{ROOT}/model/{i}/{i}.gltf', g['size']))
        for k, v in m.items():  # leaf cut-outs are not part of the glTF
            if k == 'Alpha': f = v[res if res in v else '1k']['png']; jobs.append((f['url'], f'{ROOT}/model/{i}/alpha_alpha.png', f['size']))
        for n, f in g['include'].items(): jobs.append((f['url'], f'{ROOT}/model/{i}/{n}', f['size']))
def run(j):
    try: dl(*j)
    except Exception as e: print('FAIL', j[0], e)
with cf.ThreadPoolExecutor(12) as ex: list(ex.map(run, jobs))
print('done', len(jobs), 'files', sum(j[2] for j in jobs) >> 20, 'MB')
