// The player: input (mouse, keys, pointer lock, the one-shot actions) and each frame's movement and camera.
// Shooting itself, damage and kills are shared with bots and other players, so they're in game.js.
import { initAudio, sfx, toggleMute } from './audio.js';
import { endScrape, resetMovement, stride } from './strides.js';
import { underfoot } from './footing.js';
import { EYE, JUMP, KNOCK, MOVE } from './config.js';
import { showScores, MM, toast, toggleBigMap } from './hud.js';
import { rebinding } from './front.js';
import { outOfMatch, toggleReadyOut } from './menu.js';
import { brAlive, dropPress, updateDrop } from './modes/br.js';
import { moveMapCursor, pingAim, pingMap } from './ping.js';
import { $, clamp, rand, V3 } from './util.js';
import { driveVehicle } from './vehicles.js';
import { initTouch, resetTouch, TOUCH, touchUI } from './touch.js';
import { KS, perk, streaksOn, useStreak } from './modes/cod.js';
import {
  _o, actionFor, binds, bound, camera, cancelInvDrag, canStand, canvas, closeDropBar, closeInv, deathPos, dropBar, dropCamera, dropGun, dropNth, endSlide, game, grip, hideSelf, invOpen, openDropBar, scrollDrop,
  killer, mode, moveEntity, moveSlot, nextSpec, now, oneLife, openInv, playAgain, player, poseK, rayWorld, reduceMotion, refreshVM, respawn, setState,
  settings, shake, slotIdx, slotOrder, spec, spectate, startHeal, startReload, state, switchWeapon, throwNade, tryFire, useKey, vm
} from './game.js';

// ---------- input ----------
export const keys = {};
export let locked = false, plWorks = null, fireLatch = false, triggerUsed = false, zoomed = false, crouchTap = false;
// out of the scope (and, trigger: let go of the trigger too), from outside this file
export function releaseAim(trigger) { zoomed = false; if (trigger) fireLatch = false; }
// Discard taps waiting for a simulation tick without releasing held movement.
export function clearPendingInput() { crouchTap = false; releaseAim(true); letGo('shoot', 'scope', 'use'); }
export function requestLock() {
  // some views neither grant nor refuse the lock; fall back to drag-to-aim if nothing happens
  setTimeout(() => { if (!locked && plWorks === null) plWorks = false; }, 1200);
  try {
    const r = canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => { if (plWorks !== true) plWorks = false; else $('pauseMsg').textContent = 'Click Resume again to grab the mouse.'; });
  } catch (e) { plWorks = false; }
}
// try to grab the mouse without a click (the match started by itself once everyone was ready). It only works while
// the browser still counts a recent click or key press; if it says no, that's not a sign pointer lock is broken,
// so plWorks stays as it was and the next click or key press grabs it
let quietLock = false;
export function softLock() {
  if (locked || plWorks === false || state !== 'playing') return;
  quietLock = true; setTimeout(() => { quietLock = false; }, 400);
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
}
// the inventory frees the mouse and takes it back. Both take the browser a moment, so opening and closing quickly could cross
// over: `freeing` says the mouse coming loose is ours, not you pressing Esc to pause
let freeing = false;
let lockedAt = -1e9; // when the mouse was last caught
export function letGo(...acts) { for (const a of acts) keys[binds[a]] = false; }
export function freeMouse() { if (document.pointerLockElement) { freeing = true; document.exitPointerLock(); } }
export function takeMouse(tries = 8) {
  if (freeing || locked || plWorks === false || state !== 'playing' || !player.alive) return; // still coming loose: pointerlockchange asks again
  softLock(); // the browser may say no for a second or so: keep asking, you can move meanwhile
  if (tries) setTimeout(() => { if (!invOpen) takeMouse(tries - 1); }, 200);
}
// back from the dead in a bot game: take the mouse again (or ask for a click if the browser says no)
export function relockAfterDeath() {
  if (locked || plWorks === false || state !== 'playing') return;
  requestLock();
  setTimeout(() => { if (!locked && state === 'playing' && player.alive) toast('Click to keep playing'); }, 400);
}
function openMap() {
  if (!oneLife() || invOpen || state !== 'playing' || (!player.alive && !spec.who)) return;
  resetTouch();
  clearPendingInput();
  closeDropBar(true);
  showScores(false);
  toggleBigMap();
}
// a pressed control: movement is read from `keys` each frame; one-shot actions fire here
function pressCode(code) {
  const a = actionFor(code);
  // Keyboard steering stays available while planning a route. Combat taps
  // and deployment presses must never leak into the next control state.
  if (MM.big && !['map', 'ping', 'fwd', 'back', 'left', 'right', 'sprint'].includes(a)) return;
  if (player.drop && a === 'jump') return dropPress(player);
  if ((player.drop || !player.alive || player.knock) && (a === 'shoot' || a === 'scope' || a === 'use')) return;
  keys[code] = true;
  if (dropBar.on && /^Digit[1-7]$/.test(code)) { dropNth(+code[5] - 1); return; }
  if (a === 'shoot') { fireLatch = true; triggerUsed = false; }
  if (a === 'scores') return showScores(true);
  if (a === 'map') return openMap(); // these two work dead too, while you spectate
  if (a === 'ping') { if (MM.big) pingMap(); else pingAim(); return; }
  if (!player.alive || !a) return;
  if (player.drop || player.knock) return; // down: crawling is all you can do
  if (a === 'w1') switchWeapon(player, slotIdx(player, 0));
  else if (a === 'w2') switchWeapon(player, slotIdx(player, 1));
  else if (a === 'w3') switchWeapon(player, slotIdx(player, 2));
  else if (a === 'w4') switchWeapon(player, slotIdx(player, 3));
  else if (a === 'use') useKey(player);
  else if (a === 'dropGun') dropGun(player, player.weapon);
  else if (a === 'dropItem') openDropBar();
  else if (a === 'bandage' || a === 'medkit') startHeal(player, a);
  else if (a === 'inv') openInv();
  else if (a === 'swap') switchWeapon(player, player.prevWeapon);
  else if (a === 'slotL') moveSlot(player, -1);
  else if (a === 'slotR') moveSlot(player, 1);
  else if (a === 'reload') startReload(player);
  else if (a === 'nade') throwNade(player);
  else if (a === 'streak') useStreak();
  else if (a === 'crouch') crouchTap = true;
}

