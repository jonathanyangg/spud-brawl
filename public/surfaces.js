// Photo-scanned surfaces for the realistic maps (Poly Haven, CC0; made by tools/textures/build.mjs).
//   surface(key, set, { tile, tint, rough, grain, dirt, bump })  a material, usable at once: it starts as a plain colour
//   and takes on its textures when they arrive. tile: metres to one repeat (kit.js mergeWorld lays it out).
import * as THREE from 'three';
import { loadTexture } from './models.js';

const PLAIN = { plaster: 0xb5b0a6, tiles: 0x8a4a34, slate: 0x4c5054, planks: 0x6b5a4a, wall: 0x8d8676, blocks: 0x7d7466, brick: 0x8f4f38, cobble: 0x7e7a72, path: 0x6f6a55, grass: 0x5d6b38 };
const made = new Map(), scans = new Map(); // material -> its bump and gloss maps
let detail = true;
// low quality leaves out the bumps and gloss (about half the work per pixel)
export function surfaceDetail(on) { if (on === detail) return; detail = on; for (const m of scans.keys()) dressSurface(m); }
const scan = (set, k) => loadTexture(`/textures/${set}_${k}.v1.ktx2`).then(t => { if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; } return t; });
async function dressSurface(m) { // the bumps and gloss are only fetched if this device draws them
  const s = scans.get(m); if (detail && !s.n) [s.n, s.r] = await Promise.all([scan(s.set, 'n'), scan(s.set, 'r')]);
  m.normalMap = detail ? s.n : null; m.roughnessMap = m.aoMap = detail ? s.r : null; m.needsUpdate = true;
}
export function surface(key, set, { tile = 2, tint = 0xffffff, rough = 1, grain = false, dirt = 0, bump = 1 } = {}) {
  if (made.has(key)) return made.get(key);
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(PLAIN[set]).multiply(new THREE.Color(tint)), roughness: rough, metalness: 0 });
  m.userData = { tile, grain }; m.normalScale.set(bump, -bump); // v runs downward here, so the normal map's green does too
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vAt;\nvarying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAt = (modelMatrix * vec4(position, 1.0)).xyz; vUp = abs(normal.y);');
    // the same texture again, much larger, breaks up the repeat; damp and dirt climb the foot of walls
    s.fragmentShader = 'varying vec3 vAt;\nvarying float vUp;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  #ifdef USE_MAP
    float big = dot(texture2D(map, vMapUv * 0.123 + 0.37).rgb, vec3(.333)), big2 = dot(texture2D(map, vMapUv.yx * 0.047 + 0.11).rgb, vec3(.333));
    diffuseColor.rgb *= clamp(0.55 + big * 0.75 + big2 * 0.75, 0.68, 1.28);
  #endif
  { float foot = (1.0 - smoothstep(0.0, 1.5, vAt.y + (diffuseColor.g - 0.4) * 0.9)) * (1.0 - step(0.9, vUp)); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.55, 0.47), foot * ${dirt.toFixed(2)}); }`);
  };
  m.customProgramCacheKey = () => 'surface' + dirt.toFixed(2);
  made.set(key, m);
  scans.set(m, { set, n: null, r: null }); dressSurface(m); scan(set, 'c').then(c => { if (c) { m.map = c; m.color.set(tint); m.needsUpdate = true; } });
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
