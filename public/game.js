// Spud Brawl: an arena shooter. The game itself: rendering, physics, combat, loot, matches and the main loop.
import { poseFacing } from './shot-facing.js';
import { chestLight, chestParts, chestSpent } from './chest.js';
import * as THREE from 'three';
import { movementGrid } from './nearby.js';
import { rayWorld, blastCover, blockedStep } from './cover.js';
export { rayWorld };
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { R128_TONE, r128Lights, lerpSRGB } from './look.js';
import {
  ACTIONS, AMMO, AMMO_OF, DEFAULT_BINDS, DOM as DOM_RULES, EVENT, EYE, FRAGS, G, GAMES, GUNGAME, H, HEALS, JUMP, KNIFE, KNOCK, MAX_SLOTS, MOVE, PLAYER_COLOR, R,
  RARITY, SCORE_LIMIT, SNIPER, STEP, TEAM_NAMES, THROWABLES, WEAPONS, WNAMES, eventOn, keyName, validCode
} from './config.js';
import { CHESTS, HALF, ICE, LIMIT, MAPS, PADS, PAD_R, SPAWNS, STAIRS, boxGeo, boxes, currentMap, loadMap, mapFor, mapLook } from './world.js';
import { ammoProp, bandageProp, gunProp, heldProps, kitProp, lootBeam, lootGlow, medkitProp, nadeProp } from './loot.js';
import { boom, chipGeo, clearEffects, initEffects, impactPreparations, puff, spark, streak, updateEffects } from './effects.js';
import { stairUnder } from './treads.js';
import { LAND, SLIDE, movementCue, resetMovement } from './strides.js';
import { underfoot } from './footing.js';
import { blimpSound, initAudio, setVolume, sfx, sfxDry, sfxReload, sfxShot, toggleMute, wind } from './audio.js';
import { setMusic, setMusicOn } from './music.js';
import * as P from './progress.js';
import { chestLoot as rollChest } from './chestroll.js';
import { brGun, gunTitle, nextPart, packGun, partNames, styleName, unpackGun } from './brguns.js';
import { ATTACH } from './attachments.js';
import { applyLook } from './skins.js';
import { drawFront, frontState, frontUp, profileChanged } from './front.js';
import { teamTally } from './team-tally.js';
import { readGuest } from './device-progress.js';
import { boards, initAccount, postScore, progressSaved, startRun } from './account.js';
import { $, V3, clamp, rand } from './util.js';
import { remoteReloadPose, stopRemoteReload } from './remote-reload.js';
import { byId, navPoint, setupBots, stairWaypoint, updateBot, updateRoster } from './bots.js';
import {
  applyRemote, botHost, checkWinOnline, cleanName, cleanRoom, leaveRoom, myHat, net, netEvent, netSend, num, r2, sendLock, setMatch, startOnline,
  updateNetStatus, updateRemotes
} from './netsync.js';
import {
  MM, addFeed, awardKill, buildTable, clearBanners, fillLevelBar, fx, gainXP, hitMarker, loadoutChanged, resetRun, run, showRewards, scoresChanged, setText,
  toast, toggleBigMap, updateHUD, updateProfile, updateScoreTop
} from './hud.js';
import { moveMapCursor, pingAim, pingMap, updatePings } from './ping.js';
import { VEH, driveVehicle, enterVehicle, exitVehicle, nearVehicle, resetVehicles, updateVehicles } from './vehicles.js';
import { AIM, aimTarget, startAim, stopAim, updateAim } from './modes/aim.js';
import { boardRow, newRun } from './modes/runs.js';
import { resetZombies, updateZombies, Z, zombieDied } from './modes/zombies.js';
import { DOM, KS, noteKill, perk, resetCod, updateCod, updateCodHud } from './modes/cod.js';
import {
  brAlive, brKey, dropPress, FLIGHT, floorBelow, hashStr, inMatch, isAliveNow, newBrSeed, resetFlight, resetStorm, resetSupply, rng, setCanopy,
  startDrop, storm, SUPPLY, updateDrop, updateFlight, updateStorm, updateSupply
} from './modes/br.js';
export {
  botDrop, brAlive, DROP_ST, FLIGHT, flightT, LOOT_WINDOW, setCanopy, storm, stormState, stormText, SUPPLY, supplyStatus, syncStorm, updateSupply
} from './modes/br.js';
import {
  applyInvite, enterLobby, initMenu, inviteLink, outOfMatch, readyOutFrame, renderLobbyUI, toggleReadyOut, updateLobby, updateReadyOut
} from './menu.js';
import { diveOf } from './config.js';
import { listen } from './space.js';
import { clearPendingInput, freeMouse, initInput, keys, letGo, plWorks, releaseAim, requestLock, softLock, takeMouse, updatePlayer, zoomed } from './player.js';
import { TOUCH, touchUI, updateTouch } from './touch.js';
import { initModels, loadModel, MODELS } from './models.js';
import { advanceAim, advanceVM, resetViewPose, dressGuns, initVM, prepareFlash, muzzleLocal, poseHeal, poseVM, showGun, vm, vmGun } from './viewmodel.js';
import { ic } from './icons.js';
import { gunPicture } from './gun3d.js';
import { Q, distanceTier, setQuality, settleFrames, watchFrames } from './quality.js';
import { surfaceDetail } from './surfaces.js';
import { LOOKS } from './looks.js';
import { blendLegs, detailFor, dressSoldier, dropModel, fallbackWeapon, fallenCopy, hasModel, poseModel, preloadSoldier } from './soldier.js';
export { plWorks, relockAfterDeath, requestLock, zoomed } from './player.js';
export { outOfMatch, readyHere, readyOutFrame } from './menu.js';
export { hostPeer, nearestZombie, resetZombies, syncZombies, Z, zHost, zLeft, zombieState } from './modes/zombies.js';
export { AIM } from './modes/aim.js';

const UP = new V3(0, 1, 0);
// canvas-drawn colour textures are sRGB (three.js r152+ treats an unmarked texture as linear data)
const srgbTex = t => { t.colorSpace = THREE.SRGBColorSpace; return t; };
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- settings ----------
export const settings = { name: 'Soldier', diff: 'normal', bots: 5, sens: 1, adsSens: 1, fov: 75, vol: 1, mode: 'bots', game: 'ffa', room: 'brawl', map: 'depot', music: true, quality: 'auto',
  ts: 4, lim: 25, side: 'together', pub: true, sq: 1, hok: 0, fill: 1 }; // fill: bots fill your squad (battle royale) // hok: battle royale, health back for each elimination (0, 25 or 50) // sq: battle royale squad size (1 solo, 2 duos, 3 trios, 4 squads) // ts: players a side and lim: score to win (team deathmatch); pub: list my room
try { Object.assign(settings, JSON.parse(localStorage.getItem('spudbrawl') || '{}')); } catch (e) {}
setQuality(settings.quality); surfaceDetail(Q.maps); // before the first map is built, so it only fetches what this device will draw
export function saveSettings() { try { localStorage.setItem('spudbrawl', JSON.stringify(settings)); } catch (e) {} }
// progression (XP, unlocks, loadout) is saved per browser, separately from settings
export const prog = readGuest();
export function saveProgress() { progressSaved(prog); }
// an easter egg, on in every mode: this callsign hits 1.5x as hard (guns and frags)
const isMuted = name => String(name || '').trim().toLowerCase() === 'amimutted';
export const binds = { ...DEFAULT_BINDS };
if (settings.binds && typeof settings.binds === 'object') {
  const sb = settings.binds;
  if (!settings.bindsV) { // v2: inventory on Tab, map on M, so scores and mute moved
    if (sb.inv === 'KeyI') delete sb.inv;
    if (sb.scores === 'Tab') delete sb.scores;
    if (sb.mute === 'KeyM') delete sb.mute;
  }
  for (const k in DEFAULT_BINDS) if (validCode(sb[k])) binds[k] = sb[k];
  if (!sb.dropItem && Object.entries(binds).some(([k, c]) => k !== 'dropItem' && c === binds.dropItem)) binds.dropItem = 'KeyH'; // F is already one of your own keys
}
settings.bindsV = 2;

export const bound = a => keys[binds[a]] === true;
export function actionFor(code) { for (const k in binds) if (binds[k] === code) return k; return null; }

// ---------- renderer / scene ----------
export const host = $('game');
// logarithmic depth: surfaces a centimetre apart (markings on the ground, trim on a wall) stay apart even far off,
// where the plain depth buffer ran out of precision and they flickered through each other
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
// filmic tone mapping: the realistic look's contrast and soft highlight roll-off (ACES as r128 applied it: see look.js)
renderer.toneMapping = R128_TONE; renderer.toneMappingExposure = 1.1; // (r128: 1.15)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
initModels(renderer); preloadSoldier(); // the realistic soldier; until it's here (or if it never comes) soldiers are made of boxes
renderer.info.autoReset = false; // counted per frame (world + view model), reset at the start of each tick
host.appendChild(renderer.domElement);
export const canvas = renderer.domElement;

export const scene = new THREE.Scene(); // sky and fog come from the map
export const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 300);
camera.rotation.order = 'YXZ';
scene.add(camera);

const [FILL, SUN] = r128Lights(0.55, 1.2); // r128's intensities in today's units (look.js)
scene.add(new THREE.HemisphereLight(0xc4ced8, 0x3a3830, FILL)); // cool sky fill, dark ground bounce
const sun = new THREE.DirectionalLight(0xffeed8, SUN); // a hard, warm sun
sun.position.set(25, 42, 15);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 130 });
sun.shadow.bias = -0.0008;
scene.add(sun); scene.add(sun.target);

// view-model scene (rendered on top so the gun never clips into walls)
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
const VM_FILL = 0.75, VM_KEY = 2.5;
vmScene.add(new THREE.HemisphereLight(0xfff4dc, 0x6b5a40, VM_FILL));
const vmLight = new THREE.DirectionalLight(0xffffff, VM_KEY); vmLight.position.set(1, 2, 1); vmScene.add(vmLight);
{ const pm = new THREE.PMREMGenerator(renderer); vmScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; vmScene.environmentIntensity = 0.3; pm.dispose(); } // something for the metal to reflect
initVM(vmScene);

// Reading client dimensions after HUD writes can force synchronous layout.
// Keep the last measured CSS size until the game container changes. Window
// events also cover orientation changes and restoration before observer delivery.
let viewWidth = 0, viewHeight = 0, viewRatio = 0, frameNo = 0;
const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
sizeObserver?.observe(host);
function resize() {
  const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, Q.px);
  if (viewWidth === w && viewHeight === h && viewRatio === dpr) return h;
  viewWidth = w; viewHeight = h; viewRatio = dpr;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  camera.aspect = vmCam.aspect = w / h;
  camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
  return h;
}
addEventListener('resize', resize);
addEventListener('pageshow', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) resize(); });
// quality.js says how much to draw; this puts it into effect (step: Auto has stepped down, so keep its choice)
export function applyQuality(step = false) {
  if (!step) setQuality(settings.quality);
  settleFrames(); viewRatio = 0; resize();
  if (sun.shadow.mapSize.x !== Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  renderer.shadowMap.autoUpdate = Q.every === 1; renderer.shadowMap.needsUpdate = true;
  surfaceDetail(Q.maps); setLook(scene.userData.look || null);
}

// ---------- geometry helpers ----------
function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc; if (disc < 0) return null;
  const t = -b - Math.sqrt(disc); return t > 0 ? t : null;
}
export function fwdVec(yaw, pitch, out = new V3()) {
  const c = Math.cos(pitch); return out.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
}
function spreadDir(f, s) {
  const right = new V3().crossVectors(f, UP); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
  const up = new V3().crossVectors(right, f).normalize();
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s;
  return f.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
}
export const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
// How tall someone is right now, as a fraction of standing height: crouching and sliding lower you.
export const poseK = e => (e.knock ? 0.45 : 1 - 0.23 * e.crouch * (1 - e.slideK) - 0.41 * e.slideK); // knocked down: on the ground
// hit spheres at standing height: [height, radius, zone]; scaled down by poseK
const HITS = [[1.67, 0.22, 'head'], [1.25, 0.34, 'body'], [0.55, 0.3, 'legs']], MID = 0.95;
// only the blimp keeps you safe: out of its door you can be shot, skydiving or under the canopy
export const aboard = e => e.drop?.stage === 'ride';
// the middle of one of those spheres. Skydiving you lie flat, head first, tipping further down in a dive (as soldier.js poses it)
export function hitC(e, y, out) {
  if (e.drop?.stage !== 'fall') return out.set(e.pos.x, e.pos.y + y * (e.drop ? 1 : poseK(e)), e.pos.z);
  const tip = -1.42 - 0.63 * diveOf(e.pitch || 0), along = (y - MID) * -Math.sin(tip);
  return out.set(e.pos.x - Math.sin(e.yaw) * along, e.pos.y + MID + (y - MID) * Math.cos(tip), e.pos.z - Math.cos(e.yaw) * along);
}
export const eyePos = (e, out = new V3()) => out.set(e.pos.x, e.pos.y + EYE * poseK(e), e.pos.z);
export const headC = (e, out = new V3()) => hitC(e, 1.67, out);
export const bodyC = (e, out = new V3()) => hitC(e, 1.25, out);

// ---------- physics ----------
function overlaps(e, b, h = H * poseK(e)) {
  return e.pos.x + R > b.min.x && e.pos.x - R < b.max.x && e.pos.z + R > b.min.z && e.pos.z - R < b.max.z && e.pos.y + h > b.min.y && e.pos.y < b.max.y;
}
let solids;
function resetSolids() {
  resetVehicles();
  solids = movementGrid(boxes);
}
export const canStand = e => !solids.at(e.pos).some(b => overlaps(e, b, H));
// Moon Knives plays in low gravity
export const grav = () => (game === 'moon' ? G * 0.38 : G);
export function moveEntity(e, dt) {
  e.vel.y -= grav() * dt;
  e.bumped = false;
  for (const ax of ['x', 'z']) {
    e.pos[ax] += e.vel[ax] * dt;
    for (const b of solids.resolving(e.pos)) {
      if (!overlaps(e, b)) continue;
      if (b.max.y - e.pos.y <= STEP && e.onGround) { e.pos.y = b.max.y; continue; }
      const c = (b.min[ax] + b.max[ax]) / 2;
      e.pos[ax] = e.pos[ax] < c ? b.min[ax] - R - 0.001 : b.max[ax] + R + 0.001;
      e.vel[ax] = 0; e.bumped = true;
    }
  }
  const y0 = e.pos.y;
  e.pos.y += e.vel.y * dt; e.onGround = false;
  if (e.pos.y <= 0) { e.pos.y = 0; if (e.vel.y < 0) e.vel.y = 0; e.onGround = true; }
  // falling: land on the highest floor the feet passed through this frame. A fast fall (off a roof at a low frame
  // rate, out of the blimp) can move more than a thin floor's thickness in one frame, which used to drop you through it
  if (e.vel.y < 0) {
    let top = -Infinity;
    for (const b of solids.at(e.pos)) {
      if (b.max.y > y0 + 0.001 || b.max.y <= e.pos.y || b.max.y <= top) continue;
      if (e.pos.x + R > b.min.x && e.pos.x - R < b.max.x && e.pos.z + R > b.min.z && e.pos.z - R < b.max.z) top = b.max.y;
    }
    if (top > -Infinity) { e.pos.y = top; e.vel.y = 0; e.onGround = true; }
  }
  for (const b of solids.at(e.pos)) {
    if (!overlaps(e, b)) continue;
    if (e.vel.y <= 0 && e.pos.y > b.max.y - 0.7) { e.pos.y = b.max.y; e.vel.y = 0; e.onGround = true; }
    else if (e.vel.y > 0) { e.pos.y = b.min.y - H * poseK(e) - 0.001; e.vel.y = 0; }
  }
  // still inside something (jumped or fell into the side of a crate, a cart or a wall, below where it lifts you onto
  // the top): step out sideways the shortest way. Left inside, the camera sat in the box and the view glitched through it
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const b of solids.resolving(e.pos)) {
      if (!overlaps(e, b)) continue;
      const px = [b.min.x - R - 0.001 - e.pos.x, b.max.x + R + 0.001 - e.pos.x], pz = [b.min.z - R - 0.001 - e.pos.z, b.max.z + R + 0.001 - e.pos.z];
      const dx = Math.abs(px[0]) < Math.abs(px[1]) ? px[0] : px[1], dz = Math.abs(pz[0]) < Math.abs(pz[1]) ? pz[0] : pz[1];
      if (Math.abs(dx) < Math.abs(dz)) { e.pos.x += dx; e.vel.x = 0; } else { e.pos.z += dz; e.vel.z = 0; }
      moved = true;
    }
    if (!moved) break;
  }
  const lim = LIMIT - R; e.pos.x = clamp(e.pos.x, -lim, lim); e.pos.z = clamp(e.pos.z, -lim, lim); // never over the boundary wall
  if (e.onGround) {
    e.launched = false;
    for (const pd of PADS) if (Math.abs(e.pos.y - pd.y) < 0.3 && Math.hypot(e.pos.x - pd.x, e.pos.z - pd.z) < PAD_R) { launch(e, pd); break; }
  }
}
// a jump pad: an arc that peaks `arc` above the landing spot and comes down on it; steering in the air is weak
// until you land, so you get there without touching anything
function launch(e, pd) {
  const g = grav(), vy = Math.sqrt(2 * g * (pd.ty - e.pos.y + pd.arc)), t = vy / g + Math.sqrt(2 * pd.arc / g);
  e.vel.set((pd.tx - e.pos.x) / t, vy, (pd.tz - e.pos.z) / t); e.onGround = false; e.launched = true;
  if (e.slide > 0) e.slide = 0;
  if (e === player) sfx.pad();
}
// how much grip the ground gives: 1 normally, a lot less on ice
// how well feet hold: 1 is normal ground; frozen ponds are slick, and in Frost Fest everything underfoot is a little icy
export const grip = e => {
  if (!e.onGround) return 1;
  if (e.pos.y < 0.1 && ICE.some(([x0, x1, z0, z1]) => e.pos.x > x0 && e.pos.x < x1 && e.pos.z > z0 && e.pos.z < z1)) return 0.14;
  return game === EVENT.game ? 0.32 : 1;
};