// ---------- player update ----------
let airT = 0, wasGround = true; // footsteps
export function updatePlayer(dt) {
  const p = player;
  if (!p.alive || p.drop || p.vehicle || p.knock) {
    resetMovement(p);
    airT = 0; wasGround = true;
  }
  // cut short (a jump, standing up, death, a jump pad) or gone off an edge: the ground stops scraping
  if (p.scrape && (p.slide <= 0 || airT > 0.12)) endScrape(p);
  if (!p.alive) {
    const left = Math.ceil(p.respawnAt - now);
    $('deathCount').textContent = game === 'zombies' ? 'Back next wave' : oneLife() ? `Out \u00b7 ${brAlive().length} left` : 'Back in ' + Math.max(1, left);
    if (oneLife() && now > p.diedAt + 2.5 && spectate(dt)) return; // a moment on your killer, then your squad
    if (!$('killcamTag').hidden && killer && killer.alive && now > p.diedAt + 0.6) { // killcam: over the shoulder of whoever got you
      // behind and above their right shoulder, facing where you fell; pulled in if a wall is in the way
      const sy = Math.sin(killer.yaw), cy = Math.cos(killer.yaw), head = new V3(killer.pos.x, killer.pos.y + 1.9, killer.pos.z);
      const want = new V3(sy * 3.8 + cy * 1.1, 1.0, cy * 3.8 - sy * 1.1), len = want.length(); want.divideScalar(len);
      const room = Math.max(0.8, Math.min(len, rayWorld(head, want, len + 0.5) - 0.35));
      _o.copy(head).addScaledVector(want, room);
      camera.position.lerp(_o, 1 - Math.pow(0.02, dt));
      camera.lookAt(deathPos.x, deathPos.y - 0.6, deathPos.z);
    } else {
      camera.position.lerp(_o.copy(deathPos).add(new V3(0, 3, 0)), 1 - Math.pow(0.1, dt));
      if (killer && killer.alive) camera.lookAt(killer.pos.x, killer.pos.y + 1, killer.pos.z);
    }
    if (now >= p.respawnAt) { respawn(p); $('death').hidden = true; $('killcamTag').hidden = true; refreshVM(); relockAfterDeath(); }
    return;
  }
  const turn = 2.4 * dt;
  if (keys.ArrowLeft) p.yaw += turn; if (keys.ArrowRight) p.yaw -= turn;
  if (keys.ArrowUp) p.pitch = clamp(p.pitch + turn, -1.45, 1.45); if (keys.ArrowDown) p.pitch = clamp(p.pitch - turn, -1.45, 1.45);
  let f = (bound('fwd') ? 1 : 0) - (bound('back') ? 1 : 0), s = (bound('right') ? 1 : 0) - (bound('left') ? 1 : 0);
  if (TOUCH.stick) { f = TOUCH.f; s = TOUCH.s; } // the touch thumbstick
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  const wish = new V3(-sy * f + cy * s, 0, -cy * f - sy * s);
  if (wish.lengthSq() > 0) wish.normalize();
  if (p.drop) { zoomed = false; fireLatch = false; updateDrop(p, dt, wish); dropCamera(p, dt); return; }
  hideSelf();
  if (p.vehicle) { // at the wheel: drive, look round, nothing else
    zoomed = false; fireLatch = false; crouchTap = false;
    driveVehicle(p, dt, f, s);
    camera.position.set(p.pos.x, p.pos.y + EYE * poseK(p), p.pos.z);
    camera.rotation.set(p.pitch, p.yaw, 0);
    if (shake > 0 && !reduceMotion) camera.position.add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake * 0.3));
    return;
  }
  if (p.knock) return crawl(p, dt, wish);
  const w = p.guns[p.weapon], firing = bound('shoot') || fireLatch;
  zoomed = bound('scope') && !p.reloading && w.kind !== 'melee';

  if (firing && p.sprint) { p.nextShot = Math.max(p.nextShot, now + 0.1); p.sprintBlock = now + 0.35; }
  // crouch toggles; crouch while sprinting slides. Crouch again or jump mid-slide to cancel it:
  // you stand straight back up into a sprint and keep the slide's speed.
  if (crouchTap) {
    if (p.slide > 0) endSlide(p, false);
    else if (p.sprint && p.onGround && now >= p.slideReady) {
      p.slide = MOVE.slideTime; p.sprint = false; p.crouchOn = false;
      const hv = new V3(p.vel.x, 0, p.vel.z);
      p.slideDir.copy(hv.lengthSq() > 0.01 ? hv.normalize() : wish);
      const v0 = Math.max(MOVE.slide, Math.hypot(p.vel.x, p.vel.z));
      p.vel.x = p.slideDir.x * v0; p.vel.z = p.slideDir.z * v0;
      p.scrape = sfx.slide(underfoot(p.pos));
    } else p.crouchOn = !p.crouchOn;
    crouchTap = false;
  }
  // sprint: hold while moving forward. Firing drops out of sprint, with a short delay before the first shot.
  p.sprint = (bound('sprint') || (TOUCH.stick && TOUCH.sprint)) && f > 0 && !zoomed && !firing && p.slide <= 0 && now >= p.sprintBlock;
  if (p.sprint && p.crouchOn && canStand(p)) p.crouchOn = false;

  if (p.slide > 0) {
    p.slide -= dt;
    if (bound('jump') && p.onGround) { endSlide(p, false); p.vel.y = JUMP; p.onGround = false; }
    else if (p.slide <= 0) { endSlide(p, true); p.scrape = null; } // ran its course: let the sound finish
  }
  let target = p.slide > 0 || p.crouchOn ? 1 : 0;
  if (!target && p.crouch > 0.01 && !canStand(p)) target = 1; // no room to stand up
  p.crouch += (target - p.crouch) * Math.min(1, dt * 12);
  p.slideK += ((p.slide > 0 ? 1 : 0) - p.slideK) * Math.min(1, dt * 14);

  if (p.slide > 0) {
    // ride the slide's momentum, fading to crouch speed, with a little steering
    const v = MOVE.crouch + (MOVE.slide - MOVE.crouch) * (p.slide / MOVE.slideTime);
    if (wish.lengthSq() > 0) p.slideDir.lerp(wish, Math.min(1, dt * 1.5)).normalize();
    const k = Math.min(1, (p.onGround ? 6 * grip(p) : 1) * dt);
    p.vel.x += (p.slideDir.x * v - p.vel.x) * k; p.vel.z += (p.slideDir.z * v - p.vel.z) * k;
  } else if (p.launched) {
    p.vel.x += wish.x * 3 * dt; p.vel.z += wish.z * 3 * dt; // flying off a jump pad: nudge, don't brake
  } else {
    let speed = (zoomed ? MOVE.ads * (w.adsMove || 1) : p.sprint ? MOVE.sprint * (perk(p, 'legs') ? 1.1 : 1) : MOVE.walk) * (w.speed || 1) * (now < p.stunUntil ? 0.5 : 1);
    if (target) speed = Math.min(speed, MOVE.crouch); // by intent, so standing back up isn't slowed
    const k = Math.min(1, (p.onGround ? 12 * grip(p) : 3) * dt);
    p.vel.x += (wish.x * speed - p.vel.x) * k; p.vel.z += (wish.z * speed - p.vel.z) * k;
  }
  if (bound('jump') && p.onGround) { if (p.crouchOn && canStand(p)) p.crouchOn = false; p.vel.y = JUMP; p.onGround = false; }
  moveEntity(p, dt);
  if (firing && (w.auto || !triggerUsed) && tryFire(p)) triggerUsed = true;
  fireLatch = false; // a tap shorter than one frame still fires
  if (!oneLife() && now - p.lastHurt > 5 && p.hp < 100) p.hp = Math.min(100, p.hp + 12 * dt);

  const sp = Math.hypot(p.vel.x, p.vel.z);
  if (p.onGround) vm.bob += dt * sp * 1.6;
  // your footsteps: one per stride, quieter crouched, none while sliding; a thud when you land
  if (p.onGround && !wasGround && airT > 0.35) sfx.land(Math.min(1, airT), underfoot(p.pos));
  airT = p.onGround ? 0 : airT + dt; wasGround = p.onGround;
  const step = stride(p, sp, dt);
  if (step) sfx.step(p.crouch > 0.5 ? 0.3 : step === 2 ? 0.85 : 0.6, underfoot(p.pos), step === 2);
  const bobY = reduceMotion ? 0 : Math.sin(vm.bob * 2) * 0.04 * Math.min(1, sp / 6) * (zoomed ? 0 : 1 - vm.ads);
  camera.position.set(p.pos.x, p.pos.y + EYE * poseK(p) + bobY, p.pos.z);
  camera.rotation.set(p.pitch, p.yaw, reduceMotion ? 0 : p.slideK * 0.07);
  if (shake > 0 && !reduceMotion) camera.position.add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake * 0.3));
}

