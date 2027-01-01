// First person: your gun at its real size, and your own two arms holding it.
// Everything here lives in camera space (the eye at the origin, looking down -z) in its own small scene, drawn over the
// world. The arms are the soldier model's sleeves and gloves (soldier.js makeArms); the guns are guns.js at full detail.
// Nothing is a recorded animation: each frame says where the gun is and where each hand should be, and the arms reach.
import * as THREE from 'three';
import { ATTACH, attachFits } from './attachments.js';
import { gunBuild } from './guns.js';
import { FORE, GRIPS } from './grips.js';
import { MED, medkitParts, rollModel, stripModel, clipModel, TAKE, windings } from './heals.js';
import { backupArms, makeArms } from './soldier.js';
import { applyLook, paintGun } from './skins.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, smooth = k => k * k * (3 - 2 * k);
const span = (k, a, b) => smooth(clamp((k - a) / (b - a), 0, 1)); // 0 before a, 1 after b
const sightPivot = V();
const eul = new THREE.Euler(), quat = (x, y, z) => new THREE.Quaternion().setFromEuler(eul.set(x, y, z, 'YXZ'));
export const SMG = 0, SHOTGUN = 1, SNIPER = 2, AR = 3, RPG = 4, KNIFE = 5;

export const vm = { root: new THREE.Group(), kick: 0, shotAt: -99, switchT: 0, flashUntil: 0, swayX: 0, swayY: 0, bob: 0, ads: 0, spr: 0, id: -1 };
// where the firing hand is when not aiming, and how far the eye is behind the sight when aiming (another optic may say otherwise)
const HIP = [[0.105, -0.165, -0.3], [0.11, -0.15, -0.3], [0.115, -0.165, -0.31], [0.11, -0.17, -0.31], [0.17, -0.17, -0.3], [0.15, -0.16, -0.36]], RELIEF = [0.17, 0.13, 0.1, 0.17, 0.15, 0];

// ---------- the guns ----------
const darkM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.42 });
const glassM = new THREE.MeshStandardMaterial({ color: 0x9fb4c4, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.14, depthWrite: false });
const beams = {}, beamM = c => beams[c] ||= new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, depthWrite: false }), beamG = new THREE.BoxGeometry(0.0016, 0.0016, 4);
const guns = []; let dress = null;
// a gun is one set of meshes; its shape is made again only when its attachments change
function buildGun(id) {
  const g = new THREE.Group(), camoM = new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.25, roughness: 0.5 }), mag = new THREE.Group(), pump = new THREE.Group(), m = {}; g.add(mag, pump);
  for (const [k, mat, to] of [['camo', camoM, g], ['dark', darkM, g], ['glass', glassM, g], ['mag', darkM, mag], ['pump', darkM, pump]]) { m[k] = new THREE.Mesh(undefined, mat); m[k].frustumCulled = false; to.add(m[k]); }
  m.glass.renderOrder = 2; m.beam = new THREE.Mesh(beamG, beamM(0xff2020)); m.beam.frustumCulled = false; g.add(m.beam);
  g.userData = { m, mag, pump, camoM, key: null, sight: null }; g.visible = false; vm.root.add(g); dressGun(g, id); return g;
}
export const vmGun = i => guns[i] ||= buildGun(i); // built the first time it's needed
function dressGun(g, i) {
  const u = g.userData, m = u.m, ids = dress ? Object.keys(ATTACH).filter(k => attachFits(k, i) && dress.fitted(i, k)) : [], key = ids.join(); if (dress) paintGun(u.camoM, dress.camo[i]);
  if (i === SHOTGUN && g.visible) shellM.color.setHex(ids.includes('hv') ? 0x15171a : 0x8a1c14);
  if (key === u.key) return; u.key = key; u.hv = ids.includes('hv');
  const G = gunBuild(i, 1, ids), old = u.G; u.G = G;
  for (const k of ['camo', 'dark', 'glass', 'mag', 'pump']) { m[k].visible = !!G[k]; if (G[k]) m[k].geometry = G[k]; } old?.dispose();
  m.beam.visible = !!G.beam; if (G.beam) { m.beam.material = beamM(G.beam.color); m.beam.position.copy(G.beam.at); m.beam.position.z -= 2.002; }
  if (u.sight) {
    g.remove(u.sight.root);
    // The lens maps are shared. The replaced attachment owns these meshes.
    for (const m of u.sight.root.children) { m.geometry.dispose(); m.material.dispose(); }
  }
  u.sight = sightFor(G, i); if (u.sight) { u.sight.root.position.copy(G.sight); g.add(u.sight.root); }
  u.muzzle = G.muzzle; u.magAt = G.mag ? new THREE.Box3().setFromBufferAttribute(gunBuild(i, 1).mag?.attributes.position || G.mag.attributes.position).getCenter(V()) : null;
}
// camo and uniform ids from progress.js LOOKS; fitted(i, k): is attachment k on weapon i
export function dressGuns(camo, uniform, fitted) { dress = { camo, uniform, fitted }; guns.forEach(dressGun); applyLook(sleeveM, uniform); arms?.look(sleeveM); }
export function showGun(id) { vm.id = id; if (id === SHOTGUN) shellM.color.setHex(vmGun(id).userData.hv ? 0x15171a : 0x8a1c14); vmGun(id); guns.forEach((g, i) => { if (g.parent === vm.root) g.visible = i === id; }); }

