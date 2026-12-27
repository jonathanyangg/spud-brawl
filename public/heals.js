// The bandage and the medkit: an elastic field dressing, and a zipped pouch (IFAK) that opens on real contents. One set of
// models at life size, used in your own hands (viewmodel.js), on the ground and in a soldier's hands (loot.js), and for
// the inventory pictures (tools/gunpics.mjs). The cloth and the print are drawn here; all names and markings are our own.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { C, kit } from './propkit.js';
import { Q } from './quality.js';

const H = Math.PI / 2, TAN = 0xa9966f, COYOTE = 0x7f6c49, WEB = 0x655639, LINING = 0x3b3d2f, FOIL = 0xffffff;
const dice = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

// ---------- cloth and print ----------
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const picture = (c, color = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; };
// a cloth's colour picture doubles as its bumps: the threads that catch the light are the ones that stand up
const cloth = (draw, rough, bump) => { const t = picture(canvas(256, 256, draw)); return new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: rough, side: THREE.DoubleSide, ...(Q.maps ? { bumpMap: t, bumpScale: bump } : {}) }); };
let elasticM = null, nylonM = null, printM = null;
// elastic: u runs across the band once, v along it (5 cm to a repeat): puckered cross ribs, lengthwise threads, a sewn edge
const ELASTIC = () => (elasticM ||= cloth(g => {
  const r = dice(7); g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, y, 256, 2); g.fillStyle = 'rgba(255,255,255,.42)'; g.fillRect(0, y + 4, 256, 2); }
  for (let x = 0; x < 256; x += 4) { g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.16})`; g.fillRect(x, 0, 1, 256); }
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.16})`; g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 2); }
  for (const x of [0, 246]) { g.fillStyle = 'rgba(30,24,12,.42)'; g.fillRect(x, 0, 10, 256); } // the selvedge
  g.fillStyle = 'rgba(38,58,36,.62)'; for (const x of [22, 228]) for (let y = 0; y < 256; y += 8) g.fillRect(x, y, 6, 6); // a line of green stitching inside it
}, 0.95, 1.6));
// heavy pack nylon, 3 cm to a repeat
const NYLON = () => (nylonM ||= cloth(g => {
  const r = dice(3); g.fillStyle = '#8f8f8f'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const over = (x + y) % 2, l = 190 + r() * 55 - (over ? 0 : 34); g.fillStyle = `rgb(${l},${l},${l})`; if (over) g.fillRect(x * 8, y * 8 + 1, 8, 6); else g.fillRect(x * 8 + 1, y * 8, 6, 8); }
}, 0.88, 1.1));

