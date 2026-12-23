"""Terrain toolbox for bake_terrain.py (numpy + numba)."""
import numpy as np, numba as nb, math
from scipy import ndimage as nd
F = np.float32
HALF = [640., 2048., 6144., 25600., 204800.]; N = 1024
def grid(l):
    dx = 2*HALF[l]/N; a = (-HALF[l] + (np.arange(N)+.5)*dx).astype(np.float64)
    return np.meshgrid(a, a), dx          # X, Z  (row = z)

@nb.njit(fastmath=True, cache=True)
def _h(ix, iz, s):
    n = (ix*374761393 + iz*668265263 + s*1274126177) & 0xffffffff
    n = ((n ^ (n >> 13))*1274126177) & 0xffffffff
    return (n ^ (n >> 16)) & 0xffff
@nb.njit(fastmath=True, cache=True)
def _g(x, z, s):
    ix = math.floor(x); iz = math.floor(z); fx = x-ix; fz = z-iz
    u = fx*fx*fx*(fx*(fx*6-15)+10); v = fz*fz*fz*(fz*(fz*6-15)+10); r = 0.
    a = np.empty(4)
    for k in range(4):
        i = k & 1; j = k >> 1; t = _h(int(ix)+i, int(iz)+j, s)*(2*math.pi/65536)
        a[k] = math.cos(t)*(fx-i)+math.sin(t)*(fz-j)
    return ((a[0]*(1-u)+a[1]*u)*(1-v)+(a[2]*(1-u)+a[3]*u)*v)*1.55
@nb.njit(parallel=True, fastmath=True, cache=True)
def _fbm(X, Z, f, o, gain, lac, s, mode):
    H, W = X.shape; out = np.empty((H, W), np.float32)
    for r in nb.prange(H):
        for c in range(W):
            a = 1.; v = 0.; t = 0.; x = X[r, c]*f; z = Z[r, c]*f; w = 1.
            for k in range(o):
                n = _g(x, z, s+k*17)
                if mode == 1: n = 1-abs(n)*1.6; n = max(n, 0.)**2*w; w = min(max(n*1.6, 0.), 1.)
                elif mode == 2: n = abs(n)*2-1
                v += n*a; t += a; a *= gain
                x, z = (x*.8-z*.6)*lac+11.3, (x*.6+z*.8)*lac-7.1
            out[r, c] = v/t
    return out
def fbm(X, Z, wl, o=5, gain=.5, lac=2.03, s=0): return _fbm(X, Z, 1./wl, max(1, o), gain, lac, s, 0)
def ridged(X, Z, wl, o=5, gain=.5, lac=2.03, s=0): return _fbm(X, Z, 1./wl, max(1, o), gain, lac, s, 1)
def octs(wl, dx, lo=1, hi=12): return int(np.clip(np.floor(np.log2(wl/(2.2*dx)))+1, lo, hi))
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def mix(a, b, t): return a+(b-a)*t
def smin(a, b, k): h = np.clip(.5+.5*(b-a)/k, 0, 1); return mix(b, a, h)-k*h*(1-h)
def smax(a, b, k): return -smin(-a, -b, k)

def sample(par, l, X, Z, order=3):
    dx = 2*HALF[l]/N
    return nd.map_coordinates(par, [(Z+HALF[l])/dx-.5, (X+HALF[l])/dx-.5], order=order, mode='nearest', output=F)
def edge(l, X, Z, a=.80, b=.98):
    return 1-ss(a, b, np.maximum(abs(X), abs(Z))/HALF[l])

@nb.njit(cache=True)
def _flow(h, order, rec, dist, dx):
    H, W = h.shape; n = H*W; f = h.ravel()
    for i in range(n):
        r = i//W; c = i-r*W; best = 0.; k = i; dd = dx
        for a in range(-1, 2):
            for b in range(-1, 2):
                if a == 0 and b == 0: continue
                rr = r+a; cc = c+b
                if rr < 0 or cc < 0 or rr >= H or cc >= W: continue
                d = dx*(1.41421356 if a and b else 1.); g = (f[i]-f[rr*W+cc])/d
                if g > best: best = g; k = rr*W+cc; dd = d
        rec[i] = k; dist[i] = dd
    A = np.ones(n, np.float32)
    for q in range(n-1, -1, -1):
        i = order[q]
        if rec[i] != i: A[rec[i]] += A[i]
    return A
@nb.njit(cache=True)
def _sp(f, order, rec, dist, A, K, m, dtU, smax_):
    for q in range(order.size):
        i = order[q]; j = rec[i]
        if j == i: f[i] += dtU[i]*.4; continue
        F_ = K*A[i]**m/dist[i]; h = (f[i]+dtU[i]+F_*f[j])/(1+F_)
        lim = f[j]+smax_*dist[i]
        f[i] = h if h < lim else lim
