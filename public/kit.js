// The map-building kit: the loaded map's collision data, textures, materials and builders.
// Every solid thing is an axis-aligned box; each map in ./maps/ builds itself from these pieces.
import * as THREE from 'three';
import { collectWalls, collectBatches } from './visibility.js';
export const V3 = THREE.Vector3;
export const rand = (a, b) => a + Math.random() * (b - a);

export const VEHICLES = []; // [x, z, yaw, kind]: where the map parks its vehicles
export const boxes = [];   // { min, max } solid boxes of the loaded map
export const SPAWNS = [];  // [x, z] ground spawn points of the loaded map
// every flight of stairs: { foot: [x, z], top: [x, z], y0, y1, via }. Bots and zombies use them to change floors;
// via lists doorway points (outside and inside each door) for stairs that are indoors.
export const STAIRS = [];
// jump pads { x, z, y, tx, tz, ty, arc }: stepping on one throws you onto the spot (tx, ty, tz), peaking `arc` above it
export const PADS = [], PAD_R = 1.2;
// slippery ground (ice): [x0, x1, z0, z1] at ground level
export const ICE = [];
// loot chests for battle royale: [x, z, floor height]. Maps that list none get some placed by the game.
export const CHESTS = [];
// every wall built with wall(), and its openings: dress.js frames them
export const WALLS = [];
export const boxGeo = new THREE.BoxGeometry(1, 1, 1);
export let LIMIT = 32; // inner face of the boundary wall
export function setLimit(n) { LIMIT = n; }

export const world = new THREE.Group();

// ---------- textures ----------
export function canvasTex(size, draw, rx = 1, ry = rx) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; // drawn in sRGB colours
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  return t;
}
export const speckle = (n, color, w = 2, h = w) => (g, s) => { for (let i = 0; i < n; i++) { g.fillStyle = color(); g.fillRect(rand(0, s), rand(0, s), w, rand(h, h * 2)); } };
export const T = {
  grass: () => canvasTex(256, (g, s) => { g.fillStyle = '#6f9b40'; g.fillRect(0, 0, s, s); speckle(2600, () => `hsl(${rand(78, 108)},${rand(32, 52)}%,${rand(27, 44)}%)`, 2, 3)(g, s); }, 72),
  dirt: () => canvasTex(256, (g, s) => { g.fillStyle = '#9b7447'; g.fillRect(0, 0, s, s); speckle(1800, () => `hsla(${rand(25, 38)},${rand(30, 45)}%,${rand(30, 52)}%,.8)`, 2)(g, s); }, 4),
  asphalt: () => canvasTex(256, (g, s) => {
    g.fillStyle = '#5d6166'; g.fillRect(0, 0, s, s);
    speckle(4000, () => `hsl(210,${rand(2, 6)}%,${rand(30, 48)}%)`, 1.5)(g, s);
    g.strokeStyle = 'rgba(30,32,36,.55)'; g.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) { g.beginPath(); let x = rand(0, s), y = rand(0, s); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += rand(-25, 25), y += rand(-25, 25)); g.stroke(); }
  }, 40),
  concrete: () => canvasTex(128, (g, s) => {
    g.fillStyle = '#a9a59c'; g.fillRect(0, 0, s, s);
    speckle(900, () => `hsla(40,${rand(3, 8)}%,${rand(50, 72)}%,.6)`, 2)(g, s);
    g.fillStyle = 'rgba(60,58,52,.25)'; g.fillRect(0, s / 2, s, 2); g.fillRect(s / 2, 0, 2, s / 2); g.fillRect(0, 0, 2, s);
  }),
  ribs: () => canvasTex(128, (g, s) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 10) { g.fillStyle = '#bdbdbd'; g.fillRect(x, 0, 4, s); g.fillStyle = '#efefef'; g.fillRect(x + 4, 0, 1, s); }
    g.fillStyle = 'rgba(80,50,30,.25)'; speckle(120, () => 'rgba(110,60,30,.35)', 3)(g, s);
  }),
  crate: () => canvasTex(128, (g, s) => {
    g.fillStyle = '#b8823f'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 16) { g.fillStyle = y % 32 ? '#ab7535' : '#c08a47'; g.fillRect(0, y, s, 15); g.fillStyle = 'rgba(60,35,10,.35)'; g.fillRect(0, y + 15, s, 1); }
    g.strokeStyle = '#7a4f22'; g.lineWidth = 12; g.strokeRect(6, 6, s - 12, s - 12);
    g.lineWidth = 10; g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.stroke();
  }),
  sand: () => canvasTex(256, (g, s) => {
    g.fillStyle = '#d9b77c'; g.fillRect(0, 0, s, s); speckle(2600, () => `hsl(${rand(32, 42)},${rand(40, 58)}%,${rand(58, 74)}%)`, 2)(g, s);
    g.strokeStyle = 'rgba(150,110,60,.25)'; g.lineWidth = 2;
    for (let y = 8; y < s; y += 22) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x / 20 + y) * 4); g.stroke(); }
  }, 60),
  snow: () => canvasTex(256, (g, s) => { g.fillStyle = '#e9eef2'; g.fillRect(0, 0, s, s); speckle(2200, () => `hsl(205,${rand(10, 30)}%,${rand(80, 96)}%)`, 3)(g, s); }, 60),
  planks: (rx, ry) => canvasTex(128, (g, s) => {
    g.fillStyle = '#c99a5b'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 32) { g.fillStyle = `hsl(32,${rand(38, 48)}%,${rand(50, 58)}%)`; g.fillRect(x, 0, 31, s); g.fillStyle = 'rgba(70,40,12,.4)'; g.fillRect(x + 31, 0, 1, s); }
  }, rx, ry),
};
const mats = new Map();
export const lambert = (key, opts) => { if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial(typeof opts === 'function' ? opts() : opts)); return mats.get(key); };

