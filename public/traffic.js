// The city's parked vehicles: a transit bus and the cars. Each body is one smooth shell with real wheel arches, its paint
// (panel seams, doors, lamps, number plates, road dirt) drawn onto a sheet laid out in metres. Forward is +x, the ground is
// y 0. They fit inside the boxes players collide with, and mergeWorld() folds them into the map. All markings are our own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chrome, glass, iron, rubber } from './dress.js';
import { plain } from './surfaces.js';

export const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// a smooth line through [x, y] points
const curve = pts => x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i], m = (j, k) => (pts[k][1] - pts[j][1]) / (pts[k][0] - pts[j][0]), t = (x - a) / (b - a), d = b - a, s0 = i > 1 ? m(i - 2, i) : m(i - 1, i), s1 = i < pts.length - 1 ? m(i - 1, i + 1) : m(i - 1, i); return p * (1 + 2 * t) * (1 - t) ** 2 + s0 * d * t * (1 - t) ** 2 + q * t * t * (3 - 2 * t) + s1 * d * t * t * (t - 1); } return pts.at(-1)[1]; };
// rows of points (each [x, y, z]) joined into a skin
function skin(rows) {
  const P = rows.flat(2), n = rows[0].length, I = [];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// a body: its outline half across at each x, from the sill to the middle of the roof, mirrored, and closed at both ends
export function shell(xs, half) {
  const rows = xs.map(([x, k]) => { const o = half(x, k), h = [[k, 0], [...o[0]], ...o]; return [...h.map(([y, z]) => [x, y, z]), ...h.slice(0, -1).reverse().map(([y, z]) => [x, y, -z])]; });
  const shut = (r, x) => { const y = (Math.min(...r.map(p => p[1])) + Math.max(...r.map(p => p[1]))) / 2; return [0.5, 0].map(k => r.map(p => [x, y + (p[1] - y) * k, p[2] * k])); };
  return skin([...shut(rows[0], xs[0][0]).reverse(), ...rows, ...shut(rows.at(-1), xs.at(-1)[0])]);
}
// where the arches are: extra outline points round each wheel, [x, height of the sill]
function stations(x0, x1, step, wheels, r, cy, sill) {
  const out = [], end = 0.24; const plainAt = x => out.push([x, sill(x)]);
  for (let i = 0; i <= 4; i++) plainAt(x0 + end * (1 - Math.cos(i / 4 * Math.PI / 2))); for (let i = 0; i <= 4; i++) plainAt(x1 - end * (1 - Math.sin(i / 4 * Math.PI / 2)));
  for (let x = x0 + end + step; x < x1 - end; x += step) if (!wheels.some(w => Math.abs(x - w) < r + 0.02)) plainAt(x);
  for (const w of wheels) { plainAt(w - r - 0.001); plainAt(w + r + 0.001); for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10); out.push([w + Math.cos(a) * r, Math.max(sill(w), cy + Math.sin(a) * r)]); } }
  return out.sort((a, b) => a[0] - b[0]);
}
// lay the sheet on: `pick(x, y, z, way)` gives the sheet position in 0..1 for a point on a side facing `way` (+-1 x, +-2 z, 3 up)
export function sheetUV(geo, pick) {
  const g = geo.toNonIndexed(), p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c).normalize();
    const way = Math.abs(b.x) > 0.62 ? Math.sign(b.x) : b.y > 0.6 ? 3 : 2 * (Math.sign(b.z) || 1);
    for (let k = i; k < i + 3; k++) { const [u, v] = pick(p.getX(k), p.getY(k), p.getZ(k), way); uv[k * 2] = u; uv[k * 2 + 1] = 1 - v; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
// two pictures at once: the colour, and how rough it is (0 wet glass .. 1 dust)
export function sheet(w, h, draw) {
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, C = mk(), G = mk(), c = C.getContext('2d'), g = G.getContext('2d');
  const rough = v => `rgb(0,${Math.round(v * 255)},0)`; g.fillStyle = rough(0.4); g.fillRect(0, 0, w, h);
  // one shape on both
  const both = (col, r, path) => { c.fillStyle = col; c.beginPath(); path(c); c.fill(); if (r != null) { g.fillStyle = rough(r); g.beginPath(); path(g); g.fill(); } }, box = (col, r, x, y, bw, bh, rad = 0) => both(col, r, q => (rad ? q.roundRect(x, y, bw, bh, rad) : q.rect(x, y, bw, bh)));
  draw({ c, g, both, box, rough }); const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return new THREE.MeshStandardMaterial({ map: tex(C, true), roughnessMap: tex(G, false), roughness: 1, metalness: 0.12, envMapIntensity: 1.15 });
}
// a day's weather over a panel: road dirt from the sill up, streaks down, chips and dull patches
export function weather({ c, g, rough }, r, x, y, w, h, k = 1) {
  const d = c.createLinearGradient(0, y + h, 0, y + h * 0.45); d.addColorStop(0, `rgba(74,64,50,${0.72 * k})`); d.addColorStop(0.35, `rgba(82,72,58,${0.32 * k})`); d.addColorStop(1, 'rgba(90,80,66,0)'); c.fillStyle = d; c.fillRect(x, y, w, h);
  g.globalAlpha = 0.5; const q = g.createLinearGradient(0, y + h, 0, y + h * 0.5); q.addColorStop(0, rough(0.95)); q.addColorStop(1, 'rgba(0,240,0,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); g.globalAlpha = 1;
  for (let i = 0; i < w * h / 900 * k; i++) { const a = x + r() * w, b = y + h * (1 - r() ** 1.8), s = 1 + r() * 3; c.fillStyle = r() < 0.7 ? `rgba(66,57,44,${r() * 0.35})` : `rgba(225,220,208,${r() * 0.16})`; c.beginPath(); c.arc(a, b, s * (r() < 0.1 ? 2.4 : 1), 0, 7); c.fill(); }
  for (let i = 0; i < w / 14 * k; i++) { const a = x + r() * w, b = y + r() * h * 0.7, L = h * (0.06 + r() * 0.3), s = c.createLinearGradient(0, b, 0, b + L); s.addColorStop(0, `rgba(48,42,34,${0.05 + r() * 0.16})`); s.addColorStop(1, 'rgba(48,42,34,0)'); c.fillStyle = s; c.fillRect(a, b, 1 + r() * 4, L); }
}
export const seam = (c, pts, dark = 0.7, w = 2.4) => { for (const [o, s] of [[1.6, 'rgba(255,255,255,.2)'], [0, `rgba(8,9,10,${dark})`]]) { c.strokeStyle = s; c.lineWidth = o ? 1.4 : w; c.lineJoin = 'round'; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x + o, y + o) : c.moveTo(x + o, y + o))); c.stroke(); } };

