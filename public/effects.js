// Fire, smoke, dust, sparks, tracers, scorch marks and the battle royale storm wall. Everything is pooled and drawn in a
// few calls: all the soft puffs are one batch, all the streaks another. Only for show: nothing here decides a hit.
import { blastCover, blockedStep, plumeWalls } from './cover.js';
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- drawn textures ----------
// smooth noise that repeats every `n` cells, 0..1
function noise(n, seed) {
  let s = seed; const g = Float32Array.from({ length: n * n }, () => (s = (s * 16807) % 2147483647) / 2147483647), f = t => t * t * (3 - 2 * t);
  return (x, y) => { const X = Math.floor(x), Y = Math.floor(y), a = f(x - X), b = f(y - Y), q = (i, j) => g[((Y + j) % n + n) % n * n + ((X + i) % n + n) % n]; return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; };
}
const fbm = seed => { const N = [4, 8, 16, 32].map((n, i) => [noise(n, seed + i * 977), n, 0.5 ** (i + 1)]); return (x, y) => N.reduce((t, [f, n, k]) => t + f(x * n, y * n) * k, 0) / 0.9375; }; // x, y: 0..1, seamless
function pixels(w, h, fn) { // fn(x, y) -> [r, g, b, a] 0..1. A data texture, so transparent pixels keep their colour
  const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(fn(x, y).map(v => clamp(v * 255, 0, 255)), (y * w + x) * 4);
  const t = new THREE.DataTexture(d, w, h); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// four 128 px tiles: two billows of smoke (r: light on it, g: how hot it burns, a: how thick), a soft glow, a wisp
function puffSheet() {
  const f = [fbm(11), fbm(71), fbm(131)], S = 128;
  return pixels(S * 2, S * 2, (px, py) => {
    const T = (px >= S ? 1 : 0) + (py >= S ? 2 : 0), x = (px % S + 0.5) / S, y = (py % S + 0.5) / S, u = x * 2 - 1, v = y * 2 - 1, d = Math.hypot(u, v);
    if (T === 2) { const g = Math.max(0, 1 - d); return [1, 1, 1, g * g * (3 - 2 * g) * g]; }
    const n = f[T === 3 ? 2 : T], q = n(x, y), bump = q - n(x + 0.02, y - 0.03), edge = 1 - d + (q - 0.5) * (T === 3 ? 1.5 : 0.95), a = clamp(edge * (T === 3 ? 1.5 : 2.4), 0, 1) * clamp((1 - d) * (T === 3 ? 1.8 : 3), 0, 1);
    return [clamp(0.66 + v * 0.16 + bump * 3.4, 0.15, 1), clamp((q - 0.28) * 2.1, 0, 1), 0, a * (T === 3 ? 0.35 + q * 0.6 : 0.95)];
  });
}

// ---------- puffs ----------
const NP = 220, P = Array.from({ length: NP }, () => ({ near: [], on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, drag: 0, s0: 1, s1: 1, t: 0, life: 1, rot: 0, spin: 0, tile: 0, r: 1, g: 1, b: 1, a: 1, heat: 0, cool: 1, add: 0, d: 0 }));
let pI = 0, puffs = null, streaks = null, scorches = [], sI = 0; const order = P.slice(), col = new THREE.Color();
function emit(x, y, z, o) {
  // Short muzzle flashes expire well before smoke. Skip occupied slots
  // when wrapping, falling back to round-robin only if every slot is live.
  const start = pI;
  while (P[pI].on) {
    pI = (pI + 1) % NP;
    if (pI === start) break;
  }
  const p = P[pI];
  pI = (pI + 1) % NP;
  p.clip = o.cover;
  p.walls = o.cover?.walls;
  const origin = o.cover?.origin;
  if (origin && blockedStep(p.walls, origin, x-origin.x, y-origin.y, z-origin.z)) {
    x = origin.x; y = origin.y; z = origin.z;
  }
  p.on = true; p.x = x; p.y = y; p.z = z; p.t = o.t ?? 0;
  p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.drag = o.drag || 0; p.s0 = o.s0; p.s1 = o.s1; p.life = o.life; p.rot = o.rot ?? rnd(-0.6, 0.6); p.spin = o.spin ?? rnd(-0.5, 0.5); p.tile = o.tile || 0;
  if (p.walls) p.walls = plumeWalls(p, p.walls, p.near);
  col.set(o.color ?? 0xffffff); p.r = col.r; p.g = col.g; p.b = col.b; p.a = o.a ?? 1; p.heat = o.heat || 0; p.cool = o.cool || 1; p.add = o.add ? 1 : 0;
}
// logdepthbuf: the game's depth buffer is logarithmic, and a puff that writes plain depth is behind everything
const PUFF_V = `attribute vec4 aBounds; attribute vec3 aPos; attribute vec4 aData; attribute vec4 aCol; attribute float aAdd; varying vec2 vUv; varying vec4 vCol; varying float vHeat, vAdd; varying vec4 vEdges;
#include <common>
#include <logdepthbuf_pars_vertex>
#include <fog_pars_vertex>
void main() {
  float c = cos(aData.y), s = sin(aData.y), T = aData.z; vec2 q = mat2(c, s, -s, c) * position.xy;
  vUv = (vec2(mod(T, 2.0), floor(T * 0.5 + 0.01)) + clamp(position.xy + 0.5, 0.01, 0.99)) * 0.5; vCol = aCol; vHeat = aData.w; vAdd = aAdd;
  // Depth alone cannot hide the corner of a billboard sticking through
  // a wall when seen at an angle. Test its interpolated world position.
  vec2 worldXZ = aPos.xz + (vec3(q * aData.x, 0.0) * mat3(viewMatrix)).xz;
  vEdges = vec4(worldXZ, -worldXZ) - aBounds;
  vec4 mvPosition = viewMatrix * vec4(aPos, 1.0); mvPosition.xy += q * aData.x; gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;
const PUFF_F = `uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying float vHeat, vAdd; varying vec4 vEdges;
#include <common>
#include <logdepthbuf_pars_fragment>
#include <fog_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  if (any(lessThan(vEdges, vec4(0.0)))) discard;
  vec4 t = texture2D(map, vUv); float a = t.a * vCol.a; if (a < 0.004) discard;
  float h = vHeat * (0.45 + t.g * 1.1); // the hot parts glow through until they cool to smoke
  vec3 fire = vec3(5.5, 1.55, 0.22) * smoothstep(0.1, 0.75, h) + vec3(4.0, 3.4, 1.7) * smoothstep(0.75, 1.35, h);
  gl_FragColor = vec4(vCol.rgb * t.r * (1.0 - 0.75 * min(1.0, h)) + fire, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  gl_FragColor.rgb *= a; gl_FragColor.a = a * (1.0 - vAdd);
}`;
const premult = o => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o });
function batch(n, attrs, mat, order) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.setAttribute('position', q.attributes.position); g.setIndex(q.index); const A = {};
  for (const [k, w] of Object.entries(attrs)) { const a = A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * w), w); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
  g.instanceCount = 0; const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = order; return { mesh, g, A };
}

// ---------- streaks: tracers and sparks ----------
const NS = 112, TR = 48, S = Array.from({ length: NS }, () => ({ on: false, a: new THREE.Vector3(), b: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1, w: 0.02, r: 1, g: 1, bl: 1, spark: false, len: 0 })); let trI = 0, spI = 0;
const STREAK_V = `attribute vec3 aA, aB; attribute vec4 aCol; attribute vec2 aW; varying vec2 vQ; varying vec4 vCol; varying float vT;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec3 p = mix(aA, aB, position.y + 0.5), d = normalize(aB - aA + vec3(1e-5)), e = cameraPosition - p; float D = length(e);
  vec3 side = cross(d, e); side /= max(length(side), 1e-4); // turned to face you, and never thinner than a pixel or so
  // Limit angular width near the eye. Leave sparks at their physical size.
  float width = max(aW.x, D * 0.0022);
  if (aW.y >= 0.0) width = min(width, max(0.0, -(viewMatrix * vec4(p, 1.0)).z) * 0.007);
  p += side * position.x * width; vQ = vec2(position.x * 2.0, position.y + 0.5); vCol = aCol; vT = aW.y; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  #include <logdepthbuf_vertex>
}`;
const STREAK_F = `varying vec2 vQ; varying vec4 vCol; varying float vT;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float offset = (vQ.y - vT) * 3.2;
  float across = 1.0 - abs(vQ.x), core = pow(across, 3.0), along = smoothstep(0.0, 0.08, vQ.y) * (1.0 - smoothstep(0.97, 1.0, vQ.y));
  float head = vT < 0.0 ? vQ.y : exp(-offset * offset) + 0.22; // vT: how far the round has gone; below 0 it's a spark, bright at the front
  float k = (across * across * 0.35 + core) * along * head * vCol.a; gl_FragColor = vec4(vCol.rgb * k + vec3(1.0) * core * k * 0.8, k);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const scorchTex = () => { const f = fbm(37), S = 128, t = pixels(S, S, (px, py) => { const x = (px + 0.5) / S, y = (py + 0.5) / S, u = x * 2 - 1, v = y * 2 - 1, d = Math.hypot(u, v), a = Math.atan2(v, u), ray = f((a / Math.PI + 1) / 2, 0.3 + d * 0.06), q = f(x, y); return [0.028, 0.024, 0.02, clamp((1 - d / (0.45 + ray * 0.6)) * 1.5 + (q - 0.5) * 0.7, 0, 0.93) * clamp((1 - d) * 5, 0, 1)]; }); return t; };

