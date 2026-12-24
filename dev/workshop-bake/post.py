"""Second half of the bake: denoise with the OIDN library that ships inside bpy, encode, export the GLB."""
import sys, os, ctypes as C, glob; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
CACHE = '/home/user/apogee/.asset-cache/workshop/'; B = CACHE+'baked/'; OUT = '/home/user/apogee/public/assets/workshop/'
import bpy
_L = None
def oidn(img, kind=b'RT'):
    global _L
    if _L is None:
        d = glob.glob(sys.prefix+'/lib/python*/site-packages/bpy/lib')[0]; _L = C.CDLL(os.path.join(d, 'libOpenImageDenoise.so.2'), mode=C.RTLD_GLOBAL)
        for f, r, a in (('oidnNewDevice', C.c_void_p, [C.c_int]), ('oidnCommitDevice', None, [C.c_void_p]), ('oidnNewFilter', C.c_void_p, [C.c_void_p, C.c_char_p]), ('oidnSetSharedFilterImage', None, [C.c_void_p, C.c_char_p, C.c_void_p, C.c_int]+[C.c_size_t]*5), ('oidnSetFilterBool', None, [C.c_void_p, C.c_char_p, C.c_bool]), ('oidnCommitFilter', None, [C.c_void_p]), ('oidnExecuteFilter', None, [C.c_void_p]), ('oidnGetDeviceError', C.c_int, [C.c_void_p, C.POINTER(C.c_char_p)])):
            g = getattr(_L, f); g.restype = r; g.argtypes = a
    dev = _L.oidnNewDevice(1); _L.oidnCommitDevice(dev); f = _L.oidnNewFilter(dev, kind); src = np.ascontiguousarray(img, np.float32); dst = np.empty_like(src); h, w = src.shape[:2]
    _L.oidnSetSharedFilterImage(f, b'color', src.ctypes.data, 3, w, h, 0, 0, 0); _L.oidnSetSharedFilterImage(f, b'output', dst.ctypes.data, 3, w, h, 0, 0, 0)
    if kind == b'RT': _L.oidnSetFilterBool(f, b'hdr', True)
    _L.oidnCommitFilter(f); _L.oidnExecuteFilter(f); e = C.c_char_p(); c = _L.oidnGetDeviceError(dev, C.byref(e))
    if c: raise RuntimeError(e.value)
    return dst
def raw(name, a):   # 8-bit RGB for sharp
    a8 = np.clip(np.floor(a*255+np.random.default_rng(1).random(a.shape)), 0, 255).astype(np.uint8); a8.tofile(B+name+'.rgb'); print(name, a.shape, 'mean', a.mean())
def exr(p):
    im = bpy.data.images.load(p); a = np.empty(im.size[0]*im.size[1]*4, np.float32); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)[..., :3]
def fill(a):
    """spread light into the empty gutters so mip maps do not go dark at the seams"""
    m = a.sum(2) > 1e-6
    for _ in range(24):
        if m.all(): break
        s = np.zeros_like(a); n = np.zeros(m.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)): r = np.roll(a, (dy, dx), (0, 1)); k = np.roll(m, (dy, dx), (0, 1)); s += r*k[..., None]; n += k
        g = (~m) & (n > 0); a[g] = s[g]/n[g][:, None]; m |= g
    return a
def srgb(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x*12.92, 1.055*x**(1/2.4)-.055)
def hdr(path, a):   # Radiance RGBE, flat scanlines
    h, w = a.shape[:2]; m = np.maximum(a.max(2), 1e-9); e = np.ceil(np.log2(m)); s = 2.0**-e*255.9; o = np.concatenate([np.clip(a*s[..., None], 0, 255), (e+128)[..., None]], 2).astype(np.uint8); o[a.max(2) < 1e-9] = 0
    open(path, 'wb').write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (h, w)+o[::-1].tobytes())
