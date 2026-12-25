import * as THREE from 'three';
import { world, addBox, perimeter, rand, stairs, wall, slab, win, pad } from '../kit.js';
import { crownGeo, leaves, plain, surface } from '../surfaces.js';

// ---------- Old Town: a walled town round a fountain square ----------
// Middle: the square, where two tall houses stare at each other across the fountain; each has a balcony and an outside stair.
// West: a row of two-storey houses joined upstairs over a covered passage, an inn on the square, and a raised garden
// terrace with a T-shaped vaulted tunnel under it. Bridges link all of it into one "high road" at 3.2 m.
// East: the covered market hall (flat roof at 4.5) and the bell tower, joined to the market roof by a long bridge.
// North-west and south-east: stretches of the old town wall you can walk along, each with a gatehouse over an archway,
// running into the upstairs of the square's houses.
const UP = 3.2, ROOF = 6; // upstairs floor and roof heights of the town houses
// upstairs openings run up to the eaves (one box fewer each than a framed one)
const door = (c, w = 2.2) => [c, w, 0, 2.6], udoor = (c, w = 2.2) => [c, w, 0, 2.8], uwin = c => [c, 1.6, 1, 2.8];
const FLIGHT = [UP / 6, 1, 2]; // 6 tall steps up one storey: rise, run, width
const sort = (a, b) => [Math.min(a, b), Math.max(a, b)];

