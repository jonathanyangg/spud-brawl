// The loot chest: a hard-sided field stores case, 1.1 x 0.72 x 0.7, latches toward -z, the lid hinged along the back.
//   chestParts() -> { base, lid, light }: light is the amber strip that shows it hasn't been opened
import * as THREE from 'three';
import { C, kit } from './propkit.js';

let made = null;
const W = 1.1, D = 0.7, H = 0.48;
function build(shell, rib) {
  const b = kit(), l = kit();
  // the body: ribbed walls, steel corners, skids and a foam tray inside
  b.round(shell, W - 0.04, H - 0.04, D - 0.04, 0.035, 0, H / 2 + 0.02, 0).box(rib, W, 0.05, D, 0, H - 0.015, 0).box(rib, W, 0.045, D, 0, 0.075, 0);
  for (const s of [-1, 1]) {
    for (const x of [-0.47, -0.235, 0, 0.235, 0.47]) if (s > 0 || Math.abs(x) > 0.3) b.round(rib, 0.06, H - 0.12, 0.03, 0.01, x, H / 2 + 0.01, s * (D / 2 - 0.012));
    for (const z of [-0.22, 0.22]) b.round(rib, 0.03, H - 0.12, 0.06, 0.01, s * (W / 2 - 0.012), H / 2 + 0.01, z);
    b.box(C.black, 0.12, 0.05, D - 0.06, s * 0.36, 0.025, 0); // skids
    for (const z of [-1, 1]) { const x = s * (W / 2 - 0.045), q = z * (D / 2 - 0.045); b.round(C.steel, 0.1, 0.1, 0.1, 0.02, x, 0.09, q).round(C.steel, 0.1, 0.07, 0.1, 0.02, x, H - 0.025, q); for (const y of [0.09, H - 0.025]) b.cyl(C.dark, 0.012, 0.012, 0.008, x, y, z * (D / 2 + 0.006), Math.PI / 2, 0, 0, 8); }
    b.box(C.dark, 0.012, 0.13, 0.26, s * (W / 2 - 0.004), 0.3, 0); // handle plate and its folding grip
    b.rod(C.steel, [s * (W / 2 + 0.008), 0.33, -0.1], [s * (W / 2 + 0.03), 0.25, -0.1], 0.008).rod(C.steel, [s * (W / 2 + 0.008), 0.33, 0.1], [s * (W / 2 + 0.03), 0.25, 0.1], 0.008).rod(C.rubber, [s * (W / 2 + 0.03), 0.25, -0.105], [s * (W / 2 + 0.03), 0.25, 0.105], 0.015, 8);
    b.round(C.steel, 0.09, 0.12, 0.022, 0.006, s * 0.33, H - 0.08, -D / 2 - 0.005).box(C.dark, 0.05, 0.05, 0.012, s * 0.33, H - 0.095, -D / 2 - 0.018); // latch bodies
  }
  b.cloth(0x1a1b1c, new THREE.BoxGeometry(W - 0.09, 0.012, D - 0.09), 0, H + 0.012, 0);
  b.cloth(0x0b0c0c, new THREE.BoxGeometry(0.72, 0.012, 0.13), -0.08, H + 0.014, -0.12).cloth(0x0b0c0c, new THREE.BoxGeometry(0.13, 0.012, 0.2), 0.1, H + 0.0145, 0.02).cloth(0x0b0c0c, new THREE.BoxGeometry(0.24, 0.012, 0.17), -0.33, H + 0.0142, 0.15).cloth(0x0b0c0c, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 14), 0.37, H + 0.0144, 0.15);
  b.label('supply', 0.52, 0.17, 0, 0.27, -D / 2 + 0.018, 0, Math.PI, 0).label('serial', 0.28, 0.047, 0, 0.145, -D / 2 + 0.018, 0, Math.PI, 0);
  // the lid, about its hinge at (0, 0.5, 0.35)
  l.round(shell, W - 0.02, 0.19, D - 0.02, 0.04, 0, 0.115, -0.35).box(rib, W, 0.045, D, 0, 0.034, -0.35);
  // inside the lid: quilted padding under two webbing straps, and the packing list
  l.cloth(0x3c4030, new THREE.BoxGeometry(W - 0.09, 0.012, D - 0.09), 0, 0.009, -0.35);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) l.cloth(0x484c39, new THREE.SphereGeometry(0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.98, 0.16, 0.98), (i - 2) * 0.198, 0.004, -0.35 + (j - 1) * 0.198, Math.PI);
  for (const x of [-0.3, 0.3]) l.cloth(0x7a7050, new THREE.BoxGeometry(0.05, 0.01, D - 0.1), x, -0.014, -0.35).box(C.steel, 0.07, 0.012, 0.045, x, -0.018, -0.22);
  l.cloth(0xcfc7ae, new THREE.BoxGeometry(0.26, 0.004, 0.34), 0, -0.014, -0.35).label('warn', 0.1, 0.1, 0, -0.0175, -0.44, Math.PI / 2, 0, Math.PI).label('list', 0.22, 0.15, 0, -0.0175, -0.29, Math.PI / 2, 0, Math.PI);
  for (const x of [-0.44, 0.44]) l.round(rib, 0.07, 0.03, D - 0.12, 0.01, x, 0.208, -0.35);
  for (const s of [-1, 1]) {
    for (const z of [0.04, 0.66]) l.round(C.steel, 0.1, 0.08, 0.1, 0.02, s * (W / 2 - 0.045), 0.17, -z);
    l.round(C.steel, 0.07, 0.075, 0.022, 0.006, s * 0.33, 0.045, -D - 0.005).box(C.steel, 0.02, 0.1, 0.012, s * 0.33, -0.01, -D - 0.017).cyl(C.dark, 0.022, 0.022, 0.2, s * 0.3, 0.012, 0.006, 0, 0, Math.PI / 2, 10);
  }
  l.label('spud', 0.36, 0.36, 0, 0.2115, -0.35, -Math.PI / 2, 0, Math.PI).label('hazard', 0.42, 0.05, 0, 0.12, -D + 0.008, 0, Math.PI, 0);
  return { base: b.done(), lid: l.done() };
}
// Distant cases keep the same footprint, latch colour, beam and working hinge.
// Don't draw individual screws and padding across the bay.
function distant(shell, rib) {
  const base = kit().box(shell, W, H, D, 0, H / 2, 0)
    .box(rib, W + 0.01, 0.046, D + 0.01, 0, 0.072, 0);
  const lid = kit().box(shell, W, 0.19, D, 0, 0.115, -D/2)
    .box(rib, W, 0.04, D, 0, 0.02, -D/2);
  for (const x of [-0.33, 0.33]) base.box(C.steel, 0.09, 0.12, 0.022, x, H - 0.08, -D/2 - 0.005);
  return { base: base.done(), lid: lid.done() };
}
// the strip of light under the lid, and the pull in the middle
function strip() { const k = kit(); k.box(0xffffff, W - 0.18, 0.018, 0.012, 0, H - 0.015, -D / 2 - 0.004).box(0xffffff, 0.012, 0.018, D - 0.18, -W / 2 - 0.004, H - 0.015, 0).box(0xffffff, 0.012, 0.018, D - 0.18, W / 2 + 0.004, H - 0.015, 0).box(0xffffff, 0.1, 0.05, 0.014, 0, H - 0.07, -D / 2 - 0.004); return k.done().children[0].geometry; }
export const chestLight = new THREE.MeshStandardMaterial({ color: 0x3a2508, emissive: 0xffa42a, emissiveIntensity: 1.6, roughness: 0.4 }), airLight = new THREE.MeshStandardMaterial({ color: 0x3a1404, emissive: 0xff5a14, emissiveIntensity: 2.2, roughness: 0.4 }), chestSpent = new THREE.MeshStandardMaterial({ color: 0x24211c, roughness: 0.7 });
// air: the supply drop's crate, in orange and tan
export function chestParts(air = false) {
  made ||= { strip: strip(), field: build(C.olive, 0x4a5236) }; if (air) made.air ||= build(0x8f8462, C.orange);
  const m = air ? made.air : made.field, light = new THREE.Mesh(made.strip, air ? airLight : chestLight), lid = new THREE.Group(); lid.position.set(0, 0.5, 0.35); lid.add(m.lid.clone());
  const far = m.far ??= air ? distant(0x8f8462, C.orange) : distant(C.olive, 0x4a5236);
  const base = m.base.clone(), low = far.base.clone(), lowLid = far.lid.clone();
  low.visible = lowLid.visible = false;
  lid.add(lowLid);
  return { base, low, lid, light };
}
