from room import *

def back_wall():
    section('N'); z = ZB
    bench(1.92, 4.92, z, cols=('coral', 'yellow', 'sky', 'leaf', 'berry'), gap=(1,))
    prop('wooden_crate_01', T(3.0, .08, z+.4), keep=2500)
    pegboard(1.96, 4.86, 1.38, 2.92, z)
    g = z+.05; BX = .82
    for pid, x, y, rz, s in (('cross_pein_hammer', 1.18, 2.42, 0, 1.9), ('adjustable_wrench', 1.48, 2.42, 0, 1.7), ('pipe_wrench', 1.78, 2.42, 0, 1.35), ('pliers', 2.06, 2.55, 0, 1.9),
                              ('ratchet_wrench', 2.3, 2.5, 0, 1.7), ('bolt_cutters_01', 3.92, 2.22, 0, 1.15), ('vintage_hand_drill', 3.55, 2.25, 0, 1.35)):
        prop(pid, T(x+BX, y, g+.02, rz=rz, s=s), keep=2500)
    prop('handsaw_wood', T(BX+2.62, 2.62, g+.01, ry=90, s=1.15), keep=2000)
    for i in range(4): prop('combination_wrench', T(BX+1.14+i*.135, 1.86, g+.01, rx=90, s=1.5-.2*i))
    prop('tongue_groove_pliers', T(BX+1.80, 1.84, g+.015, rx=90, s=1.6))
    prop('screwdrivers_02', T(BX+2.12, 1.86, g+.02, rx=90, s=1.5), keep=1500)
    prop('hand_plane_no4', T(BX+2.98, 1.62, z+.13, ry=8), keep=2500); box(BX+2.98, 1.59, z+.14, .5, .025, .16, 'pine')
    for i, c in enumerate(('berry', 'yellow', 'white', 'leaf', 'sky')):   # tape and cord reels on a dowel
        lathe([(.03, -.02), (.075, -.02), (.075, .02), (.03, .02)], c, 20, T(BX+2.72+i*.055, 2.07, z+.11, rz=90))
    cyl((BX+2.62, 2.07, z+.11), (BX+3.04, 2.07, z+.11), .012, 'steel', 8)
    # on the bench
    y = .92
    prop('bench_vice_01', T(BX+.98, y+.12, z+.58, ry=10, s=.135))
    prop('metal_toolbox', T(BX+1.62, y, z+.3, ry=-8), keep=3500)
    prop('spray_paint_bottles', T(BX+2.06, y, z+.22, ry=20), pick=['spray_paint_bottles'], keep=2500); prop('spray_paint_bottles_02', T(BX+2.28, y, z+.3, ry=-30), keep=2500)
    prop('desk_lamp_arm_01', T(BX+2.6, y+.09, z+.22, ry=70), keep=5000)
    prop('retro_multimeter', T(BX+3.2, y, z+.28, ry=-14), keep=3500)
    prop('Drill_01', T(BX+3.02, y, z+.55, ry=35)); prop('measuring_tape_01', T(BX+2.45, y, z+.62, ry=60))
    prop('potted_plant_04', T(BX+4.2, y, z+.25), keep=4500); prop('rubber_duck_toy', T(BX+3.95, y, z+.25, ry=-25, s=.62), keep=1800)
    prop('clipboard', T(BX+3.72, y, z+.5, ry=20), keep=1500)
    # a part-built airframe on the bench
    tube((BX+1.35, y+.052, z+.62), (BX+2.15, y+.052, z+.6), .052, 'white', 'coral'); nose(T(BX+2.18, y+.052, z+.6, rz=-92), .24, .052, 'coral')
    card('paper0', BX+3.42, y+.003, z+.52, .21, .29, 'y', 12)
    # ledge of finished rockets
    for i, (a, b, h, n) in enumerate((('white', 'coral', .30, 4), ('yellow', 'navy', .22, 3), ('sky', 'white', .30, 4), ('berry', 'cream', .24, 3), ('mint', 'tealdark', .27, 4), ('coral', 'white', .19, 3), ('white', 'violet', .28, 5), ('leaf', 'yellow', .23, 4))):
        mini_rocket(4.75+i*.44, 3.145, z+.12, h*.95, a, b, n, ry=i*31)
    # storage rack
    lv = (.28, .95, 1.6, 2.2); x0, x1 = 5.4, 8.12; shelf_rack(x0, x1, z+.06, .62, lv, 2.62)
    zz = z+.38
    cols = ('coral', 'yellow', 'sky', 'berry', 'leaf', 'violet', 'white', 'orange', 'aqua')
    for i in range(9):
        r = (.05, .065, .045, .075, .055, .07, .05, .06, .045)[i]; nose(T(5.6+i*.15, 2.2+r*.7+.002, zz+.06*(i % 2)), (.26, .3, .2, .34, .3, .24, .28, .33, .2)[i], r, cols[i], ('ogive', 'ell', 'cone')[i % 3], 'white' if i % 2 else None)
    prop('cardboard_box_01', T(7.25, 2.2, zz-.02, ry=8, s=.95), keep=3000); prop('football', T(7.8, 2.2, zz, ry=30), pick=['football_inflated'], recenter=True) 
    for row in range(3):   # tubes stacked end-on
        for i in range(6-row):
            r = .058; tube((5.56+r+i*2.06*r+row*r, 1.6+r+row*r*1.76, zz-.26), (5.56+r+i*2.06*r+row*r, 1.6+r+row*r*1.76, zz+.24+.05*R()), r, cols[(i*2+row*3) % 9], segs=16)
    prop('plastic_crate_02', T(6.6, 1.6, zz, s=.95), keep=5000); prop('plastic_crate_01', T(7.12, 1.6, zz, ry=90), keep=6000); prop('industrial_microscope', T(7.75, 1.6, zz+.04, ry=-20, s=1.0), keep=4000)
    for i in range(5): fin_shape(T(6.46+i*.07, 1.72, zz-.12, ry=80), .24, .1, .2, .11, cols[i], .008)
    for i, c in enumerate(('teal', 'yellow', 'coral', 'sky')):   # storage bins
        x = 5.7+i*.43; box(x, .95+.12, zz+.02, .38, .24, .46, color=c, bevel=.018); box(x, .95+.245, zz+.02, .33, .01, .41, color='navy', bevel=0); card(f'lab{i}', x, 1.07, zz+.253, .2, .08)
        for k in range(6): cyl((x-.12+.05*k, 1.19, zz-.1+.05*(k % 3)), (x-.12+.05*k+.01, 1.27+.03*(k % 2), zz-.06+.05*(k % 3)), .02, ('white', 'berry', 'yellow', 'steel')[(k+i) % 4], 10)
    prop('plastic_crate_03', T(7.62, .95, zz, ry=0), keep=6000)
    prop('wooden_crate_02', T(6.1, .28, zz, ry=90), keep=2500); prop('metal_tool_chest', T(7.1, .28, zz), keep=5000)
    for i in range(3): lathe([(.05, 0), (.16, 0), (.16, .02), (.13, .025), (.13, .085), (.16, .09), (.16, .11), (.05, .11)], ('orange', 'aqua', 'berry')[i], 28, T(7.75, .28+i*.112, zz), colors=['black']*3+[('orange', 'aqua', 'berry')[i]]+['black']*3)
    # by the door: surfboards, life ring, jacket, extinguisher
    surfboard(-.38, z+.36, 2.15, 'coral', 'white', 9, 4); surfboard(.2, z+.32, 1.95, 'aqua', 'yellow', 9, -4)
    card('bp1', 1.08, 2.2, z, .86, .573, 'z', -1); card('note0', .78, 1.78, z, .1, .1, 'z', 5); card('note2', .94, 1.76, z, .1, .1, 'z', -4); card('paper1', 1.3, 1.7, z, .2, .28, 'z', 2)
    prop('korean_fire_extinguisher_01', T(-6.05, 0, z+.34, ry=15), keep=4000)
    box(-3.35, 4.2, z+.82, 3.2, .52, .05, color='white', bevel=.01); card('sign', -3.35, 4.2, z+.847, 3.05, .45)
    for q in (-1.3, 1.3): cyl((-3.35+q, 4.45, z+.82), (-3.35+q, roof_y(z+.82)-.05, z+.82), .008, 'darksteel', 8)
    prop('wall_clock', T(1.08, 2.82, z+.01, s=1.5), keep=2500)