def fastscape(h, U, dx, it=80, K=1., m=.45, slope=1.2, diff=.08, base=None):
    """implicit stream-power erosion (Braun & Willett) with a slope limit and a little hillslope creep"""
    h = h.astype(np.float64).copy(); n = h.size; rec = np.empty(n, np.int64); dist = np.empty(n)
    fixed = np.zeros(h.shape, bool); fixed[[0, -1], :] = fixed[:, [0, -1]] = True; fixed = fixed if base is None else fixed | base; U = np.where(fixed, 0, U)
    rng = np.random.default_rng(1)
    for i in range(it):
        hh = h+rng.random(h.shape)*dx*.004
        order = np.argsort(hh.ravel(), kind='stable'); A = _flow(hh, order, rec, dist, dx)
        f = h.ravel(); _sp(f, order, rec, dist, A, K*dx**.0, m, U.ravel(), slope); h = f.reshape(h.shape)
        if diff: h += diff*nd.laplace(h)*(~fixed)
    return h.astype(F)
def flow(h, dx):
    n = h.size; rec = np.empty(n, np.int64); dist = np.empty(n); hh = h.astype(np.float64)
    order = np.argsort(hh.ravel(), kind='stable'); return np.log2(_flow(hh, order, rec, dist, dx)).reshape(h.shape).astype(F)

@nb.njit(fastmath=True, cache=True)
def _drops(h, mask, wear, dep, n, dx, seed, life, cap, ero, depo, evap, rad):
    np.random.seed(seed); H, W = h.shape
    for q in range(n):
        x = np.random.random()*(W-3)+1; z = np.random.random()*(H-3)+1; vx = 0.; vz = 0.; v = 1.; w = 1.; s = 0.
        for t in range(life):
            i = int(x); j = int(z); u = x-i; k = z-j
            a = h[j, i]; b = h[j, i+1]; c = h[j+1, i]; d = h[j+1, i+1]
            gx = ((b-a)*(1-k)+(d-c)*k)/dx; gz = ((c-a)*(1-u)+(d-b)*u)/dx; ho = a*(1-u)*(1-k)+b*u*(1-k)+c*(1-u)*k+d*u*k
            vx = vx*.25-gx*.75; vz = vz*.25-gz*.75; L = math.sqrt(vx*vx+vz*vz)
            if L < 1e-6: break
            vx /= L; vz /= L; x += vx; z += vz
            if x < 1 or z < 1 or x >= W-3 or z >= H-3: break
            i2 = int(x); j2 = int(z); u2 = x-i2; k2 = z-j2
            hn = h[j2, i2]*(1-u2)*(1-k2)+h[j2, i2+1]*u2*(1-k2)+h[j2+1, i2]*(1-u2)*k2+h[j2+1, i2+1]*u2*k2
            dh = (hn-ho); C = max(-dh/dx, .01)*v*w*cap*dx; m = mask[j, i]
            if s > C or dh > 0:
                e = min(dh, s) if dh > 0 else (s-C)*depo
                s -= e; dep[j, i] += e
                h[j, i] += e*(1-u)*(1-k); h[j, i+1] += e*u*(1-k); h[j+1, i] += e*(1-u)*k; h[j+1, i+1] += e*u*k
            else:
                e = min((C-s)*ero, -dh)*m; tot = 0.
                for a_ in range(-rad, rad+1):
                    for b_ in range(-rad, rad+1):
                        if 0 <= j+a_ < H and 0 <= i+b_ < W: tot += max(0., rad+.5-math.sqrt((a_-k)**2+(b_-u)**2))
                for a_ in range(-rad, rad+1):
                    for b_ in range(-rad, rad+1):
                        if 0 <= j+a_ < H and 0 <= i+b_ < W: h[j+a_, i+b_] -= e*max(0., rad+.5-math.sqrt((a_-k)**2+(b_-u)**2))/tot
                s += e; wear[j, i] += e
            v = math.sqrt(max(0.01, v*v-dh*.4/dx)); w *= 1-evap
def drops(h, dx, n, mask=None, seed=1, life=70, cap=3., ero=.3, depo=.25, evap=.015, rad=1):
    h = h.astype(np.float64).copy(); mask = np.ones(h.shape) if mask is None else mask.astype(np.float64)
    wear = np.zeros(h.shape); dep = np.zeros(h.shape)
    _drops(h, mask, wear, dep, n, dx, seed, life, cap, ero, depo, evap, rad)
    return h.astype(F), nd.gaussian_filter(wear, .7).astype(F), nd.gaussian_filter(dep, .7).astype(F)
