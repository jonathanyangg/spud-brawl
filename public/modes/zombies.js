// Zombies: co-op waves (game.js runs the match; this is the mode's own rules)
import { sfx } from '../audio.js';
import { navPoint, stairWaypoint } from '../bots.js';
import { JUMP, R, WNAMES } from '../config.js';
import { awardKill, buildTable, gainXP, toast, updateScoreTop } from '../hud.js';
import { net, netEvent, num, r2 } from '../netsync.js';
import * as P from '../progress.js';
import { $, clamp, rand, V3 } from '../util.js';
import { LIMIT, SPAWNS } from '../world.js';
import { dropModel, hasModel } from '../soldier.js';
import { trackOwner } from '../account.js';
import { finishRecord, waveBest, waveGoal, waveStatus, waveTargetNumber } from './wave-record.js';
import { waveRun } from './wave-rewards.js';
import { boardRow } from './runs.js';
import {
  _b, angDiff, bleed, bodyC, corpse, damage, ents, game, grip, mode, moveEntity, newEntity, now, pick, player, poseSoldier, refreshVM,
  relockAfterDeath, respawn, setState, showOverXp, soldierMesh, state
} from '../game.js';

// ---------- zombies: co-op waves ----------
// The room leader runs waves. Older clients elect by peer ID, so a mixed
// match keeps that rule until everyone supports leader handoff.
export const Z = { missing: new Map(), wave: 0, toSpawn: 0, nextSpawn: 0, breakUntil: 0, list: [], byId: new Map(), nextId: 1, over: false, overAt: 0, left: 0 };
const ZOMBIE_W = WNAMES.indexOf('Zombie');
const ZOMBIE_LOOKS = ['woodland', 'urban', 'desert', 'olive', 'night'];
export function hostPeer() {
  if (net.wave?.match === net.m) return net.wave.id;
  let lowest = net.myPeer, leader = net.host === net.myPeer, legacy = false;
  for (const r of net.remotes.values()) {
    if (r.m !== net.m) continue;
    if (r.peer < lowest) lowest = r.peer;
    if (!r.waveRecovery) legacy = true;
    if (r.peer === net.host) leader = true;
  }
  return leader && !legacy ? net.host : lowest;
}
export const zHost = () => mode !== 'online' || (net.status === 'ready' && hostPeer() === net.myPeer);
// Ignore a suspended tab for targeting and team elimination. A fresh
// presence brings the player back while the match is still running.
function humans() {
  const cutoff = performance.now() - 5000;
  return [player, ...[...net.remotes.values()].filter(r => r.m === net.m && !r.lobby && r.waveSeen >= cutoff)];
}
export const zLeft = () => (zHost() ? Z.toSpawn + Z.list.length : Z.left);
export function nearestZombie(pos) { let best = null, bd = Infinity; for (const z of Z.list) { const d = z.pos.distanceTo(pos); if (d < bd) { bd = d; best = z; } } return best; }
function addZombie(id, x, z, remote) {
  const e = newEntity('Zombie', '#7da34a', false, []);
  Object.assign(e, { zombie: true, zid: id, peer: 'z' + id, remote, target: new V3(x, 0, z), tyaw: 0, atkReady: 0, sideT: 0, side: 1 });
  e.pos.set(x, 0, z); e.alive = true; e.hp = 50 + Z.wave * 12;
  e.speed = Math.min(6.8, 3.4 + Z.wave * 0.25) * (Math.random() < 0.2 ? 1.3 : 1); // a few sprinters
  e.mesh = soldierMesh('', '#5f7f3a', true, { uniform: ZOMBIE_LOOKS[id % ZOMBIE_LOOKS.length], zombie: id }); // the infected soldier (soldier.js); boxes until it has loaded
  const u = e.mesh.userData; u.skinM.color.setHex(0x8fae6a); for (const c of u.ownGun) c.visible = false; u.ownGun = []; // the boxes: green skin, no gun (poseSoldier would show it again)
  e.mesh.position.copy(e.pos);
  Z.list.push(e); Z.byId.set(id, e); ents.push(e);
  return e;
}
function removeZombie(z, died, by) {
  if (died) { bodyC(z, _b); bleed(_b, true, 1); if (hasModel(z.mesh)) corpse(z, by || null); } // it drops where it stood
  z.alive = false; dropModel(z.mesh);
  Z.list.splice(Z.list.indexOf(z), 1); Z.byId.delete(z.zid);
  const i = ents.indexOf(z); if (i >= 0) ents.splice(i, 1);
}
// A runner can change mid-wave. A zombie ID survives the transfer, but
// each runner has its own event sequence. Keep a bounded history per round
// covering the active enemies and several 24-event retransmission rings.
const credited = new Set();
export function claimZombieKill(id) {
  if (!Number.isSafeInteger(id) || id <= 0 || credited.has(id)) return false;
  credited.add(id);
  if (credited.size > 128) credited.delete(credited.values().next().value);
  return true;
}
// A successor may have seen the former runner confirm a kill just as
// the shooter disconnected. Forward only recent witnessed confirmations,
// never a peer's own claims or another successor's forwarded history.
const witnessed = new Map();
export function rememberWaveKill(peer, weapon, head, id) {
  if (!Z.byId.has(id) || witnessed.has(id) || typeof peer !== 'string' || peer.length > 16) return;
  witnessed.set(id, { at: performance.now(), record: [peer, weapon, head === 1 ? 1 : 0, id] });
  if (witnessed.size > 8) witnessed.delete(witnessed.keys().next().value);
}
function inheritedKills() {
  if (!witnessed.size) return;
  const cutoff = performance.now() - 5000, recent = [];
  for (const [id, entry] of witnessed) {
    if (entry.at < cutoff) witnessed.delete(id);
    else if (!Z.byId.has(id)) recent.push(entry.record);
  }
  return recent.length ? recent : undefined;
}
let participation = waveRun(), recordOwner, bestAtStart = 0;
export function resetZombies() {
  participation = waveRun();
  recordOwner = trackOwner();
  bestAtStart = game === 'zombies' ? waveBest(recordOwner) : 0;
  witnessed.clear();
  credited.clear();
  Z.missing.clear();
  for (const z of [...Z.list]) removeZombie(z, false);
  Object.assign(Z, { wave: 0, toSpawn: 0, nextSpawn: 0, breakUntil: 0, nextId: 1, over: false, overAt: 0, left: 0 });
}
export function zombieDied(z, src, wname, head) {
  removeZombie(z, true, src);
  if (src === player && claimZombieKill(z.zid)) { player.kills++; sfx.kill(); if (state === 'playing') awardKill(wname, head); }
  else if (src && src.remote && !src.zombie) netEvent('zx', src.peer, WNAMES.indexOf(wname), head ? 1 : 0, z.zid);
  updateScoreTop();
}
export function updateWaveGoal(row) {
  row.hidden = recordOwner !== trackOwner();
  if (row.hidden) return;
  const [label, value] = waveStatus(bestAtStart, Z.wave, participation.result(Z.wave).ranked);
  row.firstElementChild.textContent = label;
  row.lastElementChild.textContent = value;
}

