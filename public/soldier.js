// The realistic soldier: a skinned model over the box soldier's rig.
// soldierMesh() in game.js still builds the box soldier and everything still talks to that (its userData, materials,
// props, tag). When the model has loaded, the boxes stop being drawn and the model follows the same soldier: same
// materials' looks (uniform, gun camo, team colour, hit flash), same muzzle object, same visibility. If it never loads,
// the boxes stay. A zombie (userData.zombie, a number that says which one) is the same soldier, infected: see ROT and ZPOSE.
//
// There are no recorded animations: the pose is worked out each frame from what the soldier is doing. Feet follow a
// stride in the direction they really move and legs bend to reach them (two-bone IK); the spine takes the lean and part
// of the aim; the gun sits in the shoulder along the aim, and the arms reach for its grips.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stepFoot } from './treads.js';
import { diveOf } from './config.js';
import { gunModel } from './guns.js';
import { loadRigVariant } from './models.js';
import { finishSurface } from './skins.js';
import { Q, distanceTier } from './quality.js';

export const SOLDIER_URL = '/models/soldier.v1.glb';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const smooth = k => k * k * (3 - 2 * k), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const HIDDEN = 31; // a layer no camera draws: where the boxes go once the model stands in for them

// ---------- the model's skeleton at rest (once) ----------
// everything below works in soldier space: feet at the origin, facing -z, the right hand on +x
let R = null; // { scene, bones: name -> { p, q, parent, local }, order }
const boneName = n => n.replace(/^mixamorig:?/, '');
function readRest(gltf) {
  const root = gltf.scene; root.updateMatrixWorld(true);
  const pull = re => { const l = []; root.traverse(o => { if (re.test(o.name) && !o.isMesh) l.push(o); }); for (const o of l) o.removeFromParent(); return l; }; // the first-person arms are a mesh of their own in the same file
  const [fp] = pull(/^ARMS$/);
  const bones = {}; let arm = null;
  root.traverse(o => { if (o.name === 'Armature') arm = o; if (o.isBone) bones[boneName(o.name)] = { p: o.getWorldPosition(V()), q: o.getWorldQuaternion(new THREE.Quaternion()), parent: o.parent.isBone ? boneName(o.parent.name) : null, lq: o.quaternion.clone() }; });
  // Keep the scene, without retaining the parser and its source buffers.
  const rig = { scene: root, bones, armQ: arm.getWorldQuaternion(new THREE.Quaternion()).invert(), hipY: bones.Hips.p.y };
  rig.len = (a, b) => bones[a].p.distanceTo(bones[b].p);
  rig.thigh = rig.len('LeftUpLeg', 'LeftLeg'); rig.shin = rig.len('LeftLeg', 'LeftFoot'); rig.upper = rig.len('LeftArm', 'LeftForeArm'); rig.fore = rig.len('LeftForeArm', 'LeftHand');
  rig.ankle = bones.LeftFoot.p.y;
  // Parent offsets and inverse rest frames belong to the loaded skeleton.
  // Both first-person grips and full-body poses use these same constants.
  for (const b of Object.values(bones)) if (b.parent) b.offset = b.p.clone().sub(bones[b.parent].p);
  for (const side of ['Left', 'Right']) {
    for (const joint of ['Leg', 'Foot', 'ForeArm', 'Hand']) {
      const b = bones[side + joint];
      const pole = joint === 'Leg' || joint === 'Foot' ? V(0, 0, -1) : Z;
      b.length = b.offset.length();
      b.restInverse = frame(b.offset, pole, new THREE.Quaternion()).invert();
    }
    const palm = V(side === 'Left' ? -1 : 1, 0, 0);
    bones[side + 'Hand'].palmInverse = frame(palm, V(0, -1, 0), new THREE.Quaternion()).invert();
  }
  // finger curls: each finger bone's rest rotation turned toward the palm (rest: T-pose, palms down)
  // how: { curl, trigger, thumb } or, for a fitted grip (grips.js), every joint's own angle in a list
  rig.curl = (side, how) => {
    const out = [], s = side === 'Right' ? -1 : 1;
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (const n of [1, 2, 3]) {
      const name = `${side}Hand${f}${n}`, b = bones[name]; if (!b) continue;
      const fit = Array.isArray(how), a = fit ? how[['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].indexOf(f) * 3 + n - 1] : f === 'Thumb' ? how.thumb * [0.5, 0.6, 0.5][n - 1] : (f === 'Index' && how.trigger !== undefined ? how.trigger : how.curl) * [0.85, 1.25, 0.8][n - 1];
      const axis = f === 'Thumb' ? (n === 1 ? V(-0.75, 0.65 * s, 0) : V(-0.25, 0.95 * s, 0)).normalize() /* across the palm, then along the fingers */ : Z.clone().multiplyScalar(s), d = new THREE.Quaternion().setFromAxisAngle(axis, a);
      if (fit && f === 'Thumb' && n === 1) d.premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), how[15]));
      out.push([name, b.lq.clone().multiply(b.q.clone().invert().multiply(d).multiply(b.q))]);
    }
    return out;
  };
  if (fp) { const host = root.getObjectByName('Armature'), lods = pull(/^LOD\d$/); host.add(fp); rig.arms = SkeletonUtils.clone(root); fp.removeFromParent(); host.add(...lods); }
  rig.fingers = { grip: { Right: rig.curl('Right', { curl: 1.15, trigger: 0.55, thumb: 1 }), Left: rig.curl('Left', { curl: 0.95, thumb: 0.5 }) }, claw: { Right: rig.curl('Right', { curl: 0.62, trigger: 0.4, thumb: 0.1 }), Left: rig.curl('Left', { curl: 0.55, trigger: 0.75, thumb: 0.1 }) }, open: { Right: rig.curl('Right', { curl: 0.3, thumb: 0.2 }), Left: rig.curl('Left', { curl: 0.3, thumb: 0.2 }) } };
  R = rig; // Only publish a fully initialized skeleton.
}

