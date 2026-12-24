import sys, time; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
from layout import *; import exterior as X
args = sys.argv[1:]; mode = args[0] if args else 'preview'
def cycles(spp, w, h, denoise=True):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = spp; s.cycles.use_denoising = denoise; s.cycles.max_bounces = 8; s.cycles.diffuse_bounces = 6; s.cycles.transparent_max_bounces = 16
    s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .03; s.cycles.sample_clamp_indirect = 6; s.cycles.caustics_reflective = False; s.cycles.caustics_refractive = False; s.render.resolution_x = w; s.render.resolution_y = h; s.render.resolution_percentage = 100
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = .35
def portals():
    for (x, y, z), (w, h), n in (((-3.35, 1.95, ZB-.1), (4.7, 3.9), (0, 0, 1)),):
        l = bpy.data.lights.new('portal', 'AREA'); l.shape = 'RECTANGLE'; l.size = w; l.size_y = h; l.cycles.is_portal = True; o = bpy.data.objects.new('portal', l); bpy.context.scene.collection.objects.link(o); o.location = G2B @ Vector((x, y, z)); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (G2B.to_3x3() @ Vector(n)).to_track_quat('-Z', 'Y')
def camera(pos, tgt, fov):
    c = bpy.data.cameras.new('c'); c.sensor_fit = 'VERTICAL'; c.angle = math.radians(fov); c.clip_end = 20000; o = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(o); p, t = G2B @ Vector(pos), G2B @ Vector(tgt)
    o.location = p; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (t-p).to_track_quat('-Z', 'Y'); bpy.context.scene.camera = o
def standin():
    n = len(OBJS); M = T(-.82, 1.05, 0, rz=-90); lathe([(0, 0), (.04, 0), (.05, .01), (.05, 1.22)]+[(q[0], 1.22+q[1]) for q in nose_profile(.42, .05, 14)[1:]], 'white', 40, M, colors=['black', 'white', 'white']+['orange']*14)
    for i in range(4): fin_shape(M @ T(ry=45+90*i) @ T(.049, .01, 0), .2, .09, .11, .1, 'orange', .004)
    for x in (-.45, .35): box(x, .5, 0, .06, 1.0, .06, color='yellow'); box(x, .98, 0, .07, .05, .16, color='navy')
    del OBJS[n:]
t0 = time.time(); build_all(); print('built', len(OBJS), 'objects', sum(len(o.data.polygons) for o in OBJS), 'faces', round(time.time()-t0, 1))
if mode == 'preview':
    views = {'hero': ((1.1, 1.55, 3.6), (0, 1.12, 0), 40), 'wide': ((2.6, 2.6, 8.4), (0, 1.6, 0), 45), 'left': ((3.5, 1.9, 3.2), (-6, 1.6, -1.2), 55), 'right': ((-3.4, 1.9, 2.8), (6, 1.7, -1.5), 55), 'front': ((0.5, 1.9, -4.5), (0, 1.8, 6), 60), 'door': ((-2.6, 1.7, -1.5), (-3.4, 1.7, -8), 50), 'vert': ((1.0, 1.5, 4.4), (0, 1.4, 0), 42)}
    X.build_exterior(); X.world(); portals(); standin(); w = int(args[2]) if len(args) > 2 else 960; spp = int(args[3]) if len(args) > 3 else 48
    for v in args[1].split(','):
        cycles(spp, w, w*9//16); camera(*views[v]); bpy.context.scene.render.filepath = f'{CACHE}out/{v}.png'
        for o in OBJS: o.hide_render = v in ('wide',) and o['sec'] == 'S'
        bpy.ops.render.render(write_still=True); print('rendered', v, round(time.time()-t0, 1))

# ------------------------------------------------------------------ bake
import numpy as np, json
GEO = mode == 'geo'   # geometry only, flat light: for testing the game side without an hour of tracing
if GEO: mode = 'bake'; args = ['bake', '0']
OUT = CACHE+('geo/' if GEO else 'baked/'); os.makedirs(OUT, exist_ok=True)
def save_exr(img, name):
    a = np.empty(img.size[0]*img.size[1]*4, np.float32); img.pixels.foreach_get(a); a = a.reshape(img.size[1], img.size[0], 4); np.save(OUT+name+'.npy', a[..., :3].astype(np.float32)); return a
def select(objs):
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
def join(objs, name):
    select(objs)
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; return o
_sm = {}
def tag_materials(o):
    """material slot names carry everything the game needs: name|section|mode"""
    for i, m in enumerate(o.data.materials):
        k = (m.name.split('|')[0], o['sec'], o['mode'])
        if k not in _sm: c = m.copy(); c.name = '|'.join(k); _sm[k] = c
        o.data.materials[i] = _sm[k]
def hard_split(o, deg=42):
    seam = o['mode'] == 'cloth'
    bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.active; colour = lambda f: tuple(round(c, 4) for c in f.loops[0][uv].uv)
    bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 2 and (not e.smooth or e.calc_face_angle(0) > math.radians(deg) or seam and colour(e.link_faces[0]) != colour(e.link_faces[1]))]); bm.to_mesh(o.data); bm.free()