// ---------- builders ----------
// Boxes often share a face exactly (a wall's end against another wall, a floor flush with a wall's top). Two faces in
// the same place flicker through each other as you move, so each box is drawn a hair bigger than it is (2 to 12 mm,
// different for each box) and shared faces end up a millimetre or more apart. Collision uses the real size.
let grow = 0;
export function addBox(x, z, w, d, h, y, mat, solid = true) {
  const m = new THREE.Mesh(boxGeo, mat), g = 0.002 + ((grow++ * 0.6180339887) % 1) * 0.01;
  m.scale.set(w + 2 * g, h + 2 * g, d + 2 * g); m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true; world.add(m);
  if (solid) boxes.push({ min: new V3(x - w / 2, y, z - d / 2), max: new V3(x + w / 2, y + h, z + d / 2) });
  return m;
}
export const crate = (x, z, y = 0, s = 2) => addBox(x, z, s, s, s, y, lambert('crate', () => ({ map: T.crate(), userData: { set: 'planks' } })));
export function ground(tex) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ map: tex }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; world.add(m);
}
export function perimeter(mat, h, A = 32) {
  LIMIT = A;
  addBox(0, -A - 0.5, 2 * A + 2, 1, h, 0, mat); addBox(0, A + 0.5, 2 * A + 2, 1, h, 0, mat);
  addBox(-A - 0.5, 0, 1, 2 * A, h, 0, mat); addBox(A + 0.5, 0, 1, 2 * A, h, 0, mat);
}


export function trees(leaf) {
  const trunkM = lambert('trunk', { color: 0x6b4a2b });
  const leafM = [leaf, 0x5e9a3c, 0x447a2e].map(c => lambert('leaf' + c, { color: c }));
  const trunkG = new THREE.CylinderGeometry(0.4, 0.55, 4, 7), leafG = new THREE.IcosahedronGeometry(2.6, 1);
  for (let i = 0; i < 34; i++) {
    const a = i / 34 * Math.PI * 2 + rand(-0.05, 0.05), r = rand(40, 62);
    const t = new THREE.Mesh(trunkG, trunkM); t.position.set(Math.cos(a) * r, 2, Math.sin(a) * r);
    const l = new THREE.Mesh(leafG, leafM[i % 3]); l.position.set(t.position.x, rand(5, 6.5), t.position.z);
    const s = rand(0.9, 1.5); l.scale.set(s, s * rand(0.9, 1.2), s); t.castShadow = l.castShadow = true;
    world.add(t, l);
  }
}

