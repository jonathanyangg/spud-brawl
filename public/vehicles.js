// Vehicles: the tractor at Mash Farm on Spud Island. The use key climbs in when you're next to one and climbs out again.
// Forward and back drive and reverse, left and right steer; the mouse still looks round, but you can't shoot, throw or
// heal while you drive. A vehicle is a solid box in the world like any wall: it blocks people and shots (your head and
// shoulders stick out over it) and it can't be damaged. Driving into someone shoves them aside.
// Online, the driver's game moves it and streams [index, x, y, z, yaw, speed, parkRev] as vh in their presence; everyone else
// draws it there, and it stays where its last driver left it. If two players get in at once, the lower player id keeps it.
// Every match starts with each vehicle back where the map put it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { H, R } from './config.js';
import { LIMIT, VEHICLES, boxes } from './world.js';
import { sfx } from './audio.js';
import { V3, clamp } from './util.js';
import { C, kit } from './propkit.js';
import { now, player, scene } from './game.js';

// fwd, rev: top speeds (m/s); acc, brake, coast: how fast speed changes (m/s each second); turn: steering (rad/s at speed);
// hw, hl: half its width and length; h: how tall its solid box is; step: the tallest ledge it climbs;
// seat: where the driver sits (behind the centre, and how high their feet are), seatY: the seat's top in the model
export const KINDS = {
  tractor: { name: 'tractor', fwd: 12, rev: 4.5, acc: 5.5, brake: 14, coast: 3, turn: 1.25, hw: 0.95, hl: 1.55, h: 1.1, step: 0.45, seat: [0, 0.5], seatY: 0.8 },
};
const G = 24;
export const VEH = []; // { i, k, x, y, z, yaw, speed, vy, driver, mesh, wheels, box, target }
const n = v => (Number.isFinite(+v) ? +v : 0);

