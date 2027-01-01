// The gun models, built in code from side silhouettes, turned parts and rails. All designs are our own.
//   gunModel(id, detail): id is the index in WEAPONS (config.js), detail 0 = third person (light), 1 = first person.
//   Returns a cached object, shared by everyone: never change its geometries.
//   gunBuild(id, detail, att): the same for a gun with attachments (attachments.js ids; the parts are in gunparts.js).
//   A gun is a set of pieces ('_optic', '_stock'...), so that a part can take the place of the one it replaces.
//
// Gun space: metres, the barrel points to -z, +y up, +x right, the origin is in the palm of the firing hand.
// In here everything is written in MILLIMETRES and in (f, y, x): f is how far forward (f = -z), y up, x right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildPart, hides, moves, variant } from './gunparts.js';

const MM = 0.001, UV = 1 / 0.25; // one texture repeat every 0.25 m
const RAD = Math.PI / 180, SMOOTH = Math.cos(40 * RAD);

// paint (linear colours)
export const GUN = [0.058, 0.061, 0.067], POLY = [0.034, 0.035, 0.037], BLACK = [0.008, 0.008, 0.009], RUBBER = [0.02, 0.02, 0.021],
  STEEL = [0.34, 0.34, 0.35], WORN = [0.16, 0.163, 0.17], BRASS = [0.62, 0.38, 0.11], RED = [0.27, 0.016, 0.012],
  OLIVE = [0.085, 0.098, 0.045], TAN = [0.27, 0.19, 0.105], TAPE = [0.2, 0.2, 0.19], YELLOW = [0.6, 0.38, 0.03], WHITE = [0.7, 0.7, 0.68];

export let hi = true; // building the first person model?

// ---------- primitives: each returns { p: positions, n: normals, e: 1 on the vertices of a worn edge } ----------
const prim = () => ({ p: [], n: [], e: [] });
// one triangle; the winding follows the normals, so nobody has to think about it
function tri(o, a, b, c, na, nb, nc, e = 0) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  if (x * x + y * y + z * z < 1e-9) return;
  if (x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]) < 0) { let t = b; b = c; c = t; t = nb; nb = nc; nc = t; }
  o.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  o.n.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
  o.e.push(e, e, e);
}
function quad(o, a, b, c, d, na, nb, nc, nd, e = 0) { tri(o, a, b, c, na, nb, nc, e); tri(o, a, c, d, na, nc, nd, e); }

// how the plane of a drawing and its thickness lie in the gun
const SIDE = (u, v, w) => [w, v, -u];  // drawn from the side: points are [f, y], thickness across x
const CROSS = (u, v, w) => [u, v, -w]; // a cross-section: points are [x, y], length along f
const PLAN = (u, v, w) => [v, w, -u];  // drawn from above: points are [f, x], thickness along y

// a third number on a point rounds that corner
function rounded(pts) {
  const out = [], N = pts.length;
  for (let i = 0; i < N; i++) {
    const p = pts[i], r = p[2] || 0;
    if (!r || (!hi && r < 6)) { out.push([p[0], p[1]]); continue; }
    const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ta = Math.min(r, la * 0.48) / la, tb = Math.min(r, lb * 0.48) / lb;
    const A = [p[0] + (a[0] - p[0]) * ta, p[1] + (a[1] - p[1]) * ta], B = [p[0] + (b[0] - p[0]) * tb, p[1] + (b[1] - p[1]) * tb], k = hi ? (r > 8 ? 3 : r > 3 ? 2 : 1) : 1;
    for (let j = 0; j <= k; j++) { const t = j / k, s = 1 - t; out.push([s * s * A[0] + 2 * s * t * p[0] + t * t * B[0], s * s * A[1] + 2 * s * t * p[1] + t * t * B[1]]); }
  }
  return out;
}
const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const wind = (p, ccw) => (area(p) > 0) === ccw ? p : p.slice().reverse();

// A silhouette with thickness, holes and bevelled edges. The bevels borrow the normals of the faces beside them, so
// a flat face stays flat and its edge catches the light like a machined one.
//   o: { b: bevel, bs: bevel steps (a rounder edge), holes: [pts], lo/hi: false leaves that cap out }
function ext(map, pts, w0, w1, o = {}) {
  const out = prim(), B = hi ? o.b ?? 1 : 0, steps = o.bs && hi ? o.bs : 1;
  const loops = [wind(rounded(pts), true), ...(hi || o.keep ? o.holes || [] : []).map(h => wind(rounded(h), false))], inner = [];
  for (const L of loops) {
    // small openings go without a bevel: nobody sees it
    const b = L === loops[0] || L.reduce((d, p, i) => d + Math.hypot(p[0] - L[(i + 1) % L.length][0], p[1] - L[(i + 1) % L.length][1]), 0) > 110 ? B : 0;
    const N = L.length, en = L.map((p, i) => { const q = L[(i + 1) % N], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l, l]; });
    const mit = L.map((p, i) => { const a = en[(i + N - 1) % N], c = en[i], k = Math.max(0.35, 1 + a[0] * c[0] + a[1] * c[1]); return [(a[0] + c[0]) / k, (a[1] + c[1]) / k]; });
    const vn = (i, k) => { const a = en[(k + N - 1) % N], c = en[k]; if (a[0] * c[0] + a[1] * c[1] < SMOOTH) return en[i]; if (a[2] > c[2] * 2.5) return a; if (c[2] > a[2] * 2.5) return c; const l = Math.hypot(a[0] + c[0], a[1] + c[1]); return [(a[0] + c[0]) / l, (a[1] + c[1]) / l]; };
    inner.push(b ? L.map((p, i) => [p[0] - mit[i][0] * b, p[1] - mit[i][1] * b]) : L);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, p = L[i], q = L[j], np = vn(i, i), nq = vn(i, j), mp = mit[i], mq = mit[j];
      const Np = map(np[0], np[1], 0), Nq = map(nq[0], nq[1], 0);
      quad(out, map(p[0], p[1], w0 + b), map(q[0], q[1], w0 + b), map(q[0], q[1], w1 - b), map(p[0], p[1], w1 - b), Np, Nq, Nq, Np);
      if (!b) continue;
      for (const s of [-1, 1]) {
        if ((s < 0 ? o.lo : o.hi) === false) continue;
        for (let k = 0; k < steps; k++) {
          const at = (pt, m, n, t) => { // t 0 at the side, 1 at the face
            const a = t * Math.PI / 2, d = steps > 1 ? b * (1 - Math.cos(a)) : b * t, h = steps > 1 ? b * Math.sin(a) : b * t;
            return [map(pt[0] - m[0] * d, pt[1] - m[1] * d, s < 0 ? w0 + b - h : w1 - b + h), map(n[0] * Math.cos(a), n[1] * Math.cos(a), s * Math.sin(a))];
          };
          const A = at(p, mp, np, k / steps), B = at(q, mq, nq, k / steps), C = at(q, mq, nq, (k + 1) / steps), D = at(p, mp, np, (k + 1) / steps);
          quad(out, A[0], B[0], C[0], D[0], A[1], B[1], C[1], D[1], steps > 1 ? 0 : 1);
        }
      }
    }
  }
  const v2 = inner.map(l => l.map(p => new THREE.Vector2(p[0], p[1]))), all = inner.flat();
  for (const f of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) for (const [w, s, on] of [[w0, -1, o.lo], [w1, 1, o.hi]]) {
    if (on === false) continue;
    const n = map(0, 0, s), [x, y, z] = f.map(i => map(all[i][0], all[i][1], w)); tri(out, x, y, z, n, n, n);
  }
  return out;
}
export const side = (pts, w, o = {}) => ext(SIDE, pts, (o.x || 0) - w / 2, (o.x || 0) + w / 2, o);
export const cross = (pts, f0, f1, o) => ext(CROSS, pts, f0, f1, o);
export const plan = (pts, y0, y1, o) => ext(PLAN, pts, y0, y1, o);

// a box by its centre (f, y, x) and size, all edges bevelled
export function box(f, y, x, lf, hy, wx, b = 0.8) {
  const o = prim(), h = [wx / 2, hy / 2, lf / 2], c = [x, y, -f];
  if (!hi || Math.min(wx, hy, lf) < 5.5) b = 0; // too small to see its bevels
  b = Math.min(b, h[0] * 0.8, h[1] * 0.8, h[2] * 0.8);
  // the corner (sx, sy, sz) as it lies on the face across `ax`
  const at = (s, ax) => [0, 1, 2].map(i => c[i] + s[i] * (h[i] - (i === ax ? 0 : b))), N = (ax, s) => [0, 1, 2].map(i => i === ax ? s : 0);
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (const s of [-1, 1]) {
      const k = (a, d) => { const r = [0, 0, 0]; r[ax] = s; r[u] = a; r[v] = d; return at(r, ax); }, n = N(ax, s);
      quad(o, k(-1, -1), k(1, -1), k(1, 1), k(-1, 1), n, n, n, n);
      if (b) for (const t of [-1, 1]) { // the edge between this face and the one across u
        const m = N(u, t), e = (d, a) => { const r = [0, 0, 0]; r[ax] = s; r[u] = t; r[v] = d; return at(r, a); };
        quad(o, e(-1, ax), e(1, ax), e(1, u), e(-1, u), n, n, m, m, 1);
      }
    }
  }
  if (b) for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) { const s = [i, j, k]; tri(o, at(s, 0), at(s, 1), at(s, 2), N(0, i), N(1, j), N(2, k), 1); }
  return o;
}

// a turned part. prof: [along, radius] from the front (or outer) end to the back; axis 'f', 'x' or 'y' through (f, y, x)
const segs = r => hi ? (r > 20 ? 20 : r > 11 ? 14 : r > 6 ? 10 : 7) : (r > 24 ? 10 : r > 11 ? 8 : 5);
export function turn(prof, y = 0, x = 0, o = {}) {
  const out = prim(), axis = o.axis || 'f', f = o.f || 0, S = o.seg || segs(Math.max(...prof.map(p => p[1]))), ph = o.phase || 0;
  const M = axis === 'f' ? (a, c, s) => [c, s, -a] : axis === 'x' ? (a, c, s) => [a, s, c] : (a, c, s) => [c, a, s];
  const off = axis === 'f' ? [x, y, 0] : axis === 'x' ? [0, y, -f] : [x, 0, -f];
  const P = prof.filter((p, i) => !i || Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]) > 0.02), K = P.length - 1;
  const sn = [], len = [];
  for (let i = 0; i < K; i++) { const da = P[i + 1][0] - P[i][0], dr = P[i + 1][1] - P[i][1], l = Math.hypot(da, dr); sn.push([dr / l, -da / l]); len.push(l); }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  // short slanted steps are bevels: they borrow their neighbours' normals
  const bev = sn.map((n, i) => i > 0 && i < K - 1 && len[i] < 3 && dot(n, sn[i - 1]) < 0.95 && dot(n, sn[i + 1]) < 0.95 && dot(n, sn[i - 1]) > 0.1 && dot(n, sn[i + 1]) > 0.1);
  const mix = (a, b) => { const v = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
  const end = (i, k) => { // normal of segment i at its end k (0 or 1)
    const j = k ? i + 1 : i - 1; if (j < 0 || j >= K) return sn[i];
    if (bev[i]) return bev[j] ? mix(sn[i], sn[j]) : sn[j];
    return !bev[j] && dot(sn[i], sn[j]) > SMOOTH ? mix(sn[i], sn[j]) : sn[i];
  };
  const cs = []; for (let i = 0; i <= S; i++) { const t = (i % S) / S * Math.PI * 2 + ph; cs.push([Math.cos(t), Math.sin(t)]); }
  const pt = (p, c) => { const v = M(p[0], p[1] * c[0], p[1] * c[1]); return [v[0] + off[0], v[1] + off[1], v[2] + off[2]]; };
  for (let i = 0; i < K; i++) {
    const n0 = end(i, 0), n1 = end(i, 1);
    for (let j = 0; j < S; j++) {
      let c = cs[j], d = cs[j + 1], nc = c, nd = d;
      if (o.flat) { const t = (j + 0.5) / S * Math.PI * 2 + ph; nc = nd = [Math.cos(t), Math.sin(t)]; }
      const N = (n, e) => M(n[0], n[1] * e[0], n[1] * e[1]);
      quad(out, pt(P[i], c), pt(P[i], d), pt(P[i + 1], d), pt(P[i + 1], c), N(n0, nc), N(n0, nd), N(n1, nd), N(n1, nc), bev[i] ? 1 : 0);
    }
  }
  return out;
}
export const cylP = (a, z, r, b) => { if (!hi || r < 6) b = 0; return b ? [[a, 0], [a, r - b], [a - b, r], [z + b, r], [z, r - b], [z, 0]] : [[a, 0], [a, r], [z, r], [z, 0]]; };
export const cyl = (f0, f1, r, y, x = 0, b = 0.8, o) => turn(cylP(f0, f1, r, b), y, x, o);
export const pipe = (f0, f1, r, ri, y, x = 0, b = 0.8, o) => turn(hi ? [[f0, ri], [f0, r - b], [f0 - b, r], [f1 + b, r], [f1, r - b], [f1, ri], [f0, ri]] : [[f0, ri], [f0, r], [f1, r], [f1, ri], [f0, ri]], y, x, o);
export const collar = (f0, f1, r, ri, y, x = 0, o) => turn([[f0, ri], [f0, r], [f1, r], [f1, ri]], y, x, o); // a band around something
export const xcyl = (f, y, x0, x1, r, b = 0.6, o) => turn(cylP(x1, x0, r, b), y, 0, { axis: 'x', f, ...o });
export const ycyl = (f, x, y0, y1, r, b = 0.6, o) => turn(cylP(y1, y0, r, b), 0, x, { axis: 'y', f, ...o });