// knocked down: crawl, look round, nothing else
function crawl(p, dt, wish) {
  zoomed = false; fireLatch = false; crouchTap = false; p.sprint = false; p.slide = 0; p.slideK = 0; p.crouch = 1;
  const k = Math.min(1, (p.onGround ? 10 : 3) * dt);
  p.vel.x += (wish.x * KNOCK.speed - p.vel.x) * k; p.vel.z += (wish.z * KNOCK.speed - p.vel.z) * k;
  moveEntity(p, dt);
  camera.position.set(p.pos.x, p.pos.y + EYE * poseK(p), p.pos.z);
  camera.rotation.set(p.pitch, p.yaw, reduceMotion ? 0 : 0.1);
  if (shake > 0 && !reduceMotion) camera.position.add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake * 0.3));
}

// aiming by touch: drag on the right side of the screen (or on Fire / Aim)
function touchLook(dx, dy) {
  if (state !== 'playing' || !player.alive) return;
  const s = settings.sens * 0.0055 * (zoomed ? camera.fov / settings.fov * settings.adsSens : 1) * (now < player.stunUntil ? 0.4 : 1);
  player.yaw -= dx * s; player.pitch = clamp(player.pitch - dy * s, -1.45, 1.45);
  vm.swayX = clamp(vm.swayX - dx * 0.0008, -0.04, 0.04); vm.swayY = clamp(vm.swayY + dy * 0.0008, -0.04, 0.04);
}
// the input listeners: game.js calls this once its own state is set up
export function initInput() {
  // touch screens: no pointer lock there, the on-screen controls do the aiming
  if (touchUI()) plWorks = false;
  initTouch({
    press: a => { initAudio(); if (state === 'playing') pressCode(binds[a]); },
    off: () => { if (plWorks === false) plWorks = null; }, // a keyboard or mouse turned up: let pointer lock try again
    release: (a, cancelled) => {
      keys[binds[a]] = false;
      // Preserve quick taps but discard an interrupted gesture before its first tick.
      if (cancelled && a === 'shoot') fireLatch = false;
      if (cancelled && a === 'crouch') crouchTap = false;
    },
    look: touchLook,
    pause: () => { if (state === 'playing') setState('paused'); },
    inv: () => { if (invOpen) closeInv(false); else openInv(); },
    map: openMap,
    scores: showScores,
    visible: () => state === 'playing' && player.alive && !invOpen,
    streakReady: () => streaksOn() && KS.ready.length > 0,
    oneLife,
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas; if (locked) lockedAt = performance.now();
    if (locked) {
      plWorks = true;
      if (state === 'paused') setState('playing');
      // The browser may finish a request after the match has ended.
      if (state !== 'playing' || invOpen || (oneLife() && !player.alive)) freeMouse();
    }
    else if (freeing) { freeing = false; if (!invOpen) takeMouse(); }
    else if (state === 'playing' && !invOpen && player.alive) { setState('paused'); } // dead: the mouse is free for the death screen buttons
  });
  document.addEventListener('pointerlockerror', () => { if (!quietLock && plWorks !== true) plWorks = false; });
  document.addEventListener('mousemove', e => {
    if (state === 'playing' && MM.big) { if (locked) moveMapCursor(e.movementX, e.movementY); return; } // the full map's cursor, not the view
    if (state !== 'playing' || !player.alive || invOpen) return; // the browser takes a moment to let go of the mouse: none of that turns the view
    // just caught again: some browsers report the cursor's jump back to the middle as one huge move
    const since = performance.now() - lockedAt; if (locked && (since < 40 || (since < 400 && Math.hypot(e.movementX, e.movementY) > 180))) return;
    if (locked || (plWorks === false && e.buttons)) {
      const s = settings.sens * 0.0022 * (zoomed ? camera.fov / settings.fov * settings.adsSens : 1) * (now < player.stunUntil ? 0.4 : 1);
      player.yaw -= e.movementX * s; player.pitch = clamp(player.pitch - e.movementY * s, -1.45, 1.45);
      vm.swayX = clamp(vm.swayX - e.movementX * 0.0004, -0.04, 0.04); vm.swayY = clamp(vm.swayY + e.movementY * 0.0004, -0.04, 0.04);
    }
  });
  canvas.addEventListener('mousedown', e => {
    if (state !== 'playing' || !$('board').hidden) return;
    initAudio();
    if (invOpen) { closeInv(); return; }
    if (MM.big && locked && e.button === 0) { pingMap(); return; } // a click on the full map pings there
    if (MM.big) return;
    if (!player.alive && (oneLife() || mode !== 'online')) return;
    if (!locked && plWorks !== false) { requestLock(); return; }
    pressCode('Mouse' + e.button);
  });
  canvas.addEventListener('auxclick', e => e.preventDefault());
  document.addEventListener('mouseup', e => { keys['Mouse' + e.button] = false; if ('Mouse' + e.button === binds.dropItem) closeDropBar(); if ('Mouse' + e.button === binds.scores) showScores(false); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('wheel', e => { // next or previous gun, in slot order
    if (!$('board').hidden) {
      if (!$('boardRows').contains(e.target)) $('boardRows').scrollTop += e.deltaY * (e.deltaMode ? 18 : 1);
      return;
    }
    if (state !== 'playing' || !player.alive || player.drop || player.knock || invOpen || MM.big) return;
    if (dropBar.on) { scrollDrop(e.deltaY > 0 ? 1 : -1); return; }
    const order = slotOrder(player), n = order.length, k = order.indexOf(player.weapon);
    switchWeapon(player, order[(k + (e.deltaY > 0 ? 1 : n - 1)) % n]);
  }, { passive: true });
  // Ctrl+W/T/N can't be blocked in a page, so a crouch bound to Ctrl could close the tab: ask first while in a match
  addEventListener('beforeunload', e => { if (state === 'playing') e.preventDefault(); });
  const loseFocus = () => {
    for (const k in keys) keys[k] = false;
    clearPendingInput();
    resetTouch();
    cancelInvDrag();
    $('board').hidden = true;
    closeDropBar(true);
  };
  addEventListener('blur', loseFocus);
  const orientation = matchMedia('(orientation: portrait)');
  orientation.addEventListener('change', () => {
    if (touchUI()) { resetTouch(); clearPendingInput(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) loseFocus(); });
  document.addEventListener('keydown', e => {
    if (rebinding || (e.target && e.target.tagName === 'INPUT')) return;
    if (e.code === binds.mute && !e.repeat) { toast(toggleMute() ? 'Sound off' : 'Sound on'); }
    if (state !== 'playing') return;
    if (!$('board').hidden && (e.code === 'PageUp' || e.code === 'PageDown') && !actionFor(e.code)) {
      e.preventDefault();
      const rows = $('boardRows');
      rows.scrollTop += (e.code === 'PageDown' ? 1 : -1) * Math.max(1, rows.clientHeight - 48);
      return;
    }
    if (e.code.startsWith('Arrow') || actionFor(e.code)) e.preventDefault();
    if (invOpen) {
      if (!e.repeat && (e.code === binds.inv || e.code === 'Escape')) { e.preventDefault(); closeInv(); return; }
      const a = actionFor(e.code);
      if (['fwd', 'back', 'left', 'right', 'jump', 'sprint', 'crouch'].includes(a)) { keys[e.code] = true; if (a === 'crouch' && !e.repeat) crouchTap = true; } // all of moving works, sliding too
      else if (!e.repeat && (a === 'bandage' || a === 'medkit')) startHeal(player, a);
      return;
    }
    // Esc pauses. With the mouse captured the browser takes Esc itself (see pointerlockchange); this covers the
    // times it isn't: dead with the mouse freed for the death buttons, or after the browser refused to recapture it
    if (e.code === 'Escape' && !e.repeat && !locked) { e.preventDefault(); setState('paused'); return; }
    if (!locked && player.alive && !e.repeat) softLock(); // a key press counts as a gesture: take the mouse if we can
    if (MM.big && !player.alive && ![binds.map, binds.ping].includes(e.code)) return;
    if (e.code === 'Enter' && !e.repeat && !player.alive && mode !== 'online' && oneLife()) { e.preventDefault(); playAgain(); return; }
    if (e.code === 'Enter' && !e.repeat && outOfMatch() && state !== 'over') { e.preventDefault(); toggleReadyOut(); return; }
    if (e.code === binds.jump && !e.repeat && !player.alive && spec.who && state === 'playing') { e.preventDefault(); nextSpec(); return; }
    if (e.repeat) return;
    pressCode(e.code);
  });
  document.addEventListener('keyup', e => { keys[e.code] = false; if (e.code === binds.dropItem) closeDropBar(); if (e.code === binds.scores) $('board').hidden = true; });
}