// ---------- materials ----------
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.colorSpace = THREE.SRGBColorSpace; white.needsUpdate = true;
// the model's material for one soldier: the mask (see tools/soldier/build.mjs) says where the team colour, the uniform's
// pattern and the skin tone go
// ROT is for zombies (uRot > 0, which also seeds the pattern; soldiers skip it all). at: metres on the resting model, facing +z.
// Goggles, microphone and for some the helmet are gone; the mask is dead skin with a torn mouth; the clothes are filthy, ripped
// through to the skin and stiff with dried blood
const ROT_HEAD = `
float rh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y), mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }
`; // (ends on a new line: a #define comes next)
const ROT = `
  if (uRot > 0.0) {
    vec3 at = vRest * 0.918 + vec3(0.002, 0.924, -0.02), sp = at + uRot * 7.31; bool head = at.y > 1.55 && abs(at.x) < 0.2;
    if (head && at.z > 0.128 && vMask.r < 0.5) discard;
    float tone = dot(sampledDiffuseColor.rgb, vec3(.3, .59, .11)), big = rn(sp * 5.0), mid = rn(sp * 19.0), fine = rn(sp * 70.0), rag = big * 0.55 + mid * 0.33 + fine * 0.12;
    float face = head && vMask.r < 0.5 && at.z > 0.0 && at.y < 1.735 && at.y > 1.575 && abs(at.x) < 0.085 ? smoothstep(0.0, 0.035, at.z) : 0.0;
    float flesh = max(max(vMask.b, face), smoothstep(0.655, 0.675, rag) * max(vMask.g, vMask.r * 0.4)), rim = smoothstep(0.6, 0.655, rag) * (1.0 - flesh) * vMask.g;
    vec3 skin = mix(vec3(0.37, 0.39, 0.21), vec3(0.17, 0.20, 0.11), smoothstep(0.3, 0.75, mid)) * (0.55 + 0.7 * fine) * mix(1.0, clamp(0.45 + tone * 1.4, 0.0, 1.4), vMask.b);
    skin = mix(skin, vec3(0.12, 0.05, 0.075), smoothstep(0.52, 0.8, big) * 0.6);                      // bruising
    float vein = 1.0 - smoothstep(0.0, 0.05, abs(rn(sp * 26.0) - 0.5)); skin *= 1.0 - vein * 0.4;
    vec3 rot = diffuseColor.rgb; rot = mix(vec3(dot(rot, vec3(.3, .59, .11))), rot, 0.38) * mix(vec3(0.85, 0.76, 0.6), vec3(0.42, 0.36, 0.28), smoothstep(0.3, 0.7, rag)) * mix(1.0, 0.55, smoothstep(0.7, 0.0, at.y)); // mud to the knees
    rot *= 1.0 - 0.75 * rim; rot = mix(rot, skin, flesh);
    float wet = smoothstep(0.56, 0.66, rn(sp * 6.5 + 40.0) * 0.6 + mid * 0.28 + fine * 0.12);
    wet = max(wet, smoothstep(0.35, 0.6, rag) * smoothstep(0.34, 0.05, length((at - vec3(0.0, 1.36, 0.1)) * vec3(1.2, 0.8, 1.0)))); // down the chest
    wet = max(wet, smoothstep(0.62, 0.74, abs(at.x)) * smoothstep(0.25, 0.55, rag));                   // hands
    if (face > 0.0) {
      vec2 m = vec2(at.x, at.y - 1.612 - 0.012 * sin(at.x * 60.0 + uRot)); float maw = smoothstep(1.0, 0.75, length(m / vec2(0.036, 0.017))), teeth = step(0.35, fract(at.x * 95.0)) * step(0.3, abs(m.y) / 0.017) * maw;
      wet = max(wet, smoothstep(0.07, 0.02, length(m * vec2(1.0, 0.7))) * smoothstep(0.2, 0.5, rag)); rot = mix(rot, vec3(0.02, 0.004, 0.004), maw); rot = mix(rot, vec3(0.34, 0.30, 0.18), teeth * 0.8); wet *= 1.0 - maw;
      for (float s = -1.0; s < 2.0; s += 2.0) rot *= mix(0.16, 1.0, smoothstep(0.012, 0.034, length((at.xy - vec2(0.033 * s, 1.689)) * vec2(0.8, 1.0)))); // sunken sockets
    }
    rot = mix(rot, mix(vec3(0.085, 0.007, 0.005), vec3(0.028, 0.008, 0.006), fine), wet * 0.88);
    diffuseColor.rgb = rot;
  }`;
function skinMaterial(src, u) {
  const m = src.clone(), un = { uTeam: { value: u.team }, uUni: { value: white }, uUniC: { value: new THREE.Color() }, uSkin: { value: u.skinTone }, uRot: { value: u.rot || 0 } };
  m.userData = { un }; m.metalness = 0.15; m.envMapIntensity = 0.9;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, un);
    s.vertexShader = 'attribute vec4 _mask;\nvarying vec3 vMask, vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMask = _mask.rgb; vRest = position;');
    s.fragmentShader = 'uniform vec3 uTeam, uUniC, uSkin;\nuniform sampler2D uUni;\nuniform float uRot;\nvarying vec3 vMask, vRest;\n' + ROT_HEAD + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 b = diffuseColor.rgb; float l = dot(b, vec3(.3, .59, .11));
    vec3 cloth = texture2D(uUni, vMapUv * 5.0).rgb * uUniC * (0.35 + l * 1.75);
    cloth = mix(vec3(dot(cloth, vec3(.3, .59, .11))), cloth, 0.62) * 0.8; // field-worn, not freshly painted
    vec3 kit = mix(b * 1.5, mix(vec3(dot(uTeam, vec3(.3, .59, .11))), uTeam, 0.8) * (0.1 + l * 2.0), 0.6);
    b = mix(b, cloth, vMask.g); b = mix(b, kit, vMask.r); diffuseColor.rgb = min(vec3(0.9), mix(b, b * uSkin, vMask.b) * 1.45); }${ROT}` /* a little brighter than life, so nobody vanishes into a shadow */);
    // Low has diffuse sky fill but no environment reflections. Approximate
    // the sky on upward-facing gear before ambient occlusion and fog.
    // The stage and first-person arms already have their own environment.
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#ifndef USE_ENVMAP
    if (uRot == 0.0) {
      float sky = 0.55 + 0.45 * dot(normal, viewMatrix[1].xyz);
      // Approximate grazing reflections on the helmet and folds. Keep
      // face-on panels dark so they still separate from sunlit cover.
      float grazing = 1.0 - saturate(dot(normal, geometryViewDir));
      float sheen = sky * (0.78 + 9.0 * grazing * grazing * grazing);
      reflectedLight.indirectSpecular += material.specularColor * vec3(0.19, 0.215, 0.245) * sheen;
    }
#endif`);
  };
  m.customProgramCacheKey = () => 'soldier'; // every soldier shares the compiled shader
  return m;
}
const darkM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.5 });
const glassM = new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.9, roughness: 0.12, transparent: true, opacity: 0.72 });

// ---------- putting the model on a soldier ----------
const waiting = new Set();
const detail = new Map();
let pending = true, started = false;

// Both files have the same bones, vertex masks and LODs. The small JPEG
// version also works if the Basis decoder fails. Whichever arrives first
// owns the skeleton for this session, even halfway through a reload.
export function preloadSoldier() {
  if (started) return;
  started = true;
  const installed = () => !!R;
  const install = gltf => {
    readRest(gltf);
    for (const b of waiting) attach(b);
    waiting.clear();
  };
  const loadPreview = () => loadRigVariant('/models/operator.v1.glb', installed, false).then(g => {
    if (!R) install(g);
  });
  const preview = loadPreview();
  const full = loadRigVariant(SOLDIER_URL, installed, true).then(g => {
    if (!R) return install(g);
    if (g.materials) {
      for (const mat of g.materials) detail.set(mat.name, mat);
      return;
    }
    // Both parses may already have started before either rig was ready.
    g.scene.traverse(o => {
      if (o.isSkinnedMesh) detail.set(o.material.name, o.material);
    });
  });
  Promise.allSettled([preview, full]).then(async () => {
    // The preview includes both the body and the first-person arms. Keep
    // active actors registered through recovery. dropModel removes retirees.
    if (!R) await recoverOperator(loadPreview);
  }).finally(() => {
    pending = false;
    waiting.clear();
  });
}

