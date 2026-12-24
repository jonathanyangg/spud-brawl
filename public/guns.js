// TEMPORARY stand-in with plain shapes, same interface as the real module
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const cache = new Map(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0.05), 3)); return g; };
export function gunModel(id) {
  if (!cache.has(id)) {
    const L = [0.42, 0.62, 0.78, 0.52, 0.75, 0.2][id];
    cache.set(id, id === 5 ? { camo: box(0.03, 0.03, 0.12, 0, 0, 0), dark: box(0.008, 0.035, 0.18, 0, 0, -0.15), glass: null, mag: null, pump: null, parts: {}, right: V(0, 0, 0), left: null, muzzle: V(0, 0, -0.24), sight: V(0, 0, 0), stock: V(0, 0, 0.06) }
      : { camo: mergeGeometries([box(0.05, 0.07, 0.3, 0, 0.07, -0.12), box(0.035, 0.09, 0.2, 0, 0.05, 0.22)]), dark: mergeGeometries([box(0.025, 0.025, L - 0.2, 0, 0.08, -0.2 - (L - 0.2) / 2), box(0.03, 0.11, 0.045, 0, -0.02, 0.01), box(0.035, 0.05, 0.07, 0, 0.135, -0.08)]), glass: null, mag: box(0.028, 0.17, 0.055, 0, -0.05, -0.13), pump: null, parts: {}, right: V(0, -0.01, 0.01), left: V(0, 0.03, -0.32), muzzle: V(0, 0.08, -L), sight: V(0, 0.135, -0.04), stock: V(0, 0.05, 0.32) });
  }
  return cache.get(id);
}
