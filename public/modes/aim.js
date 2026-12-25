// Aim Trainer: 60 seconds against three targets (game.js runs the match; this is the mode's own rules)
import * as THREE from 'three';
import { gainXP } from '../hud.js';
import * as P from '../progress.js';
import { C, kit } from '../propkit.js';
import { $, rand, V3 } from '../util.js';
import { HALF } from '../world.js';
import { boardRow } from './runs.js';
import { _o, eyePos, game, now, player, prog, rayWorld, scene, setState, showOverXp, state } from '../game.js';

// ---------- aim trainer: 60 seconds, hit as many targets as you can ----------
export const AIM = { list: [], end: 0, hits: 0, shots: 0 };
// a steel plate target, 0.9 m across, facing +z (turned to you each frame): painted rings, a rolled rim, a bracket to hang by
let plate = null;
function targetMesh() {
  if (!plate) {
    const k = kit(), c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    [[128, '#e9e5da'], [104, '#c4311f'], [80, '#e9e5da'], [56, '#c4311f'], [30, '#f2c23a']].forEach(([r, s]) => { g.fillStyle = s; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); });
    for (let i = 0; i < 30; i++) { const a = rand(0, 6.28), d = Math.sqrt(Math.random()) * 112, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, r = rand(2, 5); g.fillStyle = 'rgba(70,72,74,.85)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(200,204,206,.7)'; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.25, r * 0.5, 0, 7); g.fill(); } // old hits, down to the steel
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    k.turn(C.dark, [[0, -0.025], [0.43, -0.025], [0.45, -0.012], [0.45, 0.03], [0.44, 0.042], [0.42, 0.042], [0.412, 0.02]], 0, 0, 0, Math.PI / 2, 0, 0, 32);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; k.cyl(C.steel, 0.018, 0.022, 0.02, Math.cos(a) * 0.375, Math.sin(a) * 0.375, 0.03, Math.PI / 2, 0, 0, 6); }
    k.box(C.steel, 0.09, 0.16, 0.025, 0, 0.47, -0.02).box(C.steel, 0.3, 0.045, 0.05, 0, 0.56, -0.02).ring(C.dark, 0.045, 0.012, -0.11, 0.62, -0.02).ring(C.dark, 0.045, 0.012, 0.11, 0.62, -0.02);
    plate = k.done(); const face = new THREE.Mesh(new THREE.CircleGeometry(0.414, 36), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0.1, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.18 })); face.position.z = 0.022; plate.add(face); // a little lit, so it shows in the shade
  }
  return plate.clone();
}
// put a target somewhere in front of the player, 8 to 26 m out, in plain sight
export function aimTarget(tg) {
  for (let i = 0; i < 40; i++) {
    const a = player.yaw + rand(-0.9, 0.9), d = rand(8, 26);
    const p = new V3(player.pos.x - Math.sin(a) * d, rand(0.8, 3.5), player.pos.z - Math.cos(a) * d);
    if (Math.abs(p.x) > HALF || Math.abs(p.z) > HALF) continue;
    eyePos(player, _o); const dir = p.clone().sub(_o), dist = dir.length(); dir.divideScalar(dist);
    if (rayWorld(_o, dir, dist) < dist - 0.6) continue;
    tg.base = p; tg.phase = rand(0, 6); tg.m.position.copy(p); return;
  }
  tg.base = new V3(rand(-4, 4), 2, rand(-4, 4)); tg.phase = 0; tg.m.position.copy(tg.base);
}
export function startAim() {
  stopAim(); AIM.end = now + 60; AIM.hits = AIM.shots = 0;
  for (let i = 0; i < 3; i++) { const tg = { m: targetMesh(), r: 0.45 }; scene.add(tg.m); AIM.list.push(tg); aimTarget(tg); }
}
export function stopAim() { for (const t of AIM.list) scene.remove(t.m); AIM.list.length = 0; }
export function updateAim() {
  if (game !== 'aim') return;
  const sway = Math.min(1.8, AIM.hits / 10); // targets start drifting once you're warmed up
  eyePos(player, _o);
  for (const t of AIM.list) { t.m.position.x = t.base.x + Math.sin(now * 1.3 + t.phase) * sway; t.m.lookAt(_o); }
  if (now >= AIM.end && state === 'playing') endAim();
}
function endAim() {
  setState('over');
  const acc = AIM.shots ? Math.round(100 * AIM.hits / AIM.shots) : 0, best = AIM.hits > prog.bestAim;
  if (best) prog.bestAim = AIM.hits;
  $('overTitle').textContent = `${AIM.hits} hits · ${acc}% accuracy`;
  const tbl = $('overTbl'); tbl.textContent = '';
  for (const [k, v] of [['Shots', AIM.shots], ['Personal best', best ? `${prog.bestAim} (new!)` : prog.bestAim]]) {
    const tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td'); a.textContent = k; b.textContent = v; tr.append(a, b); tbl.append(tr);
  }
  gainXP(P.XP.match + AIM.hits * 8, { match: true });
  showOverXp(); stopAim();
  boardRow('aim', AIM.hits, acc);
}
