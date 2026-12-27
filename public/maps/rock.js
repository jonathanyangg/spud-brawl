import * as THREE from 'three';
import { addBox as box, canvasTex, lambert, perimeter, slab, stairs, wall, win } from '../kit.js';
import { as, cable, deco, dress, floor, frameWood, glass, iron, lampOn, lampPost, put, tag, wallLamp } from '../dress.js';
import { crownGeo, leaves, plain, surface } from '../surfaces.js';

// Keep the horizon inside the camera's 300 m clip distance, even from the opposite corner.
// A low, folded strip of headland rises at the bridge approaches and dips across the bay.
function headlands() {
  const count = 112, terrain = new THREE.PlaneGeometry(1, 1, count, 3);
  const vertices = terrain.attributes.position;
  for (let i = 0; i <= count; i++) {
    const a = 2 * Math.PI * i / count, x = Math.cos(a), z = Math.sin(a);
    const rise = 14 + 7 * Math.sin(a * 5) + 5 * Math.cos(a * 12) + 2 * Math.cos(a * 28);
    const anchorage = x < -0.5 && Math.abs(z) > 0.56;
    const coast = x < -0.78 ? 167 : 141 + 8 * Math.sin(a * 8);
    const ridge = anchorage ? 13 + rise * 0.4 : rise;
    const profile = [[coast, -6], [coast + 10, ridge * 0.6], [coast + 18, ridge], [193, -5]];
    profile.forEach(([radius, y], j) => vertices.setXYZ(i + (count + 1) * j, radius * x, y, radius * z));
  }
  terrain.computeVertexNormals();
  const hills = put(terrain, plain('rock_hills', { color: 0x827868, side: THREE.DoubleSide, flatShading: true }), 0, 0, 0);
  hills.castShadow = hills.receiveShadow = false;
}

