import * as THREE from 'three';
import { addBox, boxGeo, canvasTex, pad, perimeter, slab, stairs, wall } from '../kit.js';
import { as, deco, dress, floor, glass, lampOn, put } from '../dress.js';
import { plain, surface } from '../surfaces.js';

const sides = [-1, 1], quarter = Math.PI / 2;

// One cutout texture for the painted names, stencils and warning stripes.
let paint;
function mark(row, x, y, z, w, h, yaw = 0, segments = 1) {
  if (!paint) paint = plain('dd_paint', {
    alphaTest: 0.48,
    map: canvasTex(1024, g => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff5d9';
      g.font = '900 145px sans-serif';
      ['07', 'K E S T R E L', 'SAN FRANCISCO', 'DOCK   04', '350 T', '01', '02'].forEach((text, i) => {
        g.fillText(text, 512, i * 128 + 72, 960);
        g.clearRect(0, i * 128 + 67, 1024, 4);
      });
      g.fillStyle = '#28292b';
      g.fillRect(0, 896, 1024, 128);
      g.fillStyle = '#ffb62d';
      for (let x = -128; x < 1024; x += 128) {
        g.beginPath(); g.moveTo(x, 1024); g.lineTo(x + 64, 1024);
        g.lineTo(x + 192, 896); g.lineTo(x + 128, 896); g.fill();
      }
      let seed = 314;
      const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (let k = 0; k < 5200; k++) g.clearRect(1024 * rnd(), 1024 * rnd(), 1 + rnd() * 8, 1 + rnd() * 3);
    }),
  });
  const geom = new THREE.PlaneGeometry(w, h, segments), uv = geom.attributes.uv;
  const span = [0.26, 1, 1, 0.89, 0.55, 0.26, 0.26, 1][row];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * span, 1 - (row + 0.02 + 0.96 * (1 - uv.getY(i))) / 8);
  const m = put(geom, paint, x, y, z);
  m.rotation.y = yaw;
  m.castShadow = false;
  return geom;
}

function beam(a, b, t, mat) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b);
  const m = put(boxGeo, mat, 0, 0, 0, t, t, p.distanceTo(q) + t * 0.25);
  m.position.lerpVectors(p, q, 0.5);
  m.lookAt(q);
}