export default function yard() {
  // photo surfaces (surfaces.js): the same scans, tinted differently from house to house
  const plaster = (k, tint) => surface('ot_' + k, 'plaster', { tile: 3.2, tint, dirt: 0.8 });
  const M = {
    plaster: plaster('plaster', 0xf3e2bd), plaster2: plaster('plaster2', 0xf0c9a0), plaster3: plaster('plaster3', 0xd3d9bb), plaster4: plaster('plaster4', 0xf0cdb4),
    timber: surface('ot_timber', 'planks', { tile: 1.8, tint: 0xd8c2a4, grain: true }), beam: surface('ot_beam', 'planks', { tile: 1.5, tint: 0xd0b699, grain: true, bump: 1.3 }),
    paint: surface('ot_paint', 'planks', { tile: 1.1, tint: 0x7f9a8c, grain: true }), roof: surface('ot_roof', 'tiles', { tile: 2.6, tint: 0xcdc3bb }), tile: surface('ot_roof', 'tiles'),
    slate: surface('ot_slate', 'slate', { tile: 2.4 }), stone: surface('ot_stone', 'wall', { tile: 2.6, tint: 0xf2eadb, dirt: 0.6 }), step: surface('ot_step', 'blocks', { tile: 1.9, tint: 0xf0e8da }),
    block: surface('ot_block', 'blocks', { tile: 1.6, tint: 0xfff6e6 }), hall: surface('ot_hall', 'brick', { tile: 2.2, tint: 0xffffff, dirt: 0.5 }), hedge: leaves('ot_hedge', 0xb9cc9a),
    water: new THREE.MeshStandardMaterial({ color: 0x2c4a4a, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.82 }),
    face: new THREE.MeshBasicMaterial({ color: 0xf4efe0 }), hands: new THREE.MeshBasicMaterial({ color: 0x222222 }),
    bell: plain('ot_bell', { color: 0x8a6a2a, metalness: 0.9, roughness: 0.4 }), iron: plain('ot_iron', { color: 0x1d1e20, metalness: 0.7, roughness: 0.55 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffd793 }),
  };
  const floor = (w, d, y, m) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); f.rotation.x = -Math.PI / 2; f.position.y = y; f.receiveShadow = true; world.add(f); };
  floor(260, 260, 0, surface('ot_grass', 'grass', { tile: 3 })); floor(65, 65, 0.006, surface('ot_path', 'path', { tile: 3.4, tint: 0xf6ecd8 }));
  floor(24, 40, 0.012, surface('ot_cobble', 'cobble', { tile: 3, tint: 0xf4ecdf, bump: 1.4 }));
  perimeter(M.stone, 7); // the town wall: tall enough that no roof or wall walk can jump over it

  // ---------- decoration: never solid. It lies within a few cm of the walls or above head height ----------
  const deco = (x, z, w, d, h, y, m) => addBox(x, z, w, d, h, y, m, false);
  // boards round a wall's openings, on the side `out` faces (-1/1 along the wall's normal), a stone foot and shutters
  const trim = (axis, a, b, c, y, h, gaps, out, foot = true) => {
    const put = (u, len, y0, hh, thick, m) => { const o = c + out * (0.2 + thick / 2); if (axis === 'x') deco(u, o, len, thick, hh, y0, m); else deco(o, u, thick, len, hh, y0, m); };
    const cuts = [];
    for (const [g, w, sill, top] of gaps) {
      const y0 = y + sill, y1 = Math.min(y + top, y + h);
      put(g - w / 2 - 0.06, 0.12, y0, y1 - y0, 0.05, M.beam); put(g + w / 2 + 0.06, 0.12, y0, y1 - y0, 0.05, M.beam);
      if (y1 < y + h - 0.12) put(g, w + 0.36, y1, 0.14, 0.07, M.beam);
      if (sill > 0.3) { put(g, w + 0.3, y0 - 0.1, 0.1, 0.12, M.step); if (w < 2.4) for (const k of [-1, 1]) { const hw = w * 0.36; put(g + k * (w / 2 + 0.14 + hw / 2), hw, y0, y1 - y0, 0.045, M.paint); for (const q of [0.18, 0.72]) put(g + k * (w / 2 + 0.14 + hw / 2), hw, y0 + (y1 - y0) * q, 0.07, 0.065, M.beam); } }
      else cuts.push([g - w / 2, g + w / 2]);
    }
    if (!foot || y > 0) return;
    let u = a; for (const [g0, g1] of [...cuts.sort((p, q) => p[0] - q[0]), [b, b]]) { if (g0 - u > 0.05) put((u + g0) / 2, g0 - u, 0, 0.55, 0.045, M.block); u = g1; }
  };
  // half-timbering: posts at the corners, a rail at the upper floor, and rafter ends under the eaves
  const frame = (x0, x1, z0, z1, eaves) => {
    for (const [axis, a, b, c, out] of [['x', x0, x1, z0, -1], ['x', x0, x1, z1, 1], ['z', z0, z1, x0, -1], ['z', z0, z1, x1, 1]]) {
      const put = (u, len, y, h, deep) => { const o = c + out * (0.2 + deep / 2); if (axis === 'x') deco(u, o, len, deep, h, y, M.beam); else deco(o, u, deep, len, h, y, M.beam); };
      put((a + b) / 2, b - a + 0.4, UP - 0.26, 0.24, 0.06); for (const u of [a - 0.08, b + 0.08]) put(u, 0.24, 0.55, eaves - 0.55, 0.055);
      for (let u = a + 0.45; u < b; u += 0.95) put(u, 0.11, eaves - 0.13, 0.13, 0.34);
    }
  };
  // a solid box drawn as something better: the box itself is only for collision
  const solid = (x, z, w, d, h, y = 0) => { addBox(x, z, w, d, h, y, M.beam).visible = false; };
  // a wooden case: boards inside a frame, exactly the size of its box
  const box = (x, z, w, d, h, y = 0) => {
    solid(x, z, w, d, h, y); const t = 0.11, i = 0.035; deco(x, z, w - 2 * i, d - 2 * i, h - i, y, M.timber);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) deco(x + sx * (w - t) / 2, z + sz * (d - t) / 2, t, t, h, y, M.beam);
    for (const y0 of [y, y + h - t]) { for (const sz of [-1, 1]) deco(x, z + sz * (d - t * 0.9) / 2, w - 2 * t, t * 0.9, t, y0, M.beam); for (const sx of [-1, 1]) deco(x + sx * (w - t * 0.9) / 2, z, t * 0.9, d - 2 * t, t, y0, M.beam); }
    if (w > 2 || d > 2) for (const k of [-0.28, 0.28]) w > d ? deco(x + k * w, z, 0.07, d - 0.01, h - 0.02, y, M.iron) : deco(x, z + k * d, w - 0.01, 0.07, h - 0.02, y, M.iron);
  };
  const crate = (x, z, y, s) => box(x, z, s, s, s, y);
  // four barrels filling a square box
  const stave = new THREE.LatheGeometry([[0, 0], [0.86, 0], [0.9, 0.03], [0.98, 0.3], [1, 0.5], [0.98, 0.7], [0.9, 0.97], [0.86, 1], [0.8, 0.95], [0, 0.95]].map(([r, y]) => new THREE.Vector2(r, y)), 16), hoop = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
  const barrels = (x, z, w, h) => {
    solid(x, z, w, w, h); const r = w / 4;
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const put = (g, m, sx, sy, y) => { const b = new THREE.Mesh(g, m); b.scale.set(sx, sy, sx); b.position.set(x + i * r, y, z + j * r); b.castShadow = b.receiveShadow = true; world.add(b); };
      put(stave, M.barrel, r * 0.98, h, 0); for (const q of [0.1, 0.32, 0.68, 0.9]) put(hoop, M.iron, r * (q > 0.2 && q < 0.8 ? 0.985 : 0.945), 0.05, h * q);
    }
  };
  M.barrel = surface('ot_barrel', 'planks', { tile: 0.9, tint: 0xb98f63, grain: false });
  // a lantern on a bracket, out from the wall along (dx, dz), well above head height
  const lantern = (x, z, y, dx, dz) => {
    deco(x + dx * 0.25, z + dz * 0.25, dx ? 0.5 : 0.04, dz ? 0.5 : 0.04, 0.04, y + 0.42, M.iron); deco(x + dx * 0.45, z + dz * 0.45, 0.22, 0.22, 0.04, y + 0.33, M.iron); deco(x + dx * 0.45, z + dz * 0.45, 0.13, 0.13, 0.26, y + 0.06, M.glow); deco(x + dx * 0.45, z + dz * 0.45, 0.2, 0.2, 0.04, y + 0.02, M.iron);
    for (const i of [-1, 1]) for (const j of [-1, 1]) deco(x + dx * 0.45 + i * 0.08, z + dz * 0.45 + j * 0.08, 0.02, 0.02, 0.3, y + 0.04, M.iron);
  };
  // leaves over a box: hedges and planters
  const bush = (x, z, w, d, h, y) => { const n = Math.ceil(Math.max(w, d) / 0.55); for (let i = 0; i < n; i++) { const c = new THREE.Mesh(crownGeo(0.5, 26, 3 + i), M.hedge), k = (i + 0.5) / n - 0.5; c.position.set(x + (w > d ? k * w : 0), y + h * 0.55, z + (w > d ? 0 : k * d)); c.scale.set(Math.min(1, w * 1.05), h * 1.05, Math.min(1, d * 1.05)); c.castShadow = c.receiveShadow = true; world.add(c); } };

  // a tiled gable (decoration only) sitting on a flat roof whose top is at y: a triangular prism with 45 degree slopes.
  // It sits wholly above the roof: nothing of it pokes down into the rooms below (a box turned 45 degrees used to,
  // so the roof showed inside the upstairs and blinked out when you walked through it)
  const gable = (x, z, w, d, y, m = M.tile) => {
    const alongX = w >= d, L = alongX ? w : d, B = alongX ? d : w, h = B / 2;
    const p = [], tri = (a, b, c) => p.push(...a, ...b, ...c), e = L / 2, s = B / 2; // ridge along x, then turned
    const A0 = [-e, 0, -s], A1 = [-e, 0, s], A2 = [-e, h, 0], B0 = [e, 0, -s], B1 = [e, 0, s], B2 = [e, h, 0];
    tri(A0, A1, A2); tri(B0, B2, B1); // the gable ends
    tri(A1, B1, B2); tri(A1, B2, A2); tri(A0, A2, B2); tri(A0, B2, B0); // the two slopes
    tri(A0, B0, B1); tri(A0, B1, A1); // underside
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.computeVertexNormals();
    const g = new THREE.Mesh(geo, m); g.position.set(x, y, z); if (!alongX) g.rotation.y = Math.PI / 2;
    g.castShadow = g.receiveShadow = true; world.add(g);
  };
  // a two-storey town house with walls on the lines x0/x1 and z0/z1. g and u are the ground and upstairs openings per
  // side { n, s, w, e }; the upstairs floor (at UP) has a stairwell hole; flat roof at ROOF with a gable on top
  const house = (x0, x1, z0, z1, m, g, u, hole) => {
    for (const [y, h, o] of [[0, UP, g], [UP, ROOF - UP, u]]) {
      wall('x', x0 - 0.2, x1 + 0.2, z0, y, h, m, o.n || []); wall('x', x0 - 0.2, x1 + 0.2, z1, y, h, m, o.s || []);
      wall('z', z0 + 0.2, z1 - 0.2, x0, y, h, m, o.w || []); wall('z', z0 + 0.2, z1 - 0.2, x1, y, h, m, o.e || []);
      trim('x', x0, x1, z0, y, h, o.n || [], -1); trim('x', x0, x1, z1, y, h, o.s || [], 1); trim('z', z0, z1, x0, y, h, o.w || [], -1); trim('z', z0, z1, x1, y, h, o.e || [], 1);
    }
    frame(x0, x1, z0, z1, ROOF);
    slab(x0, x1, z0, z1, UP, M.timber, hole);
    addBox((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.8, z1 - z0 + 0.8, 0.3, ROOF, M.roof);
    gable((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.8, z1 - z0 + 0.8, ROOF + 0.3);
  };

  // ---------- the square ----------
  // fountain: a low basin round a tall column
  addBox(0, -3, 6.4, 0.6, 0.8, 0, M.block); addBox(0, 3, 6.4, 0.6, 0.8, 0, M.block);
  addBox(-3, 0, 0.6, 5.4, 0.8, 0, M.block); addBox(3, 0, 0.6, 5.4, 0.8, 0, M.block);
  addBox(0, 0, 1.2, 1.2, 2.6, 0, M.block); addBox(0, 0, 2, 2, 0.3, 2.6, M.block);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), M.water); water.rotation.x = -Math.PI / 2; water.position.y = 0.55; world.add(water);
  for (const [x, z, w, d] of [[-7, -11, 3, 1.4], [7, 11, 3, 1.4], [8, -6, 1.4, 3], [-8, 6, 1.4, 3]]) box(x, z, w, d, 1.1);
  for (const [x, z] of [[-9, -16], [9, 16], [9, -16], [-4.5, 13]]) barrels(x, z, 1.6, 0.9);

  // two tall houses facing each other across the square (s = -1 north, s = 1 south): stairs inside along the back wall,
  // big upstairs windows looking at the other house, a balcony along the front with an outside stair up to it,
  // and an upstairs side door onto the town wall
  for (const s of [-1, 1]) {
    const Z = v => s * v, X = v => s * v;
    const [zb0, zb1] = sort(Z(21.2), Z(28.8));
    wall('x', -9, 9, Z(21), 0, UP, M.plaster, [[0, 2.4, 0, 2.6]]);
    wall('x', -9, 9, Z(29), 0, UP, M.plaster, [win(X(4))]);
    wall('z', zb0, zb1, -9, 0, UP, M.plaster, [[Z(25), 2.2, 0, 2.6]]); wall('z', zb0, zb1, 9, 0, UP, M.plaster, [[Z(25), 2.2, 0, 2.6]]);
    const [hx0, hx1] = sort(X(-7.6), X(-1.4)), [hz0, hz1] = sort(Z(28.8), Z(26.4));
    slab(-9, 9, ...sort(Z(21), Z(29)), UP, M.timber, [hx0, hx1, hz0, hz1]);
    stairs(X(-7.5), Z(27.6), s, 0, 6, 0, M.step, ...FLIGHT, [[0, Z(19.5)], [0, Z(22.5)], [-10.5, Z(25)], [-7.5, Z(25)], [10.5, Z(25)], [7.5, Z(25)]]);
    addBox((hx0 + hx1) / 2, Z(26.3), 6.2, 0.1, 1, UP, M.timber); // rail along the stairwell
    wall('x', -9, 9, Z(21), UP, 2.8, M.plaster, [udoor(X(-5)), [0, 2.6, 0.9, 2.8], [X(5), 2.6, 0.9, 2.8]]);
    wall('x', -9, 9, Z(29), UP, 2.8, M.plaster);
    for (const x of [-9, 9]) wall('z', zb0, zb1, x, UP, 2.8, M.plaster, [x === X(9) ? udoor(Z(22.2), 2) : uwin(Z(24))]);
    addBox(0, Z(25), 19, 9, 0.4, ROOF, M.roof); gable(0, Z(25), 19, 9, ROOF + 0.4);
    // balcony along the front and the outside stair that climbs to it past the ground-floor windows
    addBox(X(-3.3), Z(19.85), 11.8, 1.9, 0.3, UP - 0.3, M.timber);
    addBox(X(-3.3), Z(19), 11.8, 0.12, 1, UP, M.timber);
    stairs(X(8.6), Z(19.85), -s, 0, 6, 0, M.step, UP / 6, 1, 1.9);
    crate(X(4), Z(26), UP, 1.2);
    trim('x', -9, 9, Z(21), 0, UP, [[0, 2.4, 0, 2.6]], -s); trim('x', -9, 9, Z(29), 0, UP, [win(X(4))], s); trim('x', -9, 9, Z(21), UP, 2.8, [udoor(X(-5)), [0, 2.6, 0.9, 2.8], [X(5), 2.6, 0.9, 2.8]], -s);
    for (const x of [-9, 9]) { trim('z', zb0, zb1, x, 0, UP, [[Z(25), 2.2, 0, 2.6]], Math.sign(x)); trim('z', zb0, zb1, x, UP, 2.8, [x === X(9) ? udoor(Z(22.2), 2) : uwin(Z(24))], Math.sign(x)); }
    frame(-9, 9, zb0 - 0.2, zb1 + 0.2, ROOF);
    for (const x of [-2, 2.4]) lantern(X(x), Z(20.8), 2.35, 0, -s);
  }

  // ---------- the old town wall: a wall walk at UP with a gatehouse over an archway (s = -1 north-west, s = 1 south-east) ----------
  for (const s of [-1, 1]) {
    const X = v => s * v, Z = v => s * v, seg = (a, b) => addBox(X((a + b) / 2), Z(22), b - a, 2.8, UP, 0, M.stone);
    seg(9.2, 19); seg(22, 29.6);
    addBox(X(30.8), Z(22), 2.4, 2.8, 0.3, UP - 0.3, M.stone); // low arch over the lane along the boundary
    // the gatehouse: a 3 m archway 4.4 m long under a guard room with doors onto both stretches of the wall walk
    for (const g of [18.8, 22.2]) addBox(X(g), Z(22), 0.4, 4.4, UP, 0, M.stone);
    const [gx0, gx1] = sort(X(17.6), X(23.4)), [gz0, gz1] = sort(Z(19.8), Z(24.2));
    slab(gx0, gx1, gz0, gz1, UP, M.stone);
    wall('x', gx0, gx1, Z(20), UP, 2.8, M.stone, [uwin(X(20.5))]); wall('x', gx0, gx1, Z(24), UP, 2.8, M.stone, [uwin(X(20.5))]);
    for (const x of [17.8, 23.2]) wall('z', gz0 + 0.4, gz1 - 0.4, X(x), UP, 2.8, M.stone, [udoor(Z(22), 2)]);
    addBox(X(20.5), Z(22), 6.4, 5, 0.3, ROOF, M.slate); gable(X(20.5), Z(22), 6.4, 5, ROOF + 0.3, M.slate);
    // battlements on the outer edge, open where the outside stair arrives
    for (const [a, b] of [[23.4, 32], [14.4, 17.6], [9.2, 11.6]]) addBox(X((a + b) / 2), Z(23.25), b - a, 0.3, 0.9, UP, M.stone);
    stairs(X(13), Z(29.6), 0, -s, 6, 0, M.step, ...FLIGHT); // from the yard outside the wall up onto the wall walk
  }
  stairs(26, 15.4, 0, 1, 6, 0, M.step, ...FLIGHT); // south-east wall walk from the street behind the market

  // ---------- west: the row houses ----------
  // north house of the row: against the town wall, door onto the wall walk, bridge over the alley to the inn
  house(-29.4, -23.8, -20.4, -1.8, M.plaster2,
    { e: [door(-15), door(-4)], w: [door(-17)] },
    { n: [udoor(-26.5)], s: [udoor(-26.5)], e: [uwin(-15), udoor(-7)], w: [uwin(-17)] },
    [-29.4, -27, -14.1, -8]);
  stairs(-28.1, -8, 0, -1, 6, 0, M.step, ...FLIGHT);
  addBox(-26.95, -11.05, 0.1, 6.1, 1, UP, M.timber);
  // south house of the row: bridge over the alley onto the garden terrace
  house(-29.4, -23.8, 1.8, 18.8, M.plaster3,
    { e: [door(4.5), door(16)], w: [door(17)] },
    { n: [udoor(-26.5)], s: [uwin(-26.5)], e: [uwin(7), udoor(14.5)], w: [uwin(15)] },
    [-29.4, -27, 8, 14.1]);
  stairs(-28.1, 8, 0, 1, 6, 0, M.step, ...FLIGHT);
  addBox(-26.95, 11.05, 0.1, 6.1, 1, UP, M.timber);
  // the room over the covered passage that joins the two upstairs; the passage below links the alley to the boundary lane
  slab(-29.4, -23.8, -1.8, 1.8, UP, M.timber);
  for (const x of [-29.4, -23.8]) wall('z', -1.6, 1.6, x, UP, ROOF - UP, M.plaster4, [[0, 1.4, 1, 2.8]]);
  addBox(-26.6, 0, 6.4, 3.6, 0.3, ROOF, M.roof); gable(-26.6, 0, 6.4, 3.6, ROOF + 0.3);

  // the inn on the square: stairs inside, a balcony over the square (jump pad up to it), a bridge west to the row
  house(-18.8, -12.2, -16.8, -5.2, M.plaster4,
    { w: [door(-7.5)], e: [door(-7)], s: [door(-15.5)] },
    { w: [udoor(-7)], e: [udoor(-13), uwin(-7.5)], n: [uwin(-15.5)], s: [uwin(-14.5)] },
    [-18.8, -16.4, -15.4, -9.4]);
  stairs(-17.5, -15.4, 0, 1, 6, 0, M.step, ...FLIGHT);
  addBox(-16.35, -12.4, 0.1, 6, 1, UP, M.timber);
  addBox(-11.1, -13, 1.8, 5, 0.3, UP - 0.3, M.timber); addBox(-10.25, -13, 0.1, 5, 1, UP, M.timber);
  pad(-6, -13.5, -11.2, -13, UP, 0, 3);
  // plank bridges over the alley
  addBox(-21.3, -7, 4.6, 2, 0.3, UP - 0.3, M.timber); addBox(-21.3, 14.5, 4.6, 2, 0.3, UP - 0.3, M.timber);

  // the garden terrace (top at UP) with a vaulted tunnel under it: north-south from the cross street to the south-west
  // yard, with a branch east onto the square. Stairs from the square, a landing to the south house's balcony.
  addBox(-18, 11.5, 2, 13, UP, 0, M.stone);
  addBox(-13, 7.5, 2, 5, UP, 0, M.stone); addBox(-13, 15.5, 2, 5, UP, 0, M.stone);
  slab(-17, -14, 5, 18, UP, M.stone); slab(-14, -12, 10, 13, UP, M.stone);
  addBox(-15.5, 5.15, 7, 0.3, 0.7, UP, M.stone); // parapet over the tunnel mouth
  stairs(-6.4, 16, -1, 0, 6, 0, M.step, ...FLIGHT);
  slab(-12.4, -9, 17.6, 20.8, UP, M.timber);
  for (const [x, z, w, d] of [[-15.5, 8, 3, 0.8], [-17.6, 12, 0.8, 2.4], [-14, 13.4, 2.6, 0.8]]) { solid(x, z, w, d, 1, UP); bush(x, z, w, d, 1, UP); }
  const tree = new THREE.Mesh(crownGeo(1.9, 90), leaves('ot_leaf', 0xffffff)); tree.position.set(-15.5, UP + 3.5, 10.6); tree.castShadow = tree.receiveShadow = true; world.add(tree);
  addBox(-15.5, 10.6, 0.35, 0.35, 2.6, UP, M.timber);

  // ---------- east: covered market hall, roof at 4.5 ----------
  wall('z', -14, 14, 13, 0, 4.2, M.hall, [[-9, 2.4, 0, 3], [-3, 2.4, 0, 3], [3, 2.4, 0, 3], [9, 2.4, 0, 3]]);
  wall('z', -14, 14, 28, 0, 4.2, M.hall, [[-6, 2.4, 0, 3]]);
  wall('x', 13.2, 27.8, -14, 0, 4.2, M.hall, [[20.5, 2.6, 0, 3]]); wall('x', 13.2, 27.8, 14, 0, 4.2, M.hall, [[20.5, 2.6, 0, 3]]);
  slab(12.8, 28.2, -14.2, 14.2, 4.5, M.roof);
  for (const z of [-10, -2.5, 5]) box(17.5, z, 1, 3.5, 1.1);
  for (const z of [-6, 1.5, 9.5]) box(23.5, z, 1, 3.5, 1.1);
  for (const z of [-7, 7]) addBox(20.5, z, 0.6, 0.6, 4.2, 0, M.stone);
  addBox(13.2, -8.5, 0.4, 5, 0.9, 4.5, M.hall); addBox(13.2, 8.5, 0.4, 5, 0.9, 4.5, M.hall); // low wall at the roof's edge
  for (const [x, z] of [[18, -4], [24, 6]]) addBox(x, z, 1.4, 1.4, 1.6, 4.5, M.stone); // chimneys
  addBox(29.9, 1.4, 3.4, 2.8, 0.3, 4.2, M.timber); // landing at the top of the back stairs
  stairs(29.9, 10, 0, -1, 9, 0, M.step, 0.5, 0.8, 2);
  pad(9.5, -12.5, 17, -12.5, 4.5);

  const doors = [-9, -3, 3, 9].map(z => [z, 2.4, 0, 3]);
  trim('z', -14, 14, 13, 0, 4.2, doors, -1); trim('z', -14, 14, 28, 0, 4.2, [[-6, 2.4, 0, 3]], 1); for (const k of [-1, 1]) trim('x', 13, 28, 14 * k, 0, 4.2, [[20.5, 2.6, 0, 3]], k);
  for (const [z, , ] of doors) { // striped awnings over the stalls' doors, above head height
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.025, 0.47), plain(i % 2 ? 'ot_cloth1' : 'ot_cloth0', { color: i % 2 ? 0xd9d2c0 : 0x7c2f26, roughness: 0.95 })); c.position.set(12.27, 3.3, z - 1.175 + i * 0.47); c.rotation.z = 0.36; c.castShadow = c.receiveShadow = true; world.add(c); }
    lantern(12.8, z + 3 > 10 ? -11.5 : z + 3, 2.7, -1, 0);
  }

  // ---------- the bell tower (north-east, against the town wall) ----------
  // two flights inside: up to a room at 4.5 with a bridge onto the market roof, then up to the open belfry at 8.5
  wall('x', 19.8, 28.2, -23.6, 0, 4.5, M.stone, [[23.2, 2.2, 0, 2.6]]);
  wall('z', -32, -23.8, 20, 0, 4.5, M.stone, [[-27.5, 2.2, 0, 2.6]]); wall('z', -32, -23.8, 28, 0, 4.5, M.stone);
  slab(20.2, 27.8, -32, -23.8, 4.5, M.timber, [25.4, 27.8, -30.3, -23.8]);
  stairs(26.6, -24.9, 0, -1, 9, 0, M.step, 0.5, 0.6, 2);
  addBox(25.35, -27.05, 0.1, 6.5, 1, 4.5, M.timber);
  wall('x', 19.8, 28.2, -23.6, 4.5, 4, M.stone, [udoor(24), win(21.5)]); wall('x', 19.8, 28.2, -31.8, 4.5, 4, M.stone);
  wall('z', -31.6, -23.8, 20, 4.5, 4, M.stone, [win(-27.5)]); wall('z', -31.6, -23.8, 28, 4.5, 4, M.stone);
  stairs(21.4, -30.4, 0, 1, 8, 4.5, M.step, 0.5, 0.6, 2);
  slab(19.8, 28.2, -32, -23.4, 8.5, M.stone, [20.2, 22.6, -31.6, -25.6]);
  // belfry: walled up on the sides by the town wall (so nobody can leap from it onto the wall), waist-high toward the town
  addBox(24, -31.8, 8.4, 0.4, 3, 8.5, M.stone); addBox(28, -27.7, 0.4, 8.2, 3, 8.5, M.stone);
  addBox(24, -23.6, 8.4, 0.4, 1, 8.5, M.stone); addBox(20, -27.7, 0.4, 8.2, 1, 8.5, M.stone);
  for (const x of [20.3, 27.7]) addBox(x, -23.9, 1, 1, 3, 8.5, M.stone);
  addBox(24, -27.7, 9, 9, 0.4, 11.5, M.stone);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(6.4, 6, 4), M.slate);
  spire.rotation.y = Math.PI / 4; spire.position.set(24, 14.9, -27.7); spire.castShadow = true; world.add(spire);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 1.2, 14), M.bell); bell.position.set(25.2, 10.7, -28.2); world.add(bell);
  for (const [x, z, ry] of [[24, -23.38, 0], [19.58, -27.7, -Math.PI / 2]]) { // clock faces
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), M.face); f.position.set(x, 7.7, z); f.rotation.y = ry; world.add(f);
    for (const [len, a] of [[0.55, 0.4], [0.4, 2.1]]) {
      const h = new THREE.Mesh(new THREE.PlaneGeometry(0.08, len), M.hands);
      h.rotation.z = a; h.position.set(-Math.sin(a) * len / 2, Math.cos(a) * len / 2, 0.01); f.add(h);
    }
  }
  // the bridge from the tower room to the market roof
  addBox(24, -18.8, 2.4, 9.2, 0.3, 4.2, M.timber);
  for (const x of [22.85, 25.15]) addBox(x, -18.8, 0.1, 9.2, 1, 4.5, M.timber);

  // ---------- yards and cover ----------
  addBox(-25, 29.6, 6, 0.4, 2.4, 0, M.timber); addBox(-27.8, 27.2, 0.4, 4.4, 2.4, 0, M.timber); // stable walls in the south-west yard
  for (const [x, z, s] of [[-28, -28, 1.4], [-17, -29, 1.6], [15, -27, 1.6], [12, -18.5, 1.4],
    [24, 28, 1.6], [17, 27.5, 1.4], [-16, 25, 1.6]]) crate(x, z, 0, s);
  for (const [x, z, w, d] of [[-22, -28, 3, 1.4], [16, -21, 1.4, 3], [21, 27, 3, 1.4], [-21, 25.5, 1.4, 3]]) box(x, z, w, d, 1.1); // cases
  addBox(-14, 22, 1.8, 1.8, 0.9, 0, M.block); // well

  // flags strung across the square between the two tall houses
  const flags = [0x8c2f28, 0xc9a24a, 0x33505e, 0xd8d0bd].map((c, i) => plain('ot_flag' + i, { color: c, side: THREE.DoubleSide, roughness: 0.95 })), flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.42, 0], 3)); flag.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); flag.computeVertexNormals();
  for (const [x0, x1] of [[-7, 6], [6.5, -5]]) {
    const at = k => new THREE.Vector3(x0 + (x1 - x0) * k, 7.4 - 5.2 * k * (1 - k), -20.5 + 41 * k), N = 44, dir = Math.atan2(x1 - x0, 41);
    for (let i = 0; i < N; i++) { const p = at((i + 0.5) / N), q = at(i / N), r = at((i + 1) / N), f = new THREE.Mesh(flag, flags[i % 4]); f.position.copy(p); f.rotation.set(rand(-0.25, 0.25), dir + Math.PI / 2, 0, 'YXZ'); f.castShadow = true; world.add(f); const c = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, q.distanceTo(r)), M.iron); c.position.copy(q).add(r).multiplyScalar(0.5); c.lookAt(r); world.add(c); }
  }
  // the woods outside the wall
  const bark = surface('ot_bark', 'planks', { tile: 1.2, tint: 0x9a8a78 }), crowns = [11, 29, 47].map(k => crownGeo(2.9, 64, k)), leaf = [0xffffff, 0xd9e0b8, 0xb8c79a].map((c, i) => leaves('ot_tree' + i, c)), trunk = new THREE.CylinderGeometry(0.22, 0.42, 5, 8);
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * Math.PI * 2 + rand(-0.06, 0.06), r = rand(40, 60), k = rand(1, 1.7), x = Math.cos(a) * r, z = Math.sin(a) * r, t = new THREE.Mesh(trunk, bark), l = new THREE.Mesh(crowns[i % 3], leaf[(i * 7) % 3]);
    t.position.set(x, 2.4, z); l.position.set(x, 4.2 + k * 1.6, z); l.scale.set(k, k * rand(1, 1.25), k); l.rotation.y = rand(0, 6); l.castShadow = t.castShadow = true; world.add(t, l);
  }
  return { sky: 0xa8d8ea, fog: [45, 120], look: 'day',
    spawns: [[0, -15], [0, 15], [-28, -30.5], [-13, -31], [14, -30.5], [29, -21], [-30.8, -10], [-21.3, -12], [-26.6, 0], [-15.5, 0],
      [-21.3, 10], [-15.5, 11.5], [-28, 22.5], [-17, 29], [20.5, -2.5], [17, 17.5], [28.5, 28], [16, 30.6], [6, 0], [-6, -3], [30.5, -8]] };
}