// ---------- what you see in a sight ----------
const flat = (geo, color, o = 1) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, toneMapped: false, depthTest: false, transparent: true, opacity: o })); m.renderOrder = 3; return m; };
// The 3x lens, etched scale and illuminated tip share one draw. Centre
// the tip at the origin and outline fine marks against shadowed cover.
let shade = null;
function shadeTex() {
  if (shade) return shade;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const c = cv.getContext('2d');
  c.translate(256, 256);
  const edge = c.createRadialGradient(0, 0, 176, 0, 0, 255);
  for (const [at, alpha] of [[0,0], [0.55,0.16], [0.85,0.72], [1,1]])
    edge.addColorStop(at, 'rgba(0,0,0,' + alpha + ')');
  c.fillStyle = edge; c.fillRect(-256, -256, 512, 512);
  const stroke = (path, color, width) => {
    c.strokeStyle = color; c.lineWidth = width; c.stroke(path);
  };
  const hair = new Path2D('M-107 0H-21 M21 0H107 M0 24V142');
  for (const sign of [-1, 1]) for (const x of [46,76]) {
    hair.moveTo(sign*x, -6); hair.lineTo(sign*x, 6);
  }
  for (const [y,w] of [[46,15],[70,12],[94,9]]) {
    hair.moveTo(-w, y); hair.lineTo(w, y);
  }
  stroke(hair, 'rgba(236,244,250,.48)', 6);
  stroke(hair, '#05070a', 2.6);
  stroke(new Path2D('M-246 0H-100 M100 0H246 M0 130V246'), '#05070a', 7);
  const tip = new Path2D('M-13 18L0 2L13 18');
  stroke(tip, '#200904', 8);
  stroke(tip, '#ff452b', 4);
  shade = new THREE.CanvasTexture(cv);
  shade.colorSpace = THREE.SRGBColorSpace;
  return shade;
}

// A contrast rim and illuminated core on one plane. Share across all
// fitted sights and fade the mark out when the eye leaves the window.
const marks = new Map();
function reflexMark(kind, green) {
  const key = kind === 'ring' ? 'ring' : green ? 'green' : 'red';
  if (marks.has(key)) return marks.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d'), ring = kind === 'ring';
  c.translate(64, 64);
  const ink = green ? '#47ff87' : '#ff4631';
  if (ring) {
    c.beginPath();
    c.arc(0, 0, 39, 0, Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      c.moveTo(34, 0); c.lineTo(56, 0); c.rotate(Math.PI / 2);
    }
    c.lineWidth = 13; c.strokeStyle = 'rgba(15,5,2,.72)'; c.stroke();
    c.lineWidth = 6; c.strokeStyle = ink; c.stroke();
  }
  c.beginPath(); c.arc(0, 0, ring ? 8 : 31, 0, Math.PI * 2);
  c.lineWidth = ring ? 12 : 28; c.strokeStyle = 'rgba(12,6,3,.76)'; c.stroke();
  c.fillStyle = ink; c.fill();
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  marks.set(key, texture);
  return texture;
}