// a soft shape through rings: [f, y, half length, half width, tilt in degrees, x]. Tilt 0: a flat ring (grips), 90: an upright one.
export function loft(rings, n = 16, pow = 0.8, caps = true) {
  const o = prim(), K = rings.length; if (!hi) n = Math.min(n, 6);
  const sp = v => Math.sign(v) * Math.abs(v) ** pow;
  const P = rings.map(([f, y, a, b, t = 0, x = 0]) => { const c = Math.cos(t * RAD), s = Math.sin(t * RAD), r = []; for (let i = 0; i < n; i++) { const th = (i + (hi ? 0 : 0.5)) / n * Math.PI * 2, u = a * sp(Math.cos(th)), v = b * sp(Math.sin(th)); r.push([x + v, y + u * s, -(f + u * c)]); } return r; });
  const mid = P.map(r => [0, 1, 2].map(i => r.reduce((s, p) => s + p[i], 0) / n));
  const N = P.map((r, k) => r.map((p, i) => {
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n], c = P[Math.max(0, k - 1)][i], d = P[Math.min(K - 1, k + 1)][i];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    let m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...m) || 1;
    const s = m[0] * (p[0] - mid[k][0]) + m[1] * (p[1] - mid[k][1]) + m[2] * (p[2] - mid[k][2]) < 0 ? -1 : 1; return m.map(q => q * s / l);
  }));
  for (let k = 0; k < K - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(o, P[k][i], P[k][j], P[k + 1][j], P[k + 1][i], N[k][i], N[k][j], N[k + 1][j], N[k + 1][i]); }
  if (caps) for (const [k, q] of [[0, 1], [K - 1, K - 2]]) { let m = [0, 1, 2].map(i => mid[k][i] - mid[q][i]); const l = Math.hypot(...m); m = m.map(v => v / l); for (let i = 0; i < n; i++) tri(o, mid[k], P[k][i], P[k][(i + 1) % n], m, m, m); }
  return o;
}

// a strip of thickness t along a side view path (trigger guards, struts, slings)
export function band(path, t, w, o = {}) {
  const N = path.length, L = [], R = [];
  for (let i = 0; i < N; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(N - 1, i + 1)], p = path[i];
    const d1 = i ? Math.atan2(p[1] - a[1], p[0] - a[0]) : Math.atan2(b[1] - p[1], b[0] - p[0]), d2 = i < N - 1 ? Math.atan2(b[1] - p[1], b[0] - p[0]) : d1;
    const nx = -(Math.sin(d1) + Math.sin(d2)), ny = Math.cos(d1) + Math.cos(d2), l = 2 / (nx * nx + ny * ny) * t / 2;
    L.push([p[0] + nx * l, p[1] + ny * l, p[2]]); R.unshift([p[0] - nx * l, p[1] - ny * l, p[2]]);
  }
  return side([...L, ...R], w, o);
}
export const pill = (f, y, l, h) => { const a = l / 2, b = h / 2, c = a - b * 0.8, e = b * 0.4; return [[f - c, y - b], [f + c, y - b], [f + a, y - e], [f + a, y + e], [f + c, y + b], [f - c, y + b], [f - a, y + e], [f - a, y - e]]; };
const hole = (f, y, r, n = 10) => Array.from({ length: n }, (_, i) => [f + r * Math.cos(i / n * 6.2832), y + r * Math.sin(i / n * 6.2832)]);

// ---------- moving and copying ----------
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
// turn about (f, y, x): pitch raises the front, yaw turns the front to the left, roll about the barrel; then shift by (df, dy, dx)
export function move(q, to) {
  if (Array.isArray(q)) return q.map(k => move(k, to));
  const { pitch = 0, yaw = 0, roll = 0, f = 0, y = 0, x = 0, df = 0, dy = 0, dx = 0 } = to;
  _m.makeRotationFromEuler(_e.set(pitch * RAD, yaw * RAD, roll * RAD));
  const o = prim(); o.e = q.e;
  for (let i = 0; i < q.p.length; i += 3) {
    _v.set(q.p[i] - x, q.p[i + 1] - y, q.p[i + 2] + f).applyMatrix4(_m); o.p.push(_v.x + x + dx, _v.y + y + dy, _v.z - f - df);
    _v.set(q.n[i], q.n[i + 1], q.n[i + 2]).applyMatrix4(_m); o.n.push(_v.x, _v.y, _v.z);
  }
  return o;
}
function mirror(q) { // to the other side of the gun
  const o = prim(); o.e = q.e;
  for (let i = 0; i < q.p.length; i += 9) for (const k of [0, 6, 3]) { o.p.push(-q.p[i + k], q.p[i + k + 1], q.p[i + k + 2]); o.n.push(-q.n[i + k], q.n[i + k + 1], q.n[i + k + 2]); }
  return o;
}
export const both = (...q) => q.flat(3).flatMap(k => [k, mirror(k)]);

// ---------- putting a gun together ----------
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// what a piece is made of: camo (your camo), dark (painted), glass; mag and pump are painted too, but they move
const KINDS = ['camo', 'dark', 'glass', 'mag', 'pump'];
// out[piece][kind]: what's been made so far. g.slot: the piece being made
function bench(id) {
  const g = { slot: '_body', out: {} }, own = { ext: ['ext', id === 1 ? 'dark' : 'mag'], fast: ['fast', id === 1 ? 'dark' : 'mag'], sup: ['sup', 'dark'], laser: ['laser', 'dark'], laserGlass: ['laser', 'glass'] };
  for (const name of [...KINDS, ...Object.keys(own)]) {
    g[name] = {}; const painted = !['camo', 'glass', 'laserGlass'].includes(name);
    // g.dark.add(paint, part...): parts may be nested lists
    g[name].add = (paint, ...parts) => {
      if (!painted) { parts.unshift(paint); paint = null; }
      for (const q of parts.flat(3)) {
        if (q && q.liner) { g.dark.add(BLACK, q.liner); continue; }
        if (!q || !q.p.length) continue;
        const N = q.p.length / 3, p = new Float32Array(N * 3), n = new Float32Array(q.n), uv = new Float32Array(N * 2), geo = new THREE.BufferGeometry();
        for (let i = 0; i < N * 3; i++) p[i] = q.p[i] * MM;
        for (let i = 0; i < N * 3; i += 9) { // box projection, a triangle at a time
          const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
          const x = Math.abs(uy * vz - uz * vy), y = Math.abs(uz * vx - ux * vz), z = Math.abs(ux * vy - uy * vx);
          for (let k = 0; k < 3; k++) {
            const a = i + k * 3, t = a / 3 * 2;
            if (x >= y && x >= z) { uv[t] = -p[a + 2] * UV; uv[t + 1] = p[a + 1] * UV; }
            else if (y >= z) { uv[t] = -p[a + 2] * UV; uv[t + 1] = (0.11 + p[a]) * UV; }
            else { uv[t] = p[a] * UV; uv[t + 1] = p[a + 1] * UV; }
          }
        }
        geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(n, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        if (painted) {
          const c = new Float32Array(N * 3), j = 0.93 + rnd() * 0.14;
          for (let i = 0; i < N; i++) {
            const under = 0.88 + 0.12 * q.n[i * 3 + 1], m = q.e[i] ? 1.75 : j * under, lift = q.e[i] ? 0.012 : 0;
            for (let k = 0; k < 3; k++) c[i * 3 + k] = Math.min(1, paint[k] * m + lift);
          }
          geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
        }
        const [piece, kind] = own[name] || [g.slot, name]; ((g.out[piece] ||= {})[kind] ||= []).push(geo);
      }
    };
  }
  return g;
}
export const at = (f, y, x = 0) => new THREE.Vector3(x * MM, y * MM, -f * MM);
const join = list => { if (!list?.length) return null; const m = mergeGeometries(list); m.computeBoundingSphere(); m.computeBoundingBox(); return m; };

// ---------- shared furniture ----------
// an accessory rail along the top (y: its foot, 9 mm lower than its top)
export function rail(f0, f1, y) {
  if (!hi) return [cross([[-8, y], [8, y], [10.5, y + 6], [7.5, y + 9], [-7.5, y + 9], [-10.5, y + 6]], f0, f1, { b: 0, lo: true })];
  const out = [cross([[-8, y], [8, y], [8, y + 5.6], [-8, y + 5.6]], f0, f1, { b: 0 })], n = Math.floor((f1 - f0) / 10), pad = (f1 - f0 - n * 10 + 4.8) / 2;
  for (let i = 0; i < n; i++) out.push(cross([[-10.6, y + 4.6], [10.6, y + 4.6], [7.9, y + 9], [-7.9, y + 9]], f0 + pad + i * 10, f0 + pad + i * 10 + 5.2, { b: 0 }));
  return out;
}
// an octagonal, slotted handguard around the bore: plates with real openings in them
export function handguard(f0, f1, y, d, faces) {
  if (!hi) { const r = d / Math.cos(Math.PI / 8), p = Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * Math.PI / 4; return [r * Math.cos(a), y + r * Math.sin(a)]; }); return [cross(p, f0, f1, { b: 0 })]; }
  const h = 2 * d * Math.tan(Math.PI / 8), mid = (f0 + f1) / 2, L = f1 - f0;
  // a dark liner behind the slots, so nobody looks through the back of the plates
  const liner = turn([[f1 - 1, d - 4], [f0 + 1, d - 4]].map(p => [p[0], p[1] / Math.cos(Math.PI / 8)]), y, 0, { seg: 8, phase: Math.PI / 8, flat: true });
  return Object.entries(faces).map(([deg, holes]) => {
    const q = side([[-L / 2, -h / 2], [L / 2, -h / 2], [L / 2, h / 2], [-L / 2, h / 2]], 2.6, { b: 0.5, x: d - 1.3, holes: holes.map(([f, l, w]) => pill(f - mid, 0, l, w)), lo: false });
    return move(q, { roll: +deg, df: mid, dy: y });
  }).concat({ liner });
}
export const row = (from, to, step, l, w) => { const o = []; for (let f = from; f <= to; f += step) o.push([f, l, w]); return o; };
// a socket head screw on the right side
export const screw = (f, y, x, r = 3) => hi ? [turn([[x + 0.3, 0], [x + 1.1, r * 0.5], [x + 1.1, r], [x, r]], y, 0, { axis: 'x', f, seg: 8 })] : [];
export const pin = (f, y, x, r = 2.6) => hi ? [turn([[x + 0.8, 0], [x + 0.8, r], [x, r]], y, 0, { axis: 'x', f, seg: 8 })] : [];