// ---------- soldiers ----------
// Built from boxes, facing -z, feet at y = 0. Legs pivot at the hips and knees; the upper body
// (torso, head, arms, gun) leans for crouch and slide, and the arms follow the aim pitch.
const HIP = 0.91;
const SKINS = [0xf1c6a0, 0xd9a47a, 0xb07a52, 0x7a4b2e, 0xe8b894];
export const SM = {
  boot: new THREE.MeshLambertMaterial({ color: 0x2a2620 }), gear: new THREE.MeshLambertMaterial({ color: 0x3b3f2e }),
  visor: new THREE.MeshLambertMaterial({ color: 0x15181c }), glove: new THREE.MeshLambertMaterial({ color: 0x2f2b25 }),
};
export const UNIFORM_IDS = P.UNIFORMS.map(u => u[0]), CAMO_IDS = P.CAMOS.map(c => c[0]);
export const pick = a => a[(Math.random() * a.length) | 0];
export const randomLook = () => ({ uniform: pick(UNIFORM_IDS), camo: pick(CAMO_IDS.filter(c => c !== 'nebula')) });
function piece(parent, mat, w, h, d, x, y, z) {
  const m = new THREE.Mesh(boxGeo, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
// name tag over a soldier; lv adds a level badge in front of the name
function nameSprite(name, color, lv) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 64;
  const g = c.getContext('2d'), tag = lv ? String(lv) : '';
  let size = 30;
  const fit = () => {
    g.font = `800 ${size}px Rubik, system-ui, sans-serif`;
    const tw = tag ? g.measureText(tag).width + 18 : 0;
    return { tw, total: tw + g.measureText(name).width };
  };
  let m = fit(); while (m.total > 300 && size > 14) { size -= 2; m = fit(); }
  g.textBaseline = 'middle';
  let x = 160 - m.total / 2;
  if (tag) {
    g.fillStyle = 'rgba(20,12,4,.85)'; g.fillRect(x, 32 - size * 0.62, m.tw - 6, size * 1.24);
    g.fillStyle = '#ffc83d'; g.textAlign = 'center'; g.fillText(tag, x + (m.tw - 6) / 2, 33);
    x += m.tw;
  }
  g.textAlign = 'left'; g.lineWidth = 6; g.strokeStyle = 'rgba(20,12,4,.85)'; g.strokeText(name, x, 32);
  g.fillStyle = color; g.fillText(name, x, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: srgbTex(new THREE.CanvasTexture(c)), transparent: true, depthWrite: false }));
  s.scale.set(2.375, 0.475, 1); s.position.y = 2.3; return s;
}
export function setTag(mesh, name, color, lv) {
  const u = mesh.userData;
  if (u.tag) { mesh.remove(u.tag); u.tag.material.map.dispose(); u.tag.material.dispose(); }
  u.tag = nameSprite(name, color, lv); mesh.add(u.tag);
}
// The realistic model (soldier.js) goes over this one, which stays as the rig everything else talks to.
// look: { uniform, camo } ids from progress.js LOOKS; box: keep the boxes; skin: a skin colour. Legs and arms wear the uniform; vest and helmet keep the team color.
export function soldierMesh(name, color, addToScene = true, look = {}) {
  const g = new THREE.Group(), team = new THREE.Color(color);
  const vestM = new THREE.MeshLambertMaterial({ color: lerpSRGB(team.clone(), new THREE.Color(0x4a4d3a), 0.5) });
  const helmM = new THREE.MeshLambertMaterial({ color: lerpSRGB(team.clone(), new THREE.Color(0x3d4030), 0.35) });
  const skinM = new THREE.MeshLambertMaterial({ color: look.skin ?? SKINS[(Math.random() * SKINS.length) | 0] });
  const uniM = new THREE.MeshLambertMaterial({ color: 0x55593f }), gunM = new THREE.MeshLambertMaterial({ color: 0x2b2e33 });
  applyLook(uniM, look.uniform || 'olive'); applyLook(gunM, look.camo || 'factory');
  const legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.12, HIP, 0); g.add(hip);
    piece(hip, uniM, 0.19, 0.46, 0.22, 0, -0.23, 0);
    const knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee);
    piece(knee, uniM, 0.17, 0.4, 0.2, 0, -0.2, 0);
    piece(knee, SM.boot, 0.2, 0.1, 0.3, 0, -0.42, -0.04);
    return { hip, knee };
  });
  const upper = new THREE.Group(); upper.position.y = HIP; g.add(upper);
  piece(upper, uniM, 0.38, 0.16, 0.24, 0, 0.04, 0);
  piece(upper, vestM, 0.44, 0.52, 0.27, 0, 0.36, 0);
  piece(upper, SM.gear, 0.36, 0.24, 0.07, 0, 0.36, -0.16); // chest rig
  piece(upper, SM.gear, 0.3, 0.3, 0.12, 0, 0.4, 0.19);     // backpack
  piece(upper, skinM, 0.12, 0.08, 0.12, 0, 0.65, 0);       // neck
  const head = new THREE.Group(); head.position.y = 0.76; upper.add(head);
  piece(head, skinM, 0.24, 0.26, 0.25, 0, 0, 0);
  piece(head, helmM, 0.3, 0.13, 0.31, 0, 0.15, 0.01);
  piece(head, helmM, 0.32, 0.03, 0.34, 0, 0.09, 0.01);
  piece(head, SM.visor, 0.22, 0.06, 0.02, 0, 0.03, -0.13);
  const aim = new THREE.Group(); aim.position.y = 0.56; upper.add(aim);
  piece(aim, uniM, 0.12, 0.12, 0.4, 0.175, -0.06, -0.19).rotation.y = -0.23;  // right arm to the grip
  const supportArm = piece(aim, uniM, 0.12, 0.12, 0.6, -0.08, -0.04, -0.26); supportArm.rotation.y = -0.5;   // left arm to the handguard
  piece(aim, SM.glove, 0.1, 0.1, 0.1, 0.13, -0.12, -0.38);
  const supportHand = piece(aim, SM.glove, 0.1, 0.1, 0.1, 0.06, -0.08, -0.52);
  piece(aim, gunM, 0.08, 0.13, 0.62, 0.1, -0.04, -0.46); // receiver + barrel
  piece(aim, gunM, 0.06, 0.18, 0.08, 0.1, -0.17, -0.42); // magazine
  piece(aim, gunM, 0.07, 0.1, 0.22, 0.1, -0.06, -0.08);  // stock
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.1, -0.02, -0.8); aim.add(muzzle);
  const ownGun = aim.children.filter(m => m.material === gunM);
  // the heals, held out in both hands while they use one (the gun is put away meanwhile)
  const { bandage, medkit } = heldProps(); bandage.position.set(0.09, -0.1, -0.44); medkit.position.set(0.05, -0.12, -0.46); bandage.visible = medkit.visible = false; aim.add(bandage, medkit);
  g.userData = { ownMaterials: [vestM, helmM, skinM, uniM, gunM], legs, upper, aim, muzzle, vestM, uniM, gunM, skinM, ownGun, supportArm, supportHand, props: { bandage, medkit }, bob: 0, zombie: look.zombie || 0, hi: !!look.hi }; // hi: the detailed gun, for close-ups
  if (name) setTag(g, name, color, look.lv);
  if (addToScene) scene.add(g);
  if (!look.box) dressSoldier(g, color);
  return g;
}
export function poseSoldier(e, dt) {
  const m = e.mesh, u = m.userData, sp = Math.hypot(e.vel.x, e.vel.z);
  if (u.tag) {
    const ally = sameTeam(e, player);
    u.tag.visible = (ally || !versus()) && spec.who !== e; // zombies and the range: everyone's on your side
    if (u.tag.visible && viewHeight) {
      // Limit projected width at revive distance without enlarging distant tags.
      const depth = Math.max(0, -_b.copy(e.pos).applyMatrix4(camera.matrixWorldInverse).z);
      const width = Math.min(2.375, Math.min(180, viewWidth * .46) * 2 * depth / (viewHeight * camera.projectionMatrix.elements[5]));
      u.tag.scale.set(width, width / 5, 1);
    }
    if (u.tag.material.depthTest === ally) { u.tag.material.depthTest = !ally; u.tag.renderOrder = ally ? 10 : 0; }
  }
  const run = e.seated ? 0 : Math.min(1, sp / 6) * (1 - e.slideK), c = e.seated || revTarget(e) ? 1 : e.crouch * (1 - e.slideK), s = e.slideK; // reviving: kneel
  u.bob += dt * sp * 1.9;
  if (e !== player && !e.zombie && state === 'playing') {
    const step = movementCue(e, sp, dt, solids);
    if (step === LAND || step === SLIDE) {
      const volume = distVol(e.pos);
      if (volume > 0.08) {
        const ground = underfoot(e.remote ? e.target : e.pos);
        if (step === LAND) sfx.land(volume * e.impact, ground, e);
        else e.scrape = sfx.slide(ground, e, volume);
      }
    } else if (step && c < 0.5) {
      const v = distVol(e.pos) * (step === 2 ? 1 : 0.7);
      if (v > 0.08) sfx.step(v * 0.9, underfoot(e.pos), step === 2, e);
    }
  }
  const sw = Math.sin(u.bob) * 0.7 * run * (1 - 0.5 * c);
  const hipY = HIP - 0.35 * c - 0.57 * s;
  u.upper.position.y = hipY + Math.abs(Math.sin(u.bob)) * 0.04 * run;
  u.upper.rotation.x = -0.28 * c + 0.55 * s - 0.08 * run;
  u.aim.rotation.x = clamp(e.pitch, -1.2, 1.2) - u.upper.rotation.x;
  u.legs.forEach(({ hip, knee }, i) => {
    const side = i ? -1 : 1;
    hip.position.y = hipY;
    hip.rotation.x = 1.5 * c + 1.35 * s + side * sw;
    knee.rotation.x = -1.5 * c - 0.15 * s - Math.max(0, side * Math.sin(u.bob + 1.2)) * 0.9 * run;
  });
  // healing: the gun goes away and the bandage or medkit comes out, held low (a bandage gets wound on); other players
  // give off the same puffs as bots do
  const heal = healOf(e), down = !!e.knock;
  for (const g of u.ownGun) g.visible = !heal && !down;
  u.props.bandage.visible = heal === 'bandage'; u.props.medkit.visible = heal === 'medkit';
  if (heal) u.aim.rotation.x = -0.55 - u.upper.rotation.x + (heal === 'bandage' ? Math.sin(now * 11) * 0.12 : Math.sin(now * 3) * 0.04);
  if (heal && e.remote && now > (u.puffAt || 0) + 0.35) { u.puffAt = now; healPuff(e); }
  if (down) { // knocked down: flat on the ground, dragging themselves along
    const cr = Math.sin(u.bob * 0.8) * Math.min(1, sp);
    u.upper.position.y = 0.3; u.upper.rotation.x = -1.3; u.aim.rotation.x = 1.25 + cr * 0.25;
    u.legs.forEach(({ hip, knee }, i) => { hip.position.y = 0.3; hip.rotation.x = -1.35 + (i ? cr : -cr) * 0.2; knee.rotation.x = -0.3; });
  }
  const firing = poseFacing(e, dt);
  m.position.copy(e.pos); m.rotation.set(0, u.renderYaw ?? e.yaw, 0);
  e.flash = Math.max(0, e.flash - dt);
  u.vestM.emissive.setRGB(e.flash * 5, e.flash * 1.2, 0, THREE.SRGBColorSpace);
  if (!u.model) {
    if (e.remote && !e.zombie) fallbackWeapon(u, e.weapon, e.weapon < 4 && !!e.su,
      !heal && !down && !revTarget(e) && !e.seated && !e.drop);
    return;
  }
  // Sample every frame so a distant rig cannot lock onto just the peaks
  // or troughs of the velocity between network snapshots.
  if (e.remote && !e.zombie) {
    const speed = Math.min(sp, MOVE.slide), previous = u.runSpeed || 0;
    u.runSpeed = !dt || sp > 2 * MOVE.slide ? 0
      : previous + (speed - previous) * (1 - Math.exp(-16 * dt));
  }
  // far away or out of view, the pose is worked out less often (the soldier still moves every frame)
  const d = detailFor(m, camera);
  u.poseTier = distanceTier(d, Q.slow * (e.zombie ? .4 : 1), Q.slow * (e.zombie ? 1 : 2), u.poseTier);
  const visible = inView(m.position);
  // Refresh on the first visible frame, even between distant pose updates.
  const every = !dt || (visible && u.offscreen) ? 1 : !visible ? 4 : u.poseTier + 1;
  u.offscreen = !visible;
  u.poseDt = (u.poseDt || 0) + dt; u.poseN = (u.poseN || 0) + 1;
  // A remote weapon is already a gun ID. Update the grip, muzzle and
  // finish together on the first frame of a swap, even at a distance.
  const changedGun = e.remote && !e.zombie &&
    (u.model.gunId !== e.weapon || u.model.suppressed !== (e.weapon < 4 && !!e.su) ||
      u.model.camo.material.map !== u.gunM.map);
  const solve = firing || changedGun || u.poseN >= every || (e.shotAt != null && u.poseShot !== e.shotAt);
  if (solve) {
    u.poseShot = e.shotAt;
    poseModel(m, e, u.poseDt, doing(e, u, u.poseDt));
    u.poseDt = u.poseN = 0;
  }
  if (!e.zombie) {
    const blend = (every === 2 || every === 3) && sp >= 1 && sp <= 2 * MOVE.slide &&
      !e.seated && !e.knock && !e.drop && !e.slideK && !u.airT;
    blendLegs(u.model, blend ? every : 0, solve);
  }
}
const _fr = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sph = new THREE.Sphere(new V3(), 1.6);
function updateView() { camera.updateMatrixWorld(); _fr.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
const inView = p => { _sph.center.set(p.x, p.y + 0.9, p.z); return _fr.intersectsSphere(_sph); };
// what the realistic soldier needs to know about what they're doing
const _ctx = {};
function doing(e, u, dt) {
  const w = e.guns?.[e.weapon] || WEAPONS[e.weapon] || WEAPONS[0];
  // off the ground: our own soldiers know; for other players, falling or rising with nothing just under their feet
  const vy = dt > 0 && u.lastY !== undefined ? (e.pos.y - u.lastY) / dt : 0; u.lastY = e.pos.y; u.vy = (u.vy || 0) + (vy - (u.vy || 0)) * Math.min(1, dt * 14);
  const stairs = !e.zombie && !e.seated && !e.knock && !e.slideK && !e.drop &&
    (e.remote ? stairUnder(e.pos, solids, e.vel, u.vy, dt ? u.lastStairs : null) : e.vel.y <= 0 && stairUnder(e.pos, solids));
  u.lastStairs = stairs;
  const air = e.seated || stairs ? false : e.remote ? Math.abs(u.vy) > 1.4 && rayWorld(_hb.set(e.pos.x, e.pos.y + 0.3, e.pos.z), DOWN, 1) > 0.65 && e.pos.y > 0.35 : !e.onGround;
  u.airT = air ? (u.airT || 0) + dt : 0;
  const rl = e.remote ? remoteReloadPose(e, now) : e.reloading ? clamp((now - e.reloadStart) / Math.max(0.01, e.reloadEnd - e.reloadStart), 0, 1) : 0;
  return Object.assign(_ctx, { now, stairs, gunId: w.id, suppressed: w.id < 4 && !!(e.remote ? e.su : w.sup), reload: rl, heal: healOf(e), knock: !!e.knock && !e.drop, revive: !!revTarget(e), shot: now - (e.shotAt ?? -99), air: u.airT > 0.07, drop: e.drop ? e.drop.stage : null, dead: null });
}
const DOWN = new V3(0, -1, 0);
export const muzzleOf = e => e.mesh.userData.muzzle.getWorldPosition(new V3());

// ---------- pools: particles, tracers, bodies, blasts ----------
const parts = [], partMats = new Map();
const partMat = c => { if (!partMats.has(c)) partMats.set(c, new THREE.MeshLambertMaterial({ color: c })); return partMats.get(c); };
for (let i = 0; i < 280; i++) { const m = new THREE.Mesh(chipGeo, partMat(0xffffff)); m.visible = false; parts.push({ m, vel: new V3(), life: 0, max: 1, size: 0.1 }); }
// Keep the pool's transforms and bounce physics. Only visible chips go to
// the GPU, in one Lambert draw with the original linear colours.
const chips = new THREE.InstancedMesh(chipGeo, partMat(0xffffff), parts.length);
chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
chips.setColorAt(0, chips.material.color);
chips.instanceColor.setUsage(THREE.DynamicDrawUsage);
chips.frustumCulled = false;
chips.visible = false;
chips.count = 0;
scene.add(chips);
const chipView = new THREE.Frustum(), chipProjection = new THREE.Matrix4();
function packParts() {
  // The player and scope can move after the simulation's earlier view test.
  camera.updateMatrixWorld();
  chipView.setFromProjectionMatrix(chipProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let count = 0;
  for (const { m } of parts) {
    if (!m.visible) continue;
    m.updateMatrixWorld();
    if (!chipView.intersectsObject(m)) continue;
    chips.setMatrixAt(count, m.matrixWorld);
    chips.setColorAt(count++, m.material.color);
  }
  chips.visible = count > 0;
  chips.count = count;
  if (!count) return;
  for (const attr of [chips.instanceMatrix, chips.instanceColor]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }
}
function resetEffects() {
  clearEffects();
  for (const p of parts) { p.m.visible = false; p.walls = null; }
  chips.visible = false;
  chips.count = 0;
}
let partIdx = 0;
initEffects(scene);
export function burst(pos, colors, n, speed, size = 0.12, life = 0.9, walls = null) {
  for (let i = 0; i < n; i++) {
    const p = parts[partIdx++ % parts.length];
    p.walls = walls;
    p.m.material = partMat(colors[i % colors.length]); p.m.position.copy(pos); p.m.visible = true;
    p.vel.set(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1));
    p.life = p.max = life * rand(0.6, 1.1); p.size = size * rand(0.6, 1.3);
    p.m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
  }
}
function updateParts(dt) {
  for (const p of parts) {
    if (!p.m.visible) continue;
    p.life -= dt; if (p.life <= 0) { p.m.visible = false; continue; }
    p.vel.y -= 16 * dt;
    if (p.walls && blockedStep(p.walls, p.m.position, p.vel.x*dt, p.vel.y*dt, p.vel.z*dt)) {
      p.m.visible = false;
      continue;
    }
    p.m.position.addScaledVector(p.vel, dt);
    if (p.m.position.y < 0.04) { p.m.position.y = 0.04; p.vel.multiplyScalar(0.4); p.vel.y = Math.abs(p.vel.y) * 0.3; }
    p.m.scale.setScalar(p.size * Math.min(1, p.life / p.max * 2));
  }
}
export const tracer = streak; // (from, to, mine, optional third-person shooter)
// blood where a round lands: a few drops and a little mist
export const bleed = (pos, head, size = 0.45) => { burst(pos, BLOOD, head ? 4 : 2, 3, 0.04, 0.5); puff(pos, { color: 0x5a0d0d, size, life: 0.4, rise: 0.1, opacity: 0.7 }); };
// someone healing: a breath of antiseptic spray and a scrap of torn wrapper, enough to give them away across a street
const WRAPPER = [0xd6cfba, 0x7c8662];
const healPuff = e => { bodyC(e, _hb).addScaledVector(fwdVec(e.yaw, 0, _hf), 0.42); burst(_hb, WRAPPER, 1, 1.5, 0.045, 0.7); puff(_hb, { color: 0xc3cdb8, size: 0.8, life: 1.1, rise: 0.4, opacity: 0.55 }); }; // from their hands
const piles = []; // fallen soldiers, cleared after a while
// by: who did it (a body falls away from them)
export function corpse(t, by) {
  if (fallenBody(t, by)) return;
  const src = t.mesh || (t.corpseSrc ||= soldierMesh('', t.color, false, { uniform: prog.uniform, box: true }));
  if (!t.mesh && t.guns[t.weapon]) applyLook(src.userData.gunM, prog.camo[t.guns[t.weapon].id]);
  const ud = src.userData; src.userData = {}; // clone() would JSON-copy userData, which holds scene objects
  const g = src.clone(); src.userData = ud;
  // A fallback body can outlive the player that left or respawned. Give it
  // its own mutable colours while continuing to share textures and geometry.
  const copies = new Map(ud.ownMaterials.map(m => [m, m.clone()]));
  g.userData.ownMaterials = [...copies.values()];
  g.traverse(o => {
    if (o.isSprite) o.visible = false;
    if (copies.has(o.material)) o.material = copies.get(o.material);
  });
  g.visible = true; g.rotation.order = 'YXZ';
  g.position.set(t.pos.x, floorBelow(t.pos.x, t.pos.y + 0.3, t.pos.z) + 0.14, t.pos.z); g.rotation.set(Math.PI / 2 * 0.96, t.yaw + rand(-0.3, 0.3), 0);
  scene.add(g);
  piles.push({ g, born: now });
  if (piles.length > 24) clearPile(piles.shift());
}
function clearPile(p) { dropModel(p.g); }
function clearBodies() {
  for (const p of piles) clearPile(p);
  piles.length = 0;
  if (player.corpseSrc) {
    dropModel(player.corpseSrc);
    player.corpseSrc = null;
  }
}
// the realistic soldier drops where they stood, from the pose they were in, and lies still
function fallenBody(t, by) {
  const from = t.mesh?.userData, u0 = from || t.corpseSrc?.userData;
  if (t.mesh && !hasModel(t.mesh)) return false;
  const g = fallenCopy(t.mesh, () => soldierMesh('', t.color, true, { uniform: prog.uniform, skin: u0?.skinM.color.getHex(), zombie: from?.zombie })); if (!g) return false;
  const u = g.userData;
  if (from) { u.uniM.map = from.uniM.map; u.uniM.color.copy(from.uniM.color); }
  const fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw), dx = by ? by.pos.x - t.pos.x : -fx, dz = by ? by.pos.z - t.pos.z : -fz, dir = by && by !== t ? (dx * fx + dz * fz >= 0 ? 1 : -1) : Math.random() < 0.5 ? 1 : -1;
  g.position.copy(t.pos); g.rotation.set(0, t.yaw + rand(-0.25, 0.25), 0);
  const e = { vel: new V3(), pos: t.pos.clone(), yaw: t.yaw, pitch: 0, crouch: t.crouch || 0, slideK: t.slideK || 0, onGround: true };
  piles.push({ g, born: now, e, y: t.pos.y, vy: 0, dead: { k: 0, dir, side: Math.random() < 0.5 ? 1 : -1 }, gun: t.guns?.[t.weapon]?.id ?? 3 });
  while (piles.length > Q.bodies) clearPile(piles.shift());
  return true;
}
function updateFallen(p, dt) {
  const age = now - p.born; if (!p.e || p.done) { if (p.e) detailFor(p.g, camera); return; }
  if (p.y > 0) { p.vy -= G * dt; const drop = -p.vy * dt, below = rayWorld(_hb.set(p.e.pos.x, p.y + 0.4, p.e.pos.z), DOWN, 60) - 0.4; if (below > 0.01) p.y = Math.max(0, p.y - Math.min(drop, below)); else p.vy = 0; p.g.position.y = p.y; } // shot off a roof: down to what's below
  p.dead.k = clamp(age / 0.7, 0.001, 1);
  detailFor(p.g, camera); poseModel(p.g, p.e, dt, { now, gunId: p.gun, reload: 0, heal: null, shot: 9, dead: p.dead });
  if (age > 3 && !(p.vy < 0)) p.done = true; // still falling: not yet
}

export const distVol = pos => state === 'playing' ? clamp(1 - pos.distanceTo(camera.position) / 60, 0, 1) * 0.7 : 0;

// ---------- game state ----------
export let state = 'menu', now = 0, mode = 'bots', game = 'ffa';
// other modules read game live but can't assign an import: the room's game comes in through here
export function setGame(g) { game = g; }

export const ents = [];
export const player = newEntity(settings.name, PLAYER_COLOR, true, P.loadoutWeapons(prog));
ents.push(player);