// the reticle of an optic, centred on the point that sits on the crosshair. aim(k): k from 0, held low, to 1, aimed
// The weapon and hands settle around the sight before the mark lights up.
const sightLock = 0.9;
function sightFor(G, id) {
  const r = G.reticle, root = new THREE.Group(); if (!r) return null;
  if (r.kind === 'dot' || r.kind === 'ring') {
    const ring = r.kind === 'ring', size = r.size * (ring ? 1.85 : 1.5);
    const mark = flat(new THREE.PlaneGeometry(size, size), 0xffffff);
    mark.material.map = reflexMark(r.kind, !ring && id === AR);
    mark.material.depthWrite = false;
    root.add(mark);
    return { root, aim(k, height) {
      root.visible = k > sightLock;
      mark.material.opacity = span(k, sightLock, 0.99);
      // Keep the ring legible on short landscape displays.
      if (ring) mark.scale.setScalar(clamp(540 / height, 1, 1.65));
    } };
  }
  if (r.kind !== 'x3') return null;
  // a scope: a disc in the eyepiece keeps the gun behind it from being drawn, so all you see in it is the world, zoomed
  const q = G.scope.r, hole = new THREE.Mesh(new THREE.CircleGeometry(q, 40), new THREE.MeshBasicMaterial({ colorWrite: false })); hole.renderOrder = -10; hole.position.z = -0.001;
  const dim = flat(new THREE.CircleGeometry(q, 40), 0x05080c), edge = flat(new THREE.CircleGeometry(q, 40), 0xffffff); edge.material.map = shadeTex(); dim.renderOrder = 4; dim.position.z = edge.position.z = -0.001;
  root.add(hole, edge, dim); return { root, aim: k => { const on = k > sightLock; for (const m of root.children) m.visible = on; dim.material.opacity = 1 - span(k, sightLock, 0.99); } };
}

export function prepareFlash(renderer, camera, scene) {
  const plane = flash.root.children[0];
  renderer.initTexture(plane.material.map);
  renderer.compile(plane, camera, scene);
}

// ---------- the arms ----------
const sleeveM = new THREE.MeshLambertMaterial({ color: 0x55593f }); // never drawn: holds the uniform's colour and pattern
let arms = null, waiting = null;
export function initVM(scene) {
  scene.add(vm.root, healVM.root, flash.root, flash.light); waiting = scene;
  const idle = window.requestIdleCallback || (f => setTimeout(f, 300)); let i = 0;
  const next = () => { if (i < 6) { vmGun(i++); idle(next); } else healParts(); }; idle(next); // the rest of the guns, then the heals, one at a time, when there's nothing better to do
}
function armsReady() {
  if (!waiting || (arms && !arms.temporary)) return arms;
  const rig = makeArms();
  if (rig || !arms) {
    arms?.dispose();
    arms = rig || backupArms();
    arms.look(sleeveM);
    waiting.add(arms.root);
  }
  return arms;
}

// ---------- muzzle flash ----------
const flash = { root: new THREE.Group(), light: new THREE.PointLight(0xffb060, 0, 3, 1.5) };
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.translate(64, 64);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 62); glow.addColorStop(0, 'rgba(255,250,225,1)'); glow.addColorStop(0.18, 'rgba(255,214,130,.9)'); glow.addColorStop(0.5, 'rgba(255,130,40,.28)'); glow.addColorStop(1, 'rgba(255,80,10,0)');
  c.fillStyle = glow; for (let i = 0; i < 7; i++) { c.save(); c.rotate(i / 7 * Math.PI * 2 + (i % 2) * 0.2); c.beginPath(); c.moveTo(-9, 0); c.quadraticCurveTo(-5, -30, 0, -(i % 2 ? 44 : 62)); c.quadraticCurveTo(5, -30, 9, 0); c.fill(); c.restore(); }
  c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const M = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), geo = new THREE.PlaneGeometry(1, 1);
  const front = new THREE.Mesh(geo, M), a = new THREE.Mesh(geo, M), b = new THREE.Mesh(geo, M); // a burst facing you and two tongues along the barrel
  a.rotation.y = b.rotation.y = Math.PI / 2; b.rotation.x = 0; b.rotation.order = 'ZYX'; b.rotation.z = Math.PI / 2; for (const m of [a, b]) { m.scale.set(1.7, 0.7, 1); m.position.z = -0.35; }
  // Keep the point light in the view scene at zero intensity between
  // shots. Changing the light count recompiles the arms and weapon.
  // Flat additive planes have no back layer to sort.
  M.forceSinglePass = true;
  flash.root.add(front, a, b); flash.root.visible = false;
}

// ---------- healing props ----------
const healVM = { root: new THREE.Group() }; healVM.root.visible = false;
const TURNS = 3.7, STARTED = 1.5; // turns of the bandage on the arm when it's done, and when it comes into view
function healParts() { // the models are in heals.js; made the first time they're needed
  if (healVM.kit) return healVM; const V3 = () => new THREE.Group();
  healVM.wound = V3(); healVM.wrap = windings(TURNS, (y, a) => 0.0635 - y * 0.115 + 0.0065 * Math.cos(a - 2.35)) /* the sleeve, measured */; healVM.roll = rollModel(0.024); healVM.strip = stripModel(); healVM.clip = clipModel(); healVM.wound.add(healVM.wrap.mesh, healVM.roll, healVM.strip, healVM.clip);
  const m = medkitParts(); healVM.kit = V3(); healVM.lid = V3(); healVM.lid.position.set(0, MED.BASE, -MED.D / 2); healVM.lid.add(m.lid); healVM.take = m.take; healVM.kit.add(m.base, healVM.lid); healVM.root.add(healVM.wound, healVM.kit, ...m.take);
  healVM.root.traverse(o => { o.frustumCulled = false; }); return healVM;
}
export function resetViewPose() {
  vm.ads = vm.spr = vm.switchT = vm.swayX = vm.swayY = vm.bob = 0;
}