// the rubberised pistol grip under a receiver whose floor is at `top`
function grip(g, top, o = {}) {
  const w = o.w || 1, R = [[12, top + 3, 25, 12.5, 0], [11, top - 7, 23, 13, -4], [8, 18, 20.5, 14, -10], [4, 6, 21, 15, -14], [-1, -6, 22, 15.2, -16], [-6, -20, 21.5, 15, -17], [-11, -34, 22, 14.8, -18], [-16, -48, 23, 14.8, -18], [-19, -58, 24.5, 15, -18], [-20, -62, 24, 14.4, -18]].map(r => [r[0], r[1], r[2], r[3] * w, r[4]]);
  g.dark.add(POLY, loft(hi ? R : [R[0], R[3], R[8]], 14, 0.78));
  if (!hi) return;
  // moulded ribs on the front and back straps, and textured side panels
  for (let i = 0; i < 8; i++) { const y = 10 - i * 7, c = 2.6 - i * 2.35; g.dark.add(RUBBER, move(box(c - 20.2, y + 6, 0, 3.2, 3.4, 17, 0.9), { pitch: 18, f: c - 20, y: y + 6 })); }
  for (let j = 0; j < 5; j++) g.dark.add(RUBBER, both(move(box(-1.5 - j * 2.55, 3 - j * 7.3, 14.6, 27, 3.8, 2, 0.9), { pitch: -17, f: -1.5 - j * 2.55, y: 3 - j * 7.3 })));
}
function trigger(g, f, top, front) {
  g.dark.add(GUN, !hi ? box(f + 1, top - 11, 0, 5, 26, 6.5) : band([[f + 2, top + 2], [f - 1, top - 9, 6], [f + 2, top - 18, 5], [f + 7, top - 25]], 4.6, 6.5, { b: 0 }));
  g.dark.add(POLY, band([[front, top + 2], [front - 1, top - 23, 7], [front - 8, top - 30, 6], [f - 24, top - 28, 9], [f - 34, top - 14]], 3.6, 12, { b: 0 }));
}
// a box magazine. path: its centre line [f, y] from the top; the depth of the body and its width
export function boxMag(path, depth, w, o = {}) {
  const front = [], back = [], N = path.length;
  path.forEach((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(N - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); front.push([p[0] - dy / l * depth / 2, p[1] + dx / l * depth / 2]); back.unshift([p[0] + dy / l * depth / 2, p[1] - dx / l * depth / 2]); });
  const on = (t, s) => { const u = t * (N - 1), i = Math.min(N - 2, Math.floor(u)), k = u - i, F = front, B = back.slice().reverse(), q = j => [F[i][j] + (F[i + 1][j] - F[i][j]) * k, B[i][j] + (B[i + 1][j] - B[i][j]) * k]; return [0, 1].map(j => { const [a, b] = q(j); return a + (b - a) * s; }); }; // t down the mag, s front to back
  const out = [side([...front, ...back], w - (hi ? 2 : 0), { b: 1.4 })];
  if (hi) { // the outer shell: a frame with long grooves pressed into it
    const holes = [], strip = (s0, s1, t0, t1) => { const h = [], n = 3; for (let i = 0; i <= n; i++) h.push(on(t0 + (t1 - t0) * i / n, s0)); for (let i = n; i >= 0; i--) h.push(on(t0 + (t1 - t0) * i / n, s1)); return h; };
    const S = o.grooves || [[0.12, 0.25], [0.37, 0.5], [0.62, 0.75]];
    for (const [a, b] of S) holes.push(strip(a, b, o.t0 ?? 0.36, 0.86));
    out.push(side([...front, ...back], w, { b: 0.7, holes }));
  }
  return { parts: out, on };
}
export function foot(on, w, depth, h, tilt) { const a = on(1, 0.5); return move(box(a[0], a[1] - h / 2 + 1, 0, depth, h, w, 1.6), { pitch: tilt, f: a[0], y: a[1] }); }

export function suppressor(g, f0, f1, r, y, bore = 5) {
  const c = GUN;
  if (!hi) return g.sup.add(c, turn([[f1, bore], [f1, r], [f0, r], [f0, 0]], y, 0, { seg: 8 }), turn([[f1 - 1, 0], [f1 - 1, bore]], y, 0, { seg: 5 }));
  g.sup.add(c, turn([[f1 - 14, bore], [f1, bore + 1], [f1, r - 3.5], [f1 - 3, r], [f1 - 12, r], [f1 - 12.8, r - 0.9], [f1 - 15, r - 0.9], [f1 - 15.8, r], [f0 + 34, r], [f0 + 32.6, r - 1.5], [f0 + 30, r - 1.5], [f0 + 28.6, r], [f0 + 2, r], [f0, r - 2], [f0, 0]], y, 0, { seg: 22 }));
  g.sup.add(BLACK, turn([[f1 - 13, 0], [f1 - 13, bore]], y, 0, { seg: 14 }));
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832; g.sup.add(WORN, move(box(f0 + 15, y + r, 0, 22, 1.6, 2.6, 0.5), { roll: a / RAD, y })); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; g.sup.add(BLACK, turn([[f1 + 0.15, 0], [f1 + 0.15, 1.6]], y + Math.sin(a) * (r - 6), Math.cos(a) * (r - 6), { seg: 7 })); }
}
// a small laser box, its mounting side towards the gun; (f, y, x) is its centre
export function laserBox(g, f, y, x, toward) {
  g.laser.add(POLY, box(f, y, x, 62, 21, 24, 2.2));
  g.laser.add(GUN, box(f - 2, y, x + toward * 13, 34, 13, 6, 1), pipe(f + 38, f + 28, 7.2, 4.6, y + 1.5, x - toward * 3, 0.7));
  g.laser.add([0.5, 0.01, 0.005], turn([[f + 32, 0], [f + 32, 4.7]], y + 1.5, x - toward * 3, { seg: hi ? 14 : 5 }));
  g.laserGlass.add(turn([[f + 35.5, 0], [f + 35.5, 4.7]], y + 1.5, x - toward * 3, { seg: hi ? 14 : 5 }));
  if (!hi) return;
  g.laser.add(GUN, ycyl(f + 14, x, y + 10, y + 13.5, 4.6), ycyl(f - 21, x, y + 10, y + 12.4, 7.5), box(f - 21, y + 12.6, x, 9, 1.4, 1.6, 0.3));
  g.laser.add(RUBBER, box(f - 3, y + 10.8, x, 13, 2, 12, 0.8), box(f - 33, y, x, 5, 12, 12, 1.4));
  g.laser.add(YELLOW, box(f + 4, y, x - toward * 12.1, 13, 8, 0.4, 0));
}
export const lens = (f, r, y, x = 0, back) => { const q = turn([[f, 0], [f, r]], y, x, { seg: hi ? 24 : 8 }); return back ? move(q, { yaw: 180, f, y, x }) : q; };
// a muzzle device cut with side ports: rings on a core, tied together by bars
function brake(g, f0, f1, r, y, rings, bars = [90, -90]) {
  const n = rings, L = f1 - f0, t = 4.5;
  if (!hi) return g.dark.add(GUN, pipe(f1, f0, r, 4, y, 0, 0, { seg: 8 }), lens(f1 - 3, 4, y));
  g.dark.add(GUN, cyl(f0 + 14, f0 - 2, r, y, 0, 1, { seg: 14 }), turn([[f1 - 8, 4], [f1, 4], [f1, r * 0.62], [f0 + 12, r * 0.62]], y, 0, { seg: 12 }));
  for (let i = 0; i < n; i++) g.dark.add(GUN, collar(f1 - i * (L - 18) / n, f1 - i * (L - 18) / n - t, r, 4.2, y, 0, { seg: 14 }));
  for (const a of bars) g.dark.add(GUN, move(box((f0 + f1) / 2 + 4, y, r - 2.4, L - 10, r * 1.05, 4, 0.8), { roll: a, y }));
  g.dark.add(BLACK, lens(f1 - 8, 4.1, y));
}

