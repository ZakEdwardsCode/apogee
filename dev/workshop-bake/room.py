from lib import *
random.seed(4)
R = random.random
X0, X1, ZB, ZF, EAVE, RIDGE, ZR = -8.5, 8.5, -6.5, 7.5, 4.6, 8.2, .5
def roof_y(z): return EAVE + (RIDGE-EAVE)*((z-ZB)/(ZR-ZB) if z < ZR else (ZF-z)/(ZF-ZR))
P = 2048.
def pr(x, y, w, h, i=3): return ((x+i)/P, 1-(y+h-i)/P, (x+w-i)/P, 1-(y+i)/P)
PRINT = dict(map=pr(0,0,1220,770), bp1=pr(1230,0,810,540), bp2=pr(1230,550,810,540), sign=pr(0,780,1220,180), post0=pr(0,1100,420,590), post1=pr(430,1100,420,590),
  post2=pr(860,1100,420,590), post3=pr(1290,1100,420,590), cal=pr(1720,1100,320,430), chalk=pr(1720,1540,320,500), paper0=pr(0,1790,180,250), paper1=pr(190,1790,180,250),
  **{f'lab{i}': pr(i*205,1700,200,80) for i in range(8)}, **{f'note{i}': pr(380+i*120,1790,110,110) for i in range(4)})

def card(name, cx, cy, cz, w, h, face='z', tilt=0, frame=None, d=.004):
    """a print on a wall. face: 'z' (back wall), 'x' (left wall), '-x' (right wall), '-z' front wall, 'y' lying flat"""
    M = {'z': T(cx, cy, cz, rz=tilt), 'x': T(cx, cy, cz, ry=90) @ T(rz=tilt), '-x': T(cx, cy, cz, ry=-90) @ T(rz=tilt), '-z': T(cx, cy, cz, ry=180) @ T(rz=tilt), 'y': T(cx, cy, cz, ry=tilt) @ T(rx=-90)}[face]
    if frame:
        for sx, sy, w2, h2 in ((0, h/2+.018, w+.072, .036), (0, -h/2-.018, w+.072, .036), (w/2+.018, 0, .036, h), (-w/2-.018, 0, .036, h)): box(sx, sy, .012, w2, h2, .03, 'pal', frame, .004, M=M, mode='lm')
    quad([(-w/2, -h/2, d), (w/2, -h/2, d), (w/2, h/2, d), (-w/2, h/2, d)], 'prints', PRINT[name], M=M)