// The full-screen scope skips the gun and hand transforms. Keep the same
// raise animation running underneath so releasing it starts at the eye.
export function advanceAim(dt, aiming, adsK, sprint) {
  vm.ads += ((aiming ? 1 : 0) - vm.ads) * Math.min(1, dt * 14 * (aiming ? adsK || 1 : 1));
  vm.spr += ((sprint ? 1 : 0) - vm.spr) * Math.min(1, dt * 10);
  vm.swayX *= Math.pow(0.002, dt); vm.swayY *= Math.pow(0.002, dt);
}

export function advanceVM(dt) {
  vm.kick = Math.max(0, vm.kick - dt * 7); vm.switchT = Math.max(0, vm.switchT - dt);
}

const shellM = new THREE.MeshStandardMaterial({ color: 0x8a1c14, roughness: 0.55 }), shell = new THREE.Group(); // the shotgun shell in your fingers
{ const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.045, 14), shellM), b = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.014, 14), new THREE.MeshStandardMaterial({ color: 0xb08a3a, metalness: 0.8, roughness: 0.35 })); b.position.y = -0.028; shell.add(c, b); shell.rotation.x = -Math.PI / 2; shell.visible = false; shell.name = 'reloadShell'; vm.root.add(shell); }

// ---------- each frame ----------
// a hand: p the middle of the palm, f where the fingers point, n which way the palm faces, all in the gun's space
const hand = (p, f, n, fingers) => ({ p, f, n, fingers });
const blend = (a, b, k) => hand(a.p.clone().lerp(b.p, k), a.f.clone().normalize().lerp(b.f.clone().normalize(), k), a.n.clone().normalize().lerp(b.n.clone().normalize(), k), k > 0.5 ? b.fingers : a.fingers);
// keys: [time, hand] in order; eased from one to the next
function along(keys, t) { for (let i = 0; i + 1 < keys.length; i++) if (t <= keys[i + 1][0]) return blend(keys[i][1], keys[i + 1][1], span(t, keys[i][0], keys[i + 1][0])); return keys.at(-1)[1]; }

// how each hand rests on each gun: fitted to the gun's own surface (tools/fitgrips.mjs)
const fit = q => q && hand(V(...q.p), V(...q.f), V(...q.n), q.a), HOLD = GRIPS.map(g => ({ R: fit(g.R), L: fit(g.L) })), FOREHOLD = Object.fromEntries(Object.entries(FORE).map(([k, l]) => [k, l.map(fit)])), at = h => hand(h.p.clone(), h.f.clone(), h.n.clone(), h.fingers);
const shift = (h, x, y, z, fingers = h.fingers) => ({ ...h, p: h.p.clone().add(V(x, y, z)), fingers });