// guns: the weapons this entity carries (weapon = slot in guns; guns[slot].id = index in WEAPONS). Set by gunsFor()
// on respawn; the player's carry their attachments (battle royale: the gun's own). Remotes keep all of WEAPONS and weapon is the id they hold.
export function newEntity(name, color, isPlayer, guns = WEAPONS) {
  return { name, color, isPlayer, guns, pos: new V3(), vel: new V3(), yaw: 0, pitch: 0, onGround: false, hp: 100, alive: false,
    kills: 0, deaths: 0, lastHurt: -99, respawnAt: Infinity, weapon: 0, prevWeapon: 1, ammo: guns.map(w => w.mag), streak: 0,
    reloading: false, reloadEnd: 0, nextShot: 0, nadeReady: 0, protectUntil: 0, mesh: null, flash: 0, bob: 0, bumped: false,
    crouch: 0, slideK: 0, slide: 0, slideReady: 0, slideDir: new V3(), sprint: false, sprintBlock: 0, stunUntil: 0, blindUntil: 0, nade: 'frag',
    remote: false, peer: null, m: 1, res: {}, heals: { bandage: 0, medkit: 0 }, useT: null, drop: null };
}
// Consider the actual jittered position. The facing calculation stays independent.
export function fairSpawn(options, enemies, team, death, dx, dz) {
  const body = { pos: new V3() }, dir = new V3(), eye = new V3();
  const distance = p => Math.hypot(body.pos.x - p.x, body.pos.z - p.z);
  const visible = o => {
    eyePos(o, eye);
    for (const height of [EYE, 1.1]) {
      dir.subVectors(body.pos, eye);
      dir.y += height;
      const length = dir.length();
      if (rayWorld(eye, dir.normalize(), length) >= length - 0.05) return true;
    }
    return false;
  };
  let best = options[0], bestScore = -Infinity, bestGap = -1;
  for (const s of options) {
    placeSpawn(body, s, dx, dz);
    let gap = Infinity;
    for (const enemy of enemies) gap = Math.min(gap, distance(enemy.pos));
    // Under ten metres, always maximize separation. Beyond that threshold
    // trade some distance for cover, teammate clearance and a fresh route.
    if (gap < 10) {
      if (gap > bestGap) { best = s; bestGap = gap; }
      continue;
    }
    let score = Math.min(gap, 60);
    if (team.some(o => distance(o.pos) < 2)) score -= 22;
    if (death && distance(death) < 6) score -= 14;
    if (score <= bestScore) continue;
    if (enemies.some(visible)) score -= 18;
    if (score > bestScore) { best = s; bestScore = score; bestGap = gap; }
  }
  return best;
}
function pickSpawn(e, options, dx, dz) {
  const enemies = [], team = [];
  for (const o of ents) if (o !== e && o.alive) (sameTeam(o, e) ? team : enemies).push(o);
  if (versus() && !oneLife() && e.deaths && !e.alive)
    return fairSpawn(options, enemies, team, e.pos, dx, dz);
  let best = options[0], bestD = -1;
  for (const s of options) {
    let md = Infinity; for (const o of enemies) md = Math.min(md, Math.hypot(o.pos.x - s[0], o.pos.z - s[1]));
    if (md > bestD) { bestD = md; best = s; }
  }
  return best;
}
// Random offsets near crates can put part of the standing body inside cover.
export function placeSpawn(e, [x,z], dx, dz) {
  e.pos.set(x + dx, 0, z + dz);
  if (!canStand(e)) e.pos.set(x, 0, z);
}
// Keep the inward heading when both the view and the first stride are clear.
// Prefer the smallest turn into open space. Never use enemy positions to aim.
export function spawnView(pos, yaw) {
  const eye = new V3(pos.x, pos.y + EYE, pos.z), dir = new V3();
  // An eye ray can pass over a crate or skim a corner the body cannot clear.
  // Check 0.6 seconds at walking speed. Match moveEntity's X then Z
  // resolution so a diagonal that clips a corner isn't treated as open.
  const steps = 36, stride = MOVE.walk / 60, turns = 16;
  const probe = { pos: new V3() };
  const score = angle => {
    fwdVec(angle, 0, dir);
    const sight = rayWorld(eye, dir, 5);
    // Rank blocked views below open ones. Break ties by walkable distance.
    if (sight < 4) return sight;
    probe.pos.copy(pos);
    const dx = dir.x * stride, dz = dir.z * stride;
    for (let i = 1; i <= steps; i++) {
      probe.pos.x += dx;
      if (Math.abs(probe.pos.x) > LIMIT - R || !canStand(probe)) return 4 + i / (steps + 1);
      probe.pos.z += dz;
      if (Math.abs(probe.pos.z) > LIMIT - R || !canStand(probe)) return 4 + i / (steps + 1);
    }
    return 5;
  };
  let best = yaw, clearance = score(yaw);
  // Only search the gaps between headings when no standard angle fits.
  for (let i = 1; i <= turns * 2 && clearance < 5; i++) {
    const offset = i <= turns ? i : i - turns - 0.5;
    for (const sign of [1, -1]) {
      const angle = yaw + sign * offset * Math.PI / turns;
      const candidate = score(angle);
      if (candidate > clearance) { best = angle; clearance = candidate; }
      if (clearance === 5) break;
    }
  }
  return best;
}
export function respawn(e) {
  resetMovement(e);
  const options = Array.from({ length: 5 }, () => SPAWNS[(Math.random() * SPAWNS.length) | 0]);
  const dx = rand(-0.5, 0.5), dz = rand(-0.5, 0.5);
  placeSpawn(e, pickSpawn(e, options, dx, dz), dx, dz); e.vel.set(0, 0, 0);
  e.guns = gunsFor(e); e.weapon = e.isPlayer ? 0 : (Math.random() * e.guns.length) | 0; e.prevWeapon = e.guns.length > 1 ? 1 : 0;
  e.nade = e.isPlayer ? prog.nade : 'frag'; e.stunUntil = e.blindUntil = 0;
  e.hp = 100; e.alive = true; e.reloading = false; e.ammo = e.guns.map(w => w.mag); e.streak = 0; e.armor = 0;
  e.crouch = e.slideK = e.slide = 0; e.sprint = e.crouchOn = false;
  const heading = Math.atan2(e.pos.x, e.pos.z) + rand(-0.4, 0.4);
  e.yaw = e.isPlayer ? spawnView(e.pos, heading) : heading;
  e.pitch = 0; e.protectUntil = now + 1.5; e.lastHurt = -99;
  if (e.vehicle) exitVehicle(e);
  e.res = { light: 0, shells: 0, heavy: 0, rockets: 0 }; e.heals = { bandage: 0, medkit: 0 }; e.frags = 0; e.useT = null; e.drop = null; e.landedAt = -99; e.hurtBy = null;
  e.knock = null; e.rev = null;
  if (e.isPlayer) {
    resetViewPose();
    endSpec(); fx.dmg = 0; fx.armorUntil = 0;
    $('killcamTag').hidden = true;
  }
  if (!e.isPlayer) {
    e.ai.target = null; e.ai.visible = false; e.ai.goal = null; e.climb = null;
    e.mesh.visible = true; e.mesh.position.copy(e.pos); setCanopy(e, false); e.ai.loot = null;
  }
  if (oneLife()) startDrop(e);
}

// ---------- game types ----------
// What each entity carries: gun game walks a ladder, the minigames hand out one weapon, otherwise your loadout
// (bots get three random guns). Battle royale never looks at what you've unlocked (brguns.js).
let gunOrder = []; // the order you put your guns in from the inventory, kept until the next match
export const resetOrder = () => { gunOrder = []; };
export function gunsFor(e) {
  const arm = i => (e.isPlayer ? P.armedWeapon(prog, i) : WEAPONS[i]);
  if (game === 'gungame') return [arm(GUNGAME[Math.min(GUNGAME.length - 1, Math.floor(e.kills / 2))])];
  if (game === 'moon') return [arm(KNIFE)];
  if (game === 'snipe') return [{ ...arm(SNIPER), dmg: 100 }]; // one body shot
  if (game === 'br') return [brGun(KNIFE)]; // the rest is in the chests, the same for everyone
  if (e.isPlayer) { const l = P.loadoutWeapons(prog), at = g => { const i = gunOrder.indexOf(g.id); return i < 0 ? 9 : i; }; return gunOrder.length ? l.sort((a, b) => at(a) - at(b)) : l; }
  return [0, 1, 2, 3].sort(() => Math.random() - 0.5).slice(0, 3).map(i => WEAPONS[i]);
}
export const scoreLimit = () => (game === 'gungame' ? GUNGAME.length * 2 - 1 : game === 'dom' ? DOM_RULES.limit : game === 'tdm' ? cfg().lim : SCORE_LIMIT);
// team deathmatch: everyone has a team (0 or 1); teammates can't hurt each other
export const teamsOn = () => game === 'tdm' || game === 'dom'; // Blue against Red: Team Deathmatch and Domination
// battle royale squads (duos, trios, squads): team is the squad number; squadmates can't hurt each other either
export const squadsOn = () => game === 'br' && (cfg().sq | 0) > 1;
export const alliesOn = () => teamsOn() || squadsOn();
export const sameTeam = (a, b) => alliesOn() && a !== b && a.team !== undefined && a.team === b.team;
import { botSquads, maxTeams, squadBotCount } from './squads.js';
export { botSquads, maxTeams, squadBotCount };
export const SQUAD_NAMES = ['', 'Solo', 'Duos', 'Trios', 'Squads'];
// the match settings: the room's online, the menu's offline
export const cfg = () => {
  const c = mode === 'online' && net.cfg ? net.cfg : { bots: settings.bots, diff: settings.diff, ts: settings.ts, lim: settings.lim, side: settings.side, sq: clamp(settings.sq | 0, 1, 4), hok: [0, 25, 50].includes(settings.hok) ? settings.hok : 0, fill: settings.fill === 0 ? 0 : 1, teams: settings.teams | 0 };
  return game === EVENT.game ? { ...c, bots: EVENT.bots, diff: EVENT.diff } : c; // the event's bots are fixed
};
// Keep human scores on every client so a new host can pick up the match.
export const teams = { bank: [0, 0], humans: teamTally() };
function resetTeamScore() {
  teams.bank = [0, 0]; teams.humans = teamTally(); net.tscore = null;
  for (const bot of net.bots.values()) bot.kills = bot.deaths = 0;
}
export function teamScore() {
  if (game === 'dom') return [...DOM.score];
  const online = mode === 'online';
  const s = [...teams.bank];
  for (const e of ents) {
    if (e.team !== 0 && e.team !== 1) continue;
    if (!online || e.ai || e.netbot) s[e.team] += e.kills;
    else if (e === player || (e.remote && e.m === net.m && !e.lobby))
      teams.humans.observe(e === player ? net.myPeer : e.peer, e.team, e.kills);
  }
  if (!online) return s;
  if (!botHost() && net.tscore) return net.tscore;
  return [s[0] + teams.humans.total[0], s[1] + teams.humans.total[1]];
}
// Capture survival placement at elimination. Teammates share a finish even
// if their personal kill counts differ. Draws have no first place.
let brPlace = 0;
// who has won, if anyone: a soldier, or { name, team } for a team
export function winnerNow() {
  if (!versus()) return null;
  if (oneLife()) { // last one standing, once there were at least two
    if (mode === 'online' && (net.status !== 'ready' || net.catchup)) return null;
    const field = ents.filter(inMatch), up = field.filter(isAliveNow);
    if (squadsOn()) { // last squad standing
      const sq = new Set(field.map(e => e.team)), live = new Set(up.map(e => e.team));
      if (sq.size < 2) return null;
      if (live.has(player.team)) brPlace = 0;
      else if (live.size && !brPlace) brPlace = live.size + 1;
      if (live.size > 1) return null;
      if (!live.size) return { draw: true };
      const t = up[0].team, lead = up[0];
      return { name: t === player.team ? 'Your squad' : `${lead.name}'s squad`, team: t };
    }
    if (!player.alive && up.length && !brPlace) brPlace = up.length + 1;
    return field.length >= 2 && up.length <= 1 ? up[0] || { draw: true } : null;
  }
  if (teamsOn()) { const s = teamScore(), lim = scoreLimit(); return s[0] >= lim ? { name: 'Blue team', team: 0 } : s[1] >= lim ? { name: 'Red team', team: 1 } : null; }
  return ents.find(e => !e.zombie && (!e.remote || e.netbot || e.m === net.m) && e.kills >= scoreLimit()) || null;
}
// how other screens name a soldier in events: a player's id, 'b' + a bot's id, or '' for nobody
export const idOf = e => (!e ? '' : e.isPlayer ? net.myPeer : e.remote ? e.peer : e.bid ? 'b' + e.bid : '');
export const versus = () => game !== 'zombies' && game !== 'aim';
export const oneLife = () => game === 'br';
export const nadesOn = () => game === 'ffa' || game === 'fest' || game === 'zombies' || game === 'br'; // battle royale: only the frags you find
// gun game: after a kill, move up to the next weapon on the ladder
export function gunGameStep(e) {
  if (game !== 'gungame' || e.remote || !e.alive) return;
  const g = gunsFor(e)[0]; if (g.id === e.guns[0].id) return;
  e.guns = [g]; e.weapon = 0; e.ammo = [g.mag]; e.reloading = false; e.nextShot = now + 0.3;
  if (e.isPlayer) { refreshVM(); vm.switchT = 0.3; toast('Next weapon: <em></em>', g.name, false); }
}

// ---------- combat ----------
export function startReload(e) {
  const w = e.guns[e.weapon];
  if (!e.alive || e.reloading || e.useT || e.rev || e.knock || e.ammo[e.weapon] >= w.mag) return;
  const at = AMMO_OF[w.id];
  if (carries(e) && at && !(e.res[at] > 0)) { if (e.isPlayer && now > (e.noAmmoAt || 0)) { sfxDry(); toast('Out of <em></em>', AMMO[at].name, false); e.noAmmoAt = now + 1.5; } return; }
  const rt = w.reload * (perk(e, 'quick') ? 0.7 : 1); // Quick Peel
  e.reloading = true; e.reloadStart = now; e.reloadEnd = now + rt; e.reloadWeapon = e.weapon;
  if (e.rlStop) e.rlStop();
  e.cycStop?.(); // reloading works the pump or bolt itself
  e.reloadRounds = Math.min(w.mag - e.ammo[e.weapon], carries(e) && at ? e.res[at] : Infinity);
  e.rlStop = sfxReload(w.id, rt, e.isPlayer ? 1 : distVol(e.pos), e.reloadRounds, e.isPlayer ? null : e);
}
export function switchWeapon(e, i) {
  if (i === e.weapon || i < 0 || i >= e.guns.length) return;
  e.prevWeapon = e.weapon; e.weapon = i;
  equipWeapon(e);
}
// A full-bag trade changes the gun without changing its index.
function equipWeapon(e) {
  e.reloading = false; e.useT = null; e.cycStop?.();
  e.nextShot = Math.max(e.nextShot, now + 0.3);
  if (e.isPlayer) { vm.switchT = 0.3; refreshVM(); }
  if (e.ammo[e.weapon] <= 0) startReload(e);
}
export function currentSpread(e) {
  const w = e.guns[e.weapon];
  let s = w.spread;
  if (e.isPlayer) {
    const moving = Math.hypot(e.vel.x, e.vel.z) > 1;
    if (moving) s += 0.012 * (w.moveK || 1); if (!e.onGround) s += 0.03; if (e.slide > 0) s += 0.015;
    if (zoomed) s *= w.scope ? 0.5 : 0.4;
    else { if (w.scope) s += 0.05; if (w.hipK) s *= w.hipK; if (perk(e, 'steady')) s *= 0.75; } // laser sight and Steady Spud tighten hip fire
    s *= 1 - 0.25 * e.crouch * (1 - e.slideK);
  } else s += e.ai.d.inacc * (Math.hypot(e.vel.x, e.vel.z) > 1 ? 1.15 : 1);
  return s;
}
export const _o = new V3(), _f = new V3(), _h = new V3(), _b = new V3();
export const BLOOD = [0x8b1a1a, 0x6a1212];
export function tryFire(e) {
  const w = e.guns[e.weapon], melee = w.kind === 'melee';
  if (now < e.nextShot || e.reloading || e.drop || e.knock) return false;
  if (e.useT) e.useT = null; // shooting stops a heal
  if (e.rev) e.rev = null; // and a revive
  if (!melee && e.ammo[e.weapon] <= 0) { startReload(e); return false; }
  if (!melee) e.ammo[e.weapon]--;
  e.nextShot = now + w.rate; if (!melee) e.sprintBlock = now + 0.35;
  e.shotAt = now;
  if (!melee && !w.sup && !w.hush) e.firedAt = now; // a red dot on enemy minimaps for a moment
  eyePos(e, _o); fwdVec(e.yaw, e.pitch, _f);
  const spread = melee ? 0 : currentSpread(e);
  if (w.kind === 'rpg') {
    const pos = _o.clone().addScaledVector(_f, 0.7), vel = spreadDir(_f, spread).multiplyScalar(42);
    spawnNade(pos, vel, e, 'rocket');
    if ((e.isPlayer || e.ai) && mode === 'online') netEvent('n', r2(pos.x), r2(pos.y), r2(pos.z), r2(vel.x), r2(vel.y), r2(vel.z), NADE_TYPES.indexOf('rocket'), e.ai ? 'b' + e.bid : '');
  } else {
    const muzzle = muzzlePos(e), acc = new Map(), ends = [];
    for (let i = 0; i < w.pellets; i++) ends.push(hitscan(e, _o, spreadDir(_f, spread), w, muzzle, acc, i === 0));
    if (e.isPlayer && game === 'aim') { AIM.shots++; if (acc.aimHit) AIM.hits++; }
    if (mode === 'online' && (e.isPlayer || e.ai)) {
      // others see my shots from my events; the bots I run show theirs as a flag in their state
      if (e.isPlayer) { const flat = []; if (!melee) ends.slice(0, 3).forEach(h => flat.push(r2(h.x), r2(h.y), r2(h.z))); netEvent('s', w.id, ...flat); }
      else e.fired = true;
      for (const [t, a] of acc) {
        t.hp -= a.dmg;
        netEvent('h', t.peer, Math.round(a.dmg * 10) / 10, a.head ? 1 : 0, w.id, e.ai ? idOf(e) : '');
        if (e.isPlayer) { hitMarker(a.head, t.hp <= 0); a.head ? sfx.head() : sfx.hit(); }
      }
    }
  }
  if (e.isPlayer) {
    // A Gun Game kill may already have equipped the next weapon.
    const retained = curW() === w;
    e.cycStop = sfxShot(w.id, 1, { sup: w.sup, by: e, mine: true, cycle: retained && e.ammo[e.weapon] > 0 });
    e.pitch = clamp(e.pitch + w.kick * rand(0.7, 1.1), -1.45, 1.45); e.yaw += w.kick * rand(-0.35, 0.35);
    if (retained) {
      vm.shotAt = now;
      vm.kick = Math.min(1, vm.kick + (w.id === 0 || w.id === 3 ? 0.35 : 1));
      if (!w.sup && !melee) vm.flashUntil = now + 0.045;
    }
  } else sfxShot(w.id, distVol(e.pos), { sup: w.sup, by: e });
  if (!melee && e.ammo[e.weapon] <= 0) startReload(e);
  return true;
}
// one ray: walls, then soldiers (and aim-trainer targets). The knife is a short ray with fatter hit spheres.
function hitscan(shooter, o, d, w, muzzle, acc, first) {
  const melee = w.kind === 'melee', pad = melee ? 0.3 : 0;
  let best = rayWorld(o, d, w.range), target = null, zone = null, aimHit = null;
  for (const t of ents) {
    if (t === shooter || !t.alive || aboard(t) || (game === 'zombies' && !t.zombie && !shooter.zombie) || sameTeam(t, shooter)) continue; // no friendly fire
    for (const [y, r, z] of HITS) {
      const th = raySphere(o, d, hitC(t, y, _h), r + pad);
      if (th !== null && th < best) { best = th; target = t; zone = z; }
    }
  }
  if (shooter.isPlayer && game === 'aim') for (const tg of AIM.list) {
    const th = raySphere(o, d, tg.m.position, tg.r);
    if (th !== null && th < best) { best = th; aimHit = tg; target = null; }
  }
  const head = zone === 'head';
  const hit = o.clone().addScaledVector(d, best);
  if (!melee) tracer(muzzle, hit, shooter.isPlayer, shooter.isPlayer ? null : shooter, first);
  if (aimHit) { acc.aimHit = true; hitMarker(false, false); sfx.hit(); burst(hit, [0x9aa0a4, 0xffffff], 6, 4, 0.05, 0.5); spark(hit, 6); aimTarget(aimHit); }
  else if (target) {
    let dmg = w.dmg * (head ? w.head : zone === 'legs' ? 0.85 : 1) * (shooter.isPlayer ? 1 : shooter.ai.d.dmg);
    if (w.pellets > 1) dmg *= clamp(1.25 - best / w.range, 0.35, 1);
    if (shooter.isPlayer && isMuted(shooter.name)) dmg *= 1.5;
    if (target.remote) {
      // online opponents own their health: send the hit, they apply it
      const a = acc.get(target) || { dmg: 0, head: false }; a.dmg += dmg; a.head = a.head || head; acc.set(target, a);
      target.flash = 0.12; bleed(hit, head);
    } else damage(target, dmg, shooter, w.name, head, hit);
  } else if (best < w.range) { burst(hit, [0x8a8a84, 0xc2bdb0], 2, 2.5, 0.035, 0.4); puff(hit, { color: 0xb8b2a6, size: 0.55, life: 0.5, rise: 0.4, opacity: 0.6 }); spark(hit, 3); }
  return hit;
}
export function damage(t, amt, src, wname, head, pt) {
  if (t.remote || !t.alive || aboard(t) || now < t.protectUntil) return;
  if (t.knock) { // already down: it comes off the knock bar, and whoever finishes them gets the kill
    const k = t.knock; k.hp -= amt; t.flash = 0.12;
    if (pt) bleed(pt);
    if (src && src !== t && !sameTeam(src, t)) { k.by = src; k.wname = wname; k.head = head; }
    if (src && src.isPlayer && t !== src) { hitMarker(head, k.hp <= 0); sfx.hit(); }
    if (k.hp <= 0) finishKnock(t);
    return;
  }
  if ((wname === 'RPG' || wname === 'Frag') && perk(t, 'thick')) amt *= 0.6; // Thick Skin
  if (t.armor > 0) {
    const a = Math.min(t.armor, amt); t.armor -= a; amt -= a;
    if (t.isPlayer && !t.armor) fx.armorUntil = now + 1.15;
  }
  t.hp -= amt; t.lastHurt = now; t.flash = 0.12; if (src && src !== t) { t.hurtBy = src; t.hurtAt = now; }
  if (pt) bleed(pt, head);
  if (src && src.isPlayer && t !== src) { hitMarker(head, t.hp <= 0); head ? sfx.head() : sfx.hit(); }
  if (t.isPlayer) { sfx.hurt(); if (src && src !== t) { fx.dmgFrom.subVectors(src.pos, t.pos); fx.dmg = 1; } shake = Math.max(shake, 0.12); }
  if (t.ai && src && src !== t && src.alive && !sameTeam(src, t)) {
    const ai = t.ai;
    if (!ai.visible || ai.target !== src) { ai.target = src; ai.reactAt = now + ai.d.react * 0.6; ai.lastSeen.copy(src.pos); ai.lastSeenAt = now; ai.goal = null; }
  }
  if (t.hp <= 0) { if (canKnock(t)) knockDown(t, src, wname, head); else kill(t, src, wname, head); }
}
// who gets the kill when someone takes themselves out (their own rocket or frag, the storm, a fall): whoever last hurt
// them in the last 10 s, or, with nobody, their only opponent left in the match. Then a suicide can't dodge a loss.
const CREDIT_WINDOW = 10;
function creditFor(t, src) {
  if ((src && src !== t) || !versus() || t.zombie) return null;
  const h = t.hurtBy;
  if (h && h !== t && now - (t.hurtAt ?? -99) < CREDIT_WINDOW && !sameTeam(h, t) && ents.includes(h)) return h;
  const foes = ents.filter(e => e !== t && !e.zombie && inMatch(e) && !sameTeam(e, t));
  return foes.length === 1 && !oneLife() ? foes[0] : null; // battle royale: the last one standing wins anyway
}
function kill(t, src, wname, head) {
  if (t.zombie) return zombieDied(t, src, wname, head);
  const own = !src || src === t, by = creditFor(t, src); if (by) src = by; // they took themselves out: the kill goes to whoever had them
  const down = t.knock; t.knock = null; t.rev = null;
  t.alive = false; t.reloading = false; t.hp = 0; t.deaths++;
  const self = !src || src === t;
  if (!self) { src.kills++; gunGameStep(src); }
  // battle royale option: an elimination gives the shooter some health back (whoever runs them applies it)
  const hok = oneLife() && !self && !t.zombie ? cfg().hok | 0 : 0;
  if (hok && src.alive && !src.remote && src.hp < 100) { src.hp = Math.min(100, src.hp + hok); if (src.isPlayer) { sfx.heal(); toast('+<em></em> HP for the elimination', String(hok), false); } }
  addFeed(src, t, wname, head);
  bodyC(t, _b); bleed(_b, true, 1);
  corpse(t, self ? null : src);
  if (t.mesh) t.mesh.visible = false;
  if (t.drop) { t.drop = null; setCanopy(t, false); if (t.isPlayer) hideSelf(); } // shot out of the sky
  if (oneLife()) { dropAll(t); t.useT = null; }
  t.respawnAt = (t.isPlayer && game === 'zombies') || oneLife() ? Infinity : now + (t.isPlayer ? 4 : 3); // zombies: back next wave
  if (t.isPlayer) {
    toggleBigMap(false); clearPendingInput(); closeDropBar(true); closeInv(false);
    deathPos.copy(camera.position); killer = self ? null : src; t.diedAt = now; KS.lastKiller = self ? null : src;
    $('deathBy').textContent = wname === 'Storm' ? 'The storm got you' : own ? `Killed by your own ${wname === 'RPG' ? 'rocket' : wname.toLowerCase()}` : 'Killed by ' + src.name;
    $('deathHow').textContent = wname === 'Storm' ? 'Stay inside the circle.' : own ? 'Aim it a little further away.' : wname + (head ? ' \u00b7 headshot' : '');
    if (own && by) $('deathHow').textContent += ` ${by.name} gets the kill.`;
    if (down) { // finished off, or bled out, while down
      const fin = src && src !== t;
      $('deathBy').textContent = fin ? 'Finished off by ' + src.name : 'You bled out';
      $('deathHow').textContent = fin ? wname + (head ? ' \u00b7 headshot' : '') : 'Nobody got to you in time.';
    }
    if (oneLife() && !squadsOn() && brAlive().length) $('deathHow').textContent += ` \u00b7 you placed #${brAlive().length + 1}`;
    // killcam: in modes where you come back, the camera goes to whoever got you (player.js) while you wait
    const cam = !oneLife() && game !== 'zombies' && !self && !down;
    $('death').classList.toggle('killcam', cam); $('killcamTag').hidden = !cam;
    if (cam) $('deathHow').textContent += ` \u00b7 ${Math.max(1, Math.ceil(src.hp || 0))} HP left`;
    $('death').hidden = false; $('scope').hidden = true;
    deathButtons();
  }
  if (src && src.isPlayer && !self) { sfx.kill(); toast(`Eliminated <em></em>`, t.name, head); if (state === 'playing') awardKill(wname, head, t); }
  if (!self) noteKill();
  if (t.isPlayer && mode === 'online') netEvent('x', self ? '' : idOf(src), WNAMES.indexOf(wname), head ? 1 : 0);
  if (t.ai && mode === 'online') netEvent('bx', t.bid, self ? '' : idOf(src), WNAMES.indexOf(wname), head ? 1 : 0); // a bot I run went down
  scoresChanged(); updateScoreTop();
  if (mode === 'online') checkWinOnline();
  else if (resolvingStorm) stormElimination = true;
  else if (!self || oneLife()) { // in battle royale the storm can decide it too
    const w = winnerNow(); if (!w) return;
    if (state === 'playing') endGame(w);
    else { ents.forEach(e => { e.kills = 0; e.deaths = 0; }); teams.bank = [0, 0]; } // the bots brawling behind the menu start over
  }
}