# ------------------------------------------------------------------ shell
def shell():
    section('C')
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); f = bm.faces.new([bm.verts.new(p) for p in ((X0, 0, ZF), (X1, 0, ZF), (X1, 0, ZB), (X0, 0, ZB))])
    lm = bm.loops.layers.uv.new('LM')
    for l in f.loops: l[uv].uv = (l.vert.co.x/4, -l.vert.co.z/4); l[lm].uv = ((l.vert.co.x-X0)/(X1-X0), 1-(l.vert.co.z-ZB)/(ZF-ZB))
    o = finish(bm, 'floor', 'floor', 'floor')
    # slab edge
    for a, b in (((X0, -.16, ZF+.01), (X1, -.16, ZF+.01)), ((X0, -.16, ZB-.1), (X1, -.16, ZB-.1))): beam(a, b, .2, .3, color='grey')
    # ---- back wall
    section('N')
    door = (-5.7, -1.0, 0, 3.9)
    cl = [(.35, 2.75, 3.42, 4.28), (2.95, 5.35, 3.42, 4.28), (5.55, 7.95, 3.42, 4.28)]
    wall((0, 0, ZB), (1, 0, 0), X0, X1, 0, 3.1, [(door[0], door[1], 0, 3.1)], 'boards_teal', (0, 0, 1))
    wall((0, 0, ZB), (1, 0, 0), X0, X1, 3.1, EAVE, [(door[0], door[1], 3.1, 3.9)]+cl, 'boards_white', (0, 0, 1))
    # frame of the door
    for x in (door[0]-.07, door[1]+.07): box(x, 1.97, ZB+.03, .14, 3.94, .14)
    box((door[0]+door[1])/2, 3.98, ZB+.03, door[1]-door[0]+.42, .16, .16); box(-3.35, EAVE-.12, ZB+.1, 5.2, .24, .18, bevel=.012)
    # ledge + skirting
    box((door[1]+.14+X1)/2, 3.12, ZB+.11, X1-door[1]-.14, .045, .24, 'pine', grain=0)
    for a, b in ((X0, door[0]-.14), (door[1]+.14, X1)): box((a+b)/2, .08, ZB+.02, b-a, .16, .05)
    for h in cl: window(h, 'N', 3)
    # sliding door leaf on its track
    cyl((-8.35, 4.1, ZB+.16), (-.9, 4.1, ZB+.16), .022, 'darksteel')
    barn_door(-7.05, ZB+.17, 2.5, 3.95, 'yellow')
    # ---- left wall: three tall windows and a porthole
    section('W')
    wl = [(-4.9, -3.1, 1.15, 3.6), (-2.6, -.8, 1.15, 3.6), (3.0, 4.8, 1.15, 3.6)]
    wall((X0, 0, 0), (0, 0, 1), ZB, ZF, 0, 1.0, [], 'boards_teal', (1, 0, 0))
    wall((X0, 0, 0), (0, 0, 1), ZB, ZF, 1.0, EAVE, wl, 'boards_white', (1, 0, 0))
    gable(X0, 1); porthole(X0, 5.75, ZR, 1)
    box(X0+.03, 1.02, .5, .07, .06, ZF-ZB, 'pine', grain=2); box(X0+.02, .08, .5, .05, .16, ZF-ZB)
    for h in wl: window(h, 'W', 2, 3)
    stripes(X0, 1)
    # ---- right wall
    section('E')
    wr = [(.6, 2.5, 1.35, 3.6), (3.0, 4.9, 1.35, 3.6)]
    wall((X1, 0, 0), (0, 0, 1), ZB, ZF, 0, 1.0, [], 'boards_teal', (-1, 0, 0))
    wall((X1, 0, 0), (0, 0, 1), ZB, ZF, 1.0, EAVE, wr, 'boards_white', (-1, 0, 0))
    gable(X1, -1); porthole(X1, 5.75, ZR, -1)
    box(X1-.03, 1.02, .5, .07, .06, ZF-ZB, 'pine', grain=2); box(X1-.02, .08, .5, .05, .16, ZF-ZB)
    for h in wr: window(h, 'E', 2, 3)
    stripes(X1, -1)
    # ---- front wall
    section('S')
    wf = [(-6.2, -4.2, 1.35, 3.5), (-3.4, -1.4, 1.35, 3.5), (1.4, 3.4, 1.35, 3.5), (4.2, 6.2, 1.35, 3.5)]
    wall((0, 0, ZF), (1, 0, 0), X0, X1, 0, 1.0, [], 'boards_teal', (0, 0, -1))
    wall((0, 0, ZF), (1, 0, 0), X0, X1, 1.0, EAVE, wf, 'boards_white', (0, 0, -1))
    box(0, 1.02, ZF-.03, X1-X0, .06, .07, 'pine', grain=0); box(0, .08, ZF-.02, X1-X0, .16, .05)
    for h in wf: window(h, 'S', 2, 3)
    roof()

def stripes(x, s):
    """a painted band that follows the boards round the gable walls"""
    for i, c in enumerate(('coral', 'yellow', 'aqua')):
        y0 = 4.06+i*.125; pts = [(x+s*.0035, y, z) for y, z in ((y0, ZB), (y0, ZF), (y0+.1, ZF), (y0+.1, ZB))]
        quad(pts if s < 0 else [pts[1], pts[0], pts[3], pts[2]], 'pal', color=c)