// s: { dt, now, id, speed (0..1+ of a run), aiming, adsK (how fast it comes up to the eye, 1 or none is normal), sprint, reload (0..1, 0 when not), shot (seconds since you fired),
//      ammo, scoped } — moves the gun, its parts and both hands
export function poseVM(s) {
  const g = vmGun(s.id), u = g.userData, G = u.G, dt = s.dt, knife = s.id === KNIFE; if (vm.id !== s.id) showGun(s.id);
  healVM.root.visible = false; vm.root.visible = true;
  advanceAim(dt, s.aiming && !knife, s.adsK, s.sprint);
  const sp = s.speed, a = smooth(clamp(vm.ads, 0, 1)), hip = 1 - a, k = s.reload, rl = k > 0 ? Math.min(span(k, 0, 0.12), 1 - span(k, 0.86, 1)) : 0, spr = vm.spr * (1 - rl), kick = vm.kick * (1 - 0.6 * a);
  const breath = Math.sin(s.now * 1.6) * 0.0016 * (1 - (G.relief ? 1 : 0.8) * a), sw = vm.switchT * 0.8;
  // the gun
  const H = HIP[s.id], p = vm.root.position.set(H[0], H[1], H[2]).lerp(V(-G.sight.x, -G.sight.y, -(G.relief ?? RELIEF[s.id]) - G.sight.z), a);
  const aligned = a * (1 - span(sw, 0, 0.04)) * (1 - rl);
  u.sight?.aim?.(aligned, s.height || 540);
  p.x += (vm.swayX * 0.8 + Math.sin(vm.bob) * 0.0085 * sp) * hip - spr * 0.05; p.y += (vm.swayY * 0.8 - Math.abs(Math.cos(vm.bob)) * 0.0085 * sp) * hip - sw - spr * 0.03 + breath; p.z += kick * 0.045;
  const slash = knife ? Math.sin(Math.PI * Math.sqrt(1 - clamp(vm.kick, 0, 1))) * (vm.kick > 0 ? 1 : 0) : 0;
  const r = knife ? quat(0.75 - slash * 0.95 - spr * 0.3, 0.42 + slash * 0.75, 0.12 + slash * 0.5) : quat(kick * 0.11 + sw * 1.2 + breath * 2 - vm.swayY * 0.6 * hip, -vm.swayX * 0.9 * hip + 0.02 * hip, -vm.swayX * 0.8 * hip);
  if (knife) p.add(V(-slash * 0.15, slash * 0.05, -slash * 0.08));
  else { r.multiply(quat(-0.24 * spr, 0.72 * spr, 0.32 * spr)); if (rl) { r.multiply(quat(...RELOAD_TILT[s.id].map(v => v * rl))); p.add((s.id === RPG ? V(0.02, -0.01, 0.2) : V(-0.035, 0.035, -0.02)).multiplyScalar(rl)); } }
  // Recoil already turns the aim ray in game.js. Rotate the weapon
  // around the sight so the animation doesn't apply a second aim offset.
  if (!knife && aligned > 0.55) {
    sightPivot.copy(G.sight).applyQuaternion(r).add(p);
    const center = span(aligned, 0.55, sightLock);
    p.x -= sightPivot.x * center;
    p.y -= sightPivot.y * center;
  }
  vm.root.quaternion.copy(r); vm.root.updateMatrix();

  // the hands and the moving parts
  let R = knife ? hand(V(0, 0, 0), V(0.05, -1, -0.12), V(-1, -0.05, 0), 'fist') : at(HOLD[s.id].R), L = knife ? null : at(FOREHOLD[G.hold]?.[s.id] || HOLD[s.id].L);
  u.mag.position.set(0, 0, 0); u.mag.visible = s.id !== RPG || s.ammo > 0 || k > 0.3; u.pump.position.set(0, 0, 0); u.pump.rotation.set(0, 0, 0); shell.visible = false;
  const t = s.shot;
  if (s.id === SHOTGUN) { const c = k ? (k > 0.84 ? Math.sin(Math.PI * clamp((k - 0.86) / 0.13, 0, 1)) : 0) : t > 0.16 && t < 0.62 ? Math.sin(Math.PI * (t - 0.16) / 0.46) : 0; u.pump.position.z = c * 0.085; L.p.z += c * 0.085; }
  else if ((s.id === SMG || s.id === AR) && t < 0.07 && !k) u.pump.position.z = Math.sin(Math.PI * t / 0.07) * (s.id === AR ? 0 : 0.03);
  if (k > 0 && L) {
    const rest = L;
    if (s.id === SHOTGUN && !G.magHold) { // one shell at a time, up from the belt and in through the bottom
      const port = hand(V(-0.012, -0.022, -0.095), V(0.35, 0.45, -0.85), V(0.45, 0.85, 0.1), 'pinch'), n = clamp(s.reloadRounds ?? 4, 1, 8), q = clamp((k - 0.1) / 0.72, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i;
      const belt = shift(port, -0.1, -0.2, 0.1), push = shift(port, 0, 0.012, -0.03);
      L = k < 0.1 ? along([[0, rest], [0.1, belt]], k) : k < 0.82 ? along([[0, belt], [0.42, port], [0.62, push], [1, i === n - 1 ? shift(rest, 0, -0.03, 0.05) : belt]], f) : along([[0.82, shift(rest, 0, -0.03, 0.05)], [0.87, rest]], k);
      if (k > 0.84) L.p.z += u.pump.position.z;
      shell.visible = k > 0.1 && k < 0.82 && f < 0.6; shell.position.copy(L.p).add(V(0.02, 0.03, -0.045));
    } else if (s.id === RPG) { // the next rocket, up from the left and back into the tube
      const at = G.mag ? u.magAt : V(), hold = hand(V(at.x - 0.01, at.y - 0.05, at.z + 0.12), V(0.7, 0.2, -0.6), V(0.15, 1, 0), 'mag'), d = k < 0.34 ? null : V(0, -0.01, -0.13).lerp(V(-0.12, -0.42, -0.05), 1 - span(k, 0.34, 0.56)).multiplyScalar(1 - span(k, 0.6, 0.76));
      L = along([[0, rest], [0.3, shift(hold, -0.12, -0.42, -0.05)], [0.34, shift(hold, -0.12, -0.42, -0.05)]], k); if (d) { u.mag.position.copy(d); L = shift(hold, d.x, d.y, d.z); } if (k > 0.78) L = along([[0.78, hold], [0.96, rest]], k);
    } else { // out with the magazine, in with a new one, then the bolt
      const m = u.magAt, D = G.magHold, grab = D ? hand(D.at.clone().add(V(-0.014, -0.014, 0.012)), V(0.2, -0.12, -1), V(0.72, 0.7, 0.05), 'mag') /* a drum is held from below */ : hand(V(m.x - 0.03, m.y - 0.035, m.z + 0.004), V(0.12, 0.12, -1), V(1, 0.05, 0.12), 'mag'), down = V(-0.09, -0.34, 0.12), low = V(0.004, -0.13, 0.012);
      const off = k < 0.17 ? V() : k < 0.32 ? low.clone().multiplyScalar(span(k, 0.17, 0.24)).lerp(down, span(k, 0.23, 0.32)) : k < 0.56 ? down.clone().lerp(low, span(k, 0.38, 0.5)) : low.clone().multiplyScalar(1 - span(k, 0.56, 0.62));
      u.mag.position.copy(off); L = k < 0.17 ? along([[0, rest], [0.12, grab]], k) : shift(grab, off.x, off.y + 0.012 * Math.sin(Math.PI * clamp((k - 0.62) / 0.05, 0, 1)), off.z);
      if (s.id === SHOTGUN) { if (k > 0.66) { L = along([[0.66, grab], [0.83, rest]], k); } }
      else if (s.id === SNIPER) { if (k > 0.66) L = along([[0.66, grab], [0.8, rest]], k); }
      else if (k > 0.66) { const ch = s.id === AR ? hand(V(-0.052, 0.045, -0.05), V(0.25, 0.3, -0.95), V(1, 0.1, 0.2), 'guard') /* a slap on the bolt catch, on the left of the receiver */ : hand(V(-0.058, 0.066, -0.02), V(0.2, 0.25, -1), V(0.9, 0, -0.3), 'pinch'), z = (s.id === AR ? 0 : 0.055) * span(k, 0.77, 0.82) * (1 - span(k, 0.835, 0.85)); u.pump.position.z = z; L = along([[0.66, grab], [0.77, ch], [0.82, s.id === AR ? shift(ch, 0.014, 0, 0) : shift(ch, 0, 0, 0.055)], [0.85, s.id === AR ? shift(ch, -0.03, 0, 0) : shift(ch, -0.02, 0.01, 0.07)], [1, rest]], k); }
    }
  }
  if (s.id === SNIPER) { // the bolt: up, back, forward, down, with the right hand
    const b = k ? clamp((k - 0.72) / 0.24, 0, 1) : clamp((t - 0.14) / 0.72, 0, 1);
    if (b > 0 && b < 1) {
      const up = span(b, 0.2, 0.32) * (1 - span(b, 0.72, 0.82)), back = span(b, 0.32, 0.46) * (1 - span(b, 0.52, 0.72)); u.pump.position.z = back * 0.085;
      const B = 0.082, th = up * 1.05, knob = V(0.058, 0.043 - B, 0.05); const c = Math.cos(th), sn = Math.sin(th); u.pump.rotation.z = th; u.pump.position.set(sn * B, B - c * B, back * 0.085); // turns about the bolt, not the grip
      const kp = V(knob.x * c - knob.y * sn, knob.x * sn + knob.y * c + B, knob.z + back * 0.085), on = hand(kp.add(V(0.024, -0.004, 0.012)), V(-0.35, 0.3, -0.9), V(-0.9, 0.1, -0.3), 'pinch');
      const rest = R; R = b < 0.2 ? along([[0, rest], [0.2, on]], b) : b < 0.82 ? on : along([[0.82, on], [1, rest]], b);
    }
  }
  const A = armsReady(); if (A) { // the gun's space to camera space, then reach
    const world = h => h && { p: h.p.clone().applyQuaternion(r).add(p), f: h.f.clone().applyQuaternion(r), n: h.n.clone().applyQuaternion(r), fingers: h.fingers };
    const off = hand(V(-0.2, -0.36 + slash * 0.03, -0.2), V(0.4, 0.5, -0.8), V(0.8, 0.1, 0.4), 'fist');
    A.pose({ R: world(R), L: world(L) || off, Rpole: V(0.62, -1, 0.3), Lpole: V(-0.62, -1, 0.15), dt }); A.root.visible = true;
  }
  // the flash
  const on = s.now < vm.flashUntil; flash.root.visible = on; flash.light.intensity = on ? 2.2 : 0;
  if (on) { flash.root.position.copy(u.muzzle).applyMatrix4(vm.root.matrix); flash.light.position.copy(flash.root.position); flash.root.quaternion.copy(r); const z = s.id === SMG ? 0.22 : s.id === AR ? 0.28 : 0.42, w = Math.random(); flash.root.scale.setScalar(z * (0.8 + w * 0.5)); flash.root.children[0].rotation.z = w * 6.28; }
}
// healing: u { type, start, end }
const UP = V(0, 1, 0), LIP = V(0, MED.BASE, MED.D / 2);
export function poseHeal(u, now, dt) {
  const T = u.end - u.start, t = now - u.start, med = u.type === 'medkit', up = span(t, 0, 0.3) * (1 - span(t, T - 0.18, T)), y = (up - 1) * 0.3 + Math.sin(now * 2.6) * 0.003, h = healParts();
  vm.root.visible = flash.root.visible = false; flash.light.intensity = 0; h.root.visible = true; h.kit.visible = med; h.wound.visible = !med; for (const m of h.take) m.visible = med;
  const A = armsReady(), pose = med ? useKit(h, t, T, y, now) : windOn(h, t, T, y); if (A) { A.root.visible = true; A.pose({ ...pose, dt }); } else pose.R?.call?.(null, V(-0.2, -0.3, -0.2), V(0, -0.1, -0.36));
}
// the left forearm across you, and the right hand taking the roll round it: over the top, down the near side, under and
// up behind. It pays out as it goes, and at the end you lay the last of it down and clip it
function windOn(h, t, T, y) {
  const n0 = mix(STARTED, TURNS, clamp((t - 0.3) / (T - 0.85), 0, 1)), n = Math.min(TURNS, n0 + 0.13 * Math.sin(n0 * 6.283 - 2.3)) /* quicker over the top, where your arm is in the way */, done = span(t, T - 0.57, T - 0.47), rho = 0.024 - 0.011 * (n - STARTED) / (TURNS - STARTED);
  const L = hand(V(0.1, -0.05 + y, -0.47), V(0.78, 0.42, -0.5), V(0.25, -0.75, -0.6), 'fist');
  const R = (elbow, wrist) => {
    const d = wrist.clone().sub(elbow).normalize(), [a, along, r] = h.wrap.end(n); h.wrap.turn(n);
    h.wound.position.copy(elbow).addScaledVector(d, 0.065); h.wound.quaternion.setFromUnitVectors(UP, d);
    const off = r + mix(0.022, 0.001, done) + rho, out = V(Math.cos(a), 0, Math.sin(a)), way = V(-Math.sin(a), 0, Math.cos(a)), c = out.clone().multiplyScalar(off).addScaledVector(way, 0.03 * (1 - done)).setY(along);
    h.roll.visible = h.strip.visible = done < 1; h.roll.position.copy(c); h.roll.rotation.set(0, -n * 9, 0); h.roll.scale.set(rho / 0.024, 1, rho / 0.024);
    const from = out.clone().multiplyScalar(r).setY(along), to = c.clone().addScaledVector(out, -rho * 0.9), g = to.clone().sub(from), l = g.length(); g.normalize(); // the band between the arm and the roll, pulled tight
    h.strip.position.copy(from).add(to).multiplyScalar(0.5); h.strip.scale.set(1, 1, l); h.strip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP, V().crossVectors(g, UP), g));
    h.clip.visible = done > 0.5; h.clip.position.copy(from).addScaledVector(out, 0.0015); h.clip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(way, out, V().crossVectors(way, out)));
    const q = h.wound.quaternion, o = out.clone().applyQuaternion(q), lift = span(t, T - 0.3, T - 0.12); c.addScaledVector(out, mix(rho + 0.009, rho * 0.2, done) + 0.05 * lift).applyQuaternion(q).add(h.wound.position);
    return hand(c, V(-0.72, 0.3, -0.62), o.multiplyScalar(-1).add(V(-0.25, 0, -0.35)), done > 0.5 ? 'mag' : 'pinch');
  };
  const over = 0.5 + 0.5 * Math.cos(n * 6.283 - 2.7); // the elbow comes up as the hand goes over the top
  return { R, L, Rpole: V(1, mix(-0.75, -0.15, over), 0.3), Lpole: V(-0.8, -0.8, 0.3) };
}
// unzip the pouch and lay it open, take out a dressing, a roll and an injector one after the other and use them on
// yourself, out of view, then shut it
function useKit(h, t, T, y, now) {
  const K = h.kit, open = span(t, 0.55, 0.95) * (1 - span(t, T - 0.62, T - 0.34)); K.position.set(-0.012, -0.17 + y, -0.48); K.rotation.set(0.72, 0.06, Math.sin(now * 2.2) * 0.012); h.lid.rotation.x = -open * 2.3; K.updateMatrix();
  const on = (p, f, n, fingers) => hand(p.applyMatrix4(K.matrix), f.applyQuaternion(K.quaternion), n.applyQuaternion(K.quaternion), fingers), edge = (x, z = 0) => on(V(x, LIP.y + 0.004, LIP.z + 0.006 + z), V(-0.3, 0.1, -1), V(-0.35, -0.75, -0.5), 'pinch');
  const L = on(V(-MED.W / 2 - 0.006, 0.004, 0.012), V(0.3, 0.12, -1), V(1, 0.42, 0), 'mag'), off = hand(V(0.2, -0.36, -0.24), V(-0.5, 0.2, -0.85), V(-0.8, 0.3, 0), 'mag'), self = hand(V(0.07, -0.36 + Math.sin(t * 9) * 0.008, -0.2), V(-0.85, 0.1, -0.3), V(-0.2, 0, 1), 'pinch');
  const t0 = 0.95, one = (T - 0.7 - t0) / TAKE.length, i = clamp(Math.floor((t - t0) / one), 0, TAKE.length - 1), q = (t - t0) / one - i, pick = k => on(V(...TAKE[k]).add(V(0.06, 0.026, 0.012)), V(-0.42, -0.35, -0.85), V(-0.85, -0.5, 0.15), 'pinch') /* by its right end, so you see what it is */, over = k => shift(pick(k), 0.015, 0.075, 0.05);
  let R;
  if (t < t0) R = along([[0, off], [0.26, edge(-0.07)], [0.52, edge(0.1)], [0.68, on(V(0.125, LIP.y + 0.05, 0.02), V(-0.2, 0.5, -0.9), V(-1, 0, 0), 'mag')], [t0, over(0)]], t); // the zip, along the front
  else if (t < T - 0.7) R = along([[0, i ? self : over(0)], [0.2, over(i)], [0.32, pick(i)], [0.4, pick(i)], [0.52, over(i)], [0.74, self], [1, self]], q);
  else R = along([[T - 0.7, self], [T - 0.55, on(V(0.06, 0.16, -0.05), V(-0.3, 0.3, -0.9), V(-0.1, -0.2, 1), 'mag')], [T - 0.34, on(V(0.05, MED.BASE + MED.LID + 0.012, 0.02), V(-0.45, 0, -0.9), V(0, -1, 0), 'guard')], [T, on(V(0.05, MED.BASE + MED.LID + 0.012, 0.02), V(-0.45, 0, -0.9), V(0, -1, 0), 'guard')]], t); // and shut
  h.take.forEach((m, k) => { // in its place until you pick it up, in your fingers until it's used
    const gone = k < i || (k === i && (q > 0.76 || t > T - 0.7)), held = k === i && t > t0 && q > 0.36; m.visible = !gone; m.quaternion.copy(K.quaternion); m.position.set(...TAKE[k]).applyMatrix4(K.matrix); if (held) m.position.sub(pick(k).p).add(R.p).add(V(-0.026, 0.03, 0.04).multiplyScalar(span(q, 0.38, 0.5))); // held up where you can see it
  });
  return { R, L, Rpole: V(0.75, -0.8, 0.3), Lpole: V(-0.7, -0.9, 0.2) };
}
// how the gun leans over while you reload it: [nose up, turned in, rolled], so you see what your hand is doing
// Keep the barrel below the sightline. Roll the receiver toward the eye
// so the magazine and shell handoffs remain visible.
const RELOAD_TILT = [
  [0.02, 0.06, -0.42], [-0.04, 0.08, -0.75], [-0.04, 0.04, -0.4],
  [-0.04, 0.05, -0.42], [-0.05, 0.2, -0.1], [0, 0, 0]
];
// the muzzle in the camera's space. The gun is drawn with a narrower view than the world, so it's spread to match: a
// tracer then starts where you see the muzzle
export function muzzleLocal(fov, vmFov) {
  vm.root.updateMatrix(); const m = vmGun(vm.id).userData.muzzle.clone().applyMatrix4(vm.root.matrix), k = Math.tan(fov * Math.PI / 360) / Math.tan(vmFov * Math.PI / 360);
  m.x *= k; m.y *= k; return m;
}