// ---------- the model ----------
// An old farm tractor, worked hard: built once from the prop kit and shared, so another one costs only its draw calls.
// Forward is -z, like everything else in the game.
const TRED = 0x8c4537, WORN = 0x70382c, CAST = 0x34373a, RIM = 0xa8905a, SOOT = 0x232322, TYRE = 0x24221f;
let TRACTOR = null;
// a wheel on its side: the axle along x, the dished face to +x. bars: how many tread bars a side
function wheelModel(r, w, bars, bolts) {
  const k = kit(), h = w / 2, side = -Math.PI / 2, rim = r * 0.6, lathe = (c, pts, seg, soft) => k[soft ? 'cloth' : 'add'](c, new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), 0, 0, 0, 0, 0, side);
  lathe(TYRE, [[rim, -h * 0.72], [rim + 0.02, -h * 0.86], [r * 0.8, -h], [r * 0.91, -h * 0.94], [r * 0.95, -h * 0.72], [r * 0.955, 0], [r * 0.95, h * 0.72], [r * 0.91, h * 0.94], [r * 0.8, h], [rim + 0.02, h * 0.86], [rim, h * 0.72]], 32, true);
  for (let i = 0; i < bars; i++) for (const s of [-1, 1]) { // chevron bars, half a step apart on each side
    const g = new THREE.BoxGeometry(h * 1.06, r * 0.075, r * 0.085); g.rotateY(s * 0.62); g.translate(s * h * 0.48, r * 0.962, 0); g.rotateX((i + (s > 0 ? 0.5 : 0)) / bars * Math.PI * 2); k.cloth(TYRE, g);
    const e = new THREE.BoxGeometry(0.02, r * 0.13, r * 0.075); e.translate(s * h * 0.95, r * 0.9, r * 0.075); e.rotateX((i + (s > 0 ? 0.5 : 0)) / bars * Math.PI * 2); k.cloth(TYRE, e);
  }
  lathe(RIM, [[rim, -h * 0.78], [rim * 1.03, -h * 0.8], [rim * 0.96, -h * 0.6], [rim * 0.92, -h * 0.2], [rim * 0.92, h * 0.3], [rim * 0.96, h * 0.6], [rim * 1.03, h * 0.8], [rim, h * 0.78]].reverse(), 28); // seen from inside
  lathe(RIM, [[rim * 0.93, h * 0.12], [rim * 0.72, h * 0.02], [rim * 0.5, h * 0.3], [rim * 0.3, h * 0.36], [0.001, h * 0.36]], 28); lathe(RIM, [[0.001, -h * 0.2], [rim * 0.93, -h * 0.05]], 28); // the dish, and its back
  for (let i = 0; i < 4; i++) { const t = i / 4 * Math.PI * 2 + 0.4, g = new THREE.CylinderGeometry(rim * 0.11, rim * 0.11, 0.012, 12); k.add(SOOT, g, h * 0.135, Math.sin(t) * rim * 0.62, Math.cos(t) * rim * 0.62, 0, 0, side); } // holes in the dish
  for (let i = 0; i < bolts; i++) { const t = i / bolts * Math.PI * 2; k.cyl(C.dark, 0.016 + r * 0.008, 0.016 + r * 0.008, 0.03, h * 0.38, Math.sin(t) * rim * 0.38, Math.cos(t) * rim * 0.38, 0, 0, side, 6); }
  k.cyl(CAST, r * 0.1, r * 0.13, 0.09, h * 0.36 + 0.035, 0, 0, 0, 0, side, 12); k.cyl(CAST, r * 0.13, r * 0.13, w * 0.5, -h * 0.35, 0, 0, 0, 0, side, 12);
  return k.done();
}
function tractorBody() {
  const k = kit(), H = Math.PI / 2;
  // frame, engine and gearbox: cast iron with everything bolted on
  k.plate(CAST, [[-1.34, 0.56], [-1.34, 0.74], [-0.1, 0.78], [1.02, 0.86], [1.06, 0.5], [0.3, 0.42], [-0.3, 0.46]], 0.34, 0.025); k.round(CAST, 0.46, 0.44, 0.72, 0.03, 0, 0.72, 0.56);
  k.round(CAST, 0.44, 0.34, 0.74, 0.02, 0, 0.84, -0.56); for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) { k.cyl(C.dark, 0.035, 0.035, 0.05, s * 0.235, 0.96, -0.82 + i * 0.17, 0, 0, H, 10); k.rod(C.steel, [s * 0.25, 0.97, -0.82 + i * 0.17], [s * 0.27, 0.84, -0.5 + i * 0.04], 0.006); } // plugs and leads
    k.round(C.dark, 0.05, 0.1, 0.6, 0.012, s * 0.25, 0.75, -0.56); k.cyl(C.dark, 0.055, 0.055, 0.17, s * 0.29, 0.78, -0.2, 0, 0, 0, 12); k.cyl(C.amber, 0.045, 0.045, 0.13, s * 0.29, 0.7, -0.92, 0, 0, 0, 12); // manifold, filters
    k.rod(C.black, [s * 0.27, 0.68, -0.86], [s * 0.24, 0.6, -0.1], 0.012);
    k.cyl(CAST, 0.12, 0.17, 0.34, s * 0.4, 0.66, 0.55, 0, 0, s * H, 14); // rear axle
    k.rod(CAST, [s * 0.12, 0.44, -1.0], [s * 0.52, 0.38, -1.0], 0.045, 8); k.rod(CAST, [s * 0.5, 0.32, -1.0], [s * 0.5, 0.52, -1.0], 0.035, 8); k.rod(C.steel, [s * 0.5, 0.42, -0.9], [s * 0.18, 0.5, -0.35], 0.014); // front axle and steering rods
  }
  // the hood: a rounded shell over the engine, open below, with the tank and dash behind it
  const arch = new THREE.Shape(); arch.moveTo(-0.33, 0.93); arch.lineTo(-0.33, 1.13); arch.quadraticCurveTo(-0.32, 1.285, -0.14, 1.3); arch.lineTo(0.14, 1.3); arch.quadraticCurveTo(0.32, 1.285, 0.33, 1.13); arch.lineTo(0.33, 0.93); arch.closePath();
  const shell = d => new THREE.ExtrudeGeometry(arch, { depth: d, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 8 }); k.add(TRED, shell(1.14), 0, 0, -1.22); k.add(WORN, shell(0.012).scale(1.012, 1.004, 1), 0, 0, -0.42);
  k.box(C.dark, 0.03, 0.015, 1.1, 0, 1.324, -0.64); k.cyl(C.dark, 0.045, 0.05, 0.05, 0, 1.33, -0.25, 0, 0, 0, 12);
  for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) k.box(SOOT, 0.012, 0.13, 0.022, s * 0.351, 1.06, -0.98 + i * 0.055, 0, 0, s * 0.1).box(WORN, 0.02, 0.13, 0.012, s * 0.355, 1.06, -0.965 + i * 0.055); k.label('farm', 0.46, 0.115, s * 0.3525, 1.075, -0.3 - 0.06, 0, s * H, 0); k.box(C.steel, 0.012, 0.03, 0.06, s * 0.352, 0.955, -0.7); }
  // the nose: surround, slats, badge, lamps
  k.plate(TRED, [[-1.33, 0.7], [-1.36, 1.05], [-1.32, 1.22], [-1.22, 1.3], [-1.2, 0.7]], 0.6, 0.03); k.box(SOOT, 0.4, 0.42, 0.02, 0, 0.94, -1.352); for (let i = 0; i < 9; i++) k.box(C.steel, 0.012, 0.42, 0.02, -0.18 + i * 0.045, 0.94, -1.36); k.box(TRED, 0.44, 0.025, 0.03, 0, 1.155, -1.355).box(TRED, 0.44, 0.025, 0.03, 0, 0.73, -1.355).box(TRED, 0.03, 0.44, 0.03, 0, 0.94, -1.362);
  k.label('spud', 0.11, 0.11, 0, 1.215, -1.372, -0.35, Math.PI, 0); k.round(CAST, 0.5, 0.1, 0.1, 0.02, 0, 0.6, -1.38);
  for (const s of [-1, 1]) { k.turn(C.dark, [[0.001, -0.07], [0.05, -0.06], [0.085, 0.0], [0.09, 0.03], [0.08, 0.035]], s * 0.4, 1.08, -1.24, -H, 0, 0, 18); k.cyl(0xe9e4cf, 0.079, 0.079, 0.012, s * 0.4, 1.08, -1.27, -H, 0, 0, 18); k.rod(C.dark, [s * 0.4, 1.0, -1.22], [s * 0.32, 0.92, -1.18], 0.015); }
  // exhaust: rust where it's hot, a flap on top; the air intake opposite
  k.cyl(0x5b3626, 0.055, 0.055, 0.34, 0.2, 1.5, -0.95, 0, 0, 0, 14); k.cyl(SOOT, 0.03, 0.034, 0.95, 0.2, 1.66, -0.95, 0, 0, 0, 12); k.cyl(C.dark, 0.04, 0.04, 0.012, 0.2, 2.15, -0.935, 0.5, 0, 0, 12); k.cyl(C.dark, 0.032, 0.032, 0.2, -0.2, 1.38, -0.88, 0, 0, 0, 12); k.turn(C.dark, [[0.03, 0], [0.075, 0.01], [0.075, 0.05], [0.03, 0.085], [0.001, 0.09]], -0.2, 1.46, -0.88);
  // dash, wheel and levers
  k.plate(TRED, [[-0.08, 0.86], [-0.08, 1.27], [0.0, 1.27], [0.05, 1.2], [0.05, 0.86]], 0.5, 0.02); k.box(SOOT, 0.36, 0.1, 0.01, 0, 1.2, 0.04, -0.6); for (const x of [-0.11, 0, 0.11]) k.cyl(0xd8d2bd, 0.034, 0.034, 0.012, x, 1.203, 0.047, H - 0.6, 0, 0, 14);
  k.rod(C.dark, [0, 1.12, -0.06], [0, 1.35, 0.05], 0.022, 8); k.ring(C.black, 0.18, 0.016, 0, 1.36, 0.055, H - 0.45, 0, 0); for (const t of [0.5, 2.6, 4.7]) k.rod(C.steel, [0, 1.352, 0.05], [Math.cos(t) * 0.175, 1.36 + Math.sin(t) * 0.075, 0.055 + Math.sin(t) * -0.155 * -1], 0.008); k.cyl(C.black, 0.035, 0.035, 0.03, 0, 1.36, 0.053, 0.45, 0, 0, 12);
  for (const [x, z, y, q] of [[0.3, 0.3, 1.02, C.red], [0.35, 0.36, 0.98, C.black], [-0.3, 0.25, 1.05, C.black]]) { k.rod(C.steel, [x * 0.8, 0.6, z + 0.12], [x, y, z], 0.01); k.add(q, new THREE.SphereGeometry(0.028, 10, 8), x, y + 0.01, z); }
  // footplates and pedals
  for (const s of [-1, 1]) { k.box(C.dark, 0.36, 0.03, 0.72, s * 0.42, 0.44, 0.12); for (let i = 0; i < 6; i++) k.box(C.steel, 0.32, 0.008, 0.02, s * 0.42, 0.459, -0.16 + i * 0.11); k.box(C.dark, 0.3, 0.02, 0.16, s * 0.46, 0.27, -0.12).rod(C.dark, [s * 0.58, 0.44, -0.12], [s * 0.58, 0.27, -0.12], 0.012).rod(C.dark, [s * 0.34, 0.44, -0.12], [s * 0.34, 0.27, -0.12], 0.012); k.box(C.steel, 0.09, 0.015, 0.11, s * 0.3, 0.6, -0.12, 0.6).rod(C.dark, [s * 0.3, 0.6, -0.1], [s * 0.24, 0.55, 0.08], 0.01); }
  // the seat: a steel pan on a spring, padded, its back worn
  k.box(C.steel, 0.09, 0.03, 0.5, 0, 0.6, 0.72, 0.35); for (let i = 0; i < 4; i++) k.ring(C.dark, 0.05, 0.01, 0, 0.6 + i * 0.03, 0.56, H, 0, 0); k.round(C.dark, 0.5, 0.05, 0.46, 0.02, 0, 0.735, 0.55); k.cloth(0x2b2622, new RoundedBoxGeometry(0.46, 0.07, 0.42, 3, 0.03), 0, 0.775, 0.55);
  k.round(C.dark, 0.48, 0.32, 0.04, 0.018, 0, 0.98, 0.82, 0.14); k.cloth(0x2b2622, new RoundedBoxGeometry(0.42, 0.26, 0.06, 3, 0.028), 0, 0.985, 0.785, 0.14); k.box(C.dark, 0.06, 0.3, 0.03, 0, 0.8, 0.82, 0.14);
  // fenders curving over the big wheels, with a lamp on each
  for (const s of [-1, 1]) {
    const f = new THREE.Shape(); const R0 = 0.735, R1 = 0.77, A = 0.22, B = 2.3; f.absarc(0, 0, R1, A, B, false); f.absarc(0, 0, R0, B, A, true); f.closePath();
    const g = new THREE.ExtrudeGeometry(f, { depth: 0.4, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 14 }); g.translate(0, 0, -0.2); g.rotateY(-H); k.add(TRED, g, s * 0.84, 0.66, 0.55);
    const under = new THREE.CylinderGeometry(R0 - 0.004, R0 - 0.004, 0.41, 14, 1, true, 0, B - A); under.scale(-1, 1, 1); { const n = under.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * -1, 0, n.getZ(i) * -1); } under.rotateZ(H); under.rotateX(-B + H); under.rotateX(-H); k.cloth(SOOT, under, s * 0.84, 0.66, 0.55); // mud-black underneath
    const c = new THREE.Shape(); c.absarc(0, 0, R1, A, B, false); c.lineTo(-0.33, 0.12); c.lineTo(0.5, 0.05); c.closePath(); const q = new THREE.ExtrudeGeometry(c, { depth: 0.02, bevelEnabled: false, curveSegments: 14 }); q.rotateY(-H); k.cloth(WORN, q, s * 0.625 + 0.01, 0.66, 0.55); // the inner side
    k.box(CAST, 0.3, 0.05, 0.08, s * 0.48, 1.05, 0.72); k.cyl(C.dark, 0.05, 0.05, 0.05, s * 0.98, 1.36, 1.0, H - 0.6, 0, 0, 12); k.cyl(0x8c1c14, 0.042, 0.042, 0.02, s * 0.98, 1.345, 1.026, H - 0.6, 0, 0, 12);
  }
  // the back: hitch, drawbar, lift arms, a plate
  k.box(CAST, 0.12, 0.04, 0.42, 0, 0.42, 1.18).cyl(C.steel, 0.022, 0.022, 0.14, 0, 0.46, 1.34, 0, 0, 0, 10); k.ring(CAST, 0.045, 0.016, 0, 0.42, 1.41, H, 0, 0); for (const s of [-1, 1]) { k.rod(CAST, [s * 0.2, 0.5, 0.9], [s * 0.3, 0.4, 1.4], 0.022, 8); k.rod(C.steel, [s * 0.26, 0.44, 1.2], [s * 0.2, 0.92, 0.95], 0.014); }
  k.box(CAST, 0.44, 0.05, 0.1, 0, 0.92, 0.93).cyl(C.steel, 0.03, 0.03, 0.14, 0, 0.66, 0.99, H, 0, 0, 10); k.box(C.dark, 0.34, 0.11, 0.012, 0, 1.0, 0.99, 0.0); k.label('serial', 0.3, 0.05, 0, 1.0, 0.998); k.label('warn', 0.09, 0.09, 0.13, 0.76, 0.922);
  return k.done();
}
// seasons of field dirt: thick low down, thinner higher up, in patches
function muddy(g, floor, top, most) {
  const mud = new THREE.Color(0x5c4a35), c = new THREE.Color();
  for (const m of g.children) {
    const p = m.geometry.attributes.position, k = m.geometry.attributes.color; if (!k) continue;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.5 + 0.28 * Math.sin(x * 9 + z * 7 + y * 4) + 0.22 * Math.sin(z * 17 - y * 13 + x * 5), t = 1 - Math.min(1, Math.max(0, (y - floor) / (top - floor)));
      c.setRGB(k.getX(i), k.getY(i), k.getZ(i)).lerp(mud, Math.min(0.85, most * (t * 0.8 + 0.12) * (0.5 + n))).multiplyScalar(0.8 + n * 0.25); k.setXYZ(i, c.r, c.g, c.b);
    }
  }
  return g;
}
function tractorMesh() {
  TRACTOR ||= { body: muddy(tractorBody(), 0.35, 1.25, 0.75), big: muddy(wheelModel(0.66, 0.36, 15, 8), 9, 10, 0.4), small: muddy(wheelModel(0.38, 0.24, 13, 6), 9, 10, 0.4) };
  const g = TRACTOR.body.clone(), wheel = (m, r, x, y, z) => { const hub = new THREE.Group(), w = m.clone(); hub.position.set(x, y, z); if (x < 0) w.rotation.y = Math.PI; hub.add(w); g.add(hub); return { hub, r }; };
  return { g, wheels: [wheel(TRACTOR.big, 0.66, 0.84, 0.66, 0.55), wheel(TRACTOR.big, 0.66, -0.84, 0.66, 0.55), wheel(TRACTOR.small, 0.38, 0.62, 0.38, -1.0), wheel(TRACTOR.small, 0.38, -0.62, 0.38, -1.0)] };
}