// ---------- the guns ----------
function ar(g) {
  const B = 85; // the bore's height over the palm
  // upper and lower receiver, a shadow line between them
  g.camo.add(cross([[-18, 70], [18, 70], [18.5, 97, 4], [11, 111, 3], [-11, 111, 3], [-18.5, 97, 4]], -47, 166, { b: 1.4 }));
  g.dark.add(BLACK, box(58, 69, 0, 206, 5, 31, 0));
  g.camo.add(side([[-47, 68.6], [165, 68.6], [165, 46], [161, 16], [157, 9, 3], [92, 9, 3], [90, 30, 4], [80, 36], [-20, 36, 8], [-40, 46, 8], [-47, 54]], 30, { b: 1.8 }));
  g.camo.add(side([[93, 27], [162.5, 27], [159, 5, 3], [90, 5, 3]], 36, { b: 2.2 }));
  if (hi) g.camo.add(both(side([[100, 62], [157, 62], [154, 34], [97, 34]], 2, { x: 15.4, b: 0.8, lo: false, holes: [[[105, 58], [152, 58], [150, 38], [102, 38]]] })));
  // ejection port with the bolt showing, the door under it, deflector, forward assist
  if (hi) {
    g.camo.add(side([[66, 98.5, 3], [142, 98.5, 3], [142, 74, 3], [66, 74, 3]], 3, { x: 18.6, b: 0.8, holes: [[[72, 95.5, 2], [137, 95.5, 2], [137, 78, 2], [72, 78, 2]]] }));
    g.camo.add(side([[48, 76], [66, 74], [66, 99], [58, 99]], 9, { x: 19, b: 2 }));
    g.dark.add(BLACK, box(104, 87, 18, 66, 18, 1.4, 0)); g.dark.add(STEEL, box(112, 87.5, 18.4, 42, 11, 1.4, 0.6), box(86, 89, 18.6, 5, 8, 1.4, 0.4));
    g.dark.add(GUN, box(104, 74.4, 20, 62, 3, 3.4, 0.8), pipe(142, 68, 1.8, 0.5, 76.5, 20.4, 0.3), move(cyl(26, 0, 7, 0, 0, 1), { yaw: 150, df: 32, dy: 88, dx: 12 }));
    // pins, selector, bolt catch, magazine release, all where they belong
    g.dark.add(WORN, both([pin(-32, 62, 15, 3.6), pin(44, 51, 15, 2.5), pin(66, 50, 15, 2.5)]));
    g.dark.add(GUN, both([xcyl(16, 52, 14, 17.5, 5.4, 0.8), move(box(22, 52, 17.8, 19, 5, 3, 1), { pitch: -14, f: 16, y: 52 })]), side([[84, 65, 2], [96, 65, 2], [96, 56], [91, 42, 2], [86, 42, 2], [87, 55]], 4, { x: -16.8, b: 0.9 }), box(88, 48, 16.6, 10, 9, 3.6, 1.2), both(side([[-40, 66], [-28, 66], [-28, 58], [-40, 58]], 1.4, { x: 15.4, b: 0.4 })));
    g.dark.add(WHITE, box(24.5, 57.8, -15.2, 2, 2, 0.5, 0)); g.dark.add([0.6, 0.02, 0.01], box(9, 58.6, -15.2, 2, 2, 0.5, 0));
  }
  g.dark.add(GUN, hi ? [rail(-43, 17, 109), rail(113, 463, 109)] : rail(-43, 462, 109));
  // handguard, with the barrel visible through its slots
  const s = row(192, 432, 40, 31, 7.4), d = row(220, 410, 63, 44, 6);
  g.camo.add(hi && turn([[463, 21], [463, 23.4], [461, 25], [456, 25]], B, 0, { seg: 8, phase: Math.PI / 8, flat: true }), handguard(168, 462, B, 23.5, { 0: s, 180: s, '-90': [], '-45': d, 225: d, 45: d, 135: d }));
  g.dark.add(GUN, turn(hi ? [[180, 0], [180, 24.4], [165, 24.4], [165, 0]] : [[172, 0], [172, 26], [165, 26], [165, 0]], B, 0, { seg: hi ? 18 : 8 }));
  if (hi) {
    g.dark.add(BLACK, turn([[461, 9], [461, 21]], B, 0, { seg: 8, phase: Math.PI / 8 }));
    g.dark.add(WORN, both(screw(176, B, 23.4, 2.8)));
  }
  g.slot = '_barrel';
  g.dark.add(GUN, turn([[534, 8.2], [440, 8.2]], B), hi && cyl(536, 528, 10.5, B, 0, 1, { seg: 14 }));
  g.slot = '_muzzle';
  brake(g, 536, 592, 11.5, B, 3);
  // hand stop
  g.slot = '_grip';
  g.dark.add(POLY, side([[362, 63], [420, 63], [414, 57, 3], [398, 40, 5], [390, 38, 4], [384, 50, 8], [366, 58, 3]], 20, { b: 2.4 }));
  g.slot = '_stock';
  // stock: buffer tube, castle nut, body with its cut-outs, rubber pad
  g.dark.add(GUN, cyl(-44, -200, 14.6, B - 1));
  if (hi) { g.dark.add(GUN, turn([[-46, 13], [-46, 19], [-51, 19], [-51, 13]], B - 1), turn([[-52, 14], [-52, 18.4], [-60, 18.4], [-60, 14]], B - 1, 0, { seg: 10, flat: true })); for (let i = 0; i < 5; i++) g.dark.add(BLACK, box(-70 - i * 13, B - 16, 0, 5, 3, 8, 0)); }
  g.camo.add(side([[-126, 106, 5], [-262, 106, 5], [-266, 100], [-266, -26, 6], [-246, -34, 8], [-236, -24, 6], [-176, 44, 12], [-124, 56, 5], [-120, 62]], 35, { b: 4, bs: 2, keep: true, holes: [[[-186, 57, 5], [-250, 57, 5], [-250, 3, 7], [-184, 50, 4]]] }));
  g.camo.add(cross([[-21, 82, 5], [21, 82, 5], [18, 102, 7], [9, 109, 4], [-9, 109, 4], [-18, 102, 7]], -258, -132, { b: 2 }));
  g.dark.add(RUBBER, side([[-265, 107, 3], [-274, 106, 5], [-276, 60, 5], [-275, -26, 6], [-265, -32, 3]], 38, { b: 2.5 }));
  if (hi) {
    for (let i = 0; i < 9; i++) g.dark.add(RUBBER, box(-276, 97 - i * 13, 0, 3, 4.4, 32, 1));
    g.dark.add(POLY, side([[-134, 58], [-170, 50], [-176, 42, 3], [-160, 41, 3], [-132, 51, 3]], 14, { b: 1.4 }), both(box(-196, 92, 21, 62, 4, 1.6, 0.7)));
    g.dark.add(BLACK, both([...[0, 1, 2].map(i => box(-215 - i * 12, 72, 17.6, 6, 13, 0.7, 0))])); g.dark.add(WORN, both(screw(-150, 74, 17.4, 4.4)));
  }
  g.slot = '_body';
  grip(g, 38); trigger(g, 58, 36, 92);
  // charging handle
  g.pump.add(GUN, plan([[-34, 8], [-52, 8, 3], [-54, 21, 3], [-64, 22, 3], [-65, 12, 3], [-62, 0], [-65, -12, 3], [-64, -22, 3], [-54, -21, 3], [-52, -8, 3], [-34, -8]], 101.5, 108.5, { b: 1.4 }));
  if (hi) for (const x of [-20, -17, -14]) g.pump.add(WORN, box(-59, 108.6, x, 7, 1, 1.4, 0.3));
  // magazine, 30 rounds, curving forward
  g.slot = '_mag';
  const path = [[126.5, 62], [126.5, 20], [128, -10], [132, -40], [139, -70], [149, -100], [161, -128]];
  const m = boxMag(hi ? path : [path[0], path[2], path[4], path[6]], 60, 23.5);
  g.mag.add(POLY, m.parts, foot(m.on, 28, 68, 11, 23));
  if (hi) { g.mag.add(BRASS, box(128, 65, 2.4, 50, 9, 9, 3.5)); g.mag.add(RUBBER, foot(m.on, 29.5, 40, 5, 23)); for (let i = 0; i < 3; i++) { const q = m.on(0.9 + i * 0.03, 0.5); g.mag.add(POLY, move(box(q[0], q[1], 0, 54, 1.7, 25, 0.5), { pitch: 22, f: q[0], y: q[1] })); } }
  const x1 = [[161, -132], [167, -146], [175, -161], [184, -178]], me = boxMag(hi ? x1 : [x1[0], x1[3]], 62, 25.5, { t0: 0.2 }); g.ext.add(POLY, me.parts); g.ext.add(GUN, foot(me.on, 30, 70, 12, 28));
  const mf = boxMag((hi ? path.slice(1) : [path[1], path[4], path[6]]).map(p => [p[0], p[1] - 14]), 60, 23.5); g.fast.add(POLY, [...mf.parts, foot(mf.on, 28, 68, 11, 23)].map(q => move(q, { dx: 27 })));
  g.fast.add(TAPE, move(box(136, -58, 13.5, 66, 32, 54, 2), { pitch: 13, f: 136, y: -58 }));
  // holographic sight: base, armoured hood, open window
  g.slot = '_optic';
  const W = 157.5;
  g.dark.add(POLY, side([[18, 118], [112, 118], [112, 130, 3], [100, 138], [18, 137, 3]], 35, { b: 1.6 }));
  g.dark.add(GUN, cross([[-23.5, 134], [23.5, 134], [23.5, 172, 7], [16, 179, 4], [-16, 179, 4], [-23.5, 172, 7]], 48, 104, { b: 1.4, keep: true, holes: [[[-18.5, 140, 4], [18.5, 140, 4], [18.5, 174, 6], [-18.5, 174, 6]]] }));
  g.glass.add(...[[96, 0], [54, 1]].map(([f, back]) => { const q = ext(CROSS, [[-18.8, 139.8, 4], [18.8, 139.8, 4], [18.8, 174.2, 6], [-18.8, 174.2, 6]], f, f + 0.01, { b: 0, lo: !!back, hi: !back }); return q; }));
  if (hi) {
    g.dark.add(GUN, both(side([[42, 134], [108, 134], [96, 170, 6], [60, 170, 6]], 2.6, { x: 24.6, b: 0.9, holes: [[[62, 141], [90, 141], [84, 160], [68, 160]]] })));
    g.dark.add(BLACK, box(33, 128, 0, 2, 2, 2, 0)); g.dark.add(RUBBER, box(17.4, 129, 8, 3, 7, 9, 1), box(17.4, 129, -8, 3, 7, 9, 1), box(28, 138, 0, 12, 2, 24, 0.8));
    g.dark.add(WORN, both([screw(100, 127, 17.4, 3.2), screw(30, 127, 17.4, 3.2)])); g.dark.add(GUN, xcyl(66, 125, -22, 23, 6.4, 1), box(66, 118, 20, 34, 9, 6, 0), box(44, 116.5, -19, 20, 8, 5, 0), move(box(64, 120, 25, 30, 7, 3.4, 0), { pitch: 6, f: 64, y: 120 }));
    // folded back-up sights
    g.slot = '_bus';
    g.dark.add(POLY, box(-24, 121, 0, 32, 7, 25, 1.4), box(-20, 126, 0, 26, 4, 15, 1), box(446, 121, 0, 28, 7, 25, 0), box(436, 126, 0, 26, 4, 13, 1)); g.dark.add(WORN, both([pin(-36, 121, 12.4, 3), pin(456, 121, 12.4, 3)]));
  }
  suppressor(g, 533, 705, 19.5, B); laserBox(g, 412, 100, -37, 1);
  if (hi) g.laser.add(GUN, box(412, 98, -22, 40, 16, 6, 1));
  return { right: at(0, 0), left: at(318, 58), muzzle: at(592, B), sight: at(54, W), stock: at(-277, 42), reticle: { kind: 'dot', size: 0.0022 } };
}