export function initEffects(scene) {
  if (puffs) { scene.add(puffs.mesh, streaks.mesh, ...scorches.map(s => s.m)); return; }
  puffs = batch(NP, { aBounds: 4, aPos: 3, aData: 4, aCol: 4, aAdd: 1 }, premult({ vertexShader: PUFF_V, fragmentShader: PUFF_F, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]) }), 6);
  puffs.mesh.material.uniforms.map.value = puffSheet();
  streaks = batch(NS, { aA: 3, aB: 3, aCol: 4, aW: 2 }, new THREE.ShaderMaterial({ vertexShader: STREAK_V, fragmentShader: STREAK_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }), 7);
  const map = scorchTex(), g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.visible = false; m.renderOrder = 1; scorches.push({ m, t: 99 }); }
  scene.add(puffs.mesh, streaks.mesh, ...scorches.map(s => s.m));
}

// One representative per shared shader. Leave instance counts, scorch
// visibility and all simulation state alone during menu preparation.
export function impactPreparations(renderer, camera, scene) {
  const scorch = scorches[0].m;
  return [
    () => renderer.compile(streaks.mesh, camera, scene),
    () => {
      renderer.initTexture(puffs.mesh.material.uniforms.map.value);
      renderer.compile(puffs.mesh, camera, scene);
    },
    () => {
      renderer.initTexture(scorch.material.map);
      renderer.compile(scorch, camera, scene);
    }
  ];
}