// Retry only the small operator after both initial downloads fail. A
// reconnect can wake a delay early, never start a parallel download.
export async function recoverOperator(load, browser = window) {
  for (const delay of [4000, 30000]) {
    await new Promise(resolve => {
      const wake = () => {
        if (browser.navigator.onLine === false) return;
        browser.removeEventListener('online', wake);
        browser.clearTimeout(timer);
        resolve();
      };
      const timer = browser.setTimeout(wake, delay);
      browser.addEventListener('online', wake);
    });
    try {
      await load();
      return;
    } catch {
      // requestModel records failures. Keep the playable fallback on exhaustion.
    }
  }
}

// Upgrade only active materials. No list retaining dead soldiers while
// downloading, and no change to sleeve tint, team, hit flash or grip.
function refine(m) {
  if (m.normalMap || !detail.size) return;
  const src = detail.get(m.name);
  if (!src) return;
  m.map = src.map;
  m.normalMap = src.normalMap;
  m.normalScale.copy(src.normalScale);
  m.aoMap = src.aoMap;
  m.metalnessMap = src.metalnessMap;
  m.roughnessMap = src.roughnessMap;
  m.roughness = src.roughness;
  m.needsUpdate = true;
}

// Called by soldierMesh with the finished box soldier.
export function dressSoldier(g, color) {
  g.userData.teamHex = color;
  if (R) attach(g); else if (pending) waiting.add(g);
}
function attach(g) {
  const u = g.userData; if (u.model) return;
  const previous = u.fallbackGun;
  if (previous) {
    previous.gun.removeFromParent();
    u.ownGun.length = 0;
    u.fallbackGun = null;
  }
  const keep = new Set(); for (const p of Object.values(u.props)) p.traverse(o => keep.add(o));
  if (u.canopy) u.canopy.traverse(o => keep.add(o));
  g.traverse(o => { if (o.isMesh && !keep.has(o)) o.layers.set(HIDDEN); });
  const root = SkeletonUtils.clone(R.scene), bones = {}, lods = [[], [], []];
  const look = { team: new THREE.Color(u.teamHex), skinTone: u.skinM.color.clone().multiplyScalar(1.25), rot: u.zombie ? 0.001 + (u.zombie % 97) : 0 }; // the texture is a mid tone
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
  const camo = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.5 })), dark = new THREE.Mesh(camo.geometry, darkM), glass = new THREE.Mesh(camo.geometry, glassM), extra = new THREE.Mesh(camo.geometry, darkM);
  for (const m of [camo, dark, glass, extra]) { m.castShadow = m !== glass; gun.add(m); }
  g.add(root); gun.add(u.muzzle); // tracers start at the new gun's muzzle
  u.model = { root, bones, skeleton: skel, lods, lod: -1, mats: Object.values(mats), gun, camo, dark, glass, extra, gunId: -1, fingers: '', s: { t: Math.random() * 9, c: 0, sl: 0, air: 0, spr: 0, dive: 0, bank: 0, kn: 0, heal: 0, rel: 0, seat: 0, rev: 0, fall: 0, glide: 0, amp: 0, mx: 0, mz: -1, y: null, blade: 1, pitch: 0 } };
  if (u.zombie) {
    const h = R.bones.Head, q = h.q.clone().invert(), eyes = new THREE.Mesh(eyeGeo(), eyeM); gun.visible = false; // the eyes, set in the head's own space
    eyes.quaternion.copy(q); eyes.position.set(0, 1.689, -0.092).sub(h.p).applyQuaternion(q); bones.Head.add(eyes); u.model.eyes = eyes; u.model.z = zombieTraits(u.zombie);
  }
  setLod(u.model, 1);
  poseModel(g, IDLE, 0, previous ? { ...NOCTX, gunId: previous.gunId,
    suppressed: previous.suppressed, gun: previous.gun.visible } : NOCTX);
}
let eyesG = null; // two pale eyes, where the model's are (resting, facing -z)
const eyeM = new THREE.MeshBasicMaterial({ color: 0xffe9a0, toneMapped: false });
const eyeGeo = () => (eyesG ||= mergeGeometries([-1, 1].map(s => new THREE.SphereGeometry(0.0115, 8, 6).translate(s * 0.033, 0, 0))));
// how this one carries itself: every number is fixed by its id, so it moves the same on every screen
function zombieTraits(id) { let s = (id * 7919 + 13) % 2147483647; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; r(); return { tilt: (r() - 0.5) * 1, hunch: 0.16 + r() * 0.24, side: r() < 0.5 ? -1 : 1, limp: 0.45 + r() * 0.5, armL: -0.2 + r() * 0.36, armR: -0.2 + r() * 0.36, wide: r() * 0.1, rate: 0.7 + r() * 0.7, one: r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0 }; }
// Retire a soldier, including one still waiting for the shared rig. Every
// LOD uses the same skeleton and materials. Mesh geometry, gun parts,
// canopy, held props and finish textures belong to shared caches.
export function dropModel(g) {
  waiting.delete(g);
  g.removeFromParent();
  const u = g.userData;
  if (u.retired) return;
  u.retired = true;
  if (u.tag) {
    u.tag.material.map.dispose();
    u.tag.material.dispose();
  }
  for (const material of u.ownMaterials || []) material.dispose();
  if (u.model) {
    u.model.skeleton.dispose();
    for (const material of u.model.mats) material.dispose();
    u.model.camo.material.dispose();
  }
}
function setLod(m, l) { if (m.lod === l) return; m.lod = l; m.lods.forEach((list, i) => list.forEach(o => { o.visible = i === l; })); }
// The soldier downloads independently of the procedural weapons. Use the
// cached third-person parts even if both versions of the rig are unavailable.
export function fallbackWeapon(u, id, suppressed, visible) {
  if (!u.fallbackGun) {
    for (const part of u.ownGun) part.removeFromParent();
    const gun = new THREE.Group();
    gun.position.set(.13, -.12, -.38); // right glove
    u.aim.add(gun);
    gun.add(u.muzzle);
    u.ownGun = [gun];
    const shape = gunModel(id, 0, suppressed).camo;
    const part = material => {
      const mesh = new THREE.Mesh(shape, material);
      gun.add(mesh);
      return mesh;
    };
    u.fallbackGun = { gun, camo: part(u.gunM), dark: part(darkM), glass: part(glassM), extra: part(darkM) };
  }
  const m = u.fallbackGun;
  m.gun.visible = visible;
  if (m.gunId === id && m.suppressed === suppressed) return;
  setGun(u, id, suppressed, m);
  // Reach from the left shoulder to the actual handguard. Keep the
  // support hand clear of the knife instead of holding its blade.
  const hand = u.supportHand.position, arm = u.supportArm;
  if (m.g.left) hand.copy(m.g.left).add(m.gun.position);
  else hand.set(-.17, -.27, -.24);
  arm.position.set(-.22, -.02, 0);
  const direction = V().subVectors(hand, arm.position);
  arm.scale.z = direction.length();
  arm.position.lerp(hand, .5);
  arm.quaternion.setFromUnitVectors(Z, direction.normalize());
}
function setGun(u, id, suppressed = false, m = u.model) {
  if (m.gunId === id && m.suppressed === suppressed) return;
  m.gunId = id; m.suppressed = suppressed;
  const g = gunModel(id, u.hi && m === u.model ? 1 : 0, suppressed); m.g = g;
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
    const fixed = this.at?.[name], p = pos ? pos.clone() : fixed ? fixed.clone() : r.offset.clone().applyQuaternion(this.d[par]).add(this.p[par]);
    this.d[name] = d.clone(); this.p[name] = p;
    if (fixed) bone.position.copy(p).sub(this.p[par]).applyQuaternion(q1.copy(this.d[par]).multiply(R.bones[par].q).invert());
    q1.copy(d).multiply(r.q);
    if (par) bone.quaternion.copy(q2.copy(this.d[par]).multiply(R.bones[par].q).invert()).multiply(q1);
    else { bone.quaternion.copy(R.armQ).multiply(q1); bone.position.copy(p).applyQuaternion(R.armQ); }
    return p;
  }
  // two bones reaching for `to`, bending toward `pole`
  limb(up, mid, end, to, pole) {
    const s = this.put(up, this.d[R.bones[up].parent]), L1 = R.bones[mid].length, L2 = R.bones[end].length, dir = to.clone().sub(s), d = clamp(dir.length(), 0.12, (L1 + L2) * 0.998); dir.normalize();
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(), a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const joint = s.clone().addScaledVector(dir, a).addScaledVector(side, h), reach = s.clone().addScaledVector(dir, d);
    this.put(up, frame(joint.clone().sub(s), side, new THREE.Quaternion()).multiply(R.bones[mid].restInverse));
    this.put(mid, frame(reach.clone().sub(joint), side, new THREE.Quaternion()).multiply(R.bones[end].restInverse));
    return reach;
  }
}
// one arm (x: -1 left, 1 right) reaching so its palm is at H.p, fingers toward H.f, palm facing H.n
const wristOf = (H, F, N) => H.p.clone().addScaledVector(F, -0.082).addScaledVector(N, -0.028);
function reachHand(rig, x, H, rail = null) {
  const name = x > 0 ? 'Right' : 'Left', F = H.f.normalize(), N = H.n.addScaledVector(F, -H.n.dot(F)).normalize();
  const wrist = wristOf(H, F, N);
  if (rail) {
    // Find the nearest reachable point along the handguard. Clamping
    // the whole arm alone lets the palm drift sideways off the weapon.
    const delta = rig.p.LeftArm.clone().sub(wrist);
    const along = delta.dot(rail), reach = (R.upper + R.fore) * .99;
    const span = Math.sqrt(Math.max(0, reach*reach - delta.lengthSq() + along*along));
    wrist.addScaledVector(rail, clamp(along - span, 0, .14));
  }
  rig.limb(name + 'Arm', name + 'ForeArm', name + 'Hand', wrist, H.pole);
  rig.put(name + 'Hand', frame(F, N, new THREE.Quaternion()).multiply(R.bones[name + 'Hand'].palmInverse));
}
// where a stride puts one foot: k 0..1 through its cycle. On the ground it moves back under the body, then swings
// forward in an arc. Returns [along the direction of travel (-1..1), height (0..1), foot pitch]
function stride(k, duty) {
  k -= Math.floor(k);
  if (k < duty) { const t = k / duty; return [1 - 2 * t, 0, t < 0.2 ? 0.3 * (1 - t / 0.2) : t > 0.6 ? -(t - 0.6) * 1.5 : 0]; }
  const t = (k - duty) / (1 - duty); return [-1 + 2 * smooth(t), Math.sin(Math.PI * Math.pow(t, 0.8)), mix(-1.0, 0.35, smooth(t))];
}
const ease = (s, key, to, rate, dt) => { s[key] += (to - s[key]) * (dt ? 1 - Math.exp(-rate * dt) : 1); return s[key]; };

