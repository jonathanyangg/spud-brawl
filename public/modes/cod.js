// The military-shooter layer, in Spud Brawl's own words: killstreak rewards (Spud Scan, Tater Strike, Peel Plating),
// medals, perks' effects, red dots on the minimap, and the Domination mode. game.js calls in from the match flow.
import * as THREE from 'three';
import { sfx } from '../audio.js';
import { ic } from '../icons.js';
import { touchUI } from '../touch.js';
import { DOM as DOMC, STREAKS, TEAM_COLORS, WEAPONS, keyName } from '../config.js';
import { gainXP, setText, toast, updateScoreTop } from '../hud.js';
import { botHost, checkWinOnline, net, netEvent, num, r2 } from '../netsync.js';
import { C, kit } from '../propkit.js';
import { $, clamp, rand, V3 } from '../util.js';
import { HALF, LIMIT, SPAWNS, currentMap } from '../world.js';
import {
  binds, camera, endGame, ents, fwdVec, game, isUp, mode, NADE_TYPES, now, oneLife, player, prog, rayWorld, sameTeam, scene,
  spawnNade, state, teamsOn, versus, winnerNow
} from '../game.js';

// ---------- perks ----------
// mine from the Loadout; other players only tell us the one that matters on our screen (Root Ghost); bots have none.
// In battle royale nobody has any: everyone starts equal
export const perk = (e, id) => (oneLife() ? false : e.isPlayer ? (prog.perks || []).includes(id) : e.remote && !e.netbot ? id === 'ghost' && !!e.gh : false);

// ---------- killstreaks ----------
// ready: rewards earned and not used yet (oldest first); scanUntil: my minimap shows every enemy until then
export const KS = { ready: [], scanUntil: 0, strikes: [], anyKill: false, lastKiller: null, chainAt: -99, chain: 0 };
export const streaksOn = () => versus() && !oneLife() && game !== 'gungame';
export const streakNeed = s => Math.max(1, s.kills - (perk(player, 'rush') ? 1 : 0));
export function resetCod() {
  KS.ready = []; KS.scanUntil = 0; KS.strikes = []; KS.anyKill = false; KS.lastKiller = null; KS.chain = 0; KS.chainAt = -99;
  resetDom();
}
// a kill in a row: any reward that streak just reached
function streakReached() {
  if (!streaksOn()) return;
  for (const s of STREAKS) if (player.streak === streakNeed(s)) {
    KS.ready.push(s.id);
    toast(`<em></em> ready \u00b7 press ${keyName(binds.streak)}`, s.name, false);
    medal(s.name + ' ready', 0, 'streak');
  }
}
export function useStreak() {
  if (!streaksOn() || !player.alive || state !== 'playing' || !KS.ready.length) return;
  const id = KS.ready.shift(), s = STREAKS.find(x => x.id === id);
  sfx.ping();
  if (id === 'scan') {
    KS.scanUntil = now + 25; toast('<em></em> overhead: enemies show on your minimap', s.name, false);
    if (mode === 'online') netEvent('ks', 0);
  } else if (id === 'strike') {
    // where the crosshair points, out to 120 m (or that far ahead if it's sky)
    const o = camera.position.clone(), d = fwdVec(player.yaw, player.pitch), t = Math.min(120, rayWorld(o, d, 120));
    const at = o.addScaledVector(d, t);
    for (let i = 0; i < 6; i++) KS.strikes.push({ at: now + 1.2 + i * 0.35, x: at.x + rand(-5, 5), y: at.y, z: at.z + rand(-5, 5) });
    toast('<em></em> inbound', s.name, false);
    if (mode === 'online') netEvent('ks', 1);
  } else if (id === 'plate') {
    player.armor = 150; toast('<em></em> on: 150 armour', s.name, false);
  }
}
// someone else used one: a teammate's scan is mine too; an enemy's is a warning
export function remoteStreak(r, kind) {
  const mate = teamsOn() && sameTeam(r, player);
  if (kind === 0) { if (mate) { KS.scanUntil = now + 25; toast('<em></em>\u2019s Spud Scan is up', r.name, false); } else toast('Enemy Spud Scan overhead', '', false); }
  if (kind === 1 && !mate) toast('Enemy Tater Strike inbound!', '', false);
}
function updateStrikes() {
  for (let i = KS.strikes.length - 1; i >= 0; i--) {
    const k = KS.strikes[i]; if (now < k.at) continue;
    KS.strikes.splice(i, 1);
    if (!player.alive && !ents.includes(player)) continue;
    const pos = new V3(clamp(k.x, -LIMIT, LIMIT), k.y + 45, clamp(k.z, -LIMIT, LIMIT)), vel = new V3(rand(-1, 1), -55, rand(-1, 1));
    spawnNade(pos, vel, player, 'rocket');
    if (mode === 'online') netEvent('n', r2(pos.x), r2(pos.y), r2(pos.z), r2(vel.x), r2(vel.y), r2(vel.z), NADE_TYPES.indexOf('rocket'), '');
  }
}

