// First person: your gun at its real size, and your own two arms holding it.
// Everything here lives in camera space (the eye at the origin, looking down -z) in its own small scene, drawn over the
// world. The arms are the soldier model's sleeves and gloves (soldier.js makeArms); the guns are guns.js at full detail.
// Nothing is a recorded animation: each frame says where the gun is and where each hand should be, and the arms reach.
import * as THREE from 'three';
import { ATTACH, attachFits } from './attachments.js';
import { gunBuild } from './guns.js';
import { FORE, GRIPS } from './grips.js';
import { makeArms } from './soldier.js';
import { follow, newGait, settleRecoil } from './motion.js';
import { applyLook } from './skins.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, smooth = k => k * k * (3 - 2 * k);
const span = (k, a, b) => smooth(clamp((k - a) / (b - a), 0, 1)); // 0 before a, 1 after b
const eul = new THREE.Euler(), quat = (x, y, z) => new THREE.Quaternion().setFromEuler(eul.set(x, y, z, 'YXZ'));
export const SMG = 0, SHOTGUN = 1, SNIPER = 2, AR = 3, RPG = 4, KNIFE = 5;

export const vm = { root: new THREE.Group(), kick: 0, switchT: 0, flashUntil: 0, swayX: 0, swayY: 0, gait: newGait(), reduced: false, recoil: { offset: 0, velocity: 0 }, ads: 0, spr: 0, id: -1 };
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
  const u = g.userData, m = u.m, ids = dress ? Object.keys(ATTACH).filter(k => attachFits(k, i) && dress.fitted(i, k)) : [], key = ids.join(); if (dress) applyLook(u.camoM, dress.camo[i]);
  if (i === SHOTGUN && g.visible) shellM.color.setHex(ids.includes('hv') ? 0x15171a : 0x8a1c14);
  if (key === u.key) return; u.key = key; u.hv = ids.includes('hv');
  const G = gunBuild(i, 1, ids), old = u.G; u.G = G;
  for (const k of ['camo', 'dark', 'glass', 'mag', 'pump']) { m[k].visible = !!G[k]; if (G[k]) m[k].geometry = G[k]; } old?.dispose();
  m.beam.visible = !!G.beam; if (G.beam) { m.beam.material = beamM(G.beam.color); m.beam.position.copy(G.beam.at); m.beam.position.z -= 2.002; }
  if (u.sight) g.remove(u.sight.root); u.sight = sightFor(G, i); if (u.sight) { u.sight.root.position.copy(G.sight); g.add(u.sight.root); }
  u.muzzle = G.muzzle; u.magAt = G.mag ? new THREE.Box3().setFromBufferAttribute(gunBuild(i, 1).mag?.attributes.position || G.mag.attributes.position).getCenter(V()) : null;
}
// camo and uniform ids from progress.js LOOKS; fitted(i, k): is attachment k on weapon i
export function dressGuns(camo, uniform, fitted) { dress = { camo, uniform, fitted }; guns.forEach(dressGun); applyLook(sleeveM, uniform); arms?.look(sleeveM); }
export function resetWeaponMotion() {
  vm.kick = vm.recoil.offset = vm.recoil.velocity = vm.ads = vm.flashUntil = 0;
}
export function showGun(id) {
  if (id !== vm.id) resetWeaponMotion();
  vm.id = id;
  const gun = vmGun(id);
  if (id === SHOTGUN) shellM.color.setHex(gun.userData.hv ? 0x15171a : 0x8a1c14);
  guns.forEach((g, i) => { if (g.parent === vm.root) g.visible = i === id; });
}

