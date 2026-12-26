#!/usr/bin/env python3
"""Bakes the five heightfield pyramids + macro colour + splat maps + scatter lists.
usage: bake_terrain.py [site...]   (needs numpy scipy numba pillow)
Output: public/assets/world/terrain/<site>/{h0..4.bin, c0..4.webp, s0..4.webp}, scatter.json"""
import sys, os, json, gzip, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tl import *
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = ROOT+'/public/assets/world/terrain'; PREV = os.environ.get('PREV', ROOT+'/.asset-cache/prev')
STEP = [.004, .012, .03, .08, .16]
rnd = np.random.default_rng

_CL = {}
def cl(x, z, wl, s):
    k = (wl, s)
    if k not in _CL: (X, Z), _ = grid(1); _CL[k] = fbm(X, Z, wl, 3, s=s)
    return float(_CL[k][int(min(max((z+2048)/4, 0), 1023)), int(min(max((x+2048)/4, 0), 1023))])
def ss1(a, b, x): t = min(max((x-a)/(b-a), 0), 1); return t*t*(3-2*t)
def pads(h, X, Z, ps):
    for (x, z, r, f, y) in ps:
        d = np.hypot(X-x, Z-z); w = 1-ss(r, r+f, d)
        h = mix(h, y, w)
    return h
def island_mask(X, Z, blobs, warp=((160, 34, 3), (45, 10, 5)), s=0):
    dx = sum(a*fbm(X, Z, w, o, s=s+i) for i, (w, a, o) in enumerate(warp)); dz = sum(a*fbm(X, Z, w, o, s=s+50+i) for i, (w, a, o) in enumerate(warp))
    return dx, dz
def sdist(m, dx, sm=.8):
    d = np.where(m, nd.distance_transform_edt(m)-.5, -(nd.distance_transform_edt(~m)-.5))*dx
    return nd.gaussian_filter(d, sm).astype(F)

# ------------------------------------------------------------------ COAST
SEA = -4.
ISLETS = [(-330, -520, 62, 9), (-455, -640, 40, 6), (420, -640, 85, 16), (560, -500, 34, 7), (90, -980, 110, 22), (-900, -300, 120, 20), (980, 120, 140, 24), (-760, 520, 70, 10), (640, 760, 95, 14), (1500, -900, 210, 46), (-1650, -1100, 260, 58)]
FAR = [(-3300, -5000, 1300, 430), (2500, -6900, 1900, 680), (7600, -3500, 1500, 420), (-9000, -8000, 3200, 980), (12000, -12000, 3600, 1100), (-9500, 3500, 1700, 520), (5200, 6400, 1500, 380), (-3000, 9000, 2100, 600)]
# The garden is the flat part in the middle: everything round it climbs. LOW is the ground that stays level (garden, the shelf
# the base grows on, the north beach), TRACKS are the ways out to the other two launch places. Keep both in step with src/world/garden.ts
LOW = [(-88, -150), (-76, -62), (-64, -30), (-60, 0), (-44, 5), (-37, 14), (-36.5, 36), (-32, 48.5), (-10, 53), (6, 53.5), (26, 50), (33, 44), (35, 30), (38, 25), (54, 27), (68, 20), (84, -6), (100, -40), (124, -58), (190, -66), (330, -62), (330, -150)]
TRACKS = [[(-36, 8), (-62, 14), (-92, 2), (-128, 12), (-165, 42), (-205, 60), (-218, 20), (-214, -60)], [(38, -2), (66, 6), (92, 22), (128, 16), (166, 44), (205, 72), (235, 95), (262, 40), (250, -30)]]
STACKS = [(-172, -236, 21, 41), (-206, -262, 14, 25), (-262, -318, 30, 58), (188, -262, 23, 46), (214, -238, 12, 21), (268, -352, 34, 66), (-96, -402, 15, 27), (118, -438, 19, 33), (-420, -262, 24, 40), (402, -196, 20, 34)]
def seg_dist(X, Z, pts):
    d = np.full(X.shape, 1e9)
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        t = np.clip(((X-x0)*(x1-x0)+(Z-z0)*(z1-z0))/((x1-x0)**2+(z1-z0)**2), 0, 1); d = np.minimum(d, np.hypot(X-x0-t*(x1-x0), Z-z0-t*(z1-z0)))
    return d
def poly_dist(X, Z, pts):   # exact distance outside, minus inside
    d = seg_dist(X, Z, pts+pts[:1]); m = np.zeros(X.shape, bool)
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]+pts[:1]):
        if z0 != z1: m ^= ((z0 > Z) != (z1 > Z)) & (X < (x1-x0)*(Z-z0)/(z1-z0)+x0)
    return np.where(m, -d, d)
def highland(X, Z, d):
    """metres added round the garden, and where it is bare cliff"""
    u = poly_dist(X, Z, LOW)+2.2*fbm(X, Z, 26, 3, s=41)*ss(3, 14, np.abs(Z-20)+np.abs(X)*.2-20); tr = np.minimum(seg_dist(X, Z, TRACKS[0]), seg_dist(X, Z, TRACKS[1]))+3*fbm(X, Z, 30, 2, s=44)
    sp = np.minimum(np.hypot(X+205, Z-60), np.hypot(X-235, Z-95)); G = lambda x, z, r, H, e=1.: H*np.exp(-(np.hypot(X-x, (Z-z)*e)/r)**2)
    A = np.maximum.reduce([G(-52, 168, 92, 84), G(96, 176, 84, 66), G(18, 118, 52, 46), G(-118, 92, 62, 58), G(-305, 78, 92, 62), G(-118, -40, 34, 26), G(142, 88, 46, 52), G(356, 60, 92, 70), G(150, -6, 34, 20), G(66, 74, 34, 34), G(-420, 0, 80, 40)])+7
    A = A*(1+.30*fbm(X, Z, 58, 4, s=45)); up = 1-np.exp(-(np.maximum(u, 0)/34.)**1.25)
    r = A*up*ss(4, 46, tr)*ss(24, 74, sp); gul = ridged(X, Z, 96, 3, s=46); r *= .72+.44*gul
    bank = 2.3*ss(0, 4.6, u)*ss(2.5, 9, tr)*ss(20, 40, sp)                                   # the planted bank straight behind the fence
    c0 = ss(.42, .60, fbm(X, Z, 64, 3, s=47)*1.3+.45); step = lambda a, h: h*ss(0, 3.2, r-a)  # benches of bare rock
    cl = (step(9, 6)+step(27, 8)+step(48, 7))*c0; r = (r+bank+cl)*ss(4, 46, d+6*fbm(X, Z, 40, 3, s=48)); return r, c0*ss(2, 7, r)
# the garden itself (see src/world/garden.ts): fence line, paths, and the planting beds that follow the fence
FENCE = [(0, -39), (-16, -37.5), (-31, -31), (-36, -20), (-37, -2), (-36.5, 34), (-32, 45), (-16, 49.5), (8, 51), (24, 48.5), (34, 41), (33.5, 20), (36.5, 0), (36, -28), (22, -36)]
GATES = [(0, -39, 4), (-36.8, 8, 3.5), (36.7, -2, 3.5), (-12, 50, 3)]
PATHS = [[(-12, 50), (-12.6, 40), (-13.4, 31), (-12.8, 22), (-14.4, 14.6)], [(-12.8, 24), (-4, 26.6), (6, 25.4), (14, 22.5), (18.8, 15), (18.6, 5), (13, -1.6), (6.4, -9), (7, -15), (10.2, -22), (7, -33), (0, -40), (3, -56), (20, -74), (38, -92), (40, -108)], [(-14.4, 14.6), (-20, 17.4), (-28, 16), (-33, 10.6), (-37, 8), (-62, 14)], [(18.7, 9), (27, 5), (31, -1), (37, -2), (66, 6)]]
LOOK = (-12, 62.5, 4.6, 3.); POND = (25, 37.4, 5.4, 4.6)
ISLES = [(-19.5, 32.5, 3.6, .9), (15.6, 30.6, 3, .75), (-7.4, 17.4, 2.4, .55), (-26, -2.4, 3, .7), (24.6, 14, 3.2, .85), (20.5, -4.4, 2.5, .6), (-19.5, -23, 3, .6), (8.6, 42.6, 2.2, .5)]   # x, z, radius, height
def raised(X, Z):
    """metres behind the front of a retaining wall (negative on the lawn): a terrace all round inside the fence, and a planted bank across the garden with a wide way through to the launch lawn"""
    f = -poly_dist(X, Z, FENCE); pd = np.minimum.reduce([seg_dist(X, Z, q) for q in PATHS]); gt = np.minimum.reduce([np.hypot(X-x, Z-z)-r for x, z, r in GATES])
    a = np.where(Z < -24, 4.6, 6.4)-f+.5*np.sin(X*.33+Z*.27); b = np.minimum(1.8-np.abs(Z+11.2), np.maximum(-4.4-X, X-10.2)); a = np.maximum(a, b)
    return np.where(f > -3, np.minimum.reduce([a, pd-1.7, gt-.6, (np.hypot((X-POND[0])/POND[2], (Z-POND[1])/POND[3])-1.25)*5]), -9.)