// ---------- placing them ----------
const ext = (v, yaw = v.yaw) => { const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); return [c * v.k.hw + s * v.k.hl, s * v.k.hw + c * v.k.hl]; };
function fitBox(v) { const [hx, hz] = ext(v); v.box.min.set(v.x - hx, v.y, v.z - hz); v.box.max.set(v.x + hx, v.y + v.k.h, v.z + hz); }
function place(v) { v.mesh.position.set(v.x, v.y, v.z); v.mesh.rotation.set(0, v.yaw, 0); fitBox(v); }
// back to where the map puts them, nobody in them (a new match, or a new map)
export function resetVehicles() {
  for (const v of VEH) { scene.remove(v.mesh); const i = boxes.indexOf(v.box); if (i >= 0) boxes.splice(i, 1); if (v.driver && v.driver.vehicle === v) v.driver.vehicle = null; }
  VEH.length = 0;
  for (const [x, z, yaw, kind] of VEHICLES) {
    const k = KINDS[kind] || KINDS.tractor, { g, wheels } = tractorMesh();
    const v = { i: VEH.length, k, x, y: 0, z, yaw, speed: 0, vy: 0, driver: null, parkRev: 0, parked: null, mesh: g, wheels, box: { min: new V3(), max: new V3(), dyn: true }, target: null };
    scene.add(g); boxes.push(v.box); place(v); VEH.push(v);
  }
}