function smg(g) {
  const B = 74;
  g.camo.add(cross([[-16, 59], [16, 59], [17.5, 84, 4], [10.5, 95, 3], [-10.5, 95, 3], [-17.5, 84, 4]], -64, 128, { b: 1.4 }));
  // fore-end with slanted vents cut right through
  const slash = f => [[f, 65, 2], [f + 9, 65, 2], [f + 18, 83, 2], [f + 9, 83, 2]];
  g.camo.add(side([[130, 54, 3], [246, 57, 6], [254, 66, 5], [254, 88, 4], [250, 94, 3], [130, 94]], 36, { b: 3, bs: 2, holes: [0, 1, 2, 3, 4].map(i => slash(141 + i * 20)) }));
  g.dark.add(BLACK, box(32, 58, 0, 190, 4, 28, 0)); g.slot = '_barrel'; g.dark.add(GUN, cyl(284, 126, 8, B, 0, 0.6)); g.slot = '_body'; g.dark.add(GUN, rail(-60, 246, 93));
  // polymer lower: magazine well, trigger guard and grip in one
  g.dark.add(POLY, side([[-64, 57.5], [127, 57.5], [127, 24], [123, 8, 3], [82, 8, 3], [80, 32, 5], [70, 35], [-16, 35, 6], [-36, 42, 8], [-64, 46]], 30, { b: 2 }), side([[79, 22], [127, 22], [126, 2, 3], [77, 2, 3]], 35, { b: 2.2 }));
  if (hi) {
    g.dark.add(POLY, both(side([[84, 52, 3], [122, 52, 3], [120, 28, 3], [84, 28, 3]], 2, { x: 15.4, b: 0.7, holes: [0, 1, 2].map(i => pill(102.5, 46 - i * 6.6, 28, 3.4)) })));
    g.camo.add(side([[44, 88, 3], [108, 88, 3], [108, 65, 3], [44, 65, 3]], 2.6, { x: 17, b: 0.7, holes: [[[50, 85, 2], [103, 85, 2], [103, 68, 2], [50, 68, 2]]] }));
    g.dark.add(BLACK, box(76, 76.5, 16.6, 54, 18, 1.2, 0)); g.dark.add(STEEL, box(80, 77, 17, 40, 11, 1.4, 0.6));
    g.dark.add(WORN, both([pin(-50, 52, 15, 3.2), pin(40, 47, 15, 2.4), pin(62, 46, 15, 2.4), screw(136, 88, 17.4, 2.4), screw(242, 84, 17.4, 2.4)]));
    g.dark.add(GUN, both([xcyl(18, 48, 14, 17.4, 5, 0.8), move(box(24, 48, 17.6, 18, 4.6, 2.8, 1), { pitch: -12, f: 18, y: 48 })]), box(74, 44, -16.4, 16, 8, 3, 1), box(76, 41, 16.4, 9, 8, 3.4, 1.2));
    g.dark.add(BLACK, box(-10, 70, -16.9, 116, 3.4, 0.9, 0)); g.dark.add([0.6, 0.02, 0.01], box(11, 54, -15.2, 2, 2, 0.5, 0)); g.dark.add(WHITE, box(25, 54, -15.2, 2, 2, 0.5, 0));
  }
  g.slot = '_muzzle'; brake(g, 284, 318, 12, B, 2, [90, -90, 0, 180]);
  g.slot = '_grip';
  g.dark.add(POLY, side([[206, 58], [250, 58], [246, 50, 3], [238, 36, 4], [230, 35, 4], [224, 48, 8]], 20, { b: 2.4 }));
  // side-folding skeleton stock, opened
  g.slot = '_stock';
  g.dark.add(GUN, box(-72, 72, 0, 18, 32, 30, 2)); if (hi) g.dark.add(WORN, ycyl(-78, 14, 54, 90, 5.4, 0.8), box(-68, 80, -15.5, 10, 7, 3, 1));
  g.camo.add(side([[-80, 87, 4], [-222, 90, 4], [-228, 84, 3], [-230, -8, 5], [-219, -14, 5], [-211, -6, 5], [-196, 34, 14], [-80, 54, 4]], 17, { b: 2, keep: true, holes: [[[-94, 77, 5], [-216, 79, 6], [-218, 20, 4], [-206, 44, 14], [-94, 65, 5]]] }));
  g.camo.add(cross([[-15, 78, 4], [15, 78, 4], [13, 90, 6], [-13, 90, 6]].map(p => [p[0], p[1] + 3, p[2]]), -206, -112, { b: 2.5, bs: 2 }));
  g.dark.add(RUBBER, side([[-228, 90, 3], [-238, 88, 5], [-240, 40], [-239, -8, 5], [-228, -14, 3]], 31, { b: 2.4 }));
  if (hi) for (let i = 0; i < 9; i++) g.dark.add(RUBBER, box(-240, 80 - i * 10, 0, 3, 4.4, 25, 1));
  g.slot = '_body';
  grip(g, 37, { w: 0.95 }); trigger(g, 54, 35, 82);
  // side charging handle, on the left where the free hand is
  g.pump.add(GUN, box(38, 70, -18, 16, 9, 5, 1)); g.pump.add(POLY, move(xcyl(38, 70, 19, 37, 5.6, 1.4), { yaw: 180, f: 38, y: 70 }));
  if (hi) for (let i = 0; i < 4; i++) g.pump.add(WORN, turn([[-24 - i * 3.2, 5.4], [-24 - i * 3.2, 6.2], [-25.4 - i * 3.2, 6.2], [-25.4 - i * 3.2, 5.4]], 70, 0, { axis: 'x', f: 38, seg: 14 }));
  g.slot = '_mag';
  const path = [[103, 50], [104, 0], [107, -60], [110, -122]], m = boxMag(hi ? path : [path[0], path[3]], 34, 22, { grooves: [[0.18, 0.4], [0.6, 0.82]] });
  g.mag.add(GUN, m.parts); g.mag.add(POLY, foot(m.on, 27, 42, 11, 3));
  if (hi) { g.mag.add(BRASS, box(104, 53, 2, 27, 8, 8, 3.4)); for (let i = 0; i < 6; i++) { const q = m.on(0.42 + i * 0.075, 0.5); g.mag.add(BRASS, both(turn([[10.3, 0], [10.3, 1.8]], q[1], 0, { axis: 'x', f: q[0], seg: 7 }))); } }
  const me = boxMag([[110, -126], [112, -178]], 36, 24, { t0: 0.15, grooves: [[0.18, 0.4], [0.6, 0.82]] }); g.ext.add(GUN, me.parts); g.ext.add(POLY, foot(me.on, 29, 44, 12, 3));
  const mf = boxMag([[104, -10], [107, -70], [110, -134]], 34, 22, { grooves: [[0.18, 0.4], [0.6, 0.82]] }); g.fast.add(GUN, mf.parts.map(q => move(q, { dx: 25 }))); g.fast.add(POLY, move(foot(mf.on, 27, 42, 11, 3), { dx: 25 })); g.fast.add(TAPE, box(107, -62, 12.5, 39, 30, 51, 2));
  // micro red dot on a riser
  g.slot = '_optic';
  const W = 135;
  g.dark.add(GUN, side([[16, 102], [62, 102], [58, 112, 3], [55, 121], [21, 121], [20, 112, 3]], 24, { b: 1.4 }));
  g.dark.add(GUN, turn(hi ? [[66, 13.4], [66, 16], [65, 17], [56, 17], [55, 16], [27, 16], [26, 17], [19, 17], [18, 16], [18, 13.4], [66, 13.4]] : [[66, 13.4], [66, 17], [18, 17], [18, 13.4], [66, 13.4]], W, 0, { seg: hi ? 24 : 8 }));
  g.glass.add(lens(60, 13.6, W), lens(24, 13.6, W, 0, true));
  if (hi) {
    g.dark.add(GUN, box(42, 121, 0, 34, 8, 25, 1.4), ycyl(42, 0, 149, 156, 7.2, 1), xcyl(42, W, 14, 23, 7.2, 1), move(xcyl(42, W - 5, 13, 21, 9, 1.2), { yaw: 180, f: 42, y: W }), box(40, 104, 14, 30, 9, 6, 1.2)); g.dark.add(WORN, ycyl(42, 0, 155, 156.6, 5, 0.4), box(42, 156.9, 0, 8, 0.8, 1.4, 0), screw(42, 104, 16.6, 4), screw(50, 112, 11.6, 2.4));
    g.slot = '_bus'; g.dark.add(POLY, box(-42, 104.5, 0, 26, 6, 23, 1.2), box(-38, 109, 0, 20, 3.4, 14, 0.9), box(232, 104.5, 0, 24, 6, 23, 1.2), box(226, 109, 0, 20, 3.4, 12, 0.9));
  }
  suppressor(g, 283, 432, 18, B); laserBox(g, 214, 78, -31, 1);
  return { right: at(0, 0), left: at(186, 53), muzzle: at(318, B), sight: at(24, W), stock: at(-241, 40), reticle: { kind: 'dot', size: 0.0026 } };
}

export function shell(f, x, y0, y1, r, hull = RED) { // hull with its brass base at the bottom
  return hi ? [[hull, turn([[y1, 0], [y1, r - 3.4], [y1 - 3, r - 0.4], [y0 + 13, r - 0.4]], 0, x, { axis: 'y', f, seg: 9 })], [BRASS, turn([[y0 + 14, r], [y0 + 2.6, r], [y0 + 2, r + 1], [y0, r + 1]], 0, x, { axis: 'y', f, seg: 9 })]]
    : [[hull, turn([[y1, 0], [y1, r], [y0 + 12, r]], 0, x, { axis: 'y', f, seg: 5 })], [BRASS, turn([[y0 + 12, r], [y0, r]], 0, x, { axis: 'y', f, seg: 5 })]];
}
// the magazine tube under the barrel, its cap and the clamp that ties the two together; d moves the front end
export function tube(g, d) {
  const B = 78, T = 47;
  g.dark.add(GUN, cyl(552 + d, 158, 13.6, T, 0, 1)); g.dark.add(WORN, turn((hi ? [[574, 0], [574, 7], [572, 9], [566, 9.4], [566, 13], [564.5, 14.8], [553, 14.8], [552, 13.8], [552, 0]] : [[572, 0], [572, 9], [560, 14.6], [552, 14.6], [552, 0]]).map(p => [p[0] + d, p[1]]), T));
  g.dark.add(GUN, side([[518 + d, 95], [540 + d, 95], [540 + d, 31, 6], [518 + d, 31, 6]], 13, { b: 1.4 }));
  if (hi) { g.dark.add(GUN, box(529 + d, B, 0, 22, 17, 30, 2), box(529 + d, T, 0, 22, 17, 34, 2)); g.dark.add(WORN, both(screw(529 + d, 62.5, 6.4, 3.6))); }
}
function shotgun(g) {
  const B = 78, T = 47;
  g.camo.add(side([[-60, 44, 8], [-60, 84], [-44, 97, 14], [-10, 101, 10], [160, 101, 3], [160, 34, 3], [92, 31], [80, 36], [-18, 36, 8]], 35, { b: 5, bs: 3 }));
  g.dark.add(GUN, rail(26, 146, 99));
  if (hi) {
    g.dark.add(BLACK, side([[62, 90, 4], [138, 90, 4], [138, 66, 4], [62, 66, 4]], 0.6, { x: 17.6, b: 0 })); g.dark.add(STEEL, side([[76, 87, 4], [136, 87, 4], [136, 69, 4], [76, 69, 4]], 1, { x: 17.8, b: 0.5 }), box(112, 78, 18.6, 34, 3, 1, 0.3));
    g.dark.add(GUN, side([[58, 94, 5], [142, 94, 5], [142, 62, 5], [58, 62, 5]], 1.6, { x: 17.6, b: 0.6, holes: [[[63, 90, 4], [137, 90, 4], [137, 66, 4], [63, 66, 4]]] }));
    g.dark.add(BLACK, box(122, 33, 0, 66, 4, 24, 0.6)); g.dark.add(WORN, box(116, 32, 0, 48, 3, 16, 0.8), both([pin(34, 48, 17.4, 3), pin(76, 46, 17.4, 3)]), box(92, 40, -17.8, 14, 6, 3, 1)); g.dark.add(GUN, xcyl(28, 38, -13, 13, 4.4, 0.6));
  }
  // barrel, magazine tube, clamp and vented heat shield
  g.slot = '_barrel';
  g.dark.add(GUN, turn(hi ? [[612, 9.2], [622, 9.2], [622, 10.6], [621, 11.6], [240, 12], [200, 14.5], [158, 14.5]] : [[622, 9], [622, 11.6], [158, 13]], B)); g.dark.add(BLACK, lens(613, 9.4, B));
  g.slot = '_tube'; tube(g, 0);
  g.slot = '_shield';
  if (hi) {
    const h = row(202, 420, 36, 25, 6), hh = row(188, 424, 36, 25, 6); for (const [a, q] of [[90, h], [45, hh], [135, hh], [0, h], [180, h]]) g.dark.add(POLY, handguard(172, 436, B, 17.4, { [a]: q }));
    g.dark.add(GUN, collar(438, 430, 19.4, 12, B), collar(178, 162, 19.4, 12, B));
  } else g.dark.add(POLY, cyl(436, 162, 18, B, 0, 0, { seg: 6 }));
  // front sight: a post between ears with a bright bead, ghost ring at the back. Line of sight 118.
  const W = 118.4;
  g.slot = '_front';
  g.dark.add(GUN, side([[580, 88], [616, 88], [612, 99], [586, 99]], 13, { b: 1.2 }), side([[596, 97], [607, 97], [605, 116], [600, 116]], 3.6, { b: 0.4 }), both(side([[588, 97], [610, 97], [606, 121, 3], [597, 121, 3]], 2.2, { x: 8, b: 0.6 })));
  if (hi) g.dark.add([0.9, 0.08, 0.02], cyl(608, 596, 1.7, 116.3, 0, 0, { seg: 8 }));
  g.slot = '_optic';
  g.dark.add(GUN, side([[-24, 97], [14, 100], [10, 108, 3], [-20, 108, 3]], 23, { b: 1.4 }), turn([[-3, 6], [-3, 9.6], [-9, 9.6], [-9, 6], [-3, 6]], W, 0, { seg: hi ? 24 : 8 }));
  if (hi) g.dark.add(GUN, both(side([[-18, 106], [8, 106], [0, 126, 4], [-12, 126, 4]], 2.6, { x: 11.5, b: 0.8 })), xcyl(-6, 112, 10, 16, 3.6), box(-6, 107, 0, 7, 5, 9, 0.8));
  // ribbed fore-end, the part that slides
  g.slot = '_body';
  const rib = [], n = hi ? 9 : 0;
  rib.push([418, 14.5], [418, 19], [415, 21.6], [408, 22]);
  for (let i = 0; i < n; i++) { const a = 404 - i * 15.4; rib.push([a, 22], [a - 2.6, 19], [a - 5.6, 22]); }
  rib.push([262, 22], [255, 20.6], [252, 18], [252, 14.5]);
  g.pump.add(POLY, turn(rib, T - 1, 0, { seg: hi ? 18 : 7 })); g.pump.add(GUN, both(box(200, T + 5, 13.5, 104, 9, 2.4, 0.6)));
  // stock and recoil pad
  g.slot = '_stock';
  g.camo.add(side([[-52, 92, 12], [-104, 86, 20], [-284, 88, 5], [-288, 84], [-290, -34, 4], [-282, -40, 6], [-196, -4, 30], [-100, 34, 30], [-52, 40]], 37, { b: 9, bs: 3, holes: hi ? [pill(-262, -8, 9, 30)] : [] }));
  g.dark.add(BLACK, side([[-288, 88], [-292, 88], [-294, -39], [-290, -39]], 36, { b: 0 })); g.dark.add(RUBBER, side([[-291, 90, 4], [-308, 88, 8], [-313, 30], [-312, -34, 8], [-293, -42, 4]], 38, { b: 4, bs: 2, holes: hi ? [0, 1, 2, 3].map(i => [[-298, 70 - i * 26, 2], [-305, 70 - i * 26, 2], [-306, 54 - i * 26, 2], [-299, 54 - i * 26, 2]]) : [] }));
  if (hi) g.dark.add(BLACK, both([0, 1, 2].map(i => box(-215 + i * 4, 62 - i * 9, 18.4, 96 - i * 14, 2.6, 0.5, 0))));
  g.slot = '_body';
  grip(g, 38); trigger(g, 56, 36, 94);
  // six spare shells on the left of the receiver
  g.dark.add(POLY, box(76, 66, -19.4, 146, 40, 3, 1)); g.dark.add(RUBBER, box(76, 64, -29.5, 146, 15, 19, 3));
  g.slot = '_ammo'; for (let i = 0; i < 6; i++) for (const [c, q] of shell(16 + i * 24, -31, 33, 98, 10.2)) g.dark.add(c, q);
  // attachments: a longer tube, a shell sleeve on the stock
  g.ext.add(GUN, turn(hi ? [[640, 0], [640, 11], [637, 14.4], [628, 14.8], [627, 13.8], [566, 13.8], [566, 15.4], [552, 15.4], [552, 0]] : [[640, 0], [638, 14], [552, 14.6], [552, 0]], T)); if (hi) for (let i = 0; i < 12; i++) g.ext.add(WORN, move(box(559, T + 15.4, 0, 11, 1.2, 2.6, 0.4), { roll: i * 30, y: T }));
  g.fast.add(RUBBER, side([[-128, 86], [-236, 88], [-236, -20], [-128, 24]], 40, { b: 3 }));
  for (let i = 0; i < 4; i++) for (const [c, q] of shell(-146 - i * 24, 28, 22, 84, 10)) g.fast.add(c, q); g.fast.add(RUBBER, box(-182, 52, 26, 100, 16, 18, 3));
  suppressor(g, 604, 790, 25, B, 10); laserBox(g, 470, 78, -30, 1); g.laser.add(GUN, box(470, 78, -10, 34, 14, 22, 1.4));
  return { right: at(0, 0), left: at(336, 25), muzzle: at(622, B), sight: at(-9, W), stock: at(-313, 24), reticle: { kind: 'iron', size: 0.012 } };
}

