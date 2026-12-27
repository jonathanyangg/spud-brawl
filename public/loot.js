// What lies on the ground in battle royale, and what gets thrown: ammo, heals, guns, grenades, and the light that marks
// loot from afar. Only the looks; game.js decides what's where. Every prop is built once and handed out as clones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gunModel } from './guns.js';
import { C, kit } from './propkit.js';

const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key).clone(); };
const H = Math.PI / 2, CARD = 0xa98a5e, OFF = 0xd9d7cc, GAUZE = 0xe6e1d2;

// ---------- ammo ----------
// a steel ammo can: long along x, the latch on its right end
function can(w, h, d, paint, band, label) {
  const k = kit(), lid = h * 0.8;
  k.round(paint, w, lid, d, 0.012, 0, lid / 2, 0);
  for (const s of [-1, 1]) { // pressed panels on the long sides, and the print
    for (const [a, b, u, v] of [[w * 0.82, 0.008, 0, lid * 0.13], [w * 0.82, 0.008, 0, lid * 0.87]]) k.round(paint, a, b, 0.01, 0.003, u, v, s * d / 2);
    for (const u of [-1, 1]) k.round(paint, 0.008, lid * 0.74, 0.01, 0.003, u * w * 0.41, lid / 2, s * d / 2);
    k.box(band, w * 0.8, lid * 0.09, 0.004, 0, lid * 0.24, s * (d / 2 + 0.001));
    k.label(label, w * 0.72, w * 0.225, 0, lid * 0.6, s * (d / 2 + 0.004), 0, s < 0 ? Math.PI : 0, 0);
  }
  k.box(C.rubber, w + 0.004, 0.007, d + 0.004, 0, lid + 0.002, 0); // the seal
  k.round(paint, w + 0.016, h * 0.15, d + 0.014, 0.01, 0, lid + h * 0.08, 0).round(paint, w * 0.8, 0.014, d * 0.6, 0.006, 0, h * 0.965, 0);
  const x = w / 2, y = lid; // latch, hinge, wire handles
  k.round(C.steel, 0.014, h * 0.36, d * 0.4, 0.005, x + 0.013, y - h * 0.12, 0).box(C.dark, 0.012, 0.012, d * 0.52, x + 0.016, y - h * 0.3, 0).cyl(C.steel, 0.008, 0.008, d * 0.5, x + 0.014, y + h * 0.05, 0, H);
  k.cyl(C.dark, 0.009, 0.009, d * 0.8, -x - 0.008, y + 0.004, 0, H);
  const t = h * 0.965 + 0.014, g = w * 0.23; for (const s of [-1, 1]) k.box(C.steel, 0.018, 0.012, 0.05, s * g, t, 0).rod(C.dark, [s * g, t, 0], [s * g * 0.86, t + 0.035, 0], 0.006);
  k.cyl(C.dark, 0.009, 0.009, g * 1.74, 0, t + 0.037, 0, 0, 0, H);
  return k;
}
function shellBox() {
  const k = kit(), w = 0.33, h = 0.15, d = 0.175, t = 0.007, RED = 0x8a2a20;
  k.cloth(CARD, new THREE.BoxGeometry(w, t, d), 0, t / 2, 0);
  for (const s of [-1, 1]) { k.cloth(RED, new THREE.BoxGeometry(w, h, t), 0, h / 2, s * d / 2); k.cloth(RED, new THREE.BoxGeometry(t, h, d), s * w / 2, h / 2, 0); k.label('shells', 0.31, 0.097, 0, h * 0.5, s * (d / 2 + t / 2 + 0.002), 0, s < 0 ? Math.PI : 0, 0); }
  { const lid = (c, W, o) => k.cloth(c, new THREE.BoxGeometry(W, t, d).translate(0, o, -d / 2).rotateX(0.95), 0, h, -d / 2); lid(RED, w, 0); lid(CARD, w * 0.985, -0.004); lid(CARD, w * 0.985, 0.004); } // the lid, folded back on its hinge
  for (const s of [-1, 1]) k.cloth(CARD, new THREE.BoxGeometry(0.07, t, d * 0.9), s * (w / 2 + 0.028), h + 0.012, 0, 0, 0, -s * 0.5); // side flaps
  const shell = (x, y, z, rx, rz) => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z), add = (c, g) => k.add(c, g.applyMatrix4(m)); add(C.red, new THREE.CylinderGeometry(0.032, 0.032, 0.105, 12).translate(0, -0.045, 0)); add(C.brass, new THREE.CylinderGeometry(0.0345, 0.0332, 0.036, 12).translate(0, 0.02, 0)); add(C.brass, new THREE.CylinderGeometry(0.0365, 0.0365, 0.007, 12).translate(0, 0.036, 0)); add(C.dark, new THREE.CylinderGeometry(0.011, 0.011, 0.002, 8).translate(0, 0.04, 0)); };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) if (i * 2 + j !== 5) shell(-0.114 + i * 0.076, h - 0.04 + ((i * 7 + j * 5) % 3) * 0.004, -0.04 + j * 0.08, 0, 0);
  shell(0.07, 0.036, 0.16, 0.15, H); // one on the ground
  return k;
}
// a rocket along z, nose at +z, r the warhead's radius, L long
function rocket(k, r, L, x, y, z, paint = C.olive) {
  const at = (c, pts, seg = 18) => k.turn(c, pts.map(([a, b]) => [a * r, (b - 0.5) * L]), x, y, z, H, 0, 0, seg);
  at(C.dark, [[0.001, 1], [0.1, 0.998], [0.17, 0.97], [0.2, 0.945], [0.3, 0.94]]);
  at(paint, [[0.3, 0.94], [0.62, 0.86], [0.9, 0.76], [1, 0.68], [1, 0.62]]); at(C.amber, [[1.005, 0.62], [1.005, 0.595]]); at(paint, [[1, 0.595], [0.97, 0.57], [0.6, 0.48], [0.42, 0.455]]);
  at(C.steel, [[0.42, 0.455], [0.48, 0.45], [0.48, 0.42], [0.4, 0.415]]); at(C.drab, [[0.4, 0.415], [0.4, 0.1]]); at(C.black, [[0.4, 0.1], [0.5, 0.09], [0.52, 0], [0.38, 0], [0.3, 0.05], [0.001, 0.06]]);
  for (let i = 0; i < 4; i++) { const a = i * H + Math.PI / 4, s = new THREE.Shape([[0.36, 0.3], [1.25, 0.12], [1.25, 0.01], [0.4, 0.05]].map(p => new THREE.Vector2(p[0] * r, (p[1] - 0.5) * L))), g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }); g.translate(0, 0, -0.003); g.rotateX(H); g.rotateZ(a); k.add(C.steel, g, x, y, z); }
}
function rocketRack() {
  const k = kit(), L = 0.62;
  for (const s of [-1, 1]) { rocket(k, 0.062, L, s * 0.095, 0.115, 0); k.label('he', 0.09, 0.034, s * 0.095, 0.1785, 0.075, -H, 0, s * H); }
  for (const z of [-0.15, 0.03]) { k.round(C.wood, 0.42, 0.06, 0.035, 0.005, 0, 0.055, z).box(C.wood, 0.03, 0.09, 0.035, 0, 0.1, z); for (const s of [-1, 1]) k.box(C.wood, 0.03, 0.09, 0.035, s * 0.195, 0.1, z); k.box(C.dark, 0.43, 0.008, 0.02, 0, 0.148, z); }
  for (const s of [-1, 1]) k.round(C.wood, 0.045, 0.028, 0.5, 0.005, s * 0.15, 0.014, 0);
  return k;
}
const AMMO = { light: () => can(0.36, 0.23, 0.17, C.olive, C.amber, 'light'), heavy: () => can(0.44, 0.29, 0.21, 0x474f3c, 0x7d9a6c, 'heavy'), shells: shellBox, rockets: rocketRack };
export const ammoProp = type => once('ammo' + type, () => (AMMO[type] || AMMO.light)().done());