// ---------- knocked down (battle royale squads) ----------
// While a squadmate still stands, what would kill you knocks you down instead: you crawl, can't shoot, heal or use
// anything, and bleed out unless a squadmate holds E over you for a few seconds. Hits while you're down drain the same
// bar; whoever finishes you (or knocked you, if you bleed out) gets the kill. With nobody left standing you're out.
// Like health, the knock is the victim's own: their client (or the bot host) runs it and tells everyone else.
const standing = e => isUp(e) && !e.knock;
const mateUp = t => ents.some(e => e !== t && sameTeam(e, t) && inMatch(e) && standing(e));
const canKnock = t => squadsOn() && t.team !== undefined && mateUp(t);
function knockDown(t, src, wname, head) {
  const by = src && src !== t && !sameTeam(src, t) ? src : creditFor(t, src);
  t.knock = { hp: KNOCK.hp, by, wname, head }; t.hp = 0;
  t.useT = null; t.rev = null; t.reloading = false; t.sprint = false; t.slide = 0; t.crouchOn = false;
  if (t.vehicle) exitVehicle(t);
  addFeed(by, t, wname, head, true);
  if (t.isPlayer) { clearPendingInput(); closeDropBar(true); $('scope').hidden = true; closeInv(false); shake = Math.max(shake, 0.25); toast('Knocked down: crawl to your squad'); }
  if (by && by.isPlayer) { sfx.kill(); toast('Knocked <em></em>', t.name, head); }
  if (mode === 'online' && (t.isPlayer || t.ai)) netEvent('kn', idOf(t), idOf(by), WNAMES.indexOf(wname), head ? 1 : 0);
  scoresChanged();
}
function finishKnock(t) { const k = t.knock; kill(t, k.by, k.wname, k.head); }
// the owner's side, every frame: bleed (not while someone's reviving), and out once the squad has nobody standing
function updateKnock(e, dt) {
  const k = e.knock; if (!k || !e.alive) return;
  if (!mateUp(e) && (mode !== 'online' || (net.status === 'ready' && !net.catchup))) return finishKnock(e);
  if (!reviverOf(e)) k.hp -= KNOCK.bleed * dt;
  if (k.hp <= 0) finishKnock(e);
}
// who someone is reviving (players and the host's bots send it), who's reviving someone, and how far along
export const revTarget = e => (e.remote ? (e.revId ? byId(e.revId) : null) : e.rev ? e.rev.who : null);
export const reviverOf = k => ents.find(e => e !== k && standing(e) && revTarget(e) === k) || null;
export const revProg = e => (e.remote ? e.revP || 0 : e.rev ? clamp((now - e.rev.start) / KNOCK.revive, 0, 1) : 0);
export const healOf = e => (e.remote ? e.healT : e.useT && e.useT.type) || null;
const healProg = e => (e.remote ? e.healP || 0 : e.useT ? clamp((now - e.useT.start) / (e.useT.end - e.useT.start), 0, 1) : 0);
// the nearest squadmate down within reach
export function nearKnocked(e) {
  let best = null, bd = KNOCK.reach;
  for (const o of ents) if (o !== e && o.knock && sameTeam(o, e) && isUp(o)) { const d = o.pos.distanceTo(e.pos); if (d < bd) { bd = d; best = o; } }
  return best;
}
export function startRevive(e, k) {
  if (e.knock || !e.alive || e.rev || !k) return;
  e.rev = { who: k, start: now }; e.useT = null; e.reloading = false; e.sprint = false;
}
// the reviver's side: let go of E, move, or drift off and it stops; done, the one who was down gets up (theirs to apply)
function updateRevive(e) {
  const r = e.rev; if (!r) return;
  const k = r.who;
  if (!e.alive || e.knock || !k.knock || !isUp(k) || k.pos.distanceTo(e.pos) > KNOCK.reach + 0.8 || (e.isPlayer && (!bound('use') || movingKeys()))) { e.rev = null; return; }
  if (now < r.start + KNOCK.revive) return;
  e.rev = null;
  if (k.remote) netEvent('rv', k.peer, idOf(e)); else revived(k, e);
  if (e.isPlayer) { sfx.heal(); toast('Revived <em></em>', k.name, false); }
}
export function revived(k, by) {
  if (!k.knock) return;
  k.knock = null; k.hp = KNOCK.back; k.lastHurt = now;
  if (k.isPlayer) { sfx.heal(); toast('Back up: revived by <em></em>', by ? by.name : 'your squad', false); }
  if (k.ai) k.ai.goal = null;
}
// what the bar under the crosshair shows for someone: going down, reviving, being revived, or healing
export function actionOf(e) {
  if (!e || !e.alive) return null;
  const me = e === player, nm = me || e === spec.who ? '' : e.name + ': ';
  if (e.knock) {
    const r = reviverOf(e);
    return r ? { name: `${r === player ? 'You are' : r.name + ' is'} reviving ${me ? 'you' : e.name}`, k: revProg(r) }
      : { name: me ? 'Knocked down \u00b7 bleeding out' : e === spec.who ? 'Bleeding out' : `${e.name} is down`, k: clamp(e.knock.hp / KNOCK.hp, 0, 1), down: true };
  }
  const rv = revTarget(e); if (rv) return { name: `${nm}Reviving ${rv === player ? 'you' : rv.name}`, k: revProg(e) };
  const h = healOf(e); if (h) return { name: `${nm}${HEALS[h].name}\u2026`, k: healProg(e) };
  return null;
}

// ---------- thrown equipment and rockets ----------
// Every client flies every grenade and rocket; each applies the blast only to what it owns (see appliesHere).
const nades = [];
export const NADE_TYPES = ['frag', 'stun', 'flash', 'rocket']; // sent over the network by index
const fuseG = new THREE.SphereGeometry(0.022, 8, 6), fuseM = new THREE.MeshBasicMaterial({ color: 0xff2a14 }); // a frag's blinking light
export function throwNade(e) {
  if (now < e.nadeReady || !e.alive || !nadesOn() || e.drop || e.vehicle || e.knock) return;
  if (oneLife() && !(e.frags > 0)) { if (e.isPlayer) toast('No frags: find them in chests'); return; }
  const type = oneLife() ? 'frag' : THROWABLES[e.nade] ? e.nade : 'frag';
  e.nadeReady = now + (oneLife() ? FRAGS.cd : THROWABLES[type].cd);
  if (oneLife()) e.frags--;
  const f = fwdVec(e.yaw, e.pitch);
  const pos = eyePos(e).addScaledVector(f, 0.6);
  const vel = f.multiplyScalar(17).add(new V3(0, 4, 0)).addScaledVector(e.vel, 0.5);
  spawnNade(pos, vel, e, type);
  if (e.isPlayer) sfx.toss();
  // the host's bots throw too: the bot's id tells everyone else whose grenade it is
  if ((e.isPlayer || e.ai) && mode === 'online') netEvent('n', r2(pos.x), r2(pos.y), r2(pos.z), r2(vel.x), r2(vel.y), r2(vel.z), NADE_TYPES.indexOf(type), e.ai ? 'b' + e.bid : '');
}
// a bot lobs a frag at (x, y, z): face it and pick the pitch whose arc comes down nearest the spot
export function botThrow(b, x, y, z) {
  const dx = x - b.pos.x, dz = z - b.pos.z, d = Math.hypot(dx, dz), dy = y - (b.pos.y + 1.5), g = grav();
  let best = 0.3, err = Infinity;
  for (let p = -0.3; p <= 1.2; p += 0.02) {
    const vx = 17 * Math.cos(p), vy = 17 * Math.sin(p) + 4, t = d / vx, e = Math.abs(vy * t - (g * t * t) / 2 - dy);
    if (e < err) { err = e; best = p; }
  }
  const yaw = b.yaw, pitch = b.pitch;
  b.yaw = Math.atan2(-dx, -dz); b.pitch = best;
  throwNade(b);
  b.yaw = yaw; b.pitch = pitch;
}
export function spawnNade(pos, vel, owner, type = 'frag') {
  const m = nadeProp(type); scene.add(m);
  if (type === 'frag') { m.userData.fuse = new THREE.Mesh(fuseG, fuseM); m.userData.fuse.position.y = 0.17; m.add(m.userData.fuse); }
  m.position.copy(pos);
  nades.push({ m, pos, vel, type, owner, fuse: now + (type === 'rocket' ? 4 : type === 'flash' ? 1.4 : FRAGS.fuse) });
}
function updateNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i];
    if (n.type === 'rocket') {
      // straight line; it goes off on a wall, the ground, or anyone but the shooter
      const prev = n.pos.clone(), dir = n.vel.clone(), len = dir.length() * dt; dir.divideScalar(dir.length());
      const wall = rayWorld(prev, dir, len);
      n.pos.addScaledVector(dir, Math.min(wall, len));
      let hit = wall < len;
      if (!hit) for (const t of ents) if (t.alive && !aboard(t) && t !== n.owner && bodyC(t, _b).distanceTo(n.pos) < 0.9) { hit = true; break; }
      n.m.position.copy(n.pos); n.m.lookAt(_h.copy(n.pos).add(n.vel));
      puff(prev, { color: 0xc4c0b8, size: 0.9, life: 0.9, rise: 0.3, opacity: 0.55 });
      if (hit || now >= n.fuse) { if (hit) n.pos.addScaledVector(dir, -0.2); detonate(n); scene.remove(n.m); nades.splice(i, 1); }
      continue;
    }
    n.vel.y -= grav() * dt;
    const prev = n.pos.clone();
    n.pos.addScaledVector(n.vel, dt);
    if (n.pos.y < 0.17) { n.pos.y = 0.17; n.vel.y = Math.abs(n.vel.y) * 0.4; n.vel.x *= 0.7; n.vel.z *= 0.7; }
    for (const b of boxes) {
      const r = 0.17;
      if (n.pos.x > b.min.x - r && n.pos.x < b.max.x + r && n.pos.y > b.min.y - r && n.pos.y < b.max.y + r && n.pos.z > b.min.z - r && n.pos.z < b.max.z + r) {
        for (const a of 'xyz') if (prev[a] <= b.min[a] - r || prev[a] >= b.max[a] + r) { n.vel[a] *= -0.4; }
        n.pos.copy(prev); n.vel.x *= 0.8; n.vel.z *= 0.8;
      }
    }
    n.m.position.copy(n.pos); n.m.rotation.x += dt * 9; n.m.rotation.z += dt * 6;
    if (n.m.userData.fuse) n.m.userData.fuse.visible = Math.sin(now * 30) > 0.2;
    if (now >= n.fuse) { detonate(n); scene.remove(n.m); nades.splice(i, 1); }
  }
}
function detonate(n) {
  if (n.type === 'frag') explode(n.pos, n.owner, 'Frag', FRAGS.dmg, FRAGS.r);
  else if (n.type === 'rocket') { const g = n.owner && n.owner.guns && n.owner.guns.find(x => x.id === 4); explode(n.pos, n.owner, 'RPG', 150 * RARITY[g && oneLife() ? g.rar | 0 : 0].dmg, 5.5); }
  else if (n.type === 'stun') stunBlast(n.pos, n.owner);
  else flashBlast(n.pos, n.owner);
}
// Blasts: online, each player takes their own; this client also handles its bots, and the zombies if it runs them.
// In zombies, teammates' blasts don't touch you.
function appliesHere(t, owner) {
  if (!t.alive || t.remote) return false;
  if (game === 'zombies' && !t.zombie && owner !== t && !owner.zombie) return false;
  if (sameTeam(t, owner)) return false;
  return t === player || t.zombie || !!t.ai || !owner.remote; // remote players' blasts reach the bots I run
}
const blastVol = pos => (state === 'playing' ? clamp(1 - pos.distanceTo(camera.position) / 70, 0.15, 1) : 0);
function explode(pos, owner, wname, maxDmg, RAD) {
  const floor = floorBelow(pos.x, pos.y + 0.3, pos.z), cover = blastCover(pos, floor);
  boom(pos, RAD, floor, cover);
  burst(pos, [0x3a3a3a, 0x6b6660, 0x2a2724], 14, 10, 0.09, 0.9, cover.walls);
  sfx.boom(blastVol(pos), pos.clone());
  for (const t of ents) {
    if (!appliesHere(t, owner)) continue;
    bodyC(t, _b); const d = _b.distanceTo(pos);
    if (d > RAD) continue;
    const dir = _b.clone().sub(pos).normalize();
    const blocked = rayWorld(pos, dir, d) < d - 0.2;
    let dmg = maxDmg * (1 - d / RAD) * (blocked ? 0.3 : 1);
    if (t === owner) dmg *= 0.5;
    else if (isMuted(owner.name)) dmg *= 1.5; // owner may be a remote: their name is all we have
    t.vel.addScaledVector(dir, 9 * (1 - d / RAD)); t.vel.y += 4 * (1 - d / RAD);
    damage(t, dmg, owner, wname, false, null);
  }
  if (state === 'playing') shake = Math.max(shake, clamp(0.5 - pos.distanceTo(camera.position) / 30, 0, 0.5));
}
// stun: anyone in reach and not behind cover moves and turns slowly for a few seconds
function stunBlast(pos, owner) {
  burst(pos, [0x7fc4ff, 0xffffff, 0x3d6f9e], 10, 7, 0.05, 0.6); puff(pos, { color: 0x9fd0ff, size: 5, life: 0.35, opacity: 0.8, add: true }); puff(pos, { color: 0xb9c6d2, size: 3.5, life: 1.1, rise: 0.6, opacity: 0.6 }); spark(pos, 14);
  sfx.stun(blastVol(pos), pos.clone());
  for (const t of ents) {
    if (!appliesHere(t, owner)) continue;
    bodyC(t, _b); const d = _b.distanceTo(pos); if (d > 8) continue;
    const dir = _b.clone().sub(pos).normalize(); if (rayWorld(pos, dir, d) < d - 0.2) continue;
    t.stunUntil = Math.max(t.stunUntil, now + 3.5 * (1 - d / 10));
    damage(t, 8, owner, 'Stun', false, null);
  }
}
// flashbang: whites out anyone with a clear line to it, worst when looking right at it

function flashBlast(pos, owner) {
  burst(pos, [0xffffff, 0xfff6d0], 6, 8, 0.05, 0.4); puff(pos, { color: 0xffffff, size: 7, life: 0.25, opacity: 1, add: true }); puff(pos, { color: 0xd8d8d4, size: 3, life: 1, rise: 0.7, opacity: 0.6 }); spark(pos, 16);
  sfx.flash(blastVol(pos), pos.clone());
  for (const t of ents) {
    if (!appliesHere(t, owner)) continue;
    eyePos(t, _o); const d = _o.distanceTo(pos); if (d > 22) continue;
    const dir = pos.clone().sub(_o).divideScalar(d || 1);
    if (rayWorld(_o, dir, d) < d - 0.3) continue;
    const k = (1 - d / 22) * (fwdVec(t.yaw, t.pitch).dot(dir) > 0.3 ? 1 : 0.35);
    if (t.isPlayer) fx.flash = Math.max(fx.flash, 4 * k + 0.4);
    else t.blindUntil = Math.max(t.blindUntil, now + 4 * k);
  }
}