def surfboard(x, z, L, a, b, lean, roll):
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); n = 26; m = 14; rings = []
    for i in range(n+1):
        t = i/n; w = .27*(math.sin(math.pi*min(1, t*.96+.04)**.86)**.62) if 0 < t < 1 else .004; th = .032*(max(0, math.sin(math.pi*t))**.5)+.002; rk = .10*(t-.35)**2*(1 if t > .35 else .5)
        rings.append([bm.verts.new((w*math.cos(2*math.pi*k/m), t*L, th*math.sin(2*math.pi*k/m)-rk)) for k in range(m)])
    for i in range(n):
        for k in range(m):
            f = bm.faces.new((rings[i][k], rings[i][(k+1) % m], rings[i+1][(k+1) % m], rings[i+1][k])); f.smooth = True; t = i/n
            c = b if .55 < t < .62 or .66 < t < .69 or t < .14 else a
            for l in f.loops: l[uv].uv = pal_uv(c)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); finish(bm, 'surf', 'pal', 'vc', T(x, 0, z, rx=-lean, rz=roll))

def printer(x, y, z, ry=0):
    M = T(x, y, z, ry=ry); w = .46
    def b(*a, **k): return box(*a, M=M, **k)
    b(0, .05, 0, w, .1, w, color='white', bevel=.015); b(0, .56, 0, w, .06, w, color='white', bevel=.012)
    for sx in (-1, 1):
        for sz in (-1, 1): b(sx*(w/2-.025), .32, sz*(w/2-.025), .05, .46, .05, color='teal', bevel=.008)
    b(0, .16, 0, .32, .012, .32, color='darksteel', bevel=.003); b(0, .43, .0, w-.06, .022, .03, color='steel', bevel=.004); b(.02, .41, .02, .07, .085, .07, color='orange', bevel=.01)
    lathe([(0, 0), (.012, 0), (.004, -.03), (0, -.03)], 'brass', 10, M @ T(.02, .368, .02))
    lathe([(0, 0), (.085, 0)]+[(.085*math.sqrt(1-(k/12)**2*.55), k/12*.18) for k in range(1, 13)]+[(.05, .18), (0, .175)], 'coral', 28, M @ T(.0, .168, 0))
    b(.13, .05, w/2+.004, .12, .055, .008, color='navy', bevel=.002); cyl(M @ Vector((-.1, .05, w/2)), M @ Vector((-.1, .05, w/2+.02)), .022, 'yellow', 16)
    lathe([(.03, -.035), (.1, -.035), (.1, -.03), (.085, -.028), (.085, .028), (.1, .03), (.1, .035), (.03, .035)], 'orange', 28, M @ T(0, .70, 0, rz=90), colors=['white', 'white', 'white', 'orange', 'white', 'white', 'white'])
    for s in (-.06, .06): b(s, .65, 0, .012, .14, .05, color='white', bevel=.003)

