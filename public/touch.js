// Touch controls for phones and tablets: a thumbstick on the left moves you (push it all the way forward to sprint),
// dragging anywhere else on the right looks round, and buttons do the rest. Holding Fire and dragging aims while you
// shoot. Each button presses the same action the keyboard would, so everything the keys can do, the buttons can.
import { ic } from './icons.js';
import { clamp } from './util.js';

// only phones and tablets: touch is the main pointer and there's no mouse or trackpad. A laptop with a touchscreen
// keeps the keyboard and mouse (and if a phone or tablet gets a keyboard or mouse plugged in, that takes over)
const mobile = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches && navigator.maxTouchPoints > 0;
export const TOUCH = { on: mobile(), f: 0, s: 0, stick: false };
export const touchUI = () => TOUCH.on;

// hold: pressed while the finger is down (shoot, aim, jump, crouch for a slide). The rest fire once per tap.
// [action, what it's called, class, picture]
const BUTTONS = [
  ['shoot', 'Fire', 'tFire big', 'fire'],
  ['scope', 'Aim', 'tAim', 'aim'],
  ['jump', 'Jump', 'tJump', 'jump'],
  ['crouch', 'Crouch', 'tCrouch', 'crouch'],
  ['reload', 'Reload', 'tReload', 'reload'],
  ['swap', 'Swap', 'tSwap', 'swap'],
  ['use', 'Use', 'tUse', 'use'],
  ['nade', 'Throw', 'tNade', 'frag'],
  ['bandage', 'Bandage', 'tBand', 'bandage'],
  ['medkit', 'Medkit', 'tMed', 'medkit'],
  ['streak', 'Streak', 'tStreak', 'scan'],
];
const HOLD = new Set(['shoot', 'scope', 'jump']);

let api = null, root = null, knob = null, base = null;
const fingers = new Map(); // pointerId -> { kind: 'stick' | 'look' | 'btn', x, y, a }
const STICK_R = 52;

// api: { press(action), release(action), look(dx, dy), pause(), inv(), map(), scores(down), visible(), oneLife(), carries() }
export function initTouch(a) {
  api = a;
  if (TOUCH.on) build();
  // a real keyboard or mouse: back to keyboard and mouse controls for good
  const off = () => {
    if (!TOUCH.on) return;
    TOUCH.on = false; resetTouch();
    if (root) { root.remove(); root = null; }
    document.documentElement.classList.remove('touch');
    api.off();
  };
  // A phone keyboard can send real Enter and Backspace events while joining a room.
  addEventListener('keydown', e => {
    if (e.isComposing || e.key === 'Unidentified' || e.target?.isContentEditable ||
        e.target?.matches?.('input, textarea, select')) return;
    off();
  }, true);
  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') off(); }, true);
}

