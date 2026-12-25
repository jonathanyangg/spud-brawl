// Parachutes: the ram-air canopy soldiers glide down under, and the round cargo chute over the supply crate.
//   gliderChute(color)  soldier space: feet at y 0, facing -z; the lines come down to the hands
//   cargoChute()        crate space: origin at the crate's floor; the lines come down to its top corners
//   sway(group, now)    each frame it's open: breathing and rocking
// Built once (per colour) and cloned, so every chute shares its geometry.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z), OFF = new THREE.Color(0xd9d5c6), SEAM = 0.62;
let clothM = null, lineM = null;
// thin nylon: lit from either side, and a little sun comes through it
const cloth = () => (clothM ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.1,
  onBeforeCompile: s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;'); } }));
const cord = () => (lineM ||= new THREE.MeshStandardMaterial({ color: 0x4a463c, roughness: 0.9 }));

// triangles gathered as they come: sheet() takes a grid of points and a colour for each column of cells
function sewing() {
  const P = [], K = [], I = [];
  return {
    // at(i, j) -> point, tint(i, j) -> [Color, shade]; (n+1) x (m+1) points
    sheet(n, m, at, tint) { const o = P.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const p = at(i / n, j / m), [c, s] = tint(i / n, j / m); P.push(p.x, p.y, p.z); K.push(c.r * s, c.g * s, c.b * s); } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = o + i * (m + 1) + j, b = a + m + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } },
    done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g; },
  };
}
// thin lines as three-sided rods, all in one geometry
function rope(list) {
  const P = [], N = [], I = [], up = V(0, 1, 0), d = V(), a = V(), b = V(), q = V();
  for (const [from, to, r] of list) {
    const o = P.length / 3; d.copy(to).sub(from).normalize(); a.crossVectors(d, Math.abs(d.y) > 0.95 ? V(1, 0, 0) : up).normalize(); b.crossVectors(d, a);
    for (const end of [from, to]) for (let k = 0; k < 3; k++) { const t = k / 3 * Math.PI * 2; q.copy(a).multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); N.push(q.x, q.y, q.z); P.push(end.x + q.x * r, end.y + q.y * r, end.z + q.z * r); }
    for (let k = 0; k < 3; k++) { const m = (k + 1) % 3; I.push(o + k, o + m, o + k + 3, o + m, o + m + 3, o + k + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}
function pack(canopy, lines) {
  const g = new THREE.Group(), c = new THREE.Mesh(canopy, cloth()), l = new THREE.Mesh(lines, cord()); c.castShadow = true; g.add(c, l); return g;
}

// ---------- the glider ----------
const CELLS = 9, SPAN = 4.2, CHORD = 1.9, ARC = 1.25, RAD = SPAN / ARC; // ARC: how far the span bends round, in radians
const made = new Map();
export function gliderChute(color) {
  const key = new THREE.Color(color).getHex(); if (made.has(key)) return made.get(key).clone();
  const hsl = new THREE.Color(key).getHSL({}, THREE.SRGBColorSpace), main = new THREE.Color().setHSL(hsl.h, hsl.s * 0.68, Math.min(0.46, hsl.l * 0.8), THREE.SRGBColorSpace), deep = main.clone().multiplyScalar(0.45), dark = new THREE.Color(0x14140f);
  const S = sewing(), TOP = 4.72;
  // a point on the wing: u across the span (0..1), c along the chord (0 front), h up from the underside in metres
  const at = (u, c, h) => { const a = (u - 0.5) * ARC, tip = 1 - 0.16 * Math.pow(Math.abs(u - 0.5) * 2, 3), r = RAD + h; return V(Math.sin(a) * r, TOP - RAD - 0.36 + Math.cos(a) * r - 0.1 * c, (c - 0.42) * CHORD * tip - 0.12); };
  const thick = c => 0.4 * (Math.pow(c + 0.02, 0.42) * (1 - c) * 1.25 + 0.36 * (1 - c) * (1 - c)); // an aerofoil, blunt at the open mouth
  const tone = i => (i === 4 ? OFF : i === 0 || i === 8 ? deep : i === 2 || i === 6 ? OFF : main);
  for (let i = 0; i < CELLS; i++) {
    const c0 = tone(i), puff = w => Math.sin(Math.PI * w), edge = w => (w < 0.01 || w > 0.99 ? SEAM : 1), u = w => (i + w) / CELLS;
    S.sheet(6, 9, (w, c) => at(u(w), c, thick(c) + 0.075 * puff(w) * (1 - c * 0.55)), (w, c) => [c0, edge(w) * (c > 0.97 ? 0.7 : 1)]); // the top skin, blown up between the ribs
    S.sheet(4, 6, (w, c) => at(u(w), 0.05 + c * 0.95, -0.045 * puff(w) * (1 - c * 0.6)), (w, c) => [c0, edge(w) * 0.8]); // the underside
    S.sheet(4, 2, (w, k) => at(u(w), 0.05 + 0.1 * k, k * (thick(0.15) - 0.03)), () => [dark, 0.6]); // looking into the cell
    S.sheet(1, 4, (k, c) => at(u(0), 0.02 + c * 0.13, k * thick(c * 0.15)), () => [c0, 0.7]); // the rib beside the mouth
  }
  for (const u of [0, 1]) S.sheet(9, 2, (c, k) => at(u, c, k * thick(c)), () => [deep, 0.9]); // closed tips
  for (const s of [0, 1]) S.sheet(3, 1, (c, k) => at(s, 0.15 + c * 0.75, -k * 0.24), () => [OFF, 0.9]); // stabilisers hanging off the tips
  const L = [], hand = s => V(s * 0.27, 2.06, -0.06);
  for (const s of [-1, 1]) {
    const riser = [0, 1].map(k => V(s * 0.31, 2.62, -0.2 + k * 0.24));
    for (const r of riser) L.push([hand(s), r, 0.013]);
    for (let i = 0; i <= 4; i++) { // four lines to every other rib, joined in pairs on the way down
      const u = s < 0 ? i / CELLS : 1 - i / CELLS; for (const [front, c0, c1] of [[0, 0.06, 0.32], [1, 0.6, 0.85]]) { const mid = at(u, (c0 + c1) / 2, 0).lerp(riser[front], 0.36); L.push([riser[front], mid, 0.0045]); for (const c of [c0, c1]) L.push([mid, at(u, c, 0), 0.0045]); }
    }
    const brake = V(s * 0.36, 2.75, 0.2); L.push([hand(s), brake, 0.006]); for (const i of [0.5, 2, 3.5]) L.push([brake, at(s < 0 ? i / CELLS : 1 - i / CELLS, 1, 0), 0.0045]); // steering lines to the tail
  }
  const g = pack(S.done(), rope(L)); g.userData.kind = 'glider'; made.set(key, g); return g.clone();
}

// ---------- the cargo chute ----------
const GORES = 20, R = 1.7, HEM = 2.95, TALL = 1.25;
let cargo = null;
export function cargoChute() {
  if (cargo) return cargo.clone();
  const S = sewing(), olive = new THREE.Color(0x7c8058), end = Math.PI / 2 + 0.16; // the hem tucks in under the widest part
  const at = (a, t) => { // a round the dome, t from the vent (0) to the hem (1)
    const f = (0.1 + t * (1 - 0.1)) * end, w = (a * GORES) % 1, puff = Math.sin(Math.PI * w), r = R * Math.sin(f) * (0.955 + 0.075 * puff * t), th = a * Math.PI * 2;
    return V(Math.cos(th) * r, HEM + 0.2 + TALL * Math.cos(f) + 0.13 * Math.pow(t, 8) * puff, Math.sin(th) * r); // each gore bulges, and its hem lifts between the lines
  };
  for (let i = 0; i < GORES; i++) {
    const c = i % 5 === 0 ? olive : OFF, e = 1e-5;
    S.sheet(6, 12, (w, t) => at((i + e + w * (1 - 2 * e)) / GORES, t), (w, t) => [c, (w < 0.01 || w > 0.99 ? SEAM : 1) * (Math.abs(t - 0.5) < 0.01 || Math.abs(t - 0.75) < 0.01 ? 0.8 : 1) * (t > 0.97 ? 0.7 : 1) * (0.94 + ((i * 7) % 5) * 0.015)]);
  }
  const L = [], corner = (x, z) => V(x * 0.45, 0.75, z * 0.28), swivel = V(0, 1.55, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) L.push([corner(x, z), swivel, 0.014]);
  for (let i = 0; i < GORES; i++) { const a = i / GORES; L.push([swivel, at(a, 1), 0.006]); const v = at(a, 0); L.push([v, V(-v.x, v.y, -v.z), 0.005]); }
  L.push([V(0, 1.5, 0), V(0, 1.64, 0), 0.05]);
  cargo = pack(S.done(), rope(L)); cargo.userData.kind = 'cargo'; return cargo.clone();
}

export function sway(g, now) {
  const b = Math.sin(now * 2.3) * 0.012 + Math.sin(now * 5.1) * 0.006, c = g.children[0]; // it fills and slackens, and swings a little about the hands
  if (g.userData.kind === 'cargo') { c.scale.set(1 + b, 1 - b * 0.4, 1 + b); g.rotation.y = Math.sin(now * 0.4) * 0.12; }
  else { c.scale.set(1 + b * 0.6, 1, 1 - b * 0.6); g.rotation.z = Math.sin(now * 1.1) * 0.02; g.rotation.x = Math.sin(now * 0.8) * 0.015; }
}