// Between distant pose solves only the legs trail by up to two frames.
// Keep aim, muzzle, head and the entity transform on the current frame.
const legBones = ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
                  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
export function blendLegs(model, interval, solve) {
  if (!interval) {
    model.legInterval = model.legFrames = 0;
    return;
  }
  if (solve) {
    const legs = model.legs ||= legBones.map(name => {
      const q = model.bones[name].quaternion;
      return { q, target: q.clone(), from: q.clone() };
    });
    // Discard stale targets after leaving the view, stopping or switching tiers.
    model.legFrames = model.legInterval === interval ? interval : 0;
    model.legInterval = interval;
    for (const { q, from, target } of legs) {
      from.copy(target);
      target.copy(q);
    }
  }
  if (model.legFrames) {
    const t = 1 / model.legFrames--;
    for (const { q, from, target } of model.legs) {
      if (solve) q.copy(from);
      q.slerp(target, t);
    }
  }
}

// g: the soldier's group; e: who it is; ctx: what game.js knows about what they're doing (see poseSoldier there)
export function poseModel(g, e, dt, ctx) {
  const u = g.userData, m = u.model, s = m.s, rig = new Rig(m.bones); s.t += dt;
  setGun(u, ctx.gunId, ctx.suppressed);
  // what they're doing, eased in and out
  const down = ease(s, 'kn', ctx.knock ? 1 : 0, 7, dt), dead = ctx.dead ? ctx.dead.k : 0, prone = Math.max(down, 0);
  const seat = ease(s, 'seat', e.seated ? 1 : 0, 12, dt), rev = ease(s, 'rev', ctx.revive ? 1 : 0, 9, dt);
  const sl = ease(s, 'sl', e.slideK || 0, 18, dt), c = ease(s, 'c', Math.max((e.crouch || 0) * (1 - (e.slideK || 0)), rev), 14, dt) * (1 - seat);
  const fall = ease(s, 'fall', ctx.drop === 'fall' ? 1 : 0, 6, dt), glide = ease(s, 'glide', ctx.drop === 'glide' ? 1 : 0, 6, dt);
  const air = ease(s, 'air', ctx.air && !ctx.drop && !dead ? 1 : 0, 11, dt) * (1 - sl);
  const heal = ease(s, 'heal', ctx.heal ? 1 : 0, 10, dt), rel = ctx.reload; // 0..1 through a reload, 0 when not
  const yaw = u.renderYaw ?? e.yaw, aimPitch = u.firePitch ?? e.pitch ?? 0;
  const sp = Math.hypot(e.vel.x, e.vel.z), sy = Math.sin(yaw), cy = Math.cos(yaw);
  if (sp > 0.4) { ease(s, 'mx', (e.vel.x * cy - e.vel.z * sy) / sp, 12, dt); ease(s, 'mz', (e.vel.x * sy + e.vel.z * cy) / sp, 12, dt); } // travel in soldier space: -z forward
  const mv = V(s.mx, 0, s.mz); if (mv.lengthSq() > 0.01) mv.normalize(); else mv.set(0, 0, -1);
  const amp = ease(s, 'amp', e.seated || dead ? 0 : clamp(sp / 5.5, 0, 1.15) * (1 - sl) * (1 - air), 12, dt), fwd = -mv.z, moving = clamp(amp * 3, 0, 1);
  // A shot has already happened. Shoulder the weapon on this pose, then
  // allow the normal carry blend to return after the firing cooldown.
  if (ctx.shot <= dt + 1e-6 && ctx.gunId !== 5 && !rel && !m.z) {
    s.spr = 0;
    s.pitch = clamp(aimPitch, -1.2, 1.2);
  }
  const sprint = ease(s, 'spr', (u.runSpeed ?? sp) > 8.1 && fwd > 0.6 && ctx.shot > 0.35 && !rel && !ctx.heal ? 1 : 0, 9, dt) * (1 - sl) * (1 - c);
  const pitch = ease(s, 'pitch', clamp(aimPitch, -1.2, 1.2), 25, dt), breath = Math.sin(s.t * 1.7), ph = u.bob / (Math.PI * 2);
  const blade = ease(s, 'blade', ctx.gunId === 5 ? 0.3 : 1 - 0.75 * Math.min(1, amp), 8, dt) * (1 - seat); // standing side-on behind the gun, squarer on the move

  // ----- hips -----
  const bounce = Math.cos(u.bob * 2) * -0.035 * amp, hip = V(0, R.hipY - 0.035 - 0.02 * amp + bounce - 0.36 * c + breath * 0.004, 0.02 + 0.06 * c);
  let hipPitch = -0.1 * c - 0.05 * amp * fwd - 0.12 * sprint, hipYaw = -0.42 * blade + Math.sin(u.bob) * 0.13 * amp * fwd, hipRoll = Math.sin(u.bob) * 0.04 * amp - 0.06 * amp * mv.x;
  let lean = -0.05 - 0.17 * c - 0.1 * amp * fwd - 0.16 * sprint + breath * 0.012, neck = 0; // how far the chest tips (back is +)
  hip.lerp(V(0, 0.36, 0.12), sl); hipPitch = mix(hipPitch, 0.55, sl); lean = mix(lean, -0.28, sl); // sliding: sat back on one hip
  hip.lerp(V(0, 0.5, 0.05), seat); hipPitch = mix(hipPitch, 0.08, seat); lean = mix(lean, -0.12, seat); hipYaw *= 1 - seat;
  hip.y -= 0.02 * air; lean -= 0.1 * air;
  // skydiving. Flat: hips lowest, chest and head arched up, arms and shins spread to catch the air. Diving: head down,
  // legs straight, arms swept back. Banks into a turn. inBody: a point in the body's own space (y to the head, +z the back)
  const dv = ease(s, 'dive', fall > 0.01 ? diveOf(e.pitch || 0) : 0, 5, dt), bank = ease(s, 'bank', fall > 0.01 ? clamp((e.vel.x * cy - e.vel.z * sy) / 12, -1, 1) : 0, 4, dt), buffet = Math.sin(s.t * 11) * 0.012 + Math.sin(s.t * 6.3) * 0.02;
  hip.lerp(V(0, 0.95 + buffet * 0.6, 0), fall); hipPitch = mix(hipPitch, mix(-1.42, -2.05, dv) + buffet * 0.6, fall); lean = mix(lean, mix(0.3, 0.05, dv), fall); neck += mix(0.5, 0.3, dv) * fall; hipYaw *= 1 - fall; hipRoll = mix(hipRoll, 0, fall);
  const skyQ = fall > 0.01 ? new THREE.Quaternion().setFromAxisAngle(Z, -0.5 * bank).multiply(quat(hipPitch, 0, 0)) : null, inBody = (x, y, z) => V(x, y, z).applyQuaternion(skyQ).add(hip), turned = (x, y, z) => V(x, y, z).applyQuaternion(skyQ);
  const drag = Math.sin(u.bob * 0.8) * Math.min(1, sp); // knocked down: on their front, pulling themselves along
  hip.lerp(V(drag * 0.03, 0.2, 0.34), prone); hipPitch = mix(hipPitch, -1.42, prone); lean = mix(lean, 0.42, prone); hipYaw = mix(hipYaw, drag * 0.18, prone); neck += 0.75 * prone;
  // ZPOSE: hunched over and lurching to the bad leg's side, arms out, hands clawed. lunge: 0..1 through a swipe
  const zt = m.z, zl = zt && !dead ? clamp((ctx.now - (e.lungeAt ?? -9)) / 0.55, 0, 1) : 1, hit = zt ? Math.sin(Math.PI * zl) : 0, lurch = zt ? Math.sin(u.bob + (zt.side > 0 ? 0 : Math.PI)) * zt.limp * Math.min(1, amp) : 0;
  if (zt) { const w = Math.sin(s.t * zt.rate * 2); hipYaw = Math.sin(u.bob) * 0.16 * amp + zt.side * 0.18; hipRoll += lurch * 0.13; hip.y -= 0.05 + Math.max(0, lurch) * 0.06; hip.x += lurch * 0.035; lean -= zt.hunch + 0.05 * w - 0.12 * amp + hit * 0.28; hipPitch -= 0.06; }
  let hips = quat(hipPitch, hipYaw, hipRoll); if (skyQ) hips.slerp(skyQ, fall);
  if (dead) { // falling: tipping over the feet the way the hit sent them, then lying still
    const D = ctx.dead, k = dead, t = smooth(clamp(k * 1.15, 0, 1)), back = D.dir; // back: +1 onto their back, -1 onto their front
    hip.set(D.side * 0.1 * t, mix(hip.y, 0.13, Math.pow(t, 1.6)), mix(hip.z, back * 0.45, t));
    hips = quat(mix(hipPitch, back * 1.5, smooth(clamp(k * 1.3, 0, 1))), mix(hipYaw, D.side * 0.35, t), D.side * 0.22 * t); lean = mix(lean, (back > 0 ? -0.12 : 0.1) - 0.35 * Math.sin(Math.PI * clamp(k * 1.2, 0, 1)), t); neck = mix(0, back > 0 ? -0.15 : 0.25, t);
  }
  rig.put('Hips', hips, hip);

  // ----- spine, head: the lean and a third of the aim, turned back to face where the gun points -----
  // Bring the support shoulder forward while a long gun is shouldered.
  const brace = !zt && ctx.gunId < 4 && !dead && !ctx.drop ?
    (1 - sprint) * (1 - heal) * (1 - prone) * (1 - rev) : 0;
  const aimK = (1 - prone) * (1 - (dead ? 1 : 0)) * (1 - fall), face = (dead ? D0 : quat(0, mix(mix(-0.24 * blade, -.52, brace), 0, seat) + Math.sin(u.bob) * -0.1 * amp, 0));
  const chestPitch = (dead ? 0 : hipPitch * (sl || prone || fall ? 1 : 0.5)) + lean + pitch * 0.32 * aimK;
  const chest = dead ? hips.clone().multiply(quat(lean, 0, 0)) : face.clone().multiply(quat(chestPitch, 0, -hipRoll * 0.6));
  if (skyQ) chest.slerp(skyQ.clone().multiply(quat(lean, 0, 0)), fall);
  rig.put('Spine', hips.clone().slerp(chest, 0.45)); rig.put('Spine1', chest);
  const headQ = dead ? chest.clone().multiply(quat(neck, D1(ctx) * 0.5, 0)) : quat(mix(pitch * 0.8 - 0.05 - 0.06 * blade, chestPitch + neck, Math.max(prone, fall)), 0, ctx.gunId === 5 || sprint > 0.5 || heal > 0.5 || seat > 0.5 ? 0 : -0.1 * (1 - prone));
  if (zt) headQ.slerp(quat(clamp(pitch * 0.5 + 0.1 - zt.hunch * 0.3 + Math.sin(s.t * 1.3 * zt.rate) * 0.06 - hit * 0.1, -0.6, 0.4), Math.sin(s.t * 0.9 * zt.rate + zt.tilt) * 0.14, zt.tilt * 0.75 + lurch * 0.12 + (Math.sin(s.t * 5.1 + zt.tilt * 9) > 0.94 ? 0.12 : 0)), dead ? 1 - smooth(clamp(dead * 1.4, 0, 1)) : 1); // lolling, with a twitch
  if (skyQ) headQ.slerp(skyQ.clone().multiply(quat(lean + neck, 0, 0)), fall);
  rig.put('Neck', chest.clone().slerp(headQ, 0.5)); rig.put('Head', headQ);
  rig.put('LeftShoulder', chest); rig.put('RightShoulder', chest);
  rig.put('LeftArm', chest); rig.put('RightArm', chest); // where the arms start, before the guns are placed

  // ----- legs -----
  // A sideways step has only 65% of the forward reach. Release the foot
  // sooner so the planted boot does not travel sideways with the body.
  const lateral = zt ? 0 : Math.abs(mv.x);
  const kneeF = V(0, 0, -1).applyQuaternion(quat(prone || dead ? hipPitch : 0, hipYaw * 0.7, 0));
  for (const [side, x, i] of [['Left', -1, 0], ['Right', 1, 1]]) {
    const [al, hi, tip] = stride(ph + i * 0.5, 0.3 - 0.1 * lateral), A = 0.44 * amp * (1 - 0.35 * Math.abs(mv.x)) * (1 - 0.25 * c), lift = (0.1 + 0.2 * amp) * moving * (1 - 0.35 * c) * (1 - 0.25 * lateral);
    const f = V(x * mix(0.125, 0.09, moving) , 0, 0); // under the hip, plus the stance: left foot forward, right foot back
    const st = (1 - moving) * (1 - 0) ; f.z += x * (0.1 * blade + 0.17 * c) * st; f.x += x * 0.035 * st + 0.05 * c * x;
    f.addScaledVector(mv, al * A); f.y = R.ankle + hi * lift; let toe = tip * moving * (0.6 + 0.4 * fwd) + (x > 0 ? -0.55 : 0) * c * st, yaw = -0.3 * blade * (x > 0 ? 1.3 : 0.2) - x * 0.12;
    if (ctx.stairs) {
      stepFoot(f, e.pos, sy, cy, ctx.stairs, R.ankle);
      toe *= .35; // keep the boot flatter while the knee clears a high step
    }
    if (zt && x === zt.side) { f.y = R.ankle + hi * lift * (1 - zt.limp * 0.8); f.x += x * 0.05; yaw -= x * 0.55 * zt.limp; toe = mix(toe, -0.25 * moving, zt.limp); } // the bad leg drags, turned out
    if (x > 0) f.y += 0.075 * c * st; // crouching: up on the back foot's toes
    const pole = kneeF.clone().add(V(x * (0.12 + 0.25 * c * st), 0, 0));
    const go = (p, k, t = 0, w = 0) => { f.lerp(p, k); toe = mix(toe, t, k); yaw = mix(yaw, w, k); };
    go(x > 0 ? V(0.1, 0.1, -0.78) : V(-0.17, 0.12, -0.12), sl, x > 0 ? 0.65 : 0.1, x > 0 ? 0 : 0.7); if (sl > 0.01) pole.lerp(x > 0 ? V(0.1, 1, -0.3) : V(-1, 0.45, -0.6), sl);
    go(V(x * 0.15, 0.17, -0.42), seat);
    go(V(x * 0.13, hip.y - R.hipY + (x > 0 ? 0.36 : 0.3), x > 0 ? 0.3 : -0.2), air, x > 0 ? -0.9 : -0.3);
    go(V(x * 0.13, hip.y - 0.76, x * 0.05 + 0.06 + Math.sin(s.t * 1.4 + i) * 0.03), glide, -0.6);
    if (skyQ) { const w = Math.sin(s.t * 9 + i * 2.4) * 0.018 * (1 + dv); go(inBody(x * mix(0.3, 0.11, dv), mix(-0.56, -0.8, dv), mix(0.5, 0.14, dv) + w), fall, mix(-1.9, -2.9, dv)); pole.lerp(turned(x * mix(0.5, 0.15, dv), -0.2, -1), fall); }
    if (prone > 0.01) { const k = drag * x; go(V(x * (0.16 + 0.1 * Math.max(0, k)), 0.09, 1.08 - 0.22 * Math.max(0, k)), prone, -1.45); pole.lerp(V(x * 0.9, -0.5, -0.2), prone); }
    if (dead) { const D = ctx.dead, t = smooth(clamp(dead * 1.2, 0, 1)), b = D.dir, fold = x === D.side; f.lerp(V(x * 0.17 + D.side * 0.05, 0.1, hip.z - b * (fold ? 0.62 : 0.8)), t); toe = mix(toe, b * 1.1, t); yaw = mix(yaw, -x * 0.5, t); pole.copy(V(x * 0.7, b > 0 ? 1 : 0.2, -0.2 * b)); }
    rig.limb(side + 'UpLeg', side + 'Leg', side + 'Foot', f, pole);
    rig.put(side + 'Foot', quat(toe, yaw, 0)); rig.put(side + 'ToeBase', quat(toe < 0 && !prone && !dead ? toe * 0.35 : toe, yaw, 0));
  }

  // ----- the gun: butt in the shoulder, along the aim -----
  const G = m.g, knife = ctx.gunId === 5, rpg = ctx.gunId === 4, kick = Math.max(0, 1 - ctx.shot / 0.13), sh = rig.p.RightArm, gunQ = quat(pitch + kick * 0.035 + breath * 0.006, breath * 0.004, 0), gp = V();
  const holds = !m.z && ctx.gun !== false && !dead && heal < 0.5 && prone < 0.5 && !(ctx.revive) && !e.seated && !ctx.drop;
  if (knife) { const k = clamp(ctx.shot / 0.32, 0, 1), sw = Math.sin(Math.PI * Math.sqrt(k)) * (k < 1 ? 1 : 0); gp.set(0.2 - sw * 0.24, sh.y - 0.2 + sw * 0.1, -0.34 - sw * 0.32).add(V(sh.x - 0.16, 0, sh.z)); gunQ.copy(quat(pitch * 0.7 + 0.35 - sw * 0.5, 0.25 + sw * 0.9, 0.1)); }
  else if (rpg) gp.set(-0.03, 0.03, -0.27).applyQuaternion(gunQ).add(sh);
  else gp.set(-0.055, 0.035, -0.075 + brace * .035 + kick * 0.03).applyQuaternion(quat(pitch * 0.5, 0, 0)).add(sh).sub(G.stock.clone().applyQuaternion(gunQ));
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
  const winding = heal > 0.01 && ctx.heal !== 'medkit', aimQ = heal > 0.01 && quat(u.aim.rotation.x + u.upper.rotation.x, 0, 0), aimAt = heal > 0.01 && V(0, u.upper.position.y + 0.56 * Math.cos(u.upper.rotation.x), 0.56 * Math.sin(u.upper.rotation.x)); // the props hang in the box soldier's hands: u.aim
  if (heal > 0.01) {
    const c0 = u.props[winding ? 'bandage' : 'medkit'].position.clone(); if (winding) c0.set(0.09, -0.1, -0.44); c0.applyQuaternion(aimQ).add(aimAt);
    if (winding) go(LH, heal, c0.add(V(0.03, 0.05, 0.06)), V(0.9, 0.2, -0.35), V(0, -0.5, 1), V(-0.8, -0.7, 0.1)); // the left forearm across the chest; the right hand is worked out from it below
    else { const w = Math.sin(ctx.now * 2) * 0.01; go(RH, heal, c0.clone().add(V(0.13, w, 0.01)), V(-0.35, 0.1, -0.85), V(-1, 0.2, 0), V(0.8, -0.8, 0.3)); go(LH, heal, c0.clone().add(V(-0.13, -0.02, 0.02)), V(0.35, 0.1, -0.85), V(1, 0.3, 0), V(-0.8, -0.8, 0.3)); }
  }
  if (zt) for (const [H, x] of [[LH, -1], [RH, 1]]) {
    const S = rig.p[x > 0 ? 'RightArm' : 'LeftArm'], up = (x > 0 ? zt.armR : zt.armL) + Math.sin(s.t * 1.9 * zt.rate + x * 1.3) * 0.045 + Math.sin(u.bob + x) * 0.05 * amp, hang = zt.one === x ? 1 - hit : 0, sw = zl < 1 ? smooth(clamp(zl * 1.6 - (x > 0 ? 0 : 0.25), 0, 1)) : 0, rise = zl < 1 ? Math.sin(Math.PI * clamp(zl * 1.6 - (x > 0 ? 0 : 0.25), 0, 1)) : 0;
    H.p.set(x * (0.17 + zt.wide) + Math.sin(s.t * 1.1 * zt.rate + x) * 0.04 - x * sw * 0.16, S.y + up + rise * 0.3 - sw * hit * 0.12, S.z - 0.47 + Math.abs(up) * 0.16 - rise * 0.06); H.f.set(-x * 0.15, 0.12 - up * 0.5 - rise * 0.4, -1); H.n.set(-x * 0.2, -1, -0.25); H.pole.set(x * 0.9, -0.7, 0.25);
    if (hang > 0.01) { H.p.lerp(V(x * 0.3 + lurch * 0.05, S.y - 0.5, S.z - 0.1 - Math.sin(u.bob) * x * 0.1 * amp), hang); H.f.lerp(V(-x * 0.1, -1, -0.35), hang); H.n.lerp(V(-x, 0, 0.1), hang); H.pole.lerp(V(x * 0.4, 0, 1), hang); }
  }
  for (const [H, x] of [[LH, -1], [RH, 1]]) {
    if (winding && x > 0) { // the roll goes round the left forearm, and the band with it
      const E = rig.p.LeftForeArm, d = rig.p.LeftHand.clone().sub(E).normalize(), toArm = new THREE.Quaternion().setFromUnitVectors(Y, d), prop = u.props.bandage, a = ctx.now * 8, round = V(Math.cos(a), 0, Math.sin(a)), out = round.clone().applyQuaternion(toArm), back = aimQ.clone().invert();
      prop.position.copy(E).addScaledVector(d, 0.06).sub(aimAt).applyQuaternion(back); prop.quaternion.copy(back).multiply(toArm); prop.children[1].position.copy(round).multiplyScalar(0.095).setY(0.07);
      go(H, heal, E.clone().addScaledVector(d, 0.13).addScaledVector(out, 0.125), V(-0.75, 0.15, -0.5), out.multiplyScalar(-1).add(V(-0.3, 0, -0.2)), V(0.9, -0.6, 0.2));
    }
    go(H, rev, V(x * 0.09, 0.42 + Math.sin(ctx.now * 7) * 0.025, -0.52), V(-x * 0.35, -0.35, -0.85), V(0, -1, -0.2), V(x, 0.1, 0.4));
    go(H, seat, V(x * 0.17, hip.y + 0.42, -0.44), V(-x * 0.2, 0.25, -0.9), V(0, -1, -0.35), V(x * 0.8, -0.7, 0.3));
    go(H, glide, V(x * 0.27, hip.y + 1.08, -0.06), V(0, 1, -0.1), V(-x * 0.3, 0, -1), V(x, 0.1, 0.35));
    if (skyQ) { const w = Math.sin(s.t * 10 + x * 1.7) * 0.016; go(H, fall, inBody(x * mix(0.54, 0.36, dv), mix(0.78, 0.0, dv), mix(0.1, 0.2, dv) + w), turned(x * mix(0.35, 0.12, dv), mix(1, -1, dv), 0.1), turned(-x * 0.9 * dv, 0, -1 + 0.6 * dv), turned(x, mix(-0.5, 0.2, dv), mix(0.15, 0.7, dv))); }
    if (prone > 0.01) { const k = drag * x; go(H, prone, V(x * (0.24 - 0.03 * k), 0.045, -0.62 - 0.2 * k), V(-x * 0.15, 0, -1), V(0, -1, 0), V(x * 1, 0.35, 0.5)); }
    if (dead) { const D = ctx.dead, t = smooth(clamp(dead * 1.25, 0, 1)), b = D.dir, sh0 = rig.p[x > 0 ? 'RightArm' : 'LeftArm']; go(H, t, x === D.side ? V(sh0.x + x * 0.42, 0.06, sh0.z + b * 0.12) : V(sh0.x + x * 0.2, b > 0 ? 0.2 : 0.06, sh0.z - b * 0.33), V(x * 0.6, 0, -b * 0.6), V(0, b > 0 && x === D.side ? 1 : -1, 0), V(x, b > 0 ? 0.4 : 0.6, 0.1)); }
    reachHand(rig, x, H, x < 0 && holds && !knife && !rpg && !rel ? turn(Z) : null);
  }
  if (m.eyes) { m.eyes.visible = dead < 0.6; m.eyes.scale.setScalar(m.eyeK || 1); } // the light goes out of them
  const fing = m.z ? 'claw' : holds || heal > 0.5 || seat > 0.5 || glide > 0.5 ? 'grip' : 'open'; // hands closed on something, or open
  if (m.fingers !== fing) { m.fingers = fing; for (const side of ['Right', 'Left']) for (const [n, q] of R.fingers[knife ? 'grip' : fing][side]) m.bones[n].quaternion.copy(q); }
  if (m.pump.visible) m.pump.position.set(0, 0, kick * (ctx.gunId === 1 || ctx.gunId === 2 ? 0 : 0.03) + (ctx.gunId === 1 || ctx.gunId === 2 ? Math.sin(Math.PI * clamp((ctx.shot - 0.2) / 0.45, 0, 1)) * 0.07 : 0));
  syncLook(u);
}
const D0 = new THREE.Quaternion(), D1 = ctx => (ctx.dead ? ctx.dead.side : 0);
// the box soldier's materials say how everyone looks (the menus, other players and the hit flash all paint those)
function syncLook(u) {
  const m = u.model;
  for (const mt of m.mats) { refine(mt); const un = mt.userData.un; un.uUni.value = u.uniM.map || white; un.uUniC.value.copy(u.uniM.color); mt.emissive.copy(u.vestM.emissive).multiplyScalar(0.4); }
  const g = m.camo.material; if (g.map !== u.gunM.map) { if (!!g.map !== !!u.gunM.map) g.needsUpdate = true; g.map = u.gunM.map; finishSurface(g); } g.color.copy(u.gunM.color);
}