def gable(x, s):
    """triangle above the eaves, with a hole for the porthole"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); cy, cz, r = 5.75, ZR, .72; n = 32; C = [(cz+r*math.cos(2*math.pi*i/n), cy+r*math.sin(2*math.pi*i/n)) for i in range(n)]
    def edge(z, y):  # push outwards from the circle centre to the triangle outline
        dz, dy = z-cz, y-cy; best = 1e9
        for (az, ay), (bz, by) in (((ZB, EAVE), (ZF, EAVE)), ((ZF, EAVE), (ZR, RIDGE)), ((ZR, RIDGE), (ZB, EAVE))):
            ez, ey = bz-az, by-ay; det = dz*(-ey)+ez*dy
            if abs(det) < 1e-9: continue
            t = ((az-cz)*(-ey)+ez*(ay-cy))/det; u = (dz*(ay-cy)-dy*(az-cz))/det
            if t > 0 and -1e-6 <= u <= 1+1e-6: best = min(best, t)
        return (cz+dz*best, cy+dy*best)
    # radial fan including the three corners exactly
    angs = sorted([2*math.pi*i/n for i in range(n)]+[math.atan2(y-cy, z-cz) % (2*math.pi) for z, y in ((ZB, EAVE), (ZF, EAVE), (ZR, RIDGE))])
    pts = [((cz+r*math.cos(a), cy+r*math.sin(a)), edge(cz+math.cos(a), cy+math.sin(a))) for a in angs]
    for i in range(len(pts)):
        a, b = pts[i], pts[(i+1) % len(pts)]
        for off in (0, -s*.2):
            f = bm.faces.new([bm.verts.new((x+off, p[1], p[0])) for p in (a[0], a[1], b[1], b[0])]); f.normal_update()
            if f.normal.x*(s if off == 0 else -s) < 0: f.normal_flip()
            for l in f.loops: l[uv].uv = (l.vert.co.z/2, l.vert.co.y/2)
    split_block(finish(bm, 'gable', 'boards_white', 'lm'), Vector((s, 0, 0)))

def porthole(x, y, z, s):
    M = T(x-s*.12, y, z, rz=-90*s)
    lathe([(.72, -.1), (.72, .13), (.80, .15), (.86, .13), (.86, .11)], 'coral', 40, M, 'vc')
    for a in (0, 90): 
        c, d = math.cos(math.radians(a+45)), math.sin(math.radians(a+45)); beam((x-s*.08, y-.72*d, z-.72*c), (x-s*.08, y+.72*d, z+.72*c), .035, .05)

def window(h, side, nx, ny=1):
    a0, a1, b0, b1 = h; fr = .055
    def B(a, b, w, hh, d=.07, inset=-.08, **k):
        if side == 'N': box(a, b, ZB+inset, w, hh, d, **k)
        elif side == 'S': box(a, b, ZF-inset, w, hh, d, **k)
        elif side == 'W': box(X0+inset, b, a, d, hh, w, **k)
        else: box(X1-inset, b, a, d, hh, w, **k)
    for a in (a0+fr/2, a1-fr/2): B(a, (b0+b1)/2, fr, b1-b0)
    for b in (b0+fr/2, b1-fr/2): B((a0+a1)/2, b, a1-a0, fr)
    for i in range(1, nx): B(a0+(a1-a0)*i/nx, (b0+b1)/2, .04, b1-b0, .05)
    for i in range(1, ny): B((a0+a1)/2, b0+(b1-b0)*i/ny, a1-a0, .03, .04)
    # casing + sill
    for a in (a0-.05, a1+.05): B(a, (b0+b1)/2, .1, b1-b0+.2, .03, .015)
    B((a0+a1)/2, b1+.05, a1-a0+.2, .1, .035, .017)
    if side != 'N': B((a0+a1)/2, b0-.02, a1-a0+.26, .045, .2, .08, material='pine')

def barn_door(cx, z, w, h, col):
    y0 = .06
    for i in range(10): box(cx-w/2+w*(i+.5)/10, y0+h*.28, z, w/10-.006, h*.56, .04, color=col, bevel=.006)
    fr = .13
    for x in (cx-w/2+fr/2, cx+w/2-fr/2): box(x, y0+h/2, z+.03, fr, h, .06)
    for y in (y0+fr/2, y0+h*.56, y0+h-fr/2): box(cx, y, z+.032, w-.02, fr, .06)
    beam((cx-w/2+.12, y0+.12, z+.03), (cx+w/2-.12, y0+h*.56-.06, z+.03), .045, .12, up=(0, 1, 0))
    for i in range(1, 3): box(cx-w/2+w*i/3, y0+h*.78, z+.02, .05, h*.42, .05)
    box(cx, y0+h*.78, z+.02, w-.1, .045, .045)
    for x in (cx-w*.32, cx+w*.32):
        box(x, y0+h+.02, z+.04, .05, .22, .02, color='darksteel', bevel=.004); cyl((x, 4.13, z-.03), (x, 4.13, z+.03), .055, 'darksteel', 16)
    cyl((cx+w/2-.07, 1.0, z+.1), (cx+w/2-.07, 1.35, z+.1), .012, 'darksteel', 10)

SKY_B = [(-7.6, -5.4), (-4.8, -2.0), (-1.4, 1.4), (2.0, 4.8), (5.4, 7.6)]
def roof():
    door = (-5.7, -1.0)
    section('R')
    Lb = math.hypot(ZR-ZB, RIDGE-EAVE); d = Vector((0, (RIDGE-EAVE)/Lb, (ZR-ZB)/Lb)); d2 = Vector((0, d.y, -d.z))
    for O, V, N, holes in (((0, EAVE, ZB), d, Vector((0, -d.z, d.y)), [(a, b, .5, 2.2) for a, b in SKY_B]), ((0, EAVE, ZF), d2, Vector((0, -d.z, -d.y)), [(a, b, 3.2, 5.3) for a, b in SKY_B])):
        section('R' if O[2] == ZB else 'R2')
        wall(O, (1, 0, 0), X0, X1, 0, Lb, holes, 'boards_white', N, .16, grain_v=False, vdir=V, off=(.3, .1))
        O = Vector(O)
        for a, b, s0, s1 in holes:
            n = 4 if b-a > 2.5 else 3
            for i in range(1, n): x = a+(b-a)*i/n; p, q = O+V*s0-N*.08, O+V*s1-N*.08; p.x = q.x = x; beam(p, q, .04, .05, up=N)
        # purlins
        for s in (2.55, 4.4 if holes[0][2] < 1 else 2.85, 5.7, 7.2):
            p = O+V*s+N*.06; beam((X0, p.y, p.z), (X1, p.y, p.z), .07, .13, up=N, bevel=0)
    section('R')
    box(0, RIDGE-.12, ZR, X1-X0, .2, .09, bevel=.006)
    # trusses in white-painted timber
    for x in (-8.32, -5.1, -1.7, 1.7, 5.1, 8.32):
        for (za, s) in ((ZB, 1), (ZF, -1)):
            a = Vector((x, EAVE-.02, za+s*.02)); b = Vector((x, RIDGE-.2, ZR)); N = Vector((0, -d.z, s*d.y))
            beam(a+N*.2, b+N*.06, .1, .22, up=N, bevel=.012, sec='R' if s == 1 else 'R2')
            sec = {1: 'N', -1: 'S'}[s] if abs(x) < 8 else ('W' if x < 0 else 'E')
            if s == 1 and door[0] < x < door[1]: continue   # carried by the header over the door
            box(x, EAVE/2, za+s*.11, .16, EAVE, .2, bevel=.012, sec=sec)
            beam((x, 3.35, za+s*.16), (x, roof_y(za+s*1.35)-.24, za+s*1.35), .09, .12, bevel=.01, sec=sec, up=(0, 0, 1))
        zc = 2.3; yc = 6.62
        for o in (-.075, .075): beam((x+o, yc, ZR-zc-.45), (x+o, yc, ZR+zc+.45), .045, .19, bevel=.01)
        box(x, (yc+RIDGE)/2-.1, ZR, .1, RIDGE-yc-.1, .16, bevel=.01)
        for s in (-1, 1): beam((x, yc+.06, ZR+s*.12), (x, roof_y(ZR+s*1.35)-.22, ZR+s*1.35), .07, .11, bevel=.008, up=(0, 0, 1))
        for z in (ZR-zc, ZR+zc, ZR): cyl((x-.115, yc, z), (x+.115, yc, z), .025, 'darksteel', 8)

# ------------------------------------------------------------------ furniture
def nose_profile(L, r, n=12, kind='ogive'):
    out = []
    for i in range(n+1):
        t = i/n; x = t*L
        if kind == 'cone': y = r*(1-t)
        elif kind == 'ell': y = r*math.sqrt(max(0, 1-t*t))
        else: rho = (r*r+L*L)/(2*r); y = math.sqrt(max(0, rho*rho-x*x))+r-rho
        out.append((max(y, 0), x))
    return out
def nose(M, L, r, col, kind='ogive', band=None):
    base = [(0, -r*.7), (r*.9, -r*.7), (r*.9, 0), (r, 0)]
    prof = base+nose_profile(L, r, 12, kind)[1:]; lathe(prof, col, 24, M, colors=['cream']*3+[band or col]+[col]*30)
def tube(p, q, r, col, band=None, segs=20):
    p, q = Vector(p), Vector(q); d = q-p; L = d.length; M = Matrix.Translation(p) @ Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4()
    pr = [(r*.9, .012), (r*.9, 0), (r, 0), (r, L*.72), (r, L*.8), (r, L), (r*.9, L), (r*.9, L-.012), (0, L-.013)]
    lathe(pr, col, segs, M, colors=['kraft', 'kraft', col, band or col, col, 'kraft', 'kraft', 'black'])
def fin_shape(M, root, tip, span, sweep, col, th=.006):
    bm = bmesh.new(); pts = [(0, 0), (0, root), (span, root-sweep), (span, root-sweep-tip)]
    vs = [bm.verts.new((x, y, -th/2)) for x, y in pts]; f = bm.faces.new(vs); r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in r['geom']:
        if isinstance(v, bmesh.types.BMVert): v.co.z += th
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=th*.3, segments=1, affect='EDGES'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); box_uv(bm, 'pal', color=col); finish(bm, 'fin', 'pal', 'vc', M)
def mini_rocket(x, y, z, h, a, b, n=4, ry=0):
    r = h*.055; M = T(x, y, z, ry=ry); lathe([(0, .02*h), (r*.7, .02*h), (r, .05*h), (r, .28*h), (r, .34*h), (r, .7*h)]+[(q[0], .7*h+q[1]) for q in nose_profile(h*.28, r, 9)[1:]], a, 20, M, colors=['black', 'black', a, b, a]+[b]*12)
    for i in range(n): fin_shape(M @ T(ry=360*i/n+20) @ T(r*.95, 0, 0), h*.2, h*.09, h*.12, h*.13, b, max(.004, h*.012))

def bench(x0, x1, z, depth=.75, h=.92, face=1, cols=('coral', 'yellow', 'sky', 'leaf'), gap=None, sec=None):
    """workbench against a wall along x; face=+1 looks towards +z"""
    zc = z+face*depth/2; w = x1-x0
    box((x0+x1)/2, h-.03, zc, w, .06, depth, 'pine', grain=0, bevel=.012, sec=sec)
    box((x0+x1)/2, h-.1, zc, w-.1, .09, depth-.12, color='white', sec=sec)
    n = round(w/.72); uw = (w-.12)/n
    for i in range(n):
        cx = x0+.06+uw*(i+.5)
        if gap and i in gap:
            continue
        c = cols[i % len(cols)]; box(cx, .43, zc-face*.03, uw-.012, .72, depth-.14, color='white', bevel=.006, sec=sec)
        ys = ((.145, .2), (.35, .17), (.53, .15), (.69, .13)) if i % 2 == 0 else ((.27, .44), (.62, .22))
        for y, hh in ys:
            box(cx, y, zc+face*(depth/2-.092), uw-.04, hh, .022, color=c, bevel=.006, sec=sec)
            cyl((cx-.07, y+hh*.22, zc+face*(depth/2-.062)), (cx+.07, y+hh*.22, zc+face*(depth/2-.062)), .008, 'chrome', 8, sec=sec)
    box((x0+x1)/2, .035, zc-face*.05, w-.16, .07, depth-.2, color='navy', bevel=0, sec=sec)
    for x in (x0+.05, x1-.05):
        for zz in (zc-depth/2+.06, zc+depth/2-.06): box(x, .43, zz, .08, .86, .08, 'pine', grain=1, sec=sec)

def shelf_rack(x0, x1, z, depth, levels, H, col='white', face=1):
    for x in (x0, x1):
        for zz in (z+.03, z+face*depth-.03): box(x, H/2, zz, .045, H, .045, color=col, bevel=.006)
        for y in levels: box(x, y-.05, z+face*depth/2, .03, .04, depth-.06, color=col, bevel=.004)
    for y in levels:
        box((x0+x1)/2, y-.015, z+face*depth/2, x1-x0, .035, depth, 'ply', grain=0, bevel=.005)
        box((x0+x1)/2, y-.05, z+face*(depth-.03), x1-x0, .05, .025, color=col, bevel=.004)
    # cross brace
    for a, b in (((x0, .4, z+.01), (x1, 1.6, z+.01)), ((x1, .4, z+.01), (x0, 1.6, z+.01))): beam(a, b, .008, .03, color='darksteel', bevel=0, up=(0, 1, 0))

def pegboard(x0, x1, y0, y1, z):
    box((x0+x1)/2, (y0+y1)/2, z+.02, x1-x0, y1-y0, .02, color='yellow', bevel=.005)
    for x, y, w, h in (((x0+x1)/2, y0, x1-x0+.06, .05), ((x0+x1)/2, y1, x1-x0+.06, .05), (x0, (y0+y1)/2, .05, y1-y0), (x1, (y0+y1)/2, .05, y1-y0)): box(x, y, z+.025, w, h, .05, 'pine', bevel=.006)
    # holes, as little dark discs
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); s = .1
    for i in range(1, int((x1-x0)/s)):
        for j in range(1, int((y1-y0)/s)):
            c = Vector((x0+i*s, y0+j*s, z+.0312)); vs = [bm.verts.new(c+Vector((.0085*math.cos(k*math.pi/3), .0085*math.sin(k*math.pi/3), 0))) for k in range(6)]; bm.faces.new(vs)
    box_uv(bm, 'pal', color='black'); finish(bm, 'holes', 'pal', 'vc')

def pendant(x, z, y, col, top):
    lathe([(0, .30), (.035, .30), (.04, .22), (.075, .2), (.1, .16), (.2, .07), (.24, 0), (.245, -.005), (.236, -.002), (.19, .06), (.09, .15), (0, .16)], col, 32, T(x, y, z), colors=[col]*8+['white']*4, sharp=50)
    lathe([(0, .02), (.03, .025), (.045, .055), (.035, .09), (.02, .12), (0, .13)], 'glow', 16, T(x, y, z), 'none', 'emit')
    cyl((x, y+.29, z), (x, top, z), .007, 'black', 6)
    lathe([(0, 0), (.05, 0), (.05, .03), (0, .03)], 'white', 16, T(x, top-.03, z))
    l = bpy.data.lights.new('pend', 'POINT'); l.energy = 22; l.color = (1, .76, .46); l.shadow_soft_size = .05; o = bpy.data.objects.new('pend', l); o.location = G2B @ Vector((x, y-.04, z)); bpy.context.scene.collection.objects.link(o)

def bell_chute(x, top, z, Rr, H, cols, seed, gores=12, twist=0, tail=.7):
    """a canopy hung up by its apex to dry"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); rnd = random.Random(seed); ph = [rnd.random()*6.28 for _ in range(4)]; per = 6; n = gores*per; m = 22; rows = []
    for j in range(m+1):
        t = j/m; row = []
        for i in range(n):
            a = 2*math.pi*i/n; base = Rr*(.05+.95*(1-(1-t)**1.7))*(1-.26*max(0, t-.55)**1.0)
            fold = (.05+.2*t)*math.cos(a*gores)+.10*t*math.sin(a*3+ph[0])+.07*t*math.sin(a*5+ph[1])
            r = base*(1+fold); hem = .05*math.sin(a*gores*1.0+1.57)*t**4+.07*math.sin(a*2+ph[2])*t*t
            row.append(bm.verts.new((x+r*math.cos(a+twist*t), top-H*(t**.92)+hem, z+r*math.sin(a+twist*t))))
        rows.append(row)
    for j in range(m):
        for i in range(n):
            f = bm.faces.new((rows[j][i], rows[j][(i+1) % n], rows[j+1][(i+1) % n], rows[j+1][i])); f.smooth = True
            c = cols[((i+per//2)//per) % len(cols)] if j < m-1 else 'white'
            for l in f.loops: l[uv].uv = pal_uv(c)
    skirt = [rows[m][i*per].co.copy() for i in range(gores)]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); finish(bm, 'chute', 'cloth', 'cloth')
    e = Vector((x+.05, top-H-tail, z+.03))
    for p in skirt: cyl(p, e+Vector((rnd.random()*.04, 0, rnd.random()*.04)), .0035, 'cream', 4, caps=False)
    cyl(e, e-Vector((0, .3, 0)), .012, 'orange', 6); cyl((x, top-.02, z), (x, roof_y(z)-.05, z), .006, 'cream', 5)

def disc_chute(M, Rr, cols, gores=16, depth=.42):
    """a canopy opened out like a parasol, seen from below"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); per = 6; n = gores*per; m = 14; rows = []
    for j in range(m+1):
        t = .07+.93*j/m
        rows.append([bm.verts.new((Rr*t*math.cos(2*math.pi*i/n)*(1-.035*t*abs(math.cos(math.pi*i/per))**.5), -depth*t*t+.05*t*(1-abs(math.cos(math.pi*i/per))), Rr*t*math.sin(2*math.pi*i/n)*(1-.035*t*abs(math.cos(math.pi*i/per))**.5))) for i in range(n)])
    for j in range(m):
        for i in range(n):
            f = bm.faces.new((rows[j][i], rows[j][(i+1) % n], rows[j+1][(i+1) % n], rows[j+1][i])); f.smooth = True; g = i//per
            c = cols[g % len(cols)] if not (j in (8, 9)) else 'white'
            for l in f.loops: l[uv].uv = pal_uv(c)
    skirt = [M @ rows[m][i*per].co for i in range(gores)]
    finish(bm, 'disc', 'cloth', 'cloth', M)
    e = M @ Vector((0, -Rr*1.5, 0))
    for p in skirt: cyl(p, e, .004, 'cream', 4, caps=False)
    return e