if 'geo' in sys.argv: B = CACHE+'geo/'; sys.argv.remove('geo')
what = sys.argv[1:] or ['maps', 'env', 'plates', 'glb']
LIFT, GAIN = .74, 1.12   # open up the shadows: the eye adapts, a light map does not
def tone(x): return np.maximum(x, 0)**LIFT*GAIN
def encode(x): return np.sqrt(np.clip(tone(x)/4, 0, 1))
def charts(n):
    """number of the UV island each texel belongs to, -1 in the gutters"""
    from PIL import Image, ImageDraw
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    me = bpy.data.objects['LM'].data; uv = np.empty(len(me.loops)*2, np.float32); me.uv_layers['LM'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    st = np.array([p.loop_start for p in me.polygons]); nl = np.array([p.loop_total for p in me.polygons]); face = np.repeat(np.arange(len(st)), nl); vi = np.empty(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', vi)
    key = np.round(uv*n*16).astype(np.int64); _, k = np.unique(np.stack([vi, key[:, 0], key[:, 1]], 1), axis=0, return_inverse=True); k = k.ravel()+len(st); m = len(st)+k.max()+1
    cid = connected_components(coo_matrix((np.ones(len(face)), (face, k)), shape=(m, m)), directed=False)[1][:len(st)]; im = Image.new('I', (n, n), -1); d = ImageDraw.Draw(im)
    for f in range(len(st)): d.polygon([(float(x)*n-.5, float(y)*n-.5) for x, y in uv[st[f]:st[f]+nl[f]]], fill=int(cid[f]), outline=int(cid[f]))
    return np.array(im)
def denoise_charts(a, ids):
    """each island on its own, so light from a neighbour in the atlas never leaks in"""
    from scipy import ndimage as nd
    out = a.copy(); t = ids+1; boxes = nd.find_objects(t); big = small = 0
    for i, bx in enumerate(boxes):
        if bx is None: continue
        P = 6; y0, y1, x0, x1 = max(0, bx[0].start-P), min(a.shape[0], bx[0].stop+P), max(0, bx[1].start-P), min(a.shape[1], bx[1].stop+P); c = a[y0:y1, x0:x1]; m = t[y0:y1, x0:x1] == i+1; ok = m & (c.sum(2) > 1e-5)
        if not ok.any(): continue
        ix = nd.distance_transform_edt(~ok, return_distances=False, return_indices=True); f = c[ix[0], ix[1]]; k0 = ok.astype(np.float32); done = ok.copy()
        for sg in (2.5, 9, 30):   # soft surroundings: hard streaks would read as detail
            z = nd.gaussian_filter(k0, sg, truncate=3); g = (z > .02) & ~done
            if g.any(): b_ = np.stack([nd.gaussian_filter(c[..., j]*k0, sg, truncate=3) for j in range(3)], 2); f[g] = (b_/np.maximum(z, 1e-6)[..., None])[g]; done |= g
        w = min(bx[0].stop-bx[0].start, bx[1].stop-bx[1].start)
        if w >= 22 and m.sum() > 900: r = oidn(f); big += 1
        else:
            k = m.astype(np.float32); L_ = 5 if max(m.shape) > 40 else 1.8; s = (L_, 1.2) if m.shape[0] >= m.shape[1] else (1.2, L_); z = nd.gaussian_filter(k, s, truncate=4)+1e-6; r = np.stack([nd.gaussian_filter(f[..., j]*k, s, truncate=4)/z for j in range(3)], 2); r = np.where(m[..., None], r, r[ix[0], ix[1]]); small += 1
        near = nd.binary_dilation(m, iterations=4) & ((t[y0:y1, x0:x1] == 0) | m); out[y0:y1, x0:x1][near] = r[near]
    print('islands denoised', big, 'smoothed', small); return out
if 'maps' in what:
    a = np.load(B+'floor.npy'); raw('lm_floor', encode(oidn(np.maximum(fill(a), 0))))
    bpy.ops.wm.open_mainfile(filepath=B+'baked.blend'); a = np.load(B+'lm.npy'); print('p50/p99', np.percentile(a[a.sum(2) > 0], (50, 99))); raw('lm', encode(denoise_charts(np.maximum(a, 0), charts(a.shape[0]))))
def noise2(x, y, seed):
    """periodic-free value noise, five octaves"""
    r = np.random.default_rng(seed).random((256, 256)); o = 0; amp = .5
    for k in range(6):
        i, j = np.floor(x).astype(int), np.floor(y).astype(int); f, g = x-i, y-j; f, g = f*f*(3-2*f), g*g*(3-2*g); R = lambda a, b: r[a & 255, b & 255]
        o = o+amp*((R(i, j)*(1-f)+R(i+1, j)*f)*(1-g)+(R(i, j+1)*(1-f)+R(i+1, j+1)*f)*g); x, y, amp = x*2.03+17.1, y*2.03+5.7, amp*.5
    return o
def sky(az, e):
    """clear morning blue with fair-weather cumulus; az, e in radians"""
    ss = lambda a, b, v: (lambda t: t*t*(3-2*t))(np.clip((v-a)/(b-a), 0, 1)); d = np.degrees(np.maximum(e, 0)); k = np.exp(-d/13)[..., None]; h = np.exp(-d/4)[..., None]
    col = np.array([.17, .58, 1.55])*(1-k)+np.array([.62, 1.22, 1.75])*k; col = col*(1-.55*h)+np.array([1.32, 1.5, 1.62])*.55*h
    def dens(da, de):   # clouds painted on the dome: wide and flat-bottomed, larger overhead
        a_, d_ = np.degrees(az)+da, d+de; n = noise2(a_/13+40, d_/7.5+3, 4)*.72+noise2(a_/3.4+9, d_/2.3, 8)*.28; band = ss(2, 7, d_)*(1-.55*ss(22, 38, d_)); return ss(.53, .64, n*(.86+.14*band)*(.8+.2*band))
    c = dens(0, 0); lit = np.clip(.62+.9*(c-dens(2.2, 2.4)), 0, 1)[..., None]; white = np.array([.98, 1.16, 1.42])*(1-lit)+np.array([2.1, 2.05, 1.95])*lit; return col*(1-c[..., None]*.93)+white*c[..., None]*.93
def grade(a, az0, az1, e0, e1):
    """holiday weather: a clean painted sky behind the palms, warmer sand"""
    h, w = a.shape[:2]; e = np.radians(np.linspace(e0, e1, h))[:, None]*np.ones((1, w)); az = np.radians(np.linspace(az0, az1, w))[None, :]*np.ones((h, 1)); x = np.maximum(a, 0)**.84*1.36; l = (x*[.25, .65, .1]).sum(2, keepdims=True); x = np.maximum(l+(x-l)*1.15, 0)
    sand = np.clip((a[..., :1]-a[..., 2:])/(.3*a[..., :1]+1e-4), 0, 1); x = x*(1+sand*np.array([.12, .03, -.05])); m = np.clip((a[..., 2]-a[..., 1]*.98)/(.1*a[..., 2]+1e-4), 0, 1)*np.clip(np.degrees(e)/.5+.4, 0, 1)
    return x*(1-m[..., None])+sky(az, e)*m[..., None]
if 'env' in what:
    a = exr(B+'env.exr'); a = a.reshape(256, 2, 512, 2, 3).mean((1, 3)); a = np.minimum(a, 12); print('env mean', a.mean((0, 1))); hdr(OUT+'env.hdr', a)
if 'plates' in what:
    for n in ('pano', 'door'): a = exr(B+n+'.exr'); print(n, 'p50/p99', np.percentile(a, (50, 99))); raw(n, srgb(grade(a, *((-180, 180, -90, 90) if n == 'pano' else (-75, 55, -14, 40)))/3))
if 'glb' in what:
    bpy.ops.wm.open_mainfile(filepath=B+'baked.blend')
    for o in list(bpy.data.objects):
        if o.name not in ('LM', 'FLOOR', 'VC', 'CLOTH', 'EMIT'): bpy.data.objects.remove(o)
    for o in bpy.data.objects:
        me = o.data
        if o.name in ('VC', 'CLOTH'):
            ca = me.color_attributes['Col']; n = len(me.vertices); a = np.empty(n*4, np.float32); ca.data.foreach_get('color', a); a = a.reshape(-1, 4); print(o.name, 'light p50/p99', np.percentile(a[:, :3], (50, 99)), 'black', (a[:, :3].sum(1) < 1e-4).mean())
            # take out vertex noise: average over neighbours, only where normals agree
            e = np.empty(len(me.edges)*2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); c = a[:, :3].astype(np.float64); nr = np.empty(n*3, np.float32); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3); w = np.maximum((nr[e[:, 0]]*nr[e[:, 1]]).sum(1), 0)**4
            for _ in range(2 if o.name == 'VC' else 3):
                s = c.copy(); k = np.ones(n); np.add.at(s, e[:, 0], c[e[:, 1]]*w[:, None]); np.add.at(s, e[:, 1], c[e[:, 0]]*w[:, None]); np.add.at(k, e[:, 0], w); np.add.at(k, e[:, 1], w); c = s/k[:, None]
            if o.name == 'VC':
                # crevices traced to pure black get a share of the light around them
                from scipy import ndimage as nd
                co = np.empty(n*3, np.float32); me.vertices.foreach_get('co', co); q = np.floor((co.reshape(-1, 3)-co.reshape(-1, 3).min(0))/.35).astype(int); lit = c.sum(1) > 1e-3; sh = tuple(q.max(0)+1); g = np.zeros(sh+(3,)); k = np.zeros(sh); np.add.at(g, tuple(q[lit].T), np.minimum(c[lit], .6)); np.add.at(k, tuple(q[lit].T), 1)
                kb = nd.gaussian_filter(k, .8, mode='constant')+1e-9; amb = np.stack([nd.gaussian_filter(g[..., j], .8, mode='constant')/kb for j in range(3)], 3)[tuple(q.T)]; c = np.maximum(c, amb*.42); print('ambient floor', np.median(amb))
            a[:, :3] = encode(c) if o.name == 'VC' else np.sqrt(np.clip(c*1.15/4, 0, 1)); a[:, 3] = 1; ca.data.foreach_set('color', a.ravel()); me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0
        elif 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
        if o.name == 'VC' or o.name == 'CLOTH' or o.name == 'EMIT':
            for l in [l for l in me.uv_layers if l.name != 'UVMap']: me.uv_layers.remove(l)
        # shared materials are rebuilt in the game: ship them bare
        for i, m in enumerate(me.materials):
            if 'ph' not in m:
                m.node_tree.nodes.clear(); m.node_tree.nodes.new('ShaderNodeOutputMaterial'); p = m.node_tree.nodes.new('ShaderNodeBsdfPrincipled'); m.node_tree.links.new(p.outputs[0], m.node_tree.nodes['Material Output'].inputs[0])
            else:
                n = m.node_tree.nodes.get('BAKE'); 
                if n: m.node_tree.nodes.remove(n)
    bpy.ops.export_scene.gltf(filepath=B+'room.glb', export_format='GLB', export_yup=True, export_apply=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_tangents=False, export_animations=False, export_skins=False, export_morph=False, export_lights=False, export_cameras=False, export_image_format='AUTO')
    print('glb', os.path.getsize(B+'room.glb')/1e6, 'MB')