// ---------- what you see in a sight ----------
const flat = (geo, color, o = 1) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, toneMapped: false, depthTest: false, transparent: true, opacity: o })); m.renderOrder = 3; return m; };
const bars = list => { const p = [], add = (...q) => { for (const [x, y] of q) p.push(x / 1000, y / 1000, 0); }; for (const [x, y, w, h] of list) add([x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; }; // millimetres: [x, y, width, height]
let shade = null; // the dark edge you get round the picture in a scope
function shadeTex() { if (shade) return shade; const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), r = c.createRadialGradient(128, 128, 88, 128, 128, 127); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(0.55, 'rgba(0,0,0,.16)'); r.addColorStop(0.85, 'rgba(0,0,0,.72)'); r.addColorStop(1, 'rgba(0,0,0,1)'); c.fillStyle = r; c.fillRect(0, 0, 256, 256); return (shade = new THREE.CanvasTexture(cv)); }
// the reticle of an optic, centred on the point that sits on the crosshair. aim(k): k from 0, held low, to 1, aimed
function sightFor(G, id) {
  const r = G.reticle, root = new THREE.Group(); if (!r) return null;
  if (r.kind === 'dot') { root.add(flat(new THREE.CircleGeometry(r.size / 2 * 1.15, 16), id === AR ? 0x3dff7a : 0xff3030)); return { root }; }
  if (r.kind === 'ring') { const R = r.size / 2, red = 0xff3a26; root.add(flat(new THREE.CircleGeometry(0.00033, 16), red), flat(new THREE.RingGeometry(R - 0.00013, R + 0.00013, 48), red, 0.95), flat(bars([0, 1, 2, 3].map(i => i % 2 ? [0, (i - 2) * 2.75, 0.24, 0.9] : [(i - 1) * 2.75, 0, 0.9, 0.24])), red, 0.95)); return { root }; }
  if (r.kind !== 'x3') return null;
  // a scope: a disc in the eyepiece keeps the gun behind it from being drawn, so all you see in it is the world, zoomed
  const q = G.scope.r, hole = new THREE.Mesh(new THREE.CircleGeometry(q, 40), new THREE.MeshBasicMaterial({ colorWrite: false })); hole.renderOrder = -10; hole.position.z = -0.001;
  const dim = flat(new THREE.CircleGeometry(q, 40), 0x05080c), edge = flat(new THREE.CircleGeometry(q, 40), 0xffffff); edge.material.map = shadeTex(); dim.renderOrder = 4; dim.position.z = edge.position.z = -0.001;
  const ink = flat(bars([[-11, 0, 9, 0.42], [11, 0, 9, 0.42], [0, -12, 0.42, 7], [-4, 0, 5, 0.11], [4, 0, 5, 0.11], [0, -5, 0.11, 7], [0, -3, 1.9, 0.11], [0, -4.6, 1.5, 0.11], [0, -6.2, 1.1, 0.11], [-3, 0, 0.11, 0.7], [3, 0, 0.11, 0.7], [-5, 0, 0.11, 0.7], [5, 0, 0.11, 0.7]]), 0x050505);
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.0008, -0.0011); s.lineTo(0.00052, -0.0011); s.lineTo(0, -0.00039); s.lineTo(-0.00052, -0.0011); s.lineTo(-0.0008, -0.0011); const tip = flat(new THREE.ShapeGeometry(s), 0xff2a1c);
  root.add(hole, edge, ink, tip, dim); return { root, aim: k => { const on = k > 0.5; for (const m of root.children) m.visible = on; dim.material.opacity = 1 - span(k, 0.5, 0.92); } };
}

// ---------- the arms ----------
const sleeveM = new THREE.MeshLambertMaterial({ color: 0x55593f }); // never drawn: holds the uniform's colour and pattern
let arms = null, waiting = null;
export function initVM(scene) {
  scene.add(vm.root, healVM.root, flash.root); waiting = scene;
  const idle = window.requestIdleCallback || (f => setTimeout(f, 300)); let i = 0;
  const next = () => { if (i < 6) { vmGun(i++); idle(next); } }; idle(next); // the rest of the guns, one at a time, when there's nothing better to do
}
function armsReady() { if (!arms && waiting) { arms = makeArms(); if (arms) { arms.look(sleeveM); waiting.add(arms.root); } } return arms; }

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
  flash.root.add(front, a, b, flash.light); flash.root.visible = false;
}

