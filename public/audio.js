// Sound effects: recordings (samples.js), and sounds made in Web Audio, which stand in until the files are in.
import { channel } from './space.js';
import { loadSamples, play, ready } from './samples.js';
// ---------- audio ----------
const TRIM = 0.7937;
let ac = null, master = null, noiseBuf = null, muted = false, vol = 1;
// muting silences the master bus, so it covers the music too
const gainNow = () => (muted ? 0 : 0.45 * vol);
export const toggleMute = () => { muted = !muted; if (master) master.gain.value = gainNow(); return muted; };
export const setVolume = v => { vol = v; if (master) master.gain.value = gainNow(); };
export const audioOut = () => ac && { ac, master, noiseBuf };
export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = gainNow(); 
    // a safety net for when many guns go off at once: it only works above -5 dB, so music, UI and a single shot pass as they are.
    // Browsers add make-up gain to a compressor; `trim` takes it back out
    const lim = ac.createDynamicsCompressor(), trim = ac.createGain(); lim.threshold.value = -5; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.12; trim.gain.value = TRIM;
    master.connect(lim); lim.connect(trim); trim.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loadSamples();
  } catch (e) { ac = null; }
}
function noise(dur, freq, vol, type = 'lowpass', q = 1, at = 0, output = master) {
  if (!ac || muted || vol <= 0.005) return null;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(output); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  return s;
}
// rushing air while you fall: a looping recording of a gale, louder and sharper with speed (0 stops it)
let air = null;
export function wind(k) {
  if (!ac || (!air && k <= 0)) return;
  if (!air) {
    const a = play('wind', { v: 0.01, low: 400, loop: true });
    if (a) { a.src.loopStart = 0.2; a.src.loopEnd = 6.2; air = { s: a.src, f: a.filter, g: a.gain, real: true }; } // the file repeats after exactly 6 s, with spare at both ends
    else { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.5; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); air = { s, f, g }; }
  }
  const t = ac.currentTime; air.f.frequency.setTargetAtTime(air.real ? 500 + 5500 * k * k : 350 + 1100 * k, t, 0.15); air.g.gain.setTargetAtTime(muted ? 0 : (air.real ? AIR : 0.28) * k, t, 0.12);
  if (k <= 0) { air.s.stop(t + 0.8); air = null; }
}
// the blimp's two engines: a loop that swells, brightens and turns with you as it goes by. d: metres from the camera (null when
// it isn't there); from: the blimp; aboard: riding it. Coming closer it sounds a little higher, going away lower
const HEAR = 260;
let eng = null; const seat = { pos: null, inside: false };
export function blimpSound(d, from = null, aboard = false) {
  if (!ac || (!eng && (d == null || d >= HEAR))) return;
  const t = ac.currentTime;
  if (d == null) { eng.stop(0.5); eng = null; return; }
  if (!eng) {
    eng = play('blimp', { v: 0.004, low: 600, from: from && Object.assign(seat, { pos: from.position }), loop: true }); if (!eng) return; // not loaded yet
    eng.src.loopStart = 0.2; eng.src.loopEnd = 7.2; eng.d = d; eng.t = t; eng.v = 0; // the file repeats after exactly 7 s, with spare at both ends
  }
  const near = Math.max(0, 1 - d / HEAR), dt = t - eng.t;
  if (dt > 0.05) { const v = (d - eng.d) / dt; if (Math.abs(v) < 80) eng.v += (v - eng.v) * 0.3; eng.d = d; eng.t = t; } // a jump in distance is the camera cutting, not flying
  eng.gain.gain.setTargetAtTime(aboard ? 0.7 : 0.65 * near * near, t, 0.15);
  eng.filter.frequency.setTargetAtTime(aboard ? 5000 : 350 + 6500 * near ** 3, t, 0.15);
  eng.src.playbackRate.setTargetAtTime(aboard ? 1 : 340 / (340 + Math.max(-60, Math.min(60, eng.v))), t, 0.2);
  seat.inside = aboard; // riding it, it's all round you
}
function tone(freq, dur, vol, type = 'square', to, at = 0, output = master) {
  if (!ac || muted || vol <= 0.005) return null;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(output); o.start(t); o.stop(t + dur + 0.05);
  return o;
}
function madeShot(wi, v) {
  if (wi === 0) { noise(0.08, 2400, 0.32 * v, 'bandpass', 0.7); tone(200, 0.05, 0.12 * v, 'square', 90); }
  else if (wi === 1) { noise(0.35, 900, 0.65 * v); tone(120, 0.2, 0.3 * v, 'sine', 40); }
  else if (wi === 2) { noise(0.5, 1700, 0.5 * v); tone(320, 0.28, 0.22 * v, 'sawtooth', 55); }
  else if (wi === 3) { noise(0.1, 1600, 0.4 * v, 'bandpass', 0.8); tone(150, 0.07, 0.16 * v, 'square', 70); }
  else if (wi === 4) { noise(0.7, 500, 0.6 * v); tone(90, 0.5, 0.3 * v, 'sawtooth', 40); }
  else noise(0.12, 3200, 0.22 * v, 'highpass', 0.8); // knife swish
}
// Recorded shots. Each is a short close body and, under it, an open-air tail. A shooter has one tail at a time (the next shot
// cuts it), so automatic fire stays crisp. Further off the crack dulls and goes, and a far-away recording takes over.
const GUN = ['smg', 'shotgun', 'sniper', 'ar'], BODY = [0.9, 1, 1, 0.85], TAIL = [0.5, 0.75, 0.9, 0.55], FAR = [1.7, 2.1, 2.7, 1.9], tails = new WeakMap();
const wob = () => 0.97 + Math.random() * 0.06; // about 3% up or down in pitch
// wi: weapon index; v: loudness, 1 for my own gun and up to 0.7 for someone else's, less with distance (distVol).
// sup: suppressed; by: who fired, and where it's heard from; mine: my own gun, in my own ears; cycle: work the pump or bolt after it.
// Returns stop(), for the pump or bolt if I switch or reload first
export function sfxShot(wi, v, { sup = false, by = null, mine = false, cycle = false } = {}) {
  if (!ac || muted || v <= 0.005) return () => {};
  const far = mine ? 0 : Math.max(0, 1 - v / 0.7), name = 'gun-' + GUN[wi], low = far > 0.12 ? 16000 * 0.06 ** far : 0, rate = wob(), from = mine ? null : by;
  if (wi >= 4) {
    const rec = 'gun-' + (wi === 4 ? 'rpg' : 'knife'), p = wi === 4 && far > 0.55 && play('gun-rpg-far', { v: v * 1.2, rate, from }) || play(rec, { v: v * 0.85, rate, from, low });
    if (!p) madeShot(wi, v); return () => {};
  }
  const body = play(name + (sup ? '-sup' : ''), { v: v * BODY[wi] * (sup ? 0.62 : 1 - 0.6 * far), rate, from, low });
  if (!body) madeShot(wi, sup ? v * 0.35 : v);
  else {
    if (by) tails.get(by)?.stop(0.05);
    const t = sup ? play('gun-sup-tail', { v: v * 0.4, rate, from, low }) : play(name + '-tail', { v: v * TAIL[wi] * (1 - 0.4 * far), rate, from, low: low && low * 0.7 });
    if (by && t) tails.set(by, t);
    if (!sup && far > 0.25) { const f = play(name + '-far', { v: v * FAR[wi] * Math.min(1, (far - 0.25) / 0.4), rate, from }); if (f && by) { const s = t; tails.set(by, { stop: q => { s?.stop(q); f.stop(q * 2); } }); } }
  }
  // the pump comes back and goes home with the hands on screen (viewmodel.js: 0.16 to 0.62 s after the shot), the bolt likewise
  const work = !cycle ? [] : wi === 1 ? [['pumpBack', 0.29], ['pumpFwd', 0.5]] : wi === 2 ? [['boltUp', 0.28], ['boltBack', 0.38], ['boltFwd', 0.53], ['boltDown', 0.655]] : [];
  return steps(work, 1, v);
}
// the trigger on an empty gun
export const sfxDry = () => { if (ac && !muted && !play('gun-dry', { v: 0.45, rate: wob() })) tone(1900, 0.03, 0.08, 'square', 1200); };
// ---------- reloads ----------
// Each gun's reload is a few mechanical sounds spread over its reload time: the mag out, the new one seated, the
// charging handle; shells and a pump for the shotgun, the bolt for the sniper, a rocket slid into the RPG.
// The recording for each step, and below it a made one until that's in (a pump or bolt is made as one sound, on its first half).
const REC = { magOut: 'mag-out', magIn: 'mag-in', rack: 'rack', catch: 'bolt-catch', shell: 'shell', pumpBack: 'pump-back', pumpFwd: 'pump-fwd', boltUp: 'bolt-up', boltBack: 'bolt-back', boltFwd: 'bolt-fwd', boltDown: 'bolt-down', tube: 'tube', latch: 'latch' };
const RL = {
  magOut: (a, v) => [noise(0.09, 1300, 0.28 * v, 'bandpass', 1.6, a), tone(320, 0.05, 0.08 * v, 'triangle', 210, a)],
  magIn: (a, v) => [noise(0.05, 2600, 0.34 * v, 'bandpass', 2, a), tone(150, 0.07, 0.2 * v, 'sine', 90, a), noise(0.03, 4200, 0.18 * v, 'highpass', 1, a + 0.05)],
  rack: (a, v) => [noise(0.05, 3000, 0.3 * v, 'bandpass', 2.5, a), noise(0.06, 2200, 0.34 * v, 'bandpass', 2, a + 0.09), tone(900, 0.03, 0.08 * v, 'square', 600, a + 0.09)],
  shell: (a, v) => [noise(0.05, 1700, 0.24 * v, 'bandpass', 2, a), tone(420, 0.04, 0.09 * v, 'triangle', 300, a + 0.02)],
  pumpBack: (a, v) => [noise(0.1, 900, 0.36 * v, 'bandpass', 1.4, a), noise(0.09, 1300, 0.4 * v, 'bandpass', 1.6, a + 0.16), tone(200, 0.06, 0.12 * v, 'sine', 120, a + 0.16)],
  boltUp: (a, v) => [noise(0.07, 2400, 0.28 * v, 'bandpass', 2, a), noise(0.09, 1600, 0.26 * v, 'bandpass', 1.5, a + 0.08)],
  boltFwd: (a, v) => [noise(0.09, 1600, 0.26 * v, 'bandpass', 1.5, a), noise(0.05, 3200, 0.32 * v, 'bandpass', 2.5, a + 0.1), tone(700, 0.03, 0.08 * v, 'square', 500, a + 0.1)],
  catch: (a, v) => RL.latch(a, v), pumpFwd: () => [], boltBack: () => [], boltDown: () => [],
  tube: (a, v) => [noise(0.32, 650, 0.3 * v, 'bandpass', 0.9, a), tone(110, 0.1, 0.2 * v, 'sine', 70, a + 0.3)],
  latch: (a, v) => [noise(0.04, 3600, 0.3 * v, 'bandpass', 2.5, a), tone(500, 0.04, 0.1 * v, 'square', 380, a)],
};
// the made clicks are short and narrow-band, so they get lost next to gunfire at the same level: all of them get this boost
const RL_GAIN = 2.5, REC_GAIN = 0.85;
// list: [step, when] with `when` times `dur` in seconds; gap: seconds until the next shell cuts this one off. Returns stop()
function steps(list, dur, v, { from = null, low = 0, rate = 1, gap = 0 } = {}) {
  const on = list.flatMap(([k, at]) => {
    const r = ready('gun-' + REC[k]) ? play('gun-' + REC[k], { v: v * REC_GAIN * (0.9 + Math.random() * 0.2), at: at * dur, rate: rate * wob(), from, low, dur: k === 'shell' ? gap : 0 }) : null;
    return r ? [() => r.stop(0.03)] : RL[k](at * dur, v * RL_GAIN).filter(Boolean).map(s => () => { try { s.stop(); } catch (e) {} });
  });
  return () => { for (const f of on) f(); };
}
// [sound, when as a share of the reload time] for each weapon, set to the hands on screen (poseVM in viewmodel.js); the
// shotgun's shells are spread by how many go in
const RELOADS = [
  [['magOut', 0.17], ['magIn', 0.58], ['rack', 0.76]],                     // SMG
  null,                                                                   // shotgun: see below
  [['magOut', 0.17], ['magIn', 0.58], ['boltUp', 0.765], ['boltBack', 0.8], ['boltFwd', 0.85], ['boltDown', 0.895]], // sniper
  [['magOut', 0.17], ['magIn', 0.59], ['catch', 0.81]],                    // AR
  [['tube', 0.58], ['latch', 0.76]],                                       // RPG
];
// wi: weapon index; dur: reload seconds; v: loudness; shells: how many go in (shotgun); from: who's reloading, null for me. Returns stop(),
// for when the reload is cut short (a weapon switch, a heal)
export function sfxReload(wi, dur, v = 1, shells = 4, from = null) {
  if (!ac || muted || v <= 0.02) return () => {};
  const n = Math.max(1, Math.min(8, shells)), list = wi === 1 ? [...Array(n).keys()].map(i => ['shell', 0.1 + 0.72 * (i + 0.42) / n]).concat([['pumpBack', 0.88], ['pumpFwd', 0.945]]) : RELOADS[wi];
  if (!list) return () => {};
  return steps(list, dur, v, { from, low: v < 0.6 ? 2500 + 12000 * v : 0, rate: wi === 2 ? 0.92 : 1, gap: 0.72 * dur / n + 0.08 });
}
// ---------- everything but guns ----------
// made sounds: only heard until the recordings have loaded
const made = {
  hit: () => tone(1250, 0.05, 0.16, 'square', 900),
  ping: () => { tone(1320, 0.07, 0.12, 'sine', 1560); setTimeout(() => tone(1760, 0.1, 0.1, 'sine'), 70); },
  pingEnemy: () => { tone(980, 0.06, 0.14, 'square', 1200); setTimeout(() => tone(980, 0.06, 0.14, 'square', 1200), 110); },
  head: () => { tone(1700, 0.06, 0.18, 'square', 1300); },
  kill: () => { tone(660, 0.09, 0.2, 'triangle'); setTimeout(() => tone(990, 0.16, 0.2, 'triangle'), 80); },
  hurt: () => tone(160, 0.12, 0.25, 'sawtooth', 80),
  boom: v => { noise(0.9, 380, 0.9 * v); tone(80, 0.6, 0.5 * v, 'sine', 30); },
  chest: (v = 1) => { tone(420, 0.12, 0.15 * v, 'triangle', 620); setTimeout(() => tone(880, 0.22, 0.14 * v, 'triangle'), 110); noise(0.25, 1400, 0.08 * v, 'bandpass', 2); },
  pick: () => tone(900, 0.05, 0.1, 'triangle', 1300),
  // a footstep: a soft scuff and a low thud (v: loudness, from distance and how fast they move)
  step: (v = 1, from) => {
    if (!ac || muted) return;
    const out = from ? channel(from, 0.12) : master;
    noise(0.06, 700 + Math.random() * 400, 0.16 * v, 'bandpass', 1.4, 0, out);
    tone(85 + Math.random() * 20, 0.05, 0.07 * v, 'sine', 55, 0, out);
  },
  crash: (v = 1) => made.land(v),
  land: (v = 1, from) => {
    if (!ac || muted) return;
    const out = from ? channel(from, 0.18) : master;
    noise(0.12, 500, 0.25 * v, 'bandpass', 1, 0, out);
    tone(70, 0.09, 0.12 * v, 'sine', 45, 0, out);
  },
  heal: () => { tone(520, 0.12, 0.12, 'sine', 780); setTimeout(() => tone(780, 0.2, 0.12, 'sine'), 120); },
  glider: () => noise(0.5, 500, 0.2, 'bandpass', 0.8),
  pad: () => { tone(260, 0.3, 0.16, 'sine', 900); noise(0.25, 900, 0.1, 'bandpass', 1.5); },
  toss: () => noise(0.15, 600, 0.15, 'bandpass', 2),
  slide: (v, from) => {
    if (!ac || muted) return null;
    const src = noise(0.45, 700, 0.22 * v, 'bandpass', 0.6, 0, from ? channel(from, 0.5) : master);
    return src && { stop: () => src.stop() };
  },
  stun: v => { noise(0.5, 1200, 0.5 * v, 'bandpass', 3); tone(220, 0.5, 0.25 * v, 'sine', 110); },
  flash: v => { noise(0.3, 5000, 0.6 * v, 'highpass'); tone(3200, 1.2, 0.12 * v, 'sine', 3000); },
};
// a recording a little higher or lower each time, or null if it isn't loaded yet
const rec = (name, v, o = {}) => play(name, { ...o, v, rate: (o.rate || 1) * (0.96 + Math.random() * 0.08) });
const AIR = 0.4, SLIDE = { grass: 'slide-soft', sand: 'slide-soft', snow: 'slide-soft', gravel: 'slide-gravel' }; // stone, wood and metal: slide-hard
let healing = null;
// v: loudness, from distance and how fast they move; ground: what's underfoot (footing.js), grass if not given;
// from: who or where in the world it comes from, nothing for your own
export const sfx = {
  hit: () => rec('ui-hit', 0.36) || made.hit(),
  head: () => rec('ui-head', 0.4) || made.head(),
  kill: () => rec('ui-kill', 0.5) || made.kill(),
  hurt: () => rec('hurt', 0.5) || made.hurt(),
  ping: () => rec('ping', 0.4) || made.ping(),
  pingEnemy: () => rec('ping-enemy', 0.42) || made.pingEnemy(),
  // near and far are different recordings: the blast itself up close, a dull roll from across the map, some of each between
  boom: (v, from) => {
    const near = Math.max(0, Math.min(1, (v - 0.4) / 0.4)), a = near > 0 && rec('boom', 1.2 * v * Math.sqrt(near), { from, low: near < 1 ? 900 + 9000 * near : 0 });
    const b = near < 1 && rec('boom-far', 1.1 * v * Math.sqrt(1 - near), { from }); if (!a && !b) made.boom(v);
  },
  stun: (v, from) => rec('stun', 0.85 * v, { from, low: v < 0.7 ? 1000 + 9000 * v : 0 }) || made.stun(v),
  flash: (v, from) => { if (!rec('flash', v, { from, low: v < 0.7 ? 1000 + 9000 * v : 0 })) return made.flash(v); if (v > 0.6) rec('ring', 0.1 * (v - 0.6), { at: 0.05 }); }, // your ears ring if it went off near you
  chest: (v = 1, from) => rec('chest', 0.42 * v, { from }) || made.chest(v),
  pick: () => rec('pick', 0.3) || made.pick(),
  // run: a sprint comes down harder and lower, with your kit shifting on you
  step: (v = 1, ground = 'grass', run = false, from) => { if (!rec('step-' + ground, 0.24 * v, { from, rate: run ? 0.93 : 1 })) return made.step(v, from); if (run) rec('gear', 0.15 * v, { from }); },
  land: (v = 1, ground = 'grass', from) => {
    if (!rec('land', 0.32 * v, { from })) return made.land(v, from);
    rec('step-' + ground, 0.2 * v, { rate: 0.9, from });
  },
  crash: (v = 1, from) => rec('crash', 0.38 * v, { from }) || made.crash(v), // something heavy and metal: a tractor into a wall, a crate landing
  heal: () => rec('heal', 0.45) || made.heal(),
  // the work of a heal, spread over the time it takes; healing(null) breaks it off
  healing: (kind, secs) => { if (healing) healing.stop(0.08); healing = kind ? play(kind, { v: 0.36, rate: (kind === 'medkit' ? 5 : 2.2) / secs }) : null; },
  // out of the blimp's door into the slipstream
  jump: () => rec('blimp-jump', 0.42) || made.toss(),
  // the supply crate let go high above: a clunk, then its parachute filling. v: loudness, from distance
  release: (v = 1, from) => { rec('crash', 0.3 * v, { from, low: 900 + 3000 * v, rate: 1.25 }); rec('glider', 0.45 * v, { from, low: 1200 + 4000 * v, at: 0.5 }); },
  glider: () => rec('glider', 0.35) || made.glider(),
  pad: () => rec('pad', 0.5) || made.pad(),
  toss: (pin = true) => { if (!rec('toss', 0.26, { at: pin ? 0.07 : 0 })) return made.toss(); if (pin) rec('pin', 0.22); },
  // a slide by what's underfoot. Lasts as long as the slide does (MOVE.slideTime); returns what's playing, to stop(fade) if it's cut short
  slide: (ground = 'grass', from, v = 1) => rec(SLIDE[ground] || 'slide-hard', 0.36 * v, { from }) || made.slide(v, from),
};