// ---------- medals ----------
// what a kill of mine earned on top of the kill itself: [name, bonus XP]. victim: who went down
export function killMedals(victim, wname, head) {
  const out = [], p = player;
  if (!KS.anyKill && versus()) out.push(['First Blood', 100]);
  KS.anyKill = true;
  KS.chain = now - KS.chainAt < 4 ? KS.chain + 1 : 1; KS.chainAt = now;
  if (KS.chain === 2) out.push(['Double Kill', 50]); else if (KS.chain === 3) out.push(['Triple Kill', 100]); else if (KS.chain >= 4) out.push(['Fury Kill', 150]);
  if (victim && victim === KS.lastKiller) { out.push(['Revenge', 50]); KS.lastKiller = null; }
  const w = WEAPONS.find(x => x.name === wname);
  if (victim && w && w.kind === 'gun' && Math.hypot(victim.pos.x - p.pos.x, victim.pos.z - p.pos.z) > 35) out.push(['Longshot', 50]);
  if (head) out.push(['Headshot', 0]);
  if (p.streak === 5) out.push(['On Fire', 100]); else if (p.streak === 10) out.push(['Unstoppable', 250]);
  streakReached();
  return out;
}
export const noteKill = () => { KS.anyKill = true; };
export function medal(name, xp, kind) {
  const box = $('medals'); if (!box) return;
  const d = document.createElement('div'); d.className = 'medal' + (kind ? ' ' + kind : '');
  const b = document.createElement('b'); b.textContent = name; d.append(b);
  if (xp) { const s = document.createElement('small'); s.textContent = `+${xp}`; d.append(s); }
  box.prepend(d); while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => d.classList.add('out'), 1800); setTimeout(() => d.remove(), 2300);
}

// ---------- minimap: who shows ----------
// an enemy shows as a red dot for a moment after firing an unsuppressed gun, and the whole time a Spud Scan is up.
// Root Ghost hides you from both.
export const scanOn = () => now < KS.scanUntil;
export function redDot(e) {
  if (oneLife() || perk(e, 'ghost')) return false;
  return scanOn() || now - (e.firedAt ?? -99) < 2.5;
}

