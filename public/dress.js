// Turns a map's plain boxes into real-looking things, for the maps with photo surfaces (surfaces.js).
// A map builds itself exactly as before. Things that should look like something get a tag, on the mesh or on its material:
//   as(addBox(...), 'crate')          this box
//   tag(surface(...), 'rail')         every box in this material
// and dress() at the end draws them. The solid boxes themselves are never touched, so nothing here changes where
// anyone can walk or what stops a bullet; what's drawn stays inside its box, or within a few cm of it.
import * as THREE from 'three';
import { WALLS, addBox, boxGeo, world } from './kit.js';
import { crownGeo, leaves, plain, surface } from './surfaces.js';

export const as = (mesh, kind, opts = {}) => { mesh.userData.as = kind; mesh.userData.opts = opts; return mesh; };
export const tag = (mat, kind, opts = {}) => { mat.userData.as = kind; mat.userData.opts = opts; return mat; };
export const deco = (x, z, w, d, h, y, m) => addBox(x, z, w, d, h, y, m, false);
export function floor(w, d, y, m, x = 0, z = 0) { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); f.rotation.x = -Math.PI / 2; f.position.set(x, y, z); f.receiveShadow = true; world.add(f); return f; }
export function put(geo, mat, x, y, z, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; world.add(m); return m; }

const wood = () => surface('dr_wood', 'planks', { tile: 1.6, tint: 0xe6cba6, grain: true, lift: 1.7 }), frame = () => surface('dr_frame', 'planks', { tile: 1.4, tint: 0xc4a582, grain: true, lift: 1.4 });
const iron = () => plain('dr_iron', { color: 0x1d1e20, metalness: 0.7, roughness: 0.55 }), rubber = () => plain('dr_rubber', { color: 0x131313, roughness: 0.95 });
const glass = () => plain('dr_glass', { color: 0x11181e, metalness: 0.4, roughness: 0.08 }), chrome = () => plain('dr_chrome', { color: 0x9a9da0, metalness: 0.9, roughness: 0.32 });
export const lampOn = new THREE.MeshBasicMaterial({ color: 0xfff0cf });
const headlight = plain('dr_head', { color: 0xd9dde0, roughness: 0.15, metalness: 0.3 }), tail = plain('dr_tail', { color: 0x6e0f0c, roughness: 0.25 });

// ---------- rock and snow ----------
const noise = (x, y, z) => Math.sin(x * 1.13 + Math.sin(z * 0.71 + y * 0.9) * 1.7) * 0.5 + Math.sin(z * 1.37 + Math.sin(x * 0.83 - y * 1.21) * 1.5) * 0.3 + Math.sin((x + z) * 2.9 + y * 2.3) * 0.2;
// a box cut into cells whose points `move` shifts, laid out in metres so the scan doesn't stretch
function shaped(w, h, d, cell, cx, cy, cz, move) {
  const g = new THREE.BoxGeometry(w, h, d, ...[w, h, d].map(v => Math.max(1, Math.min(60, Math.round(v / cell))))), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, v = new THREE.Vector3(), at = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); keys.push(v.toArray().map(q => Math.round(q * 200)).join()); move(v); p.setXYZ(i, v.x, v.y, v.z);
    const X = v.x + cx, Y = v.y + cy, Z = v.z + cz; if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, X, Z); else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, Z, -Y); else uv.setXY(i, X, -Y);
  }
  g.computeVertexNormals(); // then shared along the edges, so it reads as one lump
  for (let i = 0; i < p.count; i++) { const k = keys[i]; if (!at.has(k)) at.set(k, new THREE.Vector3()); at.get(k).add(v.fromBufferAttribute(n, i)); }
  for (let i = 0; i < p.count; i++) { v.copy(at.get(keys[i])).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  g.userData.laid = true; return g;
}
// big faces of rock: the sides bulge and dip a little, the top stays level to walk on
function crag(o, { amp = 0.16, cell = 1.3 } = {}) {
  const { x, y, z } = o.position, s = o.scale;
  put(shaped(s.x, s.y, s.z, cell, x, y, z, v => { const X = v.x + x, Y = v.y + y, Z = v.z + z; v.x += noise(X * 0.9, Y * 1.3, Z * 0.9) * amp; v.z += noise(Z * 0.9 + 40, Y * 1.3, X * 0.9) * amp; }), o.material, x, y, z);
}
// a boulder or a snowdrift: the box with its corners worn off. p: how square it still is
function lump(o, { p = 4, rough = 0.1 } = {}) {
  const { x, y, z } = o.position, s = o.scale, foot = 1.3, cell = Math.max(0.3, Math.max(s.x, s.z) / 9);
  put(shaped(s.x, s.y, s.z, cell, x, y, z, v => {
    const a = v.x / s.x * 2, b = (v.y / s.y + 0.5) * 2 / foot - (2 / foot - 1), c = v.z / s.z * 2, L = Math.pow(Math.abs(a) ** p + Math.abs(b) ** p + Math.abs(c) ** p, 1 / p) || 1, k = Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) / L * (1 - rough * (0.5 + 0.5 * noise((v.x + x) * 2.2, (v.y + y) * 2.2, (v.z + z) * 2.2)));
    v.set(a * k * s.x / 2, (b * k + (2 / foot - 1)) / (2 / foot) * s.y - s.y / 2, c * k * s.z / 2);
  }), o.material, x, y, z);
}

