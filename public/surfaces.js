// Photo-scanned surfaces for the realistic maps (Poly Haven, CC0; made by tools/textures/build.mjs).
//   surface(key, set, { tile, tint, rough, grain, dirt, bump })  a material, usable at once: it starts as a plain colour
//   rust: 0..1, how much of the paint has gone (metal); gloss is under 1 for paint, glass and wet things.
//   and takes on its textures when they arrive. tile: metres to one repeat (kit.js mergeWorld lays it out).
import * as THREE from 'three';
import { loadTexture } from './models.js';
import { vertexLight } from './diffuse.js';

const PLAIN = { plaster: 0xb7b5ae, tiles: 0x8d5537, slate: 0x716e68, planks: 0x604b39, wall: 0x8a7e66, blocks: 0x776a58, brick: 0xac7453, cobble: 0x928b80, path: 0x8d8163, grass: 0x978359, asphalt: 0x5a5a55, concrete: 0x7d7a74, cfloor: 0x786e5b, ribs: 0xcdcdcd, sheet: 0xcdcdcd, steel: 0xcdcdcd, gravel: 0xaaa69b, sand: 0x82725b, mud: 0x725a3c, sandblock: 0xaf9b84, rock: 0x836950, snow: 0xa5a5a7, logs: 0x4c3d32, thatch: 0x545049 }; // each scan's average colour
const made = new Map(), scans = new Map(); // material -> its bump and gloss maps
const PAINT = new Set(['ribs', 'sheet', 'steel']);
let detail = true;