// ---------- wheels ----------
// a tyre and rim facing +z, radius R, w wide, its outer face at z 0. Heavy ones have the bus's deep steel dish and bolts
const WHEELS = {};
function wheel(R, w, heavy) {
  const key = [R, w, heavy].join(); if (WHEELS[key]) return WHEELS[key]; const V = (a, b) => new THREE.Vector2(a, b), rim = R * (heavy ? 0.6 : 0.66), turn = (pts, seg = heavy ? 24 : 20) => { const g = new THREE.LatheGeometry(pts.map(p => V(...p)), seg); g.rotateX(Math.PI / 2); return g.toNonIndexed(); };
  const tyre = [turn([[rim, -0.02], [rim + 0.01, 0], [R * 0.86, 0], [R * 0.955, -0.022], [R, -0.06], [R, -w + 0.05], [R * 0.93, -w], [rim, -w]].reverse())];
  if (heavy) for (let i = 0; i < 24; i++) { const b = new THREE.BoxGeometry(0.03, 0.03, w * 0.8).toNonIndexed(); b.translate(0, R - 0.008, -w / 2); b.rotateZ(i / 24 * Math.PI * 2); tyre.push(b); } // tread
  const metal = [], dark = []; if (heavy) {
    metal.push(turn([[0.001, -0.02], [R * 0.17, -0.02], [R * 0.2, -0.05], [R * 0.2, -0.1], [R * 0.42, -0.12], [R * 0.52, -0.05], [rim, -0.004], [rim, -0.03]].reverse()));
    for (let i = 0; i < 10; i++) { const b = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6).toNonIndexed(); b.rotateX(Math.PI / 2); b.translate(R * 0.31, 0, -0.095); b.rotateZ(i / 10 * Math.PI * 2); metal.push(b); }
    for (let i = 0; i < 8; i++) { const b = new THREE.CylinderGeometry(0.03, 0.03, 0.012, 10).toNonIndexed(); b.rotateX(Math.PI / 2); b.translate(R * 0.46, 0, -0.082); b.rotateZ((i + 0.5) / 8 * Math.PI * 2); dark.push(b); }
  } else {
    metal.push(turn([[rim - 0.022, -0.05], [rim - 0.014, 0.004], [rim, 0.004], [rim, -0.03]].reverse()), turn([[0.001, -0.004], [0.045, -0.006], [0.055, -0.03]].reverse(), 14)); dark.push(turn([[0.001, -0.07], [rim, -0.07]].reverse()));
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const b = new THREE.BoxGeometry(0.026, rim - 0.04, 0.022).toNonIndexed(); b.translate(0, (rim + 0.02) / 2, 0); b.rotateZ(s * 0.11); b.rotateX(-0.03); b.translate(0, 0, -0.018); b.rotateZ(i / 5 * Math.PI * 2); metal.push(b); }
  }
  return (WHEELS[key] = { tyre: mergeGeometries(tyre), metal: mergeGeometries(metal), dark: mergeGeometries(dark) });
}
const alloy = () => plain('tr_alloy', { color: 0x868a8d, metalness: 0.75, roughness: 0.42 }), tyreM = () => plain('tr_tyre', { color: 0x1b1a19, roughness: 0.96 }), black = () => plain('tr_black', { color: 0x08090a, roughness: 1 });

// a group being put together: meshes by material
function build() {
  const g = new THREE.Group(); const add = (geo, m, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(rx, ry, rz); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
  return { g, add, box: (m, w, h, d, x, y, z, ry, rx, rz) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, ry, rx, rz),
    rod: (m, a, b, r) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), q = add(new THREE.CylinderGeometry(r, r, d.length(), 6), m, ...A.clone().addScaledVector(d, 0.5).toArray()); q.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return q; },
    wheels: (xs, R, w, out, heavy) => { const k = wheel(R, w, heavy); for (const x of xs) for (const s of [-1, 1]) for (const [n, m] of [['tyre', tyreM()], ['metal', alloy()], ['dark', black()]]) add(k[n], m, x, R, s * out, s < 0 ? Math.PI : 0).castShadow = n === 'tyre'; } };
}