// ---------- things ----------
const size = o => [o.position.x, o.position.z, o.scale.x, o.scale.z, o.scale.y, o.position.y - o.scale.y / 2];
function crate(o) {
  const [x, z, w, d, h, y] = size(o), t = Math.min(0.12, h * 0.12), i = 0.035, W = wood(), F = frame(); deco(x, z, w - 2 * i, d - 2 * i, h - i, y, W);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) deco(x + sx * (w - t) / 2, z + sz * (d - t) / 2, t, t, h, y, F);
  for (const y0 of [y, y + h - t]) { for (const sz of [-1, 1]) deco(x, z + sz * (d - t * 0.9) / 2, w - 2 * t, t * 0.9, t, y0, F); for (const sx of [-1, 1]) deco(x + sx * (w - t * 0.9) / 2, z, t * 0.9, d - 2 * t, t, y0, F); }
  if (w > 2 || d > 2) for (const k of [-0.28, 0.28]) w > d ? deco(x + k * w, z, 0.07, d - 0.01, h - 0.02, y, iron()) : deco(x, z + k * d, w - 0.01, 0.07, h - 0.02, y, iron());
}
// a shipping container: ribbed sides in a steel frame, doors with locking bars at one end
function container(o, { end = 1 } = {}) {
  const m = o.material, turn = Math.round(Math.sin(o.rotation.y) * 1e4) / 1e4, [x, z, w, d, h, y] = size(o), long = w > d, L = long ? w : d, B = long ? d : w, c = Math.cos(o.rotation.y);
  const P = (u, v, lu, lv, hh, y0, mat) => { const lx = long ? u : v, lz = long ? v : u, q = deco(x + lx * c + lz * turn, z - lx * turn + lz * c, long ? lu : lv, long ? lv : lu, hh, y0, mat); q.rotation.y = o.rotation.y; return q; };
  P(0, 0, L - 0.1, B - 0.1, h - 0.05, y + 0.02, m); const t = 0.14;
  for (const a of [-1, 1]) for (const b of [-1, 1]) P(a * (L - t) / 2, b * (B - t) / 2, t, t, h, y, m.userData.frame || m);
  const F = m.userData.frame || m; for (const y0 of [y, y + h - 0.13]) { for (const b of [-1, 1]) P(0, b * (B - 0.09) / 2, L - 2 * t, 0.09, 0.13, y0, F); for (const a of [-1, 1]) P(a * (L - 0.09) / 2, 0, 0.09, B - 2 * t, 0.13, y0, F); }
  P(end * (L / 2 - 0.045), 0, 0.03, B - 2 * t, h - 0.26, y + 0.13, F);
  for (const k of [-0.36, -0.13, 0.13, 0.36]) { P(end * (L / 2 - 0.02), k * B, 0.035, 0.035, h - 0.22, y + 0.11, chrome()); P(end * (L / 2 - 0.018), k * B + 0.09, 0.03, 0.2, 0.035, y + h * 0.42, chrome()); }
  P(end * (L / 2 - 0.02), 0, 0.035, 0.03, h - 0.24, y + 0.12, rubber());
}
// a panel with a handrail along the top and posts
function rail(o) {
  const [x, z, w, d, h, y] = size(o), long = w > d, L = long ? w : d, B = Math.min(w, d), P = (u, lu, lv, hh, y0) => deco(x + (long ? u : 0), z + (long ? 0 : u), long ? lu : lv, long ? lv : lu, hh, y0, o.material);
  if (h > 1.6 || B > 0.35 || L < 0.6) return; P(0, L, B + 0.05, 0.07, y + h - 0.05); P(0, L, B + 0.03, 0.09, y + 0.02);
  for (let i = 0, n = Math.max(1, Math.round(L / 1.6)); i <= n; i++) P((i / n - 0.5) * (L - 0.08), 0.07, B + 0.04, h, y);
}
// a cast concrete road barrier
const barrierG = (() => { const s = new THREE.Shape(); [[-0.5, 0], [0.5, 0], [0.5, 0.12], [0.4, 0.34], [0.33, 1], [-0.33, 1], [-0.4, 0.34], [-0.5, 0.12]].forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); return g; })();
function barrier(o) {
  const [x, z, w, d, h, y] = size(o), long = w > d, L = long ? w : d, n = Math.max(1, Math.round(L / 2));
  for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * L, b = put(barrierG.clone(), o.material, x + (long ? u : 0), y, z + (long ? 0 : u), Math.min(w, d), h, L / n - 0.03); if (long) b.rotation.y = Math.PI / 2; }
}
// sandbags stacked in the box
function sandbags(o) {
  const [x, z, w, d, h, y] = size(o), long = w > d, L = long ? w : d, B = Math.min(w, d), rows = Math.max(2, Math.round(h / 0.24)), n = Math.max(2, Math.round(L / 0.62));
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const u = ((i + 0.5 + (r % 2 ? 0.25 : -0.25) * (i && i < n - 1 ? 1 : 0)) / n - 0.5) * L, b = new THREE.SphereGeometry(0.5, 8, 6), p = b.attributes.position; for (let q = 0; q < p.count; q++) for (const a of ['X', 'Y', 'Z']) { const v = p['get' + a](q) * 2; p['set' + a](q, Math.sign(v) * Math.abs(v) ** 0.55 / 2); } b.computeVertexNormals(); put(b, o.material, x + (long ? u : 0), y + (r + 0.5) * h / rows, z + (long ? 0 : u), long ? L / n * 1.06 : B * 1.02, h / rows * 1.12, long ? B * 1.02 : L / n * 1.06); }
}
// a parked car, 4.2 long: `o` is its lower box, the cabin sits on it (up to 1.6)
const side = (pts, width, bevel) => { const s = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }); g.translate(0, 0, -(width - 2 * bevel) / 2); return g; };
const wheelG = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 18), hubG = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10); for (const g of [wheelG, hubG]) g.rotateX(Math.PI / 2);
let CAR = null;
function car(o) {
  const [x, z, w, d, , y] = size(o), long = w > d;
  CAR ||= { body: side([[-2, 0.3], [2, 0.3], [2.02, 0.55], [1.98, 0.74], [1.05, 0.93], [-1.55, 0.95], [-2.03, 0.86], [-2.04, 0.5]], 1.86, 0.05), cab: side([[-1.42, 0.93], [0.98, 0.93], [0.42, 1.46], [0.2, 1.5], [-0.85, 1.5], [-1.05, 1.46]], 1.56, 0.06), glass: side([[-1.3, 0.97], [0.86, 0.97], [0.36, 1.42], [-0.96, 1.42]], 1.62, 0.02), roof: side([[-0.92, 1.44], [0.32, 1.44], [0.2, 1.54], [-0.82, 1.54]], 1.58, 0.05) };
  const g = new THREE.Group(), add = (geo, m, a = 0, b = 0, c = 0) => { const q = new THREE.Mesh(geo.clone(), m); q.position.set(a, b, c); q.castShadow = q.receiveShadow = true; g.add(q); return q; }, bx = (a, b, c, l, h, t, m) => add(boxGeo, m, a, b, c).scale.set(l, h, t);
  add(CAR.body, o.material); add(CAR.cab, o.material).scale.set(0.985, 1, 0.985); add(CAR.glass, glass()); add(CAR.roof, o.material);
  bx(0, 0.24, 0, 3.7, 0.18, 1.6, rubber()); for (const a of [-1.27, 1.27]) for (const c of [-0.82, 0.82]) { add(wheelG, rubber(), a, 0.33, c); add(hubG, chrome(), a, 0.33, c); }
  for (const c of [-0.62, 0.62]) { bx(2.03, 0.64, c, 0.06, 0.15, 0.4, headlight); bx(-2.06, 0.72, c, 0.05, 0.16, 0.42, tail); }
  bx(2.05, 0.42, 0, 0.08, 0.16, 1.75, rubber()); bx(-2.07, 0.42, 0, 0.06, 0.16, 1.75, rubber()); bx(2.045, 0.62, 0, 0.05, 0.12, 0.75, iron()); bx(-2.1, 0.45, 0, 0.02, 0.11, 0.42, headlight);
  bx(-0.28, 1.2, 0, 0.07, 0.5, 1.66, o.material); for (const c of [-0.98, 0.98]) bx(0.62, 0.99, c, 0.12, 0.12, 0.16, o.material);
  for (const a of [-1.2, -0.28, 0.72]) for (const c of [-0.935, 0.935]) bx(a, 0.65, c, 0.012, 0.5, 0.012, rubber());
  g.position.set(x, y, z); g.rotation.y = (long ? 0 : Math.PI / 2) + ((x * 7 + z * 3) % 2 > 0 ? Math.PI : 0); world.add(g);
}
// an upright drum or tank filling a square box
function drum(o, { seg = 20 } = {}) { const [x, z, w, d, h, y] = size(o), r = Math.min(w, d) / 2; put(new THREE.CylinderGeometry(r, r, h, seg), o.material, x, y + h / 2, z); for (const q of [0.02, 0.35, 0.68, 0.98]) put(new THREE.CylinderGeometry(r + 0.025, r + 0.025, Math.min(0.08, h * 0.06), seg), o.material, x, y + h * q, z); }
function trunk(o) { const [x, z, w, , h, y] = size(o); put(new THREE.CylinderGeometry(w * 0.3, w * 0.52, h, 9), o.material, x, y + h / 2, z); }
// shrubs in a tub
function planter(o) { const [x, z, w, d, h, y] = size(o); deco(x, z, w, d, h * 0.62, y, o.material); deco(x, z, w + 0.04, d + 0.04, 0.08, y + h * 0.58, o.material); put(crownGeo(0.5, 40, 5), leaves('dr_bush', 0xb9cc9a), x, y + h * 0.78, z, w * 0.98, h * 0.75, d * 0.98); }
const KIND = { crag, lump, crate, container, rail, barrier, sandbags, car, drum, trunk, planter }, KEEP = new Set(['rail']); // KEEP: the box itself is still drawn