function sniper(g) {
  const B = 82;
  // chassis: body, slotted fore-end
  g.camo.add(side([[-62, 74], [176, 74], [176, 50], [172, 20, 3], [88, 20, 3], [84, 33, 5], [70, 37], [-22, 37, 8], [-46, 46, 10], [-62, 48]], 40, { b: 3 }));
  g.camo.add(side([[176, 76, 2], [452, 76, 4], [462, 68, 4], [460, 50, 5], [446, 41, 5], [190, 34, 8], [176, 34]], 45, { b: 3.5, holes: [0, 1, 2, 3, 4].map(i => pill(212 + i * 50, 60 - i * 0.2, 36, 10)) }));
  if (hi) g.dark.add(BLACK, box(312, 59, 0, 250, 16, 24, 0));
  // action and barrel
  g.dark.add(GUN, turn([[182, 0], [182, 17], [-68, 17], [-68, 0]], B, 0, { seg: hi ? 16 : 7 })); g.dark.add(GUN, box(56, 95, 0, 240, 8, 19, 1.2), rail(-60, 176, 98));
  if (hi) {
    g.dark.add(BLACK, box(116, 86, 12, 74, 15, 10.4, 0)); g.dark.add(STEEL, cyl(150, 78, 10, 86, 6.6, 0.8), box(94, 90, 16.6, 22, 3, 1.2, 0.3)); g.dark.add(WORN, both([screw(-46, 60, 19.8, 3.2), screw(188, 68, 22.2, 2.6)]), pin(40, 50, 19.8), pin(68, 50, 19.8));
    g.dark.add(GUN, both(side([[96, 58, 3], [162, 58, 3], [159, 32, 3], [100, 32, 3]], 1.4, { x: 20.2, b: 0.6, lo: false })), box(-52, 84, -17, 14, 8, 5, 1.2), box(80, 28, 0, 7, 16, 13, 1.2));
    g.dark.add(BLACK, both(box(0, 57, 20, 66, 3, 0.8, 0)));
  }
  g.dark.add(GUN, turn(hi ? [[352, 0], [352, 13.6], [330, 15.4], [180, 16]] : [[352, 13], [180, 16]], B));
  g.slot = '_barrel';
  if (hi) { const p = []; for (let i = 0; i < 6; i++) for (const [a, r] of [[-16, 13], [0, 13], [16, 13], [21, 9.9], [39, 9.9]]) { const t = (i * 60 + a) * RAD; p.push([r * Math.cos(t), B + r * Math.sin(t)]); } g.dark.add(GUN, cross(p, 350, 744, { b: 0, lo: false, hi: false })); g.dark.add(GUN, cyl(792, 742, 12.6, B, 0, 1.6, { seg: 14 })); }
  else g.dark.add(GUN, cyl(792, 350, 12, B, 0, 0, { seg: 7 }));
  // wide two-chamber muzzle brake
  g.slot = '_muzzle';
  g.dark.add(GUN, side([[792, 71, 3], [862, 71, 4], [862, 93, 4], [792, 93, 3]], 38, { b: 3, holes: [[[806, 74, 2], [820, 74, 2], [824, 90, 2], [810, 90, 2]], [[832, 74, 2], [846, 74, 2], [850, 90, 2], [836, 90, 2]]] }), hi && cyl(858, 792, 7.4, B)); g.dark.add(BLACK, lens(862.3, 4.8, B));
  if (hi) g.dark.add(WORN, both(screw(798, 76, 18.6, 2)));
  g.slot = '_stock';
  // skeleton stock with raised cheek rest and adjustable pad
  g.camo.add(side([[-60, 66, 4], [-284, 70, 5], [-288, 64], [-288, -38, 6], [-262, -42, 8], [-250, -30, 8], [-232, -8, 14], [-150, 16, 20], [-112, 34, 16], [-60, 44, 6]], 30, { b: 3.5, bs: 1, keep: true, holes: [[[-128, 54, 7], [-264, 56, 6], [-264, 12, 7], [-236, 8, 8], [-154, 30, 14], [-130, 40, 7]]] }));
  g.camo.add(cross([[-20, 82, 6], [-15, 77, 2], [15, 77, 2], [20, 82, 6], [16, 101, 9], [5, 107, 4], [-5, 107, 4], [-16, 101, 9]], -262, -138, { b: 4, bs: 2 }));
  g.dark.add(GUN, box(-200, 72, 0, 84, 18, 9, 1), hi && [turn(cylP(21, 14, 7.5, 1), 62, 0, { axis: 'x', f: -200, flat: true }), turn(cylP(20, 14, 6.5, 1), 40, 0, { axis: 'x', f: -276, flat: true }), box(-294, 48, 0, 16, 9, 9, 0), box(-294, -6, 0, 16, 9, 9, 0)]);
  g.dark.add(RUBBER, side([[-299, 84, 4], [-314, 82, 7], [-318, 26], [-316, -44, 8], [-299, -48, 4]], 36, { b: 3, bs: 2 })); g.dark.add(GUN, box(-299, 20, 0, 5, 118, 31, 1));
  if (hi) {
    for (let i = 0; i < 9; i++) g.dark.add(RUBBER, box(-317, 71 - i * 12.6, 0, 3, 4.4, 29, 1));
    g.dark.add(BLACK, both(box(-200, 80.4, 16, 90, 1.4, 2, 0))); g.dark.add(GUN, both(screw(-90, 54, 14.8, 4)));
  }
  g.slot = '_body';
  grip(g, 39); trigger(g, 58, 37, 88);
  // bolt: body, shroud, handle swept down on the right
  if (hi) g.pump.add(STEEL, turn([[-60, 11], [-76, 11]], B)); g.pump.add(GUN, turn(hi ? [[-74, 0], [-74, 14.6], [-76, 15.6], [-98, 13.6], [-106, 10], [-108, 7], [-108, 0]] : [[-74, 0], [-74, 15], [-106, 10], [-108, 0]], B));
  g.pump.add(STEEL, move(turn([[52, 4.8], [12, 4.8]], B, 0, { axis: 'x', f: -44 }), { roll: -34, y: B, f: -44 })); g.pump.add(POLY, move(turn(hi ? [[78, 0], [77, 5], [74, 8.4], [68, 9.8], [58, 9], [50, 6.4], [46, 5.6], [46, 0]] : [[78, 0], [70, 9.4], [46, 5.6], [46, 0]], B, 0, { axis: 'x', f: -44, seg: hi ? 16 : 6 }), { roll: -34, y: B, f: -44 }));
  if (hi) g.pump.add([0.5, 0.02, 0.01], lens(-108.2, 3, B, 0, true)); 
  // box magazine
  g.slot = '_mag';
  g.mag.add(GUN, side([[94, 60], [168, 60], [167, -12, 3], [93, -16, 3]], 25, { b: 1.8 })); g.mag.add(POLY, side([[89, -13, 3], [172, -8, 3], [171, -18, 4], [90, -23, 4]], 31, { b: 2 }));
  if (hi) { g.mag.add(GUN, both([0, 1, 2, 3].map(i => box(131, 1 + i * 6, 12.7, 60, 2.6, 1.6, 0)))); g.mag.add(BRASS, box(128, 63, 2, 62, 11, 11, 4)); }
  g.ext.add(GUN, side([[92, -22], [169, -17], [168, -62, 3], [91, -66, 3]], 26, { b: 1.8 })); g.ext.add(POLY, side([[87, -63, 3], [173, -58, 3], [172, -69, 4], [88, -74, 4]], 32, { b: 2 }));
  g.fast.add(GUN, side([[94, 16], [168, 20], [167, -30, 3], [93, -34, 3]], 25, { b: 1.8, x: 29 })); g.fast.add(POLY, side([[89, -31, 3], [172, -26, 3], [171, -36, 4], [90, -41, 4]], 31, { b: 2, x: 29 })); g.fast.add(TAPE, box(130.5, 1, 14.5, 80, 19, 58, 2));
  // scope: bells, turrets, rings, throw ring. Open from end to end.
  g.slot = '_optic';
  const W = 148;
  g.dark.add(GUN, turn(hi ? [[330, 25.6], [330, 28.8], [329, 29.4], [246, 29.4], [236, 27.4], [204, 17.6], [196, 17], [150, 17], [149, 18.6], [96, 18.6], [95, 17], [34, 17], [21, 20.8], [2, 20.8], [1, 21.8], [-36, 23], [-37.6, 18.4], [220, 15.8], [330, 25.6]] : [[330, 21], [330, 29.4], [246, 29.4], [200, 17], [30, 17], [20, 21.5], [-37.6, 22.6], [-37.6, 18.4], [330, 21]], W, 0, { seg: hi ? 24 : 7 }));
  g.glass.add(lens(300, 26, W), lens(-28, 18, W, 0, true));
  g.dark.add(GUN, ycyl(122, 0, W + 16, W + 41, 13.4, 1.4, { seg: hi ? 16 : 5 }), turn(cylP(38, 16, 13, 1.4), W, 0, { axis: 'x', f: 122, seg: hi ? 14 : 5, flat: hi }), move(xcyl(122, W, 16, 34, 13.6, 1.4, { seg: hi ? 14 : 5 }), { yaw: 180, f: 122, y: W }));
  for (const f of [58, 178]) { g.dark.add(POLY, hi ? turn([[f + 11, 16.8], [f + 11, 21.4], [f - 11, 21.4], [f - 11, 16.8]], W, 0, { seg: 18 }) : null, box(f, 121, 0, 22, 30, 24, 0)); if (hi) g.dark.add(POLY, box(f, 107, 0, 22, 10, 31, 1.4), both(box(f, W, 22.4, 22, 10, 5, 0))); if (hi) g.dark.add(WORN, both(box(f + 5.5, W + 5.4, 22.4, 4.4, 2, 4, 0), box(f - 5.5, W + 5.4, 22.4, 4.4, 2, 4, 0)), f < 100 && screw(f, 107, 15.4, 4)); }
  if (hi) {
    for (let i = 0; i < 12; i++) { const a = i * 30; g.dark.add(WORN, move(box(122, W + 33, 13.6, 2.4, 12, 1.6, 0), { yaw: a, f: 122 })); if (i % 2) g.dark.add(POLY, move(box(12, W + 21, 0, 14, 1.6, 3.4, 0), { roll: a, y: W })); }
    g.dark.add(WHITE, box(122, W + 21, 13.2, 0.8, 4, 0.6, 0), box(122 - 13.3, W + 20, 0, 0.5, 5, 0.9, 0), box(4, W + 21.4, 0, 3, 0.4, 1, 0)); for (let i = -3; i < 4; i++) if (i) g.dark.add(WHITE, move(box(122 - 13.4, W + 19.5, 0, 0.4, 2.6, 0.6, 0), { yaw: i * 16, f: 122 }));
    g.dark.add(POLY, move(box(12, W + 26, 0, 8, 12, 5, 1.4), { roll: 38, y: W })); g.dark.add(RUBBER, turn([[-34, 23.6], [-39, 23.4], [-41, 22], [-41, 18.6]], W, 0, { seg: 24 }));
    g.dark.add(BRASS, turn([[247, 29.6], [243.6, 29.6]], W, 0, { seg: 24 }));
  }
  // bipod folded forward under the barrel
  g.slot = '_grip';
  g.dark.add(GUN, hi && box(438, 37, 0, 34, 12, 40, 2), box(452, 33, 0, 16, 14, 52, 2));
  g.dark.add(GUN, both(move(cyl(576, 452, 6, 34, 21, 0.8, { seg: hi ? 8 : 3 }), { pitch: 2, f: 452, y: 34 }))); g.dark.add(WORN, both(move(cyl(654, 574, 4.2, 34, 21, 0.4, { seg: hi ? 7 : 3 }), { pitch: 2, f: 452, y: 34 }))); g.dark.add(RUBBER, hi && both(cyl(672, 650, 7.4, 41.4, 21, 2, { seg: hi ? 9 : 4 })));
  if (hi) g.dark.add(GUN, both(screw(452, 33, 25.6, 4.4)));
  suppressor(g, 788, 1010, 23.5, B, 5.5); laserBox(g, 410, 62, -36, 1);
  return { right: at(0, 0), left: at(322, 37), muzzle: at(862, B), sight: at(-28, W), stock: at(-319, 18), reticle: { kind: 'scope', size: 0.036 } };
}

