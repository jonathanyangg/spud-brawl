import * as THREE from 'three';
import { addBox, canvasTex, V3 } from '../kit.js';
import { put } from '../dress.js';

const turn = Math.PI * 2;
const dice = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

// One atlas for the whole grove so the bark, branches and greenery batch together.
// The left half has two densities of foliage, the right half has long strips of bark.
function atlas(g) {
  const r = dice(539);
  const lengths = new Float32Array(7);
  g.lineCap = 'round';
  for (const cy of [128, 384]) {
    g.save();
    g.translate(128, cy);
    g.fillStyle = '#283931';
    g.beginPath(); g.arc(0, 0, 66, 0, turn); g.fill();

    // Short interleaved fans in the centre, open forked sprays at the edge.
    function fan(x, y, angle, scale, light) {
      const hue = 81 + r() * 29;
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      g.scale(scale, scale);
      g.strokeStyle = `hsl(${hue}, 18%, ${light}%)`;
      g.lineWidth = 4 + r() * 3;
      g.beginPath();
      for (let k = -3; k <= 3; k++) {
        lengths[k + 3] = 22 - 3 * Math.abs(k) + r() * 6;
        g.moveTo(-6, 0); g.lineTo(lengths[k + 3], k * 4);
      }
      g.stroke();
      g.strokeStyle = `hsl(${hue - 10}, 24%, ${light + 9}%)`;
      g.lineWidth = 1.8;
      g.beginPath();
      for (let k = -3; k <= 3; k++) {
        g.moveTo(lengths[k + 3] * 0.55, k * 2); g.lineTo(lengths[k + 3] + 2, k * 4);
      }
      g.stroke();
      g.restore();
    }

    const shade = cy === 128 ? 16 : 12;
    for (let i = 0; i < 28; i++) {
      const a = i * turn / 28 + r() * 0.1, length = 18 + r() * 34;
      for (let k = 0; k < 9; k++) {
        const angle = a + (r() - 0.5) * 0.16, d = 58 + k * length / 9;
        fan(Math.cos(angle) * d, Math.sin(angle) * d, angle + r() - 0.5, 0.4 + 0.25 * r(), shade + r() * 15);
      }
    }
    for (let i = 0; i < 850; i++) {
      const a = r() * turn, d = Math.sqrt(r()) * 71;
      fan(Math.cos(a) * d, Math.sin(a) * d, turn * r(), 0.36 + 0.33 * r(), shade + r() * 17);
    }
    g.restore();
  }
  g.fillStyle = '#635044'; g.fillRect(256, 0, 256, 512);
  for (let i = 0; i < 1300; i++) {
    const x = 262 + r() * 244, y = r() * 620 - 108, len = 7 + r() * 119;
    g.strokeStyle = `hsla(${24 + r() * 14}, 19%, ${9 + r() * 45}%, .7)`;
    g.lineWidth = 0.6 + r() ** 3 * 5;
    g.beginPath();
    for (let k = 0; k <= 8; k++) {
      const v = y + k * len / 8;
      g.lineTo(x + 4 * Math.sin(v / 22 + x / 24) + r() * 2.5, v);
    }
    g.stroke();
  }
  for (let i = 0; i < 4800; i++) {
    g.fillStyle = i % 3 ? 'rgba(32,25,17,.32)' : 'rgba(201,185,164,.3)';
    g.fillRect(256 + r() * 254, r() * 512, 0.5 + r() * 1.5, 1 + r() * 6);
  }
}

