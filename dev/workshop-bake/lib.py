"""Mesh helpers for the workshop bake. All coordinates are in the game's frame: +X right, +Y up, +Z towards the viewer."""
import bpy, bmesh, math, random, os
from mathutils import Vector, Matrix, Euler, noise

CACHE = '/home/user/apogee/.asset-cache/workshop/'
DL = CACHE + 'dl/'
# game (x,y,z) -> Blender (x,-z,y)
G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c]

# name: (hex, roughness, metalness)
PALETTE = {
 'white': ('#f4f3ee', .42, 0), 'offwhite': ('#e6e2d8', .55, 0), 'coral': ('#ff6a3d', .34, 0), 'orange': ('#ff5a1f', .3, 0),
 'yellow': ('#ffc021', .34, 0), 'teal': ('#12939a', .36, 0), 'tealdark': ('#0c5f6b', .4, 0), 'sky': ('#2f9bff', .32, 0),
 'navy': ('#1b2c52', .4, 0), 'leaf': ('#22b06b', .36, 0), 'berry': ('#e8336a', .32, 0), 'violet': ('#7d56f5', .34, 0),
 'aqua': ('#6fd6d3', .36, 0), 'pink': ('#ffa9b8', .4, 0), 'sand': ('#e9cf9f', .7, 0), 'kraft': ('#c39a68', .8, 0),
 'black': ('#1b1d22', .5, 0), 'rubber': ('#24262b', .85, 0), 'steel': ('#b9bec6', .3, 1), 'darksteel': ('#5b6069', .38, 1),
 'brass': ('#d9a441', .25, 1), 'chrome': ('#dfe3e8', .1, 1), 'grey': ('#9aa3ad', .5, 0), 'glow': ('#ffe2b0', .5, 0),
 'red': ('#e02b2b', .3, 0), 'terracotta': ('#c96b42', .8, 0), 'cream': ('#fff2d8', .5, 0), 'mint': ('#a8e6c4', .4, 0),
}
PNAMES = list(PALETTE)
def pal_uv(name):
    i = PNAMES.index(name); return ((i % 8 + .5)/8, 1-(i//8 + .5)/8)

# tiling materials: folder, tile size in m, tint, 'v' if planks run vertically in the picture
TILES = {
 'floor': dict(tex='painted_concrete_02', size=4.0, tint='#cfd2cf', dir='h', rough=.34),
 'boards_white': dict(tex='white_planks_clean', size=2.0, tint='#f3f1ea', dir='v', rough=.5),
 'boards_teal': dict(tex='white_planks_clean', size=2.0, tint='#177f88', dir='v', rough=.45),
 'pine': dict(tex='hinoki_planks', size=1.6, tint=None, dir='h', rough=.5),
 'ply': dict(tex='plywood', size=1.4, tint='#dcb47e', dir='h', rough=.55),
}
OBJS = []          # everything that ships; o['sec'], o['mode'] ('lm' or 'vc')
SEC = ['C']
def section(s): SEC[0] = s
_mats = {}

def _img(p, data=False):
    im = bpy.data.images.load(p, check_existing=True)
    if data: im.colorspace_settings.name = 'Non-Color'
    return im

def mat(name):
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; _mats[name] = m
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    def tex(p, data=False, interp='Linear'):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = _img(p, data); n.interpolation = interp; return n
    if name == 'pal' or name == 'emit':
        t = tex(CACHE+'gen/palette.png', interp='Closest'); L(t.outputs[0], b.inputs['Base Color'])
        r = tex(CACHE+'gen/palette_mr.png', True, 'Closest'); s = nt.nodes.new('ShaderNodeSeparateColor'); L(r.outputs[0], s.inputs[0])
        L(s.outputs[1], b.inputs['Roughness']); L(s.outputs[2], b.inputs['Metallic'])
        if name == 'emit':
            b.inputs['Emission Color'].default_value = (1, .72, .38, 1); b.inputs['Emission Strength'].default_value = 9
    elif name in TILES:
        t = tex(CACHE+f'gen/{name}.png'); L(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = TILES[name]['rough']
        if name == 'floor':
            mk = tex(CACHE+'gen/marks.png'); uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'LM'; L(uv.outputs[0], mk.inputs[0])
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
            L(mk.outputs[1], mx.inputs[0]); L(t.outputs[0], mx.inputs[6]); L(mk.outputs[0], mx.inputs[7]); L(mx.outputs[2], b.inputs['Base Color'])
    elif name == 'prints':
        t = tex(CACHE+'gen/prints.png'); L(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .7
    elif name == 'cloth':
        # translucent nylon
        at = nt.nodes.new('ShaderNodeTexImage'); at.image = _img(CACHE+'gen/palette.png'); at.interpolation = 'Closest'
        d = nt.nodes.new('ShaderNodeBsdfDiffuse'); tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .5
        L(at.outputs[0], d.inputs[0]); L(at.outputs[0], tr.inputs[0]); L(d.outputs[0], mx.inputs[1]); L(tr.outputs[0], mx.inputs[2])
        L(mx.outputs[0], nt.nodes['Material Output'].inputs[0])
    return m

def finish(bm, name, material, mode, M=None, smooth=False, sec=None):
    if M is not None: bm.transform(M)
    bm.transform(G2B)
    if M is not None and M.determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat(material)); o['sec'] = sec or SEC[0]; o['mode'] = mode; o['mat'] = material
    OBJS.append(o); return o

def T(x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1):
    return Matrix.Translation((x, y, z)) @ Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'YXZ').to_matrix().to_4x4() @ Matrix.Scale(s, 4)

def box_uv(bm, material, grain=None, color=None, off=None):
    uv = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    if material in ('pal', 'emit', 'cloth'):
        c = pal_uv(color or 'white')
        for f in bm.faces:
            for l in f.loops: l[uv].uv = c
        return
    t = TILES[material]; s = t['size']; o = off if off is not None else (random.random(), random.random())
    for f in bm.faces:
        n = f.normal; a = max(range(3), key=lambda i: abs(n[i]))
        axes = [i for i in range(3) if i != a]; g = grain if grain in axes else axes[0]; c = [i for i in axes if i != g][0]
        for l in f.loops:
            p = l.vert.co; al, ac = p[g]/s+o[0], p[c]/s+o[1]
            l[uv].uv = (al, ac) if t['dir'] == 'h' else (ac, al)

def box(cx, cy, cz, sx, sy, sz, material='pal', color='white', bevel=.006, seg=1, grain=None, mode='lm', M=None, off=None, sec=None, name='box'):
    """centre + full size; grain = axis index (0 x,1 y,2 z)"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x*sx, v.co.y*sy, v.co.z*sz))
    b = min(bevel, min(sx, sy, sz)*.45)
    if b > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, affect='EDGES', profile=.5)
    bm.normal_update()
    if grain is None: grain = max(range(3), key=lambda i: (sx, sy, sz)[i])
    box_uv(bm, material, grain, color, off)
    return finish(bm, name, material, mode, (M or Matrix()) @ Matrix.Translation((cx, cy, cz)), sec=sec)

def beam(p, q, w, h, material='pal', color='white', bevel=.008, up=(0, 1, 0), mode='lm', sec=None):
    """rectangular bar from p to q; w across, h along 'up'"""
    p, q = Vector(p), Vector(q); d = q-p; L = d.length; x = d.normalized(); z = x.cross(Vector(up)).normalized(); y = z.cross(x)
    R = Matrix((x, y, z)).transposed().to_4x4()
    return box(0, 0, 0, L, h, w, material, color, bevel, grain=0, mode=mode, M=Matrix.Translation((p+q)/2) @ R, sec=sec)

def lathe(profile, color='white', segs=24, M=None, mode='vc', material='pal', sharp=35, colors=None, sec=None, name='lathe', arc=1.0):
    """profile [(r,y)...] spun around +Y. colors: optional per-profile-segment palette names"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); rings = []
    for r, y in profile:
        if r < 1e-6: rings.append([bm.verts.new((0, y, 0))])
        else: rings.append([bm.verts.new((r*math.cos(2*math.pi*i/segs), y, -r*math.sin(2*math.pi*i/segs))) for i in range(segs)])
    for k in range(len(rings)-1):
        a, b = rings[k], rings[k+1]; c = pal_uv(colors[k] if colors else color)
        for i in range(segs):
            j = (i+1) % segs
            vs = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            vs = [v for n, v in enumerate(vs) if v not in vs[:n]]
            if len(vs) < 3: continue
            f = bm.faces.new(vs); f.smooth = True
            for l in f.loops: l[uv].uv = c
    if sum(p[0]*q[1]-q[0]*p[1] for p, q in zip(profile, profile[1:]+profile[:1])) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)   # drawn top to bottom: turn it right side out
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp): e.smooth = False
    return finish(bm, name, material, mode, M, sec=sec)