def left_wall():
    section('W'); x = X0
    # bench under the first two windows, with the printers
    L = T(0, 0, 0)
    n0 = len(OBJS); bench(-5.3, -.45, 0, .75, .92, 1, ('aqua', 'coral', 'yellow', 'violet'), gap=(3,)); rot = G2B @ (Matrix.Translation((x, 0, -5.75)) @ T(ry=90)) @ G2B.inverted()
    # bench() works along x; swing it onto the left wall: local x -> -z... so mirror by rotation of 90 deg about y
    for o in OBJS[n0:]: o.data.transform(rot)
    zz = lambda t: -5.75-t
    printer(x+.4, .92, -4.7, 82); printer(x+.4, .92, -3.95, 96)
    prop('classic_laptop', T(x+.42, .92, -2.7, ry=80, s=.62), keep=4500); prop('binder_notebook', T(x+.5, .92, -2.1, ry=70), pick=['binder_notebook_closed'], keep=1500, recenter=True)
    prop('potted_plant_04', T(x+.2, .92, -1.55), keep=4500); prop('circuit_board', T(x+.45, .92, -1.35, ry=20, s=.6), keep=4000)
    prop('metal_stool_01', T(x+1.15, 0, -2.6), keep=3500); prop('wicker_basket_01', T(x+.4, .92, -.8, ry=5), keep=6000)
    # map, blueprints
    card('map', x, 2.35, 1.1, 2.1, 1.325, 'x', frame='white')
    card('bp1', x, 1.55, 5.75, .95, .633, 'x', -1.5); card('bp2', x, 2.35, 5.75, .95, .633, 'x', 1.2)
    for k in range(4): card(f'note{k}', x, 1.42+.0*k, .45+k*.17, .11, .11, 'x', (-6, 4, -3, 7)[k])
    card('cal', x, 2.3, 6.65, .36, .484, 'x', 1)
    # propped-up tubes in a painted drum
    drum(x+.62, 2.35, 'coral', 11)
    # drill press and its stand
    box(x+.5, .36, .55, .6, .72, .55, color='sky', bevel=.012); box(x+.5, .74, .55, .66, .04, .61, 'pine'); prop('drill_press_01', T(x+.5, .76, .55, ry=90), keep=9000)
    prop('pachira_aquatica_01', T(x+.75, .38, 3.9, ry=40), pick=['pachira_aquatica_01_bark_d', 'pachira_aquatica_01_leaves_d'], keep=9000, recenter=True); pot(x+.75, 3.9, .27, .42, 'yellow')
    lathe([(0, .012), (1.25, .012), (1.27, .006), (1.27, 0)], 'aqua', 48, T(x+1.75, 0, 5.4), colors=['aqua']*3, mode='lm'); lathe([(0, .014), (.95, .014)], 'cream', 48, T(x+1.75, 0, 5.4), mode='lm'); lathe([(0, .016), (.55, .016)], 'coral', 48, T(x+1.75, 0, 5.4), mode='lm')
    prop('mid_century_lounge_chair', T(x+1.3, 0, 5.35, ry=70), keep=5000); prop('modern_coffee_table_01', T(x+2.4, 0, 5.5, ry=0), keep=2000)
    prop('tea_set_01', T(x+2.4, .39, 5.45, ry=30, s=.5), keep=9000)
    prop('standing_chalkboard_01', T(-6.6, 0, 3.0, ry=62)); 
    M = T(-6.6, 0, 3.0, ry=62) @ T(0, .83, .2, rx=-13.5)
    quad([(-.32, -.5, 0), (.32, -.5, 0), (.32, .5, 0), (-.32, .5, 0)], 'prints', PRINT['chalk'], M=M)

