/** Small, fast mesh builder. UVs are METRIC-ish: x = turns round the axis (or metres along), y = metres. */
import * as THREE from 'three';

export const ZONE = { skin: 0, raw: 1, edge: 2 } as const;
type P2 = [number, number];

export class Geo {
  p: number[] = []; n: number[] = []; uv: number[] = []; z: number[] = []; i: number[] = [];
  /** extra vertex colour, used by shared-material parts */
  c: number[] = []; col: [number, number, number] = [1, 1, 1];
  get count() { return this.p.length / 3; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, zone: number): number {
    const k = this.p.length / 3;
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w); this.z.push(zone);
    this.c.push(this.col[0], this.col[1], this.col[2]);
    return k;
  }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }

  /** Smooth surface of revolution about +Y through [r, y] points; outside faces the left of travel (upwards travel = outward). */
  lathe(pts: P2[], segs: number, zone: number, o: { ox?: number; oz?: number; oy?: number; a0?: number; a1?: number; flip?: boolean; vArc?: boolean } = {}) {
    const ox = o.ox ?? 0, oz = o.oz ?? 0, oy = o.oy ?? 0, a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2;
    const m = pts.length, base = this.count, s = o.flip ? -1 : 1;
    let arc = 0;
    for (let j = 0; j < m; j++) {
      const A = pts[Math.max(0, j - 1)], B = pts[Math.min(m - 1, j + 1)];
      const dr = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dr, dy) || 1;
      const nr = (dy / l) * s, ny = (-dr / l) * s;
      if (j > 0) arc += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
      const [r, y] = pts[j];
      for (let k = 0; k <= segs; k++) {
        const a = a0 + ((a1 - a0) * k) / segs, ca = Math.cos(a), sa = Math.sin(a);
        this.v(ox + r * ca, oy + y, oz + r * sa, nr * ca, ny, nr * sa, a / (Math.PI * 2), o.vArc ? arc : y, zone);
      }
    }
    const w = segs + 1;
    for (let j = 0; j < m - 1; j++) for (let k = 0; k < segs; k++) {
      const a = base + j * w + k, b = a + 1, c = a + w, d = c + 1;
      if (o.flip) this.i.push(a, b, c, b, d, c); else this.i.push(a, c, b, b, c, d);
    }
  }
  /** hard-edged lathe: every segment gets its own normals */
  turned(pts: P2[], segs: number, zone: number, o: Parameters<Geo['lathe']>[3] = {}) {
    for (let j = 0; j < pts.length - 1; j++) this.lathe([pts[j], pts[j + 1]], segs, zone, o);
  }
  cyl(r: number, y0: number, y1: number, segs: number, zone: number, o: Parameters<Geo['lathe']>[3] & { chamfer?: number } = {}) {
    const c = Math.min(o.chamfer ?? r * 0.06, (y1 - y0) * 0.3);
    this.turned([[0, y0], [r - c, y0], [r, y0 + c], [r, y1 - c], [r - c, y1], [0, y1]], segs, zone, o);
  }
  /** tube with wall thickness, open both ends */
  tube(ro: number, ri: number, y0: number, y1: number, segs: number, zOut: number, zIn: number, o: Parameters<Geo['lathe']>[3] = {}) {
    const c = Math.min((ro - ri) * 0.35, 0.0008);
    this.lathe([[ro - c, y0], [ro, y0 + c]], segs, ZONE.edge, o);
    this.lathe([[ro, y0 + c], [ro, y1 - c]], segs, zOut, o);
    this.lathe([[ro, y1 - c], [ro - c, y1]], segs, ZONE.edge, o);
    this.lathe([[ro - c, y1], [ri, y1]], segs, ZONE.edge, { ...o, vArc: true });
    this.lathe([[ri, y1], [ri, y0]], segs, zIn, o);
    this.lathe([[ri, y0], [ro - c, y0]], segs, ZONE.edge, { ...o, vArc: true });
  }
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, zone: number, rotY = 0) {
    const cr = Math.cos(rotY), sr = Math.sin(rotY);
    const F: [number[], number[], number[]][] = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const h = [hx, hy, hz];
    for (const [n, u, v] of F) {
      const b = this.count;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = [0, 1, 2].map((k) => (n[k] + u[k] * s + v[k] * t) * h[k]);
        const hu = Math.abs(u[0] * hx + u[1] * hy + u[2] * hz), hv = Math.abs(v[0] * hx + v[1] * hy + v[2] * hz);
        this.v(cx + q[0] * cr + q[2] * sr, cy + q[1], cz - q[0] * sr + q[2] * cr,
          n[0] * cr + n[2] * sr, n[1], -n[0] * sr + n[2] * cr, s * hu, t * hv, zone);
      }
      this.quad(b, b + 1, b + 2, b + 3);
    }
  }
  /** round-section tube along a 3-D polyline */
  pipe(path: THREE.Vector3[], r: number, sides: number, zone: number, closed = false) {
    const m = path.length, base = this.count;
    const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
    let len = 0;
    const ref = new THREE.Vector3(0.123, 0.98, 0.17).normalize();
    u.set(0, 0, 0);
    for (let j = 0; j < m; j++) {
      const A = path[closed ? (j - 1 + m) % m : Math.max(0, j - 1)], B = path[closed ? (j + 1) % m : Math.min(m - 1, j + 1)];
      t.subVectors(B, A).normalize();
      if (j === 0) { u.crossVectors(t, ref); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); } else u.addScaledVector(t, -u.dot(t));
      u.normalize(); w.crossVectors(t, u);
      if (j) len += path[j].distanceTo(path[j - 1]);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s;
        this.v(path[j].x + nx * r, path[j].y + ny * r, path[j].z + nz * r, nx, ny, nz, k / sides, len, zone);
      }
    }
    const W = sides + 1, rows = closed ? m : m - 1;
    for (let j = 0; j < rows; j++) for (let k = 0; k < sides; k++) {
      const a = base + j * W + k, b = base + ((j + 1) % m) * W + k;
      this.i.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  /** domed socket-head screw sitting on a surface, axis = n */
  screw(c: THREE.Vector3, n: THREE.Vector3, r: number, zone = 1) {
    const g = new Geo(); g.col = this.col;
    g.lathe([[r, -r * 0.3], [r, r * 0.12], [r * 0.82, r * 0.34], [r * 0.5, r * 0.42]], 14, zone);
    g.lathe([[r * 0.5, r * 0.42], [r * 0.46, r * 0.1]], 6, zone);
    g.col = [0.05, 0.05, 0.05]; g.lathe([[r * 0.46, r * 0.1], [0, r * 0.1]], 6, zone);
    this.add(g, new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(UP, n), ONE));
  }
  add(g: Geo, m: THREE.Matrix4) {
    const b = this.count, e = m.elements;
    for (let k = 0; k < g.p.length; k += 3) {
      const x = g.p[k], y = g.p[k + 1], z = g.p[k + 2], nx = g.n[k], ny = g.n[k + 1], nz = g.n[k + 2];
      this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const ax = e[0] * nx + e[4] * ny + e[8] * nz, ay = e[1] * nx + e[5] * ny + e[9] * nz, az = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(ax, ay, az) || 1;
      this.n.push(ax / l, ay / l, az / l);
    }
    for (const q of g.uv) this.uv.push(q);
    for (const q of g.z) this.z.push(q);
    for (const q of g.c) this.c.push(q);
    for (const q of g.i) this.i.push(q + b);
  }
  build(colours = false): THREE.BufferGeometry {
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    b.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    b.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    b.setAttribute('aZone', new THREE.BufferAttribute(new Float32Array(this.z), 1));
    if (colours) b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    b.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    return b;
  }
}
export const UP = new THREE.Vector3(0, 1, 0);
export const ONE = new THREE.Vector3(1, 1, 1);
export const linear = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