// ---------- what the game asks for ----------
const NONE = {};
// one soft puff. color; size: metres across when it has spread; life: seconds; rise: m/s up; opacity; add: glows
export function puff(pos, o = NONE) {
  const s = o.size ?? 0.5; emit(pos.x, pos.y, pos.z, { vx: rnd(-0.25, 0.25), vy: o.rise ?? 0.4, vz: rnd(-0.25, 0.25), drag: 1.5, s0: s * 0.4, s1: s, life: o.life ?? 0.5, tile: o.add ? 2 : 3, rot: rnd(0, 6.28), color: o.color ?? 0xb8b2a6, a: o.opacity ?? 0.6, add: o.add });
}
// an explosion. size: how far it reaches (metres); groundY: the floor under it, for the scorch and the dust
export function boom(pos, size = 6, groundY = 0, cover = blastCover(pos, groundY)) {
  const k = size / 6, { x, y, z } = pos, low = y - groundY < 1.5;
  emit(x, y + 0.2, z, { cover, s0: 7 * k, s1: 9 * k, life: 0.11, tile: 2, color: 0xfff6e0, a: 1, add: true }); emit(x, y + 0.3, z, { cover, s0: 8 * k, s1: 5 * k, life: 0.42, tile: 2, color: 0xff8a30, a: 0.55, add: true });
  for (let i = 0; i < 17; i++) { // the fireball: it bursts out, slows, and rolls up as smoke
    const a = rnd(0, 6.283), e = rnd(low ? -0.05 : -0.8, 1), c = Math.sqrt(1 - e * e), v = rnd(3, 8.5) * k, core = i < 7;
    emit(x + Math.cos(a) * c * 0.35 * k, y + e * 0.35 * k + 0.15, z + Math.sin(a) * c * 0.35 * k, { cover, vx: Math.cos(a) * c * v, vy: e * v * 0.9 + 1.4, vz: Math.sin(a) * c * v, drag: 4.6, s0: 0.9 * k, s1: rnd(2.3, 3.6) * k, life: rnd(1.3, 2), tile: i & 1, rot: rnd(-1.3, 1.3), color: i % 3 ? 0x2b2724 : 0x4a443e, a: 0.84, heat: core ? 1.35 : 1, cool: core ? 0.42 : 0.28 });
  }
  if (low) for (let i = 0; i < 16; i++) { const a = (i + Math.random()) / 16 * 6.283, v = rnd(8, 13) * k; emit(x + Math.cos(a) * 0.5, groundY + 0.25 * k, z + Math.sin(a) * 0.5, { cover, vx: Math.cos(a) * v, vy: rnd(0.2, 1), vz: Math.sin(a) * v, drag: 4.2, s0: 0.6 * k, s1: rnd(1.5, 2.3) * k, life: rnd(0.7, 1.25), tile: i & 1, color: 0xb5a68c, a: 0.5 }); }
  spray(pos, 14, 13 * k, 0.5, 0.05, cover?.walls);
  if (low) { const s = scorches[sI++ % 8]; s.t = 0; s.m.visible = true; s.m.position.set(x, groundY + 0.012 + (sI % 8) * 0.0015, z); s.m.rotation.y = rnd(0, 6.28); s.m.scale.setScalar(Math.min(4.6 * k, (cover?.radius ?? Infinity) * 2)); }
}
function spray(pos, n, speed, life, w, walls) {
  for (let i = 0; i < n; i++) { const s = S[TR + spI++ % (NS - TR)]; s.walls = walls; s.on = true; s.spark = true; s.t = 0; s.life = life * rnd(0.5, 1.1); s.w = w; s.a.copy(pos); s.v.set(rnd(-1, 1), rnd(-0.1, 1.2), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.4, 1)); s.r = 3.2; s.g = 1.7; s.bl = 0.6; }
}
// bright chips off metal or stone
export const spark = (pos, n = 4) => spray(pos, n, 6, 0.22, 0.012);
// a tracer from a to b. mine: from your own gun
export function streak(a, b, mine, actor = null, first = true) {
  const s = S[trI++ % TR];
  s.actor = actor;
  s.weapon = actor?.weapon;
  // Capture the attachment before another snapshot can change it.
  const suppressed = actor && (actor.remote ? actor.su : actor.guns?.[s.weapon]?.sup);
  s.flash = first && !mine && !suppressed;
  s.strength = suppressed ? 0.32 : 1;
  s.on = true; s.spark = false; s.t = 0; s.life = 0.08; s.w = 0.022; s.a.copy(a); s.b.copy(b); s.r = 2.4; s.g = mine ? 2 : 1.35; s.bl = mine ? 1.1 : 0.5;
}