// ---------- healing props ----------
const healVM = { root: new THREE.Group(), roll: new THREE.Group(), medkit: new THREE.Group(), lid: new THREE.Group() };
{
  const M = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), gauze = M(0xe9e4d6), white = M(0xeeebe2, 0.6), green = M(0x2f7a48, 0.6), inside = M(0x7a2a20);
  const bx = (g, m, w, h, d, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  healVM.wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.047, 1, 20), gauze); // grows along the forearm as you go
  const r = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 18), gauze); healVM.roll.add(r);
  healVM.strip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1, 0.002), gauze); // from the roll to the arm
  bx(healVM.medkit, white, 0.24, 0.075, 0.16, 0, 0, 0); bx(healVM.medkit, inside, 0.225, 0.004, 0.145, 0, 0.037, 0); bx(healVM.medkit, gauze, 0.06, 0.03, 0.05, -0.06, 0.04, 0.02); bx(healVM.medkit, gauze, 0.05, 0.025, 0.09, 0.05, 0.04, 0);
  healVM.lid.position.set(0, 0.04, -0.08); healVM.medkit.add(healVM.lid); bx(healVM.lid, white, 0.24, 0.022, 0.16, 0, 0.011, 0.08); bx(healVM.lid, green, 0.09, 0.004, 0.028, 0, 0.0235, 0.08); bx(healVM.lid, green, 0.028, 0.004, 0.09, 0, 0.0235, 0.08);
  healVM.root.add(healVM.wrap, healVM.roll, healVM.strip, healVM.medkit); healVM.root.visible = false;
}
const shellM = new THREE.MeshStandardMaterial({ color: 0x8a1c14, roughness: 0.55 }), shell = new THREE.Group(); // the shotgun shell in your fingers
{ const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.045, 14), shellM), b = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.014, 14), new THREE.MeshStandardMaterial({ color: 0xb08a3a, metalness: 0.8, roughness: 0.35 })); b.position.y = -0.028; shell.add(c, b); shell.rotation.x = -Math.PI / 2; shell.visible = false; vm.root.add(shell); }

// ---------- each frame ----------
// a hand: p the middle of the palm, f where the fingers point, n which way the palm faces, all in the gun's space
const hand = (p, f, n, fingers) => ({ p, f, n, fingers });
const blend = (a, b, k) => hand(a.p.clone().lerp(b.p, k), a.f.clone().normalize().lerp(b.f.clone().normalize(), k), a.n.clone().normalize().lerp(b.n.clone().normalize(), k), k > 0.5 ? b.fingers : a.fingers);
// keys: [time, hand] in order; eased from one to the next
function along(keys, t) { for (let i = 0; i + 1 < keys.length; i++) if (t <= keys[i + 1][0]) return blend(keys[i][1], keys[i + 1][1], span(t, keys[i][0], keys[i + 1][0])); return keys.at(-1)[1]; }

// how each hand rests on each gun: fitted to the gun's own surface (tools/fitgrips.mjs)
const fit = q => q && hand(V(...q.p), V(...q.f), V(...q.n), q.a), HOLD = GRIPS.map(g => ({ R: fit(g.R), L: fit(g.L) })), FOREHOLD = Object.fromEntries(Object.entries(FORE).map(([k, l]) => [k, l.map(fit)])), at = h => hand(h.p.clone(), h.f.clone(), h.n.clone(), h.fingers);
const shift = (h, x, y, z, fingers = h.fingers) => ({ ...h, p: h.p.clone().add(V(x, y, z)), fingers });