// ---------- heals ----------
function medcase(k, w, h, d) { // the back is at -z; its middle at the origin's height h / 2
  const s = w / 0.5;
  k.round(OFF, w, h * 0.55, d, 0.03 * s, 0, h * 0.275, 0).round(OFF, w, h * 0.43, d, 0.03 * s, 0, h * 0.785, 0).box(C.dark, w - 0.03 * s, h * 0.06, d - 0.03 * s, 0, h * 0.56, 0); // two halves and the seam
  for (const x of [-0.36, 0.36]) k.round(OFF, w * 0.07, h * 0.5, d + 0.014 * s, 0.008 * s, x * w, h * 0.27, 0).round(OFF, w * 0.07, h * 0.39, d + 0.014 * s, 0.008 * s, x * w, h * 0.79, 0).round(OFF, w * 0.07, 0.02 * s, d * 0.8, 0.008 * s, x * w, h, 0);
  for (const x of [-0.21, 0.21]) k.round(C.green, w * 0.11, h * 0.28, 0.022 * s, 0.006 * s, x * w, h * 0.58, d / 2 + 0.008 * s).box(C.steel, w * 0.07, 0.012 * s, 0.012 * s, x * w, h * 0.7, d / 2 + 0.018 * s);
  for (const x of [-0.13, 0.13]) k.round(C.dark, 0.03 * s, 0.03 * s, 0.05 * s, 0.006 * s, x * w, h * 0.42, d / 2 + 0.02 * s);
  k.round(C.dark, w * 0.3, 0.028 * s, 0.03 * s, 0.01 * s, 0, h * 0.42, d / 2 + 0.05 * s);
}
export const medkitProp = () => once('medkit', () => {
  const k = kit(); medcase(k, 0.5, 0.26, 0.34);
  k.label('cross', 0.21, 0.21, 0, 0.264, -0.025, -H).label('aid', 0.18, 0.06, 0, 0.263, 0.12, -H).label('cross', 0.09, 0.09, 0, 0.2, 0.174).label('cross', 0.16, 0.16, 0, 0.14, -0.174, 0, Math.PI);
  return k.done();
});
// a gauze roll standing on its end: a spiral of layers on top, a loose tail down the side
function roll(k, r, h, x, y, z, rx = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z), add = (c, g) => k.cloth(c, g.applyMatrix4(m));
  add(GAUZE, new THREE.LatheGeometry([[r * 0.2, h / 2 - 0.004], [r * 0.93, h / 2], [r, h / 2 - r * 0.07], [r, -h / 2 + r * 0.07], [r * 0.93, -h / 2], [r * 0.2, -h / 2 + 0.004]].reverse().map(p => new THREE.Vector2(...p)), 24));
  for (const s of [-1, 1]) { for (const q of [0.36, 0.52, 0.68, 0.84]) add(0xb9b2a0, new THREE.TorusGeometry(r * q, r * 0.018, 4, 24).rotateX(H).translate(0, s * h / 2, 0)); add(0x6d6656, new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.003, 12).translate(0, s * (h / 2 - 0.003), 0)); }
  for (const q of [-0.32, 0.32]) add(0x7f9a86, new THREE.CylinderGeometry(r * 1.006, r * 1.006, h * 0.035, 24, 1, true).translate(0, q * h, 0)); // the woven edge
}
// a soft foil packet: puffed in the middle, crimped flat at both ends
function packet(w, h, d) { const g = new THREE.BoxGeometry(w, h, d, 12, 1, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.abs(p.getX(i) / w * 2), b = Math.abs(p.getZ(i) / d * 2); p.setY(i, p.getY(i) * Math.max(0.12, (1 - a ** 4) * (1 - b ** 6 * 0.8))); } g.computeVertexNormals(); return g; }
export const bandageProp = () => once('bandage', () => {
  const k = kit(); roll(k, 0.085, 0.13, -0.085, 0.085, 0.02, H, 0.0);
  k.cloth(GAUZE, new THREE.BoxGeometry(0.003, 0.13, 0.1).rotateZ(H), -0.085 - 0.06, 0.004, 0.02); // the loose end
  k.cloth(0x7c8a68, packet(0.2, 0.05, 0.14), 0.115, 0.026, 0.01, 0, -0.35).cloth(0x65724f, new THREE.BoxGeometry(0.012, 0.02, 0.145), 0.115 - 0.094, 0.026, 0.01 - 0.034, 0, -0.35).cloth(0x65724f, new THREE.BoxGeometry(0.012, 0.02, 0.145), 0.115 + 0.094, 0.026, 0.01 + 0.034, 0, -0.35);
  k.cloth(0xe2dfd2, new THREE.BoxGeometry(0.15, 0.002, 0.09), 0.115, 0.052, 0.01, 0, -0.35).label('gauze', 0.14, 0.07, 0.115, 0.0545, 0.01, -H, 0, -0.35);
  return k.done();
});
// in a soldier's hands: their middle at the origin, the cross facing forward (-z)
export const heldProps = () => ({
  bandage: once('heldB', () => { const k = kit(); roll(k, 0.062, 0.11, 0, 0, 0, 0, H); k.cloth(GAUZE, new THREE.BoxGeometry(0.1, 0.002, 0.16), 0, -0.06, 0.07, 0.12); return k.done(); }),
  medkit: once('heldM', () => { const k = kit(); k.round(OFF, 0.3, 0.2, 0.1, 0.02, 0, 0, 0).box(C.dark, 0.302, 0.008, 0.08, 0, 0.03, 0); for (const x of [-0.1, 0.1]) k.round(C.green, 0.03, 0.05, 0.014, 0.004, x, 0.03, -0.051); k.round(C.dark, 0.1, 0.018, 0.02, 0.006, 0, 0.125, 0).box(C.dark, 0.014, 0.03, 0.014, -0.045, 0.11, 0).box(C.dark, 0.014, 0.03, 0.014, 0.045, 0.11, 0).label('cross', 0.12, 0.12, 0, -0.01, -0.0525, 0, Math.PI).label('cross', 0.12, 0.12, 0, -0.01, 0.0525); return k.done(); }),
});

