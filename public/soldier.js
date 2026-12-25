// The realistic soldier: a skinned model over the box soldier's rig.
// soldierMesh() in game.js still builds the box soldier and everything still talks to that (its userData, materials,
// props, tag). When the model has loaded, the boxes stop being drawn and the model follows the same soldier: same
// materials' looks (uniform, gun camo, team colour, hit flash), same muzzle object, same visibility. If it never loads,
// the boxes stay. Zombies keep the boxes (look.box).
//
// There are no recorded animations: the pose is worked out each frame from what the soldier is doing. Feet follow a
// stride in the direction they really move and legs bend to reach them (two-bone IK); the spine takes the lean and part
// of the aim; the gun sits in the shoulder along the aim, and the arms reach for its grips.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { gunModel } from './guns.js';
import { loadModel, modelReady } from './models.js';
import { Q } from './quality.js';

export const SOLDIER_URL = '/models/soldier.v1.glb';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const smooth = k => k * k * (3 - 2 * k), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const HIDDEN = 31; // a layer no camera draws: where the boxes go once the model stands in for them

// ---------- the model's skeleton at rest (once) ----------
// everything below works in soldier space: feet at the origin, facing -z, the right hand on +x
let R = null; // { gltf, bones: name -> { p, q, parent, local }, order }
const boneName = n => n.replace(/^mixamorig:?/, '');
function readRest(gltf) {
  const root = gltf.scene; root.updateMatrixWorld(true);
  const pull = re => { const l = []; root.traverse(o => { if (re.test(o.name) && !o.isMesh) l.push(o); }); for (const o of l) o.removeFromParent(); return l; }; // the first-person arms are a mesh of their own in the same file
  const [fp] = pull(/^ARMS$/);
  const bones = {}; let arm = null;
  root.traverse(o => { if (o.name === 'Armature') arm = o; if (o.isBone) bones[boneName(o.name)] = { p: o.getWorldPosition(V()), q: o.getWorldQuaternion(new THREE.Quaternion()), parent: o.parent.isBone ? boneName(o.parent.name) : null, lq: o.quaternion.clone() }; });
  R = { gltf, bones, armQ: arm.getWorldQuaternion(new THREE.Quaternion()).invert(), hipY: bones.Hips.p.y };
  R.len = (a, b) => bones[a].p.distanceTo(bones[b].p);
  R.thigh = R.len('LeftUpLeg', 'LeftLeg'); R.shin = R.len('LeftLeg', 'LeftFoot'); R.upper = R.len('LeftArm', 'LeftForeArm'); R.fore = R.len('LeftForeArm', 'LeftHand');
  R.ankle = bones.LeftFoot.p.y;
  // finger curls: each finger bone's rest rotation turned toward the palm (rest: T-pose, palms down)
  R.curl = (side, how) => {
    const out = [], s = side === 'Right' ? -1 : 1;
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (const n of [1, 2, 3]) {
      const name = `${side}Hand${f}${n}`, b = bones[name]; if (!b) continue;
      const a = f === 'Thumb' ? how.thumb * [0.5, 0.6, 0.5][n - 1] : (f === 'Index' && how.trigger !== undefined ? how.trigger : how.curl) * [0.85, 1.25, 0.8][n - 1];
      const axis = f === 'Thumb' ? (n === 1 ? V(-0.75, 0.65 * s, 0) : V(-0.25, 0.95 * s, 0)).normalize() /* across the palm, then along the fingers */ : Z.clone().multiplyScalar(s), d = new THREE.Quaternion().setFromAxisAngle(axis, a);
      out.push([name, b.lq.clone().multiply(b.q.clone().invert().multiply(d).multiply(b.q))]);
    }
    return out;
  };
  if (fp) { const host = root.getObjectByName('Armature'), lods = pull(/^LOD\d$/); host.add(fp); R.arms = SkeletonUtils.clone(root); fp.removeFromParent(); host.add(...lods); }
  R.fingers = { grip: { Right: R.curl('Right', { curl: 1.15, trigger: 0.55, thumb: 1 }), Left: R.curl('Left', { curl: 0.95, thumb: 0.5 }) }, open: { Right: R.curl('Right', { curl: 0.3, thumb: 0.2 }), Left: R.curl('Left', { curl: 0.3, thumb: 0.2 }) } };
}

