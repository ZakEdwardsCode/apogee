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
if 'maps' in what:
    for n, o in (('floor', 'lm_floor'), ('lm', 'lm')):
        a = np.load(B+n+'.npy'); print(n, a.shape, 'covered', (a.sum(2) > 0).mean(), 'p50/p99', np.percentile(a[a.sum(2) > 0], (50, 99))); a = oidn(np.maximum(fill(a), 0)); raw(o, np.sqrt(np.clip(a/4, 0, 1)))
if 'env' in what:
    a = exr(B+'env.exr'); a = a.reshape(256, 2, 512, 2, 3).mean((1, 3)); a = np.minimum(a, 12); print('env mean', a.mean((0, 1))); hdr(OUT+'env.hdr', a)
if 'plates' in what:
    for n in ('pano', 'door'): a = exr(B+n+'.exr'); print(n, 'p50/p99', np.percentile(a, (50, 99))); raw(n, srgb(a/3))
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
            a[:, :3] = np.sqrt(np.clip(c/4, 0, 1)); a[:, 3] = 1; ca.data.foreach_set('color', a.ravel()); me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0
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