// ---------- parts kit ----------
// a gunsmith's tray, open: a suppressor, a magazine, a red-dot sight and a grip bedded in foam
export const kitProp = () => once('kit', () => {
  const k = kit(), w = 0.44, d = 0.3, SHELL = 0x35525c;
  k.round(SHELL, w, 0.09, d, 0.02, 0, 0.045, 0).box(C.steel, w + 0.004, 0.008, d + 0.004, 0, 0.082, 0).box(C.rubber, w - 0.04, 0.012, d - 0.04, 0, 0.087, 0);
  k.round(SHELL, w, 0.045, d, 0.018, 0, 0.09 + d / 2 * Math.sin(1.25), -d / 2 - d / 2 * Math.cos(1.25), 1.25).box(C.rubber, w - 0.05, 0.01, d - 0.05, 0, 0.1 + d / 2 * Math.sin(1.25), -d / 2 - d / 2 * Math.cos(1.25) + 0.022, 1.25); // the lid, leaning back
  for (const s of [-1, 1]) k.round(C.steel, 0.05, 0.05, 0.014, 0.004, s * 0.13, 0.055, d / 2 + 0.005);
  k.cyl(C.black, 0.02, 0.02, 0.19, -0.095, 0.105, 0.09, 0, 0, H).cyl(C.steel, 0.012, 0.012, 0.012, 0.005, 0.105, 0.09, 0, 0, H); // suppressor
  k.round(C.dark, 0.05, 0.03, 0.16, 0.006, 0.14, 0.105, 0.03, 0, 0.12).box(C.brass, 0.03, 0.02, 0.012, 0.13, 0.108, -0.052, 0, 0.12); // magazine
  k.round(C.black, 0.05, 0.02, 0.09, 0.005, -0.03, 0.1, -0.03).ring(C.black, 0.024, 0.006, -0.03, 0.135, -0.05).cyl(0x7a2a24, 0.021, 0.021, 0.003, -0.03, 0.135, -0.05, H); // sight
  k.cyl(C.drab, 0.018, 0.022, 0.12, -0.14, 0.105, -0.05, H); // grip
  return k.done();
});