// ---------- Domination ----------
// Offline, or online as the bot host, this game runs the flags; everyone else draws them from the host's presence.
// v: -1 Blue holds it, +1 Red holds it, 0 nobody (and in between: being taken). own: 0 Blue, 1 Red, -1 nobody
export const DOM = { flags: [], score: [0, 0], tickAt: 0, pendingTick: null, map: null, meshes: null };
export const domOn = () => game === 'dom';
const NAMES = ['A', 'B', 'C'];
function resetDom() {
  DOM.score = [0, 0]; DOM.pendingTick = null; DOM.tickAt = now + DOMC.tick;
  for (const f of DOM.flags) { f.v = 0; f.own = -1; }
}
// the three flag spots: open ground spawns nearest a third, the middle and two thirds of the way across (same on every screen)
function placeFlags() {
  clearMeshes();
  DOM.map = currentMap; DOM.flags = [];
  const pts = SPAWNS.length ? SPAWNS : [[0, 0]], used = new Set();
  for (const tx of [-0.6 * HALF, 0, 0.6 * HALF]) {
    let best = -1, bd = Infinity;
    pts.forEach(([x, z], i) => { if (used.has(i)) return; const d = Math.hypot(x - tx, z * 1.4); if (d < bd) { bd = d; best = i; } });
    used.add(best); const [x, z] = pts[best];
    DOM.flags.push({ x, z, y: 0, v: 0, own: -1, name: NAMES[DOM.flags.length] });
  }
  DOM.flags.sort((a, b) => a.x - b.x).forEach((f, i) => { f.name = NAMES[i]; });
  buildMeshes();
}
const grey = new THREE.Color(0xd9d2c2), tcol = t => (t < 0 ? grey : new THREE.Color(TEAM_COLORS[t]));
const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const letterTex = ch => tex(128, 128, g => {
  g.fillStyle = 'rgba(12,15,17,.78)'; g.fillRect(14, 14, 100, 100); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.strokeRect(16, 16, 96, 96);
  g.fillStyle = '#fff'; g.font = '700 84px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 70);
});
// woven cloth with the letter printed on it, in greys: the holder's colour goes over the top
const clothTex = ch => tex(384, 256, g => {
  g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, 384, 256); for (let i = 0; i < 384; i += 3) { g.fillStyle = `rgba(0,0,0,${0.03 + (i % 2) * 0.04})`; g.fillRect(i, 0, 1, 256); if (i < 256) g.fillRect(0, i, 384, 1); }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(40,36,28,${Math.random() * 0.07})`; g.beginPath(); g.arc(Math.random() * 384, Math.random() * 256, 8 + Math.random() * 30, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, 14, 256); g.fillRect(0, 0, 384, 5); g.fillRect(0, 251, 384, 5); g.fillRect(374, 0, 10, 256); // hems
  g.fillStyle = '#fff'; g.beginPath(); g.arc(196, 128, 88, 0, 7); g.fill(); g.fillStyle = '#1a1c1e'; g.font = '700 158px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 196, 138);
});
// the capture ring: a line, a broken line inside it and four marks
const ringTex = () => tex(512, 512, g => {
  g.strokeStyle = '#fff'; const arc = (r, w, a = 0, b = 6.2832) => { g.lineWidth = w; g.beginPath(); g.arc(256, 256, r, a, b); g.stroke(); };
  arc(249, 7); g.globalAlpha = 0.6; for (let i = 0; i < 48; i++) arc(234, 5, i / 48 * 6.2832, (i + 0.5) / 48 * 6.2832); g.globalAlpha = 1; for (let i = 0; i < 4; i++) arc(238, 24, i * 1.5708 - 0.05, i * 1.5708 + 0.05);
});
const discTex = () => tex(128, 128, g => { const q = g.createRadialGradient(64, 64, 10, 64, 64, 63); q.addColorStop(0, 'rgba(255,255,255,.1)'); q.addColorStop(0.75, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = q; g.beginPath(); g.arc(64, 64, 63, 0, 7); g.fill(); });
const wind = { value: 0 }; let pole = null, flagTex = null; // shared by every flag, kept between matches
function clothMat(map) {
  const m = new THREE.MeshStandardMaterial({ map, color: grey, roughness: 0.85, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { // it ripples out from the pole; the slope of the ripple turns the light
    s.uniforms.uWind = wind; const W = 'float k = position.x / 1.35, a = position.x * 5.2 - uWind * 6.5 + position.y * 1.1, b = position.x * 9.0 - uWind * 9.7;';
    s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n  ${W}\n  objectNormal = normalize(vec3(-(cos(a) * 0.62 + cos(b) * 0.27) * k, 0.0, 1.0));`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.z += (sin(a) * 0.12 + sin(b) * 0.03) * k; transformed.y -= k * k * 0.1; transformed.x -= k * 0.05;');
  };
  m.customProgramCacheKey = () => 'domflag'; return m;
}
function buildMeshes() {
  if (!pole) {
    pole = kit().turn(C.dark, [[0, 0.16], [0.13, 0.16], [0.17, 0.13], [0.42, 0.09], [0.46, 0.05], [0.46, 0]], 0, 0, 0, 0, 0, 0, 24).cyl(C.steel, 0.04, 0.05, 3.2, 0, 1.7, 0).cyl(C.dark, 0.075, 0.085, 0.12, 0, 0.22, 0)
      .turn(C.brass, [[0, 0.2], [0.025, 0.16], [0.07, 0.09], [0.06, 0.04], [0.03, 0], [0.05, -0.02], [0.05, -0.05]], 0, 3.33, 0).ring(C.dark, 0.05, 0.012, 0, 3.14, 0, Math.PI / 2).ring(C.dark, 0.05, 0.012, 0, 2.32, 0, Math.PI / 2).rod(C.canvas, [0.06, 3.2, 0], [0.055, 0.9, 0.02], 0.006).done();
    flagTex = { ring: ringTex(), disc: discTex() };
  }
  DOM.meshes = DOM.flags.map((f, i) => {
    const g = new THREE.Group(), own = []; g.position.set(f.x, f.y, f.z);
    const flat = (map, size, y, opacity) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, color: grey, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = y; own.push(m); return m; };
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.9, 18, 4).translate(0.675, 0, 0), clothMat(clothTex(f.name))); cloth.position.set(0.045, 2.73, 0); cloth.rotation.y = 0.35 + i * 0.2; cloth.castShadow = true; own.push(cloth);
    const ring = flat(flagTex.ring, DOMC.radius * 2 * 256 / 252.5, 0.045, 0.8), disc = flat(flagTex.disc, DOMC.radius * 2, 0.035, 0.3);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTex(f.name), depthTest: false, transparent: true })); tag.scale.set(0.8, 0.8, 1); tag.position.y = 4.1; tag.renderOrder = 5; own.push(tag);
    g.add(pole.clone(), cloth, ring, disc, tag); scene.add(g);
    return { g, cloth, ring, disc, own };
  });
}
function clearMeshes() { // each flag's own parts; the pole and the ring's pictures are shared, and stay
  if (!DOM.meshes) return;
  for (const m of DOM.meshes) { scene.remove(m.g); for (const o of m.own) { if (!o.isSprite) o.geometry.dispose(); const t = o.material.map; if (t !== flagTex.ring && t !== flagTex.disc) t.dispose(); o.material.dispose(); } }
  DOM.meshes = null;
}
const inZone = (e, f) => Math.abs(e.pos.y - f.y) < 2.5 && Math.hypot(e.pos.x - f.x, e.pos.z - f.z) < DOMC.radius;
// A suspended human cannot keep capturing or contesting a flag indefinitely.
const fighter = e => !e.zombie && !(e.remote && performance.now() - e.domSeen >= 5000) && (e.team === 0 || e.team === 1) && (e === player ? player.alive && !player.drop : isUp(e));
export function updateDom(dt) {
  if (!domOn() || state === 'menu' || state === 'lobby') { if (DOM.meshes) clearMeshes(); DOM.map = null; return; }
  if (DOM.map !== currentMap || !DOM.meshes) placeFlags();
  const auth = mode !== 'online' || (botHost() && net.status === 'ready'), playing = state === 'playing' || (state === 'paused' && mode === 'online');
  if (auth && playing) {
    for (const f of DOM.flags) {
      let n0 = 0, n1 = 0;
      for (const e of ents) if (fighter(e) && inZone(e, f)) { if (e.team === 0) n0++; else n1++; }
      const prev = f.own;
      if (n0 && n1) { /* contested: nothing moves */ }
      else if (n0 || n1) {
        const t = n0 ? 0 : 1, dir = t ? 1 : -1, n = Math.min(3, n0 || n1);
        f.v = clamp(f.v + dir * dt * n * (1 + 0.5 * (n > 1)) / DOMC.capture, -1, 1);
      } else { // nobody: it settles back to whoever holds it (or to nobody)
        const home = f.own < 0 ? 0 : f.own ? 1 : -1;
        f.v += clamp(home - f.v, -dt * 0.15, dt * 0.15);
      }
      if (f.own === 0 && f.v > 0) f.own = -1; else if (f.own === 1 && f.v < 0) f.own = -1;
      if (f.v <= -1) f.own = 0; else if (f.v >= 1) f.own = 1;
      if (f.own !== prev) flagChanged(f, prev);
    }
    if (now >= DOM.tickAt) {
      DOM.tickAt = now + DOMC.tick;
      let any = false;
      for (const f of DOM.flags) if (f.own >= 0) { DOM.score[f.own]++; any = true; }
      if (any) {
        updateScoreTop();
        if (mode === 'online') checkWinOnline();
        else if (state === 'playing') { const w = winnerNow(); if (w) endGame(w); }
      }
    }
  }
  // the flags in the world: cloth and rings in the holder's colour, pulsing while someone's taking it
  wind.value = now % 1000;
  DOM.flags.forEach((f, i) => {
    const m = DOM.meshes[i], c = tcol(f.own), taking = Math.abs(f.v) < 1 && Math.abs(f.v) > 0.02;
    m.cloth.material.color.copy(c); m.cloth.material.emissive.copy(c).multiplyScalar(0.18); m.ring.material.color.copy(taking ? tcol(f.v < 0 ? 0 : 1) : c); m.disc.material.color.copy(c);
    m.ring.material.opacity = taking ? 0.55 + 0.4 * Math.sin(now * 8) : 0.8;
  });
}
// a flag changed hands (on the host, or as the host's state reaches me): the call, and XP if I helped take it
function flagChanged(f, prev) {
  if (state !== 'playing') return;
  const me = player.team | 0;
  if (f.own === me) {
    if (player.alive && inZone(player, f)) { sfx.kill(); const r = gainXP(150, {}); medal(`Captured ${f.name}`, 150, 'cap'); void r; }
    else toast('We took <em></em>', f.name, false);
  } else if (f.own >= 0) { sfx.pingEnemy(); toast('We lost <em></em>', f.name, false); }
  else if (prev === me) toast('<em></em> is being taken', f.name, false);
}
// Append time remaining rather than the host's local timestamp. Old
// eight-value snapshots still carry the flags and both scores.
export const domState = () => [...DOM.flags.map(f => r2(f.v)), ...DOM.flags.map(f => f.own), DOM.score[0], DOM.score[1], r2(clamp(DOM.tickAt - now, 0, DOMC.tick))];
// Only the leader simulates the match. A viewer's clock may keep advancing
// while the leader's tab is suspended. Resume from the last simulated frame.
export function resumeDom() {
  if (DOM.pendingTick === null) return;
  DOM.tickAt = now + DOM.pendingTick;
  DOM.pendingTick = null;
}
export function syncDom(a) {
  if (!Array.isArray(a) || a.length < 8 || !domOn() || state === 'menu' || state === 'lobby') return;
  // A peer can receive its first snapshot before the first simulation tick.
  if (DOM.map !== currentMap || !DOM.meshes) placeFlags();
  DOM.pendingTick = Number.isFinite(a[8]) ? clamp(a[8], 0, DOMC.tick) : DOMC.tick;
  const n = DOM.flags.length;
  DOM.flags.forEach((f, i) => {
    const prev = f.own; f.v = clamp(num(a[i]), -1, 1); const o = a[n + i] | 0; f.own = o === 0 || o === 1 ? o : -1;
    if (f.own !== prev) flagChanged(f, prev);
  });
  const s0 = Math.max(0, a[2 * n] | 0), s1 = Math.max(0, a[2 * n + 1] | 0);
  if (s0 !== DOM.score[0] || s1 !== DOM.score[1]) { DOM.score = [s0, s1]; updateScoreTop(); }
}
// bots: head for the nearest flag their team doesn't hold (or one at random), and stand on it
export function domGoal(b) {
  if (!domOn() || !DOM.flags.length || b.team === undefined) return null;
  const want = DOM.flags.filter(f => f.own !== b.team);
  const list = want.length ? want : DOM.flags;
  const f = want.length ? list.reduce((a, c) => (Math.hypot(c.x - b.pos.x, c.z - b.pos.z) < Math.hypot(a.x - b.pos.x, a.z - b.pos.z) ? c : a)) : list[(Math.random() * list.length) | 0];
  const a = Math.random() * Math.PI * 2, r = Math.random() * (DOMC.radius - 1);
  return new V3(f.x + Math.cos(a) * r, f.y, f.z + Math.sin(a) * r);
}