function tree(h, r) {
  const positions = [], normals = [], uv = [], index = [];
  function vertex(p, n, u, v) {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uv.push(u, v);
  }

  // Sweep a tapering limb through its bends, carrying the grain along its length.
  function limb(path, widths, sides) {
    const across = new V3(0, 0, 1);
    for (let i = 0; i < path.length; i++) {
      const dir = new V3().subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
      const axis = new V3().crossVectors(dir, across).normalize();
      across.crossVectors(axis, dir).normalize();
      for (let j = 0; j <= sides; j++) {
        const a = turn * j / sides;
        const normal = axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, -Math.sin(a));
        const p = path[i].clone().addScaledVector(normal, widths[i] * (1 + 0.07 * Math.sin(a * 3 + i)));
        const k = positions.length / 3;
        vertex(p, normal, 0.52 + 0.46 * j / sides, 0.03 + 0.94 * i / (path.length - 1));
        if (j < sides && i + 1 < path.length) {
          const next = k + sides + 1;
          index.push(k, k + 1, next, next, k + 1, next + 1);
        }
      }
    }
  }

  // Each spray is a shallow volume. Its irregular rim is shared by both faces,
  // with only the outermost needles cut out by the texture.
  function spray(center, size, bright, small = false) {
    const n = 7, first = positions.length / 3, v = bright ? 0.75 : 0.25;
    const depth = 0.65 + r() * 0.32, height = 0.38 + r() * 0.19, yaw = r() - 0.5;
    size *= 1.15;
    vertex(center.clone().add(new V3(0, size * height, 0)), new V3(0, 1, 0), 0.25, v);
    vertex(center.clone().add(new V3(0, -size * 0.31, 0)), new V3(0, -1, 0), 0.25, v);
    for (let i = 0; i < n; i++) {
      const a = turn * i / n, x = Math.cos(a), z = Math.sin(a);
      const offset = new V3(x * 1.24 - z * yaw, r() * 0.39 - 0.18 + x * 0.16, z * depth);
      offset.multiplyScalar(size * (0.8 + 0.4 * r()));
      // Small side shoots only need a single ring of vertices.
      const j = positions.length / 3, k = i === n - 1 ? first + 2 : j + (small ? 1 : 2);
      if (!small) {
        const shoulder = center.clone().addScaledVector(offset, 0.62);
        shoulder.y += size * height * (0.5 + r() * 0.44);
        vertex(shoulder, new V3(x, 1.3, z).normalize(), 0.25 + x * 0.135, v + z * 0.135);
        index.push(j, k, j + 1, j + 1, k, k + 1);
      }
      vertex(center.clone().add(offset), new V3(x, 0.1, z).normalize(), 0.25 + x * 0.247, v + z * 0.247);
      index.push(first, k, j, first + 1, small ? j : j + 1, small ? k : k + 1);
    }
  }

  // Keep the lower trunk centred in cover. Above head height it forks eastward
  // with the prevailing wind through the Golden Gate.
  const lean = 0.85 + r() * 1.45, spread = 0.85 + r() * 0.35, bend = r() - 0.5;
  const fork = new V3(0.1, h * 0.78, 0.18 * bend);
  const leader = new V3(lean * 0.48, h + 0.35, bend);
  const top = new V3(lean, h + 2.1 + r() * 1.15, bend * 0.55);
  limb([new V3(0, -0.1, 0), new V3(-0.04, 0.48, 0), new V3(0.03, 1.64, -0.05),
    fork, leader, new V3(lean * 0.63, top.y - 1, bend * 1.4), top],
    [0.53, 0.37, 0.32, 0.3, 0.21, 0.14, 0.06], 8);
  for (let i = 0; i < 4; i++) {
    const a = i * turn / 4 + r() * 0.4, root = new V3(Math.cos(a), 0, Math.sin(a));
    limb([new V3(0, 0.58, 0), root.clone().multiplyScalar(0.47).setY(0.12), root.setY(-0.08)], [0.2, 0.16, 0.03], 3);
  }
  spray(top, 1.5 * spread, true);
  const phase = r() * turn;
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + phase, tier = i / 7, reach = spread * (2.4 + r() - tier * 1.6);
    const start = fork.clone().lerp(leader, tier);
    const tip = new V3(lean + Math.cos(a) * reach, h + 0.32 + tier * (top.y - h) + 0.54 * r(),
      Math.sin(a) * reach * 0.85);
    const elbow = start.clone().lerp(tip, 0.5);
    elbow.y -= 0.46;
    elbow.z += r() * 0.7 - 0.35;
    const split = elbow.clone().lerp(tip, 0.53);
    const side = tip.clone().add(new V3(Math.sin(a), r() * 0.84 - 0.6, -Math.cos(a)));
    limb([start, elbow, tip], [0.17 - tier * 0.06, 0.11, 0.035], 4);
    limb([split, side], [0.07, 0.025], 3);
    spray(tip, spread * (1.25 + r() * 0.52), i >= 3);
    spray(side, spread * (0.78 + r() * 0.36), i >= 5, true);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

let material;
export function cypress(trees) {
  material ??= new THREE.MeshStandardMaterial({
    map: canvasTex(512, atlas), roughness: 1, alphaTest: 0.4, alphaToCoverage: true, userData: { set: 'logs' },
  });
  for (const [x, z] of trees) {
    const h = 4 + Math.cos(x), r = dice((x + 100) * 719 + (z + 100) * 997);
    addBox(x, z, 0.7, 0.7, h, 0, material).visible = false;
    put(tree(h, r), material, x, 0, z).rotation.y = r() * 1.4 - 0.7;
  }
}
