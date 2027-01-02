import { canEnterRound, soloBots, teamTotals, validWave } from './readiness.js';
// Online play: the presence this game streams through the relay, other players' presences and events, and who hosts the room.
import { faceRemoteShot } from './shot-facing.js';
import { resetMovement } from './strides.js';
import { silenceRemoteReload, stopRemoteReload, updateRemoteReload } from './remote-reload.js';
import { dropModel } from './soldier.js';
import * as THREE from 'three';
import { AMMO_OF, DIFF, GAMES, HATS, TEAM_COLORS, WEAPONS, WNAMES } from './config.js';
import { LIMIT, MAPS, currentMap, mapFor } from './world.js';
import { sfx, sfxReload, sfxShot } from './audio.js';
import { showRoomError } from './front.js';
import { joinRoom } from './net.js';
import * as P from './progress.js';
import { applyLook } from './skins.js';
import { $, V3, clamp } from './util.js';
import {
  CAMO_IDS, CH, DROP_ST, HEAL_KEYS, NADE_TYPES, UNIFORM_IDS, Z, _b, angDiff, beginMatch, bleed, bodyC, cancelInvDrag, cfg, corpse, damage, decItems, distVol,
  endGame, ents, game, gunGameStep, hostPeer, idOf, mode, muzzleOf, nearestZombie, newEntity, now, oneLife, openChest, outOfMatch, readyHere, player, poseSoldier, prog,
  receiveLoot, refreshVM, resetBR, resetZombies, respawn, revProg, revived, scoreLimit, setCanopy, setGame, setTag, settings, soldierMesh, spawnNade, spillItems, squadsOn,
  state, stormState, syncStorm, syncZombies, takeItem, teamScore, teams, teamsOn, toMenu, tracer, winnerNow, zHost, zombieState
} from './game.js';
import { applyBotKit, botState, byId, handOffBots, makeBot, myBot, removeNetBot, syncBots } from './bots.js';
import { addFeed, awardKill, scoresChanged, toast, updateScoreTop } from './hud.js';
import { DOM, domState, noteKill, perk, remoteStreak, resumeDom, syncDom } from './modes/cod.js';
import { claimZombieKill, rememberWaveKill } from './modes/zombies.js';
import { remotePing } from './ping.js';
import { parkedState, releaseDriver, remoteVehicle, syncParked, vehicleState } from './vehicles.js';

// ---------- online play ----------
// Every player streams a presence (position, aim, score, a ring of recent events) through the relay.
// Shooters report hits; the player who was hit applies the damage and reports their own death,
// so nobody edits anyone else's health.
// cfg: the room's settings; host: who runs the bots (the server says: whoever has been in the room longest);
// bots: the host's bots as I see them (others' screens); tscore: the host's team scores
export const net = { room: null, status: '', myPeer: Math.random().toString(36).slice(2, 12), seq: 0, ev: [], lastSeq: new Map(), remotes: new Map(), m: 1, sendAt: 0,
  finals: null, catchup: 0, lootMatch: null, lootReplay: [], cfg: null, host: null, bots: new Map(), tscore: null, rosterAt: 0, ready: true, partyHold: false,
  // key: secret, only ever sent to the server; it proves a reconnect is really us (myPeer is public: every presence carries it)
  key: Array.from(crypto.getRandomValues(new Uint8Array(24)), b => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[b & 63]).join('') };