def cyl(p, q, r, color='steel', segs=12, r2=None, mode='vc', material='pal', caps=True, sec=None):
    p, q = Vector(p), Vector(q); d = q-p; L = d.length
    R = Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4(); r2 = r if r2 is None else r2
    b = min(r, r2)*.12
    prof = [(0, 0), (r-b, 0), (r, b), (r2, L-b), (r2-b, L), (0, L)] if caps else [(r, 0), (r2, L)]
    return lathe(prof, color, segs, Matrix.Translation(p) @ R, mode, material, sec=sec)

def quad(pts, material='prints', rect=None, mode='lm', color='white', sec=None, M=None):
    """4 corners, counter-clockwise from bottom-left; rect = u0,v0,u1,v1 (v up)"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); f = bm.faces.new([bm.verts.new(p) for p in pts])
    if rect: u0, v0, u1, v1 = rect; us = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    else: us = [pal_uv(color)]*4
    for l, c in zip(f.loops, us): l[uv].uv = c
    return finish(bm, 'quad', material, mode, M, sec=sec)

def wall(origin, udir, u0, u1, v0, v1, holes, material, normal_in, thick=.2, grain_v=True, top=None, mode='lm', off=(0, 0), reveal='white', vdir=(0, 1, 0)):
    """flat wall with rectangular holes. Points = origin + u*udir + v*vdir. normal_in points into the room."""
    O, U, V, N = Vector(origin), Vector(udir), Vector(vdir), Vector(normal_in)
    us = sorted({u0, u1, *[h[0] for h in holes], *[h[1] for h in holes]}); vs = sorted({v0, v1, *[h[2] for h in holes], *[h[3] for h in holes]})
    us = [u for u in us if u0 <= u <= u1]; vs = [v for v in vs if v0 <= v <= v1]
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); t = TILES[material]; s = t['size']
    def add(pts, nrm):
        f = bm.faces.new([bm.verts.new(p) for p in pts]); f.normal_update()
        if f.normal.dot(nrm) < 0: f.normal_flip()
        return f
    for i in range(len(us)-1):
        for j in range(len(vs)-1):
            cu, cv = (us[i]+us[i+1])/2, (vs[j]+vs[j+1])/2
            if any(h[0] < cu < h[1] and h[2] < cv < h[3] for h in holes): continue
            for back in (0, 1):
                off3 = N*(-thick*back); f = add([O+U*a+V*b+off3 for a, b in ((us[i], vs[j]), (us[i+1], vs[j]), (us[i+1], vs[j+1]), (us[i], vs[j+1]))], N*(1-2*back))
                for l in f.loops:
                    p = l.vert.co-O; a, b = p.dot(U)/s+off[0], p.dot(V)/s+off[1]
                    l[uv].uv = (a, b) if (t['dir'] == 'v') == grain_v else (b, a)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    n_in = (G2B.to_3x3() @ N); o = finish(bm, 'wall', material, mode); split_block(o, n_in)
    bm = bmesh.new(); bm.loops.layers.uv.new('UVMap')
    for h in holes:
        a0, a1, b0, b1 = max(h[0], u0), min(h[1], u1), max(h[2], v0), min(h[3], v1); c = O+U*(a0+a1)/2+V*(b0+b1)/2
        for (x0, y0), (x1, y1) in (((a0, b0), (a1, b0)), ((a1, b0), (a1, b1)), ((a1, b1), (a0, b1)), ((a0, b1), (a0, b0))):
            if (y0 == y1 and y0 in (v0, v1)) or (x0 == x1 and x0 in (u0, u1)): continue   # hole runs off the edge
            p, q = O+U*x0+V*y0, O+U*x1+V*y1
            f = bm.faces.new([bm.verts.new(k) for k in (p, q, q-N*thick, p-N*thick)]); f.normal_update()
            if f.normal.dot(c-(p+q)/2) < 0: f.normal_flip()
    if holes: box_uv(bm, 'pal', color=reveal); finish(bm, 'reveal', 'pal', mode)
    else: bm.free()
    return o

def split_block(o, n_in):
    """moves faces that look away from the room to a light-blocking copy"""
    a = bmesh.new(); a.from_mesh(o.data); b = a.copy()
    bmesh.ops.delete(a, geom=[f for f in a.faces if f.normal.dot(n_in) < 0], context='FACES'); bmesh.ops.delete(b, geom=[f for f in b.faces if f.normal.dot(n_in) >= 0], context='FACES')
    a.to_mesh(o.data); me = bpy.data.meshes.new('block'); b.to_mesh(me); a.free(); b.free(); q = bpy.data.objects.new('block', me); bpy.context.scene.collection.objects.link(q); me.materials.append(o.data.materials[0])
_prop_cache = {}
def prop(pid, M, sec=None, pick=None, keep=None, mode='vc', recenter=False):
    """place a Poly Haven model. pick = list of object-name prefixes; keep = target polygon count"""
    key = (pid, tuple(pick or ()))
    if key not in _prop_cache:
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{DL}{pid}/{pid}.gltf'); new = [o for o in bpy.data.objects if o not in before]
        parts = []
        for o in new:
            if o.type != 'MESH' or o.name.startswith('Icosphere') or (pick and not any(o.name.startswith(p) for p in pick)): continue
            me = o.data.copy(); me.transform(o.matrix_world); parts.append(me)
        for o in new: bpy.data.objects.remove(o, do_unlink=True)
        bm = bmesh.new(); mats = []
        for me in parts:
            idx = []
            for m in me.materials:
                if m not in mats: mats.append(m)
                idx.append(mats.index(m))
            if me.uv_layers: me.uv_layers[0].name = 'UVMap'
            for k in range(len(me.uv_layers)-1, 0, -1): me.uv_layers.remove(me.uv_layers[k])
            for p in me.polygons: p.material_index = idx[p.material_index]
            bm.from_mesh(me)
        me = bpy.data.meshes.new(pid); bm.to_mesh(me); bm.free()
        for m in mats:
            m['ph'] = pid; me.materials.append(m)
        n = len(me.polygons)
        if keep and n > keep:
            o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = keep/n
            dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); me = me2
        if recenter:
            c = sum((v.co for v in me.vertices), Vector())/len(me.vertices); me.transform(Matrix.Translation((-c.x, -c.y, 0)))
        _prop_cache[key] = me
    me = _prop_cache[key].copy(); o = bpy.data.objects.new(pid, me); bpy.context.scene.collection.objects.link(o)
    me.transform(G2B @ M @ G2B.inverted())
    o['sec'] = sec or SEC[0]; o['mode'] = mode; o['mat'] = pid; OBJS.append(o); return o