def pot(x, z, r, h, col):
    lathe([(0, .0), (r*.72, 0), (r*.76, .02), (r, h-.05), (r*1.06, h-.05), (r*1.06, h), (r*.95, h), (r*.9, h-.05), (0, h-.04)], col, 28, T(x, 0, z), colors=[col]*7+['kraft'])

def drum(x, z, col, n, sec=None):
    lathe([(0, 0), (.27, 0), (.28, .015), (.275, .03), (.27, .2), (.28, .21), (.27, .22), (.27, .4), (.28, .41), (.27, .42), (.27, .6), (.282, .61), (.282, .63), (.262, .63), (.262, .05), (0, .05)], col, 32, T(x, 0, z), colors=[col]*5+['white']*5+[col]*5)
    rnd = random.Random(n*7); cc = ('white', 'yellow', 'sky', 'coral', 'leaf', 'berry', 'violet', 'aqua')
    for i in range(n):
        a = i*2.4; r = .20*math.sqrt((i+.5)/n); p = Vector((x+r*math.cos(a), .05, z+r*math.sin(a))); L = 1.1+rnd.random()*.9
        q = p+Vector((math.cos(a)*r*.45+(-.03 if x > 0 else .0), L, math.sin(a)*r*.45)); tube(p, q, .028+.016*rnd.random(), cc[i % 8], 'white' if i % 3 == 0 else None, 14)

def bench0(x):
    # low plinth with nose cones waiting for paint
    box(x-.4, .3, -2.35, .62, .6, 1.7, color='sky', bevel=.012); box(x-.4, .62, -2.35, .68, .04, 1.76, 'pine', grain=2)
    for i, (c, L, r, k) in enumerate((('yellow', .42, .11, 'ogive'), ('coral', .5, .1, 'cone'), ('leaf', .34, .12, 'ell'), ('violet', .56, .1, 'ogive'))): nose(T(x-.4+.08*(i % 2), .64+r*.7, -2.98+i*.42), L, r, c, k, 'white' if i % 2 == 0 else None)