// ---------- first-person heal ----------
// a bandage you wind round your arm, or a medkit you open and use, in place of the gun
// ---------- first-person view model (viewmodel.js) ----------
const curW = () => player.guns[player.weapon];
export { vm, vmGun };
let dressed = null; // the gun last dressed in your hands
export function refreshVM() { if (curW() !== dressed) dressVM(); showGun(curW().id); }
// dress the first-person guns and sleeves: camo, uniform, and the parts on the guns you actually carry (two of a kind
// can differ in battle royale: the one in your hands counts)
export function dressVM() {
  const h = curW();
  if (dressed !== h) {
    dressed = h;
    vm.shotAt = -99;
    vm.kick = vm.flashUntil = 0;
  }
  const on = i => (h.id === i ? h : player.guns.find(g => g.id === i))?.att || [];
  dressGuns(prog.camo, prog.uniform, (i, k) => on(i).includes(k));
}
function muzzlePos(e) {
  if (e.isPlayer) { camera.updateMatrixWorld(); return muzzleLocal(camera.fov, vmCam.fov).applyMatrix4(camera.matrixWorld); }
  return muzzleOf(e);
}

// the camera: shake from hits and blasts, and where you died and who did it (set by combat, read by player.js)
export const deathPos = new V3();
export let killer = null, shake = 0;

initInput(); // player.js's wiring, here where it always ran

// ---------- spectating your squad ----------
export const spec = { who: null, cameraTarget: null };
export const isUp = e => (e.remote && !e.netbot ? !e.dead && !e.lobby && !e.over && e.m === net.m : e.alive);
export const squadmates = () => (squadsOn() && player.team !== undefined ? ents.filter(e => e !== player && !e.zombie && sameTeam(e, player) && isUp(e)) : []);
export function spectate(dt) {
  const mates = squadmates();
  if (!mates.length) {
    if (spec.who || $('deathBtns').hidden) endSpec(true);
    return false;
  }
  if (!mates.includes(spec.who)) { spec.who = mates[0]; $('death').hidden = true; $('spec').hidden = false; }
  const e = spec.who;
  setText('specName', e.name);
  setText('specHp', e.knock ? 'Down' : e.remote && !e.alive ? 'Paused' : `${Math.ceil(clamp(e.hp || 0, 0, 100))} HP`);
  $('specHp').classList.toggle('down', !!e.knock);
  const enter = mode !== 'online' ? 'Enter play again' : net.ready ? 'Enter cancel ready' : 'Enter ready up';
  setText('specKeys', mates.length > 1 ? `${keyName(binds.jump)} next teammate \u00b7 ${enter}` : enter);
  $('specNext').hidden = mates.length < 2; $('specAgain').hidden = mode === 'online';
  $('specReady').hidden = $('specLobby').hidden = $('specReadyMsg').hidden = mode !== 'online';
  // over their shoulder, pulled in if a wall is behind them
  fwdVec(e.yaw, 0, _f); _o.set(e.pos.x, e.pos.y + 1.9, e.pos.z);
  const back = Math.min(4.2, rayWorld(_o, _sd.copy(_f).negate(), 4.6) - 0.4);
  _b.copy(_o).addScaledVector(_f, -Math.max(0.6, back));
  // Cut between teammates. Interpolating across the island flies through walls.
  if (spec.cameraTarget !== e) {
    camera.position.copy(_b); spec.cameraTarget = e;
  } else camera.position.lerp(_b, 1 - Math.pow(0.002, dt));
  // Lower the framing with a crawling teammate so the controls stay clear.
  const reach = e.knock ? 1.5 : 4;
  camera.lookAt(e.pos.x + _f.x * reach, e.pos.y + (e.knock ? 0.2 : 1.15), e.pos.z + _f.z * reach);
  return true;
}
export function nextSpec() {
  const mates = squadmates(); if (mates.length < 2) return;
  spec.who = mates[(mates.indexOf(spec.who) + 1) % mates.length];
}
// stop watching: back to the death card if you're still out (squad wiped), or nothing at all
function endSpec(showDeath) {
  if (spec.who) toggleBigMap(false);
  spec.who = spec.cameraTarget = null; $('spec').hidden = true;
  if (showDeath && !player.alive && state === 'playing') { $('death').hidden = false; deathButtons(); }
}
// the death card's buttons: only once you're out for good (battle royale, with nobody left in your squad). In modes
// where you respawn there's nothing to choose: you're back in a few seconds (Esc still pauses, for the menu).
// Offline they're Play again and Main menu; online they take you back to the lobby (ready for the next one, or not)
function deathButtons() {
  const online = mode === 'online', on = oneLife() && !squadmates().length;
  $('deathSolo').hidden = true; $('deathBtns').hidden = !on; $('deathKeys').hidden = !on; $('deathReady').hidden = !online || !on;
  $('deathMenu').textContent = online ? 'Back to lobby' : 'Main menu';
  $('deathKeys').textContent = online ? 'or press Enter to ready up' : 'or press Enter to play again';
  if (online && on) updateReadyOut();
  if (oneLife()) { closeInv(false); freeMouse(); }
}
export function deathToLobby(ready) { net.ready = ready; endSpec(); enterLobby(); }
$('specNext').addEventListener('click', nextSpec);
$('specMap').addEventListener('click', () => { if (spec.who) toggleBigMap(); });
$('specReady').addEventListener('click', () => toggleReadyOut());
$('specLobby').addEventListener('click', () => deathToLobby(false));
$('specAgain').addEventListener('click', () => playAgain());
// on the blimp the camera sits behind it and you look around; once you jump it follows behind you so you see
// yourself fall and glide, and on landing it's your own eyes again
let selfMesh = null, streaks = null;
// thin streaks of air rushing up past the camera: they show speed where the ground is still far away
function airStreaks(p, dt, k) {
  if (!streaks) {
    const n = 46, pos = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = 2.5 + Math.random() * 7, y = Math.random() * 24 - 12; pos.set([Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * r, y, Math.sin(a) * r], i * 6); }
    streaks = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.LineBasicMaterial({ color: 0xeaf4fb, transparent: true, depthWrite: false })); streaks.frustumCulled = false; scene.add(streaks);
  }
  streaks.visible = k > 0.02; if (!streaks.visible) return;
  streaks.material.opacity = 0.34 * k; streaks.position.copy(p.pos);
  const q = streaks.geometry.attributes.position, L = 0.5 + 2.2 * k;
  for (let i = 0; i < q.count; i += 2) { let y = q.getY(i) - p.vel.y * dt * 1.6; if (y > 12) y -= 24; q.setY(i, y); q.setY(i + 1, y + L); }
  q.needsUpdate = true;
}
function calmAir() { if (streaks) streaks.visible = false; wind(0); }
export function hideSelf() { calmAir(); if (selfMesh) selfMesh.visible = false; }
export function dropCamera(p, dt = 0) {
  fwdVec(p.yaw, p.pitch, _f);
  if (p.drop && p.drop.stage === 'ride' && FLIGHT.mesh) {
    hideSelf();
    camera.position.copy(FLIGHT.mesh.position).addScaledVector(_f, -26); camera.position.y += 5;
  } else if (p.drop) {
    const rush = clamp((-p.vel.y - 3) / 19, 0, 1); airStreaks(p, dt, p.drop.stage === 'fall' ? rush : 0); wind(0.25 + 0.75 * rush);
    if (!selfMesh) selfMesh = soldierMesh('', p.color, true, { uniform: prog.uniform, camo: prog.camo[p.guns[p.weapon].id] });
    const keep = p.mesh; p.mesh = selfMesh; selfMesh.visible = true;
    poseSoldier(p, dt); setCanopy(p, p.drop.stage === 'glide'); p.mesh = keep;
    // skydiving the body lies flat, so the camera comes in close and looks down over it; under the glider it hangs back
    p.drop.cam = (p.drop.cam ?? 1) + ((p.drop.stage === 'fall' ? 1 : 0) - (p.drop.cam ?? 1)) * Math.min(1, dt * 3);
    const near = p.drop.cam, level = 1 - (p.drop.dive || 0); camera.position.set(p.pos.x, p.pos.y + 1.6, p.pos.z).addScaledVector(_f, -6 + 2.2 * near); camera.position.y += 1.2 + 0.7 * near * level;
  } else { hideSelf(); camera.position.set(p.pos.x, p.pos.y + EYE, p.pos.z); }
  camera.rotation.set(p.pitch, p.yaw, 0);
}
// battle royale: every gun sits in a numbered slot (1-4) and slots can be empty, so you can put a gun on any key.
// The guns list stays packed; g.slot says where each one shows. Elsewhere slot = list position.
export function fixSlots(e) {
  const used = new Set();
  e.guns.forEach((g, i) => {
    if (!g.mine) e.guns[i] = g = { ...g, mine: true }; // our own copy, so the slot never lands on a shared weapon
    if (!(g.slot >= 0 && g.slot < MAX_SLOTS) || used.has(g.slot)) g.slot = -1; else used.add(g.slot);
  });
  for (const g of e.guns) if (g.slot < 0) { let s = 0; while (used.has(s)) s++; g.slot = s; used.add(s); }
}
export function slotIdx(e, s) { // the gun in slot s, or -1
  if (!oneLife() || !e.isPlayer) return s < e.guns.length ? s : -1;
  fixSlots(e); return e.guns.findIndex(g => g.slot === s);
}
export const slotOrder = e => [...Array(MAX_SLOTS).keys()].map(s => slotIdx(e, s)).filter(i => i >= 0);
// put gun i into slot s, trading places with whatever is there
function moveToSlot(e, i, s) {
  if (!oneLife() || !e.isPlayer) return swapSlots(e, i, s);
  fixSlots(e); const g = e.guns[i]; if (!g || s < 0 || s >= MAX_SLOTS || g.slot === s) return;
  const j = slotIdx(e, s); if (j >= 0) e.guns[j].slot = g.slot;
  g.slot = s;
}
// move the gun in your hands one slot left or right (the knife can move too)
export function moveSlot(e, dir) { if (!oneLife()) return; fixSlots(e); moveToSlot(e, e.weapon, e.guns[e.weapon].slot + dir); }
function swapSlots(e, i, j) {
  if (i === j || i < 0 || j < 0 || i >= e.guns.length || j >= e.guns.length) return;
  [e.guns[i], e.guns[j]] = [e.guns[j], e.guns[i]]; [e.ammo[i], e.ammo[j]] = [e.ammo[j], e.ammo[i]];
  const fix = k => (k === i ? j : k === j ? i : k); // the gun in your hands stays in your hands
  e.weapon = fix(e.weapon); e.prevWeapon = fix(e.prevWeapon);
  if (e.reloading) e.reloadWeapon = fix(e.reloadWeapon);
  if (e.isPlayer) { gunOrder = e.guns.map(g => g.id); dressVM(); }
}

// ---------- inventory ----------
// every mode has it, to see your guns' numbers and change their order. Only battle royale has supplies, and dropping
// opens over the game (which keeps running) and frees the mouse: guns you can drag into a new order or click to hold,
// with their numbers on hover, and the ammo and heals you carry
export let invOpen = false, invKey = '', invDrag = -1;
let invFrom = null, invGhost = null, invPress = '', invTouched = false; // the gun being dragged: where from, its picture under the mouse; what the mouse went down on
// A mouse-up after focus or connection loss must not complete an old trade or drop.
export function cancelInvDrag() {
  invTouched = false; invPress = '';
  if (!invFrom) return;
  invDrop();
  if (invOpen) renderInv();
}
function invDrop() {
  invPress = ''; invDrag = -1; invFrom = null;
  invGhost?.remove(); invGhost = null;
  $('inv').classList.remove('over');
  for (const slot of $('invGuns').children) slot.classList.remove('drag', 'over');
}
export function openInv() {
  const p = player;
  if (!p.alive || p.knock || p.drop || state !== 'playing') return;
  closeDropBar(true);
  invOpen = true; invTouched = false; invKey = ''; renderInv(); $('inv').hidden = false;
  letGo('shoot', 'scope'); releaseAim(true); // everything you move with stays held
  freeMouse();
}
export function closeInv(relock = true) {
  if (!invOpen) return;
  invOpen = false; $('inv').hidden = true; invHint(''); invDrop();
  if (relock) takeMouse();
}
const invMelee = g => g.kind === 'melee', invPic = g => `/ui/inv${g.id}${g.id < 4 && g.build !== undefined ? `-${g.build | 0}${g.rar | 0}` : ''}.v1.webp`;
// [name, what to show, 0..1 for the bar] - the bars run to the best a gun in the match can have
const invStats = g => {
  const hit = g.dmg * g.pellets, rows = [['Damage', g.pellets > 1 ? `${Math.round(g.dmg)} \u00d7 ${g.pellets}` : Math.round(g.dmg), Math.sqrt(hit / 170)], ['Fire rate', `${(1 / g.rate).toFixed(1)}/s`, Math.sqrt(1 / g.rate / 12)]];
  if (!invMelee(g)) rows.push(['Magazine', g.mag, Math.sqrt(g.mag / 60)], ['Range', `${Math.round(g.range)} m`, Math.sqrt(g.range / 175)], ['Reload', `${g.reload.toFixed(1)}s`, Math.min(1, 1.1 / g.reload)]);
  else rows.push(['Range', `${g.range.toFixed(1)} m`, 0.12], ['Move speed', `+${Math.round((g.speed - 1) * 100)}%`, 0.9]);
  if (g.head > 1) rows.push(['Headshot', `\u00d7${g.head}`, g.head / 2]);
  return rows;
};
// the supplies under the guns: what they are, what they do, and what a click does
const invSupplies = () => {
  const p = player; if (!oneLife()) return [invThrow()].filter(Boolean);
  const heal = k => { const h = HEALS[k]; return { k, kind: 'heal', name: k === 'bandage' ? 'Bandages' : 'Medkits', have: p.heals[k] | 0, max: h.max, pic: k, picV: 2, use: true, drop: 'one', rows: [['Heals', `${h.hp} health`], ...(h.cap ? [['Up to', `${h.cap} health`]] : []), ['Takes', `${h.time}s`]], text: 'Stand still while you use it.', key: binds[k] }; };
  return [heal('bandage'), heal('medkit'), { k: 'frag', kind: 'frag', name: 'Frags', have: p.frags | 0, max: FRAGS.max, pic: 'frag', drop: 'one', rows: [['Damage', FRAGS.dmg], ['Blast', `${FRAGS.r} m`], ['Fuse', `${FRAGS.fuse}s`]], text: 'Closer is worse, and it hurts you too.', key: binds.nade },
    ...AMMO_KEYS.map(k => ({ k, kind: 'ammo', name: AMMO[k].name, short: AMMO[k].name.replace(' ammo', ''), have: p.res[k] | 0, max: AMMO[k].max, ic: 'a_' + k, drop: String(Math.min(AMMO[k].pack, p.res[k] | 0) || AMMO[k].pack), rows: [['Feeds', WEAPONS.filter(w => AMMO_OF[w.id] === k).map(w => w.name).join(', ')], ['One box', AMMO[k].pack]], text: '' }))];
};
// other modes: the one throwable you brought, which comes back by itself
const THROWN = { frag: { rows: () => [['Damage', FRAGS.dmg], ['Blast', `${FRAGS.r} m`], ['Fuse', `${FRAGS.fuse}s`]], text: 'Closer is worse, and it hurts you too.' },
  stun: { rows: () => [['Damage', 8], ['Reach', '8 m'], ['Slows for', 'up to 3.5s']], text: 'Anyone in the open near it moves and turns slowly.' },
  flash: { rows: () => [['Reach', '22 m'], ['Blinds for', 'up to 4s']], text: 'Worst for anyone looking at it. Look away.' } };
const invThrow = () => { if (!nadesOn()) return null; const k = THROWABLES[player.nade] ? player.nade : 'frag', t = THROWABLES[k]; return { k, kind: 'throw', name: t.name, have: 1, pic: k, rows: [...THROWN[k].rows(), ['Comes back', `${t.cd}s`]], text: THROWN[k].text, key: binds.nade }; };
let invHover = ''; // 'g0'..'g3' or a supply's name: what the stats panel shows
{
  const inv = $('inv'), out = ev => ev.target === inv; let swallow = false; // a gun let go of outside the bar is dropped
  // dragging a gun is done with plain pointer events: the browser's own drag and drop hides key presses from the page while
  // it lasts, so a key let go of mid-drag stayed down and walked you off
  const under = ev => document.elementFromPoint(ev.clientX, ev.clientY), slotAt = el => el?.closest('#invGuns [data-s]');
  inv.addEventListener('pointerdown', ev => {
    if (invFrom) return;
    invTouched = ev.pointerType !== 'mouse';
    const el = ev.target.closest('[data-inv]'); invPress = el ? el.dataset.inv : ''; swallow = false;
    if (ev.pointerType === 'mouse' && ev.button === 0 && el?.gun && !touchUI() && player.guns.length > 1)
      invFrom = { gun: el.gun, pointer: ev.pointerId, x: ev.clientX, y: ev.clientY, el, i: +el.dataset.i };
  });
  addEventListener('pointermove', ev => {
    if (!invFrom || ev.pointerId !== invFrom.pointer || !invOpen) return;
    if (!(ev.buttons & 1)) { invDrop(); renderInv(); return; } // let go of outside the window
    if (invDrag < 0) {
      if (Math.hypot(ev.clientX - invFrom.x, ev.clientY - invFrom.y) < 6) return;
      invDrag = invFrom.i; invFrom.el.classList.add('drag'); invHint(''); invGhost = invFrom.el.querySelector('img').cloneNode(); invGhost.id = 'invGhost'; inv.append(invGhost);
    }
    invGhost.style.transform = `translate(${ev.clientX}px,${ev.clientY}px) translate(-50%,-50%)`;
    const el = under(ev), to = slotAt(el); inv.classList.toggle('over', el === inv && oneLife()); for (const s of $('invGuns').children) s.classList.toggle('over', s === to);
  });
  addEventListener('pointerup', ev => {
    if (ev.pointerId !== invFrom?.pointer) return;
    // Indices shift on drops, and a pickup can replace a gun in place.
    if (player.guns[invFrom.i] !== invFrom.gun || !invFrom.el.isConnected) {
      cancelInvDrag(); swallow = true; return;
    }
    if (invDrag < 0 || !invOpen) { invFrom = null; return; }
    const i = invDrag, el = under(ev), to = slotAt(el); invDrop(); swallow = true; // the click that follows isn't one
    if (to) moveToSlot(player, i, +to.dataset.s); else if (el === inv && oneLife()) dropGun(player, i);
    renderInv();
  });
  addEventListener('pointercancel', ev => {
    if (!invFrom || ev.pointerId === invFrom.pointer) cancelInvDrag();
  });
  inv.addEventListener('contextmenu', ev => ev.preventDefault());
  // The touch HUD opens this panel on pointerdown. Its follow-up click
  // can land on the newly exposed backdrop or a button underneath.
  inv.addEventListener('click', ev => {
    if (swallow || (touchUI() && ev.detail && !invTouched)) {
      ev.stopPropagation(); ev.preventDefault();
    }
    swallow = invTouched = false;
  }, true);
  inv.addEventListener('click', ev => { if (!out(ev)) return; if (touchUI() && invHover) invHint(''); else closeInv(); });
}
const invSig = () => { const p = player; return [p.weapon, ...p.guns.map((g, i) => g.name + (g.rar | 0) + (g.build | 0) + ':' + p.ammo[i] + '@' + g.slot), JSON.stringify(p.res), JSON.stringify(p.heals), p.frags, !!p.knock, binds.w1, binds.w2, binds.w3, binds.w4].join('|'); };
function renderInv() {
  const br = oneLife(); if (br) fixSlots(player); invKey = invSig();
  const p = player, slots = $('invGuns'), low = $('invItems'), at = document.activeElement?.dataset?.inv; slots.textContent = low.textContent = '';
  // mouse: hover shows the numbers, click holds or uses, right click drops. Touch: a tap shows them, with buttons
  const wire = (el, id, click, drop) => {
    el.type = 'button'; el.dataset.inv = id;
    el.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse' && invDrag < 0) invHint(id); }); el.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') invHint(''); });
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) invHint(id); });
    el.addEventListener('click', () => { if (touchUI()) invHint(id); if (click && (!touchUI() || id[0] === 'g')) click(); });
    el.addEventListener('contextmenu', ev => { ev.preventDefault(); if (!touchUI() && drop && invPress === id) drop(); }); // not when you open it with the aim button down and let go over a gun
  };
  for (let s = 0; s < (br ? MAX_SLOTS : p.guns.length); s++) {
    const i = slotIdx(p, s), g = p.guns[i], el = document.createElement('button');
    el.dataset.s = s; // every slot, full or not, takes a dropped gun
    const key = `<span class="k">${touchUI() ? '' : keyName(binds['w' + (s + 1)] || '')}</span>`;
    if (!g) { el.type = 'button'; el.className = 'invGun empty'; el.tabIndex = -1; el.innerHTML = `<span class="n">Empty</span>${key}`; slots.append(el); continue; }
    el.gun = g;
    el.className = `invGun${i === p.weapon ? ' on' : ''}${invMelee(g) ? ' melee' : ''}`; el.dataset.i = i;
    if (br && !invMelee(g)) el.style.setProperty('--rar', rarCss(g.rar));
    const am = AMMO_OF[g.id];
    el.innerHTML = `<span class="n">${styleName(g)}</span>${key}<img src="${invPic(g)}" alt="" draggable="false">${am ? `<span class="a">${p.ammo[i]} <s>/ ${br ? p.res[am] | 0 : g.mag}</s></span>` : ''}<span class="p">${(g.att || []).map(a => `<i>${ic(a)}</i>`).join('')}</span>`;
    wire(el, 'g' + s, () => { if (p.guns[i] === g) switchWeapon(p, i); renderInv(); },
      br ? () => { if (p.guns[i] === g) dropGun(p, i); renderInv(); } : null);
    const camo = prog.camo[g.id];
    if (!br && (g.att?.length || (camo && camo !== 'factory'))) {
      gunPicture({ gun: g.id, att: g.att || [], camo }, url => { el.querySelector('img').src = url; },
        () => invOpen && el.isConnected);
    }
    slots.append(el);
  }
  for (const it of invSupplies()) {
    const el = document.createElement('button'); el.className = 'invItem' + (it.have ? '' : ' none');
    el.innerHTML = `${it.pic ? `<img src="/ui/inv-${it.pic}.v${it.picV || 1}.webp" alt="" draggable="false">` : ic(it.ic)}${br ? `<b>${it.have}</b>` : `<b class="k">${touchUI() ? '' : keyName(it.key)}</b>`}<small>${it.short || it.name}</small>`; el.setAttribute('aria-label', `${it.name}: ${it.have}`);
    wire(el, it.k, it.use && it.have ? () => { closeInv(); startHeal(player, it.k); } : null, br && it.have && !p.knock ? () => { dropStuff(player, it.kind, it.k); renderInv(); } : null); (br ? low : slots).append(el);
  }
  low.hidden = !br; const wide = br ? 88.4 : [...slots.children].reduce((n, c) => n + (c.classList.contains('invGun') && !c.classList.contains('melee') ? 24.6 : 13.3), 1.3); $('invBar').style.setProperty('--w', wide + 'rem');
  if (at) $('inv').querySelector(`[data-inv="${at}"]`)?.focus({ preventScroll: true });
  invHint(invHover);
}
// the stats panel over the hovered gun or supply; '' puts it away
function invHint(id) {
  const tip = $('invTip'), el = id && $('inv').querySelector(`[data-inv="${id}"]`); invHover = el ? id : ''; tip.hidden = !el; if (!el) return;
  const p = player, gun = id[0] === 'g', i = gun ? +el.dataset.i : -1, g = p.guns[i], it = gun ? null : invSupplies().find(x => x.k === id), key = k => `<kbd>${keyName(k)}</kbd>`;
  tip.className = gun ? 'gun' : 'item'; tip.style.setProperty('--rar', gun && !invMelee(g) && oneLife() ? rarCss(g.rar) : '#9fabb3');
  tip.innerHTML = gun ? `<header><b>${styleName(g)}</b><em>${invMelee(g) ? 'Melee' : oneLife() ? RARITY[g.rar | 0].name : ''}</em></header>
    <dl>${invStats(g).map(([n, v, k]) => `<div><dt>${n}</dt><i><u style="width:${Math.round(Math.max(0.04, Math.min(1, k)) * 100)}%"></u></i><dd>${v}</dd></div>`).join('')}</dl>
    ${g.att?.length ? `<ul>${g.att.map(a => `<li>${ic(a)}<span><b>${ATTACH[a].name}</b>${ATTACH[a].desc}</span></li>`).join('')}</ul>` : ''}`
    : `<header><b>${it.name}</b><em>${it.max ? `${it.have} / ${it.max}` : ''}</em></header><dl>${it.rows.map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl>${it.text ? `<p>${it.text}</p>` : ''}`;
  const foot = document.createElement('footer'), btn = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', f); foot.append(b); };
  const can = oneLife() && (gun ? !invMelee(g) : it.have > 0 && !p.knock);
  if (touchUI()) {
    if (it?.use && it.have) btn('Use', () => { closeInv(); startHeal(player, id); });
    if (can) btn(gun ? 'Drop' : `Drop ${it.drop}`, () => {
      if (!gun) dropStuff(p, it.kind, it.k);
      else if (p.guns[i] === g) dropGun(p, i);
      renderInv();
    });
  }
  else foot.innerHTML = [gun ? (i === p.weapon ? '' : 'Click to hold') : it.use && it.have ? `Click or ${key(it.key)} to use` : it.kind === 'frag' || it.kind === 'throw' ? `${key(it.key)} to throw` : '', can ? `Right click to drop${gun ? '' : ' ' + it.drop}` : gun && p.guns.length > 1 ? 'Drag to swap' : ''].filter(Boolean).map(x => `<span>${x}</span>`).join('');
  if (foot.childNodes.length) tip.append(foot);
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, top = $('invBar').getBoundingClientRect().top; // over the middle of what you point at
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.bottom = innerHeight - top + 8 + 'px';
}
function updateInv() {
  drawDropBar();
  if (!invOpen) return;
  if (state !== 'playing' || !player.alive || player.knock) { closeInv(false); return; }
  if (invFrom && player.guns[invFrom.i] !== invFrom.gun) cancelInvDrag();
  else if (!invFrom && invSig() !== invKey) renderInv();
}
// natural end: you stay crouched; cancelled: you stand (if there's room)
export function endSlide(p, natural) {
  p.slide = 0; p.slideReady = now + MOVE.slideCooldown;
  p.crouchOn = natural || !canStand(p);
}
let camHold = false; // the localhost test hook can park the menu camera
function menuCamera(dt) {
  if (camHold) return;
  const a = now * 0.07;
  camera.position.set(Math.cos(a) * 40, 19, Math.sin(a) * 40);
  camera.lookAt(0, 1, 0);
}