// ---------- materials ----------
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.colorSpace = THREE.SRGBColorSpace; white.needsUpdate = true;
// the model's material for one soldier: the mask (see tools/soldier/build.mjs) says where the team colour, the uniform's
// pattern and the skin tone go
function skinMaterial(src, u) {
  const m = src.clone(), un = { uTeam: { value: u.team }, uUni: { value: white }, uUniC: { value: new THREE.Color() }, uSkin: { value: u.skinTone } };
  m.userData = { un }; m.metalness = 0.15; m.envMapIntensity = 0.9;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, un);
    s.vertexShader = 'attribute vec4 _mask;\nvarying vec3 vMask;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMask = _mask.rgb;');
    s.fragmentShader = 'uniform vec3 uTeam, uUniC, uSkin;\nuniform sampler2D uUni;\nvarying vec3 vMask;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 b = diffuseColor.rgb; float l = dot(b, vec3(.3, .59, .11));
    vec3 cloth = texture2D(uUni, vMapUv * 5.0).rgb * uUniC * (0.35 + l * 1.75);
    cloth = mix(vec3(dot(cloth, vec3(.3, .59, .11))), cloth, 0.62) * 0.8; // field-worn, not freshly painted
    vec3 kit = mix(b * 1.5, mix(vec3(dot(uTeam, vec3(.3, .59, .11))), uTeam, 0.8) * (0.1 + l * 2.0), 0.6);
    b = mix(b, cloth, vMask.g); b = mix(b, kit, vMask.r); diffuseColor.rgb = min(vec3(0.9), mix(b, b * uSkin, vMask.b) * 1.45); }` /* a little brighter than life, so nobody vanishes into a shadow */);
  };
  m.customProgramCacheKey = () => 'soldier'; // every soldier shares the compiled shader
  return m;
}
const darkM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.5 });
const glassM = new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.9, roughness: 0.12, transparent: true, opacity: 0.72 });

// ---------- putting the model on a soldier ----------
const waiting = new Set(); // box soldiers made before the model finished loading
export function preloadSoldier() {
  loadModel(SOLDIER_URL).then(g => { readRest(g); for (const b of waiting) attach(b); waiting.clear(); }, () => waiting.clear());
}
// called by soldierMesh with the finished box soldier. color: the team (or hat) colour
export function dressSoldier(g, color) {
  g.userData.teamHex = color;
  if (R) attach(g); else if (!modelReady(SOLDIER_URL)) waiting.add(g);
}
function attach(g) {
  const u = g.userData; if (u.model) return;
  const keep = new Set(); for (const p of Object.values(u.props)) p.traverse(o => keep.add(o));
  if (u.canopy) u.canopy.traverse(o => keep.add(o));
  g.traverse(o => { if (o.isMesh && !keep.has(o)) o.layers.set(HIDDEN); });
  const root = SkeletonUtils.clone(R.gltf.scene), bones = {}, lods = [[], [], []];
  const look = { team: new THREE.Color(u.teamHex), skinTone: u.skinM.color.clone().multiplyScalar(1.25) }; // the texture is a mid tone
  const mats = {}; let skel = null;
  root.traverse(o => {
    if (o.isBone) bones[boneName(o.name)] = o;
    if (!o.isSkinnedMesh) return;
    o.material = mats[o.material.name] ||= skinMaterial(o.material, look);
    if (!skel) skel = o.skeleton; else o.skeleton = skel; // one set of bone matrices for all detail levels
    o.castShadow = true; o.receiveShadow = true;
    o.updateWorldMatrix(true, false); o.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.7).applyMatrix4(o.matrixWorld.clone().invert()); // roomy enough for every pose, so it needn't be worked out each frame
    lods[+o.name[3]].push(o);
  });
  const gun = new THREE.Group(); gun.name = 'gun'; root.add(gun);
  const camo = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.55 })), dark = new THREE.Mesh(camo.geometry, darkM), glass = new THREE.Mesh(camo.geometry, glassM), extra = new THREE.Mesh(camo.geometry, darkM);
  for (const m of [camo, dark, glass, extra]) { m.castShadow = m !== glass; gun.add(m); }
  g.add(root); gun.add(u.muzzle); // tracers start at the new gun's muzzle
  u.model = { root, bones, lods, lod: -1, mats: Object.values(mats), gun, camo, dark, glass, extra, gunId: -1, fingers: '', s: { t: Math.random() * 9, c: 0, sl: 0, air: 0, spr: 0, kn: 0, heal: 0, rel: 0, seat: 0, rev: 0, fall: 0, glide: 0, amp: 0, mx: 0, mz: -1, y: null, blade: 1, pitch: 0 } };
  setLod(u.model, 1); poseModel(g, IDLE, 0, NOCTX);
}
function setLod(m, l) { if (m.lod === l) return; m.lod = l; m.lods.forEach((list, i) => list.forEach(o => { o.visible = i === l; })); }
function setGun(u, id) {
  const m = u.model; if (m.gunId === id) return; m.gunId = id;
  const g = gunModel(id, 0); m.g = g;
  if (g.mag) { g.mag.boundingBox || g.mag.computeBoundingBox(); m.magAt = g.mag.boundingBox.getCenter(V()); m.magAt.y -= 0.03; } // where the left hand goes in a reload
  m.camo.geometry = g.camo; m.dark.geometry = g.dark; m.glass.visible = !!g.glass; if (g.glass) m.glass.geometry = g.glass;
  m.extra.visible = !!g.mag; if (g.mag) m.extra.geometry = g.mag;
  if (!m.pump) { m.pump = new THREE.Mesh(g.camo, darkM); m.pump.castShadow = true; m.gun.add(m.pump); }
  m.pump.visible = !!g.pump; if (g.pump) m.pump.geometry = g.pump;
  u.muzzle.position.copy(g.muzzle);
}

// ---------- posing ----------
const IDLE = { vel: V(), pos: V(), yaw: 0, pitch: 0, crouch: 0, slideK: 0, onGround: true, weapon: 0, idle: true }, NOCTX = { now: 0, gunId: 3, reload: 0, heal: null, knock: false, revive: false, shot: 9, air: false };
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), mB = new THREE.Matrix4(), a1 = V(), a2 = V(), a3 = V(), eul = new THREE.Euler();
const quat = (x, y, z, order = 'YXZ') => new THREE.Quaternion().setFromEuler(eul.set(x, y, z, order));
// the rotation whose first axis is `dir` and whose second lies toward `side`
function frame(dir, side, out) {
  a1.copy(dir).normalize(); a2.copy(side).addScaledVector(a1, -side.dot(a1)).normalize(); a3.crossVectors(a1, a2);
  return out.setFromRotationMatrix(mB.makeBasis(a1, a2, a3));
}
class Rig { // forward kinematics over the bones we drive: d = how far each has turned from rest, p = where it is
  constructor(bones) { this.b = bones; this.d = {}; this.p = {}; }
  put(name, d, pos) {
    const r = R.bones[name], bone = this.b[name], par = r.parent;
    const fixed = this.at?.[name], p = pos ? pos.clone() : fixed ? fixed.clone() : r.p.clone().sub(R.bones[par].p).applyQuaternion(this.d[par]).add(this.p[par]);
    this.d[name] = d.clone(); this.p[name] = p;
    if (fixed) bone.position.copy(p).sub(this.p[par]).applyQuaternion(q1.copy(this.d[par]).multiply(R.bones[par].q).invert());
    q1.copy(d).multiply(r.q);
    if (par) bone.quaternion.copy(q2.copy(this.d[par]).multiply(R.bones[par].q).invert()).multiply(q1);
    else { bone.quaternion.copy(R.armQ).multiply(q1); bone.position.copy(p).applyQuaternion(R.armQ); }
    return p;
  }
  // two bones reaching for `to`, bending toward `pole`; restPole: which way the joint bends at rest
  limb(up, mid, end, to, pole, restPole) {
    const s = this.put(up, this.d[R.bones[up].parent]), L1 = R.len(up, mid), L2 = R.len(mid, end), dir = to.clone().sub(s), d = clamp(dir.length(), 0.12, (L1 + L2) * 0.998); dir.normalize();
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(), a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const joint = s.clone().addScaledVector(dir, a).addScaledVector(side, h), reach = s.clone().addScaledVector(dir, d);
    const rest = (x, y) => frame(R.bones[y].p.clone().sub(R.bones[x].p), restPole, new THREE.Quaternion()).invert();
    this.put(up, frame(joint.clone().sub(s), side, new THREE.Quaternion()).multiply(rest(up, mid)));
    this.put(mid, frame(reach.clone().sub(joint), side, new THREE.Quaternion()).multiply(rest(mid, end)));
    return reach;
  }
}
// one arm (x: -1 left, 1 right) reaching so its palm is at H.p, fingers toward H.f, palm facing H.n
const wristOf = (H, F, N) => H.p.clone().addScaledVector(F, -0.082).addScaledVector(N, -0.028);
function reachHand(rig, x, H) {
  const name = x > 0 ? 'Right' : 'Left', F = H.f.normalize(), N = H.n.addScaledVector(F, -H.n.dot(F)).normalize();
  rig.limb(name + 'Arm', name + 'ForeArm', name + 'Hand', wristOf(H, F, N), H.pole, Z);
  rig.put(name + 'Hand', frame(F, N, new THREE.Quaternion()).multiply(frame(V(x, 0, 0), V(0, -1, 0), new THREE.Quaternion()).invert()));
}
// where a stride puts one foot: k 0..1 through its cycle. On the ground it moves back under the body, then swings
// forward in an arc. Returns [along the direction of travel (-1..1), height (0..1), foot pitch]
function stride(k, duty) {
  k -= Math.floor(k);
  if (k < duty) { const t = k / duty; return [1 - 2 * t, 0, t < 0.2 ? 0.3 * (1 - t / 0.2) : t > 0.6 ? -(t - 0.6) * 1.5 : 0]; }
  const t = (k - duty) / (1 - duty); return [-1 + 2 * smooth(t), Math.sin(Math.PI * Math.pow(t, 0.8)), mix(-1.0, 0.35, smooth(t))];
}
const ease = (s, key, to, rate, dt) => { s[key] += (to - s[key]) * (dt ? 1 - Math.exp(-rate * dt) : 1); return s[key]; };

// g: the soldier's group; e: who it is; ctx: what game.js knows about what they're doing (see poseSoldier there)
export function poseModel(g, e, dt, ctx) {
  const u = g.userData, m = u.model, s = m.s, rig = new Rig(m.bones); s.t += dt;
  setGun(u, ctx.gunId);
  // what they're doing, eased in and out
  const down = ease(s, 'kn', ctx.knock ? 1 : 0, 7, dt), dead = ctx.dead ? ctx.dead.k : 0, prone = Math.max(down, 0);
  const seat = ease(s, 'seat', e.seated ? 1 : 0, 12, dt), rev = ease(s, 'rev', ctx.revive ? 1 : 0, 9, dt);
  const sl = ease(s, 'sl', e.slideK || 0, 18, dt), c = ease(s, 'c', Math.max((e.crouch || 0) * (1 - (e.slideK || 0)), rev), 14, dt) * (1 - seat);
  const fall = ease(s, 'fall', ctx.drop === 'fall' ? 1 : 0, 6, dt), glide = ease(s, 'glide', ctx.drop === 'glide' ? 1 : 0, 6, dt);
  const air = ease(s, 'air', ctx.air && !ctx.drop && !dead ? 1 : 0, 11, dt) * (1 - sl);
  const heal = ease(s, 'heal', ctx.heal ? 1 : 0, 10, dt), rel = ctx.reload; // 0..1 through a reload, 0 when not
  const sp = Math.hypot(e.vel.x, e.vel.z), sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
  if (sp > 0.4) { ease(s, 'mx', (e.vel.x * cy - e.vel.z * sy) / sp, 12, dt); ease(s, 'mz', (e.vel.x * sy + e.vel.z * cy) / sp, 12, dt); } // travel in soldier space: -z forward
  const mv = V(s.mx, 0, s.mz); if (mv.lengthSq() > 0.01) mv.normalize(); else mv.set(0, 0, -1);
  const amp = ease(s, 'amp', e.seated || dead ? 0 : clamp(sp / 5.5, 0, 1.15) * (1 - sl) * (1 - air), 12, dt), fwd = -mv.z, moving = clamp(amp * 3, 0, 1);
  const sprint = ease(s, 'spr', sp > 8.1 && fwd > 0.6 && ctx.shot > 0.35 && !rel && !ctx.heal ? 1 : 0, 9, dt) * (1 - sl) * (1 - c);
  const pitch = ease(s, 'pitch', clamp(e.pitch || 0, -1.2, 1.2), 25, dt), breath = Math.sin(s.t * 1.7), ph = u.bob / (Math.PI * 2);
  const blade = ease(s, 'blade', ctx.gunId === 5 ? 0.3 : 1 - 0.75 * Math.min(1, amp), 8, dt) * (1 - seat); // standing side-on behind the gun, squarer on the move

  // ----- hips -----
  const bounce = Math.cos(u.bob * 2) * -0.035 * amp, hip = V(0, R.hipY - 0.035 - 0.02 * amp + bounce - 0.36 * c + breath * 0.004, 0.02 + 0.06 * c);
  let hipPitch = -0.1 * c - 0.05 * amp * fwd - 0.12 * sprint, hipYaw = -0.42 * blade + Math.sin(u.bob) * 0.13 * amp * fwd, hipRoll = Math.sin(u.bob) * 0.04 * amp - 0.06 * amp * mv.x;
  let lean = -0.05 - 0.17 * c - 0.1 * amp * fwd - 0.16 * sprint + breath * 0.012, neck = 0; // how far the chest tips (back is +)
  hip.lerp(V(0, 0.36, 0.12), sl); hipPitch = mix(hipPitch, 0.55, sl); lean = mix(lean, -0.28, sl); // sliding: sat back on one hip
  hip.lerp(V(0, 0.5, 0.05), seat); hipPitch = mix(hipPitch, 0.08, seat); lean = mix(lean, -0.12, seat); hipYaw *= 1 - seat;
  hip.y -= 0.02 * air; lean -= 0.1 * air;
  hip.lerp(V(0, 0.95, 0), fall); hipPitch = mix(hipPitch, -1.25, fall); lean = mix(lean, 0.25, fall);
  const drag = Math.sin(u.bob * 0.8) * Math.min(1, sp); // knocked down: on their front, pulling themselves along
  hip.lerp(V(drag * 0.03, 0.2, 0.34), prone); hipPitch = mix(hipPitch, -1.42, prone); lean = mix(lean, 0.42, prone); hipYaw = mix(hipYaw, drag * 0.18, prone); neck += 0.75 * prone;
  let hips = quat(hipPitch, hipYaw, hipRoll);
  if (dead) { // falling: tipping over the feet the way the hit sent them, then lying still
    const D = ctx.dead, k = dead, t = smooth(clamp(k * 1.15, 0, 1)), back = D.dir; // back: +1 onto their back, -1 onto their front
    hip.set(D.side * 0.1 * t, mix(hip.y, 0.13, Math.pow(t, 1.6)), mix(hip.z, back * 0.45, t));
    hips = quat(mix(hipPitch, back * 1.5, smooth(clamp(k * 1.3, 0, 1))), mix(hipYaw, D.side * 0.35, t), D.side * 0.22 * t); lean = mix(lean, (back > 0 ? -0.12 : 0.1) - 0.35 * Math.sin(Math.PI * clamp(k * 1.2, 0, 1)), t); neck = mix(0, back > 0 ? -0.15 : 0.25, t);
  }
  rig.put('Hips', hips, hip);

  // ----- spine, head: the lean and a third of the aim, turned back to face where the gun points -----
  const aimK = (1 - prone) * (1 - (dead ? 1 : 0)) * (1 - fall), face = (dead ? D0 : quat(0, mix(-0.24 * blade, 0, seat) + Math.sin(u.bob) * -0.1 * amp, 0));
  const chestPitch = (dead ? 0 : hipPitch * (sl || prone || fall ? 1 : 0.5)) + lean + pitch * 0.32 * aimK;
  const chest = dead ? hips.clone().multiply(quat(lean, 0, 0)) : face.clone().multiply(quat(chestPitch, 0, -hipRoll * 0.6));
  rig.put('Spine', hips.clone().slerp(chest, 0.45)); rig.put('Spine1', chest);
  const headQ = dead ? chest.clone().multiply(quat(neck, D1(ctx) * 0.5, 0)) : quat(mix(pitch * 0.8 - 0.05 - 0.06 * blade, chestPitch + neck, Math.max(prone, fall)), 0, ctx.gunId === 5 || sprint > 0.5 || heal > 0.5 || seat > 0.5 ? 0 : -0.1 * (1 - prone));
  rig.put('Neck', chest.clone().slerp(headQ, 0.5)); rig.put('Head', headQ);
  rig.put('LeftShoulder', chest); rig.put('RightShoulder', chest);
  rig.put('LeftArm', chest); rig.put('RightArm', chest); // where the arms start, before the guns are placed

  // ----- legs -----
  const kneeF = V(0, 0, -1).applyQuaternion(quat(prone || dead ? hipPitch : 0, hipYaw * 0.7, 0));
  for (const [side, x, i] of [['Left', -1, 0], ['Right', 1, 1]]) {
    const [al, hi, tip] = stride(ph + i * 0.5, 0.3), A = 0.44 * amp * (1 - 0.35 * Math.abs(mv.x)) * (1 - 0.25 * c), lift = (0.1 + 0.2 * amp) * moving * (1 - 0.35 * c);
    const f = V(x * mix(0.125, 0.09, moving) , 0, 0); // under the hip, plus the stance: left foot forward, right foot back
    const st = (1 - moving) * (1 - 0) ; f.z += x * (0.1 * blade + 0.17 * c) * st; f.x += x * 0.035 * st + 0.05 * c * x;
    f.addScaledVector(mv, al * A); f.y = R.ankle + hi * lift; let toe = tip * moving * (0.6 + 0.4 * fwd) + (x > 0 ? -0.55 : 0) * c * st, yaw = -0.3 * blade * (x > 0 ? 1.3 : 0.2) - x * 0.12;
    if (x > 0) f.y += 0.075 * c * st; // crouching: up on the back foot's toes
    const pole = kneeF.clone().add(V(x * (0.12 + 0.25 * c * st), 0, 0));
    const go = (p, k, t = 0, w = 0) => { f.lerp(p, k); toe = mix(toe, t, k); yaw = mix(yaw, w, k); };
    go(x > 0 ? V(0.1, 0.1, -0.78) : V(-0.17, 0.12, -0.12), sl, x > 0 ? 0.65 : 0.1, x > 0 ? 0 : 0.7); if (sl > 0.01) pole.lerp(x > 0 ? V(0.1, 1, -0.3) : V(-1, 0.45, -0.6), sl);
    go(V(x * 0.15, 0.17, -0.42), seat);
    go(V(x * 0.13, hip.y - R.hipY + (x > 0 ? 0.36 : 0.3), x > 0 ? 0.3 : -0.2), air, x > 0 ? -0.9 : -0.3);
    go(V(x * 0.13, hip.y - 0.76, x * 0.05 + 0.06 + Math.sin(s.t * 1.4 + i) * 0.03), glide, -0.6);
    if (fall > 0.01) { go(V(x * 0.24, 1.32 + Math.sin(s.t * 7 + i * 2) * 0.02, 0.62), fall, -1.6); pole.lerp(V(x * 0.3, -1, -0.2), fall); }
    if (prone > 0.01) { const k = drag * x; go(V(x * (0.16 + 0.1 * Math.max(0, k)), 0.09, 1.08 - 0.22 * Math.max(0, k)), prone, -1.45); pole.lerp(V(x * 0.9, -0.5, -0.2), prone); }
    if (dead) { const D = ctx.dead, t = smooth(clamp(dead * 1.2, 0, 1)), b = D.dir, fold = x === D.side; f.lerp(V(x * 0.17 + D.side * 0.05, 0.1, hip.z - b * (fold ? 0.62 : 0.8)), t); toe = mix(toe, b * 1.1, t); yaw = mix(yaw, -x * 0.5, t); pole.copy(V(x * 0.7, b > 0 ? 1 : 0.2, -0.2 * b)); }
    rig.limb(side + 'UpLeg', side + 'Leg', side + 'Foot', f, pole, V(0, 0, -1));
    rig.put(side + 'Foot', quat(toe, yaw, 0)); rig.put(side + 'ToeBase', quat(toe < 0 && !prone && !dead ? toe * 0.35 : toe, yaw, 0));
  }

  // ----- the gun: butt in the shoulder, along the aim -----
  const G = m.g, knife = ctx.gunId === 5, rpg = ctx.gunId === 4, kick = Math.max(0, 1 - ctx.shot / 0.13), sh = rig.p.RightArm, gunQ = quat(pitch + kick * 0.035 + breath * 0.006, breath * 0.004, 0), gp = V();
  const holds = ctx.gun !== false && !dead && heal < 0.5 && prone < 0.5 && !(ctx.revive) && !e.seated && !ctx.drop;
  if (knife) { const k = clamp(ctx.shot / 0.32, 0, 1), sw = Math.sin(Math.PI * Math.sqrt(k)) * (k < 1 ? 1 : 0); gp.set(0.2 - sw * 0.24, sh.y - 0.2 + sw * 0.1, -0.34 - sw * 0.32).add(V(sh.x - 0.16, 0, sh.z)); gunQ.copy(quat(pitch * 0.7 + 0.35 - sw * 0.5, 0.25 + sw * 0.9, 0.1)); }
  else if (rpg) gp.set(-0.03, 0.03, -0.27).applyQuaternion(gunQ).add(sh);
  else gp.set(-0.055, 0.035, -0.075 + kick * 0.03).applyQuaternion(quat(pitch * 0.5, 0, 0)).add(sh).sub(G.stock.clone().applyQuaternion(gunQ));
  if (!knife && sprint > 0.01) { gunQ.slerp(quat(-0.45, 0.95, 0.35), sprint); gp.lerp(V(0.13, sh.y - 0.27 + Math.sin(u.bob * 2) * 0.015, -0.27 + sh.z), sprint); } // sprinting: across the chest
  if (rel && !knife) { const t = Math.sin(Math.PI * clamp(rel * 1.05, 0, 1)), k = Math.min(1, t * 2.2); gunQ.multiply(quat(0.32 * k, 0.1 * k, 0.3 * k)); gp.y -= 0.045 * k; gp.z += 0.02 * k; }
  if (air > 0.01) gp.y -= 0.03 * air;
  m.gun.visible = holds; m.gun.position.copy(gp); m.gun.quaternion.copy(gunQ);
  m.extra.position.set(0, 0, 0); m.extra.visible = !!G.mag;
  const at = v => v.clone().applyQuaternion(gunQ).add(gp), turn = v => v.clone().applyQuaternion(gunQ);

  // ----- arms: each hand has a palm centre, where its fingers point and which way the palm faces -----
  const RH = { p: at(G.right), f: turn(knife ? V(-0.45, -0.35, -0.75) : V(-0.12, -0.32, -1)), n: turn(V(-1, 0.05, -0.12)), pole: V(0.75, -0.9, 0.35) };
  const LH = knife ? { p: V(-0.13, sh.y - 0.12, -0.33 + sh.z), f: V(0.25, 0.75, -0.6), n: V(0.6, 0, 0.45), pole: V(-0.7, -0.9, 0.2) } : { p: at(G.left), f: turn(V(0.62, 0.3, -0.75)), n: turn(V(0.12, 1, 0.12)), pole: V(-0.55, -1, 0.1) };
  if (rel && !knife) { // off the handguard, down for a magazine at the belt, up to the gun, back
    const belt = V(-0.17, hip.y + 0.12, -0.17), mag = at(m.magAt || V(0, 0, -0.12)), key = [[0, LH.p.clone()], [0.18, mag], [0.42, belt], [0.68, mag], [0.8, mag], [1, LH.p.clone()]];
    for (let i = 0; i + 1 < key.length; i++) if (rel >= key[i][0] && rel <= key[i + 1][0]) { LH.p.lerpVectors(key[i][1], key[i + 1][1], smooth((rel - key[i][0]) / (key[i + 1][0] - key[i][0]))); break; }
    if (G.mag && rel > 0.2 && rel < 0.66) m.extra.visible = false; // the empty one's out, the next is still in the pouch
  }
  const go = (H, k, p, f, n, pole) => { if (k < 0.01) return; H.p.lerp(p, k); H.f.lerp(f, k); H.n.lerp(n, k); H.pole.lerp(pole, k); };
  if (heal > 0.01) { // both hands on the bandage or medkit (the prop hangs in the box soldier's hands: u.aim)
    const w = ctx.heal === 'bandage' ? ctx.now * 9 : ctx.now * 2, r = ctx.heal === 'bandage' ? 0.045 : 0.01, prop = u.props[ctx.heal || 'bandage'], c0 = prop.position.clone().applyQuaternion(quat(u.aim.rotation.x + u.upper.rotation.x, 0, 0)).add(V(0, u.upper.position.y + 0.56 * Math.cos(u.upper.rotation.x), 0.56 * Math.sin(u.upper.rotation.x)));
    go(RH, heal, c0.clone().add(V(0.09 + Math.cos(w) * r, Math.sin(w) * r, 0.01)), V(-0.5, 0.1, -0.8), V(-1, 0.2, 0), V(0.8, -0.8, 0.3)); go(LH, heal, c0.clone().add(V(-0.1, -0.02, 0.02)), V(0.5, 0.1, -0.8), V(1, 0.3, 0), V(-0.8, -0.8, 0.3));
  }
  for (const [H, x] of [[LH, -1], [RH, 1]]) {
    go(H, rev, V(x * 0.09, 0.42 + Math.sin(ctx.now * 7) * 0.025, -0.52), V(-x * 0.35, -0.35, -0.85), V(0, -1, -0.2), V(x, 0.1, 0.4));
    go(H, seat, V(x * 0.17, hip.y + 0.42, -0.44), V(-x * 0.2, 0.25, -0.9), V(0, -1, -0.35), V(x * 0.8, -0.7, 0.3));
    go(H, glide, V(x * 0.27, hip.y + 1.08, -0.06), V(0, 1, -0.1), V(-x * 0.3, 0, -1), V(x, 0.1, 0.35));
    go(H, fall, V(x * 0.62, 1.28 + Math.sin(s.t * 8 + x) * 0.015, -0.62), V(x * 0.5, 0.15, -0.8), V(0, -1, 0), V(x * 0.7, 0.2, 0.8));
    if (prone > 0.01) { const k = drag * x; go(H, prone, V(x * (0.24 - 0.03 * k), 0.045, -0.62 - 0.2 * k), V(-x * 0.15, 0, -1), V(0, -1, 0), V(x * 1, 0.35, 0.5)); }
    if (dead) { const D = ctx.dead, t = smooth(clamp(dead * 1.25, 0, 1)), b = D.dir, sh0 = rig.p[x > 0 ? 'RightArm' : 'LeftArm']; go(H, t, x === D.side ? V(sh0.x + x * 0.42, 0.06, sh0.z + b * 0.12) : V(sh0.x + x * 0.2, b > 0 ? 0.2 : 0.06, sh0.z - b * 0.33), V(x * 0.6, 0, -b * 0.6), V(0, b > 0 && x === D.side ? 1 : -1, 0), V(x, b > 0 ? 0.4 : 0.6, 0.1)); }
    reachHand(rig, x, H);
  }
  const fing = holds || heal > 0.5 || seat > 0.5 || glide > 0.5 ? 'grip' : 'open'; // hands closed on something, or open
  if (m.fingers !== fing) { m.fingers = fing; for (const side of ['Right', 'Left']) for (const [n, q] of R.fingers[knife ? 'grip' : fing][side]) m.bones[n].quaternion.copy(q); }
  if (m.pump.visible) m.pump.position.set(0, 0, kick * (ctx.gunId === 1 || ctx.gunId === 2 ? 0 : 0.03) + (ctx.gunId === 1 || ctx.gunId === 2 ? Math.sin(Math.PI * clamp((ctx.shot - 0.2) / 0.45, 0, 1)) * 0.07 : 0));
  syncLook(u);
}
const D0 = new THREE.Quaternion(), D1 = ctx => (ctx.dead ? ctx.dead.side : 0);
// the box soldier's materials say how everyone looks (the Armory, other players and the hit flash all paint those)
function syncLook(u) {
  const m = u.model;
  for (const mt of m.mats) { const un = mt.userData.un; un.uUni.value = u.uniM.map || white; un.uUniC.value.copy(u.uniM.color); mt.emissive.copy(u.vestM.emissive).multiplyScalar(0.4); }
  const g = m.camo.material; if (g.map !== u.gunM.map) { if (!!g.map !== !!u.gunM.map) g.needsUpdate = true; g.map = u.gunM.map; } g.color.copy(u.gunM.color);
}

// ---------- detail, by how big they are on screen ----------
export function detailFor(g, camera) {
  const m = g.userData.model; if (!m) return;
  const d = camera.position.distanceTo(g.position) * (camera.fov / 75); // a scope brings them closer
  setLod(m, d < Q.near ? 0 : d < Q.far ? 1 : 2);
}
// standing about: the lobby line-up and the Armory. gun: what they hold (null: arms at their sides)
export function idleSoldier(g, dt, gun = 3) { if (g.userData.model) poseModel(g, IDLE, dt, { ...NOCTX, gunId: gun ?? 3, gun: gun !== null }); }
export const hasModel = g => !!g?.userData.model;
// a still copy that can fall: a soldier with no name, holding the pose this one had
export function fallenCopy(g, make) {
  const c = make(); if (!c.userData.model) return null;
  if (g) { Object.assign(c.userData.model.s, g.userData.model.s); c.userData.bob = g.userData.bob; } // (your own body has no model to copy the pose from)
  return c;
}

// ---------- first person: just the arms, in the camera's space (see viewmodel.js) ----------
const FP_FINGERS = { trigger: { curl: 1.15, trigger: 0.5, thumb: 0.9 }, guard: { curl: 1.0, thumb: 0.45 }, mag: { curl: 0.8, thumb: 0.6 }, pinch: { curl: 0.75, thumb: 0.8 }, fist: { curl: 1.35, thumb: 1.1 } };
export function makeArms() {
  if (!R?.arms) return null;
  const root = R.arms, bones = {}, look = { team: new THREE.Color(), skinTone: new THREE.Color(1, 1, 1) }, fingers = {}; let mat = null;
  root.traverse(o => { if (o.isBone) bones[boneName(o.name)] = o; if (o.isSkinnedMesh) { if (!mat) { mat = skinMaterial(o.material, look); mat.color.setScalar(0.48); } o.material = mat; o.frustumCulled = false; } });
  for (const k in FP_FINGERS) fingers[k] = { Right: R.curl('Right', FP_FINGERS[k]), Left: R.curl('Left', FP_FINGERS[k]) };
  const reach = (R.upper + R.fore) * 0.93, I = new THREE.Quaternion();
  return {
    root,
    look(m) { const un = mat.userData.un; un.uUni.value = m.map || white; un.uUniC.value.copy(m.color); }, // the uniform you wear
    pose({ R: r, L: l, Rpole, Lpole, dt }) {
      const rig = new Rig(bones); rig.at = {}; rig.put('Hips', I, V(0, R.hipY - 1.66, 0.1));
      for (const b of ['Spine', 'Spine1', 'LeftShoulder', 'RightShoulder']) rig.put(b, I);
      for (const [H, x, side, pole] of [[r, 1, 'Right', Rpole], [l, -1, 'Left', Lpole]]) {
        const F = H.f.normalize(), N = H.n.addScaledVector(F, -H.n.dot(F)).normalize(), w = wristOf(H, F, N), sh = V(x * 0.19, -0.27, 0.06), d = w.distanceTo(sh);
        if (d > reach) sh.lerp(w, 1 - reach / d); // lean the shoulder in rather than let the hand fall short
        rig.at[side + 'Arm'] = sh; H.pole = pole; reachHand(rig, x, H);
        for (const [n, q] of fingers[H.fingers][side]) { const b = bones[n]; if (dt) b.quaternion.slerp(q, 1 - Math.exp(-18 * dt)); else b.quaternion.copy(q); }
      }
    },
  };
}