if mode == 'bake':
    q = float(args[1]) if len(args) > 1 else 1.0
    X.build_exterior(); X.world(); portals(); s = bpy.context.scene; cycles(64, 100, 100, False); s.cycles.sample_clamp_indirect = 4
    for o in OBJS: tag_materials(o)
    for o in OBJS:
        if o['mode'] in ('vc', 'cloth'): hard_split(o)
    G = {}
    for o in OBJS: G.setdefault(o['mode'], []).append(o)
    lm, fl, vc, cl, em = (join(G[k], n) for k, n in (('lm', 'LM'), ('floor', 'FLOOR'), ('vc', 'VC'), ('cloth', 'CLOTH'), ('none', 'EMIT')))
    for o in (lm, fl, vc, cl, em): print(o.name, len(o.data.polygons), 'faces', len(o.data.vertices), 'verts', len(o.data.materials), 'materials')
    # unwrap
    if 'LM' not in lm.data.uv_layers: lm.data.uv_layers.new(name='LM')
    lm.data.uv_layers.active = lm.data.uv_layers['LM']; select([lm]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, correct_aspect=False, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, rotate_method='AXIS_ALIGNED', scale=True, margin_method='FRACTION', margin=.0009, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print('unwrapped', round(time.time()-t0))
    def target(o, img):
        for m in o.data.materials:
            nt = m.node_tree; n = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; n.image = img; nt.nodes.active = n
    def bake(o, spp, **k):
        if GEO:
            if o.data.color_attributes: n = len(o.data.vertices); o.data.color_attributes['Col'].data.foreach_set('color', np.tile(np.array([.5, .5, .5, 1], np.float32), n))
            return
        s.cycles.samples = max(4, int(spp*q)); select([o]); t = time.time(); bpy.ops.object.bake(**k); print('baked', o.name, spp, round(time.time()-t), 's', flush=True)
    irr = dict(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
    N = 2048
    for o, name, w, h, spp in ((fl, 'floor', 1536, 1264, 50), (lm, 'lm', N, N, 56)):
        im = bpy.data.images.new(name, w, h, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Linear Rec.709'; o.data.uv_layers.active = o.data.uv_layers['LM']
        # textures must keep using the first set
        for l in o.data.uv_layers: l.active_render = l.name == 'UVMap'
        target(o, im); bake(o, spp, uv_layer='LM', margin=5, margin_type='EXTEND', target='IMAGE_TEXTURES', **irr)
        if GEO: np.save(OUT+name+'.npy', np.full((h, w, 3), .5, np.float32))
        else: save_exr(im, name)
    for o, spp, k in ((vc, 150, irr), (cl, 150, dict(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION'}))):
        a = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; bake(o, spp, target='VERTEX_COLORS', **k)
    bpy.ops.wm.save_as_mainfile(filepath=OUT+'baked.blend', compress=False); print('saved', round(time.time()-t0), flush=True)
    if GEO or 'noplates' in args: sys.exit(0)
    # what the rocket sees
    c = bpy.data.cameras.new('p'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.clip_end = 20000; co = bpy.data.objects.new('p', c); s.collection.objects.link(co); co.location = G2B @ Vector((0, 1.3, 0)); co.rotation_euler = (math.pi/2, 0, 0); s.camera = co
    s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '16'; cycles(int(140*q), 1024, 512); s.render.filepath = OUT+'env.exr'; bpy.ops.render.render(write_still=True); print('env', round(time.time()-t0), flush=True)
    # what is outside: everything indoors hidden
    ext = {o.name for o in X.EXT}
    for o in s.objects:
        if o.type == 'MESH' and o.name not in ext: o.hide_render = True
    co.location = G2B @ Vector((0, 1.7, 0)); cycles(int(70*q), 2048, 1024); s.render.filepath = OUT+'pano.exr'; bpy.ops.render.render(write_still=True); print('pano', round(time.time()-t0), flush=True)
    c.longitude_min, c.longitude_max, c.latitude_min, c.latitude_max = math.radians(-75), math.radians(55), math.radians(-14), math.radians(40); cycles(int(70*q), 3120, 1296); s.render.filepath = OUT+'door.exr'; bpy.ops.render.render(write_still=True); print('door', round(time.time()-t0), flush=True)