// One snapshot per known opponent after our own socket drops. A new
// arrival (or someone else reconnecting) must not replay their history.
const interrupted = new Map();
const simulationPeer = () => (game === 'dom' || oneLife()) && net.wave?.match === net.m ? net.wave.id : net.host;
export const botHost = () => mode === 'online' && simulationPeer() === net.myPeer;
// the leader locks the room while a battle royale is on (newcomers are turned away) and unlocks it after
export const sendLock = on => { if (mode === 'online' && net.room && net.host === net.myPeer) net.room.control({ t: 'lock', on, m: net.m }); };
export const myHat = HATS[(Math.random() * HATS.length) | 0];
export const r2 = v => Math.round(v * 100) / 100;
export const num = v => (Number.isFinite(+v) ? +v : 0);
export const cleanName = v => String(v || '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯]/g, '').trim().slice(0, 16);
// shop looks are valid too, so friends see what you bought (bots never wear them: randomLook uses the free lists)
const cleanUniform = v => (UNIFORM_IDS.includes(v) || P.premiumOf('uniform').includes(v) || P.EVENT_LOOKS.some(([e]) => e === v) ? v : 'olive');
const cleanCamo = v => (CAMO_IDS.includes(v) || P.premiumOf('camo').includes(v) ? v : 'factory');
const cleanLevel = v => clamp(Math.floor(num(v)), 1, P.MAX_LEVEL);
export const cleanRoom = v => String(v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || 'brawl';

export function netEvent(...e) {
  if (mode !== 'online') return;
  net.ev.push([++net.seq, ...e]); if (net.ev.length > 24) net.ev.shift();
  netSend(true);
}
export function netSend(force) {
  if (!net.room) return;
  const t = performance.now(); if (!force && t < net.sendAt) return; net.sendAt = t + 33;
  // The lobby stage shows the saved primary, even if the previous match
  // ended on a different slot or the next match forces a special weapon.
  const p = player, lobby = state === 'lobby', weapon = lobby ? P.armedWeapon(prog, prog.loadout[0]) : p.guns[p.weapon], wi = weapon.id;
  net.room.presence({ v: 1, n: p.name, c: p.color, m: net.m,
    p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], yw: r2(p.yaw), pt: r2(p.pitch), w: wi,
    a: state === 'playing' && p.alive ? 1 : 0, dd: p.alive ? 0 : 1, hp: Math.ceil(p.hp), k: p.kills, d: p.deaths, ev: net.ev,
    cr: r2(p.crouch), sl: r2(p.slideK), tm: p.team, dr: p.drop ? DROP_ST.indexOf(p.drop.stage) : 0,
    bs: net.finals === net.m && net.botTeams?.length && !botHost() ? Array.from(net.bots.values(), b => b.bid) : undefined,
    bt: botHost() ? botState() : undefined, sto: botHost() && oneLife() ? stormState() : undefined, tsc: botHost() && teamsOn() ? teamScore() : undefined,
    th: botHost() && game === 'tdm' ? teams.humans.history() : undefined,
    sk: prog.uniform, cm: prog.camo[wi], lv: P.level(prog), su: quiet(weapon), lb: lobby ? 1 : 0, rd: readyHere() && net.ready ? 1 : 0, ov: state === 'over' ? 1 : 0,
    vh: p.vehicle && p.alive ? [...vehicleState(p.vehicle), p.vehicle.parkRev] : undefined,
    vp: game === 'br' ? parkedState(net.myPeer, botHost()) : undefined,
    rl: p.reloading && p.alive ? r2(p.reloadEnd - p.reloadStart) : undefined,
    kn: p.knock && p.alive ? Math.max(1, Math.ceil(p.knock.hp)) : undefined, rv: p.rev && p.alive ? [idOf(p.rev.who), r2(revProg(p))] : undefined,
    hl: p.useT && p.alive ? [HEAL_KEYS.indexOf(p.useT.type), r2(clamp((now - p.useT.start) / (p.useT.end - p.useT.start), 0, 1))] : undefined,
    dh: game === 'dom' ? 1 : undefined, ds: game === 'dom' && DOM.pendingTick !== null ? 1 : undefined,
    wh: game === 'zombies' ? 1 : undefined,
    zr: game === 'zombies' ? 1 : undefined,
    z: game === 'zombies' && zHost() ? zombieState() : undefined, iv: oneLife() && p.alive ? invState(p) : undefined,
    gh: perk(p, 'ghost') ? 1 : undefined, dom: botHost() && game === 'dom' ? domState() : undefined });
}
// how quiet a gun is: 1 suppressed (hushed, no red dot), 2 subsonic rounds (no red dot)
export const quiet = w => (w.sup ? 1 : w.hush ? 2 : 0);
// battle royale: what I carry, for a squadmate spectating me: [held gun, its mag, spare ammo for it, bandages, medkits,
// frags, then id, rarity + 10 x build, and slot for each gun]
function invState(p) {
  const w = p.guns[p.weapon], at = w && AMMO_OF[w.id];
  return [p.weapon, p.ammo[p.weapon] | 0, at ? p.res[at] | 0 : 0, p.heals.bandage | 0, p.heals.medkit | 0, p.frags | 0, ...p.guns.flatMap(g => [g.id, (g.rar | 0) + 10 * (g.build | 0), g.slot | 0])];
}
export function startOnline(code) {
  const opts = { map: mapFor(game, settings.map), game, bots: settings.bots, diff: settings.diff, ts: settings.ts, lim: settings.lim, side: settings.side, sq: settings.sq, hok: settings.hok, fill: settings.fill === 0 ? 0 : 1, teams: settings.teams | 0, pub: settings.pub ? 1 : 0 };
  net.room = joinRoom(code, net.myPeer, net.key, opts, {
    onPeer: (id, presence, seat) => {
      if (net.catchup > 0) net.catchup--;
      applyRemote(id, presence, seat);
    },
    onFinal: ({ m, win, places, fallback, botTeams }) => {
      if (!oneLife() || !Number.isSafeInteger(m) || m < net.m) return;
      // The lock arrives before the leader's first presence for the round.
      if (win === undefined && !fallback) { cancelFinish(); net.finals = m; net.botTeams = botTeams; net.rosterAt = 0; return; }
      if (net.finals !== m) return;
      net.finals = null;
      if (net.m !== m) return;
      if (fallback) { checkWinOnline(); return; }
      if (state === 'lobby') { sendLock(false); return; }
      if (!activeMatch() || !squadsOn() || !Number.isInteger(win) || win < -1 || win >= 12) return;
      const result = win === -1 ? { draw: true } :
        { team: win, name: 'Squad ' + (win + 1), place: places?.[player.team] };
      endGame(result);
      netSend(true);
    },
    onLoot: ({ m, rows }) => {
      if (game !== 'br' || !Number.isSafeInteger(m) || m < net.m || !Array.isArray(rows)) return;
      // The lock can arrive before the leader's first match presence.
      if (net.lootMatch !== m) net.lootReplay = [];
      net.lootMatch = m;
      if (m === net.m && state !== 'lobby') receiveLoot(rows);
      else net.lootReplay.push(...rows);
    },
    onHost: setHost,
    onWave: wave => setHost(net.host, wave),
    onRoom: ({ map, game: g, cfg: c, team, host, wave, pub, loot, catchup, finals, botTeams }) => {
      net.finals = finals ?? null; net.botTeams = botTeams;
      net.catchup = clamp(catchup | 0, 0, 11);
      net.lootMatch = loot ?? null;
      net.lootReplay = [];
      net.map = map; net.pub = pub !== false;
      const changed = GAMES[g] && g !== 'aim' && g !== game;
      if (changed) { setGame(g); resetZombies(); player.kills = player.deaths = 0; toast('This room plays <em></em>', GAMES[g], false); }
      if (c && typeof c === 'object') net.cfg = { bots: clamp(c.bots | 0, 0, 11), diff: DIFF[c.diff] ? c.diff : 'normal', ts: clamp(c.ts | 0, 1, 6), lim: clamp(c.lim | 0, 5, 100), side: c.side, sq: clamp(c.sq | 0, 1, 4), hok: [0, 25, 50].includes(c.hok) ? c.hok : 0, fill: c.fill === 0 ? 0 : 1, teams: clamp(c.teams | 0, 0, 6) };
      player.team = teamsOn() ? (team === 1 ? 1 : 0) : squadsOn() ? clamp(team | 0, 0, 11) : undefined;
      if (squadsOn()) toast('You are in squad <em></em>', String((player.team | 0) + 1), false);
      player.color = teamsOn() ? TEAM_COLORS[player.team] : myHat;
      setHost(host, wave);
      const mapChanged = map !== currentMap;
      if (changed || mapChanged) { interrupted.clear(); resetBR(map); respawn(player); refreshVM(); }
      scoresChanged(); updateScoreTop(); netSend(true);
      updateNetStatus();
    },
    onLeave: id => {
      // Resolve the runner before removing peers (mixed-version rooms
      // can elect by peer ID). Never infer kills from a score change alone.
      const runner = game === 'zombies' ? hostPeer() : simulationPeer();
      if (id === null || id === runner) {
        for (const b of net.bots.values()) silenceRemoteReload(b);
      }
      const wave = id === null && game === 'zombies' ?
        { game, runner, wave: Z.wave, targets: new Set(Z.byId.keys()) } : null;
      // Catch-up is per peer. Another disconnect may arrive partway
      // through the relay's snapshot. Keep peers we haven't seen yet.
      if (!activeMatch()) interrupted.clear();
      else if (id !== null) interrupted.delete(id);
      for (const r of [...net.remotes.values()]) {
        if (id !== null && r.peer !== id) continue;
        if (id === null && activeMatch() && r.m === net.m && !r.lobby) {
          if (game === 'tdm' || oneLife()) interrupted.set(r.peer, {
            game, deaths: r.deaths,
            bots: r.peer === runner ? new Map([...net.bots].map(([key, b]) => [key, b.deaths])) : null
          });
          if (wave) interrupted.set(r.peer, wave);
        }
        if (game === 'zombies' && r.m === net.m && !r.lobby && !r.dead && !r.over) Z.missing.set(r.peer, 3);
        removeRemote(r);
      }
      // A room holds twelve players including us. If the roster changed
      // while offline, prefer recent snapshots over absent former players.
      while (interrupted.size > 11) interrupted.delete(interrupted.keys().next().value);
      updateNetStatus();
    },
    onStatus: s => {
      if (net.status === 'ready' && s !== 'ready') { cancelFinish(); cancelInvDrag(); }
      if (s !== 'ready') net.goAt = 0;
      net.status = s; updateNetStatus();
      const message = {
        busy: 'Match in progress. Try again when it ends.',
        full: 'Room or server full. Try another room or wait a moment.',
        kicked: 'The leader removed you. Choose another room.',
        taken: 'Player ID in use. Reload or choose another room.'
      }[s];
      if (message) { toMenu(); showRoomError(message, s === 'busy' || s === 'full'); }
    },
  });
  netSend(true);
}
export function leaveRoom() {
  cancelFinish();
  if (net.room) net.room.leave();
  net.finals = null; net.catchup = 0; net.lootMatch = null; net.lootReplay = []; net.room = null; net.status = ''; net.map = null;
  for (const r of [...net.remotes.values()]) removeRemote(r);
  for (const b of [...net.bots.values()]) removeNetBot(b);
  net.partyHold = false; net.goAt = 0;
  interrupted.clear(); net.lastSeq.clear(); net.ev = []; net.cfg = null; net.host = null; net.wave = null; net.tscore = null;
  resetZombies();
}
function removeRemote(r) {
  resetMovement(r);
  stopRemoteReload(r);
  if (game === 'tdm' && r.m === net.m) teams.humans.remember(r.peer);
  net.goAt = 0;
  releaseDriver(r); dropModel(r.mesh); net.remotes.delete(r.peer);
  if (!net.remotes.size && net.ready && readyHere()) net.partyHold = true;
  const i = ents.indexOf(r); if (i >= 0) ents.splice(i, 1);
  scoresChanged(); if (state !== 'menu') updateScoreTop();
}
export function applyRemote(id, s, seat) {
  if (typeof id !== 'string' || !/^[a-z0-9]{4,16}$/.test(id) || id === net.myPeer) return;
  let r = net.remotes.get(id);
  // Once a new BR round is running, stale snapshots cannot restore the
  // previous squad's inventory, spectator targets or ready votes.
  if (oneLife() && activeMatch() && (s.m | 0) < net.m && (!s.lb || r?.m === net.m)) return;
  if (s.v !== 1 || !Array.isArray(s.p)) { if (r) removeRemote(r); return; }
  // During recovery the owner may be silent. Only the assigned simulator
  // can bring a ready player into that round. The owner starts later rounds.
  const delegated = (game === 'dom' || game === 'zombies') && net.wave?.match === (s.m | 0);
  const canStart = delegated ? id === net.wave.id &&
    (game === 'zombies' || (s.ov !== 1 && Array.isArray(s.dom) && s.dom.length >= 8)) : id === net.host;
  const newer = state === 'lobby' ? (s.m | 0) > net.lobbyFrom : outOfMatch() && (s.m | 0) > net.m;
  if (net.ready && canStart && s.lb !== 1 && newer && canEnterRound(net, game, s, scoreLimit())) {
    beginMatch(s.m | 0, false);
  }
  let beforeDrop;
  if (!r) {
    const previous = interrupted.get(id);
    if (previous?.game === game && (s.m | 0) === net.m && s.lb !== 1) beforeDrop = previous;
    interrupted.delete(id);
    const name = cleanName(s.n) || 'Player', color = /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : '#cccccc';
    r = newEntity(name, color, false);
    Object.assign(r, { remote: true, peer: id, target: new V3(), tyaw: 0, sk: cleanUniform(s.sk), cm: cleanCamo(s.cm), lv: cleanLevel(s.lv) });
    r.mesh = soldierMesh(name, color, true, { uniform: r.sk, camo: r.cm, lv: r.lv }); r.mesh.visible = false;
    net.goAt = 0;
    net.partyHold = false;
    net.remotes.set(id, r); ents.push(r);
    // The relay may still hold the successor's pre-election presence.
    // Wait for its first wave snapshot, never for arbitrary future events.
    if (beforeDrop?.game === 'zombies' && beforeDrop.runner !== id &&
        id === (net.wave?.match === net.m ? net.wave.id : net.host))
      r.waveCatchup = { ...beforeDrop, match: net.m, until: performance.now() + 5000 };
    // Skip pre-join history. A returning shooter gets only missed credits.
    if (beforeDrop === undefined) net.lastSeq.set(id, (Array.isArray(s.ev) ? s.ev : []).reduce((a, e) => Math.max(a, num(e && e[0])), 0));
    if ((s.m | 0) > net.m && player.kills === 0 && player.deaths === 0) setMatch(s.m | 0);
    if (state === 'playing') toast(`<em></em> joined`, name, false);
    updateNetStatus();
  }
  const pl = LIMIT * 1.5; // riders on the blimp can be past the edge, and high up
  r.target.set(clamp(num(s.p[0]), -pl, pl), clamp(num(s.p[1]), 0, 120), clamp(num(s.p[2]), -pl, pl));
  r.tyaw = num(s.yw); r.pitch = clamp(num(s.pt), -1.5, 1.5); r.weapon = clamp(s.w | 0, 0, WEAPONS.length - 1);
  r.iv = Array.isArray(s.iv) && s.iv.length <= 40 ? s.iv : null;
  r.hp = num(s.hp); r.kills = Math.max(0, s.k | 0); r.deaths = Math.max(0, s.d | 0); r.m = s.m | 0;
  // A cancel and re-ready can both arrive between two UI updates.
  if (r.ready !== (s.rd === 1)) net.goAt = 0;
  // A guest browsing the lobby has not taken a bot seat yet.
  if (teamsOn() && botHost() && r.m === net.m && r.lobby && s.lb !== 1) net.rosterAt = 0;
  r.lobby = s.lb === 1; r.ready = s.rd === 1; r.over = s.ov === 1; r.dead = s.dd === 1; // lb: waiting in the lobby; a: in play right now; dd: actually down (paused players are neither)
  r.gh = s.gh === 1; // Root Ghost: never a red dot on my minimap
  r.crouch = clamp(num(s.cr), 0, 1); r.slideK = clamp(num(s.sl), 0, 1); r.su = s.su === 1; r.hush = r.su || s.su === 2;
  // knocked down (their knock bar), the heal in their hands, who they're reviving: for their pose and the bars
  const up = s.a === 1;
  r.knock = up && num(s.kn) > 0 ? { hp: clamp(num(s.kn), 0, 100) } : null;
  r.healT = up && Array.isArray(s.hl) ? HEAL_KEYS[s.hl[0] | 0] || null : null; r.healP = Array.isArray(s.hl) ? clamp(num(s.hl[1]), 0, 1) : 0;
  r.revId = up && Array.isArray(s.rv) && typeof s.rv[0] === 'string' ? s.rv[0].slice(0, 16) : null; r.revP = Array.isArray(s.rv) ? clamp(num(s.rv[1]), 0, 1) : 0;
  // their look: gun camo follows the weapon in hand; the tag shows their level
  const sk = cleanUniform(s.sk), cm = cleanCamo(s.cm), lv = cleanLevel(s.lv);
  if (sk !== r.sk) { r.sk = sk; applyLook(r.mesh.userData.uniM, sk); }
  if (cm !== r.cm) { r.cm = cm; applyLook(r.mesh.userData.gunM, cm); }
  if (lv !== r.lv) { r.lv = lv; setTag(r.mesh, r.name, r.color, lv); }
  const tm = Number.isInteger(seat) && seat >= 0 ? seat : s.tm; // the server's seat when it sends one
  r.team = teamsOn() ? (tm === 0 || tm === 1 ? tm : undefined) : squadsOn() && Number.isInteger(tm) && tm >= 0 && tm < 12 ? tm : undefined;
  r.waveRecovery = s.zr === 1;
  if (game === 'zombies') {
    r.waveSeen = performance.now();
    if (state === 'lobby') r.inviteWave = validWave(s.z)
      ? { number: s.z.w, left: s.z.n, over: s.z.o === 1 } : null;
  }
  if (game === 'dom') r.domSeen = performance.now();
  const authoritative = id === simulationPeer() && !botHost() && r.m === net.m;
  if (state === 'lobby' && teamsOn()) r.inviteTotals = authoritative ? teamTotals(game, s) : null;
  if (authoritative) {
    syncBots(s.bt); if (oneLife()) syncStorm(s.sto); if (game === 'dom') syncDom(s.dom);
    net.tscore = Array.isArray(s.tsc) ? [Math.max(0, s.tsc[0] | 0), Math.max(0, s.tsc[1] | 0)] : null;
    if (game === 'tdm' && s.th) teams.humans.sync(s.th, net.tscore);
  }
  const alive = s.a === 1;
  if (alive && !r.alive) { r.alive = true; r.pos.copy(r.target); r.yaw = r.tyaw; r.mesh.visible = true; poseSoldier(r, 0); }
  else if (!alive && r.alive) { resetMovement(r); r.alive = false; r.mesh.visible = false; }
  remoteDrop(r, s.dr);
  remoteReload(r, r.m === net.m && !r.dead && !r.over && !r.lobby ? s.rl : 0);
  // A paused driver is hidden (a = 0), but still occupies the seat until
  // exit, death or disconnect. Ignore seat claims from previous matches.
  const driving = r.m === net.m && !r.dead && !r.lobby && !r.over;
  if (remoteVehicle(r, driving ? s.vh : null, net.myPeer)) toast(`<em></em> got to the wheel first`, r.name, false);
  if (game === 'br' && r.m === net.m && !r.lobby && s.vp) syncParked(s.vp, id, id === net.host);
  const last = net.lastSeq.get(id) || 0; let max = last;
  for (const e of (Array.isArray(s.ev) ? s.ev : [])) {
    const sq = num(e && e[0]); if (!(sq > max)) continue;
    // Staggered rematches can still deliver the previous round's ring.
    // Consume its sequence numbers without applying the events to this one.
    max = sq;
    if (r.m !== net.m) continue;
    if (beforeDrop === undefined) handleNetEvent(r, e);
    else if (activeMatch()) recoverCredit(beforeDrop, r, s, e);
  }
  net.lastSeq.set(id, max);
  // Process kills before a final wave snapshot can close the scoreboard.
  if (game === 'zombies' && s.z && r.m === net.m && hostPeer() === id) {
    // A new runner can corroborate the old runner's confirmation. This
    // field is ignored on ordinary frames and on a player's first join.
    const catchup = r.waveCatchup;
    if (catchup) r.waveCatchup = null;
    if (catchup?.match === net.m && performance.now() <= catchup.until && state === 'playing' && Array.isArray(s.z.credits)) {
      for (const row of s.z.credits.slice(-8)) {
        if (Array.isArray(row) && row.length === 4 && row[0] === net.myPeer && removedTarget(catchup, s.z, row[3]))
          creditWaveKill(row[1], row[2], row[3]);
      }
    }
    syncZombies(s.z);
  }
  scoresChanged(); if (state !== 'menu') updateScoreTop();
  checkWinOnline();
}
function removedTarget(before, z, id) {
  return before.targets.has(id) && Array.isArray(z?.l) && Number.isInteger(z.w) && Number.isSafeInteger(z.id) && z.id > id &&
    z.w >= before.wave && !z.l.some(row => row?.[0] === id);
}
// Catch-up is reward-only. A bot may already be alive at a new spawn.
// Require the same simulator and corroborate the event against both snapshots.
function recoverCredit(before, r, snapshot, e) {
  if (before.game === 'zombies') {
    if (r.peer !== before.runner || e[1] !== 'zx' || !removedTarget(before, snapshot.z, e[5])) return;
    handleNetEvent(r, e); // checks current runner, shooter, weapon and zombie ID
    return;
  }
  if (e[1] === 'x' && e[2] === net.myPeer && before.deaths < r.deaths &&
      Number.isInteger(e[3]) && e[3] >= 0 && e[3] < WNAMES.length) {
    before.deaths++;
    creditRemoteKill(r, wname(e[3]), e[4] === 1);
  }
  if (e[1] !== 'bx' || e[3] !== net.myPeer || !before.bots || r.peer !== simulationPeer() ||
      !Array.isArray(snapshot.bt) || !Number.isInteger(e[2]) ||
      !Number.isInteger(e[4]) || e[4] < 0 || e[4] >= WNAMES.length) return;
  const id = 'b' + e[2], bot = net.bots.get(id), deaths = before.bots.get(id);
  if (!bot || deaths === undefined || bot.deaths <= deaths) return;
  before.bots.set(id, deaths + 1);
  creditRemoteKill(bot, wname(e[4]), e[5] === 1);
}

function handleNetEvent(r, e) {
  const type = e[1];
  if (type === 's') {
    if (e.length >= 6 && r.alive && r.weapon === e[2]) faceRemoteShot(r);
    const from = muzzleOf(r);
    for (let i = 3; i + 2 < e.length && i < 12; i += 3) tracer(from, new V3(num(e[i]), num(e[i + 1]), num(e[i + 2])), false, r.weapon === e[2] ? r : null, i === 3);
    sfxShot(clamp(e[2] | 0, 0, WEAPONS.length - 1), distVol(r.pos), { sup: !!r.su, by: r });
    r.shotAt = now;
    if (!r.hush && WEAPONS[e[2] | 0]?.kind !== 'melee') r.firedAt = now; // a red dot for a moment
  } else if (type === 'h') {
    // a hit on me, or (if I run the zombies) on one of my zombies
    const wn = wname(e[5]), amt = clamp(num(e[3]), 0, 250);
    if (e[2] === net.myPeer && state === 'playing') {
      if (wn === 'Zombie' && (game !== 'zombies' || r.m !== net.m || r.peer !== hostPeer())) return; // only the zombies' runner bites, and only in Zombies
      const src = wn === 'Zombie' ? nearestZombie(player.pos) || r : (typeof e[6] === 'string' && net.bots.get(e[6])) || r; // a bot's shot, or theirs
      damage(player, amt, src, wn, e[4] === 1, null);
    } else if (typeof e[2] === 'string' && e[2][0] === 'z' && game === 'zombies' && r.m === net.m && zHost()) {
      const z = Z.byId.get(+e[2].slice(1)); if (z && z.alive) damage(z, amt, r, wn, e[4] === 1, null);
    } else if (typeof e[2] === 'string' && e[2][0] === 'b' && botHost()) {
      const b = myBot(e[2]); if (b && b.alive) damage(b, amt, r, wn, e[4] === 1, null);
    }
  } else if (type === 'x') {
    const k = byId(e[2]);
    remoteDied(r, k === r ? null : k, wname(e[3]), e[4] === 1);
  } else if (type === 'bx') {
    // one of the host's bots went down
    const b = r.peer === simulationPeer() && net.bots.get('b' + (e[2] | 0));
    if (b) remoteDied(b, byId(e[3]), wname(e[4]), e[5] === 1);
  } else if (type === 'kn') {
    // someone went down (them, or one of the host's bots): the feed, and a toast if it was me
    const v = e[2] === r.peer ? r : r.peer === simulationPeer() && typeof e[2] === 'string' ? net.bots.get(e[2]) : null;
    if (v) { const by = byId(e[3]); addFeed(by, v, wname(e[4]), e[5] === 1, true); if (by === player && state === 'playing') { sfx.kill(); toast('Knocked <em></em>', v.name, e[5] === 1); } }
  } else if (type === 'rv') {
    // a squadmate got me (or, if I run the bots, one of mine) back up
    const by = byId(e[3]) || r;
    if (e[2] === net.myPeer && state === 'playing') revived(player, by);
    else if (typeof e[2] === 'string' && e[2][0] === 'b' && botHost()) { const b = myBot(e[2]); if (b) revived(b, by); }
  } else if (type === 'n') {
    const t = NADE_TYPES[clamp(e[8] | 0, 0, NADE_TYPES.length - 1)], v = c => clamp(num(c), -60, 60);
    const nl = LIMIT + 10, pos = new V3(clamp(num(e[2]), -nl, nl), clamp(num(e[3]), -5, 130), clamp(num(e[4]), -nl, nl));
    // one of the host's bots threw or fired it: theirs, so its blast hurts and credits like the bot's
    const who = (typeof e[9] === 'string' && e[9] && r.peer === simulationPeer() && net.bots.get(e[9])) || r;
    spawnNade(pos, new V3(v(e[5]), v(e[6]), v(e[7])), who, t);
    if (t === 'rocket') sfxShot(4, distVol(who.pos), { by: who });
  } else if (type === 'c') {
    openChest(e[2] | 0, r, true);
  } else if (type === 'pk' && net.lootMatch !== net.m) {
    const it = CH.byId.get(String(e[2])); if (it) takeItem(it, true);
  } else if (type === 'dp' && oneLife()) {
    const pl = LIMIT * 1.5;
    spillItems(r.peer + ':' + num(e[0]), decItems(e.slice(5).map(num)), clamp(num(e[2]), -pl, pl), clamp(num(e[3]), 0, 120), clamp(num(e[4]), -pl, pl));
  } else if (type === 'pg') {
    remotePing(r, e); // a squadmate's or teammate's ping
  } else if (type === 'ks') {
    remoteStreak(r, e[2] | 0); // a killstreak: their scan (mine too if they're on my team), or a warning
  } else if (type === 'zx') {
    if (game !== 'zombies' || r.m !== net.m || r.peer !== hostPeer() || !validWaveWeapon(e[3])) return;
    if (e[2] !== net.myPeer) rememberWaveKill(e[2], e[3], e[4], e[5]);
    else if (state === 'playing') creditWaveKill(e[3], e[4], e[5], e.length === 5);
  }
}
function validWaveWeapon(w) {
  return Number.isInteger(w) && w >= 0 && w < WNAMES.length && WNAMES[w] !== 'Zombie' && WNAMES[w] !== 'Storm';
}
function creditWaveKill(weapon, head, id, legacy = false) {
  if (!validWaveWeapon(weapon) || (!legacy && !claimZombieKill(id))) return;
  player.kills++; sfx.kill(); awardKill(wname(weapon), head === 1); updateScoreTop();
}
const wname = i => WNAMES[clamp(i | 0, 0, WNAMES.length - 1)];
// someone else started a reload (rl: its length in seconds): play it where they stand
function playReload(r, duration, shells) {
  return sfxReload(r.weapon, duration, distVol(r.pos) * 0.9, shells, r);
}
export function remoteReload(r, rl) {
  updateRemoteReload(r, state === 'playing' || state === 'paused' ? rl : 0, now, playReload);
}
// someone else's drop stage (0 on the ground, then ride, fall, glide): hidden and safe on the blimp, canopy while gliding
export function remoteDrop(r, v) {
  const st = DROP_ST[clamp(v | 0, 0, 3)];
  r.drop = st ? { stage: st } : null;
  if (r.alive) r.mesh.visible = st !== 'ride';
  setCanopy(r, st === 'glide');
}
function creditRemoteKill(r, wname, head) {
  player.kills++; gunGameStep(player); sfx.kill(); toast(`Eliminated <em></em>`, r.name, head);
  // A respawn position cannot establish a longshot or revenge medal.
  awardKill(wname, head, r.alive ? undefined : r); netSend(true);
}
function remoteDied(r, k, wname, head) {
  resetMovement(r);
  stopRemoteReload(r);
  r.alive = false; r.mesh.visible = false;
  bodyC(r, _b); r.drop = null; setCanopy(r, false); bleed(_b, true, 1);
  corpse(r, k);
  addFeed(k, r, wname, head);
  if (k === player && activeMatch()) creditRemoteKill(r, wname, head);
  else if (k && k.ai) { k.kills++; gunGameStep(k); } // a bot I run got them
  if (k && k !== r) noteKill();
  scoresChanged(); updateScoreTop(); checkWinOnline();
}
export function updateRemotes(dt) {
  for (const r of [...net.remotes.values(), ...net.bots.values()]) {
    if (!r.alive) continue;
    const px = r.pos.x, pz = r.pos.z;
    if (r.pos.distanceTo(r.target) > 6) { resetMovement(r); r.pos.copy(r.target); }
    else r.pos.lerp(r.target, 1 - Math.pow(0.0001, dt));
    r.yaw += angDiff(r.yaw, r.tyaw) * Math.min(1, dt * 16);
    r.vel.set((r.pos.x - px) / Math.max(dt, 1e-3), 0, (r.pos.z - pz) / Math.max(dt, 1e-3));
    poseSoldier(r, dt);
  }
}
// A final storm pulse or trade can arrive in several ordered presences.
// Allow the last credits to land, then recompute from the current roster.
let finishTimer;
function cancelFinish() {
  clearTimeout(finishTimer);
  finishTimer = undefined;
}
const activeMatch = () => state === 'playing' || (oneLife() && state === 'paused');
export function checkWinOnline() {
  if (mode !== 'online' || !activeMatch()) return;
  if (oneLife() && net.finals === net.m) return;
  const w = winnerNow();
  if (!oneLife()) { if (w) endGame(w); return; }
  if (!w) { if (finishTimer !== undefined) cancelFinish(); return; }
  if (finishTimer !== undefined) return;
  const room = net.room, match = net.m;
  finishTimer = setTimeout(() => {
    finishTimer = undefined;
    if (mode !== 'online' || !oneLife() || !activeMatch() || room !== net.room || match !== net.m) return;
    const final = winnerNow();
    if (final) { endGame(final); netSend(true); }
  }, 180);
}

// Reconcile local and remote bots when a match-scoped assignment expires.
export function setMatch(m) {
  cancelFinish();
  if (net.m !== m) {
    for (const r of [...net.remotes.values(), ...net.bots.values()]) {
      resetMovement(r);
      stopRemoteReload(r);
    }
    interrupted.clear();
    if (oneLife()) for (const b of [...net.bots.values()]) removeNetBot(b);
  }
  if (game === 'dom' || oneLife()) setHost(net.host, net.wave?.match === m ? net.wave : null, m);
  else net.m = m;
}

// the server says who runs the bots; if that's now me, I take over the ones I was drawing, as they were
function setHost(id, wave = null, match = net.m) {
  const wasHost = botHost();
  net.wave = wave; net.m = match;
  if (net.host !== id) net.goAt = 0;
  net.host = typeof id === 'string' ? id : null;
  if (net.host === net.myPeer && state === 'lobby') net.unlockDue = true; // took the lead in the lobby: unlock when the match is over
  if (wasHost && !botHost()) handOffBots();
  if (!botHost() || wasHost) return;
  if (game === 'dom') resumeDom();
  const promoted = [];
  for (const nb of [...net.bots.values()]) {
    removeNetBot(nb);
    const b = makeBot(nb.team, cfg().diff, nb.name, nb.bid);
    b.kills = nb.kills; b.deaths = nb.deaths;
    if (nb.alive) {
      b.pos.copy(nb.target); b.yaw = nb.tyaw; b.mesh.position.copy(b.pos);
      if (oneLife()) promoted.push([b, nb]);
    } else {
      b.alive = false; b.hp = 0; b.drop = null; b.mesh.visible = false; b.respawnAt = oneLife() ? Infinity : now + 2;
    }
  }
  // Resolve knock credit only after every promoted bot has a local identity.
  for (const [b, nb] of promoted) applyBotKit(b, nb);
  // A late joiner may never have seen some departed players or removed
  // bots. Preserve only the difference from the previous host's totals.
  if (net.tscore && game === 'tdm') {
    const known = teamScore();
    for (const t of [0, 1]) teams.bank[t] += Math.max(0, net.tscore[t] - known[t]);
  }
  net.tscore = null;
}

export function updateNetStatus() {
  const el = $('netStatus');
  if (mode !== 'online') { el.hidden = true; return; }
  el.hidden = false;
  const n = net.remotes.size, rm = `Room ${settings.room} · ${MAPS[net.map || currentMap]} · ${GAMES[game]} · `;
  const bots = soloBots(net, game);
  el.classList.toggle('connected', net.status === 'ready' && (n > 0 || bots !== null));
  el.textContent = net.status === 'full' ? `${rm}room is full, quit and try another code`
    : net.status === 'busy' ? `${rm}match in progress`
    : net.status !== 'ready' ? `${rm}connecting…`
    : n ? `${rm}${n + 1} players`
    : bots === 0 ? `${rm}practice alone`
    : bots ? `${rm}${bots} ${bots === 1 ? 'bot' : 'bots'}`
    : `${rm}waiting for friends (Esc → Copy invite link)`;
}