// ---------- walls ----------
// frames, sills and shutters round the openings, a foot along the ground, and a coping on low walls.
// Set on the wall's material: tag(mat, 'wall', { frame, sill, shutter, foot, footH, cope })
function trims({ axis, a, b, c, y, h, mat, gaps, t }) {
  const { frame: F, sill: S, shutter, foot, footH = 0.4, cope } = mat.userData.opts, long = b - a;
  for (const out of [-1, 1]) {
    const P = (u, len, y0, hh, thick, m) => { const o = c + out * (t / 2 + thick / 2); if (len > 0.02 && hh > 0.02) axis === 'x' ? deco(u, o, len, thick, hh, y0, m) : deco(o, u, thick, len, hh, y0, m); };
    const cuts = [];
    for (const [g, w, sill, top] of gaps) {
      const y0 = y + sill, y1 = Math.min(y + top, y + h); if (sill < 0.3) cuts.push([g - w / 2, g + w / 2]); if (h < 1.7 || !F) continue;
      for (const k of [-1, 1]) P(g + k * (w / 2 + 0.06), 0.12, y0, y1 - y0, 0.05, F);
      if (y1 < y + h - 0.12) P(g, w + 0.3, y1, 0.13, 0.065, F);
      if (sill > 0.3) { P(g, w + 0.3, y0 - 0.1, 0.1, 0.1, S || F); if (shutter && w < 2.4) for (const k of [-1, 1]) P(g + k * (w / 2 + 0.14 + w * 0.18), w * 0.36, y0, y1 - y0, 0.045, shutter); }
    }
    if (foot && y < 0.05 && h > 1.7) { let u = a; for (const [g0, g1] of [...cuts.sort((p, q) => p[0] - q[0]), [b, b]]) { P((u + g0) / 2, g0 - u, 0, footH, 0.04, foot); u = g1; } }
  }
  if (cope && h <= 1.7) { let u = a; const top = y + h - 0.05; for (const [g, w] of [...gaps, [b, 0]].sort((p, q) => p[0] - q[0])) { const e = g - w / 2, L = e - u; if (L > 0.05) axis === 'x' ? deco((u + e) / 2, c, L, t + 0.08, 0.07, top, cope) : deco(c, (u + e) / 2, t + 0.08, L, 0.07, top, cope); u = g + w / 2; } }
  return long;
}