// ---------- guns ----------
const factoryM = new THREE.MeshStandardMaterial({ color: 0x3b3f43, metalness: 0.45, roughness: 0.5 }), darkM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5 }), glassM = new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.8, roughness: 0.12 });
// att: the parts on it, for every part the gun's model has a shape for
export const gunProp = (id, att = []) => once('gun' + id + att, () => {
  const m = gunModel(id, 0), extra = att.flatMap(a => { const P = m.parts?.[a]; return !P ? [] : P.isBufferGeometry ? [[P, darkM]] : [[P.camo, factoryM], [P.dark, darkM], [P.glass, glassM]]; }), g = new THREE.Group(), lie = new THREE.Group(), body = new THREE.Group(); g.add(lie); lie.add(body);
  for (const [geo, mat] of [[m.camo, factoryM], [m.dark, darkM], [m.mag, darkM], [m.pump, darkM], [m.glass, glassM], ...extra]) if (geo && geo.attributes.position?.count) { const q = new THREE.Mesh(geo, mat); q.castShadow = q.receiveShadow = mat !== glassM; body.add(q); }
  lie.rotation.z = H * 0.97; lie.scale.setScalar(1.3); g.updateMatrixWorld(true); // on its side, tipped a hair
  const b = new THREE.Box3().setFromObject(g, true), c = b.getCenter(new THREE.Vector3()); lie.position.set(-c.x, -b.min.y + 0.004, -c.z); return g;
});