def right_wall():
    section('E'); x = X1
    # travel posters between rack corner and window
    for i in range(4): card(f'post{i}', x, 2.25, -4.75+i*1.18, .84, 1.18, '-x', frame='white')
    drum(x-.55, -4.9, 'teal', 13); drum(x-.5, -4.15, 'yellow', 9)
    bench0(x)
    prop('potted_plant_01', T(x-.6, 0, -.6), keep=16000)
    # long shelf with parachutes folded flat and helmets
    # low cabinet under windows
    n0 = len(OBJS); bench(0, 4.4, 0, .6, .8, 1, ('berry', 'aqua', 'yellow', 'coral')); rot = G2B @ (Matrix.Translation((x, 0, .4)) @ T(ry=-90)) @ G2B.inverted()
    for o in OBJS[n0:]: o.data.transform(rot)
    prop('boombox', T(x-.32, .8, 1.3, ry=-80, s=.85), keep=4500); globe(x-.34, .8, 2.2); prop('anthurium_botany_01', T(x-.32, 1.0, 3.2), pick=['anthurium_botany_01_a'], keep=9000, recenter=True); lathe([(0, 0), (.1, 0), (.13, .2), (.12, .2), (.1, .16), (0, .16)], 'berry', 24, T(x-.32, .8, 3.2))
    for i, c in enumerate(('coral', 'yellow', 'sky', 'berry', 'leaf')):   # folded canopies
        box(x-.33, .83+i*.052, 4.1, .4, .046, .34, color=c, bevel=.02, seg=2, mode='vc')
    prop('hand_truck', T(x-.55, 0, 5.4, ry=-75), keep=5000); prop('wooden_crate_02', T(x-.72, .08, 5.45, ry=95), keep=2500)
    prop('wooden_ladder', T(x-1.3, 0, 6.5, ry=20), keep=3500)
    prop('life_jacket', T(x-.12, 2.0, 5.9, ry=-90), keep=2500); prop('lifebuoy', T(x-.1, 2.0, 6.7, ry=-90), keep=3500)

def globe(x, y, z):
    lathe([(0, 0), (.12, 0), (.12, .015), (.02, .03), (.012, .06), (.012, .12)], 'brass', 24, T(x, y, z))
    pr_ = [(.16*math.sin(math.pi*i/16), -.16*math.cos(math.pi*i/16)) for i in range(17)]; pr_[0] = (0, -.16); pr_[-1] = (0, .16)
    lathe(pr_, 'grey', 28, T(x, y+.3, z), colors=['offwhite' if i % 5 else 'grey' for i in range(16)])
    for a, b, r in ((40, 20, .05), (-20, -10, .035), (70, -35, .04), (10, 45, .03), (-60, 25, .045)):
        d = Euler((0, math.radians(a), math.radians(b))).to_matrix() @ Vector((1, 0, 0)); M = Matrix.Translation(Vector((x, y+.3, z))+d*.1585) @ Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4(); lathe([(r, 0), (r*.8, .006), (r*.6, .001), (0, 0)], 'grey', 16, M)

def front_wall():
    section('S'); z = ZF
    for i, c in enumerate(('coral', 'yellow', 'aqua', 'sky', 'berry', 'leaf')):
        x = -.95+i*.42
        box(x, 1.0, z-.27, .405, 1.9, .5, color=c, bevel=.01); box(x, 1.02, z-.525, .36, 1.78, .015, color=c, bevel=.006)
        for k in range(4): box(x, 1.72-k*.035, z-.536, .2, .012, .008, color='navy', bevel=0)
        cyl((x+.13, 1.0, z-.555), (x+.13, 1.12, z-.555), .008, 'chrome', 8)
    prop('hand_plane_no4', T(-.7, 1.95, z-.3), keep=2500); prop('watering_can_metal_01', T(.2, 1.95, z-.3, ry=50), keep=3000); prop('rubber_duck_toy', T(.9, 1.95, z-.3, ry=170), keep=1800)
    prop('steel_frame_shelves_03', T(5.3, 0, z-.45, ry=180), keep=6000); prop('cardboard_box_01', T(5.9, 1.05, z-.45, ry=10, s=.8), keep=3000)
    prop('plastic_broom', T(3.7, 0, z-.2, ry=185), keep=4000); prop('wooden_stool_01', T(-2.4, 0, z-.7), keep=4000); prop('metal_stool_02', T(-3.4, 0, z-.6), keep=3500)
    prop('calathea_orbifolia_01', T(-5.0, .36, z-.55), pick=['calathea_orbifolia_01_a'], keep=6000, recenter=True); pot(-5.0, z-.55, .2, .4, 'coral')