// call last, when the map is built
export function dress() {
  for (const w of WALLS) if (w.mat.userData.as === 'wall') trims(w);
  for (const o of [...world.children]) {
    const kind = o.userData.as || o.material?.userData?.as, f = KIND[kind]; if (!f || o.geometry !== boxGeo || (!o.visible && !o.userData.as)) continue;
    f(o, o.userData.opts || o.material.userData.opts || {}); if (!KEEP.has(kind)) o.visible = false;
  }
}

// ---------- fittings ----------
// a street or yard lamp: a post with an arm and a hooded head, `h` tall, reaching out along (dx, dz)
export function lampPost(x, z, h, dx, dz, m = iron()) {
  put(new THREE.CylinderGeometry(0.06, 0.1, h, 8), m, x, h / 2, z); put(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), m, x, 0.25, z); deco(x + dx * 0.6, z + dz * 0.6, dx ? 1.2 : 0.07, dz ? 1.2 : 0.07, 0.07, h - 0.1, m);
  deco(x + dx * 1.2, z + dz * 1.2, dx ? 0.7 : 0.3, dz ? 0.7 : 0.3, 0.12, h - 0.12, m); deco(x + dx * 1.2, z + dz * 1.2, dx ? 0.6 : 0.22, dz ? 0.6 : 0.22, 0.03, h - 0.15, lampOn);
}
// a caged lamp on a wall, out along (dx, dz)
export function wallLamp(x, z, y, dx, dz) { deco(x + dx * 0.12, z + dz * 0.12, dx ? 0.24 : 0.3, dz ? 0.24 : 0.3, 0.06, y + 0.2, iron()); deco(x + dx * 0.13, z + dz * 0.13, dx ? 0.12 : 0.2, dz ? 0.12 : 0.2, 0.16, y + 0.03, lampOn); }
// wheels and side frames of a rail wagon, against its side at x + out * reach
export function bogie(x, z, out, m = iron()) { for (const k of [-0.85, 0.85]) { const w = put(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 18), m, x + out * 0.04, 0.46, z + k); w.rotation.z = Math.PI / 2; } deco(x + out * 0.06, z, 0.07, 2.5, 0.16, 0.42, m); deco(x + out * 0.08, z, 0.07, 0.5, 0.34, 0.33, m); }
// a cable hanging between two points
export function cable(a, b, sag = 0.6, m = iron(), r = 0.015, n = 10) { const at = k => new THREE.Vector3().lerpVectors(a, b, k).setY(a.y + (b.y - a.y) * k - sag * 4 * k * (1 - k)); for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n), c = new THREE.Mesh(boxGeo, m); c.scale.set(r, r, p.distanceTo(q)); c.position.copy(p).add(q).multiplyScalar(0.5); c.lookAt(q); world.add(c); } }
export { chrome, frame as frameWood, glass, iron, rubber, wood };
