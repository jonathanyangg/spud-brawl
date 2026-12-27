// The baker and the client use the same map order and shelf layout. UVs end at
// texel centres, so bilinear filtering never crosses into a neighbouring face.
import * as THREE from 'three';
import { world, boxGeo, V3 } from './kit.js';
import { setSurfaceBake } from './surfaces.js';

const density = { drydock: 11, rock: 6 }; // samples per metre
export function layout(name) {
  const faces = [], width = 2048;
  world.updateMatrixWorld(true);
  world.traverseVisible(o => {
    if (!o.isMesh || !o.receiveShadow || !o.material.userData?.set) return;
    const g = o.geometry, p = g.attributes.position;
    const point = i => new V3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
    const ridge = o.userData.ridge;
    if (!ridge && !(o.material.userData.tile && (g === boxGeo || (g.type === 'PlaneGeometry' && p.count === 4)))) return;
    if (Math.abs(o.position.x) > 100 || Math.abs(o.position.z) > 100) return;
    const size = v => 1 + Math.max(1, Math.round(Math.round(v.length() * 1000) * density[name] / 1000));
    for (let i = 0; i < p.count; i += 4) {
      const a = ridge ? new V3(-96, 0, -96) : point(i);
      const u = ridge ? new V3(192, 0, 0) : point(i + 1).sub(a);
      const v = ridge ? new V3(0, 0, 192) : point(i + 2).sub(a);
      const normal = new V3().crossVectors(v, u).normalize();
      const w = size(u), h = size(v);
      faces.push({ o, i, a, normal, u, v, w, h, ridge });
      if (ridge) break;
    }
  });
  faces.sort((a, b) => b.h - a.h || b.w - a.w);
  const rows = [];
  let height = 1; // reserve white pixel (0,0) for curved meshes sharing a material
  for (const f of faces) {
    let row = rows.find(r => r.x + f.w <= width);
    if (!row) {
      row = { x: 0, y: height };
      rows.push(row);
      height += f.h;
    }
    f.x = row.x;
    f.y = row.y;
    row.x += f.w;
  }
  return { faces, width, height };
}

let current;
export function applyLightmap(name) {
  setSurfaceBake(null);
  current?.dispose();
  current = null;
  if (!density[name] || typeof Image === 'undefined') return;
  const { faces, width, height } = layout(name);
  const materials = new Set();
  const point = new V3();
  // The road is a conforming overlay. Give it the ground chart rather than
  // allocating and baking the whole island twice.
  const chart = faces.find(f => f.ridge);
  if (chart) for (const o of world.children) {
    if (o.userData.ridgeOverlay) faces.push({ ...chart, o });
  }
  for (const { o, i, x, y, w, h, ridge } of faces) {
    const p = o.geometry.attributes.position;
    const uv = o.userData.bakeUV ??= new Float32Array(p.count * 2);
    materials.add(o.material);
    for (let j = i; j < (ridge ? p.count : i + 4); j++) {
      if (ridge) point.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld);
      const u = ridge ? (point.x + 96) / 192 : j % 2;
      const v = ridge ? (point.z + 96) / 192 : (j >> 1) % 2;
      uv[j * 2] = (x + 0.5 + u * (w - 1)) / width;
      uv[j * 2 + 1] = (y + 0.5 + v * (h - 1)) / height;
    }
    if (ridge) o.geometry.setAttribute('bakeUV', new THREE.BufferAttribute(uv, 2));
  }
  setSurfaceBake(null, materials); // white until the atlas arrives
  current = new THREE.TextureLoader().load('/textures/baked-' + name + '.png', t => {
    if (t !== current) return;
    if (t.image.width !== width || t.image.height !== height) return console.warn('Rebake lightmap for', name);
    t.flipY = false;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    setSurfaceBake(t, materials);
  });
}