// ---------- shared pieces ----------
// straight stairs: n steps of `rise`, each `run` deep and `w` wide, climbing from (x, z) along (dx, dz)
// (one of them is ±1) off a floor at y0. The caller puts a floor at the top.
export function stairs(x, z, dx, dz, n, y0, mat, rise = 0.4, run = 0.75, w = 2, via = null) {
  for (let i = 1; i <= n; i++) { const o = (i - 0.5) * run; addBox(x + dx * o, z + dz * o, dx ? run : w, dz ? run : w, i * rise, y0, mat); }
  const L = n * run;
  STAIRS.push({ foot: [x - dx * 0.6, z - dz * 0.6], top: [x + dx * (L + 0.6), z + dz * (L + 0.6)], y0, y1: y0 + n * rise, via });
}
// a wall along x (running a..b at z = c) or along z (running a..b at x = c), from y up h, with openings
// [center, width, sill, top] measured up from y: a door has sill 0, a window doesn't
export function wall(axis, a, b, c, y, h, mat, gaps = [], t = 0.4) {
  WALLS.push({ axis, a, b, c, y, h, mat, gaps, t });
  const seg = (u0, u1, y0, y1) => {
    if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
    if (axis === 'x') addBox((u0 + u1) / 2, c, u1 - u0, t, y1 - y0, y0, mat); else addBox(c, (u0 + u1) / 2, t, u1 - u0, y1 - y0, y0, mat);
  };
  let u = a;
  for (const [g, w, sill, top] of [...gaps].sort((p, q) => p[0] - q[0])) {
    seg(u, g - w / 2, y, y + h); seg(g - w / 2, g + w / 2, y, y + sill); seg(g - w / 2, g + w / 2, y + top, y + h);
    u = g + w / 2;
  }
  seg(u, b, y, y + h);
}
// a floor whose top is at `top`, over x0..x1 by z0..z1, leaving a stairwell hole [hx0, hx1, hz0, hz1]
export function slab(x0, x1, z0, z1, top, mat, hole) {
  const r = (a, b, c, d) => { if (b - a > 0.01 && d - c > 0.01) addBox((a + b) / 2, (c + d) / 2, b - a, d - c, 0.3, top - 0.3, mat); };
  if (!hole) return r(x0, x1, z0, z1);
  const [hx0, hx1, hz0, hz1] = hole;
  r(x0, hx0, z0, z1); r(hx1, x1, z0, z1); r(hx0, hx1, z0, hz0); r(hx0, hx1, hz1, z1);
}
export const win = c => [c, 1.8, 1.0, 2.3];
// a jump pad at (x, z) on a floor at y; it also counts as a (one-way) flight of stairs for bots and zombies
// A steel plate bolted to the floor: a hazard ring round the edge, chevrons that point where it throws you, a lit middle
let padM = null; const TAU = Math.PI * 2;
function padMats() {
  if (padM) return padM;
  const plate = lit => (g, S) => {
    const c = S / 2, ring = (r, w, style) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke(); };
    g.fillStyle = lit ? '#000' : '#5d6368'; g.fillRect(0, 0, S, S);
    if (!lit) {
      for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${i % 2 ? '20,22,24' : '215,220,225'},${rand(0, 0.12)})`; g.fillRect(rand(0, S), rand(0, S), rand(2, 26), 1); } // brushed and scuffed
      for (let i = 0; i < 32; i++) { g.fillStyle = i % 2 ? '#c99a2c' : '#1c1d1f'; const a = i / 32 * TAU, b = (i + 1) / 32 * TAU; g.beginPath(); g.arc(c, c, S * 0.49, a, b); g.arc(c, c, S * 0.425, b + 0.09, a + 0.09, true); g.fill(); }
      ring(S * 0.42, 4, '#1b1d1f'); ring(S * 0.3, 5, '#25282b');
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, x = c + Math.cos(a) * S * 0.375, y = c + Math.sin(a) * S * 0.375; g.fillStyle = '#202325'; g.beginPath(); g.arc(x, y + 1.5, S * 0.021, 0, TAU); g.fill(); g.fillStyle = '#a4aaae'; g.beginPath(); g.arc(x, y, S * 0.016, 0, TAU); g.fill(); g.fillStyle = '#3c4144'; g.fillRect(x - S * 0.011, y - 1, S * 0.022, 2); }
      g.fillStyle = '#23272a'; g.beginPath(); g.arc(c, c, S * 0.285, 0, TAU); g.fill();
    } else { const q = g.createRadialGradient(c, c, 0, c, c, S * 0.285); q.addColorStop(0, '#2f8fb0'); q.addColorStop(0.7, '#103c4c'); q.addColorStop(1, '#0a2630'); g.fillStyle = q; g.beginPath(); g.arc(c, c, S * 0.285, 0, TAU); g.fill(); ring(S * 0.285, 7, '#48c8ee'); }
    g.strokeStyle = lit ? '#8fe6ff' : '#cfeef8'; g.lineWidth = S * 0.042; g.lineJoin = 'miter';
    for (const y of [-0.1, 0.02, 0.14]) { g.beginPath(); g.moveTo(c - S * 0.125, c + S * (y + 0.06)); g.lineTo(c, c + S * (y - 0.05)); g.lineTo(c + S * 0.125, c + S * (y + 0.06)); g.stroke(); }
  };
  const V2 = THREE.Vector2;
  return padM = {
    top: new THREE.MeshStandardMaterial({ map: canvasTex(512, plate(false)), emissiveMap: canvasTex(256, plate(true)), emissive: 0xffffff, emissiveIntensity: 1.1, metalness: 0.35, roughness: 0.55 }),
    rim: new THREE.MeshStandardMaterial({ color: 0x3a3f43, metalness: 0.55, roughness: 0.5 }),
    face: new THREE.CircleGeometry(PAD_R - 0.03, 40).rotateX(-Math.PI / 2), // its top edge points to -z
    base: new THREE.LatheGeometry([new V2(PAD_R + 0.14, 0), new V2(PAD_R + 0.14, 0.035), new V2(PAD_R + 0.06, 0.05), new V2(PAD_R + 0.04, 0.115), new V2(PAD_R, 0.14), new V2(PAD_R - 0.04, 0.13)], 40),
  };
}
export function pad(x, z, tx, tz, ty, y = 0, arc = 1.5) {
  PADS.push({ x, z, y, tx, tz, ty, arc });
  STAIRS.push({ foot: [x, z], top: [tx, tz], y0: y, y1: ty, via: null, pad: true });
  const M = padMats(), base = new THREE.Mesh(M.base, M.rim); base.position.set(x, y, z); base.receiveShadow = true;
  const top = new THREE.Mesh(M.face, M.top); top.position.set(x, y + 0.135, z); top.rotation.y = Math.atan2(x - tx, z - tz); top.receiveShadow = true;
  world.add(base, top);
}

// a roofless hut: four walls, with a 2 m doorway on each side named in `doors` (n, s, e, w)
export function hut(x, z, w, d, h, mat, doors) {
  const t = 0.4, gap = 2;
  for (const [side, sz] of [['n', -1], ['s', 1]]) {
    const zz = z + sz * d / 2;
    if (doors.includes(side)) { const seg = (w - gap) / 2; addBox(x - (gap + seg) / 2, zz, seg, t, h, 0, mat); addBox(x + (gap + seg) / 2, zz, seg, t, h, 0, mat); }
    else addBox(x, zz, w, t, h, 0, mat);
  }
  for (const [side, sx] of [['w', -1], ['e', 1]]) {
    const xx = x + sx * w / 2, len = d - t;
    if (doors.includes(side)) { const seg = (len - gap) / 2; addBox(xx, z - (gap + seg) / 2, t, seg, h, 0, mat); addBox(xx, z + (gap + seg) / 2, t, seg, h, 0, mat); }
    else addBox(xx, z, t, len, h, 0, mat);
  }
}
// a lookout deck (top at 3 m) on legs, with 0.5 m steps running toward +x (s = 1) or -x (s = -1)
export function tower(x, z, s, deckM, stepM, railM) {
  addBox(x, z, 5, 4, 0.4, 2.6, deckM);
  for (const dx of [-2.3, 2.3]) for (const dz of [-1.8, 1.8]) addBox(x + dx, z + dz, 0.3, 0.3, 2.6, 0, deckM);
  addBox(x, z + 1.95, 5, 0.1, 1, 3, railM); addBox(x, z - 1.95, 5, 0.1, 1, 3, railM); addBox(x - s * 2.45, z, 0.1, 4, 1, 3, railM);
  stairs(x + s * 7.9, z, -s, 0, 6, 0, stepM, 0.5, 0.9, 1.6);
}


// empties the map before the next one is built
// after a map is built: any two boxes that still have a face in the same place, facing the same way (their sizes came
// out too close), get pulled apart by making one of them a few millimetres bigger. Only plain upright boxes count.
export function separateFaces() {
  const list = [];
  for (const m of world.children) {
    if (!m.isMesh || m.geometry !== boxGeo || m.rotation.x || m.rotation.z || Math.abs(Math.sin(2 * m.rotation.y)) > 1e-6) continue;
    list.push(m);
  }
  const bb = m => { const t = Math.abs(Math.sin(m.rotation.y)) > 0.5, sx = t ? m.scale.z : m.scale.x, sz = t ? m.scale.x : m.scale.z;
    return [m.position.x - sx / 2, m.position.y - m.scale.y / 2, m.position.z - sz / 2, m.position.x + sx / 2, m.position.y + m.scale.y / 2, m.position.z + sz / 2]; };
  for (let pass = 0; pass < 4; pass++) {
    const B = list.map(bb); let fixed = 0;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = B[i], b = B[j];
      if (a[0] > b[3] || b[0] > a[3] || a[1] > b[4] || b[1] > a[4] || a[2] > b[5] || b[2] > a[5]) continue; // not touching
      let clash = false;
      for (let ax = 0; ax < 3 && !clash; ax++) for (const side of [0, 3]) {
        if (Math.abs(a[ax + side] - b[ax + side]) > 0.0015) continue;
        const [u, v] = [0, 1, 2].filter(k => k !== ax);
        if (Math.min(a[u + 3], b[u + 3]) - Math.max(a[u], b[u]) > 0.01 && Math.min(a[v + 3], b[v + 3]) - Math.max(a[v], b[v]) > 0.01) { clash = true; break; }
      }
      if (!clash) continue;
      const m = list[j]; m.scale.set(m.scale.x + 0.006, m.scale.y + 0.006, m.scale.z + 0.006); B[j] = bb(m); fixed++;
    }
    if (!fixed) break;
  }
}
// The finished map in far fewer draw calls: every mesh that shares a material (and shadow settings) in the same part of
// the map becomes one. Nothing in a map moves once it's built. CHUNK: how big a part is, so what's off screen is still
// skipped. See-through things stay on their own, because they're drawn in order of distance.
const CHUNK = 36;
// Photo surfaces (surfaces.js) are laid out by where they are in the world, `tile` metres to a repeat, so every wall has
// bricks of the same size. v runs down walls and slopes, u along them. With `grain`, boxes run it along their length
function worldUV(o, P, N, U, a, count, tile) {
  const uv = o.geometry.attributes.uv;
  if (o.geometry.userData.laid) { for (let i = 0; i < count; i++) { U[(a + i) * 2] = uv.getX(i) / tile; U[(a + i) * 2 + 1] = uv.getY(i) / tile; } return; } // laid out in metres already (dress.js rocks)
  if (uv && /Cylinder|Cone|Lathe|Sphere/.test(o.geometry.type)) { // round things: once round and up, to the nearest whole repeat
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const q = o.geometry.boundingBox, r = Math.max(1, Math.round((q.max.x - q.min.x) * o.scale.x * 3.1416 / tile)), h = (q.max.y - q.min.y) * o.scale.y / tile;
    for (let i = 0; i < count; i++) { U[(a + i) * 2] = uv.getX(i) * r; U[(a + i) * 2 + 1] = (1 - uv.getY(i)) * h; } return;
  }
  const n = new V3(), t = new V3(), b = new V3(), p = new V3(), up = new V3(0, 1, 0), s = o.scale, box = o.geometry === boxGeo && o.material.userData.grain, off = o.material.userData.grain ? (o.position.x * 0.37 + o.position.z * 0.61 + o.position.y * 0.23) % 1 : 0;
  for (let i = 0; i < count; i++) {
    n.fromArray(N, (a + i) * 3); p.fromArray(P, (a + i) * 3); let u, v;
    if (Math.abs(n.y) > 0.95) { u = p.x; v = p.z; if (box && s.z > s.x) [u, v] = [v, u]; }
    else { t.crossVectors(up, n).normalize(); b.crossVectors(n, t); u = p.dot(t); v = -p.dot(b); if (box && s.y > (Math.abs(n.x) > 0.7 ? s.z : s.x)) [u, v] = [v, u]; }
    U[(a + i) * 2] = u / tile + off; U[(a + i) * 2 + 1] = v / tile + off;
  }
}
export function mergeWorld() {
  world.updateMatrixWorld(true);
  collectWalls(world, boxGeo);
  const groups = new Map(), gone = [], c = new V3(), n3 = new THREE.Matrix3(), v = new V3();
  world.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.transparent) return;
    if (!o.visible) { gone.push(o); return; } // colliders only: nothing to draw
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    c.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
    const key = [o.material.uuid, o.castShadow, o.receiveShadow, Math.floor(c.x / CHUNK), Math.floor(c.z / CHUNK)].join();
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o);
  });
  for (const list of groups.values()) {
    const tile = list[0].material.userData.tile; if (list.length < 2 && !tile) continue;
    let nv = 0, ni = 0; for (const o of list) { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const bakeUV = list.some(o => o.userData.bakeUV) ? new Float32Array(nv * 2) : null;
    let a = 0, b = 0;
    for (const o of list) {
      const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; n3.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P, (a + i) * 3);
        v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize().toArray(N, (a + i) * 3);
        if (u && !tile) { U[(a + i) * 2] = u.getX(i); U[(a + i) * 2 + 1] = u.getY(i); }
      }
      if (o.userData.bakeUV) bakeUV.set(o.userData.bakeUV, a * 2);
      if (tile) worldUV(o, P, N, U, a, p.count, tile);
      if (g.index) for (let i = 0; i < g.index.count; i++) I[b++] = a + g.index.getX(i); else for (let i = 0; i < p.count; i++) I[b++] = a + i;
      a += p.count; gone.push(o);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
    if (bakeUV) g.setAttribute('bakeUV', new THREE.BufferAttribute(bakeUV, 2));
    const m = new THREE.Mesh(g, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; world.add(m);
  }
  for (const o of gone) { o.removeFromParent(); if (o.geometry !== boxGeo) o.geometry.dispose(); }
  world.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; }); // and none of it needs its place worked out again
  collectBatches(world);
}
export function clearMap(scene) {
  grow = 0;
  scene.remove(world);
  world.traverse(o => { if (o.isMesh && o.geometry !== boxGeo) o.geometry.dispose(); });
  world.clear(); boxes.length = 0; SPAWNS.length = 0; STAIRS.length = 0; PADS.length = 0; ICE.length = 0; CHESTS.length = 0; WALLS.length = 0; VEHICLES.length = 0;
}