// An original, compact interpretation of the federal prison island. West faces the Golden Gate.
// Keep all collision geometry and chest order deterministic across clients.
export default function rock() {
  const tex = (id, set, tile, tint, opts) => surface('rock_' + id, set, { tile, tint, ...opts });
  const stone = tex('stone', 'concrete', 3.5, 0xd6d1c3, { dirt: 0.8 });
  const cliff = tex('bluff', 'rock', 5, 0xc2b8a1, { bump: 1.4 });
  const wallM = tag(tex('lime', 'plaster', 3.2, 0xfde6c5, { dirt: 0.9 }), 'wall', { frame: stone, sill: stone });
  const brick = tex('brick', 'brick', 2.4, 0xd6b299, { dirt: 0.6 });
  const red = tex('oxide', 'steel', 2, 0xc45230, { rust: 0.4 });
  const green = tex('teal', 'steel', 2.2, 0x508886, { rust: 0.35 });
  const tin = tex('tin', 'sheet', 2, 0xc4c9c2, { rust: 0.6 });
  const paint = plain('rock_paint', { color: 0xffeed4 });
  const dark = iron();
  const chest = (x, z, y = 0) => chests.push([x, z, y]);
  const chests = [];
  const door = (c, w = 3) => [c, w, 0, 2.9];
  const crate = (x, z, y = 0, s = 1.8) => as(box(x, z, s, s, s, y, frameWood()), 'crate');
  const flight = (x, z, dx, dz, y = 0, w = 3) => stairs(x, z, dx, dz, 8, y, stone, 0.5, 0.75, w);
  function outcrop(x, z, w, d, h) {
    box(x, z, w, d, h, 0, cliff).visible = false;
    // Round the corners without smoothing out the fractured faces. Keep the crown flat enough to land on.
    const geo = new THREE.IcosahedronGeometry(1, 1), p = geo.attributes.position;
    const round = n => Math.sign(n) * Math.abs(n) ** 0.48;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      const ridge = 1 + 0.08 * Math.sin(a * 13 + b * 6 + c * 4 + x);
      p.setXYZ(i, round(a) * ridge, Math.min(1, round(b) * 1.16), round(c) * ridge);
    }
    geo.computeVertexNormals();
    put(geo, cliff, x, h * 0.3, z, w * 0.53, h * 0.7, d * 0.53);
  }
  const cylinder = (x, z, y, h, bottom, top, mat) =>
    put(new THREE.CylinderGeometry(top, bottom, h, 16), mat, x, y + h / 2, z);
  function sign(text, x, y, z, w, angle = 0) {
    const mat = lambert('rock_sign_' + text, () => ({ map: canvasTex(256, g => {
      g.fillStyle = '#143d42'; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#ffeec8'; g.lineWidth = 5; g.strokeRect(5, 14, 246, 228);
      g.fillStyle = '#ffeec8'; g.font = 'bold 140px sans-serif'; g.textAlign = 'center';
      g.fillText(text, 128, 177, 222);
    }) }));
    put(new THREE.PlaneGeometry(w, w / 5), mat, x, y, z).rotation.y = angle;
  }

  // A low seawall keeps the bay visible at eye level. The uneven rocks underneath are scenery.
  perimeter(stone, 0.78, 74);
  floor(150, 150, 0, tex('grass', 'grass', 3.8, 0xb3b88b));
  floor(400, 400, -4, plain('rock_ocean', { color: 0x286175, roughness: 0.18, metalness: 0.12 }));
  headlands();
  const path = tex('path', 'path', 3.5, 0xe8d9c0);
  for (const s of [-1, 1]) {
    floor(7, 126, 0.012, path, 26 * s, 0);
    floor(131, 7, 0.018, path, 0, s * 32);
    for (let i = -70; i <= 70; i += 10) {
      const depth = 8 + 4 * Math.sin(0.33 * i + s);
      for (const side of [true, false]) {
        const x = side ? 75 * s : i, z = side ? i : 75 * s;
        as(deco(x, z, side ? depth : 12, side ? 12 : depth, 5.3 + 0.6 * Math.cos(i), -6, cliff),
          'crag', { amp: 0.24, cell: 3 });
      }
    }
  }
  // Two suspension towers, a truss deck and catenary silhouette across the western horizon.
  const bridge = plain('rock_bridge', { color: 0xb34226 });
  deco(-138, 0, 10, 240, 2, 8, bridge).castShadow = false;
  for (const s of [-1, 1]) {
    deco(-138, 62 * s, 15, 8, 8, -5, stone);
    deco(-138, 115 * s, 14, 12, 16, -5, stone);
    for (const y of [6, 18, 28, 37]) deco(-138, 62 * s, 11, 2, 1.8, y, bridge);
    for (const x of [-143, -133]) {
      deco(x, 62 * s, 2.3, 3, 39, 3, bridge);
      cable(new THREE.Vector3(x, 40, 62 * s), new THREE.Vector3(x, 10, 112 * s), 5, bridge, 0.38);
    }
  }
  for (const x of [-143, -133]) {
    cable(new THREE.Vector3(x, 40, -62), new THREE.Vector3(x, 40, 62), 26, bridge, 0.42, 24);
    for (let z = -56; z <= 56; z += 7) deco(x, z, 0.15, 0.15, 4 + 26 * (z / 62) ** 2, 10, bridge);
  }

  // Cellhouse mesa. Two cross tunnels stay at sea level so a late circle never forces
  // a climb. Four independent stairs reach the watch walk around the cellhouse.
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) box(10.75 * s, 14.75 * t, 16.5, 24.5, 3.7, 0, stone);
    flight(25 * s, 12 * s, -s, 0, 0, 4);
    flight(-7 * s, 33 * s, 0, -s, 0, 4);
    for (const k of [7, 17]) {
      deco(0, k * s, 1.9, 0.28, 0.08, 3.61, lampOn);
      deco(0, k * s, 0.16, 4, 0.02, 0.01, paint);
    }
    deco(11 * s, 0, 0.28, 1.9, 0.08, 3.61, lampOn);
    crate(7 * s, -1.4 * s, 0, 1.5);
    crate(1.4 * s, 14 * s, 0, 1.5);
    chest(15 * s, 1.3 * s);
    chest(-1.3 * s, 21 * s);
  }
  slab(-19, 19, -27, 27, 4, stone);
  for (const s of [-1, 1]) {
    // Cast concrete lintels and courses around the tunnel mouths.
    deco(19 * s, 0, 0.42, 54.4, 0.44, 3.55, stone);
    deco(0, 27 * s, 38.4, 0.42, 0.44, 3.55, stone);
    for (const t of [-1, 1]) {
      deco(19 * s, t * 2.82, 0.36, 0.64, 3.6, 0, dark);
      deco(t * 2.82, 27 * s, 0.64, 0.36, 3.6, 0, dark);
      deco(19 * s, t * 26.6, 0.36, 0.8, 3.6, 0, stone);
      deco(t * 18.6, 27 * s, 0.8, 0.36, 3.6, 0, stone);
    }
    for (const y of [4, 8]) {
      wall('x', -11, 11, 20 * s, y, 4, wallM, [win(-7), y === 4 ? door(0, 4) : win(0), win(7)]);
      wall('z', -19.8, 19.8, 11 * s, y, 4, wallM,
        [win(-16), win(-10), win(-5), y === 4 ? door(0) : win(0), win(5), win(10), win(16)]);
      // Thin iron mullions, with the lower center bays left open for the doors.
      for (const offset of [-0.45, 0, 0.45]) {
        for (const z of [-16, -10, -5, 0, 5, 10, 16]) {
          if (z || y === 8) deco(11.1 * s, z + offset, 0.055, 0.055, 1.32, y + 1, dark);
        }
        for (const x of [-7, 0, 7]) {
          if (x || y === 8) deco(x + offset, 20.1 * s, 0.055, 0.055, 1.32, y + 1, dark);
        }
      }
    }
    // The entrance canopy, painted pilasters and cornice identify the long cell block from the air.
    for (const x of [-10.6, -3.7, 3.7, 10.6]) {
      deco(x, 20.24 * s, 0.94, 0.46, 8.6, 4, wallM);
      deco(x, 20.24 * s, 1.16, 0.6, 0.9, 4, stone);
      deco(x, 20.24 * s, 1.24, 0.6, 0.44, 11.38, stone);
    }
    for (const z of [-19.4, -13, -7.5, -2.5, 2.5, 7.5, 13, 19.4]) {
      deco(11.2 * s, z, 0.36, 0.72, 8.58, 4, wallM);
      deco(11.2 * s, z, 0.48, 0.94, 0.9, 4, stone);
      deco(11.2 * s, z, 0.56, 1.04, 0.44, 11.38, stone);
    }
    deco(11.22 * s, 0, 0.42, 40.5, 0.28, 7.86, stone);
    deco(0, 20.22 * s, 22.8, 0.42, 0.28, 7.86, stone);
    deco(0, 21.25 * s, 7, 2.1, 0.22, 6.94, green);
    deco(0, 20.45 * s, 6.25, 0.26, 1.32, 7.05, stone);
    sign('CELLHOUSE', 0, 7.71, s * 20.61, 6, s > 0 ? 0 : Math.PI);
    deco(0, 20 * s, 22.6, 0.67, 0.19, 12.72, wallM);
    for (const z of [-11.6 * s, 9.25 * s]) {
      deco(11 * s, z, 0.65, z * s < 0 ? 16.8 : 21.5, 0.19, 12.72, wallM);
    }
    wallLamp(2.7, 20.2 * s, 6.5, 0, s);
    deco(0, 20.25 * s, 22.6, 0.5, 0.4, 11.6, stone);
    deco(11.2 * s, 0, 0.5, 40.6, 0.4, 11.6, stone);
    // Side galleries look across a double-height center aisle, with bridge landings at both ends.
    const x = 7 * s, z = 12 * s;
    slab(x - 4, x + 4, -20, 20, 8, stone, [8.6 * s - 1.45, 8.6 * s + 1.45, z - 3.5, z + 3.5]);
    slab(-3, 3, 16 * s - 4, 16 * s + 4, 8, stone);
    flight(8.6 * s, 15 * s, 0, -s, 4, 2.7);
    as(box(3.1 * s, 0, 0.14, 24, 0.92, 8, dark), 'rail');
    for (const k of [-1, 1]) {
      // Recessed steel grilles on solid cell blocks, with open cut-throughs at the midpoint.
      box(5.5 * s, k * 7, 2.6, 9, 7.7, 4, green);
      for (const y of [4, 8]) {
        for (let i = -3; i <= 3; i += 3) {
          const cz = k * 7 + i;
          deco(4.17 * s, cz, 0.1, 2.2, 2.75, y, dark);
          for (let j = -4; j <= 4; j++) deco(4.08 * s, cz + j * 0.23, 0.065, 0.065, 2.7, y, tin);
          deco(4.05 * s, cz, 0.08, 2.2, 0.09, y + 1.2, tin);
        }
      }
    }
    chest(8.5 * s, -13 * s, 4);
    chest(4.5 * s, 15 * s, 8);
    crate(1.6 * s, -8 * s, 4);
    crate(7 * s, -16 * s, 8);
    crate(-17 * s, 17 * s, 4);
    chest(-16 * s, 9 * s, 4);
    // Straight exterior fire escapes meet the roof through breaks in the parapet.
    flight(13 * s, -17 * s, 0, s, 4);
    slab(13 * s - 1.5, 13 * s + 1.5, -10 * s - 1, -10 * s + 1, 8, dark);
    flight(13 * s, -9 * s, 0, s, 8);
    for (const [y, z] of [[4, -17], [8, -9]]) {
      const postX = 14.44 * s;
      for (let i = 1; i <= 8; i++) deco(postX, s * (z + i * 0.75), 0.06, 0.06, 0.96, y + i * 0.5, dark);
      cable(new THREE.Vector3(postX, y + 0.96, z * s), new THREE.Vector3(postX, y + 4.96, (z + 6) * s), 0, dark, 0.09, 1);
      deco(postX, s * (z + 7), 0.09, 2, 0.09, y + 4.91, dark);
    }
    slab(13 * s - 1.6, 13 * s + 1.6, -1.5 * s - 1.5, -1.5 * s + 1.5, 12, dark);
    wall('z', -20, 20, 11 * s, 12, 0.84, stone, [door(-1.5 * s, 3.4)]);
    box(0, 20 * s, 22, 0.35, 0.84, 12, stone);
    box(5 * s, 8 * s, 3.6, 4, 1.7, 12, tin);
    for (let i = 0; i < 5; i++) deco(5 * s, 10.04 * s, 3, 0.08, 0.12, 12.35 + i * 0.24, dark);
    chest(5 * s, 15 * s, 12);
  }
  slab(-11.5, 11.5, -20.5, 20.5, 12, stone, [-2.7, 2.7, -4, 4]);
  for (const z of [-10, 10]) deco(0, z, 0.35, 2.4, 0.12, 11.55, lampOn);

  // Rec yard. A central handball wall breaks long sight lines between the gates.
  floor(32, 42, 0.025, tex('court', 'asphalt', 4, 0x95bcb7), -47, 0);
  for (const s of [-1, 1]) {
    wall('x', -63, -31, s * 21, 0, 3.6, stone, [door(-43 - 7 * s, 4)]);
    wall('z', -21, 21, -47 + s * 16, 0, 3.6, stone, [door(0, 5), door(15 * s)]);
    floor(16, 0.13, 0.04, paint, -45, s * 15);
    floor(0.13, 30, 0.04, paint, -45 + 8 * s, 0);
    floor(6, 0.13, 0.04, paint, -45, s * 9);
    box(-45 + s * 4, s * 4, 5.5, 0.5, 2.4, 0, wallM);
    for (let i = 0; i < 5; i++) box(-56 - i, 9 * s, 1, 12, (i + 1) * 0.44, 0, stone);
    crate(-34, -14 * s);
    chest(-36, -10 * s);
    chest(-60, 17 * s);
  }
  floor(16, 0.12, 0.04, paint, -45, 0);
  put(new THREE.RingGeometry(2.85, 3, 32), paint, -45, 0.05, 0).rotation.x = -Math.PI / 2;
  sign('YARD', -30.7, 3.2, 0, 3.4, Math.PI / 2);
  // Guard post at the west gate.
  slab(-72, -65, -4, 4, 4, stone);
  for (const x of [-71, -66]) for (const z of [-3, 3]) box(x, z, 0.55, 0.55, 3.7, 0, dark);
  flight(-68, 10, 0, -1);
  for (const x of [-71.8, -65.2]) box(x, 0, 0.3, 8, 1, 4, green);
  box(-68.5, -3.8, 7, 0.3, 1, 4, green);
  chest(-68, -2, 4);

  // Industries. A brick machine shop with loading bays, an office mezzanine and a boiler chimney.
  floor(42, 29, 0.025, stone, -13, -52);
  for (const s of [-1, 1]) {
    wall('x', -30, 4, -52 + 10 * s, 0, 6.5, brick, [door(-22, 5), win(-16), win(-10), door(-4, 5)]);
    wall('z', -62, -42, -13 + s * 17, 0, 6.5, brick, [door(-52, 4), win(-59), win(-45)]);
    box(-13, -52 + s * 5, 2, 4, 2.5, 0, green);
    crate(-18, -52 + s * 4);
    chest(-9, -52 + s * 7);
    chest(-26, -52 + s * 6);
  }
  slab(-30.5, 4.5, -62.5, -41.5, 6.5, tin);
  slab(-4, 3.8, -61.8, -42.2, 4, stone);
  flight(-10, -52, 1, 0);
  chest(1, -59, 4);
  sign('INDUSTRIES', -13, 4.5, -41.74, 8);
  for (const x of [-25, -13, -1]) box(x, -52, 3, 7, 1.3, 6.5, green);
  box(-36, -58, 4, 4, 16, 0, brick).visible = false;
  cylinder(-36, -58, 0, 16, 2, 1.35, brick);
  for (const y of [12, 15]) cylinder(-36, -58, y, 0.6, 1.6, 1.58, paint);
  chest(-37, -53);
  crate(-39, -50);

  // Water tank on an open, braced steel trestle.
  floor(18, 18, 0.025, stone, 36, -51);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const x = 36 + 3 * s, z = -51 + 3 * t;
      box(x, z, 1.4, 1.4, 1, 0, stone);
      box(x, z, 0.42, 0.42, 10, 1, red);
      cable(new THREE.Vector3(x, 3, z), new THREE.Vector3(36 - 3 * s, 10, z), 0, red, 0.17, 1);
      cable(new THREE.Vector3(x, 3, z), new THREE.Vector3(x, 10, -51 - 3 * t), 0, red, 0.17, 1);
    }
    box(36 + 6 * s, -51, 1.2, 5, 1.4, 0, stone);
    chest(36, -51 + s * 6);
  }
  as(box(36, -51, 10, 10, 7, 11, tin), 'drum');
  cylinder(36, -51, 13, 1.6, 5.07, 5.07, red);
  cylinder(36, -51, 18, 1.6, 5.4, 0.05, green);
  box(36, -51, 10.6, 10.6, 0.4, 10.6, dark);
  sign('U S P', 36, 13.8, -45.89, 5.5);
  chest(36, -51);
  crate(38, -50);

  // Ferry apron. Crane jib, hanging tackle, cargo maze and a moored launch beyond the quay.
  floor(37, 66, 0.025, stone, 56, 3);
  const cargo = [tex('reef', 'ribs', 2.2, 0x296b74), tex('rust', 'ribs', 2.2, 0xc05337), tex('ochre', 'ribs', 2.2, 0xd1a240)];
  function container(x, z, i, long, y = 0) {
    as(box(x, z, long ? 9 : 3, long ? 3 : 9, 3, y, cargo[i]), 'container');
  }
  container(44, -18, 1, false); container(44, -18, 0, false, 3);
  container(50, -12, 2, false); container(57, -22, 0, true);
  container(64, -8, 1, true); container(54, 2, 0, true);
  container(46, 11, 2, false); container(62, 14, 1, false);
  container(56, 24, 0, true); container(56, 24, 1, true, 3);
  for (const z of [-25, -16, -7, 2, 11, 20, 29]) floor(4, 0.18, 0.046, paint, 70, z);
  box(69, 4, 2.5, 2.5, 10, 0, red);
  box(72, 4, 20, 1.3, 1.1, 10, red);
  box(65, 4, 3, 2.75, 2.2, 7.8, green);
  deco(65, 4, 3.1, 2.8, 1, 8.65, glass());
  deco(69, 4, 0.5, 0.5, 4, 11.1, red);
  for (const x of [62, 82]) cable(new THREE.Vector3(69, 15, 4), new THREE.Vector3(x, 11, 4), 0, dark, 0.12, 1);
  deco(81, 4, 0.11, 0.11, 7, 3, dark);
  deco(81, 4, 0.9, 0.9, 0.9, 2.1, red);
  deco(81, 18, 6, 17, 2, -4.3, green);
  deco(81, 18, 6, 17, 0.55, -2.3, paint);
  deco(81, 20, 4, 7, 2.1, -1.75, paint);
  deco(81, 20, 4.05, 7.05, 0.9, -1, glass());
  deco(81, 20, 4.5, 7.5, 0.3, 0.35, red);
  for (const [x, z] of [[44, -25], [53, -14], [67, -5], [50, 6], [57, 15], [65, 26]]) chest(x, z);
  for (const [x, z] of [[44, -6], [60, -15], [57, 12], [42, 24], [65, 23]]) crate(x, z);

  // The old lighthouse terrace and the roofless shell of the warden's house.
  box(6, 54, 18, 18, 4, 0, stone);
  flight(-9, 54, 1, 0);
  flight(11, 39, 0, 1);
  box(6, 54, 5, 5, 15, 4, wallM).visible = false;
  cylinder(6, 54, 4, 11, 2.9, 2.1, wallM);
  cylinder(6, 54, 11, 1.5, 2.48, 2.37, red);
  cylinder(6, 54, 15, 0.6, 2.25, 2.85, stone);
  cylinder(6, 54, 15.6, 0.8, 2.76, 2.76, dark);
  cylinder(6, 54, 16.4, 1.6, 1.75, 1.75, lampOn);
  for (let i = 0; i < 8; i++) deco(6 + 1.8 * Math.cos(i * Math.PI / 4), 54 + 1.8 * Math.sin(i * Math.PI / 4), 0.18, 0.18, 1.6, 16.4, dark);
  cylinder(6, 54, 18, 1, 2.5, 0.1, red);
  box(6, 62, 18, 0.5, 1, 4, stone);
  box(14, 54, 0.5, 16, 1, 4, stone);
  crate(1, 48, 4);
  chest(0, 59, 4); chest(11, 49, 4);
  floor(24, 19, 0.025, stone, -41, 49);
  wall('x', -53, -29, 40, 0, 5, wallM, [win(-49), door(-41, 4), win(-33)]);
  wall('z', 40, 58, -53, 0, 4, brick, [door(48), win(54)]);
  wall('z', 40, 52, -29, 0, 3.5, wallM, [win(43), door(49)]);
  wall('x', -53, -36, 58, 0, 3.5, brick, [win(-50), door(-44)]);
  wall('z', 40, 54, -45, 0, 4, brick, [door(49)]);
  box(-36, 51, 5, 2, 1.3, 0, stone);
  box(-50, 42, 2, 2, 7.5, 0, brick);
  chest(-50, 55); chest(-34, 44); chest(-38, 54);

  // Exposed shoreline runs alternate with rocky terraces and pockets of cypress.
  const trees = [[-68, -65], [-61, -57], [-43, -64], [-58, -34], [-34, -30],
    [-67, 32], [-64, 46], [-58, 59], [-34, 65], [-23, 37], [-14, 62],
    [24, 55], [40, 66], [50, 54], [64, 60], [70, -37], [53, -58],
    [17, -65], [21, -49], [9, -36], [30, 24], [32, -13], [-26, 18], [-27, -8]];
  const leaf = leaves('rock_leaf', 0xa6b685);
  for (const [x, z] of trees) {
    const h = 4 + Math.cos(x);
    as(box(x, z, 0.7, 0.7, h, 0, frameWood()), 'trunk');
    put(crownGeo(2.6, 36, 9), leaf, x + 0.6, h + 0.6, z, 1.55, 0.85, 1.1);
  }
  for (const [x, z, w, d, h] of [
    [-66, -53, 11, 14, 4.7], [-49, -45, 9, 7, 2.4], [-47, -69, 16, 6, 3.2],
    [-68, -27, 9, 6, 1.8], [-68, 23, 7, 9, 2.4], [-61, 50, 6, 12, 2.6],
    [-53, 67, 13, 7, 3.8], [-22, 56, 6, 14, 2.4], [-6, 68, 12, 6, 1.8],
    [29, 64, 12, 8, 3], [21, 45, 5, 8, 2.2], [40, 47, 12, 9, 3],
    [57, 62, 7, 12, 2.5], [67, 48, 10, 10, 4.2], [59, -51, 9, 12, 3.2],
    [67, -64, 9, 11, 5.3], [42, -67, 17, 6, 3], [14, -56, 8, 7, 2.5],
    [32, -21, 5, 7, 1.8], [-14, 40, 8, 5, 1.7],
  ]) outcrop(x, z, w, d, h);
  for (const [x, z] of [[-54, -54], [-50, -31], [-66, 39], [-18, 49], [32, 52], [55, 44], [59, -40], [18, -43]]) chest(x, z);
  for (const [x, z, w, d] of [[-41, -31, 5, 1], [-11, -35, 6, 1], [24, -34, 6, 1],
    [34, 2, 1, 6], [34, 18, 1, 5], [24, 31, 6, 1], [-22, 30, 5, 1], [-25, 6, 1, 5],
    [57, 38, 6, 1], [50, -36, 6, 1], [-67, -39, 5, 1], [-21, -20, 1, 5]]) {
    as(box(x, z, w, d, 1.25, 0, stone), 'barrier');
  }
  for (const s of [-1, 1]) {
    for (const x of [-30, 0, 30]) lampPost(x, s * 29, 5, 0, s);
    lampPost(39, s * 12, 6, 1, 0);
  }
  const spawns = [[-47, -33], [-30, -35], [-17, -38], [16, -37], [39, -36], [48, -29],
    [-40, -12], [-34, 6], [-44, 15], [-25, 22], [29, -8], [41, 0], [41, 17], [48, 28],
    [-42, 34], [-25, 41], [-10, 36], [6, 39], [29, 39], [45, 35]];
  dress();
  return { sky: 0x9ac0d6, fog: [100, 300], look: 'rock', spawns, chests, half: 71 };
}