def paint_tin(x, y, z, col, r=.055, h=.12, lid=True):
    lathe([(0, 0), (r, 0), (r, h*.98), (r*1.05, h), (r*.97, h+.004), (r*.9, h-.01), (0, h-.01)], col, 20, T(x, y, z), colors=['steel', col, 'steel', 'steel', 'steel', col])

def islands():
    # paint stand: an airframe on spindles over a drop cloth, by the door
    section('I1'); x, z = -5.35, -2.75; M = T(x, 0, z, ry=38)
    box(0, .004, 0, 2.2, .006, 1.3, color='cream', bevel=0, M=M, sec='I1')
    for sx in (-.6, .6):
        box(sx, .43, 0, .05, .86, .05, 'pine', grain=1, M=M); box(sx, .03, 0, .05, .05, .62, 'pine', grain=2, M=M); box(sx, .88, 0, .06, .05, .2, color='aqua', M=M)
        for q in (-1, 1): box(sx, .22, q*.15, .045, .5, .045, 'pine', grain=1, M=M @ T(0, 0, 0))
    box(0, .2, 0, 1.2, .05, .04, 'pine', grain=0, M=M)
    a, b = M @ Vector((-.95, .97, 0)), M @ Vector((.55, .97, 0)); tube(a, b, .07, 'kraft', 'sand', 28); R4 = M @ T(.56, .97, 0, rz=-90); nose(R4, .36, .07, 'white', band='sand')
    for i in range(4): fin_shape(M @ T(-.95, .97, 0, rz=-90) @ T(ry=45+90*i) @ T(.068, .03, 0), .26, .12, .15, .13, 'sand', .007)
    for i, c in enumerate(('berry', 'yellow', 'white', 'sky')): p = M @ Vector((-.25+i*.16, 0, .42+.05*(i % 2))); paint_tin(p.x, .008, p.z, c)
    p = M @ Vector((.45, .13, .43)); cyl(p, p+Vector((.12, .03, .06)), .011, 'coral', 8)
    # rolling cart with parts
    section('I2'); x, z = 4.75, -3.35
    prop('tool_cart', T(x, 0, z, ry=-14), keep=9000); C = T(x, .955, z, ry=-14)
    nose(C @ T(-.38, .05, .08), .3, .062, 'sky', band='white'); nose(C @ T(-.2, .04, -.1), .22, .05, 'coral', 'ell'); 
    tube(C @ Vector((-.05, .055, .12)), C @ Vector((.5, .055, .16)), .05, 'white', 'sky'); prop('plastic_crate_03', C @ T(.2, 0, -.13, s=.8), keep=6000)
    for i in range(4): fin_shape(C @ T(.02+i*.09, .1, -.15, ry=84), .2, .09, .17, .09, ('yellow', 'berry', 'leaf', 'coral')[i], .007)
    prop('wooden_stool_01', T(x-.95, 0, z+.12), keep=4000)
    # a tall finished rocket on its show stand
    section('I3'); x, z = -6.75, -5.45; M = T(x, 0, z)
    lathe([(0, 0), (.34, 0), (.34, .05), (.30, .08), (.12, .1), (.12, .16), (0, .16)], 'white', 36, M); r = .13; H = 2.2
    pr_ = [(0, .2), (.09, .16), (.1, .3), (r, .32), (r, .75), (r, .8), (r, 1.4), (r, 1.46), (r, 1.55), (r, 1.62)]+[(q[0], 1.62+q[1]) for q in nose_profile(.62, r, 14)[1:]]
    lathe(pr_, 'cream', 40, M, colors=['black', 'darksteel', 'cream', 'cream', 'berry', 'cream', 'berry', 'cream', 'berry']+['berry']*14)
    for i in range(3): fin_shape(M @ T(ry=30+120*i) @ T(r-.004, .24, 0), .5, .22, .3, .34, 'berry', .014)
    # a stack of crates and a coil of hose in the near-right corner of the floor
    section('I4'); prop('wooden_crate_01', T(-3.0, 0, 5.6, ry=20), keep=2500); prop('cardboard_box_01', T(-3.0, .35, 5.6, ry=5, s=.9), keep=3000)