// Atlas red is sky visibility, green is the visible fraction of the sun.
// Keep the sky fill in closed rooms high enough to see other players.
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;
const atlas = { value: white };
let baked = new Set();
export function setSurfaceBake(texture, materials = new Set()) {
  atlas.value = texture || white;
  if (baked === materials) return;
  for (const m of baked) m.needsUpdate = true;
  baked = materials;
  for (const m of baked) m.needsUpdate = true;
}
function applyBake(s) {
  s.vertexShader = 'attribute vec2 bakeUV; varying vec2 vBakeUV;\n' +
    s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBakeUV = bakeUV;');
  s.fragmentShader = 'uniform sampler2D bakedLight; varying vec2 vBakeUV;\n' +
    s.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
    vec2 exposureRG = texture2D(bakedLight, vBakeUV).rg;
    float skyFill = mix(0.42, 1.0, exposureRG.r);
    reflectedLight.indirectDiffuse *= skyFill;
    reflectedLight.indirectSpecular *= skyFill;
    float sunFill = exposureRG.g;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      // Beyond the moving shadow camera, retain the static sun shadows.
      vec3 shadowAt = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
      if (all(greaterThanEqual(shadowAt, vec3(0.))) && all(lessThanEqual(shadowAt, vec3(1.)))) sunFill = 1.;
    #endif
    reflectedLight.directDiffuse *= sunFill;
    reflectedLight.directSpecular *= sunFill;`);
}
// low quality leaves out the bumps and gloss (about half the work per pixel)
export function surfaceDetail(on) { if (on === detail) return; detail = on; for (const m of scans.keys()) {
  if (m.map) filterScan(m.map);
  dressSurface(m);
} }
function filterScan(t) {
  const samples = detail ? 8 : 1;
  if (t.anisotropy !== samples) { t.anisotropy = samples; t.needsUpdate = true; }
}
const scan = (set, k) => loadTexture(`/textures/${set}_${k}.v1.ktx2`).then(t => { if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; filterScan(t); t.needsUpdate = true; } return t; });
async function dressSurface(m) { // the bumps and gloss are only fetched if this device draws them
  const s = scans.get(m); if (detail && !s.n) [s.n, s.r] = await Promise.all([scan(s.set, 'n'), scan(s.set, 'r')]);
  m.normalMap = detail ? s.n : null; m.roughnessMap = m.aoMap = detail ? s.r : null; m.needsUpdate = true;
}
export function surface(key, set, { tile = 2, tint = 0xffffff, rough = 1, grain = false, dirt = 0, bump = 1, rust = 0, metal = 0, lift = 1 } = {}) {
  if (made.has(key)) return made.get(key);
  tint = new THREE.Color(tint); if (PAINT.has(set)) { const q = tint.getHSL({}, THREE.SRGBColorSpace); tint.setHSL(q.h, q.s * 0.86, q.l * 0.86, THREE.SRGBColorSpace); } // weathered paint, not toy-bright
  tint.multiplyScalar(lift); // over 1 brightens a dark scan
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(PLAIN[set]).multiply(tint), roughness: rough, metalness: metal });
  m.userData = { tile, grain, set }; m.normalScale.set(bump, -bump); // v runs downward here, so the normal map's green does too
  m.defaultAttributeValues = { bakeUV: [0, 0] }; // uncharted props use the neutral texel
  m.onBeforeCompile = s => {
    s.uniforms.bakedLight = atlas; // retained across cached shader changes
    if (baked.has(m)) applyBake(s);
    if (!detail) { if (m.side === THREE.FrontSide) vertexLight(s); return; }
    s.vertexShader = 'varying vec3 vAt;\nvarying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAt = (modelMatrix * vec4(position, 1.0)).xyz; vUp = abs(normal.y);');
    // the same texture again, much larger, breaks up the repeat; damp and dirt climb the foot of walls
    s.fragmentShader = 'varying vec3 vAt;\nvarying float vUp;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  #ifdef USE_MAP
    float big = dot(texture2D(map, vMapUv * 0.123 + 0.37).rgb, vec3(.333));
    #ifdef USE_NORMALMAP
      float big2 = dot(texture2D(map, vMapUv.yx * 0.047 + 0.11).rgb, vec3(.333));
    #else
      float big2 = big; // low quality: one read fewer, and no rust below
    #endif
    diffuseColor.rgb *= clamp(0.55 + big * 0.75 + big2 * 0.75, 0.68, 1.28);
  #endif
  { float foot = (1.0 - smoothstep(0.0, 1.5, vAt.y + (diffuseColor.g - 0.4) * 0.9)) * (1.0 - step(0.9, vUp)); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.55, 0.47), foot * ${dirt.toFixed(2)}); }${rust ? `
  #ifdef USE_NORMALMAP
  { vec3 p = vAt * vec3(2.1, 0.7, 2.1); float n = vn(p) * 0.4 + vn(p * 3.3) * 0.3;
    n += vn(vAt * 17.0) * 0.2 + vn(vAt * 41.0) * 0.1; float k = smoothstep(${(0.84 - rust * 0.36).toFixed(3)}, ${(0.93 - rust * 0.36).toFixed(3)}, n);
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.24 * n), vec3(0.075, 0.036, 0.021) * (0.5 + n), k * 0.88); }
  #endif` : ''}`);
    if (rust) s.fragmentShader = s.fragmentShader.replace('varying float vUp;', `varying float vUp;
float vh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(vh(i), vh(i + vec3(1,0,0)), f.x), mix(vh(i + vec3(0,1,0)), vh(i + vec3(1,1,0)), f.x), f.y), mix(mix(vh(i + vec3(0,0,1)), vh(i + vec3(1,0,1)), f.x), mix(vh(i + vec3(0,1,1)), vh(i + 1.0), f.x), f.y), f.z); }`);
  };
  m.customProgramCacheKey = () => (detail ? 'surface' + dirt.toFixed(2) + rust.toFixed(2) : 'surface-simple') + (baked.has(m) ? '-baked' : '');
  made.set(key, m);
  scans.set(m, { set, n: null, r: null }); dressSurface(m); scan(set, 'c').then(c => { if (c) { m.map = c; m.color.copy(tint); m.needsUpdate = true; } });
  return m;
}
// plain materials that sit beside them
export const plain = (key, opts) => { if (!made.has(key)) made.set(key, new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...opts })); return made.get(key); };