const byDepth = (a, b) => b.d - a.d;
export function updateEffects(dt, now, camera) {
  if (!puffs) return; const c = camera.position; let n = 0;
  let m = 0; const A = streaks.A;
  for (const s of S) if (s.on) {
    // Network and bot shots arrive before the current pose is solved.
    // Sample once after posing, then leave the streak fixed in the world.
    if (s.actor) {
      const e = s.actor;
      if (e.alive && e.weapon === s.weapon && e.mesh?.visible) {
        e.mesh.userData.muzzle.getWorldPosition(s.a);
        // One hot core and a short amber halo per discharge. Start at full
        // brightness even if this frame took longer than the flash lifetime.
        if (s.flash) {
          const { x, y, z } = s.a;
          emit(x,y,z,{ s0:.38, s1:.23, life:.055, tile:2, color:0xff861f, a:.68, add:true, rot:0, spin:0, t:-dt });
          emit(x,y,z,{ s0:.14, s1:.06, life:.038, tile:2, color:0xffebbc, a:1, add:true, rot:0, spin:0, t:-dt });
        }
      }
      s.actor = null;
    }
    s.t += dt; if (s.t >= s.life) { s.on = false; continue; }
    if (s.spark) {
      s.v.y -= 14 * dt;
      // Blast cover omits the ground plane. Stop descending sparks there
      // without extending raised platforms across open ledges.
      if (s.walls && (s.a.y + s.v.y*dt < 0 || blockedStep(s.walls, s.a, s.v.x*dt, s.v.y*dt, s.v.z*dt))) {
        s.on = false;
        continue;
      }
      s.a.addScaledVector(s.v, dt); s.b.copy(s.a);
      // Never draw the tail behind the launch point on short frames.
      s.a.addScaledVector(s.v, -Math.min(s.t, .035));
    }
    A.aA.setXYZ(m, s.a.x, s.a.y, s.a.z); A.aB.setXYZ(m, s.b.x, s.b.y, s.b.z); A.aCol.setXYZW(m, s.r, s.g, s.bl, s.spark ? 1 - s.t / s.life : s.strength * (1 - (s.t / s.life) ** 2 * 0.8)); A.aW.setXY(m, s.w, s.spark ? -1 : s.t / s.life); m++;
    if (s.spark) s.a.copy(s.b);
  }
  streaks.mesh.visible = m > 0; streaks.g.instanceCount = m; if (m) for (const k in A) A[k].needsUpdate = true;
  for (const p of P) if (p.on) {
    p.t += dt; if (p.t >= p.life) { p.on = false; p.walls = p.clip = null; p.d = -1; continue; } const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.drag > 3 ? p.vy * k + (p.heat ? 2.6 : 0.3) * dt : p.vy;
    if (p.walls && blockedStep(p.walls, p, p.vx*dt, p.vy*dt, p.vz*dt)) {
      // Let plumes continue up the wall until they meet a ceiling.
      p.vx = p.vz = 0;
      if (blockedStep(p.walls, p, 0, p.vy*dt, 0)) p.vy = 0;
    }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt; p.d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2;
  } else p.d = -1;
  order.sort(byDepth); // far ones first; the idle ones end up last
  const { aBounds, aPos, aData, aCol, aAdd } = puffs.A;
  for (const p of order) {
    if (!p.on) break; const k = p.t / p.life, e = 1 - (1 - k) ** 3, near = clamp(Math.sqrt(p.d) - 0.3, 0, 1); // right in your eyes: thinner
    const b = p.clip;
    // A centre can legitimately travel around the end of a wall.
    aBounds.setXYZW(n, b && p.x >= b.left ? b.left : -1e5, b && p.z >= b.back ? b.back : -1e5,
      b && p.x <= b.right ? -b.right : -1e5, b && p.z <= b.front ? -b.front : -1e5);
    aPos.setXYZ(n, p.x, p.y, p.z); aData.setXYZW(n, p.s0 + (p.s1 - p.s0) * e, p.rot, p.tile, p.heat * Math.max(0, 1 - p.t / (p.cool * 1.6)));
    aCol.setXYZW(n, p.r, p.g, p.b, p.a * near * (p.add ? 1 - k : k < 0.35 ? 1 : 1 - ((k - 0.35) / 0.65) ** 1.3)); aAdd.setX(n, p.add); n++;
  }
  puffs.mesh.visible = n > 0; puffs.g.instanceCount = n; if (n) for (const k in puffs.A) puffs.A[k].needsUpdate = true;
  for (const s of scorches) if (s.m.visible) { s.t += dt; s.m.material.opacity = clamp((12 - s.t) / 3, 0, 1); if (s.t > 12) s.m.visible = false; }
}

