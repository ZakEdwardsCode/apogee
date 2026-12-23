"""Everything outside the door. Never shipped as geometry: it is rendered to the picture seen through the openings."""
from lib import *
EXT = []
SUN_DIR = Vector((.75, -1.05, .45)).normalized()   # the way the light travels, game frame
def add(bm, name, m, smooth=False):
    n = len(OBJS); o = finish(bm, name, 'pal', 'ext', smooth=smooth); del OBJS[n:]; o.data.materials.clear(); o.data.materials.append(m); EXT.append(o); return o
def simple(name, col, rough=.6, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*srgb(col), 1); b.inputs['Roughness'].default_value = rough
    for k, v in kw.items(): b.inputs[k].default_value = v
    return m
def water():
    m = bpy.data.materials.new('sea'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    b.inputs['Roughness'].default_value = .09; b.inputs['IOR'].default_value = 1.33
    g = nt.nodes.new('ShaderNodeNewGeometry'); s = nt.nodes.new('ShaderNodeSeparateXYZ'); L(g.outputs['Position'], s.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = 14; mr.inputs[2].default_value = 260; L(s.outputs[1], mr.inputs[0])
    n0 = nt.nodes.new('ShaderNodeTexNoise'); n0.inputs['Scale'].default_value = .035; n0.inputs['Detail'].default_value = 4; L(g.outputs['Position'], n0.inputs['Vector'])
    ad = nt.nodes.new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; L(n0.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = .3; L(mr.outputs[0], ad.inputs[2])
    cr = nt.nodes.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements; e[0].position = .12; e[0].color = (*srgb('#6fd9cc'), 1); e[1].position = .95; e[1].color = (*srgb('#064a86'), 1)
    for p, c in ((.24, '#1fbcbc'), (.45, '#0a8bb0')): k = e.new(p); k.color = (*srgb(c), 1)
    L(ad.outputs[0], cr.inputs[0]); L(cr.outputs[0], b.inputs['Base Color'])
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.1; n.inputs['Detail'].default_value = 6; mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.45, 1, 1); L(g.outputs['Position'], mp.inputs[0]); L(mp.outputs[0], n.inputs['Vector'])
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .35; L(n.outputs[0], bp.inputs['Height']); L(bp.outputs[0], b.inputs['Normal']); return m
def sand():
    m = bpy.data.materials.new('sand'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new; g = nt.nodes.new('ShaderNodeNewGeometry')
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.7; n.inputs['Detail'].default_value = 8; L(g.outputs['Position'], n.inputs['Vector']); cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = (*srgb('#d9bd8c'), 1); cr.color_ramp.elements[1].color = (*srgb('#ecd6ab'), 1)
    L(n.outputs[0], cr.inputs[0]); L(cr.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .9; bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .12; L(n.outputs[0], bp.inputs['Height']); L(bp.outputs[0], b.inputs['Normal']); return m
def land():
    # game frame: shore along z = -24, sea beyond, the workshop stands on the beach head
    bm = bmesh.new(); nx, nz = 160, 120; V = []
    def h(x, z):
        s = -17-4*math.sin(x*.035+.6)-2*math.sin(x*.09); y = -.45+.12*noise.noise(Vector((x*.25, z*.25, 0)))
        if z < s: y -= (s-z)*.075
        if z > 10: y += (z-10)*.05+1.2*noise.noise(Vector((x*.05, z*.05, 3)))*min(1, (z-10)/20)
        return max(y, -6)
    for i in range(nx+1):
        x = (i/nx-.5)*2; x = 160*x*abs(x)**.6; V.append([bm.verts.new((x, h(x, z), z)) for z in [(-60+(j/nz)*200) for j in range(nz+1)]])
    for i in range(nx):
        for j in range(nz): bm.faces.new((V[i][j], V[i][j+1], V[i+1][j+1], V[i+1][j]))
    add(bm, 'beach', sand(), True)
    bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in ((-9000, -1.05, 60), (9000, -1.05, 60), (9000, -1.05, -9000), (-9000, -1.05, -9000))]); add(bm, 'sea', water())
    gr = simple('green', '#4f9a45', .9); rock = simple('hill', '#6d9fa8', .95)
    # headland across the bay
    for cx, cz, w, d, H in ((-700, -1500, 700, 260, 95), (330, -1900, 800, 300, 70), (-100, -2600, 500, 250, 80)):
        bm = bmesh.new(); n = 60; V = [[bm.verts.new((cx+(i/n-.5)*w, -2+H*max(0, (1-(2*i/n-1)**2)*(1-(2*j/20-1)**2))**.8*(.6+.35*noise.fractal(Vector((i*.09+cx, j*.12, 1)), 1, 2, 4)), cz+(j/20-.5)*d)) for j in range(21)] for i in range(n+1)]
        for i in range(n):
            for j in range(20): bm.faces.new((V[i][j], V[i][j+1], V[i+1][j+1], V[i+1][j]))
        add(bm, 'head', rock, True)
def palm(x, z, H, seed, lean=(.2, 0), y0=-.6):
    rnd = random.Random(seed); trunk = palm.t; leaf = palm.l; bm = bmesh.new(); pts = []
    for i in range(25): t = i/24; pts.append(Vector((x+lean[0]*H*t**1.8, y0+H*t, z+lean[1]*H*t**1.8)))
    rings = [[bm.verts.new(p+Vector(((.17-.08*i/24+(.018 if i % 2 else 0)+(.08*max(0, 1-i/3)))*math.cos(k*math.pi/5), 0, (.17-.08*i/24+(.018 if i % 2 else 0)+(.08*max(0, 1-i/3)))*math.sin(k*math.pi/5)))) for k in range(10)] for i, p in enumerate(pts)]
    for a, b in zip(rings, rings[1:]):
        for k in range(10): bm.faces.new((a[k], b[k], b[(k+1) % 10], a[(k+1) % 10]))
    top = pts[-1]
    for k in range(5): a = k*1.26; bmesh.ops.create_icosphere(bm, subdivisions=2, radius=.13, matrix=Matrix.Translation(top+Vector((.2*math.cos(a), -.18, .2*math.sin(a)))))
    add(bm, 'trunk', trunk, True)
    bm = bmesh.new(); nf = 24
    for f in range(nf):
        a = f*2.39996; el = math.radians(68-88*(f/nf)+rnd.uniform(-8, 8)); L = H*.0+rnd.uniform(2.5, 3.1)*(.8+.05*H/2); seg = 26; p = top.copy(); droop = rnd.uniform(1.25, 1.75); side = Vector((-math.sin(a), 0, math.cos(a)))
        for s in range(seg):
            t = s/seg; e = el-droop*t**1.25; d = Vector((math.cos(a)*math.cos(e), math.sin(e), math.sin(a)*math.cos(e))); q = p+d*L/seg; up = side.cross(d).normalized()
            wv = side*.012; bm.faces.new([bm.verts.new(v) for v in (p-wv, p+wv, q+wv*.8, q-wv*.8)])
            if s > 2:
                ll = L*.27*math.sin(math.pi*min(1, (t*.93+.07)))**.55
                for sg in (-1, 1):
                    dd = (side*sg*.86+d*.55+up*(.18-.42*t)+Vector((0, -.28+rnd.uniform(-.1, .1), 0))).normalized(); w = d*(L/seg*.42); m1 = p+dd*ll*.5; e1 = p+dd*ll+Vector((0, -ll*.22, 0))
                    v = [bm.verts.new(c) for c in (p-w*.5, p+w*.5, m1+w*.5, m1-w*.5, e1)]; bm.faces.new((v[0], v[1], v[2], v[3])); bm.faces.new((v[3], v[2], v[4]))
            p = q
    add(bm, 'fronds', leaf)
def build_exterior():
    m = bpy.data.materials.new('leaf'); m.use_nodes = True; nt = m.node_tree; L = nt.links.new; d = nt.nodes.new('ShaderNodeBsdfDiffuse'); t = nt.nodes.new('ShaderNodeBsdfTranslucent'); g = nt.nodes.new('ShaderNodeBsdfGlossy'); a = nt.nodes.new('ShaderNodeMixShader'); b = nt.nodes.new('ShaderNodeMixShader')
    d.inputs[0].default_value = (*srgb('#2f7d2c'), 1); t.inputs[0].default_value = (*srgb('#6fae2c'), 1); g.inputs[0].default_value = (1, 1, 1, 1); g.inputs[1].default_value = .35; a.inputs[0].default_value = .45; b.inputs[0].default_value = .07
    L(d.outputs[0], a.inputs[1]); L(t.outputs[0], a.inputs[2]); L(a.outputs[0], b.inputs[1]); L(g.outputs[0], b.inputs[2]); L(b.outputs[0], nt.nodes['Material Output'].inputs[0])
    palm.l = m; palm.t = simple('bark', '#a98a68', .9); land()
    for i, (x, z, H, lean) in enumerate(((-7.6, -14.5, 5.6, (.16, -.1)), (-9.3, -13.4, 7.2, (-.10, -.05)), (2.2, -17, 6.8, (-.22, -.1)), (4.2, -15.5, 5.4, (.12, 0)), (-14, -17, 7.5, (.1, 0)), (11, -15, 7, (.1, .05)), (17, -17, 8, (-.1, 0)),
                                       (-15, -6, 6.4, (-.08, 0)), (-17, -1.5, 7.4, (.1, .05)), (-14, 3.5, 5.8, (-.1, 0)), (-19, 8, 7.4, (0, .1)), (14.5, .5, 6.4, (.1, 0)), (17, 4.5, 7.6, (-.06, 0)), (15, 9, 6, (0, 0)), (-5, 16, 7, (0, 0)), (3.5, 17, 6.2, (.1, 0)), (9, 18, 7.4, (0, 0)), (-22, -14, 8, (.1, 0)))): palm(x, z, H, i+3, lean)
    # a sailing boat and a launch tower on the spit, both small
    w = simple('hull', '#ffffff', .4); r = simple('red', '#ff5a1f', .5)
    for x, z, s in ((-16, -95, 1.0), (22, -170, 1.3)):
        bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in ((x, .8, z), (x+3.2*s, .9, z), (x+.1, 9*s, z))]); add(bm, 'sail', w)
        bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in ((x-.2, .9, z), (x-2.4*s, .9, z), (x-.1, 7.6*s, z))]); add(bm, 'jib', r)
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((x+.2, -.6, z)) @ Matrix.Diagonal((6*s, 1.4, 1.6, 1))); add(bm, 'boat', w)
def world():
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; nt = w.node_tree; L = nt.links.new; bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord'); s = nt.nodes.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'], s.inputs[0])
    # lift the picture's treeline below our horizon
    mt = nt.nodes.new('ShaderNodeMath'); mt.operation = 'MAXIMUM'; L(s.outputs[2], mt.inputs[0]); mt.inputs[1].default_value = 0
    ad = nt.nodes.new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; L(mt.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = .9; ad.inputs[2].default_value = .46
    cb = nt.nodes.new('ShaderNodeCombineXYZ'); L(s.outputs[0], cb.inputs[0]); L(s.outputs[1], cb.inputs[1]); L(ad.outputs[0], cb.inputs[2])
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(world.rot)); L(cb.outputs[0], mp.inputs[0])
    e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(DL+'sunny_rose_garden/2k.hdr'); L(mp.outputs[0], e.inputs[0])
    cl = nt.nodes.new('ShaderNodeVectorMath'); cl.operation = 'MINIMUM'; L(e.outputs[0], cl.inputs[0]); cl.inputs[1].default_value = (2.2, 2.2, 2.2)
    hs = nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = 1.35; L(cl.outputs[0], hs.inputs['Color']); 
    tn = nt.nodes.new('ShaderNodeMix'); tn.data_type = 'RGBA'; tn.blend_type = 'MULTIPLY'; tn.inputs[0].default_value = 1; tn.inputs[7].default_value = (.72, .98, 1.32, 1); L(hs.outputs[0], tn.inputs[6]); L(tn.outputs[2], bg.inputs[0]); bg.inputs[1].default_value = world.strength
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = world.sun; sun.color = (1, .93, .82); sun.angle = math.radians(.9); o = bpy.data.objects.new('sun', sun); bpy.context.scene.collection.objects.link(o)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (G2B.to_3x3() @ SUN_DIR).to_track_quat('-Z', 'Y')
world.rot = 0; world.strength = 1.0; world.sun = 6.0