// leafy branches on cards: a tree crown or a hedge that isn't a green ball
export function leaves(key, tint) {
  if (made.has(key)) return made.get(key);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, L = 5 + r() * 6, l = 17 + r() * 17 + (1 - y / 256) * 8;
    g.save(); g.translate(x, y); g.rotate(r() * 6.283); g.fillStyle = `hsl(${72 + r() * 24},${17 + r() * 15}%,${l}%)`; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * 0.62, L, 0); g.quadraticCurveTo(0, L * 0.62, -L, 0); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, color: tint, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }); made.set(key, m); return m;
}
// a crown of leaf cards: one geometry, normals pointing outward so it's lit like a volume
export function crownGeo(radius, cards, seed = 3) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, P = [], N = [], U = [], I = [], q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const y = 1 - 2 * (i + 0.5) / cards, k = Math.sqrt(1 - y * y), a = i * 2.39996, d = radius * (0.45 + r() * 0.4); c.set(Math.cos(a) * k, y * 0.85, Math.sin(a) * k).multiplyScalar(d); q.setFromEuler(e.set(r() * 3.1, r() * 6.28, r() * 3.1)); const z = radius * (0.6 + r() * 0.3), o = P.length / 3;
    for (const [x, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(x * z, w * z, 0).applyQuaternion(q).add(c); P.push(v.x, v.y, v.z); v.multiplyScalar(1 / radius).add(new THREE.Vector3(0, 0.35, 0)).normalize(); N.push(v.x, v.y, v.z); U.push((x + 1) / 2, (w + 1) / 2); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}

// ---------- drawn (not scanned) pictures ----------
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const card = (key, tint, draw) => {
  if (made.has(key)) return made.get(key);
  const t = canvas(256, 256, draw); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, color: tint, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.92 }); made.set(key, m); return m;
};
// a fir branch: twigs either side of a stem that runs up the card. snow: 0..1 of the needles are white
export const needles = (key, tint, snow = 0) => card(key, tint, g => {
  const r = dice(11); g.lineCap = 'round';
  for (let i = 0; i < 46; i++) for (const s of [-1, 1]) {
    const y = 250 - i * 5.3, L = (1 - i / 48) * 112 + 8, dx = s * L, dy = -L * 0.42;
    for (let k = 0; k < 13; k++) { const q = k / 13, x = 128 + dx * q, w = y + dy * q, n = 12 + r() * 9; g.strokeStyle = r() < snow ? `hsl(210,18%,${80 + r() * 16}%)` : `hsl(${105 + r() * 35},${18 + r() * 14}%,${13 + r() * 15}%)`; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x, w); g.lineTo(x + s * n * 0.75, w - n * (r() - 0.25)); g.stroke(); }
  }
});
// a palm frond: a stem up the card with long blades
export const frond = (key, tint) => card(key, tint, g => {
  const r = dice(5); g.lineCap = 'round'; g.strokeStyle = '#7b7440'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 6); g.stroke();
  for (let i = 0; i < 44; i++) for (const s of [-1, 1]) { const y = 236 - i * 5.2, L = Math.sin((i + 5) / 52 * Math.PI) * 112 + 10; g.strokeStyle = `hsl(${70 + r() * 22},${28 + r() * 16}%,${22 + r() * 16}%)`; g.lineWidth = 3.6; g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + s * L * 0.55, y - 26, 128 + s * L, y - 6 + r() * 12); g.stroke(); }
});
// the front of a building, four storeys by four bays to a repeat (tile metres): walls, reveals, sills and glass that shines
const FRONTS = { brick: ['#6d4436', '#b9ad9a', 1], stone: ['#a39a8a', '#8a8172', 1], office: ['#8d9194', '#6d7276', 2], dark: ['#4b4a4a', '#373839', 2] };
export function facade(key, kind, tint = 0xffffff, tile = 13) {
  if (made.has(key)) return made.get(key);
  const [wall, trim, wide] = FRONTS[kind], r = dice(kind.length * 97 + 13), panes = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const w = wide === 2 ? 104 : 58, h = wide === 2 ? 74 : 84; panes.push([i * 128 + (128 - w) / 2, j * 128 + (128 - h) / 2, w, h, r()]); }
  const map = canvas(512, 512, g => {
    g.fillStyle = wall; g.fillRect(0, 0, 512, 512);
    if (kind === 'brick') for (let y = 0; y < 512; y += 6) for (let x = (y / 6 % 2) * -8; x < 512; x += 16) { g.fillStyle = `hsla(${8 + r() * 14},${25 + r() * 20}%,${20 + r() * 20}%,.55)`; g.fillRect(x, y, 15, 5); }
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,250,240'},${r() * 0.07})`; g.fillRect(r() * 512, r() * 512, 1 + r() * 4, 1 + r() * 9); }
    for (const [x, y, w, h, k] of panes) {
      const d = g.createLinearGradient(0, y + h, 0, y + h + 40); d.addColorStop(0, 'rgba(25,20,15,.3)'); d.addColorStop(1, 'rgba(25,20,15,0)'); g.fillStyle = d; g.fillRect(x, y + h, w, 40); // rain streaks
      g.fillStyle = trim; g.fillRect(x - 6, y - 8, w + 12, h + 14); g.fillStyle = '#15181b'; g.fillRect(x, y, w, h);
      const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, k < 0.12 ? '#c9b98c' : '#4d5c69'); s.addColorStop(1, k < 0.12 ? '#8a7648' : '#1e262d'); g.fillStyle = s; g.fillRect(x + 3, y + 3, w - 6, h - 6);
      if (k > 0.45) { g.fillStyle = `rgba(205,198,182,${0.35 + k * 0.4})`; g.fillRect(x + 3, y + 3, w - 6, (h - 6) * (k - 0.35)); } // blinds
      g.fillStyle = trim; for (let q = 1; q <= wide; q++) g.fillRect(x + w * q / (wide + 1) - 1.5, y, 3, h); g.fillRect(x, y + h * 0.42, w, 3);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w, 4);
    }
  }), gloss = canvas(128, 128, g => { g.fillStyle = '#00f000'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#003800'; for (const [x, y, w, h] of panes) g.fillRect(x / 4 + 1, y / 4 + 1, w / 4 - 2, h / 4 - 2); });
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map, roughnessMap: gloss, color: tint, roughness: 1 }); m.userData = { tile }; made.set(key, m); return m;
}
// a fir: branches in tiers round the trunk, drooping, `h` tall and `rad` wide at the foot
export function firGeo(h, rad, seed = 3) {
  const r = dice(seed), P = [], N = [], U = [], I = [], tiers = 9;
  for (let t = 0; t < tiers; t++) {
    const q = t / tiers, y = h * (0.06 + q * 0.86), L = rad * (1 - q) * (0.9 + r() * 0.2) + 0.25, n = 7 - (t >> 1), w = L * 0.42;
    for (let i = 0; i < n; i++) {
      const a = (i + r() * 0.5 + (t % 2) / 2) / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), o = P.length / 3, d = L * (0.32 + r() * 0.16);
      for (const [x, k] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(c * L * k - s * x * w, y + (k ? -d : h * 0.07), s * L * k + c * x * w); const nx = c * 0.8 - s * x * 0.35, nz = s * 0.8 + c * x * 0.35, l = Math.hypot(nx, 0.7, nz); N.push(nx / l, 0.7 / l, nz / l); U.push((x + 1) / 2, k); }
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  for (const a of [0, 1.57]) { const o = P.length / 3, c = Math.cos(a) * rad * 0.2, s = Math.sin(a) * rad * 0.2; for (const [x, k] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(c * x, h * (0.8 + k * 0.24), s * x); N.push(0, 1, 0); U.push((x + 1) / 2, k); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
// the head of a palm: fronds that rise and then hang, `L` long
export function palmGeo(L, seed = 3) {
  const r = dice(seed), P = [], U = [], I = [], n = 15, seg = 4;
  for (let i = 0; i < n; i++) {
    const a = (i + r() * 0.6) / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), rise = 0.9 - (i % 3) * 0.55 + r() * 0.2, o = P.length / 3, l = L * (0.85 + r() * 0.3), w = L * 0.2;
    for (let k = 0; k <= seg; k++) { const q = k / seg, d = l * q * (1 - 0.22 * q), y = rise * l * 0.42 * q - l * 0.62 * q * q; for (const x of [-1, 1]) { P.push(c * d - s * x * w, y - Math.abs(x) * w * 0.25, s * d + c * x * w); U.push((x + 1) / 2, q); } if (k < seg) { const e = o + k * 2; I.push(e, e + 1, e + 3, e, e + 3, e + 2); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