// ---------- driving ----------
// the floor under a footprint at (x, z): the highest thing low enough to drive up onto, or Infinity if a wall's in the way
function floorAt(v, x, z, yaw = v.yaw) {
  const [hx, hz] = ext(v, yaw); let top = 0;
  for (const b of boxes) {
    if (b === v.box || x + hx <= b.min.x || x - hx >= b.max.x || z + hz <= b.min.z || z - hz >= b.max.z) continue;
    if (b.min.y >= v.y + v.k.h + 0.4) continue; // overhead: a loft, a lintel
    if (b.max.y > v.y + v.k.step) return Infinity;
    top = Math.max(top, b.max.y);
  }
  const lim = LIMIT - Math.max(hx, hz);
  return Math.abs(x) > lim || Math.abs(z) > lim ? Infinity : top;
}
function stepVehicle(v, dt, turn) {
  // turning: only if the new footprint fits where it stands
  if (turn && floorAt(v, v.x, v.z, v.yaw + turn) !== Infinity) v.yaw += turn; else turn = 0;
  const vx = -Math.sin(v.yaw) * v.speed, vz = -Math.cos(v.yaw) * v.speed;
  let hit = false;
  const nx = v.x + vx * dt; if (floorAt(v, nx, v.z) !== Infinity) v.x = nx; else hit = true;
  const nz = v.z + vz * dt; if (floorAt(v, v.x, nz) !== Infinity) v.z = nz; else hit = true;
  if (hit) { if (Math.abs(v.speed) > 5) { sfx.crash(Math.min(1, Math.abs(v.speed) / 12)); } v.speed *= -0.2; }
  const floor = floorAt(v, v.x, v.z), ground = floor === Infinity ? v.y : floor;
  if (v.y > ground + 0.01) { v.vy -= G * dt; v.y = Math.max(ground, v.y + v.vy * dt); } else { v.y = ground; v.vy = 0; }
  if (v.y <= ground) v.vy = 0;
  return turn;
}
function spinWheels(v, dt) { for (const w of v.wheels) w.hub.rotation.x -= (v.speed * dt) / w.r; }
// where the driver sits, in the world
export function seatOf(v, out = new V3()) {
  const [sx, sz] = v.k.seat, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return out.set(v.x + sx * c + sz * s, v.y + v.k.seatY - 0.45, v.z - sx * s + sz * c);
}
// a frame at the wheel: f is forward (1) or back (-1), s is right (1) or left (-1). The view turns with the vehicle.
export function driveVehicle(p, dt, f, s) {
  const v = p.vehicle, k = v.k;
  const target = f > 0 ? k.fwd : f < 0 ? -k.rev : 0;
  const rate = f === 0 ? k.coast : v.speed * target < 0 ? k.brake : k.acc;
  v.speed += clamp(target - v.speed, -rate * dt, rate * dt);
  const turn = stepVehicle(v, dt, -s * k.turn * clamp(v.speed / 4, -1, 1) * dt);
  p.yaw += turn;
  place(v); spinWheels(v, dt);
  seatOf(v, p.pos); p.vel.set(0, 0, 0); p.onGround = true; p.crouch = 1; p.slideK = 0; p.sprint = false;
}