function build() {
  if (root) return;
  document.documentElement.classList.add('touch');
  root = document.createElement('div'); root.id = 'touch'; root.hidden = true;
  const look = document.createElement('div'); look.className = 'tLook';
  const stickZone = document.createElement('div'); stickZone.className = 'tStickZone';
  base = document.createElement('div'); base.className = 'tStick'; knob = document.createElement('div'); knob.className = 'tKnob'; base.append(knob);
  stickZone.append(base);
  const pad = document.createElement('div'); pad.className = 'tPad';
  for (const [a, label, cls, pic] of BUTTONS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tBtn ' + cls; b.innerHTML = ic(pic); b.dataset.a = a;
    b.setAttribute('aria-label', label); pad.append(b);
  }
  const top = document.createElement('div'); top.className = 'tTop';
  for (const [k, pic] of [['pause', 'pause'], ['inv', 'bag'], ['map', 'map'], ['scores', 'list']]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tBtn tSmall'; b.innerHTML = ic(pic); b.dataset.k = k;
    b.setAttribute('aria-label', { pause: 'Pause', inv: 'Inventory', map: 'Map', scores: 'Scores' }[k]); top.append(b);
  }
  root.append(look, stickZone, pad, top);
  const hud = document.getElementById('hud'); hud.after(root);

  // one handler for every finger: where it went down decides what it does until it lifts
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    const t = e.target;
    const btn = t.closest && t.closest('.tBtn');
    let f;
    if (btn && btn.dataset.a) { f = { kind: 'btn', a: btn.dataset.a, el: btn }; btn.classList.add('on'); api.press(btn.dataset.a); }
    else if (btn && btn.dataset.k) { f = { kind: 'top', el: btn }; top_(btn.dataset.k, true); }
    else if (t.closest && t.closest('.tStickZone')) { f = { kind: 'stick', ox: e.clientX, oy: e.clientY }; placeStick(e.clientX, e.clientY); }
    else f = { kind: 'look' };
    f.x = e.clientX; f.y = e.clientY;
    fingers.set(e.pointerId, f);
    try { root.setPointerCapture(e.pointerId); } catch (err) {}
  }, { passive: false });
  root.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId); if (!f) return;
    e.preventDefault();
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (f.kind === 'stick') moveStick(e.clientX - f.ox, e.clientY - f.oy);
    else if (f.kind === 'look' || (f.kind === 'btn' && (f.a === 'shoot' || f.a === 'scope'))) api.look(dx, dy); // drag Fire or Aim to aim
  }, { passive: false });
  const up = e => {
    const f = fingers.get(e.pointerId); if (!f) return;
    fingers.delete(e.pointerId);
    releaseFinger(f, e.type !== 'pointerup');
  };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  root.addEventListener('lostpointercapture', up);
  root.addEventListener('contextmenu', e => e.preventDefault());
}
function top_(k, down) {
  if (k === 'pause' && down) api.pause();
  else if (k === 'inv' && down) api.inv();
  else if (k === 'map' && down) api.map();
  else if (k === 'scores') api.scores(down);
}
function placeStick(x, y) { base.style.left = x + 'px'; base.style.top = y + 'px'; base.classList.add('live'); TOUCH.stick = true; moveStick(0, 0); }
function moveStick(dx, dy) {
  const d = Math.hypot(dx, dy), k = d > STICK_R ? STICK_R / d : 1;
  knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  const m = Math.min(1, d / STICK_R), dead = 0.15;
  if (m < dead) { TOUCH.f = TOUCH.s = 0; } else { TOUCH.f = clamp(-dy / Math.max(d, 1), -1, 1); TOUCH.s = clamp(dx / Math.max(d, 1), -1, 1); }
  TOUCH.sprint = m > 0.92 && TOUCH.f > 0.75; // all the way forward
}
function resetStick() {
  TOUCH.f = TOUCH.s = 0; TOUCH.sprint = false; TOUCH.stick = false;
  if (!knob) return;
  knob.style.transform = ''; base.classList.remove('live'); base.style.left = base.style.top = '';
}
function releaseFinger(f, cancelled = false) {
  if (f.kind === 'btn') { f.el.classList.remove('on'); api.release(f.a, cancelled); }
  else if (f.kind === 'top' && f.el.dataset.k === 'scores') api.scores(false);
  else if (f.kind === 'stick') resetStick();
}
// Browser interruptions can lose the final pointerup for every held finger.
export function resetTouch() {
  for (const f of fingers.values()) releaseFinger(f, true);
  fingers.clear();
}
// every frame: show the controls only while you're in play, and only the buttons that apply right now
export function updateTouch() {
  if (!root) return;
  const show = api.visible();
  if (root.hidden !== !show) {
    root.hidden = !show;
    if (!show) resetTouch();
  }
  if (!show) return;
  const br = api.oneLife();
  for (const b of root.querySelectorAll('.tBand, .tMed')) b.hidden = !br;
  for (const b of root.querySelectorAll('[data-k=map]')) b.hidden = !br;
  for (const b of root.querySelectorAll('.tStreak')) b.hidden = !api.streakReady(); // a killstreak waiting to be used
}