const RETURN_RATE = [45, 30, 27, 39, 24], aimPivot = V();
// s: { dt, now, id, aiming, adsK (how fast it comes up to the eye, 1 or none is normal), sprint, reload (0..1, 0 when not), shot (seconds since you fired),
//      ammo } — moves the gun, its parts and both hands
export function poseVM(s) {
  const g = vmGun(s.id), u = g.userData, G = u.G, dt = s.dt, knife = s.id === KNIFE; if (vm.id !== s.id) showGun(s.id);
  healVM.root.visible = false; vm.root.visible = true;
  vm.switchT = Math.max(0, vm.switchT - dt);
  const decay = Math.pow(0.002, dt);
  vm.swayX *= decay; vm.swayY *= decay;
  vm.ads = follow(vm.ads, s.aiming && !knife ? 1 : 0, 16 * (s.aiming ? s.adsK || 1 : 1), dt);
  vm.spr = follow(vm.spr, s.sprint ? 1 : 0, s.sprint ? 13 : 29, dt);
  const a = smooth(vm.ads), hip = 1 - a, k = s.reload, rl = k > 0 ? Math.min(span(k, 0, 0.12), 1 - span(k, 0.86, 1)) : 0;
  // The knife uses the kick timer as its swing clock. Guns consume each kick
  // once, keeping only the stock's displacement and speed between frames.
  if (knife) vm.kick = Math.max(0, vm.kick - dt * 7);
  else {
    if (s.shot > 0.5) vm.kick = vm.recoil.offset = vm.recoil.velocity = 0;
    else settleRecoil(vm.recoil, dt, vm.kick, RETURN_RATE[s.id]);
    vm.kick = 0;
  }
  const kick = (knife ? vm.kick : vm.recoil.offset) * (1 - 0.67 * a) * (vm.reduced ? 0.3 : 1);
  const { phase, weight, strafe, slide, impact } = vm.gait;
  const free = hip * (1 - rl), spr = smooth(vm.spr) * free * (vm.reduced ? 0.4 : 1);
  const step = Math.sin(phase) * weight * free, rise = -Math.cos(phase * 2) * weight * free;
  const breath = vm.reduced ? 0 : Math.sin(s.now * 1.6) * 0.0016 * free, sw = smooth(vm.switchT / 0.3) * 0.24;
  const sx = vm.reduced ? 0 : vm.swayX * free, sy = vm.reduced ? 0 : vm.swayY * free;
  // The support hand carries the barrel across the chest on a sprint.
  // Bring the heavier launcher in less so it stays below the sight line.
  const carry = spr * (s.id === RPG ? 0.55 : 1);
  const H = HIP[s.id], p = vm.root.position.set(H[0], H[1], H[2]).lerp(aimPivot.set(-G.sight.x, -G.sight.y, -(G.relief ?? RELIEF[s.id]) - G.sight.z), a);
  u.sight?.aim?.(a);
  p.x += sx * 0.65 + step * 0.01 - strafe * 0.012 * free - carry * 0.033;
  p.y += sy * 0.65 + rise * 0.007 - sw - spr * 0.045 + breath - (0.024 * impact + 0.015 * slide) * free;
  p.z += kick * 0.045 + carry * 0.03 + slide * 0.025 * free;
  const slash = knife ? Math.sin(Math.PI * Math.sqrt(1 - clamp(vm.kick, 0, 1))) * (vm.kick > 0 ? 1 : 0) : 0;
  const roll = step * 0.018 + (strafe * 0.043 - slide * 0.12) * free;
  const r = knife ? quat(0.75 - slash * 0.95 - spr * 0.3, 0.42 + slash * 0.75, 0.12 + slash * 0.5 + roll)
    : quat(kick * 0.11 + sw * 1.2 + breath * 2 - sy * 0.6 + rise * 0.009 - impact * 0.04 * free, -sx * 0.9 + 0.02 * hip, -sx * 0.8 + roll);
  if (knife) p.add(V(-slash * 0.15, slash * 0.05, -slash * 0.08));
  else {
    if (carry) r.multiply(quat(0.12 * carry, 0.58 * carry, 0.28 * carry));
    if (rl) { r.multiply(quat(...RELOAD_TILT[s.id].map(v => v * rl))); p.add((s.id === RPG ? V(0.02, -0.01, 0.2) : V(-0.035, 0.035, -0.02)).multiplyScalar(rl)); }
    // Pivot around the sight in ADS, keeping the reticle on the shot ray.
    if (a) p.addScaledVector(aimPivot.copy(G.sight).applyQuaternion(r).sub(G.sight), -a);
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
      const port = hand(V(-0.012, -0.022, -0.095), V(0.35, 0.45, -0.85), V(0.45, 0.85, 0.1), 'pinch'), n = 4, q = clamp((k - 0.1) / 0.72, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i;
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
  if (on) { flash.root.position.copy(u.muzzle).applyMatrix4(vm.root.matrix); flash.root.quaternion.copy(r); const z = s.id === SMG ? 0.22 : s.id === AR ? 0.28 : 0.42, w = Math.random(); flash.root.scale.setScalar(z * (0.8 + w * 0.5)); flash.root.children[0].rotation.z = w * 6.28; }
}
// healing: u { type, start, end }
const UP = V(0, 1, 0);
export function poseHeal(u, now, dt) {
  const t = now - u.start, k = clamp(t / (u.end - u.start), 0, 1), med = u.type === 'medkit', up = span(t, 0, 0.3) * (1 - span(now, u.end - 0.18, u.end)), y = (up - 1) * 0.3 + Math.sin(now * 2.6) * 0.003;
  vm.root.visible = flash.root.visible = false; flash.light.intensity = 0; healVM.root.visible = true; healVM.medkit.visible = med; healVM.wrap.visible = healVM.roll.visible = healVM.strip.visible = !med;
  const A = armsReady(); let L, R;
  if (med) {
    healVM.medkit.position.set(0, -0.19 + y, -0.42); healVM.medkit.rotation.set(0.42, 0, Math.sin(now * 2.2) * 0.02); healVM.lid.rotation.x = -span(t, 0.2, 0.6) * 1.95;
    const w = Math.max(0, Math.sin(now * 5)) * (k > 0.12 ? 1 : 0); // the right hand goes in and out of it
    L = { p: V(-0.15, -0.222 + y, -0.4), f: V(0.35, 0.25, -0.9), n: V(1, 0.25, 0), fingers: 'mag' }; R = { p: V(mix(0.135, 0.045, w), -0.19 + 0.09 * w + y, -0.4), f: V(-0.45, mix(0.1, -0.6, w), -0.8), n: V(-1, mix(0.15, -0.6, w), 0), fingers: w > 0.3 ? 'pinch' : 'mag' };
  } else {
    const a = now * 7.5, wrist = V(0.075, -0.1 + y, -0.36), dir = V(0.9, 0.3, -0.22).normalize(), c = wrist.clone().addScaledVector(dir, -0.17 + k * 0.08), e1 = V(0, 1, 0).addScaledVector(dir, -dir.y).normalize(), e2 = dir.clone().cross(e1);
    L = { p: wrist, f: dir, n: V(-0.1, -0.35, -1), fingers: 'fist' }; const o = c.clone().addScaledVector(e1, Math.cos(a) * 0.088).addScaledVector(e2, Math.sin(a) * 0.088); // the roll goes round the forearm
    R = { p: o.clone().add(V(0.028, -0.02, 0.028)), f: V(-0.75, 0.15, -0.65), n: V(-0.55, 0.25, -0.8), fingers: 'pinch' };
    healVM.roll.position.copy(o); healVM.roll.quaternion.setFromUnitVectors(UP, dir); healVM.wrap.quaternion.copy(healVM.roll.quaternion);
    const len = 0.03 + k * 0.1; healVM.wrap.scale.set(1, len, 1); healVM.wrap.position.copy(wrist).addScaledVector(dir, -0.2 + len / 2);
    const on = c.clone().addScaledVector(o.clone().sub(c).normalize(), 0.048); healVM.strip.position.copy(o).add(on).multiplyScalar(0.5); healVM.strip.scale.y = o.distanceTo(on); healVM.strip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, o.clone().sub(c).normalize(), dir.clone().cross(o.clone().sub(c).normalize())));
  }
  if (A) { A.root.visible = true; A.pose({ R, L, Rpole: med ? V(0.75, -0.8, 0.3) : V(1, -0.25, 0.1), Lpole: med ? V(-0.7, -0.9, 0.2) : V(-0.9, -0.5, 0.35), dt }); }
}
// how the gun leans over while you reload it: [nose up, turned in, rolled], so you see what your hand is doing
const RELOAD_TILT = [[0.2, 0.28, -0.42], [0.18, 0.3, -0.75], [0.16, 0.24, -0.4], [0.2, 0.28, -0.42], [-0.05, 0.2, -0.1], [0, 0, 0]];
// the muzzle in the camera's space. The gun is drawn with a narrower view than the world, so it's spread to match: a
// tracer then starts where you see the muzzle
export function muzzleLocal(fov, vmFov) {
  vm.root.updateMatrix(); const m = vmGun(vm.id).userData.muzzle.clone().applyMatrix4(vm.root.matrix), k = Math.tan(fov * Math.PI / 360) / Math.tan(vmFov * Math.PI / 360);
  m.x *= k; m.y *= k; return m;
}