// ---------- getting in and out ----------
export function nearVehicle(p) {
  if (!p.alive || p.drop || p.vehicle) return null;
  let best = null, bd = Infinity;
  for (const v of VEH) {
    if (v.driver || Math.abs(p.pos.y - v.y) > 1.6) continue;
    const d = Math.hypot(p.pos.x - v.x, p.pos.z - v.z);
    if (d < v.k.hl + 1.3 && d < bd) { best = v; bd = d; }
  }
  return best;
}
export function enterVehicle(p, v) {
  v.parked = null; v.driver = p; p.vehicle = v; v.speed = 0; v.target = null;
  p.useT = null; p.reloading = false; p.slide = 0; p.crouchOn = false;
  seatOf(v, p.pos); sfx.pick();
}
// out on whichever side has room: left, right, behind, in front, or else on top
export function exitVehicle(p, lostSeat = false) {
  const v = p.vehicle; if (!v) return;
  v.driver = null; p.vehicle = null; v.speed = 0;
  // The relay keeps only the most recent presence. A peer can miss every
  // driving frame, so keep the final transform until someone drives again.
  if (!lostSeat) v.parked = [...vehicleState(v).slice(0, 5), ++v.parkRev];
  p.crouch = 0; p.vel.set(0, 0, 0);
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), out = v.k.hw + R + 0.25, back = v.k.hl + R + 0.25;
  const free = (x, z) => Math.abs(x) < LIMIT - R && Math.abs(z) < LIMIT - R && !boxes.some(b => x + R > b.min.x && x - R < b.max.x && z + R > b.min.z && z - R < b.max.z && v.y + H > b.min.y && v.y + 0.3 < b.max.y);
  for (const far of [0, 0.5, 1]) // turned, its box is wider than the tractor, so step further out if need be
    for (const [lx, lz] of [[-out - far, 0.3], [out + far, 0.3], [0, back + far], [0, -back - far]]) {
      const x = v.x + lx * c + lz * s, z = v.z - lx * s + lz * c;
      if (free(x, z)) { p.pos.set(x, v.y, z); return; }
    }
  p.pos.set(v.x, v.y + v.k.h + 0.01, v.z);
}