// ---------- loot ----------
// Chests sit where the map puts them (or by the spawns on maps without any). Opening one spills a gun, ammo for it
// and maybe a heal; online every screen spills the same loot, and picking something up takes it off every screen.
export const CH = { list: [], items: [], byId: new Map(), seq: 0 };
export const AMMO_KEYS = Object.keys(AMMO), HEAL_KEYS = Object.keys(HEALS);
export function chestMesh(c) {
  const g = new THREE.Group();
  const { base, lid, light } = chestParts(!!c.supply), trims = [light]; g.add(base, lid, light);
  const beam = lootBeam(0xffc35a, 6, 0.16); beam.position.y = 0.6; g.add(beam);
  g.position.set(c.x, c.y, c.z); g.rotation.y = c.rot; scene.add(g);
  Object.assign(c, { mesh: g, lid, trims, beam });
}
function fallbackChests() {
  return SPAWNS.map(s => [s[0], s[1], 0]).filter(([x, z, y]) => !boxes.some(b => x + 0.6 > b.min.x && x - 0.6 < b.max.x && z + 0.6 > b.min.z && z - 0.6 < b.max.z && y + 0.5 > b.min.y && y < b.max.y - 0.05));
}
// A locked room of updated clients waits for one relay decision per item.
// A cumulative count makes replays harmless, even when a crate is still falling.
const taken = new Map(), spills = new Set(), pendingLoot = new Map();
let lootRequest = 0;
function claim(e, it, n, grant) {
  if (mode !== 'online' || net.lootMatch !== net.m || !it.shared) {
    grant();
    if (n !== -1) it.qty -= n;
    if (n === -1 || !it.qty) takeItem(it);
    return;
  }
  if (pendingLoot.size >= 24 || pendingLoot.has(it.id) || net.status !== 'ready') return;
  const msg = { t: 'take', m: net.m, id: it.id, prev: taken.get(it.id) || 0, n, req: ++lootRequest };
  pendingLoot.set(it.id, { e, it, msg, grant, retry: now + 1, attempts: 1 });
  net.room.control(msg);
}

export function receiveLoot(rows) {
  for (const row of rows) {
    const [id, total, peer, req] = row;
    if (id === 'c') { openChest(total, null, true); continue; }
    if (id === 'dp') {
      const [, key, x, y, z, ...items] = row, limit = LIMIT * 1.5;
      spillItems(key, decItems(items), clamp(x, -limit, limit), clamp(y, 0, 120), clamp(z, -limit, limit));
      continue;
    }
    const prev = taken.get(id) || 0;
    if (prev === -1 || (total !== -1 && total <= prev)) continue;
    taken.set(id, total);
    const request = pendingLoot.get(id), item = CH.byId.get(id);
    pendingLoot.delete(id);
    if (item) {
      if (total !== -1) item.qty -= total - prev;
      if (total === -1 || item.qty <= 0) takeItem(item, true);
    }
    if (!request || peer !== net.myPeer || req !== request.msg.req) continue;
    const { e, it, grant, msg } = request;
    // A gun may have changed hands, a bag filled or a player died in transit.
    // Return unaccepted items to the world instead of replacing a different slot.
    const valid = e.alive && !e.knock && ents.includes(e) && (e.isPlayer || botHost());
    const left = valid ? grant() : msg.n;
    if (left) {
      const { kind, type, w, r, b, qty } = it;
      dropItems(e, [{ kind, type, w, r, b, qty: left === -1 ? qty : left }]);
    }
  }
}

function resetLoot() {
  taken.clear(); spills.clear(); pendingLoot.clear();
  for (const c of CH.list) scene.remove(c.mesh);
  for (const it of CH.items) scene.remove(it.mesh);
  CH.list = []; CH.items = []; CH.byId.clear();
  if (!oneLife()) return;
  const r = rng(hashStr(currentMap + ':chests'));
  (CHESTS.length ? CHESTS.map(([x, z, y]) => [x, z, y || 0]) : fallbackChests()).forEach(([x, z, y], i) => {
    const c = { i, x, y, z, rot: r() * Math.PI * 2, open: false, claim: null }; chestMesh(c); CH.list.push(c);
  });
}
export const rarCss = r => '#' + RARITY[r | 0].color.toString(16).padStart(6, '0');
const chestLoot = i => rollChest(brKey(), i, CH.list[i]?.supply);
function itemMesh(it) {
  const g = new THREE.Group(), spin = new THREE.Group(); g.add(spin);
  if (it.kind === 'gun') { const r = RARITY[it.r | 0], k = it.r | 0; spin.add(gunProp(it.w, brGun(it.w, it.r | 0, it.b | 0).att)); g.add(lootGlow(r.color), lootBeam(r.color, 1.8 + k * 0.5, 0.09 + k * 0.02)); }
  else if (it.kind === 'ammo') spin.add(ammoProp(it.type));
  else if (it.kind === 'kit') spin.add(kitProp());
  else if (it.kind === 'frag') { const f = nadeProp('frag'); f.scale.setScalar(1.15); f.rotation.z = 1.35; f.position.y = 0.11; spin.add(f); }
  else spin.add(it.type === 'medkit' ? medkitProp() : bandageProp());
  if (it.kind !== 'gun') g.add(lootGlow(it.kind === 'heal' ? 0x6fdc8a : it.kind === 'frag' ? 0xff8a4a : it.kind === 'kit' ? 0x4fd0e8 : AMMO[it.type].color));
  scene.add(g);
  return { mesh: g, spin };
}
// where the k-th of n things dropped at (x, y, z) lands: in a ring round it, kept off walls
const _sd = new V3(), _so = new V3();
function spillSpot(x, y, z, k, n, a0 = 0, r0 = 1) {
  const a = a0 + (n > 1 ? (k / n) * Math.PI * 2 : 0), dx = -Math.sin(a), dz = -Math.cos(a);
  const d = Math.max(0.2, Math.min(r0, rayWorld(_so.set(x, y + 0.4, z), _sd.set(dx, 0, dz), r0 + 0.5) - 0.45));
  const under = floorBelow(x, y + 0.6, z); // not off a ledge or down a stairwell: closer in, then
  for (const q of [d, d * 0.5, 0]) { const px = x + dx * q, pz = z + dz * q, py = floorBelow(px, y + 0.6, pz); if (py > under - 0.6 || !q) return [px, py, pz]; }
}
function addItem(id, spec, x, y, z, fx = x, fz = z, shared = false) {
  if (CH.byId.has(id)) return;
  const used = taken.get(id);
  if (used === -1 || (used && used >= spec.qty)) return;
  const it = { id, ...spec, shared, qty: spec.qty - (used || 0), x, y, z, fx, fz, born: now, ph: Math.random() * 6, ...itemMesh(spec) };
  CH.items.push(it); CH.byId.set(id, it);
  if (CH.items.length > 140) takeItem(CH.items.find(o => o.kind !== 'gun') || CH.items[0], true); // too much on the ground: the oldest ammo, heal or kit goes, so no chest is left without its gun
}
export function takeItem(it, quiet) {
  scene.remove(it.mesh); CH.byId.delete(it.id);
  const i = CH.items.indexOf(it); if (i >= 0) CH.items.splice(i, 1);
  if (!quiet && mode === 'online') netEvent('pk', it.id);
}
export function openChest(i, by, fromNet) {
  const c = CH.list[i];
  // the supply crate on someone else's screen opened before it landed (or even appeared) on mine: open it when it lands
  if (fromNet && SUPPLY.state !== 'off' && (c ? c.falling : i === CH.list.length && !SUPPLY.crate)) { SUPPLY.pendingOpen = true; return; }
  if (!c || c.open || c.falling) return;
  c.open = true; c.beam.visible = false; c.trims.forEach(m => { m.material = chestSpent; });
  if (state === 'playing') sfx.chest(by === player ? 1 : distVol(c.mesh.position), c.mesh.position);
  const loot = chestLoot(i);
  loot.forEach((it, k) => { const [x, y, z] = spillSpot(c.x, c.y, c.z, 0, 1, c.rot + (k - (loot.length - 1) / 2) * 0.75, 1.3); addItem('c' + i + ':' + k, it, x, y, z, c.x, c.z, true); });
  if (!fromNet && mode === 'online') netEvent('c', i, c.supply ? 1 : 0);
}
// someone I run went down (or swapped a gun): their things fall where they stand, on every screen
const encItems = list => list.flatMap(it => [it.kind === 'gun' ? 0 : it.kind === 'ammo' ? 1 : it.kind === 'frag' ? 3 : it.kind === 'kit' ? 4 : 2, it.kind === 'gun' ? packGun(it.w, it.r, it.b) : it.kind === 'ammo' ? AMMO_KEYS.indexOf(it.type) : it.kind === 'frag' || it.kind === 'kit' ? 0 : HEAL_KEYS.indexOf(it.type), it.qty]);
export function decItems(flat) {
  const out = [];
  for (let i = 0; i + 2 < flat.length && out.length < 12; i += 3) {
    const k = flat[i] | 0, t = flat[i + 1] | 0, q = clamp(flat[i + 2] | 0, k === 0 ? 0 : 1, 999);
    if (k === 0) { const g = unpackGun(flat[i + 1]); if (g) out.push({ kind: 'gun', ...g, qty: Math.min(q, brGun(g.w, g.r, g.b).mag) }); } // weapon + 10 x rarity + 100 x build; no such gun: nothing
    else if (k === 1 && AMMO_KEYS[t]) out.push({ kind: 'ammo', type: AMMO_KEYS[t], qty: q });
    else if (k === 2 && HEAL_KEYS[t]) out.push({ kind: 'heal', type: HEAL_KEYS[t], qty: q });
    else if (k === 3) out.push({ kind: 'frag', qty: Math.min(q, FRAGS.max) });
    else if (k === 4) out.push({ kind: 'kit', qty: 1 });
  }
  return out;
}
export function spillItems(key, list, x, y, z) {
  if (spills.has(key)) return;
  spills.add(key);
  list.forEach((it, k) => { const [px, py, pz] = spillSpot(x, y, z, k, list.length, 0.4, list.length > 1 ? 1 : 0.6); addItem(key + ':' + k, it, px, py, pz, x, z, true); });
}
function dropItems(e, list) {
  if (!list.length) return;
  const x = r2(e.pos.x), y = r2(e.pos.y), z = r2(e.pos.z);
  const id = mode === 'online' ? net.myPeer + ':' + (net.seq + 1) : 'l' + ++CH.seq;
  spillItems(id, list, x, y, z);
  if (mode === 'online') netEvent('dp', x, y, z, ...encItems(list));
  list.forEach((_, k) => { const it = CH.byId.get(id + ':' + k); if (it) it.left = e; }); // yours to leave there: see autoPickup
}
// battle royale: put some of what you carry at your feet: a pack of ammo (or what's left of one), a heal or a frag
function dropStuff(e, kind, type) {
  if (!oneLife() || !e.alive || e.drop || e.knock) return;
  let qty = 0;
  if (kind === 'ammo') { qty = Math.min(e.res[type] | 0, AMMO[type].pack); e.res[type] -= qty; }
  else if (kind === 'heal') { qty = e.heals[type] > 0 ? 1 : 0; e.heals[type] -= qty; if (qty && e.useT && e.useT.type === type && !e.heals[type]) e.useT = null; }
  else if (kind === 'frag') { qty = e.frags > 0 ? 1 : 0; e.frags -= qty; }
  if (!qty) return;
  const it = kind === 'frag' ? { kind, qty } : { kind, type, qty };
  dropItems(e, [it]);
  if (e.isPlayer) { sfx.pick(); if (!invOpen) toast('Dropped <em></em>', lootName(it), false); }
}
// the drop key: a tap puts down the supply you last chose (at first, ammo for the gun in your hands). Hold it to see
// what you carry, scroll or press a number to choose. It never stops you moving
export const dropBar = { on: false, at: 0, sel: '', used: false, key: '' };
const DROPS = [...AMMO_KEYS.map(k => ['ammo', k]), ...HEAL_KEYS.map(k => ['heal', k]), ['frag', 'frag']];
const carried = p => DROPS.filter(([kind, k]) => (kind === 'ammo' ? p.res[k] : kind === 'heal' ? p.heals[k] : p.frags) > 0);
function dropSel(p, list = carried(p)) { const has = k => list.some(s => s[1] === k), am = AMMO_OF[p.guns[p.weapon].id]; if (!has(dropBar.sel)) dropBar.sel = has(am) ? am : list[0]?.[1] || ''; return list.findIndex(s => s[1] === dropBar.sel); }
export function openDropBar() {
  if (!oneLife() || !player.alive || player.drop || player.knock || player.vehicle) return;
  if (!carried(player).length) { toast('Nothing to drop'); return; }
  Object.assign(dropBar, { on: true, at: now, used: false, key: '' }); dropSel(player);
}
export function scrollDrop(d) { const l = carried(player), i = dropSel(player, l); if (l.length) { dropBar.sel = l[(i + d + l.length) % l.length][1]; dropBar.used = true; } }
// Reloading or healing can exhaust a selection while the drop key is held.
const dropNow = () => {
  const selected = carried(player).find(([, k]) => k === dropBar.sel);
  if (selected) dropStuff(player, ...selected);
};
export function dropNth(n) { const s = carried(player)[n]; if (!s) return; dropBar.sel = s[1]; dropNow(); dropBar.used = false; dropBar.at = -99; }
// letting go drops it, unless you only held the key to look
export function closeDropBar(cancel) { if (!dropBar.on) return; dropBar.on = false; if (!cancel && (dropBar.used || now - dropBar.at < 0.3)) dropNow(); drawDropBar(); }
export function drawDropBar() {
  const p = player, box = $('dropBar'); if (dropBar.on && (!p.alive || p.knock || p.drop || invOpen || state !== 'playing')) { dropBar.on = false; }
  const show = dropBar.on && (dropBar.used || now - dropBar.at > 0.15); if (!show) { box.hidden = true; dropBar.key = ''; return; }
  const l = carried(p), i = l.findIndex(([, k]) => k === dropBar.sel); if (i < 0) { dropBar.on = false; box.hidden = true; return; }
  const have = ([kind, k]) => (kind === 'ammo' ? p.res[k] : kind === 'heal' ? p.heals[k] : p.frags), key = i + l.map(s => s[1] + have(s)).join(); box.hidden = false; if (key === dropBar.key) return; dropBar.key = key;
  const [kind, k] = l[i], n = kind === 'ammo' ? Math.min(p.res[k], AMMO[k].pack) : 1;
  box.innerHTML = `<div>${l.map((s, j) => `<span class="${j === i ? 'on' : ''}"><kbd class="key">${j + 1}</kbd>${ic(s[0] === 'ammo' ? 'a_' + s[1] : s[1])}<b>${have(s)}</b></span>`).join('')}</div><p>Drop ${lootName({ kind, type: k, qty: n })}</p>`;
}
// a gun you carry, as something on the ground: it keeps its rarity and parts
const gunItem = (g, ammo) => ({ kind: 'gun', w: g.id, qty: Math.max(0, ammo), r: g.rar | 0, b: g.build | 0 });
// battle royale: put a gun down at your feet (never the knife). The gun in your hands goes back to the knife.
export function dropGun(e, i) {
  if (!oneLife() || !e.alive || e.knock || e.drop) return;
  const g = e.guns[i];
  if (!g || g.kind === 'melee') { if (e.isPlayer && g) toast("You can't drop the knife"); return; }
  dropItems(e, [gunItem(g, e.ammo[i])]);
  if (e.reloading && e.reloadWeapon === i) e.reloading = false;
  e.guns.splice(i, 1); e.ammo.splice(i, 1);
  const fix = k => (k > i ? k - 1 : k === i ? -1 : k);
  if (e.reloading) e.reloadWeapon = fix(e.reloadWeapon);
  const prev = fix(e.prevWeapon);
  if (e.weapon === i) {
    const k = e.guns.findIndex(x => x.kind === 'melee'); e.weapon = k >= 0 ? k : 0;
    e.useT = null; e.nextShot = Math.max(e.nextShot, now + 0.3); if (e.isPlayer) vm.switchT = 0.3;
  } else e.weapon = fix(e.weapon);
  e.prevWeapon = prev < 0 ? e.weapon : prev;
  if (e.isPlayer) { dressVM(); refreshVM(); sfx.pick(); toast('Dropped <em></em>', gunTitle(g), false); }
}
function dropAll(e) {
  const list = [];
  e.guns.forEach((g, i) => { if (g.kind !== 'melee') list.push(gunItem(g, e.ammo[i])); });
  for (const k of AMMO_KEYS) if (e.res[k] > 0) list.push({ kind: 'ammo', type: k, qty: e.res[k] });
  for (const k of HEAL_KEYS) if (e.heals[k] > 0) list.push({ kind: 'heal', type: k, qty: e.heals[k] });
  if (e.frags > 0) list.push({ kind: 'frag', qty: e.frags });
  dropItems(e, list.slice(0, 12));
}
// battle royale only: a gun off the ground, with the parts it was found with. The same for you, everyone else and bots
function giveGun(e, it, slot = e.guns.length) {
  const g = brGun(it.w, it.r | 0, it.b | 0);
  // Already a private copy. Keep its identity stable when the HUD assigns slots.
  g.mine = true;
  g.slot = e.guns[slot]?.slot;
  e.guns[slot] = g; e.ammo[slot] = Math.min(g.mag, it.qty);
  if (slot === e.weapon) equipWeapon(e);
  else if (e.guns[e.weapon].kind === 'melee') switchWeapon(e, slot);
  else if (e.isPlayer) dressVM();
}
// a parts kit on gun i: up one rarity, with the next part of its build. Ammo, slot and all else stay
export function fitKit(e, i, it) {
  const old = e.guns[i], part = old && nextPart(old); if (!part) return false;
  claim(e, it, -1, () => {
    // Dropping a different gun can shift the packed list during the claim.
    i = e.guns.indexOf(old);
    if (i < 0 || (e.isPlayer && e.weapon !== i)) return -1;
    e.guns[i] = Object.assign(brGun(old.id, old.rar + 1, old.build), { slot: old.slot, mine: old.mine });
    if (e.reloading && e.reloadWeapon === i) e.reloading = false; // you were working on it
    if (e.isPlayer) { dressVM(); refreshVM(); sfx.pick(); toast(part === 'tune' ? 'Now <em></em>' : `${ATTACH[part].name} fitted: <em></em>`, gunTitle(e.guns[i]), false); }
  });
  return true;
}
export const lootName = it => (it.kind === 'kit' ? 'Parts kit' : it.kind === 'frag' ? `${it.qty} Frag${it.qty > 1 ? 's' : ''}` : it.kind === 'gun' ? gunTitle(brGun(it.w, it.r | 0, it.b | 0)) : it.kind === 'ammo' ? `${it.qty} ${AMMO[it.type].name}` : `${it.qty} ${HEALS[it.type].name}${it.qty > 1 ? 's' : ''}`);
// walking over something takes it if there's room: guns into a free slot, ammo and heals up to what you can carry
function autoPickup(e) {
  for (let i = CH.items.length - 1; i >= 0; i--) {
    const it = CH.items[i];
    // what you put down stays down until you've walked away from it once
    if (it.left === e && (Math.abs(it.y - e.pos.y) > 1.6 || Math.hypot(it.x - e.pos.x, it.z - e.pos.z) > 2.4)) it.left = null;
    if (it.left === e || now - it.born < 0.45 || Math.abs(it.y - e.pos.y) > 1.6 || Math.hypot(it.x - e.pos.x, it.z - e.pos.z) > (e.isPlayer ? 1.3 : 2)) continue;
    if (pendingLoot.has(it.id) || now < it.retryAfter) continue;
    if (it.kind === 'kit') {
      if (!e.isPlayer) { const k = kitGun(e); if (k >= 0) fitKit(e, k, it); }
      continue;
    }
    if (it.kind === 'gun') {
      if (!e.isPlayer && botWants(e, it)) claim(e, it, -1, () => {
        if (!botWants(e, it)) return -1;
        giveGun(e, it);
      });
      continue;
    }
    const bag = it.kind === 'ammo' ? e.res : it.kind === 'heal' ? e.heals : e;
    const key = it.kind === 'frag' ? 'frags' : it.type;
    const max = it.kind === 'ammo' ? AMMO[key].max : it.kind === 'heal' ? HEALS[key].max : FRAGS.max;
    const n = Math.min(max - (bag[key] || 0), it.qty);
    if (n <= 0) continue;
    claim(e, it, n, () => {
      const count = Math.min(max - (bag[key] || 0), n);
      bag[key] = (bag[key] || 0) + count;
      if (count && e.isPlayer) { sfx.pick(); toast('+ <em></em>', lootName({ ...it, qty: count }), false); }
      return n - count;
    });
  }
}
const nearTo = (e, x, y, z, reach) => Math.abs(y - e.pos.y) < 1.6 && Math.hypot(x - e.pos.x, z - e.pos.z) < reach;
export function nearChest(e, reach = 2.2) {
  let best = null, bd = Infinity;
  for (const c of CH.list) if (!c.open && !c.falling && nearTo(e, c.x, c.y, c.z, reach)) { const d = Math.hypot(c.x - e.pos.x, c.z - e.pos.z); if (d < bd) { bd = d; best = c; } }
  return best;
}
// the gun or parts kit at your feet
export function nearGun(e) {
  let best = null, bd = Infinity;
  const kitOk = nextPart(e.guns[e.weapon]); // a kit the gun in your hands can't take never hides a gun beside it
  for (const it of CH.items) if ((it.kind === 'gun' || it.kind === 'kit') && nearTo(e, it.x, it.y, it.z, 1.9)) { const d = Math.hypot(it.x - e.pos.x, it.z - e.pos.z) + (it.kind === 'kit' && !kitOk ? 9 : 0); if (d < bd) { bd = d; best = it; } }
  return best;
}
// with every slot full you swap the gun in your hands, so holding the knife picks nothing up
export const knifeFull = p => p.guns.length >= MAX_SLOTS && p.guns[p.weapon].kind === 'melee';
// why the gun in your hands can't take a parts kit
export const kitNo = p => (p.guns[p.weapon].kind === 'melee' ? 'Parts kit: hold the gun you want it on' : 'Parts kit: this gun is already Legendary');
// E: open the chest in front of you, or trade the gun in your hands for the one at your feet
export function useKey(p) {
  if (p.vehicle) return exitVehicle(p);
  const kd = nearKnocked(p); if (kd) return startRevive(p, kd); // a squadmate down: hold E to get them up
  const v = nearVehicle(p); if (v) return enterVehicle(p, v);
  if (!oneLife()) return;
  const c = nearChest(p); if (c) return openChest(c.i, p);
  const it = nearGun(p); if (!it) return;
  if (it.kind === 'kit') { if (!fitKit(p, p.weapon, it)) toast(kitNo(p)); return; }
  if (knifeFull(p)) { toast('Slots full: hold the gun you want to swap'); return; }
  // any three guns, doubles included: a free slot takes it, otherwise it swaps for the gun in your hands
  const old = p.guns[p.weapon], swap = p.guns.length >= MAX_SLOTS;
  claim(p, it, -1, () => {
    const slot = p.weapon;
    if (swap && p.guns[slot] !== old) return -1;
    // Capacity may have changed in transit. Never discard a gun unnecessarily
    // or turn a free-slot pickup into an unrequested trade.
    if (p.guns.length < MAX_SLOTS) { giveGun(p, it); sfx.pick(); return; }
    if (!swap) return -1;
    dropItems(p, [gunItem(old, p.ammo[slot])]);
    giveGun(p, it, slot); sfx.pick();
    toast('Swapped for <em></em>', lootName(it), false);
  });
}
// the gun a bot puts a kit on: its best one that can still take a part, or -1
const kitGun = b => b.guns.reduce((k, g, i) => (nextPart(g) && (k < 0 || g.rar > b.guns[k].rar) ? i : k), -1);
// bots: open a chest when they reach it, go for one (or a gun on the floor) while they're short of guns, and pick up
// the ammo, heals and frags they're low on
function botWants(b, it) {
  if (it.kind === 'gun') return b.guns.length < MAX_SLOTS && !b.guns.some(g => g.id === it.w);
  if (it.kind === 'kit') return kitGun(b) >= 0;
  if (it.kind === 'ammo') return b.guns.some(g => AMMO_OF[g.id] === it.type) && (b.res[it.type] || 0) < AMMO[it.type].max * 0.6;
  if (it.kind === 'frag') return (b.frags || 0) < FRAGS.max;
  return (b.heals[it.type] || 0) < HEALS[it.type].max;
}
function findLoot(b) {
  let best = null, bs = Infinity;
  const inStorm = (x, z) => !storm.on || Math.hypot(x - storm.x, z - storm.z) < storm.r - 3;
  const consider = (o, x, y, z, far) => { const d = Math.hypot(x - b.pos.x, z - b.pos.z) + 12 * Math.abs(y - b.pos.y); if (d < far && d < bs && inStorm(x, z)) { bs = d; best = o; } };
  const short = b.guns.length < MAX_SLOTS;
  for (const c of CH.list) if (!c.open && !c.falling && !(c.claim && c.claim !== b && c.claim.alive)) consider(c, c.x, c.y, c.z, short ? 60 : 25); // leave other bots' claims alone
  for (const it of CH.items) if (botWants(b, it)) consider(it, it.x, it.y, it.z, it.kind === 'gun' ? 60 : 30);
  return best;
}
export function botLoot(b, ai) {
  const c = nearChest(b, 1.8); if (c) openChest(c.i, b);
  const valid = ai.loot && (ai.loot.spin ? CH.byId.get(ai.loot.id) === ai.loot && botWants(b, ai.loot) : !ai.loot.open);
  if (!valid) ai.loot = null;
  // a chest just opened spills its loot: look again soon so the bot picks it up before walking off
  if (!ai.loot || now > ai.lootUntil || (!ai.loot.spin && now > (ai.lootLook || 0))) {
    ai.lootLook = now + 1;
    const was = ai.loot;
    ai.loot = findLoot(b);
    if (ai.loot !== was) ai.lootUntil = now + 15;
    if (ai.loot) { ai.goal = new V3(ai.loot.x, ai.loot.y, ai.loot.z); ai.goalExpire = now + 15; }
  }
  if (ai.loot && ai.goal) ai.goal.set(ai.loot.x, ai.loot.y, ai.loot.z); // don't wander off once close
}
// a bot whose gun is empty with nothing left to load swaps to one that can shoot, or the knife
const canShoot = (e, i) => { const g = e.guns[i]; return g && g.kind !== 'melee' && (e.ammo[i] > 0 || !carries(e) || !AMMO_OF[g.id] || e.res[AMMO_OF[g.id]] > 0); };
export function botArm(b) {
  if (!oneLife() || b.reloading || b.useT || now < b.nextShot) return;
  const cur = b.guns[b.weapon];
  if (cur && cur.kind !== 'melee' && canShoot(b, b.weapon)) return;
  let k = b.guns.findIndex((g, i) => canShoot(b, i));
  if (k < 0) { if (cur && cur.kind === 'melee') return; k = b.guns.findIndex(g => g.kind === 'melee'); }
  if (k >= 0 && k !== b.weapon) switchWeapon(b, k);
}