// every client, when a new wave starts: the downed get back up
function onWave(w) {
  if (state !== 'playing' && state !== 'paused') return;
  const reached = w === waveTargetNumber(bestAtStart) && recordOwner === trackOwner() &&
    participation.result(w).ranked;
  const label = bestAtStart ? 'New best' : 'Goal reached';
  toast(reached ? '<span class="waveCue">' + label + ' · Wave <em></em></span>' : 'Wave <em></em>', String(w), false);
  sfx.kill();
  if (state === 'paused' && $('pauseWave')) updateWaveGoal($('pauseWave'));
  if (!player.alive) { respawn(player); $('death').hidden = true; refreshVM(); relockAfterDeath(); }
}
// a free spot at least 12 m from every living player
function zombieSpawnPoint() {
  const hs = humans().filter(h => h.alive);
  const ok = SPAWNS.filter(s => hs.every(h => Math.hypot(h.pos.x - s[0], h.pos.z - s[1]) > 12));
  return pick(ok.length ? ok : SPAWNS);
}
const inPlay = h => h.alive && (h !== player || state === 'playing'); // a paused host isn't chased
export function updateZombies(dt) {
  if (game !== 'zombies') return;
  if (mode === 'online' && net.status !== 'ready') return;
  if (Z.over) { if (now >= Z.overAt && state === 'playing') endZombies(); return; }
  // A dropped connection isn't a death. Allow time for the relay's
  // reconnect attempts, but never revive players or wait indefinitely.
  for (const [id, remaining] of Z.missing) {
    if (net.remotes.has(id) || remaining <= dt) Z.missing.delete(id);
    else Z.missing.set(id, remaining - dt);
  }
  const host = zHost();
  for (const z of Z.list) {
    // Interpolation velocity can spike after a dropped packet. Never use it
    // for physics on the first tick as host.
    if (host && z.remote) { z.pos.copy(z.target); z.vel.set(0, 0, 0); z.yaw = z.tyaw; }
    z.remote = !host;
  }
  if (!host) { // draw the host's zombies
    for (const z of Z.list) {
      const px = z.pos.x, pz = z.pos.z;
      if (z.pos.distanceTo(z.target) > 6) z.pos.copy(z.target); else z.pos.lerp(z.target, 1 - Math.pow(0.0005, dt));
      z.yaw += angDiff(z.yaw, z.tyaw) * Math.min(1, dt * 12);
      if (now >= z.atkReady && humans().some(h => h.alive && !h.dead && h.pos.distanceTo(z.pos) < 1.6)) { z.atkReady = now + 0.9; z.lungeAt = now; } // the host deals the damage; here it only looks the part
      z.vel.set((z.pos.x - px) / Math.max(dt, 1e-3), 0, (z.pos.z - pz) / Math.max(dt, 1e-3));
      poseSoldier(z, dt);
    }
    return;
  }
  const hs = humans();
  if (Z.wave > 0 && hs.every(h => (h === player ? !h.alive : h.dead))) {
    if (!Z.missing.size) { Z.over = true; Z.overAt = now + 2; }
    return;
  }
  if (!Z.list.length && Z.toSpawn <= 0) {
    if (!Z.breakUntil) Z.breakUntil = now + (Z.wave ? 6 : 3);
    else if (now >= Z.breakUntil) {
      Z.breakUntil = 0; Z.wave++;
      Z.toSpawn = Math.round((4 + Z.wave * 3) * (1 + 0.5 * (hs.length - 1)));
      participation.observe(Z.wave, Z.toSpawn, false);
      onWave(Z.wave);
    }
  }
  if (Z.toSpawn > 0 && Z.list.length < 20 && now >= Z.nextSpawn) {
    const sp = zombieSpawnPoint(); addZombie(Z.nextId++, sp[0] + rand(-1, 1), sp[1] + rand(-1, 1), false); Z.toSpawn--;
    Z.nextSpawn = now + Math.max(0.35, 1.5 - Z.wave * 0.08);
  }
  for (const z of [...Z.list]) updateZombie(z, dt, hs);
}
function updateZombie(z, dt, hs) {
  let tgt = null, bd = Infinity;
  for (const h of hs) if (inPlay(h)) { const d = h.pos.distanceTo(z.pos); if (d < bd) { bd = d; tgt = h; } }
  const wish = new V3();
  if (tgt && now >= z.blindUntil) {
    const wp = navPoint(z, stairWaypoint(z, tgt.pos) || tgt.pos); // a target on another floor: head for the stairs
    wish.set(wp.x - z.pos.x, 0, wp.z - z.pos.z).normalize();
    if (now < z.sideT) wish.set(-wish.z * z.side, 0, wish.x * z.side).addScaledVector(wish, 0.3).normalize(); // detour round a wall
    if (bd < 1.6 && now >= z.atkReady && Math.abs(tgt.pos.y - z.pos.y) < 1.5) {
      z.atkReady = now + 0.9; z.lungeAt = now;
      const dmg = Math.min(35, 18 + Z.wave);
      if (tgt === player) damage(player, dmg, z, 'Zombie', false, null);
      else netEvent('h', tgt.peer, dmg, 0, ZOMBIE_W);
    }
  }
  const sp = z.speed * (now < z.stunUntil ? 0.4 : 1), k = z.launched ? 0 : Math.min(1, (z.onGround ? 8 * grip(z) : 2) * dt);
  z.vel.x += (wish.x * sp - z.vel.x) * k; z.vel.z += (wish.z * sp - z.vel.z) * k;
  moveEntity(z, dt);
  // blocked: climb the wall if the target is higher up (zombies scale buildings), otherwise go round
  if (z.bumped && tgt && tgt.pos.y > z.pos.y + 1) z.vel.y = 3.5;
  else if (z.bumped && now >= z.sideT) { z.sideT = now + 0.9; z.side = Math.random() < 0.5 ? -1 : 1; if (z.onGround) z.vel.y = JUMP * 0.8; }
  const lim = LIMIT - R; z.pos.x = clamp(z.pos.x, -lim, lim); z.pos.z = clamp(z.pos.z, -lim, lim); // never over the boundary wall
  if (wish.lengthSq() > 0) z.yaw += angDiff(z.yaw, Math.atan2(-wish.x, -wish.z)) * Math.min(1, dt * 8);
  poseSoldier(z, dt);
}
// what the host sends: wave, game over, zombies left, and each zombie [id, x, y, z, yaw, hp, speed]
export function zombieState() {
  return { w: Z.wave, credits: inheritedKills(), o: Z.over ? 1 : 0, n: zLeft(), id: Z.nextId,
    // Send remaining seconds. Each client has its own simulation clock.
    spawn: r2(Math.max(0, Z.nextSpawn - now)), rest: r2(Math.max(0, Z.breakUntil - now)),
    l: Z.list.map(z => [z.zid, r2(z.pos.x), r2(z.pos.y), r2(z.pos.z), r2(z.yaw), Math.ceil(z.hp), r2(z.speed)]) };
}
export function syncZombies(zs) {
  if (!zs || typeof zs !== 'object' || !Array.isArray(zs.l)) return;
  const w = clamp(zs.w | 0, 0, 9999);
  if (w < Z.wave || Z.over) return;
  Z.left = clamp(zs.n | 0, 0, 9999);
  if (state === 'playing' || state === 'paused') participation.observe(w, Z.left, zs.o === 1);
  // Decide the announcement after counting this frame, once per new wave.
  if (w > Z.wave) { Z.wave = w; onWave(w); }
  const seen = new Set();
  for (const a of zs.l.slice(0, 40)) {
    if (!Array.isArray(a)) continue;
    const id = a[0] | 0; if (id <= 0) continue;
    seen.add(id);
    const x = clamp(num(a[1]), -LIMIT, LIMIT), y = clamp(num(a[2]), 0, 40), zz = clamp(num(a[3]), -LIMIT, LIMIT);
    const z = Z.byId.get(id) || addZombie(id, x, zz, true);
    if (Number.isFinite(a[6])) z.speed = clamp(a[6], 3, 9);
    z.target.set(x, y, zz); z.tyaw = num(a[4]); z.hp = num(a[5]);
    Z.nextId = Math.max(Z.nextId, id + 1);
  }
  for (const z of [...Z.list]) if (!seen.has(z.zid)) removeZombie(z, true);
  // Old senders already include the total outstanding count, including
  // enemies that have not spawned. A new host must finish the same wave.
  Z.toSpawn = Math.max(0, Z.left - Z.list.length);
  Z.nextId = Math.max(Z.nextId, clamp(zs.id | 0, 1, 1000000000));
  Z.nextSpawn = now + clamp(num(zs.spawn), 0, 1.5);
  Z.breakUntil = !Z.left && zs.rest > 0 ? now + clamp(num(zs.rest), 0, 6) : 0;
  if (zs.o === 1) {
    Z.over = true; Z.overAt = now;
    if (state === 'playing') endZombies();
  }
}
function endZombies() {
  if (state === 'over') return;
  setState('over');
  $('overTitle').textContent = `Overrun on wave ${Z.wave}`;
  const { first, played, bonus, ranked } = participation.result(Z.wave);
  const record = finishRecord(recordOwner, trackOwner(), Z.wave, ranked);
  if (record && played) {
    const row = $('waveRecord');
    const [label, target] = waveGoal(record.best, record.improved);
    row.firstElementChild.textContent = ranked ? label : 'Partial run';
    row.lastElementChild.textContent = ranked ? target : 'Play every wave';
    row.hidden = false;
  }
  if (played) gainXP(P.XP.match + bonus, { match: true });
  $('resultLabel').textContent = !played ? 'No waves played' : first > 1 ? 'Joined on wave ' + first : 'Match over';
  $('wavePay').hidden = !played;
  $('waveMatchPay').textContent = `Match +${P.XP.match} XP`;
  $('waveBonus').textContent = `${played} ${played === 1 ? 'wave' : 'waves'} +${bonus} XP`;
  buildTable($('overTbl')); // include the wave bonus in the displayed level
  showOverXp();
  boardRow('zombies', Z.wave, player.kills | 0, ranked);
}