// ---------- detail, by how big they are on screen ----------
export function detailFor(g, camera) {
  const m = g.userData.model; if (!m) return;
  const d = camera.position.distanceTo(g.position) * (camera.fov / 75); // a scope brings them closer
  const k = m.z ? 0.55 : 1; m.eyeK = clamp(d / 14, 1, 1.6); // zombies come in crowds: less detail sooner, and eyes that still show from across the map
  m.distanceLod = distanceTier(d, Q.near * k, Q.far * k, m.distanceLod);
  setLod(m, m.distanceLod);
  return d;
}
export const topDetail = g => setLod(g.userData.model, 0); // close up in the menus
// standing about in the menus. gun: what they hold (null: arms at their sides)
export function idleSoldier(g, dt, gun = 3, suppressed = false) {
  if (g.userData.model) poseModel(g, IDLE, dt, { ...NOCTX, gunId: gun ?? 3, suppressed, gun: gun !== null });
  else fallbackWeapon(g.userData, gun ?? 3, suppressed, gun !== null);
}
export const hasModel = g => !!g?.userData.model;
// a still copy that can fall: a soldier with no name, holding the pose this one had
export function fallenCopy(g, make) {
  if (!R) return null; // make() immediately adds the copy to the scene
  const c = make();
  if (g) { Object.assign(c.userData.model.s, g.userData.model.s); c.userData.bob = g.userData.bob; } // (your own body has no model to copy the pose from)
  return c;
}