// ---------- each frame ----------
export function updateVehicles(dt) {
  for (const v of VEH) {
    if (v.driver && (v.driver.vehicle !== v || (!v.driver.remote && !v.driver.alive) || v.driver.dead)) { // they died, respawned or left
      if (v.driver.vehicle === v) v.driver.vehicle = null;
      v.driver = null; v.speed = 0;
    }
    if (v.driver === player) continue; // moved in driveVehicle
    if (v.target) { // someone else drives: follow their game
      const t = v.target, far = Math.hypot(t.x - v.x, t.z - v.z) > 8, a = far ? 1 : 1 - Math.pow(0.0005, dt);
      const yaw0 = v.yaw;
      v.x += (t.x - v.x) * a; v.y += (t.y - v.y) * a; v.z += (t.z - v.z) * a;
      const turn = t.yaw - yaw0;
      const d = Math.atan2(Math.sin(turn), Math.cos(turn));
      v.yaw = yaw0 + d * a;
      if (!v.driver) {
        v.speed = 0;
        if (Math.hypot(t.x - v.x, t.y - v.y, t.z - v.z) < 0.02 && Math.abs(d) < 0.005) {
          v.x = t.x; v.y = t.y; v.z = t.z; v.yaw = t.yaw; v.target = null;
        }
      }
      place(v); spinWheels(v, dt);
    }
  }
}