// ---------- grenades and rockets ----------
function fuse(k, y, r, paint) { // the striker head, lever and pull ring that sit on a grenade
  k.cyl(C.steel, r * 0.75, r, 0.022, 0, y + 0.011, 0).cyl(C.dark, r * 0.62, r * 0.7, 0.034, 0, y + 0.038, 0).box(C.dark, r * 1.5, 0.018, r * 0.9, 0.004, y + 0.06, 0);
  return (drop, out) => { // the lever: over the top and down the side, standing off the body
    k.box(paint, out + 0.012, 0.007, 0.03, (out + 0.012) / 2 - 0.008, y + 0.071, 0).rod(C.steel, [-r - 0.01, y + 0.046, 0], [r + 0.012, y + 0.046, 0], 0.0045);
    k.plate(paint, [[-0.016, 0], [0.016, 0], [0.011, -drop], [-0.011, -drop]], 0.006, 0.001, out + 0.004, y + 0.074, 0, 0, 0, 0.06);
    k.ring(C.steel, 0.026, 0.0038, -r - 0.034, y + 0.036, 0.004, 0.35, 0.5, 0);
  };
}
const NADE = {
  frag() {
    const k = kit(), R = 0.092, pts = []; for (let i = 0; i <= 50; i++) { const a = -1.32 + i / 50 * 2.62, groove = 1 - 0.11 * Math.max(0, Math.cos(i / 50 * Math.PI * 2 * 5)) ** 5; pts.push([Math.cos(a) * R * groove, Math.sin(a) * 0.108 - 0.045]); }
    const g = new THREE.LatheGeometry([[0.001, -0.152], ...pts].map(p => new THREE.Vector2(...p)), 64), p = g.attributes.position; // cut into segments all round
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), c = 1 - 0.1 * Math.max(0, Math.cos(a * 8)) ** 5; p.setX(i, x * c); p.setZ(i, z * c); } g.computeVertexNormals();
    k.add(0x4d5637, g).cyl(C.amber, 0.047, 0.053, 0.012, 0, 0.056, 0); fuse(k, 0.06, 0.03, C.drab)(0.15, 0.088); return k;
  },
  stun() {
    const k = kit(); k.turn(0x4c6474, [[0.001, -0.15], [0.058, -0.15], [0.066, -0.142], [0.066, 0.045], [0.058, 0.055], [0.03, 0.058]], 0, 0, 0, 0, 0, 0, 24);
    for (const y of [-0.118, 0.018]) { k.cyl(C.white, 0.0672, 0.0672, 0.012, 0, y - 0.022, 0, 0, 0, 0, 24); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; k.cyl(C.black, 0.0095, 0.0095, 0.004, Math.cos(a) * 0.0655, y, Math.sin(a) * 0.0655, 0, -a, H, 10); } }
    k.label('stun', 0.09, 0.034, 0, -0.06, 0.0675).label('stun', 0.09, 0.034, 0, -0.06, -0.0675, 0, Math.PI); fuse(k, 0.057, 0.027, C.steel)(0.15, 0.066); return k;
  },
  flash() {
    const k = kit(), hex = y => k.cyl(C.dark, 0.066, 0.066, 0.026, 0, y, 0, 0, 0, 0, 6); hex(-0.137); hex(0.044);
    k.cyl(0xc3c7c9, 0.05, 0.05, 0.158, 0, -0.046, 0, 0, 0, 0, 24); for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) { const a = (i + j / 2) / 7 * 6.283; k.cyl(C.black, 0.0088, 0.0088, 0.003, Math.cos(a) * 0.0498, -0.1 + j * 0.053, Math.sin(a) * 0.0498, 0, -a, H, 10); }
    k.cyl(C.amber, 0.0525, 0.0525, 0.01, 0, 0.026, 0, 0, 0, 0, 24); fuse(k, 0.057, 0.027, C.steel)(0.15, 0.068); return k;
  },
  rocket() { const k = kit(); rocket(k, 0.095, 0.9, 0, 0, 0); k.label('he', 0.12, 0.045, 0, 0.0965, 0.14, -H, 0, -H); return k; },
};
export const nadeProp = type => once('nade' + type, () => (NADE[type] || NADE.frag)().done());