def overhead():
    section('I6')
    for x, z, c in ((-3.4, -3.7, 'coral'), (3.4, -3.7, 'yellow'), (0, -4.9, 'aqua')): pendant(x, z, 3.72, c, roof_y(z)-.12)
    bell_chute(-6.6, 5.0, -4.0, .85, 1.35, ('orange', 'cream'), 3); bell_chute(1.9, 5.75, -4.35, .8, 1.25, ('sky', 'yellow', 'cream'), 5)
    disc_chute(T(6.3, 5.25, -2.6, rx=38, rz=18), 1.5, ('berry', 'yellow', 'leaf', 'sky', 'coral', 'cream', 'violet', 'aqua'))
    section('N')
    cc = ('coral', 'yellow', 'aqua', 'berry', 'sky', 'leaf')
    for (ax, bx) in ((-8.3, -5.1), (-1.7, 1.7), (1.7, 5.1), (5.1, 8.3)):
        P = [Vector((ax+(bx-ax)*k/14, 4.62-.42*(1-(2*k/14-1)**2), ZB+.75)) for k in range(15)]
        for a, b in zip(P, P[1:]): cyl(a, b, .004, 'cream', 4, caps=False)
        for k in range(1, 14):
            p = P[k]; bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); f = bm.faces.new([bm.verts.new(p+Vector(q)) for q in ((-.075, 0, 0), (0, -.17, .01), (.075, 0, 0))])
            for l in f.loops: l[uv].uv = pal_uv(cc[(k+int(ax)) % 6])
            finish(bm, 'flag', 'cloth', 'cloth')
    section('I5')
    for x, z, c in ((-3.4, 4.4, 'yellow'), (3.4, 4.4, 'coral')): pendant(x, z, 3.72, c, roof_y(z)-.12)
    disc_chute(T(-4.6, 6.1, 3.6, rx=-24, rz=-14), 1.7, ('coral', 'cream', 'teal', 'cream'))
    bell_chute(5.0, 5.6, 4.6, .9, 1.4, ('berry', 'cream', 'berry', 'yellow'), 11)

def outside_deck():
    section('N')
    for i in range(22): box(-3.35, -.03, ZB-.32-i*.145, 7.2, .05, .138, 'pine', bevel=.008, grain=0)
    for x in (-6.7, 0): 
        for zz in (ZB-1.2, ZB-3.3): box(x, .5, zz, .11, 1.05, .11, color='white', bevel=.02); lathe([(0, 0), (.045, .01), (.06, .05), (.045, .09), (0, .1)], 'coral', 14, T(x, 1.03, zz))
        pts = [Vector((x, .92-.3*(1-(2*k/10-1)**2)*.8, ZB-1.2-2.1*k/10)) for k in range(11)]
        for a, b in zip(pts, pts[1:]): cyl(a, b, .018, 'sand', 6, caps=False)
    prop('pachira_aquatica_01', T(-5.55, .4, ZB-1.3, ry=100, s=.95), pick=['pachira_aquatica_01_bark_c', 'pachira_aquatica_01_leaves_c'], keep=9000, recenter=True); pot(-5.55, ZB-1.3, .27, .44, 'sky')
    prop('fern_02', T(-.75, .3, ZB-.75, s=1.1), pick=['fern_02_a'], keep=3000, recenter=True); pot(-.75, ZB-.75, .2, .34, 'coral')

def build_all():
    shell(); islands(); back_wall(); left_wall(); right_wall(); front_wall(); overhead(); outside_deck()