@nb.njit(cache=True)
def _therm(h, it, T):
    H, W = h.shape
    for q in range(it):
        for r in range(1, H-1):
            for c in range(1, W-1):
                for a, b in ((0, 1), (1, 0), (1, 1), (1, -1)):
                    t = T*(1.414 if a and b else 1.); d = h[r, c]-h[r+a, c+b]
                    if d > t: e = (d-t)*.22; h[r, c] -= e; h[r+a, c+b] += e
                    elif d < -t: e = (-d-t)*.22; h[r, c] += e; h[r+a, c+b] -= e
def thermal(h, dx, tan, it=10):
    h = h.astype(np.float64).copy(); _therm(h, it, tan*dx); return h.astype(F)

@nb.njit(parallel=True, fastmath=True, cache=True)
def _craters(out, ej, cr, half, dx):
    H, W = out.shape; n = cr.shape[0]
    bands = 64; bh = H//bands
    for b in nb.prange(bands):
        r0 = b*bh; r1 = r0+bh
        for q in range(n):
            x, z, R, fresh, sd, pk = cr[q]; ext = R*2.6
            j0 = max(r0, int((z-ext+half)/dx)); j1 = min(r1, int((z+ext+half)/dx)+2)
            if j0 >= j1: continue
            i0 = max(0, int((x-ext+half)/dx)); i1 = min(W, int((x+ext+half)/dx)+2)
            D = R*2*(.12+.10*fresh); rimh = D*.24*fresh+D*.05
            for j in range(j0, j1):
                pz = -half+(j+.5)*dx-z
                for i in range(i0, i1):
                    px = -half+(i+.5)*dx-x; d = math.sqrt(px*px+pz*pz)/R
                    if d > 2.6: continue
                    an = math.atan2(pz, px); d *= 1+.06*math.sin(an*3+sd)+.035*math.sin(an*7+sd*2.3)+.02*fresh*math.sin(an*13+sd*5.1)
                    if d < 1:
                        t = d*d; bowl = -D*(1-t*(1.-.0))-0.; 
                        fl = .55 if R > 900 else (.85 if fresh > .5 else .72)
                        k_ = D*.22; q_ = min(max(.5+.5*((-D*fl)-bowl)/k_, 0.), 1.); lo_ = -D*fl+(bowl+D*fl)*.18
                        bowl = bowl*(1-q_)+lo_*q_+k_*q_*(1-q_)
                        h = bowl+rimh*max(0., (d-.55)/.45)**2
                        if pk > 0 and d < .22: h += D*.35*(1-(d/.22)**2)**2
                    else:
                        h = rimh*math.exp(-(d-1)*3.2)*(1-max(0., (d-1.8)/.8))
                    soft = 1.
                    out[j, i] += h*soft
                    if fresh > .6 and d < 2.6: ej[j, i] += (fresh-.6)*2.*math.exp(-abs(d-1)*2.2)*(.6+.4*math.sin(an*11+sd*3+math.sin(an*23+sd)))
def craters(l, cr):
    dx = 2*HALF[l]/N; o = np.zeros((N, N)); e = np.zeros((N, N))
    c = cr[(cr[:, 2] > 1.6*dx) & (abs(cr[:, 0]) < HALF[l]+cr[:, 2]*3) & (abs(cr[:, 1]) < HALF[l]+cr[:, 2]*3)]
    if len(c): _craters(o, e, c, HALF[l], dx)
    return o.astype(F), np.clip(e, 0, 1.5).astype(F)

def grad(h, dx):
    gz, gx = np.gradient(h, dx); return gx, gz, np.hypot(gx, gz)
def cavity(h, dx, sig=(2, 6, 18)):
    """>0 in hollows, <0 on ridges, normalised by slope scale"""
    o = np.zeros_like(h)
    for s in sig: o += np.clip((nd.gaussian_filter(h, s)-h)/(s*dx*.35), -1, 1)
    return o/len(sig)
def hexc(s): s = s.lstrip('#'); c = np.array([int(s[i:i+2], 16)/255 for i in (0, 2, 4)]); return np.where(c < .04045, c/12.92, ((c+.055)/1.055)**2.4)
def lay(col, c, w): w = np.clip(w, 0, 1)[..., None]; return col*(1-w)+hexc(c)*w if isinstance(c, str) else col*(1-w)+c*w
def srgb(c): c = np.clip(c, 0, 1); return np.where(c < .0031308, c*12.92, 1.055*c**(1/2.4)-.055)