// Hunters Point, San Francisco Bay. The old freighter faces the flood gates (+z).
// A pair of gangways over the service roads meet at the open cargo hatch.
export default function drydock() {
  const steel = (name, tint, lift = 1) => surface('dd_' + name, 'steel', { tile: 2.8, tint, lift, rough: 0.82, rust: 0.38, dirt: 0.6 });
  const hull = steel('hull', 0x15878a), red = steel('primer', 0xc44728), orange = steel('crane', 0xff7628, 1.45);
  const white = steel('white', 0xfff8de, 1.2), frame = steel('frame', 0x394855), deck = steel('deck', 0x83948e);
  const yellow = plain('dd_yellow', { color: 0xeaa22b }), pane = glass();
  const concrete = surface('dd_concrete', 'concrete', { tile: 4, tint: 0xefe8de, dirt: 0.95, lift: 1.4 });
  const ribs = tint => surface('dd_sheet' + tint, 'ribs', { tile: 2.2, tint, rough: 0.82, rust: 0.38, dirt: 0.6 });
  const crate = (x, z, size = 1.8, y = 0) => as(addBox(x, z, size, size, size, y, frame), 'crate');
  const can = (x, z, w, d, mat, y = 0) => as(addBox(x, z, w, d, 2.6, y, mat), 'container', { end: x > 0 ? -1 : 1 });
  const barrel = (x, z, r, h, y, mat) => put(new THREE.CylinderGeometry(r, r, h, 12), mat, x, y + h / 2, z);
  const collider = (...args) => { addBox(...args, frame).visible = false; };
  // Open handrails. The narrow top bar has a physical edge that leaves sight lines through it.
  function rail(x, z, w, d, y, mat = yellow) {
    addBox(x, z, w || 0.09, d || 0.09, 0.09, y + 0.91, mat);
    deco(x, z, w || 0.05, d || 0.05, 0.05, y + 0.46, mat);
    const n = Math.ceil((w + d) / 2);
    for (let i = 0; i <= n; i++) deco(x + w * (i / n - 0.5), z + d * (i / n - 0.5), 0.075, 0.075, 0.94, y, mat);
  }

  floor(66, 66, 0, surface('dd_base', 'cfloor', { tile: 4.2, tint: 0xe4e7ec, lift: 1.35 }));
  perimeter(concrete, 8);
  for (const s of sides) {
    // Drain channels, trolley tracks, painted traffic lanes and fender posts.
    for (const offset of [8, 12.5]) {
      floor(0.32, 64, 0.008, frame, s * offset);
      floor(0.09, 64, 0.015, deck, s * offset);
    }
    for (let z = -30; z < 32; z += 4) floor(0.15, 2.4, 0.014, yellow, s * 13.3, z);
    for (let i = -4; i <= 4; i++) {
      const z = i * 7;
      deco(s * 31.88, z, 0.26, 0.7, 8.3, 0, concrete);
      deco(s * 31.76, z, 0.13, 0.74, 1.4, 4.8, orange);
      if (Math.abs(i) > 2 || s < 0) deco(z, s * 31.88, 0.7, 0.26, 8.3, 0, concrete);
    }
    for (const y of [5.4, 6]) beam([31.6 * s, y, -32], [31.6 * s, y, 32], 0.25, frame);
    deco(s * 32.5, 0, 1.3, 65, 0.28, 7.94, frame);
    deco(0, s * 32.5, 65, 1.3, 0.28, 7.94, frame);
  }

  // Twin caisson gates, with diagonal steel bracing and hoist towers.
  const gate = ribs(0x287677);
  for (const s of sides) {
    const x = 8 * s;
    addBox(x, 31.75, 15.95, 0.5, 8.2, 0, gate);
    for (const y of [0.35, 4, 7.65]) deco(x, 31.35, 16, 0.35, 0.34, y, frame);
    for (const u of [0.24, 8, 15.76]) deco(u * s, 31.33, 0.42, 0.45, 8.3, 0, frame);
    for (const u of [0, 8]) for (const y of [0.5, 7.8]) beam([s * u, y, 31.33], [s * (u + 8), 4.2, 31.33], 0.24, frame);
    addBox(s * 17.5, 31, 3, 2, 10, 0, concrete);
    deco(s * 17.5, 31, 3.5, 2.5, 0.42, 9.85, orange);
    mark(7, s * 17.5, 4.5, 29.96, 3, 0.4, Math.PI);
    for (const y of [1, 2, 3, 5, 6, 7, 8, 9]) deco(s * 17.5, 29.97, y % 2 ? 0.65 : 1.3, 0.03, 0.1, y, white);
    rail(x, 31.65, 16, 0, 8.2);
  }
  deco(0, 31, 11, 0.35, 2.1, 5, orange);
  mark(3, 0, 6.05, 30.78, 9, 1.6, Math.PI);

  // Kestrel on keel blocks. Sections of plating have been removed down to the ribs.
  const top = 5.4;
  slab(-5.5, 5.5, -17, 11, top, deck, [-2.65, 2.65, -3.3, 3.3]);
  wall('x', -5.5, 5.5, -16.8, 0, 5.1, hull, [[0, 3.6, 0, 3.5]]);
  mark(1, 0, 4.36, -17.05, 6.5, 0.82, Math.PI);
  for (const s of sides) {
    for (const [a, b] of [[-17, -14], [-9.5, -3.5], [3.5, 11]]) {
      const z = (a + b) / 2, d = b - a;
      for (const k of [-0.32, 0.32]) addBox(s * 4.75, z + k * d, 1.5, 1, 0.54, 0, frame);
      addBox(s * 5, z, 1, d, 1.55, 0.54, red);
      addBox(s * 5, z, 1, d, 3.01, 2.09, hull);
      deco(s * 5.51, z, 0.06, d, 0.15, 2.09, white);
      for (const zz of [a + 0.12, b - 0.12]) deco(s * 4.96, zz, 1.12, 0.21, 4.6, 0.54, frame);
    }
    for (const z of [-11.75, 0]) {
      const d = z ? 4.5 : 7;
      addBox(s * 5.13, z, 0.74, d, 0.7, 4.4, frame);
      mark(7, s * 5.54, 4.78, z, d, 0.4, s * quarter);
      for (const k of [-1, 1]) beam([s * 5.1, 4.48, z + k * (d / 2 - 1.2)], [s * 5.1, 3.2, z + k * d / 2], 0.2, red);
    }
    deco(s * 5.5, -3, 0.15, 28, 0.26, 5.11, white);
    for (let i = 0; i < 9; i++) deco(s * 5.54, 10.3, 0.035, i % 2 ? 0.26 : 0.57, 0.06, 0.8 + i * 0.4, white);
    for (const z of [-16, -14.95, -8.5, -7, -5.5, -4.2]) {
      const ring = barrel(s * 5.53, z, 0.32, 0.11, 4.15, white);
      ring.rotation.z = quarter;
      const port = barrel(s * 5.6, z, 0.24, 0.06, 4.17, pane);
      port.rotation.z = quarter;
    }
    rail(s * 5.35, -12.7, 0, 8.2, top, white);
    rail(s * 5.35, 0, 0, 7.8, top, white);
    rail(s * 5.35, 9.55, 0, 2.9, top, white);
    addBox(s * 2.7, 0, 0.18, 6.6, 0.48, top, red);
    addBox(s * 4.78, 1.65 * s, 1.16, 1.4, 1, top, hull);
    addBox(s * 2.3, -6.9, 3, 1.1, 3.65, 0, frame);
    addBox(s * 3.6, 5.4, 1.8, 3.8, 2.35, 0, red);
    crate(s * 2.5, -14.1, 1.6);
    for (const z of [-12, -5.4, 6]) {
      deco(s * 2.4, z, 3.4, 0.45, 0.12, 4.93, frame);
      deco(s * 2.4, z, 3, 0.29, 0.09, 4.86, lampOn);
    }
  }
  // A flared bow. The lower strakes draw in to the keel, the upper lip overhangs it.
  const prow = (t, y) => {
    const rake = Math.min(1, y / top);
    return [5.5 * (1 - Math.pow(t, 1.9) * 0.98) * (1 - (1 - rake) * Math.sin(t * Math.PI) * 0.38), 11 + t * (8.2 + rake * 3.2)];
  };
  for (const [lo, hi, mat] of [[0.54, 2.09, red], [2.09, 2.24, white], [2.24, 5.11, hull], [5.11, top, white]]) {
    const g = new THREE.BoxGeometry(2, 1, 1, 1, 1, 16), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) > 0 ? hi : lo, [w, z] = prow(p.getZ(i) + 0.5, y);
      p.setXYZ(i, p.getX(i) * w, y, z);
    }
    g.computeVertexNormals();
    put(g, mat, 0, 0, 0);
  }
  for (const [lo, hi] of [[0, 2.09], [2.09, 3.65], [3.65, top]]) {
    const depth = (prow(1, hi)[1] - 11) / 10;
    for (let i = 0; i < 10; i++) collider(0, 11 + depth * (i + 0.5), 2 * prow((i + 0.5) / 10, hi)[0], depth, hi - lo, lo);
  }
  for (const s of sides) {
    // Wrap the hull number around the steel, matching the rake of the prow.
    const number = mark(0, 0, 0, 0, 0.375, 2.24, 0, 6);
    const p = number.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = 0.3125 - s * p.getX(i), y = 3.68 + p.getY(i);
      const [x, z] = prow(t, y);
      p.setXYZ(i, s * (x + 0.035), y, z);
    }
    number.computeVertexNormals();
    const [hx, hz] = prow(0.747, 4.06);
    const normal = new THREE.Vector3(0.75 * s, -0.35, 0.63).normalize();
    for (const [r, height, mat] of [[0.53, 0.32, frame], [0.4, 0.33, deck], [0.34, 0.34, pane]]) {
      const hawse = barrel(hx * s, hz, r, height, 4.06 - height / 2, mat);
      hawse.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    }
    beam([s * hx, 4.08, hz], [s * (hx + 0.13), 3.05, hz], 0.18, frame);
    for (const k of sides) {
      const corner = [s * (hx + 0.13 + k * 0.43), 3.16, hz - k * 0.49];
      beam([s * (hx + 0.13), 3.05, hz], corner, 0.19, frame);
      beam(corner, [corner[0], 3.49, corner[2]], 0.22, frame);
    }
    for (let i = 0; i < 8; i++) {
      const [x, z] = prow(i / 8, top), [u, v] = prow((i + 1) / 8, top);
      for (const y of [5.85, 6.36]) beam([s * x, y, z], [s * u, y, v], 0.075, white);
      deco(s * x, z, 0.075, 0.075, 1, top, white);
    }
    for (const z of [12, 15.4, 18.5]) deco(s * 1.4, z, 1.35, 1, 0.56, 0, frame);
  }
  deco(0, 22.4, 0.1, 0.1, 1, top, white);
  addBox(0, 14, 4.4, 2, 1.15, top, hull);
  for (const x of [-1.35, 1.35]) barrel(x, 14, 0.53, 0.13, 6.55, frame);
  for (const x of [-0.6, 0.6]) beam([x, 5.46, 14.8], [x, 5.46, 19.7], 0.16, frame);

  // Wheelhouse, funnel, radar mast and navigation lights.
  for (const s of sides) {
    wall('x', -3.35, 3.35, -11 + s * 2.4, top, 3, white, s === 1 ? [[0, 5.4, 1, 2.42]] : [[0, 2.25, 0, 2.4]]);
    wall('z', -13.2, -8.8, 3.15 * s, top, 3, white, [[-11, 2.4, 0, 2.4]]);
    deco(s * 1.05, -8.58, 0.08, 0.22, 1.44, 6.4, frame);
    deco(s * 3.32, -11, 0.12, 2.8, 0.15, 7.87, orange);
    deco(s * 3.7, -8.4, 0.22, 0.22, 0.28, 8.74, lampOn);
    beam([0, 11.9, -10.8], [s * 3.7, 8.8, -12.7], 0.035, frame);
  }
  slab(-3.9, 3.9, -13.9, -7.9, 8.75, orange);
  deco(0, -8.4, 6.55, 0.04, 0.85, 5.45, hull);
  mark(2, 0, 5.87, -8.35, 5.1, 0.48);
  addBox(0, -9.45, 4.5, 1, 0.9, top, frame);
  addBox(-2.45, -15.22, 2.4, 2.4, 5.9, top, frame).visible = false;
  for (const [y, h, mat] of [[5.4, 4.1, orange], [9.5, 0.65, white], [10.15, 1.15, frame]]) barrel(-2.45, -15.22, 1.25, h, y, mat);
  barrel(0, -10.8, 0.15, 5.5, 8.75, frame);
  for (const [y, w] of [[10.2, 4.6], [11.9, 3.5], [13.2, 1.9]]) deco(0, -10.8, w, 0.15, 0.14, y, white);
  barrel(0, -10.8, 0.19, 0.34, 14.25, lampOn);

  const spawns = [[0, 0], [0, -21], [0, 26]];
  for (const s of sides) {
    const color = s < 0 ? orange : hull;
    // Two service galleries. Each has a sheltered pump room and a through route beneath.
    addBox(s * 18.5, 0, 7, 28, 0.35, 3.05, concrete);
    for (const z of [-13.4, -4.65, 4.65, 13.4]) {
      for (const x of [15.55, 21.45]) addBox(s * x, z, 0.7, 0.7, 3.05, 0, frame);
      deco(s * 18.5, z, 7, 0.68, 0.3, 2.78, frame);
    }
    wall('x', s * 18.5 - 3.5, s * 18.5 + 3.5, 5, 0, 3.05, color, [[s * 18.5, 2.7, 0, 2.58]]);
    wall('x', s * 18.5 - 3.5, s * 18.5 + 3.5, 13.4, 0, 3.05, color, [[s * 18.5, 2.7, 0, 2.58]]);
    wall('z', 5, 13.4, s * 15.2, 0, 3.05, color, [[10.5, 2.5, 0, 2.5]]);
    wall('z', 5, 13.4, s * 21.8, 0, 3.05, color, [[7.7, 2.5, 0, 2.5]]);
    mark(s < 0 ? 5 : 6, s * 14.93, 1.57, 7.3, 3.25, 2.12, -s * quarter);
    deco(s * 18.5, 9, 0.55, 7, 0.09, 2.92, lampOn);
    for (const k of sides) {
      stairs(s * 18.5, k * 19.6, 0, -k, 7, 0, concrete, 3.4 / 7, 0.8, 2.8);
      for (const x of [17.1, 19.9]) beam([x * s, 0.46, k * 19.6], [x * s, 3.55, k * 14], 0.14, yellow);
    }
    rail(s * 21.9, 0, 0, 28, 3.4);
    rail(s * 15.1, 1.5, 0, 11, 3.4);
    rail(s * 15.1, -10.9, 0, 6.2, 3.4);
    can(s * 20.38, 9.1, 2.5, 5.5, gate, 3.4);
    crate(s * 20.3, -8.7, 1.8, 3.4);
    // A level run, then four treads up to the aft deck. Long stairs land forward.
    addBox(s * 11.85, -5.9, 6.3, 3.6, 0.28, 3.12, frame);
    stairs(s * 8.7, -5.9, -s, 0, 4, 3.4, deck, 0.5, 0.8, 3.6);
    stairs(s * 13.2, 6, -s, 0, 11, 0, deck, top / 11, 0.7, 3.35);
    for (const k of sides) {
      rail(s * 11.85, -5.9 + k * 1.75, 6.3, 0, 3.4);
      beam([s * 8.78, 3.2, -5.9 + k * 1.61], [s * 5.5, 3.2, -5.9 + k * 1.61], 0.27, frame);
      beam([s * 8.78, 3.86, -5.9 + k * 1.74], [s * 5.5, 5.55, -5.9 + k * 1.74], 0.14, yellow);
      beam([s * 8.78, 3.06, -5.9 + k * 1.61], [s * 5.5, 2.16, -5.9 + k * 1.61], 0.19, frame);
      beam([s * 13.2, 0.44, 6 + k * 1.65], [s * 5.5, 5.55, 6 + k * 1.65], 0.14, yellow);
    }
    // Facing launch plates give a fast approach to the stern and a route behind the bridge.
    pad(7.8 * s, -19.8, 4.36 * s, -15.3, top, 0, 2);
    can(s * 10.2, -12.1, 2.6, 6, ribs(0xb14a30));
    crate(s * 8.1, -11);
    crate(s * 11.1, -1.9, 2.1);
    crate(s * 7.3, 11.4, 2.25);
    can(s * 11.1, 17, 2.5, 6.2, gate);
    can(s * 9, 26.7, 6, 2.6, ribs(0xc76126));
    can(s * 12.5, -24, 6, 2.6, gate);
    crate(s * 7.8, -25.1, 2.3);
    crate(s * 4, 24.2, 1.3);
    can(s * 24.8, 21.5, 6.5, 2.5, ribs(0xb14a30));
    can(s * 26.6, -17.1, 6.5, 2.5, gate);
    can(s * 26.6, -17.1, 6.5, 2.5, ribs(0xc76126), 2.6);
    can(s * 26.8, -5.2, 2.5, 6.5, ribs(0xc76126));
    crate(s * 25.2, -24.6, 2.1);
    crate(s * 29.6, 15.6, 2.4);
    for (const z of [-27.8, 27.8]) as(addBox(s * 20, z, 4, 4, 3.75, 0, white), 'drum', { seg: 12 });
    for (const [x, z] of [[18, 0], [28.5, 0], [28.5, 25.6], [16.5, 23], [5, 29.5], [28.8, -28.7], [18.2, -24], [5.3, -27.7], [23.9, -10.8], [13, 12.5]]) spawns.push([x * s, z]);
  }
  can(0, -26.5, 6, 2.6, ribs(0xb14a30));
  crate(-4, -25.9, 1.55);
  for (const z of [4, 10.5]) as(addBox(26.8, z, 4, 4, 5.2, 0, white), 'drum', { seg: 12 });

  // The old hammerhead crane. A portal under the western carriage stays walkable.
  for (const x of [-29, -24]) for (const z of [4, 10]) {
    addBox(x, z, 1.4, 1.4, 7.6, 0, orange);
    addBox(x, z, 1.65, 1.65, 1.1, 0, frame);
    beam([x, 7.6, z], [x, 17.8, z], 0.55, orange);
  }
  addBox(-26.5, 7, 7, 8, 0.65, 7.4, frame);
  for (const x of [-29, -24]) for (let i = 0; i < 3; i++) {
    const z = i % 2 ? 10 : 4;
    beam([x, 8 + i * 3.2, z], [x, 11.2 + i * 3.2, 14 - z], 0.38, orange);
  }
  for (const z of [4, 10]) {
    for (let i = 0; i < 3; i++) {
      const x = i % 2 ? -24 : -29;
      beam([x, 8 + i * 3.2, z], [-53 - x, 11.2 + i * 3.2, z], 0.38, orange);
    }
  }
  deco(-26.5, 7, 9, 8.5, 0.9, 17.4, frame);
  deco(-36, 7, 6, 6, 3.9, 17.1, orange);
  for (const z of [4.6, 9.4]) {
    for (const y of [18.1, 21.7]) beam([-40, y, z], [4, y, z], 0.56, orange);
    for (let i = 0; i < 11; i++) {
      const x = -40 + 4 * i, y = i % 2 ? 18.1 : 21.7;
      beam([x, y, z], [x + 4, 39.8 - y, z], 0.31, orange);
      beam([x + 4, 18.1, z], [x + 4, 21.7, z], 0.17, orange);
    }
  }
  for (let x = -40; x <= 4; x += 4) beam([x, 18.1, 4.6], [x, 18.1, 9.4], 0.29, frame);
  deco(-8, 9.6, 6.8, 0.3, 2.4, 18.6, orange);
  mark(4, -8, 19.8, 9.8, 5.7, 1.85);
  deco(-21.9, 8.7, 3.6, 3.6, 3.2, 14.4, white);
  deco(-21.9, 8.7, 3.65, 3.65, 1.5, 15.55, pane);
  deco(-21.9, 8.7, 4.1, 4.1, 0.2, 17.05, orange);
  deco(1, 7, 3.8, 5.4, 0.82, 17.4, frame);
  for (const s of sides) beam([1 + s, 17.4, 7], [1 + s * 0.55, 12.5, 7], 0.065, frame);
  deco(1, 7, 2.2, 1.1, 1.3, 11.65, orange);
  mark(7, 1, 12.3, 7.59, 2.1, 0.6);
  beam([1, 11.8, 7], [1, 10.75, 7], 0.28, frame);
  put(new THREE.TorusGeometry(0.68, 0.17, 6, 16, Math.PI * 1.63), frame, 1.26, 10.33, 7).rotation.z = 1.9;

  // Keep the surrounding quay and the water visible from a high jump or a BR drop.
  floor(340, 150, 6.3, plain('dd_water', { color: 0x416a72, roughness: 0.35 }), 0, 108);
  floor(340, 140, 7.8, concrete, 0, -103);
  for (const s of sides) floor(137, 66, 7.8, concrete, s * 101.5, 0);

  // The steel suspension spans in the haze beyond the gate.
  const distant = plain('dd_span', { color: 0x49545c });
  deco(0, 106, 264, 4, 1.4, 14, distant);
  for (const s of sides) {
    const x = s * 44;
    deco(x, 106, 5, 9, 5, 6, distant);
    for (const z of [103, 109]) deco(x, z, 1.4, 1.4, 25, 10, distant);
    for (let y = 15; y < 35; y += 6) {
      deco(x, 106, 1.3, 6, 0.9, y, distant);
      if (y < 32) for (const k of sides) beam([x, y, 106 + 3 * k], [x, y + 6, 106 - 3 * k], 0.4, distant);
    }
    for (const k of sides) {
      const cable = i => [x + k * i * 5.5, 17 + 17 * (1 - i / 8) ** 2, 103];
      for (let i = 1; i <= 8; i++) {
        beam(cable(i - 1), cable(i), 0.27, distant);
        beam(cable(i), [x + k * i * 5.5, 15, 103], 0.12, distant);
      }
    }
  }

  // Repair sheds and vents above the coping.
  for (const x of [-28, -10, 11, 30]) {
    const h = 11 + Math.abs(x) % 5;
    deco(x, -42, 17, 14, h, 0, ribs(0x87969d));
    for (let i = -6; i <= 6; i += 3) deco(x + i, -34.94, 2.6, 0.12, 2.1, h - 3.6, pane);
    deco(x, -42, 17.6, 14.6, 0.38, h, frame);
    barrel(x + 3, -40, 0.85, 4, h, deck);
  }
  dress();
  return { sky: 0xa1bed1, fog: [38, 160], look: 'drydock', half: 29, spawns };
}