// ---------- first person: just the arms, in the camera's space (see viewmodel.js) ----------
const FP_FINGERS = { trigger: { curl: 1.15, trigger: 0.5, thumb: 0.9 }, guard: { curl: 1.0, thumb: 0.45 }, mag: { curl: 0.8, thumb: 0.6 }, pinch: { curl: 0.75, thumb: 0.8 }, fist: { curl: 1.35, thumb: 1.1 } };
// If both model responses are still in flight (or unreachable), attach
// a light glove and sleeve to the same grip and reload targets. Local to
// the view model, with no skeleton or downloads of its own.
export function backupArms() {
  const root = new THREE.Group(), sleeve = new THREE.MeshLambertMaterial();
  root.name = 'backupArms';
  const glove = new THREE.MeshLambertMaterial({ color: 0x34332a });
  const cuff = new THREE.CylinderGeometry(0.038, 0.063, 1, 10);
  const pad = (x, y, z, w, h, d) => new THREE.SphereGeometry(1, 10, 7).scale(w,h,d).translate(x,y,z);
  const hands = [-1,1].map(side => {
    // Local X follows the fingers, Y faces the grip.
    const parts = [pad(-0.039,-0.015,0,0.065,0.026,0.047),
      pad(-0.078,-0.026,0,0.026,0.031,0.042),
      pad(-0.02,0.014,side*0.038,0.038,0.019,0.014)];
    for (let i = 0; i < 4; i++) {
      const z = side * (0.03 - i * 0.02);
      parts.push(pad(0.013,-0.006,z,0.028,0.016,0.011),
        pad(0.032,0.015,z,0.011,0.029,0.01));
    }
    const palm = new THREE.Mesh(mergeGeometries(parts), glove);
    const forearm = new THREE.Mesh(cuff, sleeve);
    root.add(forearm, palm);
    return { palm, forearm, elbow: V(side * 0.24, -0.32, -0.08) };
  });
  function reach({ palm, forearm, elbow }, h) {
    const f = h.f.normalize(), n = h.n.addScaledVector(f, -h.n.dot(f)).normalize();
    palm.position.copy(h.p);
    frame(f, n, palm.quaternion);
    const wrist = wristOf(h, f, n);
    forearm.position.lerpVectors(elbow, wrist, 0.5);
    forearm.scale.y = wrist.distanceTo(elbow);
    forearm.quaternion.setFromUnitVectors(Y, a1.subVectors(wrist, elbow).normalize());
    return wrist;
  }
  return {
    root, temporary: true,
    look(m) { sleeve.color.copy(m.color).multiplyScalar(0.55); sleeve.map = m.map; sleeve.needsUpdate = true; },
    pose({ L, R }) {
      const wrist = reach(hands[0], L);
      reach(hands[1], typeof R === 'function' ? R(hands[0].elbow, wrist) : R);
    },
    dispose() {
      root.removeFromParent();
      for (const h of hands) h.palm.geometry.dispose();
      cuff.dispose(); sleeve.dispose(); glove.dispose();
    }
  };
}