// ---------- online ----------
export const vehicleState = v => [v.i, Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100, Math.round(v.yaw * 1000) / 1000, Math.round(v.speed * 10) / 10];
// a remote player's presence: vh is the vehicle they drive, if any. myPeer: my id, for when we both got in.
// Returns true when their claim threw me out.
export function remoteVehicle(r, vh, myPeer) {
  const ok = Array.isArray(vh) && vh.length >= 6 && Number.isInteger(vh[0]) && VEH[vh[0]];
  const v = ok ? VEH[vh[0]] : null;
  for (const o of VEH) if (o.driver === r && o !== v) { o.driver = null; o.speed = 0; } // they got out: it stays where they left it
  r.seated = false; r.vehicle = null;
  if (!v) return false;
  let bumped = false;
  if (v.driver === player) { if (r.peer < myPeer) { exitVehicle(player, true); bumped = true; } else return false; }
  else if (v.driver && v.driver !== r) {
    // Observers must resolve simultaneous claims the same way as drivers,
    // regardless of which presence arrived first.
    if (v.driver.peer < r.peer) return false;
    releaseDriver(v.driver);
  }
  const lim = LIMIT;
  v.parked = null;
  if (validRevision(vh[6])) v.parkRev = Math.max(v.parkRev, vh[6]);
  v.driver = r; r.vehicle = v; r.seated = true;
  v.target = { x: clamp(n(vh[1]), -lim, lim), y: clamp(n(vh[2]), 0, 60), z: clamp(n(vh[3]), -lim, lim), yaw: n(vh[4]) % (2 * Math.PI) };
  v.speed = clamp(n(vh[5]), -20, 20);
  return bumped;
}
export function releaseDriver(r) { for (const v of VEH) if (v.driver === r) { v.driver = null; v.speed = 0; } r.vehicle = null; r.seated = false; }

