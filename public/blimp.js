// The battle royale airship: a 26 m patrol blimp that flies nose first along -z. Only for show: nothing collides with it
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Q } from './quality.js';

const L = 13, R = 3.7, V = (x, y, z) => new THREE.Vector3(x, y, z);
// the hull's radius at z: a round nose, fattest two fifths of the way back, then a long taper
const hullR = z => { const t = (z + L) / (2 * L); return t < 0.4 ? R * Math.sqrt(Math.max(0, 1 - ((0.4 - t) / 0.4) ** 2)) : R * Math.max(0, 1 - ((t - 0.4) / 0.6) ** 2) ** 0.75; };
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const draw = (w, h, fn, color = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; };

const GORES = 16, RINGS = 13; // strips of fabric round the hull, and the welds across them
// the picture wraps from the belly (left edge) over the top (middle) and back; the nose is at the bottom
function hullPaint(g, W, H) {
  const r = dice(41), at = z => H - (z + L) / (2 * L) * H;
  const base = g.createLinearGradient(0, 0, W, 0); for (const [k, c] of [[0, '#686e72'], [0.13, '#747a7e'], [0.2, '#a3a7a8'], [0.5, '#b4b7b6'], [0.8, '#a3a7a8'], [0.87, '#747a7e'], [1, '#686e72']]) base.addColorStop(k, c);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < GORES; i++) for (let j = 0; j < RINGS; j++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,24,28' : '255,252,240'},${r() * 0.055})`; g.fillRect(i * W / GORES, j * H / RINGS, W / GORES, H / RINGS); } // no two panels quite match
  for (let i = 0; i < 900; i++) { const x = r() * W, y = r() * H, n = 20 + r() * 90; g.fillStyle = `rgba(${r() < 0.6 ? '52,50,44' : '240,240,235'},${r() * 0.05})`; g.fillRect(x, y, 1 + r() * 3, n); }
  for (const s of [0, 1]) for (let i = 0; i < 26; i++) { // rain has run down the flanks
    const x = s ? W * (0.74 + r() * 0.14) : W * (0.12 + r() * 0.14), y = r() * H, n = 30 + r() * 70, q = g.createLinearGradient(x, 0, x + (s ? n : -n), 0); q.addColorStop(0, 'rgba(48,46,40,.2)'); q.addColorStop(1, 'rgba(48,46,40,0)'); g.fillStyle = q; g.fillRect(s ? x : x - n, y, n, 1 + r() * 3);
  }
  g.fillStyle = 'rgba(38,42,46,.55)'; for (let i = 0; i <= GORES; i++) g.fillRect(i * W / GORES - 1, 0, 2, H);
  g.fillStyle = 'rgba(38,42,46,.3)'; for (let j = 1; j < RINGS; j++) g.fillRect(0, j * H / RINGS - 1, W, 2);
  g.fillStyle = 'rgba(255,255,255,.14)'; for (let i = 0; i <= GORES; i++) g.fillRect(i * W / GORES + 1, 0, 1, H);
  for (const u of [0.18, 0.82]) for (let z = -7; z <= 6; z += 1.625) { g.fillStyle = 'rgba(70,75,79,.8)'; g.beginPath(); g.ellipse(u * W, at(z), 13, 9, 0, 0, 7); g.fill(); g.fillStyle = '#33383b'; g.fillRect(u * W - 3, at(z) - 2, 6, 4); } // patches the handling lines tie to
  for (const [u, turn] of [[0.29, 1], [0.71, -1]]) { // the same markings on both flanks
    g.save(); g.translate(u * W, at(-1.6)); g.rotate(turn * Math.PI / 2); g.fillStyle = 'rgba(36,41,45,.9)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${H * 0.082}px "Barlow Condensed","Arial Narrow",sans-serif`; g.fillText('SPUD BRAWL', 0, 0, H * 0.4);
    g.font = `600 ${H * 0.026}px "Barlow Condensed","Arial Narrow",sans-serif`; g.fillText('AIR DROP WING  ·  SB-07', 0, H * 0.06, H * 0.34);
    g.fillStyle = 'rgba(176,132,40,.9)'; g.fillRect(-H * 0.2, H * 0.082, H * 0.4, 5); g.restore();
  }
  g.globalAlpha = 0.45; for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.5 ? '#8d9294' : '#b9bcba'; g.fillRect(W * (0.2 + r() * 0.6), at(-7 + r() * 11), 1 + r() * 6, 1 + r() * 2); } g.globalAlpha = 1; // worn paint
}
function hullBump(g, W, H) { // fabric pulled tight between the seams
  for (let i = 0; i < GORES; i++) { const x = i * W / GORES, w = W / GORES, q = g.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, '#383838'); q.addColorStop(0.16, '#9a9a9a'); q.addColorStop(0.5, '#c4c4c4'); q.addColorStop(0.84, '#9a9a9a'); q.addColorStop(1, '#383838'); g.fillStyle = q; g.fillRect(x, 0, w + 1, H); }
  g.fillStyle = 'rgba(60,60,60,.5)'; for (let j = 1; j < RINGS; j++) g.fillRect(0, j * H / RINGS - 1, W, 2);
}
function panelPaint(g, S) { // a metre of painted metal skin
  const r = dice(9); g.fillStyle = '#c9cccd'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.6 ? '30,32,34' : '255,255,255'},${r() * 0.09})`; g.fillRect(r() * S, r() * S, 1 + r() * 5, 1 + r() * 22); }
  g.fillStyle = 'rgba(20,22,24,.6)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S);
  g.fillStyle = 'rgba(20,22,24,.45)'; for (let k = 10; k < S; k += 20) { g.fillRect(k, 7, 3, 3); g.fillRect(7, k, 3, 3); }
}

export function blimpMesh() {
  const std = o => new THREE.MeshStandardMaterial(o), fine = Q.maps !== false;
  const skin = draw(256, 256, panelPaint), M = {
    hull: std({ map: draw(1024, 1024, hullPaint), roughness: 0.58, ...(fine ? { bumpMap: draw(512, 256, hullBump, false), bumpScale: 2.2 } : {}) }),
    fin: std({ map: skin, color: 0x8d9397, roughness: 0.62 }), flap: std({ map: skin, color: 0x5c6367, roughness: 0.6 }), cabin: std({ map: skin, color: 0x6d757a, roughness: 0.5, metalness: 0.25 }),
    dark: std({ color: 0x23272a, roughness: 0.6, metalness: 0.4 }), glass: std({ color: 0x10181e, roughness: 0.08, metalness: 0.6 }), white: std({ color: 0xc9ccca, roughness: 0.4 }),
    warm: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), red: new THREE.MeshBasicMaterial({ color: 0xff3020 }), green: new THREE.MeshBasicMaterial({ color: 0x30ff70 }),
  };
  const parts = new Map(), add = (m, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); if (!parts.has(m)) parts.set(m, []); parts.get(m).push(geo.index ? geo.toNonIndexed() : geo); };
  const box = (m, w, h, d, x, y, z, rx, ry, rz) => add(m, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  // a flat outline [z, y] with rounded edges, `w` wide, centred on x = 0
  const plate = (pts, w, bevel) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 }); g.translate(0, 0, -w / 2 + bevel); g.rotateY(-Math.PI / 2); return g; };
  const rod = (m, a, b, r) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); add(m, g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };

  // the hull
  const pts = []; for (let i = 0; i <= 44; i++) { const z = -L * Math.cos(i / 44 * Math.PI); pts.push(new THREE.Vector2(Math.max(0.001, hullR(z)), z)); }
  const hull = new THREE.LatheGeometry(pts, 56), hp = hull.attributes.position, hu = hull.attributes.uv; for (let i = 0; i < hp.count; i++) hu.setY(i, (hp.getY(i) + L) / (2 * L));
  hull.rotateX(Math.PI / 2); add('hull', hull);
  // the nose: battens that keep it from caving in, and the mooring cone
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, c = []; for (let k = 0; k <= 6; k++) { const z = -L + 0.03 + k * k * 0.036, r = hullR(z) + 0.02; c.push(V(Math.cos(a) * r, Math.sin(a) * r, z - 0.02)); } add('dark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 8, 0.035, 5)); }
  add('dark', new THREE.CylinderGeometry(0.16, 0.5, 0.35, 20), 0, 0, -L - 0.08, -Math.PI / 2); add('white', new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), 0, 0, -L - 0.4, Math.PI / 2);
  for (const s of [-1, 1]) rod('dark', V(s * 0.3, -0.4, -L + 0.1), V(s * 0.5, -4.6, -L + 1.3), 0.018); // mooring lines
  // four tail fins in an X, each with a hinged flap and bracing wires
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, turn = g => g.rotateZ(a), out = (r, z, side = 0) => V(0, r, z).add(V(side, 0, 0)).applyAxisAngle(V(0, 0, 1), a);
    add('fin', turn(plate([[6.7, 2.2], [9.1, 5.1], [10.5, 5.1], [10.5, 0.9]], 0.26, 0.09))); add('flap', turn(plate([[10.72, 1.2], [10.72, 5.05], [11.8, 4.85], [12, 1.5]], 0.2, 0.08)));
    for (const y of [2, 3.2, 4.4]) { const g = new THREE.BoxGeometry(0.34, 0.12, 0.42); g.translate(0, y, 10.62); add('dark', turn(g)); }
    for (const s of [-1, 1]) rod('dark', out(3.9, 9.3, s * 0.1), out(hullR(8.6) * 0.72, 8.6, s * hullR(8.6) * 0.7), 0.016);
  }
  // the cabin
  add('cabin', plate([[-3.8, -3.3], [-4.3, -4.45], [-4.2, -5], [-3.4, -5.5], [1.8, -5.5], [3.1, -4.6], [3.4, -3.2]], 2.3, 0.2));
  box('dark', 1.5, 0.12, 5, 0, -5.72, -0.9);
  for (const s of [-1, 1]) {
    for (const z of [-3.35, -2.3, -1.25, -0.2]) { box('dark', 0.05, 0.92, 0.94, s * 1.15, -4.3, z); box('glass', 0.05, 0.78, 0.8, s * 1.17, -4.3, z); }
    box('dark', 0.05, 1.62, 1.12, s * 1.15, -4.62, 1.1); box('warm', 0.05, 0.1, 0.8, s * 1.18, -3.98, 1.1); box('cabin', 0.07, 1.62, 1, s * 1.22, -4.6, 2.02); box('dark', 0.05, 0.06, 2.3, s * 1.24, -3.76, 1.5); // the jump door, slid back
    box('dark', 0.5, 0.06, 1.1, s * 1.38, -5.48, 1.1); rod('white', V(s * 1.24, -5.2, 0.44), V(s * 1.24, -4.2, 0.44), 0.025); // step and grab rail
  }
  for (const x of [-0.72, 0, 0.72]) { box('dark', 0.68, 0.96, 0.05, x, -3.98, -4.24, -0.41); box('glass', 0.6, 0.86, 0.05, x, -3.98, -4.27, -0.41); }
  add('dark', new THREE.SphereGeometry(0.34, 18, 12), 0, -5.82, -3.2); add('glass', new THREE.SphereGeometry(0.13, 12, 8), 0, -5.88, -3.47); // camera turret
  add('white', new THREE.SphereGeometry(0.85, 24, 14).scale(1, 0.62, 1.5), 0, -hullR(5.6) - 0.02, 5.6); // radar dome
  for (const [x, z] of [[-0.45, -1.4], [0.4, 0.4]]) rod('dark', V(x, -5.5, z), V(x, -6.5, z + 0.25), 0.014);
  rod('dark', V(0, -5.6, 0.9), V(0, -6.2, 1.1), 0.07); add('dark', new THREE.TorusGeometry(0.2, 0.09, 8, 18), 0, -6.25, 1.1, 0, Math.PI / 2);
  // ducted fans on outriggers
  const duct = new THREE.LatheGeometry([[1.02, -0.5], [1.12, -0.42], [1.16, -0.2], [1.1, 0.5], [1.03, 0.5], [0.98, -0.1], [1.02, -0.5]].map(p => new THREE.Vector2(...p)), 36).rotateX(Math.PI / 2), FX = 2.75, FY = -4.35, FZ = 0.2;
  for (const s of [-1, 1]) {
    add('cabin', duct.clone(), s * FX, FY, FZ); add('dark', new THREE.CapsuleGeometry(0.22, 0.9, 6, 14).rotateX(Math.PI / 2), s * FX, FY, FZ + 0.2);
    for (const k of [0, 1, 2]) { const a = k / 3 * Math.PI * 2 + 0.52; rod('dark', V(s * FX, FY, FZ + 0.35), V(s * FX + Math.cos(a) * 1.05, FY + Math.sin(a) * 1.05, FZ + 0.35), 0.035); }
    box('cabin', 0.7, 0.14, 0.5, s * 1.42, FY, FZ + 0.1); rod('dark', V(s * 1.1, -5.2, FZ), V(s * 2.3, FY - 0.98, FZ), 0.045);
    add(s < 0 ? 'red' : 'green', new THREE.SphereGeometry(0.07, 10, 8), s * (FX + 1.18), FY, FZ - 0.1); // port red, starboard green
  }

  const g = new THREE.Group(); for (const [m, list] of parts) g.add(new THREE.Mesh(mergeGeometries(list), M[m]));
  const blade = []; for (let i = 0; i < 5; i++) blade.push(new THREE.BoxGeometry(0.16, 0.9, 0.03).rotateY(0.5).translate(0, 0.5, 0).rotateZ(i / 5 * Math.PI * 2));
  const prop = mergeGeometries(blade), blur = new THREE.CircleGeometry(0.97, 28), haze = new THREE.MeshBasicMaterial({ color: 0x3a4044, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }), props = [-1, 1].map(s => { const p = new THREE.Mesh(prop, M.dark); p.add(new THREE.Mesh(blur, haze)); p.position.set(s * FX, FY, FZ - 0.3); g.add(p); return p; });
  const lamp = new THREE.SphereGeometry(0.13, 10, 8), beacons = [[0, R + 0.08, -2.6, M.red], [0, -hullR(3.9) - 0.1, 3.9, M.red], [0, 0, L + 0.05, new THREE.MeshBasicMaterial({ color: 0xffffff })]].map(([x, y, z, m]) => { const b = new THREE.Mesh(lamp, m); b.position.set(x, y, z); g.add(b); return b; });
  g.userData = { props, beacons }; return g;
}
// each frame it's in the air: heading along (dx, dz), swaying a little, fans turning and beacons flashing
export function flyBlimp(g, now, dx, dz) {
  g.rotation.set(Math.sin(now * 0.7) * 0.03, Math.atan2(-dx, -dz), Math.sin(now * 0.5) * 0.04);
  const { props, beacons } = g.userData; props.forEach((p, i) => { p.rotation.z = now * (i ? 23 : -23); });
  beacons.forEach((b, i) => { b.visible = (now * 0.9 + i * 0.45) % 1 < 0.14; });
}