export function makeArms() {
  if (!R?.arms) return null;
  const root = R.arms, bones = {}, look = { team: new THREE.Color(), skinTone: new THREE.Color(1, 1, 1) }, fingers = {}; let mat = null;
  root.traverse(o => { if (o.isBone) bones[boneName(o.name)] = o; if (o.isSkinnedMesh) { if (!mat) { mat = skinMaterial(o.material, look); mat.color.setScalar(0.48); } o.material = mat; o.frustumCulled = false; } });
  for (const k in FP_FINGERS) fingers[k] = { Right: R.curl('Right', FP_FINGERS[k]), Left: R.curl('Left', FP_FINGERS[k]) };
  const fitted = new Map(), reach = (R.upper + R.fore) * 0.93, I = new THREE.Quaternion();
  return {
    root,
    look(m) { const un = mat.userData.un; un.uUni.value = m.map || white; un.uUniC.value.copy(m.color); }, // the uniform you wear
    pose({ R: r, L: l, Rpole, Lpole, dt }) { // r may be a function (elbow, wrist) => hand, for a right hand at work on the left arm
      refine(mat);
      const rig = new Rig(bones); rig.at = {}; rig.put('Hips', I, V(0, R.hipY - 1.66, 0.1));
      for (const b of ['Spine', 'Spine1', 'LeftShoulder', 'RightShoulder']) rig.put(b, I);
      for (const [h, x, side, pole] of [[l, -1, 'Left', Lpole], [r, 1, 'Right', Rpole]]) {
        const H = typeof h === 'function' ? h(rig.p.LeftForeArm, rig.p.LeftHand) : h, F = H.f.normalize(), N = H.n.addScaledVector(F, -H.n.dot(F)).normalize(), w = wristOf(H, F, N), sh = V(x * 0.19, -0.27, 0.06), d = w.distanceTo(sh);
        if (d > reach) sh.lerp(w, 1 - reach / d); // lean the shoulder in rather than let the hand fall short
        rig.at[side + 'Arm'] = sh; H.pole = pole; reachHand(rig, x, H);
        const curls = Array.isArray(H.fingers) ? fitted.get(H.fingers) || (fitted.set(H.fingers, R.curl(side, H.fingers)), fitted.get(H.fingers)) : fingers[H.fingers][side];
        for (const [n, q] of curls) { const b = bones[n]; if (dt) b.quaternion.slerp(q, 1 - Math.exp(-18 * dt)); else b.quaternion.copy(q); }
      }
    },
  };
}