TERRACE = 1.15
def coast():
    hs = [None]*5; aux = [None]*5
    # far volcanic islands: carved at 50 m, refined at 12 m
    keep = os.path.join(PREV, 'coast_far.npy')
    (X, Z), dx = grid(3); U = np.zeros_like(X, F); m = np.zeros_like(X, bool)
    for i, (x, z, r, H) in enumerate(FAR):
        d = np.hypot(X-x, Z-z)*(1+.22*fbm(X-x, Z-z, r*1.1, 4, s=i*9)); m |= d < r; U = np.maximum(U, H*np.clip(1-d/r, 0, 1)**1.15)
    os.makedirs(PREV, exist_ok=True)
    if not os.path.exists(keep): np.save(keep, fastscape(U*.5-60*(~m)+fbm(X, Z, 300, 4, s=70)*25*m, U*.018, dx, 90, K=6., m=.42, slope=1.1, diff=.02))
    e = np.load(keep); e *= 1.15*max(f_[3] for f_ in FAR)/max(e.max(), 1); e = np.where(U > 0, e, -60)
    sd = sdist(m, dx, 1); hs[3] = np.where(sd > 0, SEA+np.maximum(e, 0)*ss(0, 300, sd)+sd*.02, SEA-3+np.maximum(sd, -900)*.09).astype(F)
    (X4, Z4), _ = grid(4); hs[4] = np.full_like(X4, -90, dtype=F); w = edge(3, X4, Z4); hs[4] = np.where(w > 0, mix(hs[4], sample(hs[3], 3, X4, Z4, 1), w), hs[4])
    hs[3] = mix(-90, hs[3], edge(3, X, Z, .85, .97))
    for l in (2, 1, 0):
        (X, Z), dx = grid(l)
        wx, wz = island_mask(X, Z, None); A = X+wx; B = Z+wz
        el = lambda x, z, rx, rz: 1-np.hypot((A-x)/rx, (B-z)/rz)
        main = np.maximum.reduce([el(-20, 95, 470, 190), el(-400, 0, 190, 150), el(-505, -150, 105, 150), el(455, 60, 165, 135), el(120, 230, 230, 120)])
        bite = np.maximum(el(-40, -262, 270, 165), el(-250, 330, 150, 95)); mm = (main > 0) & (bite < 0)
        d = sdist(mm, dx); hill = np.zeros_like(X, F)
        hill += 13*np.exp(-(np.hypot(X-455, (Z-30)*1.1)/80)**2.4)+5.5*np.exp(-(np.hypot(X+430, Z-20)/95)**2)
        for i, (x, z, r, H) in enumerate(ISLETS):
            q = np.hypot(X-x+wx*.9, (Z-z+wz*.9)*(1.0+.3*math.sin(i*2.1))); dd = sdist(q < r, dx, .6) if (abs(X-x).min() < r) else np.full_like(d, -9e3); d = np.maximum(d, dd)
            hill += H*np.clip(1-(q/(r*.86))**2, 0, 1)**.7*(.8+.35*ridged(X, Z, 60, 4, s=i))
        lag = np.exp(-(np.hypot(X, Z+360)/430)**4); s = np.maximum(-d, 0)
        bars = fbm(X, Z, 210, 4, s=9)
        off = SEA-(.06*np.minimum(s, 14)+3.0*(1-np.exp(-s/(75+90*lag)))-bars*1.25*ss(20, 90, s))
        reef = ss(300, 390, s+lag*-160+bars*60); patch = ss(.35, .7, ridged(X, Z, 95, 4, s=30))*ss(170, 260, s)*(1-reef)
        off = off+patch*1.7*(.6+.4*fbm(X, Z, 11, 3, s=33)); off = np.minimum(off, SEA-.35*ss(6, 30, s))
        off -= reef*(np.clip((s-300)*.16, 0, 70)+3)
        land = SEA+2.9*(1-np.exp(-np.maximum(d, 0)/15.))+1.1*ss(28, 75, d)+.75*np.exp(-((d-34-8*fbm(X, Z, 60, 2, s=4))/9.)**2)
        land += ss(45, 110, d)*(fbm(X, Z, 120, 3, s=2)*1.0+fbm(X, Z, 33, 3, s=3)*.22)+hill*ss(8, 60, d+hill)
        rocky = ss(4, 9, hill)*ss(.25, .6, ridged(X, Z, 42, 4, s=12)); land += rocky*(1.6*fbm(X, Z, 14, 4, s=13)+1.2)
        up_, bare = highland(X, Z, d); rocky = np.maximum(rocky*(up_ < 1), 0)
        h = np.where(d > 0, land, off); stk = np.zeros_like(h)
        for i, (x, z, r, H) in enumerate(STACKS):          # limestone towers in the lagoon
            q = np.hypot(X-x, (Z-z)*(1+.25*math.sin(i*2.3)))/r*(1+.34*fbm(X-x, Z-z, r*1.3, 4, s=60+i)); t = SEA-3+(H+3)*(np.clip(1-q**5, 0, 1)**.42)*(.80+.34*ridged(X, Z, 17, 4, s=61))-2.5*ss(.7, 1, q); on = q < 1; h = np.where(on, np.maximum(h, t), h); stk = np.maximum(stk, on*1.)
        h = np.where((stk == 0), np.maximum(h, np.minimum(h, SEA)), h)
        if l <= 1: h = pads(h, X, Z, [(0, -25, 26, 45, 0.), (0, 30, 40, 45, 0.05), (-205, 60, 18, 40, .35), (235, 95, 18, 40, .6)])
        h = np.where(d > 0, h+up_, h)
        if l == 0:   # garden: mounded beds, soft rolls in the lawn, the raised terrace
            f0 = -poly_dist(X, Z, FENCE); ra = raised(X, Z); keep = np.minimum.reduce([np.hypot(X-x, Z-z)-r for x, z, r in ((0, -25, 11), (0, 34, 7), (8.5, 14, 3), (-22.5, 8, 7), (-8.4, 7.5, 3.5), (0, 4, 7))]+[seg_dist(X, Z, q)-1 for q in PATHS])
            roll = .75*ss(0, 5, keep)*ss(0, 2, f0)*np.clip(.55+fbm(X, Z, 15, 2, s=91)*1.7, 0, 1.3); h = h+roll*ss(0, -2, ra)
            for x, z, r_, H_ in ISLES: h = h+H_*(1-ss(.25, 1.08, np.hypot(X-x, Z-z)/r_))
            h = np.where(f0 > -3, mix(h, TERRACE+.35*ss(2, 6, ra), ss(.25, 1.25, ra)), h)
            berm = 3.0*ss(1, 5, -f0)*ss(15, 9, -f0)*ss(-31, -36, Z)*ss(2.5, 5, np.minimum.reduce([seg_dist(X, Z, q) for q in PATHS])); h = np.where(d > 0, h+berm, h)
        if l == 0:   # lookout terrace with its steps, and the pond bowl
            q = np.hypot(X-LOOK[0], Z-LOOK[1])/LOOK[2]; h = mix(h, LOOK[3], 1-ss(.95, 1.3, q)); st = (np.abs(X-LOOK[0]) < 2.2) & (Z > 49) & (Z < LOOK[1]-3); h = np.where(st, np.clip((Z-51.2)/6.6, 0, 1)*LOOK[3]-.16*(Z > 50.6), h)
            q = np.hypot((X-POND[0])/POND[2], (Z-POND[1])/POND[3]); h = np.where(q < 1.3, mix(np.minimum(h, .05), -.95, 1-ss(.45, 1.02, q)), h)
        if l == 2:
            far = sample(hs[3], 3, X, Z)+ridged(X, Z, 420, 5, s=77)*38*ss(20, 160, sample(hs[3], 3, X, Z)-SEA)
            h = np.where(np.hypot(X, Z) > 3200, np.maximum(far, np.minimum(h, -20)), h)
        h = mix(sample(hs[l+1], l+1, X, Z), h, edge(l, X, Z)) if l == 2 else h
        hs[l] = nd.gaussian_filter(h, .5).astype(F); aux[l] = dict(d=d, rocky=rocky, patch=patch, reef=reef, hill=hill, up=up_, bare=bare, stk=stk)
    def paint(l, h, X, Z, dx, gx, gz, sl, cav):
        a = aux[l]; up = h-SEA; n1 = fbm(X, Z, 90, 5, s=21); n2 = fbm(X, Z, 17, 4, s=22); n3 = fbm(X, Z, 420, 4, s=23)
        col = lay(np.zeros(X.shape+(3,)), '#efdcb4', 1); col = lay(col, '#f7ecd2', ss(-.2, .5, n1)*.8); col = lay(col, '#dcc190', ss(.1, .6, n2)*.35)
        col = lay(col, '#e8d8b0', ss(0, -4, up)*.6)
        if a:
            gr = np.maximum(ss(20, 40, a['d']+n2*13+n1*8)*ss(1.9, 2.7, up), ss(8, 20, up)); rock = np.maximum(a['rocky']*ss(5, 25, a['d']), ss(.55, .85, sl)*ss(1, 3, up)); cor = a['patch']*ss(-1.2, -2, up)
            deep = a['reef']*ss(-2, -6, up); hi = ss(1.2, 5, a['up']); wall = np.maximum(ss(.95, 1.45, sl+n2*.25+a['bare']*.25), 0)*np.maximum(hi, a['stk']); rock = np.maximum(rock, wall)
        else:
            gr = ss(6, 24, up); rock = ss(.75, 1.1, sl+n1*.12)*ss(1, 3, up)*.8; cor = 0*up; deep = ss(-6, -20, up)
        g = lay(np.zeros_like(col), '#5f8f2c', 1); g = lay(g, '#86a83a', ss(-.1, .55, n1)*.75); g = lay(g, '#a9b455', ss(.15, .6, n2)*.45); g = lay(g, '#3f7425', ss(.05, .5, -n1)*.6)
        jungle = ss(9, 30, up)*(l >= 1); g = lay(g, '#2f6a22', jungle*.85); g = lay(g, '#4f8a2b', jungle*ss(0, .6, ridged(X, Z, 70, 4, s=8))*.5)
        if a:        # wet green hills, dark in the gullies, with paler slips
            j = lay(np.zeros_like(col), '#2f6b1f', 1); j = lay(j, '#4c8a26', ss(-.05, .45, n2-cav*.4)*.8); j = lay(j, '#1d4a18', ss(0, .5, cav)*.8); j = lay(j, '#7da23a', ss(.25, .6, n1)*.4); g = lay(g, j, np.maximum(hi, a['stk'])*.95); gr = np.maximum(gr, a['stk']*ss(3, 6, up))
        col = lay(col, g, gr); r = lay(np.zeros_like(col), '#8c7f6c', 1); r = lay(r, '#5d574d', ss(0, .5, n2+cav)); r = lay(r, '#b5a88e', ss(.1, .6, -cav))
        if a:
            w_ = lay(np.zeros_like(col), '#9b8d78', 1); w_ = lay(w_, '#cdbf9f', ss(.1, .5, fbm(X, h*3.2, 26, 3, s=71))*.7); w_ = lay(w_, '#5b5247', ss(.05, .5, fbm(X*.4+Z*.4, h*5, 15, 3, s=72))*.7); w_ = lay(w_, '#5f7a35', ss(.2, .55, n2)*.45); r = lay(r, w_, wall)
        col = lay(col, r, rock); col = lay(col, '#8a7a4e', cor*.75); col = lay(col, '#5f8a74', deep*.6)
        if l <= 1:   # the lawn, its beds and its paths
            f = poly_dist(X, Z, FENCE); lawn = ss(.4, -.6, f)*gr; st = ss(.35, .65, np.sin(X*2*math.pi/7.)*.5+.5); col = lay(col, '#7fae38', lawn*.8); col = lay(col, '#6b9a31', lawn*st*.35)
            gate = np.minimum.reduce([np.hypot(X-x, Z-z)-r for x, z, r in GATES]); ra = raised(X, Z)
            bed = np.maximum(ss(-.1, .5, ra)*ss(.8, -.2, f), np.max([ss(r+.3, r-.5, np.hypot(X-x, Z-z)) for x, z, r, _ in ISLES], 0))
            pd = np.minimum.reduce([seg_dist(X, Z, q) for q in PATHS]); pth = ss(1.7, .5, pd)*ss(-3.3, -2.4, h); pth *= (l == 0); pnd = ss(1.12, .98, np.hypot((X-POND[0])/POND[2], (Z-POND[1])/POND[3]))*(l == 0); bank = ss(16, 9, f)*ss(.2, 1.2, f)*(np.hypot(X, Z-8) < 90); rock = rock*(1-bank); col = lay(col, '#3b6a22', bank*.9); gr = np.maximum(gr, bank); bed *= (l == 0)*ss(1.2, 2.2, pd); trk = ss(3., .8, np.minimum(seg_dist(X, Z, TRACKS[0]), seg_dist(X, Z, TRACKS[1])))*ss(0, 3, f)*.75
            col = lay(col, lay(lay(np.zeros_like(col), '#43341f', 1), '#35491c', ss(-.25, .35, n2)*.75), bed*.95); col = lay(col, '#dcc59a', np.maximum(pth*.95, trk*.8)); col = lay(col, '#6e6a50', pnd); gr = gr*(1-np.maximum.reduce([bed, pth, trk*.8, pnd]))
        gr = gr*(1-rock); return col, [gr, rock, np.clip(cor*.8, 0, 1)*(1-rock)]
    def scat(H, S):
        o = {}; r = rnd(5)
        (GX, GZ), _ = grid(0); gf = poly_dist(GX, GZ, FENCE); gt = np.minimum(seg_dist(GX, GZ, TRACKS[0]), seg_dist(GX, GZ, TRACKS[1])); at0 = lambda g, x, z: g[int((z+640)/1.25), int((x+640)/1.25)]
        def ok(x, z): return np.hypot(x+205, z-60) > 24 and np.hypot(x-235, z-95) > 24 and not (abs(x-40) < 9 and -160 < z < -60) and not (abs(x-4) < 30 and -160 < z < -34) and (max(abs(x), abs(z)) > 630 or (at0(gf, x, z) > 1.6 and at0(gt, x, z) > 4))
        def slope(x, z): return math.hypot(H(x+2.5, z)-H(x-2.5, z), H(x, z+2.5)-H(x, z-2.5))/5
        def near(x, z): return np.hypot(x, z-8) < 80 
        def pick(n, dens, sep, lim=1000):
            P = []; g = {}
            for _ in range(n):
                x, z = r.uniform(-lim, lim, 2)
                if r.random() > dens(x, z) or not ok(x, z): continue
                k = (int(x//sep), int(z//sep))
                if any((x-a)**2+(z-b)**2 < sep*sep for i in (-1, 0, 1) for j in (-1, 0, 1) for (a, b) in g.get((k[0]+i, k[1]+j), [])): continue
                g.setdefault(k, []).append((x, z)); P.append((x, z))
            return P
        def dt(x, z):   # broad-leaved forest: thick on the hills, a belt behind the fence
            up = H(x, z)-SEA; return (1 if up > 6.4 else .55 if up > 3.6 else 0)*(slope(x, z) < 1.15)
        o['tree'] = pick(60000, dt, 5.6, 520)
        def dp(x, z):
            up = H(x, z)-SEA
            if up > 7: return .16*(slope(x, z) < 1.2)
            if near(x, z): return .22
            b = max(0, 1-abs(up-3.1)/1.0)*.9+(up > 3.4)*.16+(up > 6)*.7
            return b*max(0, cl(x, z, 70, 3)*2.2+.45)
        o['palm'] = pick(60000, dp, 4.6, 1050)
        o['bush'] = pick(50000, lambda x, z: (H(x, z)-SEA > 2.7)*max(0, cl(x, z, 45, 4)*2.4+.12)*(slope(x, z) < 1.3)*(.4 if H(x, z)-SEA > 9 else 1), 2.6, 560)
        o['rock'] = pick(60000, lambda x, z: S(x, z)[1]*.10+(abs(H(x, z)-SEA) < 1.2)*max(0, cl(x, z, 50, 9)*3-.75)*.7, 2.4, 1050)
        o['palm'] = [(x, z) for x, z in o['palm'] if not (abs(x+5) < 60 and -170 < z < -80 and r.random() < .8)]
        return o
    return hs, paint, scat

# ------------------------------------------------------------------ DESERT
BUTTES = [(-330, -900, 95, 70, 118, 1), (60, -1250, 60, 48, 135, 2), (395, -1010, 120, 80, 104, 3), (820, -560, 170, 110, 96, 4), (-980, -420, 260, 190, 150, 5), (1150, 260, 210, 260, 128, 6), (-800, 600, 130, 160, 88, 7), (300, 1150, 260, 150, 120, 8), (-250, -2050, 420, 260, 210, 9), (1050, -1900, 380, 240, 190, 10), (-1700, -1500, 380, 420, 230, 11), (690, -1330, 26, 22, 92, 12), (745, -1300, 15, 17, 66, 13)]
def mesa(d, H, n):
    """d metres inside the talus foot -> height; hard caprock over stepped cliffs over a concave talus apron"""
    T = H*.40; ta = T*1.75; x = np.maximum(d, 0); h = T*np.clip(x/ta, 0, 1)**1.55; y = x-ta
    cl = H*(.60); w = 1+.5*n
    st = lambda a, b, k: ss(a*w, b*w, y)*k
    h = h+cl*(st(0, 7, .34)+st(7, 15, .05)+st(15, 21, .27)+st(21, 30, .06)+st(30, 35, .28))+np.minimum(np.maximum(y-40, 0)*.02, 6)
    return h
def desert():
    hs = [None]*5; aux = [None]*5
    for l in range(5):
        (X, Z), dx = grid(l); w1 = fbm(X, Z, 420, octs(420, dx, 1, 7), s=1); w2 = fbm(X, Z, 420, octs(420, dx, 1, 7), s=61); wf = (ridged(X, Z, 95, octs(95, dx, 1, 5), s=5)-.4)*(.25+1.5*ss(-.25, .35, fbm(X, Z, 380, 3, s=77)))+fbm(X, Z, 210, octs(210, dx, 1, 5), s=78)*2.2 if l <= 2 else 0*X
        A = X+w1*55; B = Z+w2*55; R = np.hypot(X, Z)
        base = fbm(X, Z, 5200, octs(5200, dx, 1, 6), s=3)*38*ss(700, 4000, R)+fbm(X, Z, 900, octs(900, dx, 1, 7), s=4)*7*ss(380, 1300, R)
        base += (ss(330, 900, R)*9+ss(600, 3000, R)*22)+fbm(X, Z, 95, octs(95, dx, 1, 5), s=6)*1.2*ss(300, 480, R)
        wash = ridged(X, Z, 640, octs(640, dx, 1, 5), s=8); base -= ss(.55, .9, wash)*5*ss(420, 900, R)
        h = base.copy(); top = np.zeros_like(h)
        for (x, z, rx, rz, H, s) in BUTTES:
            if abs(x) > HALF[l]*1.3+800 or abs(z) > HALF[l]*1.3+800 or dx > 60: continue
            q = np.hypot((A-x)/rx, (B-z)/rz); d = (1-q)*min(rx, rz)*1.0+H*.7+wf*9; d = np.where(np.hypot(X-x, Z-z) > max(rx, rz)+H*2.2, -1, d)
            m = mesa(d, H, fbm(X, Z, 70, 3, s=s)*.6 if l <= 2 else 0); h = np.maximum(h, base+m); top = np.maximum(top, m/H)
        if l >= 1:  # the wider mesa country
            f = fbm(A, B, 3600, octs(3600, dx, 1, 7), gain=.46, s=15)-.10+.16*ss(2500, 9000, R)
            ms = (f > .04) & (R > 1500+200*w1); d = sdist(ms, dx, .7)
            H = 190+150*fbm(X, Z, 7000, 2, s=16)+90*ss(5000, 20000, R); m = mesa(d+wf*9, H, w2 if l <= 2 else 0) if dx < 60 else H*ss(0, 500, d)
            h = np.maximum(h, base+m); top = np.maximum(top, m/H)
            ms2 = (f > .22) & (R > 3000); d2 = sdist(ms2, dx, .7); m2 = mesa(d2+wf*7, 140, w1 if l <= 2 else 0) if dx < 60 else 140*ss(0, 500, d2); h = h+m2
        far = np.maximum(0, fbm(X, Z, 42000, octs(42000, dx, 1, 6), s=40)+.12)*2600*ss(20000, 60000, R)*(.45+.55*ridged(X, Z, 11000, octs(11000, dx, 1, 7), s=41)); h = h+far
        if l in (1, 2):
            msk = ss(500, 800, R)*np.clip(.15+grad(h, dx)[2], 0, 1); h, we, de = drops(h, dx, 500000, msk, l, 60, 2.2, .3, .3); 
        else: we = de = 0*h
        pq = np.minimum(np.hypot((X+40)*.62, Z*1.02), np.minimum(np.hypot((X-330)*.75, (Z+260)*1.15)+70, np.hypot((X+420)*.8, (Z-190)*1.3)+90)); pan = 1-ss(285, 330, pq+230*fbm(X, Z, 420, 6, s=30)+60*fbm(X, Z, 90, 4, s=34)); aux[l] = pq; h = mix(h, fbm(X, Z, 240, 3, s=31)*.35+.55*ss(230, 380, R)*fbm(X, Z, 60, 3, s=32), pan)
        if l == 0: h += (1-pan)*(1-ss(.02, .3, top))*fbm(X, Z, 14, 4, s=33)*.18
        if l <= 1: h = pads(h, X, Z, [(0, -25, 25, 60, 0.), (0, 30, 35, 60, 0.02), (-190, -120, 16, 40, .1), (215, 70, 16, 40, .15)])
        hs[l] = h.astype(F); aux[l] = dict(top=top, we=we, de=de, pan=pan, pq=aux[l])
    def paint(l, h, X, Z, dx, gx, gz, sl, cav):
        a = aux[l]; R = np.hypot(X, Z); n1 = fbm(X, Z, 260, 6, s=41); n2 = fbm(X, Z, 38, 4, s=42); n3 = fbm(X, Z, 2600, 5, s=43)
        col = lay(np.zeros(X.shape+(3,)), '#c9743f', 1); col = lay(col, '#dd9259', ss(-.2, .5, n1)*.7); col = lay(col, '#ad5730', ss(.0, .5, -n3)*.6); col = lay(col, '#e3b27c', ss(.15, .6, n2)*.4); n4 = fbm(X, Z, 17000, 6, s=48); n5 = fbm(X, Z, 60000, 5, s=49); col = lay(col, '#e8b98a', ss(.0, .5, n4)*.55); col = lay(col, '#94482e', ss(.05, .5, -n4)*.55); col = lay(col, '#f0d3ac', ss(.05, .45, n5)*.5); col = lay(col, '#8c7a4e', ss(.1, .5, -n5)*.4)
        fl = flow(h, dx); wash = ss(6.5, 11, fl)*ss(.25, .05, sl); col = lay(col, '#ecc99a', wash*.6)
        veg = ss(.0, .45, fbm(X, Z, 130, 5, s=44)+wash*.3)*ss(.35, .15, sl)*(1-a['pan']); col = lay(col, '#8f8a4a', veg*.33)
        cliff = ss(.55, .95, sl)
        y = h+5*fbm(X, Z, 500, 4, s=45)+2.2*fbm(X, Z, 60, 3, s=46); s1 = np.sin(y*.21+1.7*np.sin(y*.071)); s2 = np.sin(y*.83+2*np.sin(y*.19)); s3 = np.sin(y*.047)
        r = lay(np.zeros_like(col), '#b9552c', 1); r = lay(r, '#e09a62', ss(.15, .9, s1)*.8); r = lay(r, '#8a3a22', ss(.2, .9, -s1)*.75); r = lay(r, '#f0c396', ss(.6, .95, s2)*.45); r = lay(r, '#d2703a', ss(.2, 1, s3)*.4)
        r = lay(r, '#5e2a1c', ss(.25, .8, ridged(X, Z, 34, 3, s=47)+cav*.5)*.35)
        col = lay(col, '#a94f2b', ss(.2, .5, sl)*.6); col = lay(col, r, np.maximum(cliff, ss(.2, .5, sl)*.45))
        col = lay(col, '#d99c63', ss(.9, .99, a['top'])*ss(.4, .15, sl)*.6)
        p = lay(np.zeros_like(col), '#efe0c4', 1); p = lay(p, '#e0c39a', ss(-.1, .5, n1)*.6); p = lay(p, '#f8f0de', ss(.05, .5, n2)*.6); p = lay(p, '#cf9d6c', ss(.55, 1, a['pq']/330+n2*.25+n1*.3)*.7)
        col = lay(col, p, a['pan'])
        road = 0*X
        if l <= 2:
            rx = 62+40*np.sin(Z/170)+.00*Z; rd = np.abs(X-rx); road = (1-ss(2.6, 3.8, rd))*ss(-2500, -2200, Z); col = lay(col, '#c98a55', road*.75); ruts = np.exp(-((rd-1.05)/.32)**2)*(1-ss(3, 4, rd)); col = lay(col, '#a3623a', ruts*.55*(dx < 3))
        grav = np.clip(np.maximum(veg*.55+ss(.18, .4, sl), ss(.3, .7, fbm(X, Z, 48, 4, s=49)))*(1-a['pan'])*(1-road), 0, 1)*(1-cliff)
        red = (1-a['pan'])*(1-cliff)*(1-grav); red = np.maximum(red, road*.8)
        return col, [red, grav, cliff]      # layer0 = cracked pan
    def scat(H, S):
        r = rnd(6); o = {}
        def near(x, z): return np.hypot(x, z) < 70 or np.hypot(x+190, z+120) < 22 or np.hypot(x-215, z-70) < 22 or abs(x-(62+40*math.sin(z/170))) < 6
        def pk(n, dens, sep, lim):
            P = []; g = {}
            for _ in range(n):
                x, z = r.uniform(-lim, lim, 2)
                if near(x, z) or r.random() > dens(x, z): continue
                k = (int(x//sep), int(z//sep))
                if any((x-a)**2+(z-b)**2 < sep*sep for i in (-1, 0, 1) for j in (-1, 0, 1) for (a, b) in g.get((k[0]+i, k[1]+j), [])): continue
                g.setdefault(k, []).append((x, z)); P.append((x, z))
            return P
        o['shrub'] = pk(30000, lambda x, z: (1-S(x, z)[2])*max(0, cl(x, z, 55, 3)*1.6+.3)*(.04+.96*ss1(200, 380, np.hypot(x, z))), 2.6, 900)
        o['quiver'] = pk(6000, lambda x, z: (np.hypot(x, z) > 230)*max(0, cl(x, z, 160, 5)*1.5+.1)*(1-S(x, z)[2])*.35, 16, 800)
        def rk(x, z):
            sl = abs(H(x+4, z)-H(x-4, z))/8+abs(H(x, z+4)-H(x, z-4))/8; return min(1, ss1(.12, .5, sl)*.5+max(0, cl(x, z, 90, 8)*2.6-.62)*(np.hypot(x, z) > 130))
        o['rock'] = pk(40000, rk, 2.6, 1000); return o
    return hs, paint, scat

# ------------------------------------------------------------------ ALPINE
LAKE = (-70, -255, 175, 88, -5.0)
def alpine():
    hs = [None]*5; aux = [{} for _ in range(5)]
    def terrain_target(X, Z, dx):
        cx = 260*np.sin(Z/1900); a = np.abs(X-cx)
        fl = -170*ss(-430, -2600, Z)+.20*np.maximum(Z-330, 0)-.02*np.minimum(np.maximum(Z-330, 0), 0)
        side = ss(280, 1500, a)*330+np.maximum(a-300, 0)*.10
        return fl+side, a
    (X, Z), dx = grid(4); R = np.hypot(X, Z); U4 = .45+.55*ss(-.45, .5, fbm(X, Z, 45000, 4, s=1)); h4 = fastscape(fbm(X, Z, 9000, 5, s=2)*200+U4*900, U4*60, dx, 60, K=7., m=.45, slope=.62, diff=.02); hs[4] = (h4*(2500/np.percentile(h4, 99.8))-350).astype(F)
    (X, Z), dx = grid(3); R = np.hypot(X, Z); _, a = terrain_target(X, Z, dx)
    U = (.35+.65*ss(-.5, .5, fbm(X, Z, 7000, 4, s=5)))*ss(700, 3000, np.where(Z < 0, a, np.minimum(R, a+np.maximum(Z, 0)*.6)))
    U = np.maximum(U, 1.35*np.exp(-(np.hypot(X-900, Z+5200)/1500)**2)); U = np.maximum(U, 1.1*np.exp(-(np.hypot(X+2600, Z+5000)/1300)**2)); U = np.maximum(U, 1.0*np.exp(-(np.hypot(X-4200, Z+3800)/1300)**2))
    val = (U < .03) & (R < 9000); trough = np.exp(-((X-cx_(Z)*1.5)/(500+.10*np.abs(Z)))**2)*(Z < 0)*ss(-15000, -9000, Z); U = U*(1-.93*trough); val |= (trough > .8) & (Z > -9000)
    e = fastscape(fbm(X, Z, 900, 5, s=6)*50*(~val)+U*250, U*17, dx, 170, K=8., m=.45, slope=1.35, diff=.02, base=val)
    print('alp', np.percentile(e, [50, 90, 99, 99.9])); e = e*(2300/np.percentile(e, 99.8)); hs[3] = mix(h4_s(hs, X, Z), e-120, edge(3, X, Z, .55, .97)).astype(F)
    for l in (2, 1, 0):
        (X, Z), dx = grid(l); R = np.hypot(X, Z); p = sample(hs[l+1], l+1, X, Z); tt, a = terrain_target(X, Z, dx); up = 0*X
        if l == 2:
            u = (X-900)*.86+(Z+5200)*.5; v = -(X-900)*.5+(Z+5200)*.86; dd = np.maximum(abs(u), abs(v))*.62+(abs(u)+abs(v))*.38
            horn = 2350*np.clip(1-(dd*(1+.10*fbm(X, Z, 900, 4, s=8)))/2500, 0, 1)**1.55+250; p = smax(p, horn, 90)
            s_ = grad(nd.gaussian_filter(p, 3), dx)[2]; p = p+(ridged(X, Z, 520, 6, gain=.55, s=9)-.45)*150*ss(.25, .9, s_)
            p, we, de = drops(p, dx, 900000, None, 3, 80, 2.4, .35, .25); p = thermal(p, dx, 1.75, 6)
            m = np.clip(ss(750, 2300, np.maximum(a, Z))+ss(-3300, -4600, Z), 0, 1)
        elif l == 1:
            s_ = grad(nd.gaussian_filter(p, 3), dx)[2]; p = p+(ridged(X, Z, 150, 5, gain=.55, s=10)-.45)*42*ss(.35, 1.0, s_)
            m = np.clip(ss(700, 1700, np.maximum(a, Z)), 0, 1); we = de = 0*p
        if l:
            t = tt+fbm(X, Z, 420, 5, s=11)*26*ss(250, 700, R)+fbm(X, Z, 90, 4, s=12)*4*ss(150, 500, R)
            h = mix(t, p, m) if l == 2 else mix(mix(t, p, m), p, 1-edge(1, X, Z))
            if l == 1: h, we, de = drops(h, dx, 500000, ss(260, 600, R), 4, 60, 2, .3, .3)
        else:
            inner = 1-edge(0, X, Z, .62, .95); t = tt+fbm(X, Z, 420, 5, s=11)*26*ss(250, 700, R)+fbm(X, Z, 90, 4, s=12)*4*ss(150, 500, R)
            h = mix(t, p, ss(330, 560, R)); h, we, de = h, 0*h, 0*h
            h += fbm(X, Z, 16, 4, s=14)*.35*ss(40, 160, R)+ridged(X, Z, 36, 4, s=15)*1.6*ss(.35, .8, grad(h, dx)[2])
        if l <= 1:
            med = 1-ss(170, 330, R); h = mix(h, fbm(X, Z, 150, 3, s=16)*2.6*ss(35, 140, R)+fbm(X, Z, 42, 3, s=17)*.5*ss(30, 90, R)+ss(60, 300, R)*1.0, med)
            lx, lz, rx, rz, ly = LAKE; q = np.hypot((X-lx)/rx, (Z-lz)/rz)*(1+.16*fbm(X, Z, 120, 3, s=18)); bowl = ly+np.where(q < 1, -9*(1-q*q), (q-1)*13+(q-1)**2*8)
            h = mix(h, smin(h, bowl, 2.5), 1); h = np.where((q > .98) & (q < 1.6), np.maximum(h, ly+.4*(q-.98)*12), h)
            h = pads(h, X, Z, [(0, -25, 24, 45, 0.), (0, 30, 34, 45, 0.05), (-185, 70, 16, 45, 2.4), (200, 20, 16, 45, 3.2)])
        hs[l] = h.astype(F); aux[l] = dict(we=we, de=de)
    def paint(l, h, X, Z, dx, gx, gz, sl, cav):
        n1 = fbm(X, Z, 380, 6, s=21); n2 = fbm(X, Z, 32, 4, s=22); n3 = fbm(X, Z, 1900, 5, s=23); hh = h+n3*160+n1*60
        g = lay(np.zeros(X.shape+(3,)), '#6d9a34', 1); g = lay(g, '#8fb244', ss(-.1, .5, n1)*.7); g = lay(g, '#c0bd5c', ss(.15, .6, n2)*.35); g = lay(g, '#4c7d2b', ss(.0, .5, -n1)*.6); g = lay(g, '#8d9450', ss(250, 520, hh)*.8)
        r = lay(np.zeros_like(g), '#8b8a88', 1); r = lay(r, '#64666c', ss(-.05, .5, ridged(X, Z, 150, 5, s=24)-.4+cav*.6)*.8); r = lay(r, '#b4aa99', ss(.1, .6, n1-cav*.8)*.6); r = lay(r, '#a08466', ss(.2, .6, n3)*.35)
        y = h+22*n1; r = lay(r, '#54575f', ss(.5, 1, np.sin(y*.09+X*.004))*.3)
        rock = ss(.72, 1.02, sl+n2*.12+n1*.1); rock = np.maximum(rock, ss(620, 860, hh)); fl = flow(h, dx)
        scree = ss(.45, .62, sl)*(1-ss(.72, .95, sl))*ss(120, 380, hh); scree = np.maximum(scree, ss(5.5, 9, fl)*ss(300, 480, hh)*.8)
        fo = ss(.05, .25, fbm(X, Z, 520, 5, s=25)+.10+.25*ss(60, 200, h))*ss(8, 45, h+30*n1+ss(500, 900, np.hypot(X, Z))*60)*ss(430, 300, hh)*ss(.95, .7, sl)
        if l == 0: fo = fo*ss(200, 330, np.hypot(X, Z))
        col = lay(g, '#a89f90', scree); col = lay(col, r, rock); f = lay(np.zeros_like(g), '#2c4d28', 1); f = lay(f, '#3d6330', ss(0, .5, n2)*.7)
        fw = fo*(1-rock)*(1-scree*.7); col = lay(col, f, fw*(.92 if l >= 2 else .92*ss(500, 1500, np.maximum(abs(X), abs(Z)))+.5*ss(1500, 500, np.maximum(abs(X), abs(Z)))))
        sn = ss(820, 1180, hh+cav*260)*ss(1.6, .95, sl+n2*.2)+ss(1350, 1900, hh)*ss(2.6, 1.5, sl)*.8; sn = np.clip(sn+ss(600, 850, hh)*ss(.12, .5, cav)*ss(.9, .5, sl), 0, 1)
        col = lay(col, '#f4f8ff', sn); col = lay(col, '#dfeaf8', sn*ss(0, .5, n1)*.5)
        path = 0*X; aux[l]['fo'] = fw*(1-sn)
        if l <= 1:
            path = np.exp(-(np.abs(X-(-14-.55*np.clip(-Z, -400, 160)*.35+7*np.sin(Z/23)))/1.45)**4)*ss(-150, -140, Z)*ss(330, 300, Z)*ss(24, 34, np.abs(Z+25)+np.abs(X)*.4); col = lay(col, '#b3a088', path*.95)
            lx, lz, rx, rz, ly = LAKE; bed = ss(ly+.55, ly+.1, h); near = np.hypot((X-lx)/rx, (Z-lz)/rz) < 1.5; bed = bed*near; col = lay(col, '#a99f86', bed); col = lay(col, '#5d7f73', bed*ss(ly-1, ly-6, h)*.8); path = np.maximum(path, bed)
        dirt = np.clip(np.maximum(scree, path), 0, 1)*(1-sn); rk = rock*(1-sn)*(1-dirt)
        return col, [dirt, rk, sn]          # layer0 = meadow
    def scat(H, S):
        r = rnd(7); o = {}; (X, Z), dx = grid(1); fo = aux[1]['fo']; fo0 = aux[0]['fo']
        def f(x, z):
            if abs(x) < 560 and abs(z) < 560: return fo0[int((z+640)/1.25), int((x+640)/1.25)]
            return fo[int(np.clip((z+2048)/4, 0, 1023)), int(np.clip((x+2048)/4, 0, 1023))]
        def pk(n, dens, sep, lim):
            P = []; g = {}
            for _ in range(n):
                x, z = r.uniform(-lim, lim, 2)
                if np.hypot(x, z) < 75 or np.hypot(x+185, z-70) < 24 or np.hypot(x-200, z-20) < 24 or np.hypot((x-LAKE[0])/LAKE[2], (z-LAKE[1])/LAKE[3]) < 1.08 or r.random() > dens(x, z): continue
                k = (int(x//sep), int(z//sep))
                if any((x-a)**2+(z-b)**2 < sep*sep for i in (-1, 0, 1) for j in (-1, 0, 1) for (a, b) in g.get((k[0]+i, k[1]+j), [])): continue
                g.setdefault(k, []).append((x, z)); P.append((x, z))
            return P
        o['fir'] = pk(26000, lambda x, z: f(x, z)*.95, 4.2, 560)+pk(170000, lambda x, z: 0 if max(abs(x), abs(z)) < 560 else f(x, z)*.9, 6.2, 1950)+pk(1500, lambda x, z: (np.hypot(x, z) > 120)*max(0, cl(x, z, 80, 31)*2-.55), 9, 330)
        o['rock'] = pk(30000, lambda x, z: max(0, cl(x, z, 70, 32)*2.5-.65)*.8+S(x, z)[1]*.35+S(x, z)[0]*.25, 2.4, 900); return o
    return hs, paint, scat
def cx_(Z): return 260*np.sin(Z/1900)
def h4_s(hs, X, Z): return sample(hs[4], 4, X, Z)

# ------------------------------------------------------------------ MOON
def crater_list(seed, scale=1., keep=None):
    r = rnd(seed); L = []
    for half, rmin, rmax, n in [(700, 1.6, 7, 5200), (700, 7, 45, 420), (2300, 6, 60, 2600), (2300, 40, 190, 130), (6600, 22, 260, 2200), (6600, 200, 520, 60), (27000, 90, 900, 2300), (27000, 800, 2600, 46), (205000, 900, 9000, 1500), (205000, 8000, 30000, 26)]:
        R = rmin*(rmin/rmax*0+1)*(1-r.random(n)*(1-(rmin/rmax)**1.9))**(-1/1.9)
        x, z = r.uniform(-half, half, (2, n)); fr = r.random(n)**1.7
        keepm = np.ones(n, bool)
        if half > 700: keepm = ~((np.maximum(abs(x), abs(z)) < 640) & (R < 60)) if half == 2300 else ~((np.maximum(abs(x), abs(z)) < half/3) & (R < rmin*2.5))
        d = np.hypot(x, z-0); keepm &= d > R*2.2+np.where(R > 6, 95, 42)+np.where(R > 60, 260, 0)+np.where(R > 400, 1500, 0)
        for (px, pz) in [(-190, -60), (180, 110)]: keepm &= np.hypot(x-px, z-pz) > R*1.3+24
        L.append(np.stack([x, z, R*scale**0, fr, r.random(n)*6.28, (R > 3000)*1.], 1)[keepm][: int(n*scale)])
    return np.concatenate(L)
def moon():
    cr = np.concatenate([crater_list(11), np.array([[150, -330, 118, .95, 1.1, 0], [-265, -190, 46, .8, 2.1, 0], [-120, 250, 60, .5, .4, 0], [330, 120, 74, .7, 3., 0], [-1100, -900, 420, .7, .3, 0], [1900, -5200, 1500, .8, 2., 1]])])
    hs = [None]*5; aux = [None]*5; MA = [(-3600, -6200, 2300, 1500), (2900, -7600, 2600, 1900), (6800, -3300, 1900, 1250), (-7600, -900, 2700, 1700), (-5200, 6200, 2800, 1400), (6600, 6800, 3000, 1800), (900, -14500, 5200, 2700), (-13500, -12500, 5200, 2400), (14500, -9500, 4500, 2300)]
    for l in range(5):
        (X, Z), dx = grid(l); R = np.hypot(X, Z)
        h = fbm(X, Z, 900, octs(900, dx, 1, 9), gain=.42, s=2)*16*ss(150, 900, R)+fbm(X, Z, 210, octs(210, dx, 1, 7), gain=.4, s=3)*4.2*ss(90, 300, R)+fbm(X, Z, 38, octs(38, dx, 1, 5), gain=.42, s=4)*.5
        h += fbm(X, Z, 60000, octs(60000, dx, 1, 8), gain=.45, s=5)*1300*ss(9000, 40000, R)
        for i, (x, z, r, H) in enumerate(MA):
            q = np.hypot(X-x, Z-z)/r*(1+.30*fbm(X, Z, r*1.2, octs(r*1.2, dx, 1, 6), gain=.42, s=20+i)); h += H*np.exp(-(q*1.45)**2.3)*(1+.12*fbm(X, Z, 700, octs(700, dx, 1, 6), s=40+i))
        c, e = craters(l, cr); h = h+c
        if l <= 1: h = pads(h, X, Z, [(0, -25, 22, 40, 0.), (0, 30, 30, 40, 0.05), (-190, -60, 14, 30, None or sample_at(h, l, -190, -60)), (180, 110, 14, 30, sample_at(h, l, 180, 110))])
        hs[l] = h.astype(F); aux[l] = e
    def paint(l, h, X, Z, dx, gx, gz, sl, cav):
        n1 = fbm(X, Z, 700, 7, s=51); n2 = fbm(X, Z, 45, 5, s=52); n3 = fbm(X, Z, 9000, 5, s=53)
        col = lay(np.zeros(X.shape+(3,)), '#8d8a86', 1); col = lay(col, '#a5a29c', ss(-.1, .5, n1)*.6); col = lay(col, '#76736f', ss(.0, .5, -n3)*.6); col = lay(col, '#989086', ss(.1, .6, n2)*.4)
        col = lay(col, '#c9c6c0', np.clip(aux[l], 0, 1)*.62); col = lay(col, '#bdb9b2', ss(.25, .6, sl)*.55); col = lay(col, '#6f6c68', ss(.2, 1.6, nd.gaussian_filter(cav, 3))*.10)
        tr = 0*X
        if l == 0:
            for (x0, z0, x1, z1) in TRK: tr = np.maximum(tr, rut(X, Z, x0, z0, x1, z1))
            col = lay(col, '#6d6a66', tr*.55)
        foot = (1-ss(24, 60, np.minimum(np.hypot(X, Z+25), np.hypot(X-6, Z-28)))) if l == 0 else 0*X
        foot = foot*ss(-.05, .25, fbm(X, Z, 11, 3, s=56))
        lump = ss(.0, .4, fbm(X, Z, 26, 4, s=54)); rk = ss(.45, .75, sl)
        return col, [np.clip(lump*.9*(1-foot), 0, 1)*(1-rk), foot*.9, rk]
    def scat(H, S):
        r = rnd(8); P = []; g = {}
        big = cr[(cr[:, 3] > .55) & (cr[:, 2] > 5) & (np.maximum(abs(cr[:, 0]), abs(cr[:, 1])) < 900)]
        for c in big:
            for _ in range(int(min(90, c[2]*2.2))):
                a = r.uniform(0, 6.28); d = c[2]*(.8+r.exponential(.45)); x = c[0]+math.cos(a)*d; z = c[1]+math.sin(a)*d
                if np.hypot(x, z) > 48 and max(abs(x), abs(z)) < 1000 and np.hypot(x+190, z+60) > 18 and np.hypot(x-180, z-110) > 18: P.append((x, z))
        for _ in range(1500):
            x, z = r.uniform(-700, 700, 2)
            if np.hypot(x, z) > 40 and np.hypot(x+190, z+60) > 18 and np.hypot(x-180, z-110) > 18: P.append((x, z))
        return {'rock': P}
    return hs, paint, scat
TRK = [(16, 34, 60, -40), (60, -40, 190, 100), (16, 34, -40, 10), (-40, 10, -184, -56)]
def rut(X, Z, x0, z0, x1, z1):
    L = math.hypot(x1-x0, z1-z0); ux, uz = (x1-x0)/L, (z1-z0)/L; t = np.clip((X-x0)*ux+(Z-z0)*uz, 0, L); d = -(X-x0)*uz+(Z-z0)*ux+3*np.sin(t/17)*np.sin(np.pi*t/L)
    e = np.hypot(np.maximum(np.maximum(-((X-x0)*ux+(Z-z0)*uz), (X-x0)*ux+(Z-z0)*uz-L), 0), 0); return np.exp(-((np.abs(d)-1.05)/.33)**2)*np.exp(-e*.6)
def sample_at(h, l, x, z): dx = 2*HALF[l]/N; return float(h[int((z+HALF[l])/dx), int((x+HALF[l])/dx)])

# ------------------------------------------------------------------ MARS
def mars():
    hs = [None]*5; aux = [None]*5; c0 = crater_list(23); r = rnd(4); c0 = c0[r.random(len(c0)) < .16]; c0[:, 3] *= .55
    cr = np.concatenate([c0, np.array([[330, -260, 62, .6, 1., 0], [-300, 240, 95, .4, 2., 0], [-1500, -1800, 520, .5, .5, 0]])])
    for l in range(5):
        (X, Z), dx = grid(l); R = np.hypot(X, Z); wx = fbm(X, Z, 800, octs(800, dx, 1, 7), s=1)*160; wz = fbm(X, Z, 800, octs(800, dx, 1, 7), s=2)*160
        h = fbm(X, Z, 2600, octs(2600, dx, 1, 9), gain=.45, s=3)*36*ss(400, 2500, R)+fbm(X, Z, 330, octs(330, dx, 1, 8), gain=.42, s=4)*6.5*ss(110, 500, R)+fbm(X, Z, 50, octs(50, dx, 1, 5), s=5)*.7*ss(40, 140, R)
        # outflow-channel knobs, twin peaks and layered mesas
        for i, (x, z, r_, H) in enumerate([(-250, -980, 150, 62), (60, -1130, 175, 54), (900, -900, 300, 96), (-1400, -500, 420, 130), (1500, 700, 520, 150), (-600, 1500, 480, 120), (-2300, -3100, 900, 300), (2100, -3300, 1100, 360), (3600, -600, 900, 280)]):
            q = np.hypot(X-x+wx*.35, (Z-z+wz*.35)*1.15)/r_*(1+.16*ridged(X, Z, r_*.7, octs(r_*.7, dx, 1, 6), s=30+i)); d = (1-q)*r_
            H_ = H*(1+.1*fbm(X, Z, r_, 3, s=60+i)); h += np.where(d > 0, H_*(.55*ss(0, .75, d/r_)**1.1+.45*(ss(.30, .36, d/r_)*.4+ss(.44, .49, d/r_)*.35+ss(.55, .62, d/r_)*.25)), 0) if i not in (0, 1) else H_*np.exp(-(q*1.25)**2.2)
        rimR = 13500*(1+.09*fbm(X, Z, 11000, octs(11000, dx, 1, 7), s=7)); q = np.hypot(X-1500, Z+500); rd = (q-rimR)
        rim = 1750*np.where(rd < 0, np.exp(-(rd/1500)**2)*ss(-3200, -200, rd)**.6, np.exp(-np.maximum(rd, 0)/6500)); rim = rim*(.72+.4*ridged(X, Z, 5200, octs(5200, dx, 1, 8), s=8)); h += rim
        h += fbm(X, Z, 70000, octs(70000, dx, 1, 7), s=9)*900*ss(18000, 50000, R)
        c, e = craters(l, cr); h += c
        if l in (2, 3): h, we, de = drops(h, dx, 700000, ss(1200, 3000, R)*np.clip(grad(h, dx)[2]*1.6, 0, 1), 5+l, 70, 2.2, .32, .28)
        # transverse dunes to the west and a ripple field in the lows
        du = ss(.02, .30, fbm(X, Z, 900, 4, s=12)+.55*np.exp(-(np.hypot(X+420, Z+120)/330)**2)-.22*np.exp(-(R/160)**2))*(1-ss(2200, 5000, R)); du *= ss(120, 230, R); 
        if dx < 13:
            u = X*.93+Z*.36+20*fbm(X, Z, 170, 4, s=13)+wx*.12; ph = np.mod(u/46.+.35*fbm(X, Z, 120, 2, s=14), 1); prof = np.where(ph < .72, ss(0, 1, ph/.72), 1-ss(0, 1, (ph-.72)/.28)); amp = 4.6*ss(-.35, .5, fbm(X, Z, 210, 3, s=15)); h = h+du*prof*amp
            u2 = X*.8-Z*.6+5*fbm(X, Z, 40, 3, s=16); 
            if dx < 5: h = h+du*(np.sin(u2*2*np.pi/5.2)*.5+.5)**1.4*.22*(dx < 2)
        if l <= 1: h = pads(h, X, Z, [(0, -25, 24, 45, 0.), (0, 30, 32, 45, 0.05), (-175, 95, 15, 35, sample_at(h, l, -175, 95)), (190, -40, 15, 35, sample_at(h, l, 190, -40))])
        hs[l] = h.astype(F); aux[l] = dict(du=du, e=e)
    def paint(l, h, X, Z, dx, gx, gz, sl, cav):
        n1 = fbm(X, Z, 420, 6, s=51); n2 = fbm(X, Z, 36, 5, s=52); n3 = fbm(X, Z, 5200, 6, s=53); du = aux[l]['du']
        col = lay(np.zeros(X.shape+(3,)), '#b9683c', 1); col = lay(col, '#d38a55', ss(-.15, .5, n1)*.65); col = lay(col, '#9c4f2d', ss(.0, .5, -n3)*.6); col = lay(col, '#e0a06a', ss(.15, .6, n2)*.35)
        col = lay(col, '#cf8450', du*.6); col = lay(col, '#8c4a30', du*ss(0, .3, gx*.9+gz*.35)*.45); col = lay(col, '#6d4032', ss(.2, .6, n3+n1*.4)*.35*(1-du))
        cliff = ss(.42, .75, sl)*(1-du); y = h+6*n1; r = lay(np.zeros_like(col), '#9a5233', 1); r = lay(r, '#c98457', ss(.1, .9, np.sin(y*.17+np.sin(y*.05)))*.7); r = lay(r, '#6b3526', ss(.3, .9, np.sin(y*.41+2))*.5)
        col = lay(col, r, cliff); col = lay(col, '#e2aa78', np.clip(aux[l]['e'], 0, 1)*.4); col = lay(col, '#7c402a', ss(.1, .5, cav)*.3)
        stony = np.clip(ss(-.05, .3, fbm(X, Z, 75, 5, s=54))*(1-du), 0, 1); stony = np.maximum(stony, ss(.2, .4, sl)*(1-du))
        rip = np.clip(du*1.0+ss(.1, .4, fbm(X, Z, 60, 4, s=55))*(1-stony)*.8, 0, 1)
        return col, [stony*(1-cliff), rip*(1-cliff)*(1-stony), cliff]
    def scat(H, S):
        r = rnd(9); P = []
        for _ in range(26000):
            x, z = r.uniform(-760, 760, 2); s = S(x, z)
            if np.hypot(x, z) > 42 and np.hypot(x+175, z-95) > 17 and np.hypot(x-190, z+40) > 17 and r.random() < s[0]*.34*max(.1, 1+cl(x, z, 40, 3)*2.4)+s[2]*.2: P.append((x, z))
        return {'rock': P}
    return hs, paint, scat

SITES = dict(coast=coast, desert=desert, alpine=alpine, moon=moon, mars=mars)
def enc(h, step):
    mn = float(h.min()); q = np.round((h-mn)/step).astype(np.int64)
    if q.max() > 65535: step = float((h.max()-mn)/65535); q = np.round((h-mn)/step).astype(np.int64)
    p = np.zeros_like(q); p[1:, 1:] = q[1:, :-1]+q[:-1, 1:]-q[:-1, :-1]; p[0, 1:] = q[0, :-1]; p[1:, 0] = q[:-1, 0]
    r = ((q-p+32768) & 65535)-32768; zz = np.where(r < 0, -2*r-1, 2*r).astype(np.uint16)
    return gzip.compress((zz & 255).astype(np.uint8).tobytes()+(zz >> 8).astype(np.uint8).tobytes(), 9), mn, step, q*step+mn
def main(names):
    for name in names:
        t0 = time.time(); hs, paint, scat = SITES[name](); od = f'{OUT}/{name}'; os.makedirs(od, exist_ok=True); os.makedirs(PREV, exist_ok=True); meta = dict(n=N, half=HALF, min=[], step=[])
        for l in range(3, -1, -1):          # push fine detail back up so the levels agree where they blend
            (X, Z), dx = grid(l+1); w = edge(l, X, Z, .9, .985); k = HALF[l+1]/HALF[l]
            f = nd.gaussian_filter(hs[l], k*.42); hs[l+1] = np.where(w > 0, mix(hs[l+1], sample(f, l, X, Z, 1), w), hs[l+1]).astype(F)
        sp = []; tot = 0; prev = []
        for l in range(5):
            b, mn, st, q = enc(hs[l], STEP[l]); open(f'{od}/h{l}.bin', 'wb').write(b); meta['min'].append(mn); meta['step'].append(st); tot += len(b)
            (X, Z), dx = grid(l); h = hs[l]; gx, gz, sl = grad(h, dx); cav = cavity(h, dx); col, w = paint(l, h, X, Z, dx, gx, gz, sl, cav)
            w = np.stack([np.clip(np.broadcast_to(q_, h.shape), 0, 1) for q_ in w], -1); s_ = w.sum(-1, keepdims=True); w = w/np.maximum(s_, 1); sp.append(w)
            Image.fromarray((srgb(col)*255+.5).astype(np.uint8)).save(f'{od}/c{l}.webp', quality=84, method=6); Image.fromarray((w*255+.5).astype(np.uint8)).save(f'{od}/s{l}.webp', quality=80, method=6)
            tot += os.path.getsize(f'{od}/c{l}.webp')+os.path.getsize(f'{od}/s{l}.webp')
            sun = np.array([-.55, .55, .35]); sun = sun/np.linalg.norm(sun); nl = np.clip((-gx*sun[0]+sun[1]-gz*sun[2])/np.sqrt(1+gx*gx+gz*gz), 0, 1)[..., None]
            prev.append(Image.fromarray((srgb(col*(nl*1.5+.18))*255).astype(np.uint8)).resize((640, 640)))
        H = lambda x, z: float(hs[0 if max(abs(x), abs(z)) < 620 else 1][tuple(int(np.clip((v+HALF[0 if max(abs(x), abs(z)) < 620 else 1])/(2*HALF[0 if max(abs(x), abs(z)) < 620 else 1]/N), 0, N-1)) for v in (z, x))])
        S = lambda x, z: sp[0 if max(abs(x), abs(z)) < 620 else 1][tuple(int(np.clip((v+HALF[0 if max(abs(x), abs(z)) < 620 else 1])/(2*HALF[0 if max(abs(x), abs(z)) < 620 else 1]/N), 0, N-1)) for v in (z, x))]
        sc = scat(H, S); meta['scatter'] = {k: [round(float(v)*10) for p in P for v in p] for k, P in sc.items()}
        json.dump(meta, open(f'{od}/meta.json', 'w'), separators=(',', ':')); tot += os.path.getsize(f'{od}/meta.json')
        im = Image.new('RGB', (640*5, 640)); [im.paste(p, (640*i, 0)) for i, p in enumerate(prev)]; im.save(f'{PREV}/{name}.jpg', quality=88)
        g0 = grad(hs[0], 1.25)[2]; (X, Z), _ = grid(0); print(name, '%.0fs' % (time.time()-t0), 'KB', tot//1024, {k: len(v) for k, v in sc.items()}, 'h', [(round(float(h.min())), round(float(h.max()))) for h in hs], 'share <12deg r<300 %.2f' % (g0[np.hypot(X, Z) < 300] < .2126).mean(), flush=True)
if __name__ == '__main__': main(sys.argv[1:] or list(SITES))