// ---------- heals ----------
// Using one takes a few seconds standing still: moving, jumping, shooting or switching weapons stops it.
const _hb = new V3(), _hf = new V3();
function pickHeal(e) {
  const b = e.heals.bandage > 0 && e.hp < HEALS.bandage.cap, m = e.heals.medkit > 0 && e.hp < 100;
  return m && (e.hp <= 50 || !b) ? 'medkit' : b ? 'bandage' : null;
}
const movingKeys = () => (TOUCH.stick && (TOUCH.f !== 0 || TOUCH.s !== 0)) || ['fwd', 'back', 'left', 'right', 'jump'].some(bound);
export function startHeal(e, want) {
  if (!oneLife() || e.useT || e.rev || !e.alive || e.drop || e.vehicle || e.knock) return;
  if (e.isPlayer && (movingKeys() || !e.onGround || Math.hypot(e.vel.x, e.vel.z) > 1.5)) { toast('Stand still to heal'); return; }
  if (want) { // the player asked for this one
    const H = HEALS[want];
    if (!(e.heals[want] > 0)) { if (e.isPlayer) toast(`No ${H.name.toLowerCase()}s`); return; }
    if (e.hp >= (H.cap || 100)) { if (e.isPlayer) { if (H.cap) toast('Bandages only heal to <em></em>', String(H.cap), false); else toast('Already at full health'); } return; }
  }
  const type = want || pickHeal(e);
  if (!type) {
    if (e.isPlayer) {
      if (e.heals.bandage + e.heals.medkit === 0) toast('No heals'); else if (e.hp >= 100) toast('Already at full health');
      else toast('Bandages only heal to <em></em>', String(HEALS.bandage.cap), false);
    }
    return;
  }
  e.useT = { type, start: now, end: now + HEALS[type].time, puff: now }; e.reloading = false; e.sprint = false;
  if (e.isPlayer) { sfx.healing(type, HEALS[type].time); healHeard = true; }
}
let healHeard = false; // the sound of your heal is playing
function updateHeal(e) {
  const u = e.useT; if (!u) return;
  if (!e.alive) { e.useT = null; return; }
  if (e.isPlayer && (movingKeys() || !e.onGround)) { e.useT = null; toast('Heal cancelled: you moved'); return; }
  if (!e.isPlayer && now > u.puff + 0.35) { u.puff = now; healPuff(e); } // for others to see; you see your own hands
  if (now < u.end) return;
  const h = HEALS[u.type];
  e.heals[u.type]--; e.hp = Math.max(e.hp, Math.min(h.cap || 100, e.hp + h.hp)); e.useT = null;
  if (e.isPlayer) { sfx.heal(); toast('Used <em></em>', h.name, false); }
}
// reloading in battle royale draws on the ammo you carry (bots too); everywhere else mags are free
export const carries = e => oneLife() && (e.isPlayer || !!e.ai);
function finishReload(e) {
  const i = e.reloadWeapon, w = e.guns[i]; e.reloading = false; if (!w) return;
  let need = w.mag - e.ammo[i];
  const at = AMMO_OF[w.id];
  if (carries(e) && at) { need = Math.max(0, Math.min(need, e.res[at] || 0)); e.res[at] -= need; }
  e.ammo[i] += need;
}

function updateLoot(dt) {
  for (const request of pendingLoot.values()) if (now >= request.retry && net.status === 'ready') {
    // A missing source (or exhausted journal) must not flood the room.
    if (net.lootMatch !== net.m || request.attempts >= 4) {
      pendingLoot.delete(request.msg.id);
      request.it.retryAfter = now + 10;
      continue;
    }
    request.retry = now + 2 ** request.attempts++;
    net.room.control(request.msg);
  }
  if (!CH.list.length && !CH.items.length) return;
  chestLight.emissiveIntensity = 1.4 + 0.7 * Math.sin(now * 3);
  for (const c of CH.list) if (c.open && c.lid.rotation.x < 1.85) c.lid.rotation.x += (1.9 - c.lid.rotation.x) * Math.min(1, dt * 10);
  for (const it of CH.items) {
    const k = clamp((now - it.born) / 0.4, 0, 1);
    if (it.set) continue; // lying where it landed
    it.mesh.position.set(it.fx + (it.x - it.fx) * k, it.y + Math.sin(k * Math.PI) * 0.8, it.fz + (it.z - it.fz) * k); it.spin.rotation.y = it.ph + (1 - k) * 5; it.set = k === 1;
  }
  for (const e of [...ents]) if (e.alive && !e.drop && !e.remote && !e.zombie && (e.isPlayer ? state === 'playing' : e.ai)) autoPickup(e);
}
export function resetBR(map = currentMap) {
  // setMap builds the collision grid and places vehicles on a map change.
  // On a same-map rematch we still need to put every tractor back.
  const changed = map !== currentMap;
  if (changed) setMap(map);
  brPlace = 0;
  newBrSeed();
  resetFlight(); resetLoot(); resetSupply(); resetStorm();
  if (!changed) resetSolids();
  hideSelf();
  // The next drop can have a different uniform, team colour or weapon.
  if (selfMesh) { dropModel(selfMesh); selfMesh = null; }
  MM.at = 0;
}

