import * as THREE from 'three';
import { rand, world, boxGeo, addBox, perimeter, stairs, wall, slab, win, pad } from '../kit.js';
import { facade, plain, surface } from '../surfaces.js';
import { as, cable, chrome, deco, dress, floor, frameWood, glass, iron, lampOn, lampPost, put, rubber, tag, wallLamp } from '../dress.js';

// ---------- Highrise: a downtown block. North and south halves mirror each other across z = 0 ----------
// West lane: a three-level parking garage over the middle, a brick walk-up on each side with a fire escape,
//   and a plank walkway from its roof to the garage roof.
// Middle lane: a raised plaza with a cross-shaped subway underpass beneath it, and an elevated train line
//   (with a parked tram) running over the plaza from the garage roof into the office tower.
// East lane: the office tower (three floors and a roof, stairs all the way up), a back alley behind it,
//   and a corner shop on each side whose roof has a skybridge into the tower's first floor.
// Levels: ground 0, 3 (plaza, garage deck, tower 1st floor, shop roofs), 6 (garage roof, train line,
//   tower 2nd floor, walk-up roofs), 9 (tower roof).
export default function highrise() {
  const steel = (k, tint, o = {}) => surface('hr_' + k, 'steel', { tile: 2.4, tint, rough: 0.85, rust: 0.28, ...o }), conc = (k, tint, o = {}) => surface('hr_' + k, 'concrete', { tile: 3.4, tint, dirt: 0.7, ...o }), car0 = (k, c) => tag(plain('hr_car' + k, { color: c, metalness: 0.35, roughness: 0.32 }), 'car');
  const M = {
    perim: conc('perim', 0xd9d5cc), brick: surface('hr_brick', 'brick', { tile: 2.2, tint: 0xf0d8ca, dirt: 0.7 }), tower: conc('tower', 0xfff7ea, { tile: 4 }), shop: surface('hr_shop', 'plaster', { tile: 3, tint: 0xa9c0cf, dirt: 0.9 }),
    garage: conc('garage', 0xd6d0c6), floor: surface('hr_floor', 'cfloor', { tile: 3, tint: 0xe9e4da }), step: conc('step', 0xcac4ba, { tile: 2, dirt: 0 }), band: conc('band', 0xa7abb0, { tile: 2.6 }), rail: tag(steel('rail', 0xb98716), 'rail'),
    iron: steel('iron', 0x393d42), plank: surface('hr_plank', 'planks', { tile: 1.6, tint: 0xe0c29c, grain: true, lift: 1.6 }), tram: steel('tram', 0x2f6e58, { rust: 0.1, rough: 0.7 }), bus: steel('bus', 0xc08d18, { rust: 0.08, rough: 0.7 }), cream: steel('cream', 0xd8d2c0, { rust: 0.08 }),
    glass: glass(), kiosk: steel('kiosk', 0x28573f, { rust: 0.15 }), tub: conc('tub', 0xe0dace, { tile: 1.6 }), paint: plain('hr_paint', { color: 0xbdb9ad, roughness: 0.9 }), line: plain('hr_line', { color: 0xb08d34, roughness: 0.9 }), barrier: tag(conc('barrier', 0xeee8dc, { tile: 2 }), 'barrier'),
    board: [steel('board0', 0xa83a28, { rust: 0.1 }), steel('board1', 0x2a628f, { rust: 0.1 })], car: [car0(0, 0x1f3d5c), car0(1, 0x5c1712), car0(2, 0xb9babb), car0(3, 0x25272a)], pave: surface('hr_pave', 'cfloor', { tile: 2.4, tint: 0xfff8ec }),
  };
  tag(M.brick, 'wall', { frame: M.step, sill: M.step, foot: M.step }); tag(M.tower, 'wall', { frame: M.iron, sill: M.step, foot: M.band, footH: 0.5 }); tag(M.shop, 'wall', { frame: M.iron, sill: M.step, foot: M.band }); tag(M.band, 'wall', { cope: M.step }); tag(M.tram, 'wall', { frame: M.cream });
  const crate = (x, z, y = 0, s = 2) => as(addBox(x, z, s, s, s, y, M.plank), 'crate');
  const lamp = lampOn;
  const door = (c, w = 2.4) => [c, w, 0, 2.5];
  const up = (x, z, dx, dz, y0, m = M.step, w = 2) => stairs(x, z, dx, dz, 6, y0, m, 0.5, 0.8, w); // one storey: 6 steps, 3 m up, 4.8 m long
  const car = (x, z, alongX, m, y = 0) => { addBox(x, z, alongX ? 4.2 : 1.9, alongX ? 1.9 : 4.2, 1, y, m); addBox(x, z, alongX ? 2.2 : 1.7, alongX ? 1.7 : 2.2, 0.6, y + 1, M.glass).visible = false; }; // drawn by dress.js
  const light = (x, z, w, d, y) => { const l = new THREE.Mesh(boxGeo, lamp); l.scale.set(w, 0.08, d); l.position.set(x, y, z); world.add(l); };
  floor(260, 260, 0, surface('hr_ground', 'asphalt', { tile: 4, tint: 0xe6e4e0 }));
  // pavements round the buildings, kerbs and road lines (all flat on the ground)
  for (const [w, d, x, z] of [[18.6, 24, -22.9, 0], [16, 22, 23.6, 0], [13.6, 16.4, 0, 0]]) floor(w, d, 0.008, M.pave, x, z);
  for (const s of [-1, 1]) { floor(14.4, 14.6, 0.008, M.pave, -24.8, s * 24.7); floor(18, 14, 0.008, M.pave, 23, s * 25); for (let z = 15; z < 31; z += 2.6) deco(-0.9, s * z, 0.12, 1.4, 0.006, 0.003, M.line); for (const [x0, x1] of [[-13, -7.4], [7.4, 13]]) for (const x of [x0, x1]) deco(x, s * 6.4, 0.1, 11, 0.006, 0.003, M.paint); }
  perimeter(M.perim, 12);

  // ---- middle: the plaza (top 3) over a cross-shaped underpass (N-S 4 m wide, E-W 3 m wide)
  for (const [x, z] of [[-4, -5.25], [4, -5.25], [-4, 5.25], [4, 5.25]]) addBox(x, z, 4, 7.5, 3, 0, M.garage);
  addBox(0, 0, 12, 3, 0.3, 2.7, M.floor); addBox(0, -5.25, 4, 7.5, 0.3, 2.7, M.floor); addBox(0, 5.25, 4, 7.5, 0.3, 2.7, M.floor);
  addBox(0, 0, 0.8, 0.8, 2.7, 0, M.band); // column at the crossing
  for (const z of [-6, -3, 3, 6]) light(0, z, 1.4, 0.3, 2.66);
  for (const x of [-4, 4]) light(x, 0, 0.3, 1.4, 2.66);
  // the elevated train line at 6 m, over the plaza from the garage roof into the tower's 2nd floor
  addBox(-0.3, 0, 30.2, 5, 0.3, 5.7, M.iron);
  for (const x of [-10.5, 10.5]) addBox(x, 0, 1.2, 1.2, 5.7, 0, M.band);
  addBox(0, 0, 1.2, 1.2, 2.7, 3, M.band);
  for (const [x0, x1, z] of [[-15, -6, -2.42], [6, 15, -2.42], [-15, -6, 2.42], [9, 15, 2.42]]) addBox((x0 + x1) / 2, z, x1 - x0, 0.15, 1, 6, M.rail);
  // a parked tram on the line: doors on both sides, you can run through it or drop off the far side
  wall('x', 2, 9, -0.05, 6, 2.6, M.tram, [[4, 2, 0, 2.2]], 0.3);
  wall('x', 2, 9, 2.35, 6, 2.6, M.tram, [[7, 2, 0, 2.2]], 0.3);
  addBox(2, 1.15, 0.3, 2.4, 2.6, 6, M.tram); addBox(9, 1.15, 0.3, 2.4, 2.6, 6, M.tram); addBox(5.5, 1.15, 7.3, 2.7, 0.2, 8.6, M.tram);

  // ---- west: the parking garage, x -31.6..-15 by z -10..10: open ground floor, a covered deck at 3, the roof at 6
  slab(-29.2, -15, -10, 10, 3, M.floor);
  for (const [z0, z1] of [[-10, -7.4], [-2.4, 2.4], [7.4, 10]]) slab(-31.6, -29.2, z0, z1, 3, M.floor);
  slab(-31.6, -17.6, -10, 10, 6, M.floor);
  for (const [z0, z1] of [[-10, -8.4], [-3.4, 3.4], [8.4, 10]]) slab(-17.6, -15, z0, z1, 6, M.floor);
  wall('z', -10, 10, -15.2, 3, 1, M.band, [[0, 4, 0, 1]]); wall('z', -10, 10, -15.2, 6, 1, M.band, [[0, 5.4, 0, 1]]);
  addBox(-17, 0, 1.6, 1.6, 2.4, 0, M.kiosk); // pay booth at the entrance
  addBox(-29.6, 0, 3, 4, 2.6, 6, M.garage); // lift housing on the roof

  // ---- east: the office tower, x 15..28 by z -9..9; stairs zigzag up the east side to the roof
  slab(15, 28, -9, 9, 3, M.floor, [25.4, 28, -6.2, -1.4]);
  slab(15, 28, -9, 9, 6, M.floor, [25.4, 28, 1.4, 6.2]);
  slab(15, 28, -9, 9, 9, M.floor, [25.4, 28, -6.2, -1.4]);
  up(26.6, -6.2, 0, 1, 0); up(26.6, 6.2, 0, -1, 3); up(26.6, -6.2, 0, 1, 6);
  addBox(25.35, -3.8, 0.1, 4.8, 1, 3, M.rail); addBox(25.35, 3.8, 0.1, 4.8, 1, 6, M.rail); addBox(25.35, -3.8, 0.1, 4.8, 1, 9, M.rail);
  const storey = (y, w, e, n, s) => {
    wall('z', -8.8, 8.8, 15, y, 3, M.tower, w); wall('z', -8.8, 8.8, 28, y, 3, M.tower, e);
    wall('x', 15, 28, -9, y, 3, M.tower, n); wall('x', 15, 28, 9, y, 3, M.tower, s);
  };
  storey(0, [door(-4.5), door(4.5), win(0)], [door(0)], [door(19)], [door(19)]);
  storey(3, [win(-3), win(3)], [], [door(22, 2.2), win(17.5)], [door(22, 2.2), win(17.5)]);
  storey(6, [door(0, 2.8), win(-6), win(6)], [], [win(20.5)], [win(20.5)]);
  for (const z of [-9, 9]) wall('x', 15, 28, z, 9, 1, M.band);
  for (const x of [15, 28]) wall('z', -8.8, 8.8, x, 9, 1, M.band);
  addBox(20.5, 0, 1, 4, 1.1, 0, M.band); // lobby desk
  wall('x', 15.2, 21, 0, 3, 3, M.tower, [door(18.5, 2.2)]); crate(19, -4.5, 3, 1.2); crate(22.5, 5, 3, 1.4); // 1st floor: two offices
  addBox(21, -5.4, 0.3, 6.8, 3, 6, M.tower); crate(18, 4, 6, 1.4); // 2nd floor: a partition and a crate
  as(addBox(18, 0, 2.4, 2.4, 2.4, 9, M.iron), 'none'); for (const z of [-6.5, 6.5]) addBox(23, z, 2, 1.2, 1.2, 9, M.band); // water tank, vents on the roof
  // a billboard high over the tower roof (out of reach, scenery only)
  for (const z of [-3, 3]) addBox(27.6, z, 0.2, 0.2, 3, 10, M.iron, false);
  addBox(27.6, 0, 0.3, 9, 3.2, 12.6, M.board[1], false);

  // ---- streets between the middle pieces
  car(-12.8, -8.5, false, M.car[2]); car(-12.8, 8.5, false, M.car[3]);
  car(9, -6.5, false, M.car[0]); car(9, 6.5, false, M.car[1]);

  // ---- each half (s = 1 south, s = -1 north); coordinates below are written for the south half
  const spawns = [];
  for (const s of [-1, 1]) {
    const Z = v => s * v, zs = (a, b) => [Math.min(s * a, s * b), Math.max(s * a, s * b)];
    const WX = (a, b, c, y, h, m, g = []) => wall('x', a, b, s * c, y, h, m, g);
    const WZ = (a, b, c, y, h, m, g = []) => wall('z', ...zs(a, b), c, y, h, m, g.map(([c0, ...r]) => [s * c0, ...r]));
    const SL = (x0, x1, z0, z1, top, m) => slab(x0, x1, ...zs(z0, z1), top, m);

    // plaza: stairs up from the cross street and the west street, a jump pad onto the train line, planters
    up(4, Z(13.8), 0, -s, 0); up(-10.8, Z(5.5), 1, 0, 0);
    pad(0, Z(6), 0, Z(1), 6, 3);
    as(addBox(-3.6, Z(7.6), 1.6, 1.6, 0.9, 3, M.tub), 'planter'); as(addBox(3, Z(3.4), 1.6, 1.6, 0.9, 3, M.tub), 'planter');
    addBox(5.8, Z(5.2), 0.4, 4.4, 1, 3, M.band); // low wall facing the tower
    addBox(1.5, Z(5.5), 0.6, 2, 0.9, 0, M.band); // bench in the underpass

    // garage: ramps-as-stairs ground -> deck (west side) and deck -> roof (east side), pillars, parked cars
    up(-30.4, Z(2.6), 0, s, 0); up(-16.4, Z(8.4), 0, -s, 3);
    for (const x of [-25, -20]) { addBox(x, Z(5), 0.8, 0.8, 2.7, 0, M.garage); addBox(x, Z(5), 0.8, 0.8, 2.7, 3, M.garage); }
    WX(-31.6, -15, 10, 6, 1, M.band, [[-24, 2.4, 0, 1]]);
    addBox(-26, Z(9.8), 6, 0.4, 1, 3, M.band);
    car(-23, Z(8), true, M.car[s > 0 ? 0 : 1]); car(-23.5, Z(1.8), true, M.car[s > 0 ? 3 : 2], 3); car(-25, Z(4.5), true, M.car[s > 0 ? 1 : 0], 6);

    // brick walk-up, x -31.6..-20 by z 17..27: two floors and a roof (6); fire escape up the east face,
    // a balcony over the cross street, and a plank walkway from the roof to the garage roof
    WX(-31.6, -20, 17, 0, 3, M.brick, [door(-26), win(-22.5)]); WX(-31.6, -20, 27, 0, 3, M.brick, [door(-23)]);
    WZ(17.2, 26.8, -20, 0, 3, M.brick, [door(22.5)]);
    WX(-31.6, -20, 17, 3, 3, M.brick, [door(-25.5, 2.2), win(-29.5)]); WX(-31.6, -20, 27, 3, 3, M.brick);
    WZ(17.2, 26.8, -20, 3, 3, M.brick, [door(19)]);
    SL(-31.6, -20, 17, 27, 3, M.floor); SL(-31.6, -20, 17, 27, 6, M.floor);
    addBox(-25.5, Z(16.1), 5, 1.8, 0.3, 2.7, M.floor); addBox(-25.5, Z(15.25), 5, 0.1, 1, 3, M.rail);
    addBox(-24, Z(13.5), 2, 7, 0.25, 5.75, M.plank);
    addBox(-18.8, Z(19), 2.4, 4, 0.3, 2.7, M.iron); addBox(-18.8, Z(26.8), 2.4, 2, 0.3, 5.7, M.iron);
    up(-18.8, Z(12.2), 0, s, 0, M.iron, 1.6); up(-18.8, Z(21), 0, s, 3, M.iron, 1.6);
    addBox(-17.65, Z(19), 0.1, 4, 1, 3, M.rail);
    WX(-31.6, -20, 17, 6, 0.9, M.band, [[-24, 2.4, 0, 0.9]]); WX(-31.6, -20, 27, 6, 0.9, M.band); WZ(17.2, 25.6, -20, 6, 0.9, M.band);
    addBox(-28.5, Z(21), 2.4, 2.4, 2.4, 6, M.iron);
    for (const x of [-29, -23]) addBox(x, Z(27.2), 0.2, 0.2, 2, 6.9, M.iron, false);
    addBox(-26, Z(27.2), 8, 0.3, 3, 8.6, M.board[s > 0 ? 0 : 1], false);
    pad(-12, Z(25), -25, Z(22), 6, 0, 2);

    // corner shop, x 15..27 by z 18..27: one storey, a roof (3) with stairs up the west side, a skybridge
    // from the roof into the tower's 1st floor, and a jump pad up to the tower roof
    WX(15, 27, 18, 0, 2.7, M.shop, [door(19)]); WX(15, 27, 27, 0, 2.7, M.shop, [door(21)]);
    WZ(18.2, 26.8, 15, 0, 2.7, M.shop, [door(21.5)]); WZ(18.2, 26.8, 27, 0, 2.7, M.shop, [door(22.5)]);
    SL(15, 27, 18, 27, 3, M.floor);
    WX(15, 27, 18, 3, 0.9, M.band, [[22, 2.4, 0, 0.9]]); WX(15, 27, 27, 3, 0.9, M.band);
    WZ(18.2, 26.8, 15, 3, 0.9, M.band, [[25, 2.4, 0, 0.9]]); WZ(18.2, 26.8, 27, 3, 0.9, M.band);
    up(10.2, Z(25), 1, 0, 0);
    addBox(22, Z(13.5), 2.4, 9, 0.3, 2.7, M.iron);
    for (const x of [20.85, 23.15]) addBox(x, Z(13.5), 0.1, 8.6, 1, 3, M.rail);
    addBox(21, Z(23), 4, 0.8, 1.1, 0, M.band); // shop counter
    pad(24, Z(22.5), 21, Z(4), 9, 3, 2.5);
    for (let i = 0; i < 9; i++) { const c = deco(15.55 + i * 1.36 + 0.02, Z(17.35), 1.36, 1.1, 0.03, 2.55, plain(i % 2 ? 'hr_awn1' : 'hr_awn0', { color: i % 2 ? 0xc9c2b2 : 0x33505e, roughness: 0.95 })); c.rotation.x = s * -0.3; if (i === 4 || i === 5) c.visible = false; } // awning, open under the skybridge
    for (const [x, z, dx, dz] of [[17, 17.8, 0, -1], [-28.2, 16.8, 0, -1], [-19.8, 24.8, 1, 0], [14.8, 24, -1, 0], [16.8, 9.2, 0, 1]]) wallLamp(x, Z(z), 2.35, dx, dz * s);
    for (const [x, z] of [[-31, 11.2], [-19.4, 16.3], [27.6, 17]]) put(new THREE.CylinderGeometry(0.06, 0.06, 6, 8), M.iron, x, 3, Z(z)); // drainpipes

    // the spawn street: a parked bus, a newsstand, a car, barriers in the cross street
    addBox(-5.5, Z(21.5), 9, 2.4, 2.8, 0, M.bus).visible = false;
    { // the bus, inside its box
      const x = -5.5, z = Z(21.5); deco(x, z, 8.9, 2.3, 1.15, 0.35, M.bus); deco(x, z, 8.8, 2.2, 0.95, 1.5, M.glass); deco(x, z, 8.9, 2.3, 0.36, 2.43, M.cream); deco(x, z, 8, 1.9, 0.3, 0.12, rubber()); deco(x - 1, z, 2.2, 1.3, 0.1, 2.72, M.iron);
      for (const k of [-4.35, -3.1, -1.65, -0.2, 1.25, 2.7, 4.35]) for (const e of [-1.12, 1.12]) deco(x + k, z + e, 0.14, 0.09, 0.98, 1.48, M.bus); for (const e of [-1.16, 1.16]) { deco(x, z + e, 8.9, 0.02, 0.1, 1.05, M.cream); for (const k of [-2.9, 2.7]) { for (const [r, w, m] of [[0.47, 0.05, rubber()], [0.25, 0.07, chrome()]]) { const c = put(new THREE.CylinderGeometry(r, r, w, 18), m, x + k, 0.48, z + e); c.rotation.x = Math.PI / 2; } } }
      for (const [e, m] of [[-4.47, plain('hr_tail', { color: 0x7a120e, roughness: 0.25 })], [4.47, lampOn]]) for (const k of [-0.85, 0.85]) deco(x + e, z + k, 0.03, 0.34, 0.18, 0.72, m); deco(x + 4.46, z, 0.03, 1.5, 0.24, 2.47, iron());
    }
    addBox(3, Z(26.5), 2.4, 1.6, 2.4, 0, M.kiosk); deco(3, Z(26.5), 2.5, 1.7, 0.12, 2.36, M.iron); deco(3, Z(25.68), 1.9, 0.04, 0.9, 1.15, M.cream); for (let k = 0; k < 6; k++) deco(3 - 0.75 + k * 0.3, Z(25.66), 0.22, 0.03, 0.3, 1.25 + (k % 2) * 0.38, M.board[k % 2]);
    car(5, Z(20), false, M.car[s > 0 ? 2 : 3]); car(-3, Z(13), true, M.car[s > 0 ? 1 : 0]);
    addBox(-9, Z(13.5), 3.5, 0.6, 1, 0, M.barrier); addBox(13.6, Z(12.5), 1.6, 1.2, 1.3, 0, M.kiosk);
    addBox(-1.5, Z(15.8), 3.5, 0.6, 1, 0, M.barrier);
    for (let i = 0; i < 6; i++) addBox(-10.5, Z(11 + i * 1.1), 3, 0.5, 0.02, 0, M.paint, false); // crosswalk

    spawns.push([-27, Z(29.5)], [-14, Z(29)], [-4, Z(28.5)], [7, Z(29.5)], [21, Z(29.5)], [30, Z(22)], [-8, Z(18)], [-26, Z(13.5)], [12, Z(14.5)]);
  }

  // the block goes on beyond the boundary wall: the fronts of buildings, a hand's breadth proud of it
  const fronts = [facade('hr_f0', 'brick'), facade('hr_f1', 'stone'), facade('hr_f2', 'office'), facade('hr_f3', 'brick', 0xc9b7a6), facade('hr_f4', 'dark')], shutter = surface('hr_shutter', 'sheet', { tile: 1.4, tint: 0x767d82, rough: 0.85, rust: 0.3 });
  for (let k = 0; k < 4; k++) { const alongX = k < 2, s = k % 2 ? 1 : -1; let i = k * 2; for (let u = -32; u < 31; i++) { const w = Math.min([9, 12, 7.5, 10.5][i % 4], 32 - u), c = u + w / 2, P = (v, l, h, y, t, m) => deco(alongX ? v : s * (32 - t / 2), alongX ? s * (32 - t / 2) : v, alongX ? l : t, alongX ? t : l, h, y, m); P(c, w - 0.1, 8.7, 3.3, 0.05, fronts[i % 5]); P(c, w, 0.3, 3.05, 0.14, M.step); P(c, w, 0.35, 11.65, 0.16, M.step); P(u + 0.12, 0.24, 12, 0, 0.1, M.step); for (let v = u + 1.6; v < u + w - 1; v += 2.9) P(v, 2.2, 2.5, 0.05, 0.05, i % 2 ? shutter : M.iron); u += w; } }
  // street lamps, and wires across the avenue (scenery)
  for (const [x, z, dx] of [[-15.6, -14, 1], [-15.6, 14, 1], [14.4, -14, -1], [14.4, 14, -1], [-6.5, -24, 1], [8.5, 24, -1]]) lampPost(x, z, 5.6, dx, 0, M.iron);
  for (const z of [-22, 22]) cable(new THREE.Vector3(-20, 8.4, z), new THREE.Vector3(15, 7.6, z + 1), 0.7);
  // the skyline (scenery only)
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2 + rand(-0.08, 0.08), r = rand(48, 72), w = rand(9, 16), d = rand(9, 16), h = rand(18, 45), x = Math.cos(a) * r, z = Math.sin(a) * r;
    for (const [q, y, hh, m] of [[1, 0, h, fronts[i % 5]], [1.02, h, 0.7, M.step], [0.4, h + 0.7, 2.4, M.iron]]) deco(x, z, w * q, d * q, hh, y, m).rotation.y = a;
  }
  dress();
  return { sky: 0x9fb8d0, fog: [45, 130], look: 'highrise', spawns };
}