// a broken chip, about 1 across: the bits thrown about by game.js burst()
export const chipGeo = (() => {
  const g = new THREE.IcosahedronGeometry(0.62, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.4 * Math.abs(Math.sin(x * 7.1 + y * 11.3 + z * 5.7)); p.setXYZ(i, x * k * 1.15, y * k * 0.6, z * k * 0.9); }
  g.computeVertexNormals(); return g;
})();

// ---------- the storm wall ----------
// for a cylinder of radius 1, 140 tall, centred at y 50 and scaled to the storm's radius
export function stormMaterial() {
  const f = fbm(19), h = fbm(211), map = pixels(128, 128, (px, py) => { const x = px / 128, y = py / 128, q = f(x, y), w = h(x, y); return [clamp((q - 0.22) * 1.8, 0, 1), 1 - Math.min(1, Math.abs(w - 0.5) * 9), 0, 1]; }); map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { map: { value: map }, uT: { value: 0 } },
    vertexShader: `varying vec2 vU; varying float vY, vR;
void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; vR = length(modelMatrix[0].xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    // the same cloud at two sizes, blended so it stays about as big on the ground while the ring shrinks
    fragmentShader: `uniform sampler2D map; uniform float uT; varying vec2 vU; varying float vY, vR;
void main() {
  float l = max(0.0, log2(vR * 0.16)), k = exp2(floor(l)), f = fract(l), h = vY / (6.2832 * vR);
  vec2 A = vec2(vU.x, h) * k, d = vec2(uT * 0.021, -uT * 0.013);
  vec4 a = texture2D(map, A + d), b = texture2D(map, A * 2.0 + d * 1.7 + (a.r - 0.5) * 0.12), c = texture2D(map, A * 4.0 - d * 2.6 + (b.r - 0.5) * 0.1);
  float n = mix(a.r * 0.6 + b.r * 0.4, b.r * 0.6 + c.r * 0.4, f), fine = mix(b.r, c.r, f), vein = mix(a.g, b.g, f);
  float low = exp(-max(vY, 0.0) / 9.0), top = 1.0 - smoothstep(38.0, 108.0, vY + (n - 0.5) * 40.0);
  float pulse = 0.35 + 0.65 * smoothstep(0.35, 0.9, texture2D(map, vec2(vU.x * 2.0 - uT * 0.05, uT * 0.043)).r); // the glow wanders round
  float bolt = pow(vein, 5.0) * pulse * smoothstep(0.3, 0.7, n), foot = exp(-abs(vY - 0.05) * 5.0);
  vec3 dust = mix(vec3(0.075, 0.03, 0.12), vec3(0.42, 0.24, 0.55), smoothstep(0.2, 0.85, n * 0.7 + fine * 0.3));
  gl_FragColor = vec4(dust + vec3(0.75, 0.35, 1.5) * bolt * 1.3 + vec3(0.8, 0.4, 1.4) * foot * (0.5 + fine), clamp((0.2 + n * 0.27 + low * 0.1 * (0.5 + n) + bolt * 0.22 + foot * 0.25) * top, 0.0, 0.6));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
}
export const updateStorm = (material, now) => { material.uniforms.uT.value = now % 10000; };
// a new match: nothing left over from the last one (a scorch would hang in the air on another map)
export function clearEffects() { for (const p of P) { p.near.length = 0; p.on = false; p.walls = p.clip = null; p.d = -1; } for (const s of S) { s.on = false; s.walls = s.actor = null; } for (const s of scorches) { s.t = 99; s.m.visible = false; } if (puffs) puffs.mesh.visible = streaks.mesh.visible = false; }