// ---------- state ----------
// Keep the same progress and loadout through a match, results and replay.
let menuWait, resolveMenu;
function waitForMenu() {
  // Invite links open directly in the lobby, before account startup.
  if (state === 'menu' || state === 'lobby') return null;
  return menuWait ??= new Promise(resolve => { resolveMenu = resolve; });
}
export function setState(s) {
  if (s === 'menu' || s === 'lobby' || s === 'over') {
    for (const e of ents) {
      if (e.remote) stopRemoteReload(e);
      else if (e.rlStop) { e.rlStop(); e.rlStop = null; }
    }
  }
  if (s !== 'playing') {
    for (const e of ents) resetMovement(e);
    wind(0); blimpSound(null);
  }
  state = s;
  if (s === 'menu' || s === 'lobby') clearBodies();
  if ((s === 'menu' || s === 'lobby') && menuWait) {
    resolveMenu();
    menuWait = resolveMenu = null;
  }
  setMusic(s === 'menu' || s === 'lobby' ? 'menu' : null); // the soundtrack is for the menu (and lobby) only: matches are quiet
  frontState(s); // the menu and lobby screens (front.js); anything opened over the pause menu closes
  if (s !== 'playing') clearBanners();
  $('pause').hidden = s !== 'paused';
  $('over').hidden = s !== 'over';
  $('hud').hidden = s === 'menu' || s === 'lobby';
  if (s !== 'playing') { clearPendingInput(); closeDropBar(true); closeInv(false); for (const k in keys) keys[k] = false; $('board').hidden = true; }
  if (s === 'paused') { $('pInviteBtn').hidden = mode !== 'online'; }
  if (s === 'over') { $('waveRecord').hidden = $('wavePay').hidden = true; $('overSolo').hidden = true; $('resultLabel').textContent = 'Match over'; $('overTbl').hidden = false; $('lobbyBtn').hidden = mode !== 'online'; $('overReady').hidden = mode !== 'online'; $('againBtn').textContent = 'Play again'; $('againBtn').classList.remove('ghost'); if (mode === 'online') updateReadyOut(); }
  if (s === 'paused') {
    $('pauseTitle').textContent = 'Paused'; $('resumeBtn').textContent = 'Resume';
    $('pauseMsg').textContent = mode === 'online' ? 'Online match still in progress.' : touchUI() || plWorks === false ? 'Press Resume when you are ready.' : 'Click Resume to grab the mouse again.';
  }
  if (s === 'menu' || s === 'over' || s === 'lobby') { $('death').hidden = true; if (document.pointerLockElement) document.exitPointerLock(); }
  if (s === 'lobby') { $('pause').hidden = true; endSpec(); }
}
// Frost Fest: snow falling in a box that follows the camera; each flake wraps around when it leaves the box
const SNOW_N = 1800, SNOW_R = 28, SNOW_H = 22;
const snowPos = new Float32Array(SNOW_N * 3), snowGeo = new THREE.BufferGeometry();
for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = rand(-SNOW_R, SNOW_R); snowPos[i * 3 + 1] = rand(-SNOW_H / 2, SNOW_H / 2); snowPos[i * 3 + 2] = rand(-SNOW_R, SNOW_R); }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false }));
snow.frustumCulled = false; snow.visible = false; scene.add(snow);
const _snowAt = new V3();
function updateSnow(dt) {
  snow.visible = game === EVENT.game && currentMap === EVENT.map;
  if (!snow.visible) return;
  const c = camera.position, wrap = (v, r) => ((v % (2 * r)) + 3 * r) % (2 * r) - r;
  for (let i = 0; i < SNOW_N; i++) { // world positions kept relative to the box's centre, so moving doesn't drag the snow along
    const k = i * 3;
    snowPos[k] = wrap(snowPos[k] + (Math.sin(now * 0.6 + i) * 0.4 + 0.5) * dt - (c.x - _snowAt.x), SNOW_R);
    snowPos[k + 1] = wrap(snowPos[k + 1] - (1.2 + (i % 7) * 0.12) * dt - (c.y - _snowAt.y), SNOW_H / 2);
    snowPos[k + 2] = wrap(snowPos[k + 2] + Math.cos(now * 0.5 + i) * 0.3 * dt - (c.z - _snowAt.z), SNOW_R);
  }
  _snowAt.copy(c); snow.position.copy(c); snowGeo.attributes.position.needsUpdate = true;
}
// How the world is lit: each realistic map names one of looks.js. A map without one keeps the older look
const hemi = scene.children.find(o => o.isHemisphereLight), pendingSkies = new Set(), SUN_AT = new V3(25, 42, 15);
let sky = null;
export function setLook(name) {
  const L = LOOKS[name]; scene.userData.look = name;
  renderer.toneMapping = L ? THREE.ACESFilmicToneMapping : R128_TONE; renderer.toneMappingExposure = L ? L.exposure : 1.1;
  hemi.intensity = L ? L.hemi : FILL; sun.intensity = L ? L.sun : SUN; sun.color.setHex(L ? L.color : 0xffeed8); sun.shadow.normalBias = L ? 0.03 : 0; sun.shadow.radius = L ? 1.6 : 1;
  if (L) { const [a, e] = L.light; SUN_AT.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(51); } else SUN_AT.set(25, 42, 15);
  scene.environment = null; if (!L) return;
  scene.background = new THREE.Color(L.haze); scene.fog = new THREE.Fog(L.haze, ...L.fog);
  if (sky?.key !== L.sky) {
    if (pendingSkies.has(L.sky)) return;
    pendingSkies.add(L.sky);
    new THREE.TextureLoader().load(`/textures/${L.sky}.v1.webp`, t => {
      pendingSkies.delete(L.sky);
      // A late map response must never evict the current background.
      // Yard and Island share a photograph but have different fog.
      const active = scene.userData.look;
      if (LOOKS[active]?.sky !== L.sky) { t.dispose(); return; }
      sky?.bg.dispose();
      sky?.rt?.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.mapping = THREE.EquirectangularReflectionMapping;
      sky = { key: L.sky, bg: t, rt: null };
      setLook(active);
    }, undefined, () => pendingSkies.delete(L.sky));
    return;
  }
  // Keep the photograph on Low, but only generate the reflection map
  // when the selected quality uses it. Auto can step down mid-match.
  if (Q.maps && !sky.rt) {
    const pm = new THREE.PMREMGenerator(renderer);
    try { sky.rt = pm.fromEquirectangular(sky.bg); }
    finally { pm.dispose(); }
  } else if (!Q.maps && sky.rt) {
    sky.rt.dispose();
    sky.rt = null;
  }
  scene.background = sky.bg;
  scene.environment = sky.rt?.texture ?? null;
  scene.environmentIntensity = L.env;
  scene.backgroundIntensity = 0.92;
  if (!Q.maps) hemi.intensity = L.hemi * 2.3;
  scene.backgroundRotation.y = scene.environmentRotation.y = (L.at - 0.5) * Math.PI * 2 - L.light[0];
}
export function setMap(name) {
  if (name === currentMap) return;
  loadMap(scene, name); setLook(mapLook); resetSolids();
  for (const n of nades) scene.remove(n.m); nades.length = 0;
  clearBodies();
}
// a moment of the map's picture while its shaders and textures get ready
let loadT = 0;
function finishLoading() {
  clearTimeout(loadT);
  loadT = 0;
  $('loading').classList.remove('show');
}
function showLoading() {
  const L = $('loading'), g = GAMES[settings.game] ? settings.game : 'ffa', m = g === EVENT.game ? EVENT.map : mapFor(g, settings.map); if (settings.mode === 'online') return;
  L.querySelector('.ph').style.backgroundImage = `url(/ui/map-${m}.v1.webp)`; L.querySelector('b').textContent = MAPS[m]; L.querySelector('i').textContent = GAMES[g];
  L.classList.add('show'); clearTimeout(loadT); loadT = setTimeout(finishLoading, 650);
}
// fromLink: joined by opening an invite link. Browsers only grab the mouse after a click,
// so we join the room right away and wait on one "Play" click.
export function startGame(fromLink = false) {
  settings.name = cleanName($('nameIn').value) || 'Soldier';
  settings.room = cleanRoom(settings.room);
  saveSettings();
  leaveRoom(); showLoading();
  mode = settings.mode;
  game = GAMES[settings.game] && (settings.game !== EVENT.game || eventOn()) ? settings.game : 'ffa';
  if (mode === 'online' && game === 'aim') game = 'ffa'; // the room's game replaces this once connected
  resetZombies(); stopAim(); fx.flash = 0; resetOrder();
  player.name = settings.name;
  player.color = mode === 'online' ? myHat : PLAYER_COLOR;
  resetRun();
  net.m = 1; net.ev = [];
  for (const n of nades) scene.remove(n.m); nades.length = 0;
  clearBodies();
  $('feed').innerHTML = '';
  resetBR(game === EVENT.game ? EVENT.map : mapFor(game, settings.map)); // online, the room's map replaces this once connected
  resetTeamScore(); resetCod(); resetEffects();
  player.team = teamsOn() || (game === 'br' && mode !== 'online' && (settings.sq | 0) > 1) ? 0 : undefined; // online, the server seats you once connected
  endSpec();
  if (mode === 'online' || !versus()) setupBots(0, settings.diff);
  else if (teamsOn()) { const ts = clamp(settings.ts | 0, 1, 6); setupBots(ts * 2 - 1, settings.diff, [...Array(ts - 1).fill(0), ...Array(ts).fill(1)]); } // you plus ts - 1 bots, against ts bots
  else if (squadsOn()) { const sq = cfg().sq, n = squadBotCount([player], cfg()); setupBots(n, settings.diff, botSquads([player], sq, n, cfg().fill !== 0)); } // your squad first, then bot squads
  else { const c = cfg(); setupBots(c.bots, c.diff); } // (Frost Fest: always 7 hard bots)
  player.kills = player.deaths = 0; player.nadeReady = 0;
  respawn(player); dressVM(); refreshVM();
  if (game === 'aim') startAim();
  if (mode !== 'online') newRun(); // Online runs start at beginMatch, after the lobby.
  scoresChanged(); updateScoreTop();
  $('death').hidden = true; shake = 0; fx.dmg = 0;
  initAudio();
  if (mode === 'online') { net.ready = false; enterLobby(); } // in the lobby nobody is ready until they say so
  else if (fromLink) {
    setState('paused');
    $('pauseTitle').textContent = `Room ${settings.room}`; $('resumeBtn').textContent = 'Play';
    $('pauseMsg').textContent = `You're joining as ${settings.name}.`;
    $('resumeBtn').focus();
  } else {
    setState('playing');
    if (plWorks !== false) requestLock();
  }
  updateNetStatus();
  if (mode === 'online') {
    startOnline(settings.room);
    // keep the address bar pointing at this room, so it can be copied and shared as-is
    try { history.replaceState(null, '', inviteLink(settings.room)); } catch (e) {}
  }
}
export function playAgain() {
  if (mode !== 'online') return startGame();
  const hi = Math.max(net.m, ...[...net.remotes.values()].map(r => r.m));
  beginMatch(hi > net.m ? hi : net.m + 1, true); // everyone who presses Play again lands on the same match number
}
// online: start match m (everyone in the lobby was ready). mine: I clicked, so I can grab the mouse. Started by the
// leader's game, nobody has to click Play: you're in at once and can move with the keys; the mouse is grabbed if the
// browser allows it yet (a recent click or key press), otherwise on your first click or key press
export function beginMatch(m, mine) {
  // The ring travels with the current match number. Never relabel old
  // events as new-round hits or kills. Sequence numbers stay monotonic.
  net.ev = [];
  resetOrder(); // a respawn keeps slot changes, a new round starts with the saved loadout
  clearBodies();
  setMatch(m); net.partyHold = false; net.ready = false; net.goAt = 0; // ready was for this match: nobody is ready for the one after it yet
  player.kills = player.deaths = 0; player.nadeReady = 0; resetRun(); resetZombies(); fx.flash = 0; newRun();
  resetTeamScore(); resetBR(); resetCod(); resetEffects();
  if (oneLife() && net.lootMatch === m) receiveLoot(net.lootReplay);
  net.lootReplay = [];
  for (const e of ents) if (e.ai) { e.kills = e.deaths = 0; respawn(e); }
  respawn(player); refreshVM(); endSpec();
  scoresChanged(); updateScoreTop(); $('death').hidden = true;
  net.rosterAt = 0; // the host seats this match's bots right away (they board the blimp with everyone)
  if (oneLife() && net.host === net.myPeer) { net.unlockDue = false; sendLock(true); } // the leader locks the room for the match
  setState('playing'); updateNetStatus(); netSend(true);
  if (plWorks === false) return;
  if (mine) { requestLock(); return; }
  softLock();
  setTimeout(() => { if (!document.pointerLockElement && state === 'playing' && !touchUI()) toast('Match on! Click to aim'); }, 500);
}
export function endGame(winner) {
  if (state === 'over') return;
  setState('over'); sendLock(false);
  const won = !winner.draw && (winner.isPlayer || (alliesOn() && winner.team === player.team));
  if (oneLife() && Number.isInteger(winner.place)) brPlace = winner.place;
  if (oneLife() && !winner.draw && (won || brPlace)) {
    $('resultLabel').textContent = (squadsOn() ? 'Squad place #' : 'Place #') + (won ? 1 : brPlace);
  }
  $('overTitle').textContent = winner.draw ? 'Draw' : winner.isPlayer ? 'You win!' : won ? (squadsOn() ? 'Your squad wins!' : 'Your team wins!') : `${winner.name} wins`;
  endSpec();
  if (won) sfx.kill();
  gainXP(P.XP.match + (won ? P.XP.win : 0), { match: true, win: won, event: game === EVENT.game && won ? EVENT.look : null }); // the event's uniform takes a win
  showOverXp();
  buildTable($('overTbl')); // include the match bonus in the displayed level
  $('overDetails').scrollTop = 0;
}
export function showOverXp() {
  const lv = P.level(prog);
  $('overGain').textContent = `+${run.xp} XP`;
  $('overLv').textContent = lv > run.startLv ? `Level ${run.startLv} \u2192 ${lv}` : `Level ${lv}`;
  fillLevelBar('overBar');
  showRewards();
}
export function toMenu() {
  leaveRoom(); mode = 'bots'; game = 'ffa'; stopAim(); fx.flash = 0; updateNetStatus();
  setState('menu');
  player.alive = false; player.respawnAt = Infinity;
  resetBR(menuMap()); setupBots(5, 'normal');
}


initMenu(); // the menu, lobby, settings and controls wiring (menu.js)

const localDebug = location.hostname === 'localhost';
// F4: the hit spheres hitscan() really tests (head, body, legs, scaled by crouch/slide the same way), drawn as
// wireframes on every soldier, so a new soldier model can be checked against them
const hitDbg = { on: false, map: new Map() }, hitDbgG = new THREE.SphereGeometry(1, 12, 8);
const hitDbgM = { head: new THREE.MeshBasicMaterial({ color: 0xff3b3b, wireframe: true, depthTest: false }), body: new THREE.MeshBasicMaterial({ color: 0x3bff6a, wireframe: true, depthTest: false }), legs: new THREE.MeshBasicMaterial({ color: 0x3ba8ff, wireframe: true, depthTest: false }) };
function setHitDebug(on) {
  hitDbg.on = on;
  if (!on) { for (const g of hitDbg.map.values()) scene.remove(g); hitDbg.map.clear(); }
}
if (localDebug) addEventListener('keydown', e => { if (e.code === 'F4' && !e.repeat) { e.preventDefault(); setHitDebug(!hitDbg.on); } });
function updateHitDebug() {
  if (!hitDbg.on) return;
  for (const [e, g] of hitDbg.map) if (!ents.includes(e)) { scene.remove(g); hitDbg.map.delete(e); }
  for (const e of ents) {
    let g = hitDbg.map.get(e);
    if (!g) {
      g = new THREE.Group();
      for (const [, r, z] of HITS) { const m = new THREE.Mesh(hitDbgG, hitDbgM[z]); m.scale.setScalar(r); m.renderOrder = 20; g.add(m); }
      scene.add(g); hitDbg.map.set(e, g);
    }
    g.visible = e.alive && !e.drop && (e !== player || !!spec.who || state !== 'playing'); // your own only when you can see yourself
    if (!g.visible) continue;
    const k = poseK(e);
    HITS.forEach(([y], i) => g.children[i].position.set(e.pos.x, e.pos.y + y * k, e.pos.z));
  }
}
// F3: a readout of where you are and what the camera is inside, so a screenshot of a glitch says where it happened
let debugOn = false, debugAt = 0;
addEventListener('keydown', e => { if (e.code === 'F3' && !e.repeat) { e.preventDefault(); debugOn = !debugOn; $('dbg').hidden = !debugOn; } });
function updateDebug() {
  if (!debugOn || performance.now() < debugAt) return; debugAt = performance.now() + 150;
  const p = player, c = camera.position, f = v => v.toFixed(2);
  const inCam = boxes.filter(b => c.x > b.min.x && c.x < b.max.x && c.y > b.min.y && c.y < b.max.y && c.z > b.min.z && c.z < b.max.z).length;
  $('dbg').textContent = `${currentMap} ${state}${p.alive ? '' : ' dead'}${spec.who ? ' spectating ' + spec.who.name : ''}\n` +
    `you  ${f(p.pos.x)} ${f(p.pos.y)} ${f(p.pos.z)}${p.onGround ? ' ground' : ' air'}\n` +
    `cam  ${f(c.x)} ${f(c.y)} ${f(c.z)}  yaw ${f(p.yaw)} pitch ${f(p.pitch)}\n` +
    `cam inside ${inCam} box${inCam === 1 ? '' : 'es'}`;
}
// ---------- main loop ----------
let last = performance.now();
function frame(t) {
  requestAnimationFrame(frame);
  tick(t);
}
// the menu keeps the map you'd play loaded and drawn once out of sight, so a match starts without a hitch
const menuMap = () => (settings.game === EVENT.game ? EVENT.map : mapFor(settings.game, settings.map));
let warm = 3, mapSince = 0;
// One program per idle slot, after the existing map warm-up. Starting a
// match never waits for this queue. A fast join uses normal lazy loading.
let impactsQueued = false, preparedTone = null;
function queueImpacts() {
  if (impactsQueued || document.hidden || preparedTone === renderer.toneMapping) return;
  impactsQueued = true;
  const tone = renderer.toneMapping;
  const jobs = [
    () => prepareFlash(renderer, vmCam, vmScene),
    () => renderer.compile(chips, camera, scene),
    ...impactPreparations(renderer, camera, scene)
  ];
  function schedule() {
    if (window.requestIdleCallback) window.requestIdleCallback(prepare, { timeout: 500 });
    else setTimeout(prepare, 200);
  }
  function prepare() {
    if (state !== 'menu' || warm || document.hidden || renderer.toneMapping !== tone) {
      impactsQueued = false;
      return;
    }
    jobs.shift()();
    if (jobs.length) return schedule();
    preparedTone = tone;
    impactsQueued = false;
  }
  schedule();
}
function menuWarm(t) {
  const m = menuMap(); if (m === currentMap) mapSince = 0; else if (!mapSince) mapSince = t; else if (t - mapSince > 600) { setMap(m); setupBots(5, 'normal'); warm = 3; mapSince = 0; }
  if (warm > 0) { warm--; menuCamera(0); renderer.render(scene, camera); renderer.clear(); }
  else queueImpacts();
}
// All victims of one offline storm pulse count before deciding the result.
let resolvingStorm = false, stormElimination = false;
function tickStorm(dt) {
  resolvingStorm = mode !== 'online' && state === 'playing' && oneLife();
  updateStorm(dt);
  resolvingStorm = false;
  if (stormElimination) {
    stormElimination = false;
    const winner = winnerNow();
    if (winner) endGame(winner);
  }
}
export function tick(t, draw = true) {
  if (!sizeObserver || viewRatio !== Math.min(devicePixelRatio || 1, Q.px)) resize();
  if (state === 'playing' && t > last && watchFrames((t - last) / 1000)) applyQuality(true);
  const dt = clamp((t - last) / 1000, 0, 0.05); last = Math.max(last, t); // dt is never negative (the test hook's step() runs ahead of the real clock)
  // online the world keeps going while you're paused (others are still playing); offline it waits for you
  const active = state === 'playing' || (state === 'menu' && camHold) || (state === 'paused' && mode === 'online');
  if (active) {
    now += dt;
    if (state === 'playing') updatePlayer(dt);
  }
  // Choose pose cadence and mesh detail with this frame’s turn and zoom.
  const baseFov = state === 'menu' ? 75 : settings.fov;
  const targetFov = state !== 'playing' || !player.alive ? baseFov : zoomed ? curW().fov * settings.fov / 75 : baseFov + (player.sprint ? 6 : 0) + 6 * player.slideK + (player.drop?.stage === 'fall' ? 4 + 12 * (player.drop.dive || 0) : 0);
  if (Math.abs(camera.fov - targetFov) > 0.1) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14 * (zoomed ? curW().adsK || 1 : 1)); camera.updateProjectionMatrix(); }

  updateView();
  if (active) {
    for (const e of ents) {
      if (!e.isPlayer && !e.remote && !e.zombie) updateBot(e, dt);
      if (e.reloading && now >= e.reloadEnd) finishReload(e);
      if (e.rlStop && !e.reloading) { if (now < e.reloadEnd - 0.05) e.rlStop(); e.rlStop = null; } // cut short: so is its sound
      if (e.useT && !e.remote) updateHeal(e);
      if (healHeard && e === player && !e.useT) { healHeard = false; sfx.healing(null); } // done, or broken off
      if (!e.remote && (e.knock || e.rev)) { updateKnock(e, dt); updateRevive(e); }
    }
    if (mode === 'online') { updateRemotes(dt); updateRoster(); }
    updateZombies(dt); updateAim(); tickStorm(dt); updateCod(dt); updateFlight(); updateSupply(dt); updateLoot(dt); updateVehicles(dt);
    updateNades(dt); updateParts(dt);
    updateEffects(dt, now, camera);
    for (let i = piles.length - 1; i >= 0; i--) { const age = now - piles[i].born; if (age > 14) { piles[i].g.scale.setScalar(Math.max(0.01, 1 - (age - 14))); if (age > 15) { clearPile(piles[i]); piles.splice(i, 1); continue; } } updateFallen(piles[i], dt); }
    shake = Math.max(0, shake - dt * 1.5);
  }
  if (mode === 'online') readyOutFrame(); // also on the match-over card, where the world stands still
  // view model
  const healing = state !== 'menu' && player.alive && !player.drop && !!player.useT;
  const scoped = zoomed && curW().scope && camera.fov < 40;
  const showVM = state !== 'menu' && state !== 'lobby' && player.alive && !player.drop && !player.vehicle && !player.knock && (healing || !scoped); // a 3x scope on another gun stays in view: only the sniper has the full-screen one
  advanceVM(dt); // keep equip and recoil moving behind the scope
  if (!showVM && scoped && player.alive) advanceAim(dt, true, curW().adsK, false);
  if (showVM && healing) poseHeal(player.useT, now, dt);
  else if (showVM) poseVM({ dt, now, height: viewHeight, id: curW().id, speed: Math.hypot(player.vel.x, player.vel.z) / 7.4, aiming: zoomed, adsK: curW().adsK, sprint: player.sprint, shot: now - vm.shotAt, reloadRounds: player.reloadRounds, ammo: player.ammo[player.weapon],
    reload: player.reloading ? clamp((now - player.reloadStart) / Math.max(0.01, player.reloadEnd - player.reloadStart), 0.001, 1) : 0 });
  if (state !== 'menu' && state !== 'lobby') { updateHUD(dt, viewHeight); updateCodHud(); }
  updateSnow(dt);
  updatePings(viewWidth, viewHeight);
  if (state === 'lobby') updateLobby();
  updateInv(); updateTouch(); updateDebug(); updateHitDebug();
  if (mode === 'online') netSend(false);
  listen(camera);

  if (!draw) return; // Local test steps only present their final frame.
  // big maps: the sun's shadow box follows the camera (snapped, so shadows don't shimmer)
  if (LIMIT > 40) { const sx = Math.round(camera.position.x / 4) * 4, sz = Math.round(camera.position.z / 4) * 4; sun.position.copy(SUN_AT); sun.position.x += sx; sun.position.z += sz; sun.target.position.set(sx, 0, sz); }
  else { sun.position.copy(SUN_AT); sun.target.position.set(0, 0, 0); }
  if (Q.every > 1 && frameNo++ % Q.every === 0) renderer.shadowMap.needsUpdate = true;
  renderer.info.reset(); renderer.clear();
  if (state === 'menu' && !camHold) menuWarm(t);
  if (frontUp() && !camHold) drawFront(renderer, dt); // the menus have their own 3D scene (stage.js)
  else { packParts(); renderer.render(scene, camera); }
  if (showVM) { renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  // Fade over the submitted world and hands. Keep the timeout as a ceiling
  // if a tab stops drawing. Airborne starts have no view model.
  if (loadT && state === 'playing') finishLoading();
}

if (localDebug) window.__spud = { quality: () => Q, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length }), step: n => { for (let i = 0; i < n; i++) tick(last + 50, i === n - 1); }, VEH, keys, player, net, ents, prog, Z, AIM, settings, tryFire, teamScore, storm,
  CH, FLIGHT, useKey, loadModel, MODELS, setHitDebug, HITS, startHeal, get LIMIT() { return LIMIT; },
  applyRemote: (id, s, seat) => applyRemote(id, s, seat), renderLobbyUI: () => renderLobbyUI(), enterLobby: () => enterLobby(),
  camAt: (x, y, z, tx, ty, tz) => { camHold = true; camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); }, boxes, STAIRS, PADS, SPAWNS, startGame, toMenu: () => toMenu(), get game() { return game; }, get state() { return state; }, get now() { return now; },
  hitC, eyePos, WEAPONS, kill: (t, by = player) => kill(t, by, "Pistol", false), damage: (t, n, by) => damage(t, n, by, "SMG", false), actionOf, nearKnocked, squadmates: () => squadmates(), winnerNow: () => winnerNow(),
  boom: (t, n) => damage(t, n, null, 'Frag', false), throws: e => { e.frags = 1; e.nadeReady = 0; throwNade(e); return nades.at(-1)?.type; },
  newBrSeed, chestLoot, addItem, decItems, encItems, dropGun, currentSpread, startReload, openChest };
applyQuality();
dressVM(); updateProfile();
setMap(menuMap());
setupBots(5, 'normal');
setState('menu');
applyInvite();
// accounts are off unless the server is configured; then the menu grows a sign-in panel
initAccount(prog, { waitForMenu, onProgress: loadoutChanged, changed: profileChanged, name: () => cleanName($('nameIn').value) || settings.name });
requestAnimationFrame(frame);