// name -> [x, y, w, h] on a 1024 sheet
const CELL = { gauze: [0, 0, 512, 320], dressing: [512, 0, 512, 320], seal: [0, 320, 384, 320], card: [384, 320, 256, 320], patch: [640, 320, 384, 256], end: [0, 640, 256, 256], tag: [256, 640, 256, 96], pad: [512, 640, 256, 256], comp: [768, 576, 256, 320], dose: [256, 736, 256, 96] };
function sheet(g) {
  const r = dice(11); g.fillStyle = '#777'; g.fillRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
  const cell = (k, bg, draw) => { const [x, y, w, h] = CELL[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.fillStyle = bg; g.fillRect(0, 0, w, h); draw(w, h); g.restore(); };
  const text = (s, px, x, y, color, weight = 700, max = 999) => { g.fillStyle = color; g.font = `${weight} ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; g.fillText(s, x, y, max); };
  const lines = (x, y, w, n, step, color) => { g.fillStyle = color; for (let i = 0; i < n; i++) g.fillRect(x, y + i * step, w * (0.62 + r() * 0.38), 3); };
  const crinkle = (w, h, n) => { for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, a = r() * 6.28, l = 12 + r() * 60; g.lineWidth = 1 + r() * 3; for (const [c, o] of [['255,255,255', 0], ['0,0,0', 2]]) { g.strokeStyle = `rgba(${c},${0.05 + r() * 0.13})`; g.beginPath(); g.moveTo(x + o, y + o); g.lineTo(x + o + Math.cos(a) * l, y + o + Math.sin(a) * l); g.stroke(); } } };
  const crimp = (w, h) => { for (const x of [0, w - 26]) for (let q = 0; q < 26; q += 5) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + q, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + q + 2, 0, 2, h); } }; // the heat-sealed ends, and a notch to tear from
  const cross = (x, y, s, color) => { g.fillStyle = color; g.fillRect(x - s / 6, y - s / 2, s / 3, s); g.fillRect(x - s / 2, y - s / 6, s, s / 3); };
  cell('gauze', '#b9b09a', (w, h) => { crinkle(w, h, 90); text('COMPRESSED', 58, w / 2, 82, '#22281d', 700, w - 130); text('GAUZE', 78, w / 2, 150, '#22281d'); g.fillStyle = '#3d5a3c'; g.fillRect(50, 196, w - 100, 8); text('Z-FOLD  ·  STERILE  ·  1 EA', 32, w / 2, 232, '#2c3326', 600); lines(120, 262, 270, 3, 12, 'rgba(40,44,34,.55)'); crimp(w, h); });
  cell('dressing', '#59633f', (w, h) => { crinkle(w, h, 90); g.fillStyle = '#d8d2bd'; g.fillRect(56, 44, w - 112, 150); text('TRAUMA DRESSING', 56, w / 2, 92, '#22281d', 700, w - 140); text('6 IN  ·  STERILE', 38, w / 2, 152, '#3a4331', 600); lines(80, 222, 350, 4, 14, 'rgba(226,220,196,.6)'); crimp(w, h); });
  cell('seal', '#8d9291', (w, h) => { crinkle(w, h, 120); g.fillStyle = '#26566a'; g.fillRect(30, 30, w - 60, 92); text('CHEST SEAL', 54, w / 2, 78, '#eceae2', 700, w - 110); g.strokeStyle = '#2b3437'; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, 208, 66, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, 208, 40, 0, 7); g.stroke(); text('VENTED', 26, w / 2, 208, '#2b3437', 600); crimp(w, h); });
  cell('card', '#c9c3ad', (w, h) => { text('CASUALTY CARD', 32, w / 2, 28, '#7c1f18', 700, w - 36); g.fillStyle = '#7c1f18'; g.fillRect(12, 46, w - 24, 4); lines(18, 64, 200, 4, 13, 'rgba(30,30,28,.6)'); g.strokeStyle = 'rgba(30,30,28,.7)'; g.lineWidth = 3; for (const x of [70, 186]) { g.beginPath(); g.arc(x, 150, 15, 0, 7); g.moveTo(x, 165); g.lineTo(x, 232); g.moveTo(x - 34, 186); g.lineTo(x + 34, 186); g.moveTo(x, 232); g.lineTo(x - 20, 282); g.moveTo(x, 232); g.lineTo(x + 20, 282); g.stroke(); } lines(18, 296, 210, 2, 11, 'rgba(30,30,28,.6)'); });
  cell('patch', '#2e4a33', (w, h) => { g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 1500; i++) g.fillRect(r() * w, r() * h, 2, 2); g.strokeStyle = '#cfc8ae'; g.lineWidth = 7; g.setLineDash([15, 7]); g.strokeRect(14, 14, w - 28, h - 28); g.setLineDash([]); cross(92, h / 2, 118, '#d6d0b8'); text('FIRST', 82, 256, 84, '#d6d0b8', 700, 190); text('AID', 82, 256, 158, '#d6d0b8', 700, 190); text('IFAK  SB-07', 30, 256, 212, '#b9b294', 600); });
  cell('end', '#a8946c', (w, h) => { g.lineWidth = 3; for (let a = 0; a < 6.283 * 15; a += 0.05) { const q = 22 + a / (6.283 * 15) * 104; g.strokeStyle = `rgba(${a % 6.283 < 3 ? '58,46,22' : '40,32,14'},${0.55 + Math.sin(a * 3.7) * 0.2})`; g.beginPath(); g.arc(w / 2, h / 2, q, a, a + 0.07); g.stroke(); } for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,245,215'},${r() * 0.2})`; g.fillRect(r() * w, r() * h, 2, 2); } g.fillStyle = '#2e2718'; g.beginPath(); g.arc(w / 2, h / 2, 20, 0, 7); g.fill(); }); // a rolled band from its end
  cell('tag', '#d6d3c8', (w, h) => { text('TIME', 58, 74, h / 2 + 2, '#16181a'); g.strokeStyle = '#16181a'; g.lineWidth = 4; g.strokeRect(136, 16, 106, 64); });
  cell('pad', '#cfc9b8', (w, h) => { for (let y = 0; y < h; y += 7) for (let x = 0; x < w; x += 7) { g.fillStyle = `rgba(80,72,52,${0.1 + r() * 0.16})`; g.fillRect(x, y, 3, 3); } });
  cell('comp', '#4f5a3a', (w, h) => { crinkle(w, h, 80); g.fillStyle = '#d8d2bd'; g.fillRect(20, 36, w - 40, 128); text('COMPRESSION', 40, w / 2, 76, '#22281d', 700, w - 72); text('BANDAGE', 48, w / 2, 126, '#22281d', 700, w - 72); text('ELASTIC  ·  4 IN', 28, w / 2, 192, '#d8d2bd', 600); lines(40, 220, 170, 5, 13, 'rgba(226,220,196,.55)'); });
  cell('dose', '#d3cfbf', (w, h) => { g.fillStyle = '#2d5d49'; g.fillRect(0, 0, w, 26); text('AUTO-INJECTOR', 38, w / 2, 58, '#22281d', 700, w - 16); });
}
const PRINT = () => { if (!printM) { const t = picture(canvas(1024, 1024, sheet)); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; printM = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.55, metalness: 0.05 }); } return printM; };