// ---------- the car: a four-door saloon ----------
const LAMPS = [-1.27, 1.27], TOP = curve([[-2.08, 0.74], [-2.0, 0.9], [-1.75, 0.965], [-1.3, 0.985], [0.7, 0.985], [1.1, 0.955], [1.6, 0.87], [1.9, 0.78], [2.02, 0.68], [2.08, 0.55]]), WIDE = curve([[-2.08, 0.7], [-1.98, 0.8], [-1.7, 0.875], [-1.1, 0.915], [0.4, 0.915], [1.3, 0.89], [1.75, 0.835], [1.98, 0.73], [2.08, 0.6]]);
let carG = null; const PAINT = {};
const SX = x => (x + 2.1) / 4.2 * 1024;
function carPaint(tint) {
  if (PAINT[tint]) return PAINT[tint]; const css = '#' + new THREE.Color(tint).getHexString(), r = dice(tint % 9973 + 7);
  return (PAINT[tint] = sheet(1024, 1024, p => {
    const { c, box, both } = p; box(css, 0.3, 0, 0, 1024, 1024); const Y = y => (1.05 - y) / 1.05 * 256;
    // the sides (rows 0 and 1: left and right are the same car)
    for (const o of [0]) {
      box('rgba(0,0,0,.28)', null, 0, o + Y(0.4), 1024, 5); box('rgba(255,255,255,.12)', null, 0, o + Y(0.735), 1024, 3); box('rgba(0,0,0,.2)', null, 0, o + Y(0.72), 1024, 6); // sill and crease
      const D = (a, b, back) => { seam(c, [[SX(a), Y(0.95)], [SX(a), Y(0.36)], [SX(back ?? b), Y(0.36)], ...(back ? [[SX(back), Y(0.45)], [SX(b), Y(0.72)]] : []), [SX(b), Y(0.95)]]); };
      D(-0.22, 0.86); D(-0.22, -1.2, -0.84); for (const h of [-0.1, -1.0]) { box('rgba(0,0,0,.55)', 0.6, SX(h) - 2, Y(0.83), 46, 11, 5); box(css, 0.2, SX(h), Y(0.835), 42, 6, 3); box('rgba(255,255,255,.4)', 0.2, SX(h) + 2, Y(0.832), 38, 2); }
      seam(c, [[SX(1.92), Y(0.62)], [SX(1.72), Y(0.62)], [SX(1.68), Y(0.4)]]); seam(c, [[SX(-1.72), Y(0.4)], [SX(-1.76), Y(0.8)]]); box('#b4611a', 0.2, SX(1.0), Y(0.72), 13, 6, 2); // bumper joints, side repeater
      both('rgba(8,8,9,.8)', 0.6, q => q.arc(SX(-1.45), Y(0.83), 14, 0, 7)); both(css, 0.3, q => q.arc(SX(-1.45), Y(0.83), 12, 0, 7)); // fuel flap
      box('#17181a', 0.85, 0, Y(0.31), 1024, 40);
    }
    weather(p, r, 0, 0, 1024, 250, 1.7); for (let i = 0; i < 9; i++) { c.strokeStyle = `rgba(215,212,204,${0.12 + r() * 0.25})`; c.lineWidth = 1 + r(); const a = r() * 1000, b = 60 + r() * 130; c.beginPath(); c.moveTo(a, b); c.lineTo(a + 20 + r() * 60, b + r() * 8 - 4); c.stroke(); }
    // front (left half of row 2) and back (right half): 1.9 m by 1.05 m on 512 by 256
    const E = (cx, z) => cx + z / 1.9 * 512, yy = y => 256 + Y(y);
    { const X = z => E(256, z); box('#101113', 0.55, X(-0.42), yy(0.7), X(0.42) - X(-0.42), 34, 6); for (let i = 0; i < 5; i++) box('#6d7174', 0.3, X(-0.4), yy(0.69) + i * 6.4, X(0.4) - X(-0.4), 2); box('#9a9da0', 0.25, X(-0.43), yy(0.71), X(0.43) - X(-0.43), 4); both('#a9acae', 0.2, q => q.ellipse(256, yy(0.635), 11, 8, 0, 0, 7));
      for (const s of [-1, 1]) { const a = Math.min(X(s * 0.45), X(s * 0.8)), w = X(0.35) - X(0); box('#0b0c0d', 0.3, a - 3, yy(0.715), w + 6, 40, 9); const l = c.createLinearGradient(0, yy(0.71), 0, yy(0.56)); l.addColorStop(0, '#dfe5e8'); l.addColorStop(0.5, '#7f898f'); l.addColorStop(1, '#c4ccd0'); box(l, 0.06, a, yy(0.705), w, 34, 7); for (const k of [0.3, 0.7]) { both('#3a4146', 0.08, q => q.arc(a + w * k, yy(0.635), 13, 0, 7)); both('#e9eef0', 0.05, q => q.arc(a + w * k, yy(0.635), 9, 0, 7)); both('#7c868c', 0.05, q => q.arc(a + w * k, yy(0.632), 4.5, 0, 7)); } box('#c07a28', 0.1, s > 0 ? a + w - 9 : a, yy(0.69), 9, 26, 4); }
      box('#141517', 0.8, X(-0.72), yy(0.475), X(0.72) - X(-0.72), 30, 8); for (let i = 0; i < 26; i++) box('#292b2d', 0.7, X(-0.42) + i * 8.8, yy(0.465), 2, 24); box('rgba(0,0,0,.45)', null, 0, yy(0.51), 512, 3); for (const s of [-1, 1]) both('#cfd6da', 0.1, q => q.arc(X(s * 0.58), yy(0.415), 9, 0, 7)); }
    { const X = z => E(768, z); for (const s of [-1, 1]) { const a = Math.min(X(s * 0.4), X(s * 0.82)), w = X(0.42) - X(0); box('#0c0c0d', 0.3, a - 2, yy(0.86), w + 4, 34, 6); const l = c.createLinearGradient(0, yy(0.86), 0, yy(0.72)); l.addColorStop(0, '#8c1712'); l.addColorStop(0.5, '#4f0b09'); l.addColorStop(1, '#9d1d16'); box(l, 0.08, a, yy(0.855), w, 31, 5); box('#b9b4ac', 0.1, s > 0 ? a + 4 : a + w - 30, yy(0.785), 26, 9, 2); for (let i = 1; i < 9; i++) box('rgba(0,0,0,.22)', null, a + w * i / 9, yy(0.855), 1.4, 31); }
      seam(c, [[X(-0.72), yy(0.9)], [X(-0.68), yy(0.6)], [X(0.68), yy(0.6)], [X(0.72), yy(0.9)]]); box('#1a1b1d', 0.8, X(-0.7), yy(0.42), X(1.4) - X(0), 34, 6); box('#9a9da0', 0.25, X(-0.2), yy(0.72), X(0.4) - X(0), 5); }
    for (const [cx, y] of [[256, 0.47], [768, 0.57]]) { box('#0d0d0e', 0.6, E(cx, -0.27), yy(y), 146, 34, 3); box('#d9d7cc', 0.35, E(cx, -0.26), yy(y) + 2, 140, 30, 3); c.fillStyle = '#23272b'; c.font = '700 25px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`SB${10 + tint % 87} ${'KRTMP'[tint % 5]}${'WXYV'[tint % 4]}${100 + tint % 811}`, E(cx, 0) - 1, yy(y) + 18, 128); }
    weather(p, r, 0, 256, 1024, 250, 1.4);
    // from above (row 3): x along, z across
    const T = z => 640 + z / 1.9 * 256; for (const s of [-1, 1]) { seam(c, [[SX(0.98), T(s * 0.74)], [SX(1.9), T(s * 0.62)]]); seam(c, [[SX(1.1), T(s * 0.3)], [SX(1.85), T(s * 0.22)]], 0.16, 5); seam(c, [[SX(-1.62), T(s * 0.72)], [SX(-1.98), T(s * 0.7)]]); } box('#111214', 0.8, SX(0.86), T(-0.74), 22, T(0.74) - T(-0.74), 4);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${r() < 0.6 ? '88,78,62' : '222,218,208'},${r() * 0.2})`; c.beginPath(); c.arc(r() * 1024, 512 + r() * 256, 1 + r() * 3.4, 0, 7); c.fill(); }
    // plain paint for the pillars, dusty, on the last row
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(84,74,60,${r() * 0.2})`; c.fillRect(r() * 1024, 772 + r() * 250, 2, 2); }
  }));
}
function carGeo() {
  if (carG) return carG;
  const xs = stations(-2.08, 2.08, 0.3, LAMPS, 0.385, 0.32, x => 0.25 + Math.max(0, Math.abs(x) - 1.75) * 0.18);
  const body = shell(xs, (x, lo) => {
    const t = TOP(x), w = WIDE(x), s = Math.max(lo + 0.02, t - 0.1), out = [], arch = lo > 0.3 && Math.abs(Math.abs(x) - 1.27) < 0.39 ? 0.018 : 0;
    for (let i = 0; i <= 4; i++) { const y = lo + (s - lo) * i / 4; out.push([y, w * (0.965 + 0.035 * Math.sin(clamp((y - 0.2) / 0.55, 0, 1) * Math.PI / 2) - 0.02 * clamp((y - 0.74) * 6, 0, 1)) + arch * (1 - i / 4) ** 2]); }
    const e = out.at(-1)[1]; for (let i = 1; i <= 3; i++) { const a = i / 3 * Math.PI / 2; out.push([s + (t - 0.025 - s) * Math.sin(a), e - 0.09 * (1 - Math.cos(a))]); } for (const k of [0.5, 0]) out.push([t - 0.025 * k * k, (e - 0.09) * k]); return out;
  });
  const flat = (x, y, z, way) => (way === 1 ? [(256 - z / 1.9 * 512) / 1024, (256 + (1.05 - y) / 1.05 * 256) / 1024] : way === -1 ? [(768 + z / 1.9 * 512) / 1024, (256 + (1.05 - y) / 1.05 * 256) / 1024] : way === 3 ? [SX(x) / 1024, (640 + z / 1.9 * 256) / 1024] : [SX(x) / 1024, Math.min(254, (1.05 - y) / 1.05 * 256) / 1024]);
  // the cabin: rings from the waist to the roof. Columns are grouped so the pillars can be cut from the same shape
  const mix = (a, b, k) => a + (b - a) * k, ring = (k, o = 0) => {
    const xf = mix(1.12, 0.3, k) + o, xb = mix(-1.72, -0.98, k) - o, hz = mix(0.815, 0.6, k) + o + Math.sin(k * Math.PI) * 0.02, r = 0.2, y = mix(0.93, 1.475, k), H = []; const bow = z => 0.07 * (1 - (z / hz) ** 2);
    for (const q of [0, 0.35, 0.7]) H.push([xf + bow(q * hz) - 0.0, y, q * (hz - r)]); for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; H.push([xf + bow(hz - r) * Math.cos(a) - r + r * Math.cos(a), y, hz - r + r * Math.sin(a)]); }
    const a = xf - r, b = xb + r; for (const q of [0.04, 0.45, 0.53, 0.93]) H.push([mix(a, b, q), y, hz]); for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2; H.push([b - r * Math.sin(t), y, hz - r + r * Math.cos(t)]); } for (const q of [0.7, 0.35, 0]) H.push([xb - bow(q * hz) * 0.5, y, q * (hz - r)]); return H;
  }, ks = [0, 0.4, 0.8, 1], mirror = g => { const m = g.clone(); m.scale(1, 1, -1); const i = m.index.array; for (let n = 0; n < i.length; n += 3) [i[n], i[n + 1]] = [i[n + 1], i[n]]; m.computeVertexNormals(); return m; }, strip = (from, to, o, lo = 0, hi = 1) => skin(ks.filter(k => k >= lo && k <= hi).map(k => ring(k, o).slice(from, to + 1)));
  const twice = gs => mergeGeometries(gs.flatMap(g => [g, mirror(g)])), glassG = twice([strip(0, 21, 0)]);
  const paint = [strip(3, 9, 0.012), strip(10, 11, 0.012), strip(12, 18, 0.012), strip(0, 21, 0.014, 0.8, 1)];
  const top = [1, 0.9, 0.6, 0.3, 0].map((k, i) => ring(1, 0.014).map(([x, y, z]) => [-0.34 + (x + 0.34) * k, y + [0, 0.028, 0.05, 0.058, 0.06][i], z * k])); paint.push(skin(top));
  const pillars = twice(paint); return (carG = { body: sheetUV(body, flat), glass: glassG, pillars: sheetUV(pillars, (x, y, z, way) => (way === 3 && y > 1.45 ? [SX(x) / 1024, (900 + z * 100) / 1024] : [SX(x) / 1024, (780 + (1.6 - y) * 130) / 1024])) });
}
let clearG = null;
export function parkedCar(tint) {
  const { g, add, box, rod, wheels } = build(), G = carGeo(), m = carPaint(tint), trim = plain('tr_trim', { color: 0x141517, roughness: 0.7 });
  add(G.body, m); add(G.pillars, m).castShadow = false; add(G.glass, clearG ||= plain('tr_glass', { color: 0x12181c, roughness: 0.06, metalness: 0.35 }));
  box(black(), 3.7, 0.42, 1.2, 0, 0.5, 0); box(black(), 1.5, 0.16, 1.55, 0, 0.27, 0); wheels(LAMPS, 0.32, 0.2, 0.9, false);
  for (const s of [-1, 1]) { const q = add(new THREE.SphereGeometry(0.1, 8, 6), m, 0.74, 1.02, s * 0.9); q.scale.set(0.6, 0.62, 0.55); box(trim, 0.08, 0.03, 0.12, 0.76, 0.98, s * 0.83); box(chrome(), 0.006, 0.09, 0.075, 0.685, 1.02, s * 0.9); rod(trim, [1.13, 0.965, s * 0.12 - 0.3], [0.82, 1.17, s * 0.12 + 0.12], 0.008); }
  rod(trim, [-0.85, 1.52, 0], [-1.05, 1.6, 0], 0.006); box(iron(), 0.12, 0.05, 0.05, -2.05, 0.3, 0.5); return g;
}

