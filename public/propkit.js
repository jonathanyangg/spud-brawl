// The kit the small props are made with (loot, chests, grenades, vehicles, parachutes). Everything shares two materials:
// PAINT, a photo of scuffed painted metal coloured per vertex, and LABELS, one sheet of printed markings. So however
// detailed a prop is, it costs about two draw calls. All designs and markings are our own.
//   const k = kit();  k.box(C.olive, w, h, d, x, y, z, rx, ry, rz);  k.label('supply', w, h, x, y, z, rx, ry, rz);  k.done()
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { surface } from './surfaces.js';

// paint colours, as you'd pick them on screen
export const C = { olive: 0x59613f, drab: 0x6b6a4c, tan: 0x9c8a66, black: 0x1f2123, rubber: 0x171717, steel: 0x8b8f92, dark: 0x3a3e41, brass: 0xb08a45, red: 0x9c2f24, amber: 0xc98a2b, green: 0x3f7a4a, blue: 0x3f6787, white: 0xd8d6cd, wood: 0x7d5f40, canvas: 0x8c8262, orange: 0xc7622a };
let paintM = null, softM = null, labelM = null;
// scuffed paint and metal; and the same without the shine, for cloth, rubber and card
export const PAINT = () => { if (!paintM) { paintM = surface('prop_paint', 'steel', { tile: 1, metal: 0.25, rough: 0.8, bump: 0.7, lift: 1.25 }); paintM.vertexColors = true; } return paintM; };
export const SOFT = () => (softM ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }));