// One record per map vehicle, reset with VEH each round. The last driver
// and room host repeat it so a returning player can recover from either.
// A newer parking revision wins. Resolve simultaneous parks by seat order.
const validRevision = n => Number.isInteger(n) && n > 0 && n <= 0x7fffffff;
export function parkedState(myPeer, host) {
  let records;
  for (const v of VEH) {
    if (!v.parked || v.driver) continue;
    v.parked[6] ??= myPeer;
    if (host || v.parked[6] === myPeer) (records ??= []).push(v.parked);
  }
  return records;
}
export function syncParked(records, peer, host) {
  if (!Array.isArray(records)) return;
  for (const row of records.slice(0, VEH.length)) {
    if (!Array.isArray(row) || row.length !== 7 || !Number.isInteger(row[0])) continue;
    const [index, x, y, z, yaw, rev, owner] = row, v = VEH[index];
    if (!v || v.driver || !validRevision(rev) || rev < v.parkRev) continue;
    if (typeof owner !== 'string' || !/^[a-z0-9]{4,16}$/.test(owner) || (!host && owner !== peer)) continue;
    if (rev === v.parkRev && (!v.parked || (v.parked[6] && v.parked[6] <= owner))) continue;
    if (![x, y, z, yaw].every(Number.isFinite) || Math.abs(x) > LIMIT || Math.abs(z) > LIMIT || y < 0 || y > 60) continue;
    // Never re-broadcast unsanitized coordinates or restore a seat.
    v.parkRev = rev;
    v.x = x; v.y = y; v.z = z; v.yaw = yaw % (2 * Math.PI);
    v.speed = v.vy = 0; v.target = null;
    v.parked = [index, x, y, z, v.yaw, rev, owner];
    place(v);
  }
}
