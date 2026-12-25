// Where the squad lines up in the online lobby: a supply hangar, built the first time someone opens a lobby
import * as THREE from 'three';
import { chestParts } from './chest.js';
import { C, kit } from './propkit.js';
import { surface } from './surfaces.js';

export function hangar(scene) {
  const add = (geo, m, x, y, z, rx = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.x = rx; scene.add(q); return q; };
  const laid = (w, h, t) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / t, uv.getY(i) * h / t); return g; };
  add(laid(44, 30, 3), surface('hg_floor', 'cfloor', { tile: 3, tint: 0xb9b6ae, rough: 0.85 }), 0, 0, -3, -Math.PI / 2);
  add(laid(44, 9, 2), surface('hg_wall', 'ribs', { tile: 2, tint: 0x59636a, metal: 0.3 }), 0, 4.5, -9);
  const k = kit();
  for (let x = -22.5; x <= 22.5; x += 5) { k.box(C.dark, 0.3, 9, 0.36, x, 4.5, -8.8).box(0x2a2d30, 0.5, 0.4, 0.6, x, 0.2, -8.8); }
  k.box(C.dark, 44, 0.3, 0.3, 0, 5.6, -8.75).box(C.amber, 44, 0.1, 0.02, 0, 1.25, -8.72);
  for (const x of [-2.6, 2.6]) k.box(C.amber, 0.1, 0.006, 12, x, 0.004, -2.5); // lane lines on the floor
  k.label('spud', 2.4, 2.4, 0, 3.6, -8.8).label('drop', 3.6, 0.68, 0, 2, -8.8);
  // shelving with stores on it
  for (const s of [-1, 1]) {
    const x0 = s * 6.4; for (const a of [-1.5, 1.5]) for (const z of [-7.9, -6.9]) k.box(C.blue, 0.09, 3.6, 0.09, x0 + a, 1.8, z);
    for (const y of [0.35, 1.55, 2.75]) { k.box(C.amber, 3.1, 0.1, 0.08, x0, y, -6.88).box(C.dark, 3.05, 0.05, 1, x0, y + 0.04, -7.4); for (const [a, w, h, c] of [[-1, 0.8, 0.6, C.olive], [-0.1, 0.7, 0.45, C.tan], [0.85, 0.9, 0.7, C.drab]]) k.round(c, w, h, 0.75, 0.03, x0 + a, y + 0.07 + h / 2, -7.4).label(y > 1 ? 'supply' : 'serial', w * 0.8, w * (y > 1 ? 0.25 : 0.13), x0 + a, y + 0.07 + h / 2, -7.022); }
  }
  const g = k.done(); g.traverse(o => { o.castShadow = false; }); scene.add(g);
  for (const [x, y, z, r] of [[-4.1, 0, -3.6, 0.35], [-5.3, 0, -3.9, -0.15], [-4.6, 0.72, -3.8, 0.1], [4.2, 0, -3.4, -0.4], [5.4, 0, -4, 0.2]]) { const c = chestParts(), q = new THREE.Group(); q.add(c.base, c.lid, c.light); q.position.set(x, y, z); q.rotation.y = Math.PI + r; scene.add(q); }
}