// ---------- printed markings: name -> [x, y, w, h] on a 1024 sheet ----------
const CELL = { supply: [0, 0, 512, 160], drop: [0, 160, 512, 96], light: [512, 0, 512, 160], shells: [512, 160, 512, 160], heavy: [512, 320, 512, 160], rockets: [512, 480, 512, 160], cross: [0, 256, 256, 256], aid: [256, 256, 256, 96], gauze: [256, 352, 256, 128], hazard: [0, 512, 512, 64], frag: [0, 576, 256, 96], stun: [256, 576, 256, 96], flash: [0, 672, 256, 96], he: [256, 672, 256, 96], farm: [512, 640, 512, 128], arrow: [0, 768, 128, 128], spud: [128, 768, 256, 256], serial: [384, 768, 384, 64], warn: [384, 832, 192, 192], list: [592, 840, 256, 176] };
function sheet() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (cell, lines, color) => { const [x, y, w, h] = CELL[cell]; g.fillStyle = color; for (const [s, px, dy, weight = 700] of lines) { g.font = `${weight} ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; g.fillText(s, x + w / 2, y + h * dy, w - 12); } };
  text('supply', [['SUPPLY', 112, 0.42], ['SPUD BRAWL  ·  FIELD STORES', 32, 0.88, 600]], 'rgba(226,220,196,.92)'); text('drop', [['AIR DROP WING  SB-07', 58, 0.52]], 'rgba(226,220,196,.9)');
  for (const [k, a, b, col] of [['light', 'LIGHT', '30 RDS  BALL', '#e3b93a'], ['shells', 'SHELLS', '12 GA  ·  8 CT', '#e8ddc4'], ['heavy', 'HEAVY', '10 RDS  LONG RANGE', '#8fcf8f'], ['rockets', 'ROCKETS', 'HE  ·  2 EA', '#e0cfa0']]) text(k, [[a, 96, 0.4], [b, 38, 0.86, 600]], col);
  { const [x, y] = CELL.cross; g.fillStyle = '#2f7a48'; g.beginPath(); g.arc(x + 128, y + 128, 120, 0, 7); g.fill(); g.fillStyle = '#f0eee4'; g.fillRect(x + 98, y + 40, 60, 176); g.fillRect(x + 40, y + 98, 176, 60); }
  text('aid', [['FIRST AID', 62, 0.52]], '#2f6b42'); text('gauze', [['FIELD DRESSING', 38, 0.3], ['STERILE  ·  TEAR HERE', 22, 0.7, 600]], '#3d5a45');
  { const [x, y, w, h] = CELL.hazard; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#d6a02c'; g.fillRect(x, y, w, h); g.fillStyle = '#1b1b1b'; for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(x + i * 64, y + h); g.lineTo(x + i * 64 + 32, y + h); g.lineTo(x + i * 64 + 32 + h, y); g.lineTo(x + i * 64 + h, y); g.fill(); } g.restore(); }
  text('frag', [['FRAG  M7', 50, 0.36], ['DELAY 1.7 SEC', 26, 0.8, 600]], '#e3c15a'); text('stun', [['STUN', 58, 0.4], ['NON-LETHAL', 26, 0.86, 600]], '#e8eef2'); text('flash', [['FLASH', 58, 0.4], ['LOOK AWAY', 26, 0.86, 600]], '#26343d'); text('he', [['HE', 84, 0.54]], '#e3c15a');
  text('list', [['CONTENTS', 40, 0.14], ['1  WEAPON, CLEANED', 24, 0.38, 600], ['1  AMMUNITION, BOXED', 24, 0.58, 600], ['1  DRESSING, STERILE', 24, 0.78, 600]], '#33372a');
  text('farm', [['MASH FARM', 92, 0.54]], '#ece6d4'); text('serial', [['SB-07 / 4471-A', 44, 0.54, 600]], 'rgba(226,220,196,.85)');
  { const [x, y] = CELL.arrow; g.fillStyle = 'rgba(226,220,196,.9)'; g.beginPath(); g.moveTo(x + 64, y + 10); g.lineTo(x + 114, y + 64); g.lineTo(x + 80, y + 64); g.lineTo(x + 80, y + 118); g.lineTo(x + 48, y + 118); g.lineTo(x + 48, y + 64); g.lineTo(x + 14, y + 64); g.fill(); }
  { const [x, y] = CELL.spud; g.strokeStyle = g.fillStyle = 'rgba(226,220,196,.92)'; g.lineWidth = 12; g.beginPath(); g.arc(x + 128, y + 128, 114, 0, 7); g.stroke(); g.beginPath(); g.ellipse(x + 128, y + 128, 74, 52, -0.45, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; for (const [a, b] of [[-30, 6], [8, -18], [34, 12], [-4, 24]]) { g.beginPath(); g.arc(x + 128 + a, y + 128 + b, 6, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; }
  { const [x, y] = CELL.warn; g.fillStyle = '#d6a02c'; g.beginPath(); g.moveTo(x + 96, y + 14); g.lineTo(x + 184, y + 172); g.lineTo(x + 8, y + 172); g.fill(); g.fillStyle = '#1b1b1b'; g.fillRect(x + 87, y + 66, 18, 58); g.fillRect(x + 87, y + 136, 18, 18); }
  // years of handling: the print has worn through in specks
  g.globalCompositeOperation = 'destination-out'; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5200; i++) { g.globalAlpha = r() * 0.8; g.fillRect(r() * 1024, r() * 1024, 1 + r() * 3, 1 + r() * 3); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const LABELS = () => (labelM ||= new THREE.MeshStandardMaterial({ map: sheet(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.8 }));

const M4 = new THREE.Matrix4(), E = new THREE.Euler(), col = new THREE.Color();
const place = (g, x, y, z, rx, ry, rz) => g.applyMatrix4(M4.makeRotationFromEuler(E.set(rx, ry, rz)).setPosition(x, y, z));
// lay the scuffs out in metres, from whichever side each triangle faces
function lay(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c); const X = Math.abs(b.x), Y = Math.abs(b.y), Z = Math.abs(b.z);
    for (let k = i; k < i + 3; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), [u, v] = X >= Y && X >= Z ? [z, y] : Y >= Z ? [x, z] : [x, y]; uv[k * 2] = u * 1.6; uv[k * 2 + 1] = v * 1.6; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
export function kit() {
  const paint = [], soft = [], labels = [], more = new Map(); // more: material -> geometries, for props with a cloth or print of their own
  const push = (list, color, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    lay(g); const n = g.attributes.position.count, c = new Float32Array(n * 3); col.set(color); for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.morphAttributes = {}; list.push(g);
  };
  const K = {
    // any geometry, turned (rx, ry, rz) and then moved to (x, y, z). `geo` is used up
    add(color, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { push(paint, color, place(geo, x, y, z, rx, ry, rz)); return K; },
    cloth(color, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { push(soft, color, place(geo, x, y, z, rx, ry, rz)); return K; },
    box: (color, w, h, d, x, y, z, rx, ry, rz) => K.add(color, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz),
    round: (color, w, h, d, r, x, y, z, rx, ry, rz) => K.add(color, new RoundedBoxGeometry(w, h, d, 2, r), x, y, z, rx, ry, rz),
    cyl: (color, r0, r1, h, x, y, z, rx, ry, rz, seg = 14) => K.add(color, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz), // r0: top, r1: bottom
    // points [radius, y] turned about y
    turn: (color, pts, x, y, z, rx, ry, rz, seg = 16) => K.add(color, new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), x, y, z, rx, ry, rz),
    // an outline [z, y] (forward is -z), w wide, rounded by `bevel`, centred on x
    plate(color, pts, w, bevel = 0.01, x = 0, y = 0, z = 0, rx, ry, rz) { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 }); g.translate(0, 0, -w / 2 + bevel); g.rotateY(-Math.PI / 2); return K.add(color, g, x, y, z, rx, ry, rz); },
    // a bar from a to b ([x, y, z]), radius r
    rod(color, a, b, r, seg = 6) { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return K.add(color, g, A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2); },
    ring: (color, R, r, x, y, z, rx, ry, rz, arc = Math.PI * 2) => K.add(color, new THREE.TorusGeometry(R, r, 6, 20, arc), x, y, z, rx, ry, rz),
    // a printed marking, w by h, facing +z before it is turned; put it a millimetre or two off the surface
    label(name, w, h, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      const [a, b, cw, ch] = CELL[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (a + uv.getX(i) * cw) / 1024, 1 - (b + (1 - uv.getY(i)) * ch) / 1024);
      labels.push(place(g, x, y, z, rx, ry, rz).toNonIndexed()); return K;
    },
    // any geometry in a material of the prop's own (it must use vertex colours), keeping its uv. shade(x, y, z): how light it is there, 0..1
    own(m, color, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shade = null) {
      const g = place(geo.index ? geo.toNonIndexed() : geo, x, y, z, rx, ry, rz), p = g.attributes.position, c = new Float32Array(p.count * 3); col.set(color);
      for (let i = 0; i < p.count; i++) { const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; c.set([col.r * k, col.g * k, col.b * k], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      if (!more.has(m)) more.set(m, []); more.get(m).push(g); return K;
    },
    // everything f adds, moved by a matrix afterwards: a part built lying flat and then put in its place
    moved(m, f) { const all = () => [paint, soft, labels, ...more.values()], n = new Map(all().map(l => [l, l.length])); f(K); for (const l of all()) for (let i = n.get(l) || 0; i < l.length; i++) l[i].applyMatrix4(m); return K; },
    // the finished prop: a group of up to three meshes (and one for each material of its own). Call once and `.clone()` the result: the clones share it all
    done() {
      const g = new THREE.Group(), mesh = (list, m, shadow) => { if (!list.length) return; const q = new THREE.Mesh(mergeGeometries(list), m); q.castShadow = shadow; q.receiveShadow = true; g.add(q); };
      mesh(paint, PAINT(), true); mesh(soft, SOFT(), true); mesh(labels, LABELS(), false); for (const [m, list] of more) mesh(list, m, true); return g;
    },
  };
  return K;
}
export { surface };