// ---------- HUD ----------
let hudAt = 0;
export function updateCodHud() {
  if (now < hudAt) return; hudAt = now + 0.1;
  // killstreaks, over the ammo: each reward with its kill count, lit when ready
  const sh = $('streakHud'), on = streaksOn() && state === 'playing';
  sh.hidden = !on;
  if (on) {
    const key = [player.streak, KS.ready.join(), binds.streak, perk(player, 'rush')].join('|');
    if (sh.dataset.k !== key) {
      sh.dataset.k = key; sh.textContent = '';
      // the costliest on top; a tick for each kill it takes. The next one to use says which key (or that it's ready)
      for (const s of [...STREAKS].reverse()) {
        const need = streakNeed(s), ready = KS.ready.includes(s.id), row = document.createElement('div'); row.className = 'ks' + (ready ? ' ready' : ''); row.title = s.name;
        row.innerHTML = (KS.ready[0] === s.id ? `<em>${touchUI() ? '' : `<span class="key">${keyName(binds.streak)}</span>`}${s.name}</em>` : '') + ic(s.id) + `<span class="tk">${Array.from({ length: need }, (_, i) => `<i class="${ready || i < player.streak ? 'f' : ''}"></i>`).join('')}</span>`;
        sh.append(row);
      }
    }
  }
  const ar = player.armor | 0; $('armorRow').hidden = !(ar > 0 && player.alive);
  if (ar > 0) $('armorbar').style.width = (100 * ar / 150).toFixed(1) + '%';
  setText('scanTag', scanOn() ? `Spud Scan ${Math.ceil(KS.scanUntil - now)}s` : ''); $('scanTag').hidden = !scanOn() || state !== 'playing';
  // Domination: A B C under the score, each in its holder's colour, with how far it's being taken
  const dh = $('domHud'), don = domOn() && state === 'playing' && DOM.flags.length;
  dh.hidden = !don;
  if (don) {
    if (dh.children.length !== DOM.flags.length) { dh.textContent = ''; for (const f of DOM.flags) { const d = document.createElement('div'); d.className = 'flag'; const i = document.createElement('i'); const b = document.createElement('b'); b.textContent = f.name; d.append(i, b); dh.append(d); } }
    DOM.flags.forEach((f, i) => {
      const d = dh.children[i], own = f.own, me = player.team | 0;
      d.style.setProperty('--own', own < 0 ? '#eef2f5' : own === me ? '#59b4f8' : '#f2574a');
      d.style.setProperty('--cap', (f.v < 0 ? 0 : 1) === me ? '#59b4f8' : '#f2574a'); d.style.setProperty('--k', String(Math.abs(f.v)));
      d.classList.toggle('mine', own === me); d.classList.toggle('theirs', own >= 0 && own !== me);
    });
    const here = DOM.flags.find(f => player.alive && inZone(player, f));
    let msg = '';
    if (here) {
      const foes = ents.some(e => fighter(e) && e.team !== player.team && inZone(e, here));
      msg = foes ? `Contested ${here.name}` : here.own === player.team ? `Holding ${here.name}` : `Taking ${here.name} \u00b7 ${Math.round(100 * Math.abs(here.v))}%`;
    }
    setText('domMsg', msg); $('domMsg').hidden = !msg;
  } else $('domMsg').hidden = true;
}
// every frame: shells falling, the flags
export function updateCod(dt) {
  updateStrikes();
  updateDom(dt);
}
