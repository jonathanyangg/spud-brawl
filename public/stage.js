// The menu's 3D stage: soldiers standing in front of drifting smoke, lit cold from behind with a fire off to one side.
// The main menu shows yours close up, the Operator screen all of them (drag to turn), and the online lobby everyone in
// the room. game.js draws it with the main renderer while one of those screens is up.
import * as THREE from 'three';
import { dropModel, hasModel, idleSoldier, topDetail } from './soldier.js';
import { soldierMesh } from './game.js';
import { Q } from './quality.js';
import { applyLook } from './skins.js';

export const ST = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(24, 1, 0.1, 60), men: new Map(), yaw: 0, spin: 0 };
const SKIN = [0xd9a47a, 0xb07a52, 0xe8b894, 0x7a4b2e, 0xf1c6a0];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// what the camera is easing toward. ox, oy: how far the picture is moved right and down, in screen heights
let goal = null, now = null, t = 0, built = false, bg = null;

const blobT = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 4, 64, 64, 63); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(0.5, 'rgba(0,0,0,.4)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
const blobM = new THREE.MeshBasicMaterial({ map: blobT(), transparent: true, depthWrite: false }), blobG = new THREE.PlaneGeometry(1.5, 1.1).rotateX(-Math.PI / 2);
function build(renderer) {
  built = true;
  const s = new THREE.Scene(), plain = (c, side) => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side });
  s.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), plain([0.12, 0.13, 0.155], THREE.BackSide))); // soft boxes for the metal to reflect
  for (const [x, y, z, w, h, c] of [[0, 9, -3, 14, 6, [3.4, 4, 4.8]], [-9, 3, -5, 4, 12, [2.2, 2.8, 3.6]], [9, 3, -5, 4, 12, [2.2, 2.8, 3.6]]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), plain(c, THREE.DoubleSide)); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }
  const pm = new THREE.PMREMGenerator(renderer); ST.scene.environment = pm.fromScene(s, 0.02).texture; pm.dispose();
  for (const [c, i, x, y, z] of [[0xbcd4ea, 6, -3, 3, -3], [0xff9a48, 5.5, 4, 1.4, -2.5], [0xa9bccc, 2.5, -1.6, 2.4, 4]]) {
    const d = new THREE.DirectionalLight(c, i); d.position.set(x, y, z); ST.scene.add(d);
    if (z > 0) { d.castShadow = true; d.shadow.mapSize.set(2048, 2048); d.shadow.bias = -0.0006; d.shadow.normalBias = 0.02; const q = d.shadow.camera; q.left = -5; q.right = 5; q.bottom = -2.4; q.top = 2.4; }
  }
  new THREE.TextureLoader().load('/ui/bg.v1.webp', x => { x.colorSpace = THREE.SRGBColorSpace; bg = x; ST.scene.background = x; ST.scene.backgroundIntensity = 0.86; });
  ST.scene.background = new THREE.Color(0x121a21);
}
// who's on it: [{ id, uniform, camo, gun, suppressed, color, x, z, turn, own }]. own: turned by dragging
export function setMen(list) {
  const keep = new Set(list.map(m => m.id));
  for (const [id, m] of ST.men) if (!keep.has(id)) { drop(m); ST.men.delete(id); }
  for (const w of list) {
    let m = ST.men.get(w.id);
    if (!m || m.w.color !== w.color) {
      if (m) drop(m);
      let h = 0; for (const c of String(w.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const mesh = soldierMesh('', w.color, false, { uniform: w.uniform, camo: w.camo, skin: SKIN[h % SKIN.length], hi: true }), blob = new THREE.Mesh(blobG, blobM); blob.position.y = 0.004;
      const g = new THREE.Group(); g.add(mesh, blob); ST.scene.add(g); m = { g, mesh, h, turn: w.turn }; ST.men.set(w.id, m);
    } else {
      // Keep the rig and animation intact. idleSoldier copies these materials
      // to the detailed model in the next stage draw.
      const u = m.mesh.userData;
      if (m.w.uniform !== w.uniform) applyLook(u.uniM, w.uniform);
      if (m.w.camo !== w.camo) applyLook(u.gunM, w.camo);
    }
    m.w = w;
  }
}
const drop = m => { ST.scene.remove(m.g); dropModel(m.mesh); };
export function shot(g, snap) { goal = g; if (snap || !now) now = { ...g, pos: [...g.pos], at: [...g.at] }; }
// where a point over the ground is on screen, in CSS pixels
const _v = new THREE.Vector3();
export function onScreen(x, y, z) { _v.set(x, y, z).project(ST.cam); return [(_v.x + 1) / 2 * innerWidth, (1 - _v.y) / 2 * innerHeight]; }
export function turn(d) { ST.spin += d; }
export function drawStage(renderer, dt) {
  if (!built) build(renderer); if (!goal) return;
  t += dt; const k = still ? 1 : 1 - Math.exp(-dt * 6), mix = (a, b) => a + (b - a) * k, C = ST.cam, w = innerWidth, h = innerHeight;
  for (const q of ['fov', 'ox', 'oy']) now[q] = mix(now[q], goal[q]); for (const q of ['pos', 'at']) for (let i = 0; i < 3; i++) now[q][i] = mix(now[q][i], goal[q][i]);
  C.aspect = w / h; C.fov = now.fov; const sway = still ? 0 : Math.sin(t * 0.22) * 0.012 * now.pos[2];
  C.position.set(now.pos[0] + sway, now.pos[1], now.pos[2]); C.lookAt(...now.at); C.setViewOffset(w, h, -now.ox * h, -now.oy * h, w, h); C.updateMatrixWorld();
  if (bg) { const a = C.aspect / (bg.image.width / bg.image.height); bg.repeat.set(Math.min(1, a), Math.min(1, 1 / a)); bg.offset.set((1 - bg.repeat.x) / 2, (1 - bg.repeat.y) / 2); } // fill the screen, uncropped shape
  ST.yaw += ST.spin * dt; ST.spin *= Math.exp(-dt * 3.2);
  for (const m of ST.men.values()) {
    const { x = 0, z = 0, turn: a = 0, own, gun = 3 } = m.w, slow = still ? 1 : 1 - Math.exp(-dt * 5); m.turn += (a - m.turn) * slow;
    m.g.position.set(x, 0, z); m.mesh.rotation.y = Math.PI + m.turn + (own ? ST.yaw : 0); if (hasModel(m.mesh)) topDetail(m.mesh);
    idleSoldier(m.mesh, dt, gun, m.w.suppressed);
  }
  const tm = renderer.toneMapping, ex = renderer.toneMappingExposure; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
  ST.scene.environmentIntensity = Q.maps ? 1 : 0.8; renderer.render(ST.scene, C); renderer.toneMapping = tm; renderer.toneMappingExposure = ex;
}