// ---------- shapes ----------
const uvs = (g, f) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, ...f(p.getX(i), p.getY(i), p.getZ(i), u.getX(i), u.getY(i))); return g; };
// seen from above, x right and z toward you: the cell stretched over w by d
const onto = (g, name, w, d) => { const [a, b, cw, ch] = CELL[name], in1 = v => Math.min(0.995, Math.max(0.005, v)); return uvs(g, (x, y, z) => [(a + in1(x / w + 0.5) * cw) / 1024, 1 - (b + in1(z / d + 0.5) * ch) / 1024]); };
const flat = (name, w, d) => onto(new THREE.PlaneGeometry(w, d).rotateX(-H), name, w, d);
// cloth laid over a shape in metres, from whichever side each triangle faces
function drape(g, scale = 1 / 0.03) {
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c); const X = Math.abs(b.x), Y = Math.abs(b.y), Z = Math.abs(b.z); for (let k = i; k < i + 3; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), [u, v] = X >= Y && X >= Z ? [z, y] : Y >= Z ? [x, z] : [x, y]; uv.set([u * scale, v * scale], k * 2); } }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const smoothed = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5); g.computeVertexNormals(); return g; };
// a soft box: round corners, a top that swells by `puff`, and the creases of cloth with something in it
function pillow(w, h, d, r, puff, n = 1, flatFoot = true) {
  const g = new THREE.BoxGeometry(w, h, d, Math.round(26 * n), 5, Math.round(18 * n)), p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3(), R = Math.min(r, h / 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); q.set(Math.max(r - w / 2, Math.min(w / 2 - r, v.x)), Math.max(R - h / 2, Math.min(h / 2 - R, v.y)), Math.max(r - d / 2, Math.min(d / 2 - r, v.z)));
    const o = v.clone().sub(q), l = Math.hypot(o.x / r, o.y / R, o.z / r) || 1; if (l > 1 || Math.abs(v.y) >= h / 2 - 1e-6) v.copy(q).add(o.divideScalar(Math.max(l, 1)));
    const a = v.x / w * 2, b = v.z / d * 2, up = v.y / h + 0.5, s = (1 - a * a) * (1 - b * b), wr = Math.sin(v.x * 95 + v.z * 40) * Math.sin(v.z * 130 - v.x * 30) * 0.0007;
    if (up > 0.5 || !flatFoot) v.y += (up - 0.5) * 2 * (puff * s + wr); v.x *= 1 + 0.02 * Math.sin(up * Math.PI) * (1 - b * b); v.z *= 1 + 0.03 * Math.sin(up * Math.PI) * (1 - a * a); p.setXYZ(i, v.x, v.y, v.z);
  }
  return smoothed(g);
}
// a rounded frame w by d and h tall, `t` thick, its foot at y 0: the walls of the pouch
function walls(w, d, h, t, r) {
  const box = (s, a, b, q) => { s.moveTo(q - a, -b); s.lineTo(a - q, -b); s.absarc(a - q, q - b, q, -H, 0); s.lineTo(a, b - q); s.absarc(a - q, b - q, q, 0, H); s.lineTo(q - a, b); s.absarc(q - a, b - q, q, H, Math.PI); s.lineTo(-a, q - b); s.absarc(q - a, q - b, q, Math.PI, Math.PI + H); return s; };
  const s = box(new THREE.Shape(), w / 2 - 0.002, d / 2 - 0.002, r); s.holes.push(box(new THREE.Path(), w / 2 - t, d / 2 - t, r - t / 2));
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 0.004, steps: 4, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 8 }); g.translate(0, 0, 0.002).rotateX(-H);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.sin(Math.PI * Math.min(1, Math.max(0, p.getY(i) / h))) * 0.0028; p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * k); p.setZ(i, p.getZ(i) + Math.sign(p.getZ(i)) * k); }
  return smoothed(g);
}
// a sealed packet: full in the middle, crimped flat at both ends, creased; printed on top
function packet(name, w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d, 14, 1, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.abs(x / w * 2), b = Math.abs(z / d * 2); p.setY(i, p.getY(i) * Math.max(0.08, (1 - Math.max(0, a - 0.55) ** 2 * 4.6) * (1 - b ** 6 * 0.7)) + Math.sin(x * 210 + z * 90) * Math.sin(z * 160) * h * 0.035); }
  g.computeVertexNormals(); return onto(g, name, w, d);
}
// a band of cloth `w` wide along a path of [x, y, z], lying across `side`
function band(pts, w, side = [0, 0, 1], v = 1 / 0.05) {
  const P = [], U = [], I = []; let l = 0;
  pts.forEach((p, i) => { if (i) l += Math.hypot(...p.map((q, k) => q - pts[i - 1][k])); for (const s of [-1, 1]) { P.push(...p.map((q, k) => q + side[k] * s * w / 2)); U.push((s + 1) / 2, l * v); } if (i) { const o = i * 2; I.push(o - 2, o - 1, o, o - 1, o + 1, o); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// webbing: a strap w by t by l along x, sewn on
const strap = (l, w, t = 0.0022) => drape(new THREE.BoxGeometry(l, t, w), 1 / 0.02);

// ---------- the bandage ----------
// a rolled elastic band about y: r its radius, h its width. The outside is a spiral, so the last turn has an edge
function rollOf(k, r, h, m = new THREE.Matrix4()) {
  const n = 40, pts = []; for (let i = 0; i <= n; i++) { const a = i / n * 6.283, q = r * (0.95 + 0.05 * i / n); pts.push([Math.cos(a) * q, 0, Math.sin(a) * q]); }
  k.own(ELASTIC(), TAN, band(pts, h, [0, 1, 0]).applyMatrix4(m));
  for (const s of [-1, 1]) k.own(PRINT(), 0xffffff, onto(new THREE.CylinderGeometry(r * 0.975, r * 0.975, 0.001, 28), 'end', r * 2, r * 2).rotateX(s < 0 ? Math.PI : 0).translate(0, s * h * 0.485, 0).applyMatrix4(m));
}
// two small toothed clips that hold the end down
const clip = (k, x, y, z, ry = 0) => k.add(C.steel, new THREE.BoxGeometry(0.007, 0.0016, 0.02), x, y, z, 0, ry).add(C.dark, new THREE.BoxGeometry(0.009, 0.0024, 0.0035), x, y, z - 0.008, 0, ry).add(C.dark, new THREE.BoxGeometry(0.009, 0.0024, 0.0035), x, y, z + 0.008, 0, ry);
export function bandageModel() { // on the ground: the roll with its end pulled out, beside one still in its packet
  const k = kit(), r = 0.036, w = 0.062; rollOf(k, r, w, new THREE.Matrix4().makeRotationX(H).setPosition(-0.045, r, 0));
  const tail = []; for (let i = 0; i <= 12; i++) { const q = i / 12; tail.push([-0.045 - q * 0.075, 0.0012 + Math.sin(q * 7) * 0.0025 * q + q ** 5 * 0.006, 0.004 * q]); } k.own(ELASTIC(), TAN, band(tail, w)); clip(k, -0.108, 0.0045, -0.012); clip(k, -0.108, 0.0045, 0.018);
  k.own(PRINT(), FOIL, packet('comp', 0.075, 0.03, 0.094), 0.043, 0.016, -0.022, 0, -0.28);
  return k.done();
}
export const rollModel = (r = 0.03, w = 0.055) => { const k = kit(); rollOf(k, r, w); return k.done(); }; // about y
export const stripModel = () => { const k = kit(); k.own(ELASTIC(), TAN, band([[0, 0, -0.5], [0, 0, 0.5]], 0.053, [1, 0, 0], 0.7)); return k.done(); }; // a taut length of it along z, 1 m, to be scaled
export const clipModel = () => { const k = kit(); for (const z of [-0.013, 0.013]) clip(k, 0, 0, z); return k.done(); };
// a band wound up a limb that lies along y, each turn half over the one before; it's drawn as far as you've wound it.
// R(y, angle): the limb's radius. -> { mesh, turn(n): show n turns, end(n): where the band leaves the arm: [angle, y, radius] }
export function windings(turns, R, w = 0.055, pitch = 0.019) {
  const N = 40, J = 6, P = [], U = [], CL = [], I = [], total = Math.round(turns * N), th = 0.0016, base = new THREE.Color(TAN), at = i => { const a = i / N * 6.283; return [a, i / N * pitch + Math.sin(a * 0.9 + 1) * 0.0022]; };
  for (let i = 0; i <= total; i++) {
    const [a, y0] = at(i), under = Math.min(w / pitch, i / N);
    for (let j = -1; j <= J; j++) { // j -1: the edge turned down, so the band has a thickness
      const q = Math.max(0, j) / J, y = y0 + q * w, lap = Math.max(0, Math.min(under, (w - q * w) / pitch)), rad = R(y, a) + th * (0.6 + lap) - (j < 0 ? th * 1.4 : 0) + Math.sin(a * 5 + y * 160) * 0.0005;
      P.push(Math.cos(a) * rad, y, Math.sin(a) * rad); U.push(j < 0 ? 0.01 : q, a); const s = j < 0 ? 0.35 : q > 0.3 && q < 0.45 ? 0.72 : 1; CL.push(base.r * s, base.g * s, base.b * s);
      if (i && j >= 0) { const o = i * (J + 2) + j, b = o - J - 2; I.push(b, b + 1, o, b + 1, o + 1, o); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(CL, 3)); g.setIndex(I); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, ELASTIC()); mesh.frustumCulled = false;
  return { mesh, turn: n => g.setDrawRange(0, Math.max(0, Math.min(total, Math.floor(n * N))) * (J + 1) * 6), end: n => { const [a, y] = at(n * N); return [a, y + w / 2, R(y + w / 2, a) + th * 2]; } };
}

// ---------- the medkit ----------
const W = 0.23, D = 0.155, BASE = 0.05, LID = 0.026;
const cylX = (k, color, r, l, x, y, z, seg = 12) => k.cyl(color, r, r, l, x, y, z, 0, 0, H, seg);
// zip tape and teeth round the mouth of one half, at height y; none across the hinge. fine: every tooth, for close up
function zip(k, y, fine, dz = 0) {
  const a = W / 2 - 0.0015, b = D / 2 - 0.0015, r = 0.02, path = [[-a, -b + r]]; path.push([-a, b - r]); for (let i = 1; i <= 6; i++) { const q = i / 6 * H; path.push([-a + r - Math.cos(q) * r, b - r + Math.sin(q) * r]); } path.push([a - r, b]); for (let i = 1; i <= 6; i++) { const q = i / 6 * H; path.push([a - r + Math.sin(q) * r, b - r + Math.cos(q) * r]); } path.push([a, -b + r]);
  k.own(NYLON(), 0x23241d, band(path.map(([x, z]) => [x * 1.012, y, z * 1.018 + dz]), 0.0075, [0, 1, 0]));
  if (!fine) return;
  for (let i = 1; i < path.length; i++) { const [x0, z0] = path[i - 1], [x1, z1] = path[i], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 0.0045)); for (let q = 0; q < n; q++) { const t = (q + 0.5) / n; k.add(C.brass, new THREE.BoxGeometry(0.0022, 0.003, 0.0028), (x0 + (x1 - x0) * t) * 1.018, y, (z0 + (z1 - z0) * t) * 1.024 + dz, 0, -Math.atan2(z1 - z0, x1 - x0)); } }
}
// trauma shears lying along x, handles to the right
function shears(k, x, y, z) {
  const blade = (s, c) => { const q = new THREE.Shape([[0, -0.004], [-0.05, -0.0015], [-0.053, 0.002], [0, 0.005]].map(p => new THREE.Vector2(...p))); k.add(c, new THREE.ExtrudeGeometry(q, { depth: 0.0016, bevelEnabled: false }).rotateX(H), x, y - s * 0.001, z, 0, s * 0.045); };
  blade(-1, C.steel); blade(1, 0x74787b); k.cyl(C.dark, 0.0032, 0.0032, 0.005, x - 0.001, y, z, 0, 0, 0, 10);
  for (const s of [-1, 1]) { k.rod(C.black, [x, y, z], [x + 0.02, y, z + s * 0.008], 0.0032, 8); k.add(C.black, new THREE.TorusGeometry(0.0115, 0.0032, 8, 20).scale(1.35, 1, 1).rotateX(H), x + 0.034, y, z + s * 0.0125, 0, -s * 0.18); }
}
// a windlass tourniquet, folded: black strap, rod in its clip, the white time tag
function tourniquet(k, x, y, z, l = 0.1) {
  for (let i = 0; i < 3; i++) k.own(NYLON(), 0x1d1e1f, strap(l - i * 0.004, 0.026, 0.003), x + i * 0.001, y + i * 0.0032 - 0.003, z);
  k.own(NYLON(), 0x9a2d20, strap(0.013, 0.0262, 0.0032), x + l / 2 - 0.004, y + 0.0036, z); // the red tip
  k.round(C.black, 0.05, 0.004, 0.03, 0.0015, x - 0.006, y + 0.007, z); cylX(k, 0x2b2d2f, 0.0038, 0.078, x - 0.006, y + 0.0125, z, 10); // plate and windlass
  for (const s of [-1, 1]) k.round(C.black, 0.007, 0.011, 0.012, 0.002, x - 0.006 + s * 0.024, y + 0.011, z);
  k.own(PRINT(), FOIL, flat('tag', 0.022, 0.012), x + 0.034, y + 0.0062, z);
}
// how light it gets down in the pouch
const deep = y0 => (x, y, z) => 0.42 + 0.58 * Math.min(1, Math.max(0, (y - 0.006) / y0)) * (0.75 + 0.25 * Math.min(1, (D / 2 - Math.abs(z)) / 0.02));
function pouchBase(k, fine) {
  k.own(NYLON(), COYOTE, drape(walls(W, D, BASE, 0.007, 0.02)), 0, 0, 0, 0, 0, 0, (x, y, z) => (Math.abs(x) < W / 2 - 0.004 && Math.abs(z) < D / 2 - 0.004 && y < BASE - 0.003 ? 0.35 + y / BASE * 0.4 : 0.72 + 0.28 * Math.min(1, y / 0.02)));
  k.own(NYLON(), LINING, drape(new THREE.BoxGeometry(W - 0.01, 0.004, D - 0.01, 8, 1, 6)), 0, 0.005, 0, 0, 0, 0, () => 0.55);
  zip(k, BASE - 0.005, fine);
  for (const s of [-1, 1]) { // webbing round the sides, a D-ring on the right and a grab handle on the left
    k.own(NYLON(), WEB, drape(new THREE.BoxGeometry(0.0022, 0.02, D * 0.7), 1 / 0.02), s * (W / 2 + 0.003), BASE * 0.42, 0);
    for (const z of [-0.036, 0, 0.036]) k.own(NYLON(), 0x3e3522, new THREE.BoxGeometry(0.0026, 0.019, 0.0024), s * (W / 2 + 0.0033), BASE * 0.42, z);
  }
  k.own(NYLON(), WEB, strap(W * 0.78, 0.02).rotateX(H), 0, BASE * 0.42, D / 2 + 0.003); for (const x of [-0.07, -0.035, 0, 0.035, 0.07]) k.own(NYLON(), 0x3e3522, new THREE.BoxGeometry(0.0024, 0.019, 0.0028), x, BASE * 0.42, D / 2 + 0.0034);
}
function stores(k) { // what stays in the pouch: two packets of gauze, a chest seal behind them, a rolled band, gloves
  k.own(PRINT(), FOIL, packet('gauze', 0.088, 0.022, 0.058), -0.06, 0.03, 0.036, 0.1, 0.05, 0, deep(0.034)).own(PRINT(), 0xe6e2d6, packet('gauze', 0.088, 0.02, 0.056), -0.062, 0.029, -0.026, 0.05, -0.04, 0, deep(0.034));
  k.own(PRINT(), FOIL, packet('seal', 0.062, 0.012, 0.062), 0.076, 0.016, -0.036, 0.1, 0.12, 0, deep(0.02));
  rollOf(k, 0.017, 0.05, new THREE.Matrix4().makeRotationZ(H).setPosition(0.012, 0.026, -0.05));
  const glove = (x, z, a) => k.own(NYLON(), 0x2d3f55, drape(pillow(0.05, 0.012, 0.03, 0.006, 0.004, 0.4), 1 / 0.2), x, 0.016, z, 0, a, 0, () => 0.8); glove(0.082, 0.05, 0.25);
}
// the three things you take out, each about its own middle as it lies in the pouch
export const TAKE = [[0.014, 0.031, 0.034], [0.014, 0.034, -0.004], [0.076, 0.036, 0.012]];
const takeOut = [
  k => k.own(PRINT(), FOIL, packet('dressing', 0.066, 0.024, 0.05), 0, 0, 0, 0.05, 0.06),
  k => { rollOf(k, 0.016, 0.052, new THREE.Matrix4().makeRotationZ(H)); clip(k, 0.012, 0.0162, 0); },
  k => { cylX(k, 0xc9c4b2, 0.0095, 0.062, 0, 0, 0, 16); cylX(k, C.amber, 0.0102, 0.014, 0.036, 0, 0, 16); cylX(k, 0x2d5d49, 0.0098, 0.008, -0.034, 0, 0, 16); k.own(PRINT(), FOIL, onto(new THREE.CylinderGeometry(0.0098, 0.0098, 0.05, 16, 1, true, -0.9, 1.8).rotateX(0).rotateZ(H).rotateX(0), 'dose', 0.05, 0.016)); },
];
function pouchLid(k, fine) { // about its hinge, lying shut over +z: out is up
  const z = D / 2;
  k.own(NYLON(), COYOTE, drape(pillow(W, LID, D, 0.02, 0.006)), 0, LID / 2, z, 0, 0, 0, (x, y) => 0.8 + 0.2 * Math.min(1, y / 0.02));
  zip(k, 0.005, fine, z);
  for (const q of [-0.05, 0.05]) { k.own(NYLON(), WEB, strap(W - 0.03, 0.021), 0, LID + 0.004, z + q, q > 0 ? 0.09 : -0.09); for (const x of [-0.085, -0.051, -0.017, 0.017, 0.051, 0.085]) k.own(NYLON(), 0x3e3522, new THREE.BoxGeometry(0.0026, 0.0028, 0.02), x, LID + 0.0043, z + q, q > 0 ? 0.09 : -0.09); } // webbing, bar-tacked
  k.own(NYLON(), 0x1f2a20, drape(new THREE.BoxGeometry(0.098, 0.0024, 0.062)), 0, LID + 0.0065, z).own(PRINT(), FOIL, flat('patch', 0.092, 0.057), 0, LID + 0.0079, z);
  const h = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; h.push([-Math.cos(a) * 0.036, LID * 0.5 + Math.sin(a) * 0.0, 0.0 - Math.sin(a) * 0.024]); } k.own(NYLON(), WEB, band(h, 0.017, [0, 1, 0])); // the grab handle, on the hinge side
}
function lidStores(k) { // sewn inside the lid: shears, a tourniquet and a pen under elastic loops, and a card in a mesh pocket
  const z = D / 2, under = new THREE.Matrix4().makeRotationX(Math.PI).setPosition(0, -0.0005, z);
  k.moved(under, inner => { // built face up, then turned over
  inner.own(NYLON(), LINING, drape(new THREE.BoxGeometry(W - 0.018, 0.0015, D - 0.018)), 0, 0, 0);
  shears(inner, -0.028, 0.008, 0.045); tourniquet(inner, -0.042, 0.006, 0.002); cylX(inner, C.black, 0.0045, 0.085, -0.045, 0.006, -0.034, 10); cylX(inner, 0x8a8d8a, 0.0047, 0.02, -0.077, 0.006, -0.034, 10);
  for (const [x, q, l] of [[-0.055, 0.045, 0.03], [-0.082, 0.002, 0.036], [-0.004, 0.002, 0.036], [-0.045, -0.034, 0.02]]) inner.own(ELASTIC(), 0x55583f, band([[x, 0, q - l / 2], [x, 0.0085, q - l / 2 + 0.003], [x, 0.0105, q], [x, 0.0085, q + l / 2 - 0.003], [x, 0, q + l / 2]], 0.014, [1, 0, 0]));
  inner.own(PRINT(), FOIL, flat('card', 0.058, 0.076), 0.064, 0.003, 0.008, 0, 0.04).own(NYLON(), WEB, strap(0.078, 0.009), 0.064, 0.0045, -0.012).own(NYLON(), WEB, drape(new THREE.BoxGeometry(0.004, 0.003, 0.09)), 0.103, 0.002, 0.018).own(NYLON(), WEB, drape(new THREE.BoxGeometry(0.004, 0.003, 0.09)), 0.025, 0.002, 0.018);
  inner.own(NYLON(), 0x4a4d3a, drape(new THREE.BoxGeometry(0.078, 0.003, 0.05)), 0.064, 0.0035, 0.038);
  });
}
const piece = f => { const k = kit(); f(k); return k.done(); };
// the pouch that opens: { base, lid (turn it about x), take: [the things you use] }
export const medkitParts = () => ({ base: piece(k => { pouchBase(k, true); stores(k); }), lid: piece(k => { pouchLid(k, true); lidStores(k); }), take: takeOut.map(piece) });
// shut, in one piece, its foot at y 0: a tourniquet strapped to the front, ready to grab
export const medkitModel = () => piece(k => {
  pouchBase(k, false); k.moved(new THREE.Matrix4().makeTranslation(0, BASE, -D / 2), q => pouchLid(q, false));
  k.moved(new THREE.Matrix4().makeRotationX(H).setPosition(0, BASE * 0.62, D / 2 + 0.009), q => tourniquet(q, 0, 0, 0, 0.12));
});
export const MED = { W, D, BASE, LID };