function rpg(g) {
  const B = 92, R = 27;
  // launch tube, open at both ends, with a padded sleeve over the middle
  g.camo.add(turn(hi ? [[392, 23.6], [392, 25.6], [390.6, R], [-470, R], [-470, 23.6], [392, 23.6]] : [[392, 23.6], [392, R], [-470, R], [-470, 23.6]], B));
  g.dark.add(GUN, turn(hi ? [[396, 23.8], [396, 30], [394, 32.4], [378, 32.4], [376, 30.4], [372, 28.6], [366, 28.4]] : [[396, 23.8], [396, 32], [372, 32], [370, 27]], B));
  g.dark.add(GUN, turn(hi ? [[-462, 28], [-464, 30.4], [-482, 30.4], [-486, 29], [-520, 33], [-566, 45], [-594, 53.6], [-598, 53], [-598, 50.6], [-566, 41], [-520, 28], [-480, 23.8]] : [[-464, 30], [-486, 29], [-530, 35], [-598, 53], [-598, 50], [-520, 28]], B));
  if (!hi) g.dark.add(BLACK, lens(-500, 28, B, 0, true)); else g.dark.add(BLACK, turn([[380, 0], [380, 23.7]], B), lens(-440, 23.7, B, 0, true));
  // heat guard: two clam shells with grip ribs
  if (hi) {
    const p = [[-30, 27]]; for (let i = 0; i < 8; i++) { const a = -33 - i * 16; p.push([a, 32.4], [a - 11, 32.4], [a - 13, 30]); } p.push([-161, 32.4], [-163, 31], [-166, 27]);
    g.dark.add(POLY, turn(p, B, 0, { seg: 18 })); for (const f of [330, 236, -174, -300, -440]) g.dark.add(GUN, collar(f + 5, f - 5, 29.6, 26.5, B, 0, { seg: 18 }), both(box(f, B - 3, 30.2, 8, 10, 3.6, 0)));
    g.dark.add(YELLOW, turn([[352, 27.3], [346, 27.3]], B)); g.dark.add(WHITE, box(150, B + 6, -26.9, 60, 2.4, 1.6, 0), box(134, B, -27.1, 28, 2.4, 1.6, 0)); g.dark.add(RED, turn([[-424, 27.3], [-430, 27.3]], B));
  } else g.dark.add(POLY, turn([[-30, 27], [-31, 32], [-165, 32], [-166, 27]], B));
  // trigger group, grips, shoulder rest
  g.dark.add(GUN, side([[-34, 70], [92, 70], [92, 52, 4], [80, 42, 6], [-26, 40, 8], [-34, 50, 4]], 28, { b: 2.4 }), box(28, 69, 0, 104, 12, 36, 2)); grip(g, 42); trigger(g, 58, 40, 84);
  if (hi) g.dark.add(WORN, both([screw(-18, 58, 13.8, 3.2), screw(76, 58, 13.8, 3.2), pin(20, 54, 13.8, 5), pin(56, 50, 13.8)])), g.dark.add(GUN, move(box(-30, 80, 0, 12, 20, 9, 1.6), { pitch: 30, f: -30, y: 76 }));
  g.dark.add(GUN, box(196, 63, 0, 42, 12, 32, 2)); g.dark.add(POLY, loft(hi ? [[197, 62, 19, 15], [196, 52, 17, 14], [195, 38, 18.4, 15.4], [194, 27, 16.6, 14.4], [193, 14, 18.4, 15.4], [192, 1, 16.6, 14.4], [190, -16, 17.6, 15], [190, -24, 19, 16.4], [190, -29, 18, 15.4]] : [[197, 62, 18, 15], [190, -29, 18, 15]], 14, 0.85));
  g.dark.add(RUBBER, cross([[-36, 88, 6], [-34, 62, 14], [-16, 50, 10], [16, 50, 10], [34, 62, 14], [36, 88, 6], [27, 88, 2], [24, 70, 12], [0, 62, 10], [-24, 70, 12], [-27, 88, 2]], -262, -176, { b: 2.4 }));
  g.dark.add(POLY, side([[-176, 68], [-262, 68], [-268, 40, 8], [-258, 30, 8], [-240, 50, 14], [-190, 52, 8]], 26, { b: 3, bs: 2 }));
  // the rocket: ogive nose with a fuze, stand-off ring, tapering tail into the tube
  const nose = [[742, 0], [742, 4], [738, 6.4], [716, 7.4], [706, 10], [664, 22], [622, 32.6], [584, 40], [552, 43], [534, 43], [530, 42], [500, 33], [470, 25.6], [448, 22.6], [380, 22.6]];
  g.mag.add(OLIVE, turn(hi ? nose : [[742, 0], [738, 6], [706, 10], [618, 33.6], [552, 43], [534, 43], [470, 25.6], [380, 22.6]], B, 0, hi ? { seg: 24 } : { seg: 8 }));
  if (hi) {
    g.mag.add(STEEL, turn([[743, 0], [743, 4.4], [738, 6.8], [717, 7.8]], B, 0, { seg: 12 }), collar(717, 706, 10.6, 7, B, 0, { seg: 14 })); g.mag.add(YELLOW, turn([[640, 28.3], [628, 31.3]], B, 0, { seg: 24 })); g.mag.add(BLACK, collar(534, 529, 43.6, 41, B, 0, { seg: 24 }), collar(446, 436, 23.6, 22, B, 0, { seg: 18 }));
    for (let i = 0; i < 4; i++) g.mag.add(GUN, move(side([[520, 36], [470, 23], [462, 23], [462, 32, 3], [500, 42, 3]].map(p => [p[0], p[1] + B, p[2]]), 2, { b: 0.5 }), { roll: 45 + i * 90, y: B }));
  }
  // optic on a bracket, left of the tube where the eye is
  const W = 150, X = -52;
  g.dark.add(GUN, side([[24, 128, 3], [96, 128, 3], [84, 84, 6], [40, 84, 6]], 5, { x: -31, b: 1.2, holes: [[[46, 120, 3], [76, 120, 3], [70, 96, 3], [50, 96, 3]]] }), box(60, 129, -42, 74, 6, 28, 1.4));
  const r = (w, h, c) => [[X - w, W - h, c], [X + w, W - h, c], [X + w, W + h, c], [X - w, W + h, c]];
  g.dark.add(POLY, cross(r(20, 19, 6), 22, 112, { b: 2, keep: true, holes: [r(14, 14, 5)] })); g.dark.add(RUBBER, turn(hi ? [[24, 14.6], [24, 18], [7, 17.2], [-4, 19.4], [-10, 20.4], [-11, 19], [-6, 16.8], [6, 14.6], [24, 14.6]] : [[24, 14.6], [24, 18], [-10, 20], [-10, 18], [24, 14.6]], W, X));
  g.glass.add(ext(CROSS, r(14.2, 14.2, 5), 104, 104.01, { b: 0, lo: false }), lens(8, 14.8, W, X, true));
  if (hi) { g.dark.add(GUN, ycyl(70, X, W + 18, W + 27, 8, 1.2), move(xcyl(0, 0, 0, 9, 8, 1.2), { yaw: 180, df: 70, dy: W, dx: X - 19 }), cross([[X - 21, W + 17], [X + 21, W + 17], [X + 21, W + 21, 3], [X - 21, W + 21, 3]], 88, 116, { b: 1.2 })); g.dark.add(WORN, box(70, W + 27.2, X, 9, 0.8, 1.6, 0), move(screw(34, W, 0, 3), { yaw: 180, f: 34, dx: X - 20 }), move(screw(98, W, 0, 3), { yaw: 180, f: 98, dx: X - 20 }), box(58, 134, -28, 18, 6, 4, 1)); }
  // folded iron sight and sling loops
  g.dark.add(GUN, side([[300, 117], [336, 117], [334, 126, 2], [304, 128, 2]], 12, { b: 1.2 }));
  if (hi) g.dark.add(WORN, both(pin(330, 121, 6, 2.6)), band([[352, 62], [350, 52, 3], [334, 52, 3], [332, 62]], 3, 4, { b: 0.6 }), band([[-318, 62], [-320, 52, 3], [-336, 52, 3], [-338, 62]], 3, 4, { b: 0.6 }));
  return { right: at(0, 0), left: at(193, 18), muzzle: at(396, B), sight: at(8, W, X), stock: at(-219, 52), reticle: { kind: 'dot', size: 0.0026 } };
}