// ---------- the bus: a low-floor city bus, 8.9 m long, doors on its right (+z) ----------
const BL = 4.45, BW = 1.165, AX = [-2.75, 2.75], PX = 220; // sheet pixels a metre
let busG = null, busM = null;
const bu = x => (x + BL) * PX + 40, bv = y => (2.8 - y) * PX;
function busSides() {
  return sheet(2048, 1312, p => {
    const { c, box, both } = p, r = dice(4417), white = '#a5a399', green = '#28514d', deep = '#1c3b39';
    for (const [o, right] of [[0, false], [656, true]]) { // the left side, then the right. x runs front to the right on both; `right` is mirrored in the uv
      const Y = y => o + bv(y); c.save(); c.beginPath(); c.rect(0, o, 2048, 640); c.clip(); p.g.save(); p.g.beginPath(); p.g.rect(0, o, 2048, 640); p.g.clip();
      box(white, 0.42, 0, o, 2048, 640); both(green, 0.4, q => { q.moveTo(0, Y(0.98)); q.lineTo(bu(-1.6), Y(0.98)); q.bezierCurveTo(bu(-0.6), Y(0.98), bu(-0.2), Y(0.72), bu(1), Y(0.72)); q.lineTo(2048, Y(0.72)); q.lineTo(2048, Y(0)); q.lineTo(0, Y(0)); }); both('#b98a2e', 0.4, q => { q.moveTo(0, Y(1.03)); q.lineTo(bu(-1.6), Y(1.03)); q.bezierCurveTo(bu(-0.6), Y(1.03), bu(-0.2), Y(0.77), bu(1), Y(0.77)); q.lineTo(2048, Y(0.77)); q.lineTo(2048, Y(0.72)); q.lineTo(bu(1), Y(0.72)); q.bezierCurveTo(bu(-0.2), Y(0.72), bu(-0.6), Y(0.98), bu(-1.6), Y(0.98)); q.lineTo(0, Y(0.98)); }); box(deep, 0.6, 0, Y(0.42), 2048, 60);
      // the window band: black glass edge to edge, a pane at a time, with seats, poles and daylight from the far side in it
      box('#0c0e10', 0.35, bu(-4.2), Y(2.3), bu(4.32) - bu(-4.2), Y(1.12) - Y(2.3), 14); const doors = right ? [[3.15, 4.2], [-0.62, 0.62]] : [], isDoor = x => doors.some(([a, b]) => x > a - 0.05 && x < b + 0.05);
      const panes = right ? [[-4.1, -2.95], [-2.88, -1.8], [-1.73, -0.72], [0.72, 1.86], [1.93, 3.05]] : [[-4.1, -2.9], [-2.83, -1.55], [-1.48, -0.2], [-0.13, 1.15], [1.22, 2.5], [2.57, 3.3], [3.37, 4.24]];
      panes.forEach(([a, b], i) => { const x = bu(a), w = bu(b) - x, y = Y(2.24), h = Y(1.17) - y, l = c.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, '#39444b'); l.addColorStop(0.45, '#20282d'); l.addColorStop(1, '#0d1114'); box(l, 0.07, x, y, w, h, 9); c.save(); c.beginPath(); c.roundRect(x, y, w, h, 9); c.clip();
        c.fillStyle = 'rgba(150,170,180,.2)'; c.fillRect(x + w * 0.08, y + h * 0.16, w * 0.84, h * 0.36); c.fillStyle = 'rgba(8,11,13,.8)'; c.fillRect(x + w * 0.47, y, 7, h * 0.6); // the windows opposite
        for (let k = 0; k * 78 < w; k++) { const sx = x + 16 + k * 78, sy = y + h * 0.5; c.fillStyle = '#15303a'; c.beginPath(); c.roundRect(sx, sy, 46, h, 9); c.fill(); c.fillStyle = 'rgba(120,150,160,.22)'; c.fillRect(sx + 4, sy + 2, 38, 3); } c.fillStyle = 'rgba(196,150,48,.6)'; c.fillRect(x + w * 0.3, y, 4, h); c.fillStyle = 'rgba(170,175,175,.35)'; c.fillRect(x, y + h * 0.13, w, 3);
        c.fillStyle = 'rgba(205,222,230,.075)'; c.beginPath(); c.moveTo(x + w * 0.1, y + h); c.lineTo(x + w * 0.45, y); c.lineTo(x + w * 0.7, y); c.lineTo(x + w * 0.35, y + h); c.fill(); for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(150,140,120,${r() * 0.13})`; c.beginPath(); c.arc(x + r() * w, y + h * (1 - r() ** 2 * 0.7), 2 + r() * 7, 0, 7); c.fill(); }
        if (!right && i === 4) { c.strokeStyle = 'rgba(215,228,234,.55)'; const ox = x + w * 0.62, oy = y + h * 0.42; for (let k = 0; k < 13; k++) { const t = k / 13 * 6.28 + r(), L = 30 + r() * 95; c.lineWidth = 0.7 + r(); c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + Math.cos(t) * L * 0.5 + r() * 8, oy + Math.sin(t) * L * 0.5); c.lineTo(ox + Math.cos(t + 0.12) * L, oy + Math.sin(t + 0.12) * L); c.stroke(); } both('#040506', 0.9, q => q.arc(ox, oy, 7, 0, 7)); } // a round went through this one
        c.restore(); if (w > 180) { box('#050607', 0.6, x + 6, y + h * 0.26, w - 12, 5); box('#a9adad', 0.3, x + w / 2 - 14, y + h * 0.26 - 6, 28, 4, 2); } });
      for (const [a, b] of doors) { const x = bu(a), w = bu(b) - x, y = Y(2.34), h = Y(0.36) - y; box('#0a0b0c', 0.7, x - 6, y - 6, w + 12, h + 10, 8); for (const k of [0, 1]) { const dx = x + 3 + k * w / 2, dw = w / 2 - 6; box(k ? '#33403f' : '#2f3b3a', 0.5, dx, y, dw, h, 8); const l = c.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, '#3a464d'); l.addColorStop(0.5, '#1b2328'); l.addColorStop(1, '#0c1013'); box('#090a0b', 0.8, dx + 7, y + 9, dw - 14, h - 34, 9); box(l, 0.07, dx + 11, y + 13, dw - 22, h - 42, 7); box('rgba(200,218,226,.08)', null, dx + 14, y + 40, dw * 0.3, h - 110); box('#c3942f', 0.35, k ? dx + 16 : dx + dw - 21, y + h * 0.42, 5, h * 0.34, 2); } box('#c9a43a', 0.7, x, y + h - 9, w, 7); }
      // panels, lockers, vents, rivets, wheel arch edges
      for (const [a, b] of [[-4.3, -3.4], [-3.4, -2.0], [-2.0, -0.7], [0.7, 2.05], [2.05, 3.1], ...(right ? [] : [[-0.7, 0.7], [3.1, 4.3]])]) { seam(c, [[bu(a), Y(1.08)], [bu(a), Y(0.36)]], 0.55, 2); if (Math.abs((a + b) / 2) < 2) { seam(c, [[bu(a) + 14, Y(0.66)], [bu(b) - 14, Y(0.66)], [bu(b) - 14, Y(0.4)], [bu(a) + 14, Y(0.4)], [bu(a) + 14, Y(0.66)]], 0.6, 2); box('#0f1011', 0.6, bu(b) - 44, Y(0.55), 14, 9, 3); } for (let k = bu(a) + 12; k < bu(b); k += 21) for (const y of [1.07, 0.7]) if (!isDoor(a + 0.1)) { c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.arc(k, Y(y), 1.8, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(k - 0.7, Y(y) - 0.8, 0.9, 0, 7); c.fill(); } }
      if (!right) { box('#15191a', 0.8, bu(-4.2), Y(1.0), 172, 92, 5); for (let k = 0; k < 10; k++) box('#39423f', 0.5, bu(-4.17), Y(0.985) + k * 9, 160, 3); } seam(c, [[0, Y(2.4)], [2048, Y(2.4)]], 0.45, 2);
      for (const a of AX) { c.strokeStyle = 'rgba(10,12,12,.9)'; c.lineWidth = 9; c.beginPath(); c.arc(bu(a), Y(0.46), 0.575 * PX, Math.PI, 0); c.stroke(); }
      for (const x of [-3.5, -1.2, 1.3, 3.0]) box(x < 0 ? '#8f1c14' : '#b9741f', 0.2, bu(x) - 9, Y(0.63), 18, 8, 3);
      // lettering: drawn turned round on the right side, whose sheet is seen from behind
      const say = (t, x, y, px, col, w = 700) => { c.save(); c.translate(bu(x), Y(y)); if (!right) c.scale(-1, 1); c.fillStyle = col; c.font = `${w} ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 0, 0); c.restore(); }; say('SPUD CITY TRANSIT', 1.42, 0.93, 34, '#28514d'); say('4417', -3.75, 2.52, 40, '#33403f'); say('4417', 3.62, right ? 2.55 : 0.95, 30, '#33403f'); if (!right) say('LINE 27  ·  DOWNTOWN', 0.4, 2.53, 30, '#28514d', 600);
      weather(p, r, 0, o + 60, 2048, 580, 1.7); for (const a of AX) { const d = c.createRadialGradient(bu(a) - 60, Y(0.4), 90, bu(a) - 60, Y(0.4), 260); d.addColorStop(0, 'rgba(62,54,42,.5)'); d.addColorStop(1, 'rgba(62,54,42,0)'); c.fillStyle = d; c.fillRect(bu(a) - 330, Y(1.1), 560, 300); }
      for (let i = 0; i < 16; i++) { const a = r() * 2000, b = Y(0.45 + r() * 0.55); c.strokeStyle = `rgba(${r() < 0.5 ? '205,203,194' : '70,52,40'},${0.2 + r() * 0.35})`; c.lineWidth = 1 + r() * 1.6; c.beginPath(); c.moveTo(a, b); c.lineTo(a + 20 + r() * 110, b + r() * 10 - 5); c.stroke(); } c.restore(); p.g.restore();
    }
  });
}
function busEnds() { // front (left), back (right) and the roof under them, 2.4 m to 512
  return sheet(1024, 1024, p => {
    const { c, box, both } = p, r = dice(77), K = 512 / 2.44, Y = y => (2.8 - y) * K, X = (cx, z) => cx + z * K; box('#a5a399', 0.42, 0, 0, 1024, 1024);
    for (const cx of [256, 768]) { box('#28514d', 0.4, cx - 256, Y(cx < 512 ? 0.72 : 0.98), 512, 300); box('#b98a2e', 0.4, cx - 256, Y(cx < 512 ? 0.77 : 1.03), 512, 11); box('#17191a', 0.8, cx - 256, Y(0.52), 512, 60); }
    { const x = z => X(256, z), l = c.createLinearGradient(0, Y(2.3), 0, Y(1)); l.addColorStop(0, '#46535b'); l.addColorStop(0.5, '#232c32'); l.addColorStop(1, '#0c1013'); box('#0a0b0c', 0.4, x(-1.1), Y(2.72), 2.2 * K, Y(1.0) - Y(2.72), 24); box(l, 0.05, x(-1.05), Y(2.3), 2.1 * K, Y(1.05) - Y(2.3), 18); c.fillStyle = 'rgba(7,9,10,.85)'; c.fillRect(256 - 3, Y(2.3), 6, 1.25 * K);
      c.fillStyle = '#0b1215'; c.beginPath(); c.roundRect(x(-0.95), Y(1.32), 1.9 * K, 60, 8); c.fill(); c.strokeStyle = '#06090a'; c.lineWidth = 8; c.beginPath(); c.ellipse(x(0.5), Y(1.36), 46, 16, 0, 0, 7); c.stroke(); c.fillStyle = '#16262c'; c.beginPath(); c.roundRect(x(0.3), Y(1.9), 84, 130, 16); c.fill(); c.fillStyle = 'rgba(205,222,230,.09)'; c.beginPath(); c.moveTo(x(-0.8), Y(1.05)); c.lineTo(x(-0.35), Y(2.3)); c.lineTo(x(-0.05), Y(2.3)); c.lineTo(x(-0.5), Y(1.05)); c.fill();
      box('#050607', 0.25, x(-0.92), Y(2.66), 1.84 * K, 58, 5); c.fillStyle = '#e09a32'; c.font = '700 48px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('27  DOWNTOWN', 256, Y(2.52)); c.fillStyle = 'rgba(5,6,7,.55)'; for (let k = 0; k < 58; k += 4) c.fillRect(x(-0.92), Y(2.66) + k, 1.84 * K, 1.5);
      for (const s of [-1, 1]) { const a = s > 0 ? x(0.56) : x(-1.06), w = 0.5 * K; box('#0b0c0d', 0.4, a - 3, Y(0.93), w + 6, 54, 12); const q = c.createLinearGradient(0, Y(0.92), 0, Y(0.68)); q.addColorStop(0, '#d9dfe2'); q.addColorStop(0.5, '#6f7a80'); q.addColorStop(1, '#b9c2c6'); box(q, 0.06, a, Y(0.915), w, 48, 10); for (const k of [0.27, 0.66]) { both('#30373b', 0.08, h => h.arc(a + w * k, Y(0.8), 19, 0, 7)); both('#eef2f3', 0.05, h => h.arc(a + w * k, Y(0.8), 14, 0, 7)); both('#7f8a90', 0.05, h => h.arc(a + w * k, Y(0.795), 6, 0, 7)); } box('#c07a28', 0.1, s > 0 ? a + w - 10 : a, Y(0.89), 10, 38, 4); both('#cfd6da', 0.1, h => h.arc(x(s * 0.78), Y(0.42), 11, 0, 7)); }
      box('#0f1112', 0.7, x(-0.5), Y(0.9), 1.0 * K, 36, 6); for (let k = 0; k < 4; k++) box('#3a4240', 0.5, x(-0.48), Y(0.885) + k * 8, 0.96 * K, 2.4); }
    { const x = z => X(768, z), l = c.createLinearGradient(0, Y(2.3), 0, Y(1.4)); l.addColorStop(0, '#39444b'); l.addColorStop(1, '#0f1417'); box('#0a0b0c', 0.4, x(-1.0), Y(2.36), 2.0 * K, 0.98 * K, 16); box(l, 0.07, x(-0.96), Y(2.32), 1.92 * K, 0.9 * K, 12); box('rgba(205,222,230,.08)', null, x(-0.6), Y(2.32), 90, 0.9 * K);
      box('#111415', 0.8, x(-0.85), Y(1.3), 1.7 * K, 104, 8); for (let k = 0; k < 12; k++) box('#3b4543', 0.5, x(-0.82), Y(1.285) + k * 8.2, 1.64 * K, 3); seam(c, [[x(-0.9), Y(1.34)], [x(-0.9), Y(0.55)], [x(0.9), Y(0.55)], [x(0.9), Y(1.34)], [x(-0.9), Y(1.34)]]);
      for (const s of [-1, 1]) for (const [y, a, b] of [[1.3, '#8f1c14', '#4a0b08'], [1.08, '#b9741f', '#6b3f0c'], [0.86, '#8f1c14', '#4a0b08']]) { both('#0a0a0b', 0.4, h => h.arc(x(s * 1.0), Y(y), 21, 0, 7)); const q = c.createRadialGradient(x(s), Y(y) - 5, 2, x(s), Y(y), 18); q.addColorStop(0, a); q.addColorStop(1, b); both(q, 0.08, h => h.arc(x(s), Y(y), 17, 0, 7)); }
      c.fillStyle = '#ddd9c8'; c.font = '700 44px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.fillText('4417', x(-0.55), Y(0.68)); c.font = '600 22px "Barlow Condensed","Arial Narrow",sans-serif'; c.fillText('STOPS OFTEN', x(0.55), Y(0.68)); both('rgba(20,18,16,.55)', 0.95, h => h.ellipse(x(-0.75), Y(0.42), 60, 34, 0, 0, 7)); }
    for (const cx of [256, 768]) { box('#d9d7cc', 0.35, cx - 62, Y(0.47), 124, 30, 3); c.fillStyle = '#23272b'; c.font = '700 25px "Barlow Condensed","Arial Narrow",sans-serif'; c.fillText('SCT 4417', cx, Y(0.47) + 16); weather(p, r, cx - 256, 40, 512, 540, cx > 512 ? 2 : 1.2); }
    box('#8b897f', 0.7, 0, 600, 1024, 424); for (let i = 0; i < 9; i++) seam(c, [[i * 128, 600], [i * 128, 1024]], 0.4, 2); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${r() < 0.75 ? '70,62,50' : '215,212,204'},${r() * 0.24})`; c.beginPath(); c.arc(r() * 1024, 600 + r() * 424, 1 + r() * 5, 0, 7); c.fill(); }
  });
}
export function cityBus() {
  const { g, add, box, rod, wheels } = build(), trim = plain('tr_trim', { color: 0x141517, roughness: 0.7 });
  if (!busG) {
    const xs = stations(-BL, BL, 0.5, AX, 0.56, 0.46, () => 0.3), r = 0.17, plan = x => { const e = BL - Math.abs(x); return BW - (e < r ? r - Math.sqrt(Math.max(0, r * r - (r - e) ** 2)) : 0); };
    const body = shell(xs, (x, lo) => { const w = plan(x), out = [], drop = (BW - w) * 0.5; for (const k of [0, 0.25, 0.5, 0.75, 1]) out.push([lo + (2.5 - drop - lo) * k, w - (k === 1 ? 0.012 : 0)]); for (let i = 1; i <= 5; i++) { const a = i / 5 * Math.PI / 2; out.push([2.5 - drop + 0.2 * Math.sin(a), w - 0.012 - 0.2 * (1 - Math.cos(a))]); } out.push([2.72 - drop, 0.4], [2.73 - drop, 0]); return out; });
    // the sides go on one sheet; the ends and roof on the other
    const p = body.toNonIndexed(), P = p.attributes.position, N = p.attributes.normal, S = [[], [], []], E = [[], [], []]; const K = 512 / 2.44 / 1024, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < P.count; i += 3) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1).sub(a); c.fromBufferAttribute(P, i + 2).sub(a); b.cross(c).normalize(); const end = Math.abs(b.x) > 0.6, up = !end && b.y > 0.62, T = end || up ? E : S;
      for (let k = i; k < i + 3; k++) { const x = P.getX(k), y = P.getY(k), z = P.getZ(k); T[0].push(x, y, z); T[1].push(N.getX(k), N.getY(k), N.getZ(k)); T[2].push(...(end ? [0.25 + (b.x > 0 ? 0 : 0.5) + (b.x > 0 ? -z : z) * K, 1 - (2.8 - y) * K] : up ? [(x + BL) / 9, 1 - (812 + z * 170) / 1024] : [bu(x) / 2048, 1 - (bv(y) + (b.z > 0 ? 656 : 0)) / 1312])); } }
    busG = [S, E].map(t => { const q = new THREE.BufferGeometry(); ['position', 'normal', 'uv'].forEach((n, i) => q.setAttribute(n, new THREE.Float32BufferAttribute(t[i], i === 2 ? 2 : 3))); return q; }); busM = [busSides(), busEnds()];
  }
  busG.forEach((q, i) => add(q, busM[i])); box(black(), 8.3, 0.75, 1.6, 0, 0.6, 0); box(black(), 4.2, 0.2, 2.1, 0, 0.32, 0); wheels(AX, 0.46, 0.28, 1.13, true);
  const cream = plain('tr_cream', { color: 0x9a9a92, roughness: 0.75 }); // on the roof: cooling, hatches
  box(cream, 2.3, 0.07, 1.5, -2.3, 2.765, 0); for (let k = 0; k < 7; k++) box(trim, 0.05, 0.012, 1.2, -3.1 + k * 0.27, 2.795, 0); for (const x of [0.4, 2.6]) box(cream, 0.75, 0.05, 0.75, x, 2.75, 0);
  for (const s of [-1, 1]) { // wipers and mirrors at the front, bumpers' rubbing strips, gutters
    rod(trim, [4.47, 1.06, s * 0.5 - 0.05], [4.47, 1.75, s * 0.24 + 0.3 * s], 0.011); rod(trim, [4.475, 1.2, s * 0.42 + 0.02], [4.475, 1.95, s * 0.62], 0.007); rod(trim, [4.3, 2.35, s * 1.08], [4.5, 2.2, s * 1.13], 0.016); box(trim, 0.07, 0.36, 0.16, 4.52, 2.0, s * 1.1); box(chrome(), 0.006, 0.3, 0.13, 4.482, 2.0, s * 1.1); box(trim, 7.9, 0.022, 0.03, 0, 2.5, s * 1.165); for (const x of AX) box(tyreM(), 0.02, 0.26, 0.3, x - 0.62, 0.26, s * 0.98);
  }
  box(trim, 0.06, 0.13, 2.0, 4.46, 0.4, 0); box(trim, 0.06, 0.15, 2.0, -4.46, 0.42, 0); return g;
}
