// Shore knots keep the rim flush with the cliffs. Extra rows mark the grade changes
// at the foot and crest of each bluff so flat foundations never cut across a slope.
import * as THREE from 'three';
import { world } from '../kit.js';
import { surface } from '../surfaces.js';
import { edge, shore, terrainY } from './ridge.js';

function grid(extra) {
  const s = new Set(extra);
  for (let i = -96; i <= 96; i += 2) s.add(i);
  return [...s].sort((a,b) => a-b);
}
export function terrain() {
  const mat = surface('rock_grass', 'grass', { tile: 0, tint: 0xfffddf, lift: 1.15 });
  mat.vertexColors = true;
  const xs = grid([-31, 35.333]), zs = grid([...shore.map(s => s[0]), 39]).filter(z => z <= 93);
  const pos = [], uv = [], color = [], faces = [], n = xs.length;
  for (const z of zs) {
    const min = edge(z, 1) - 0.24, max = edge(z, 2) + 0.24;
    for (const u of xs) {
      const x = Math.max(min, Math.min(max, u)), y = terrainY(x,z);
      pos.push(x, y, z);
      uv.push(x / 4.6, z / 4.6);
      const d = Math.min(Math.abs(Math.abs(x) - 25 + 1.7 * Math.sin(z / 6)),
        Math.abs(Math.abs(z) - 31 + Math.sin(x / 5)), Math.abs(x + z / 5));
      const trail = 1 - THREE.MathUtils.smoothstep(d, 0.8, 3.6);
      const patch = 0.72 + 0.14 * Math.sin(x * 0.31 + z * 0.55) + 0.09 * Math.cos(z * 0.82 - x * 0.55);
      color.push(patch * 0.75 + 0.55 * trail, patch + 0.2 * trail, patch * 0.56 + 0.56 * trail);
      const a = pos.length / 3 - 1;
      if (a >= n && a % n && (pos[3*a] !== pos[3*a-3] || pos[3*(a-n)] !== pos[3*(a-n)-3]))
        faces.push(a-n-1, a-1, a-n, a-n, a-1, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color,3));
  g.setIndex(faces);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.userData.ridge = true;
  mesh.receiveShadow = mesh.castShadow = true;
  world.add(mesh);
}

// A disused service road follows the pitch of the east bluff. Sample across
// the width as well as along the line, so the two lips meet level ground.
export function switchback() {
  const spline = new THREE.CatmullRomCurve3([
    [44, 5], [38, 4], [33, -10], [31, -11], [29, -10], [25, -1], [22, 0], [19, 0],
  ].map(([x,z]) => new THREE.Vector3(x,0,z)));
  const pos = [], uv = [], ix = [], color = [], across = 16;
  for (let i = 0; i <= 180; i++) {
    const p = spline.getPointAt(i / 180), dir = spline.getTangentAt(i / 180);
    for (let j = 0; j <= across; j++) {
      const offset = (j - across / 2) * 0.2;
      const x = p.x - dir.z * offset, z = p.z + dir.x * offset;
      const rim = j === 0 || j === across, curb = rim || j === 1 || j === across - 1;
      pos.push(x, terrainY(x, z) + (curb ? 0.145 : 0.061), z);
      uv.push(j / across, -i / 16);
      const v = curb ? 0.64 : 1;
      color.push(v,v,v);
      const k = pos.length / 3 - 1, n = across + 1;
      if (i && j) ix.push(k-n-1,k-n,k-1,k-1,k-n,k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color,3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const mat = surface('rock_switchback', 'path', { tile: 0, tint: 0xfff3dd, lift: 1.4 });
  mat.vertexColors = true;
  const road = new THREE.Mesh(g, mat);
  road.receiveShadow = true;
  road.userData.ridgeOverlay = true;
  world.add(road);
}