function knife(g) {
  // blade: a clip point with flat sides, a hollow swedge and a ground edge. Sections along f: [f, spine y, grind line y, edge y, half thickness]
  const S = hi ? [[60, 15, -5, -14, 2.4], [84, 15.4, -5, -15.4, 2.4], [150, 15.2, -5.4, -17, 2.4], [186, 13.6, -5, -16.6, 2.3], [206, 9.8, -3.4, -14.2, 2.1], [222, 5.2, -1.2, -9.8, 1.6], [234, 0.8, 0, -4.8, 1], [243, -2.4, -2.6, -3, 0.2]] : [[60, 15, -5, -14, 2.4], [150, 15.2, -5.4, -17, 2.4], [206, 9.8, -3.4, -14.2, 2], [243, -2.4, -2.6, -3, 0.2]];
  const face = (a, b, wa, wb) => { // a strip between two lines on the right of the blade
    const o = prim(); for (let i = 0; i < S.length - 1; i++) { const P = (s, k, w) => [w(s), k(s), -s[0]], p = P(S[i], a, wa), q = P(S[i + 1], a, wa), r = P(S[i + 1], b, wb), t = P(S[i], b, wb); const u = q.map((v, j) => v - p[j]), v = t.map((c, j) => c - p[j]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1, sg = n[0] < 0 ? -1 : 1; n = n.map(c => c * sg / l); quad(o, p, q, r, t, n, n, n, n); } return o;
  };
  const top = s => s[1], swe = s => s[1] - Math.min(4.6, (s[1] - s[2]) * 0.4), mid = s => s[2], low = s => s[3] + Math.min(2.6, (s[2] - s[3]) * 0.3), edge = s => s[3], W = s => s[4];
  const clip = s => s[0] >= 150 ? 0.35 * s[4] : s[4] * 0.86, thin = s => s[4] * 0.3, BLADE = [0.115, 0.118, 0.124];
  g.dark.add([0.2, 0.203, 0.21], both(face(top, swe, clip, W))); g.dark.add(BLADE, both(face(swe, mid, W, W))); g.dark.add([0.26, 0.263, 0.27], both(face(mid, low, W, thin))); g.dark.add([0.62, 0.62, 0.63], both(face(low, edge, thin, () => 0.05)));
  const sp = prim(), up = [0, 1, 0]; for (let i = 0; i < S.length - 1; i++) { const a = S[i], b = S[i + 1], x = clip(a), y = clip(b); quad(sp, [-x, a[1], -a[0]], [x, a[1], -a[0]], [y, b[1], -b[0]], [-y, b[1], -b[0]], up, up, up, up); } g.dark.add(BLADE, sp);
  if (hi) {
    for (let i = 0; i < 9; i++) g.dark.add(BLADE, side([[84 + i * 7, 14.8], [90 + i * 7, 14.8], [89 + i * 7, 18.4], [86.4 + i * 7, 18.8]], 3.6, { b: 0.5 })); // saw back
    g.dark.add(BLACK, both(side(pill(112, 4.4, 74, 4), 0.3, { x: 2.35, b: 0 })), both(xcyl(72, 5, 2.2, 2.6, 2.6, 0, { seg: 12 })));
  }
  // guard, handle core with its cord wrap, pommel with a lanyard hole
  g.dark.add(GUN, side([[62, 26, 5], [66, 24, 2], [67, -22, 2], [70, -34, 4], [62, -34, 4], [57, -20, 4], [56, 20, 4]], 17, { b: 2.4 }));
  g.dark.add(POLY, loft(hi ? [[58, 0, 15, 9.6, 90], [40, 0, 14, 10, 90], [0, 0, 15.4, 11, 90], [-44, 0, 14.4, 10.2, 90], [-58, 0, 15.6, 11, 90]] : [[58, 0, 14, 9, 90], [0, 0, 15, 10, 90], [-58, 0, 15, 10, 90]], 16, 0.8));
  const cord = (f, r) => loft(hi ? [[f + 3.3, 0, r - 1.4, r * 0.7 - 1.4, 90], [f + 2, 0, r + 0.5, r * 0.7 + 0.5, 90], [f, 0, r + 1.2, r * 0.7 + 1.2, 90], [f - 2, 0, r + 0.5, r * 0.7 + 0.5, 90], [f - 3.3, 0, r - 1.4, r * 0.7 - 1.4, 90]] : [[f + 48, 0, r, r * 0.7, 90], [f, 0, r + 1, r * 0.72, 90], [f - 48, 0, r, r * 0.7, 90]], 16, 0.82, !hi);
  if (hi) for (let i = 0; i < 15; i++) { const f = 48 - i * 6.6; g.camo.add(move(cord(f, 15.2 + Math.sin((f + 50) / 100 * Math.PI) * 1.2), { pitch: i % 2 ? 7 : -7, f, y: 0 })); } else g.camo.add(cord(0, 15.6));
  if (hi) g.dark.add(TAN, both(band(Array.from({ length: 9 }, (_, i) => [46 - i * 11.4, i % 2 ? 4.5 : -4.5]), 2.6, 2.4, { x: 12.2, b: 0.6 })));
  g.dark.add(GUN, side([[-54, 17, 3], [-54, -17, 3], [-70, -15, 6], [-76, 0, 5], [-70, 15, 6]], 21, { b: 3, bs: 2, holes: [hole(-65, 0, 3.6)] }));
  return { right: at(0, 0), left: null, muzzle: at(243, -2.4), sight: at(-76, 40), stock: at(-76, 0), reticle: null };
}

const BUILD = [smg, shotgun, sniper, ar, rpg, knife], cache = new Map();
const grow = m => { m.computeBoundingSphere(); m.computeBoundingBox(); return m; };
// the bare gun: { _body: { camo, dark... }, _optic... } and its measurements
function pieces(id, detail) {
  const key = id * 2 + detail; if (cache.has(key)) return cache.get(key);
  hi = !!detail; seed = 7 + id * 101; const g = bench(id), info = BUILD[id](g), out = {};
  for (const n in g.out) out[n] = Object.fromEntries(Object.entries(g.out[n]).map(([k, list]) => [k, join(list)]));
  const m = { out, info }; cache.set(key, m); return m;
}
// one attachment on one gun, made the first time somebody wants it: { camo, dark, glass, mag, pump, info }
// kind: its shape when that depends on the parts beside it (variant in gunparts.js)
export function gunPiece(id, detail, name, kind = '') {
  const base = pieces(id, detail); if (base.out[name] && !kind) return base.out[name];
  const key = `${id} ${detail} ${name} ${kind}`; if (cache.has(key)) return cache.get(key);
  hi = !!detail; seed = 7 + id * 101; for (const c of name) seed += c.charCodeAt(0) * 13; const g = bench(id); g.slot = name;
  const info = buildPart(g, id, name, kind) || {}, m = Object.fromEntries(Object.entries(g.out[name] || {}).map(([k, list]) => [k, join(list)]));
  m.info = info; cache.set(key, m); return m;
}
const FIXED = { ext: 1, fast: 1, sup: 1, laser: 1 }; // made with the gun itself, so their measurements are in gunparts.js
// which pieces make up a gun with these attachments, and what they change:
//   { list: [{ name, kind, dz: how far it's moved, in metres }], info: the gun's measurements }
export function gunPlan(id, detail, att = []) {
  detail = detail ? 1 : 0; if (!BUILD[id]) id = 3;
  const base = pieces(id, detail), off = new Set(att.flatMap(a => hides(id, a))), list = [], info = { ...base.info, hold: null, relief: null, beam: null, scope: null }, D = moves(id, att), dz = -D * MM;
  const put = name => { const kind = variant(id, name, att), k = FIXED[name] ? buildPart(null, id, name, kind) : {}, p = gunPiece(id, detail, name, kind), i = { ...k, ...p.info }, d = i.front ? dz : 0; list.push({ name, kind, dz: d, p });
    for (const q in i) if (q !== 'front') info[q] = i[q]?.isVector3 ? i[q].clone().add(new THREE.Vector3(0, 0, d)) : i[q]; };
  for (const n in base.out) if (n[0] === '_' && !off.has(n)) list.push({ name: n, kind: '', dz: n === '_muzzle' || n === '_front' ? dz : 0, p: base.out[n] });
  info.muzzle = info.muzzle.clone(); info.muzzle.z += dz; for (const a of att) put(a);
  return { list, info };
}
// a gun with these attachments, merged into as few meshes as a bare one. Yours to keep: dispose() it when you're done
export function gunBuild(id, detail = 0, att = []) {
  if (!att.length) return { ...gunModel(id, detail), hold: null, relief: null, beam: null, scope: null, dispose() {} };
  const { list, info } = gunPlan(id, detail, att), m = {};
  for (const k of KINDS) { const q = list.filter(e => e.p[k]).map(e => (e.dz ? e.p[k].clone().translate(0, 0, e.dz) : e.p[k])); m[k] = q.length ? grow(q.length > 1 ? mergeGeometries(q) : q[0].clone()) : null; }
  return { ...m, ...info, dispose() { for (const k of KINDS) m[k]?.dispose(); } };
}
export function gunModel(id, detail = 0, suppressed = false) {
  detail = detail ? 1 : 0; if (!BUILD[id]) id = 3;
  const b = pieces(id, detail);
  // The relay distinguishes suppression from subsonic ammo, but doesn't
  // identify the muzzle variant. Share one standard build per gun and LOD.
  if (suppressed && id < 4) {
    if (!b.suppressed) {
      const { dispose, ...model } = gunBuild(id, detail, ['sup']);
      b.suppressed = model;
    }
    return b.suppressed;
  }
  if (b.model) return b.model;
  const all = Object.keys(b.out).filter(n => n[0] === '_'), m = {};
  for (const k of KINDS) { const q = all.map(n => b.out[n][k]).filter(Boolean); m[k] = q.length ? grow(q.length > 1 ? mergeGeometries(q) : q[0]) : null; }
  return (b.model = { ...m, ...b.info });
}