// ---------- the light that marks loot ----------
const tex = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
let poolT = null, beamT = null; const poolG = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-H).translate(0, 0.03, 0), beamG = mergeGeometries([0, H].map(a => new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0).rotateY(a))), lights = new Map();
const lightM = (key, color, map, opacity) => { const id = key + new THREE.Color(color).getHex(); if (!lights.has(id)) lights.set(id, new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); return lights.get(id); };
export function lootGlow(color) {
  poolT ||= tex(128, 128, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); const q = g.createRadialGradient(64, 64, 2, 64, 64, 63); for (const [k, v] of [[0, 0.75], [0.3, 0.5], [0.62, 0.2], [0.85, 0.06], [1, 0]]) q.addColorStop(k, `rgb(${v * 255 | 0},${v * 255 | 0},${v * 255 | 0})`); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
  const g = new THREE.Group(); g.add(new THREE.Mesh(poolG, lightM('pool', color, poolT, 0.55))); return g;
}
// foot at the origin; soft at the sides and gone by the top
export function lootBeam(color, height = 3, width = 0.1) {
  beamT ||= tex(32, 128, g => { for (let x = 0; x < 32; x++) { const e = Math.exp(-(((x - 15.5) / 7) ** 2)) * (1 - (Math.abs(x - 15.5) / 16) ** 4), q = g.createLinearGradient(0, 0, 0, 128); for (const [k, v] of [[0, 0], [0.4, 0.16], [0.8, 0.55], [1, 0.8]]) { const c = v * e * 255 | 0; q.addColorStop(k, `rgb(${c},${c},${c})`); } g.fillStyle = q; g.fillRect(x, 0, 1, 128); } });
  const m = new THREE.Mesh(beamG, lightM('beam', color, beamT, 0.5)); m.scale.set(width, height, width); return m;
}
