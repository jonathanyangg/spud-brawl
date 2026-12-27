// Sound effects (Web Audio): recorded guns and reloads (samples.js), and made sounds, which also stand in until the files are in.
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
function noise(dur, freq, vol, type = 'lowpass', q = 1, at = 0) {
  if (!ac || muted || vol <= 0.005) return null;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  return s;
}
// rushing air while you fall: one looping noise, louder and sharper with speed (0 stops it)
let air = null;
export function wind(k) {
  if (!ac || (!air && k <= 0)) return;
  if (!air) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.5; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); air = { s, f, g }; }
  const t = ac.currentTime; air.f.frequency.setTargetAtTime(350 + 1100 * k, t, 0.15); air.g.gain.setTargetAtTime(muted ? 0 : 0.28 * k, t, 0.12);
  if (k <= 0) { air.s.stop(t + 0.8); air = null; }
}
function tone(freq, dur, vol, type = 'square', to, at = 0) {
  if (!ac || muted || vol <= 0.005) return null;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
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
// sup: suppressed; pan: -1 left .. 1 right; by: who fired; mine: my own gun; cycle: work the pump or bolt after it.
// Returns stop(), for the pump or bolt if I switch or reload first
export function sfxShot(wi, v, { sup = false, pan = 0, by = null, mine = false, cycle = false } = {}) {
  if (!ac || muted || v <= 0.005) return () => {};
  const far = mine ? 0 : Math.max(0, 1 - v / 0.7), name = 'gun-' + GUN[wi], low = far > 0.12 ? 16000 * 0.06 ** far : 0, rate = wob();
  if (wi >= 4) {
    const rec = 'gun-' + (wi === 4 ? 'rpg' : 'knife'), p = wi === 4 && far > 0.55 && play('gun-rpg-far', { v: v * 1.2, rate, pan }) || play(rec, { v: v * 0.85, rate, pan, low });
    if (!p) madeShot(wi, v); return () => {};
  }
  const body = play(name + (sup ? '-sup' : ''), { v: v * BODY[wi] * (sup ? 0.62 : 1 - 0.6 * far), rate, pan, low });
  if (!body) madeShot(wi, sup ? v * 0.35 : v);
  else {
    if (by) tails.get(by)?.stop(0.05);
    const t = sup ? play('gun-sup-tail', { v: v * 0.4, rate, pan, low }) : play(name + '-tail', { v: v * TAIL[wi] * (1 - 0.4 * far), rate, pan, low: low && low * 0.7 });
    if (by && t) tails.set(by, t);
    if (!sup && far > 0.25) { const f = play(name + '-far', { v: v * FAR[wi] * Math.min(1, (far - 0.25) / 0.4), rate, pan }); if (f && by) { const s = t; tails.set(by, { stop: q => { s?.stop(q); f.stop(q * 2); } }); } }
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
function steps(list, dur, v, { pan = 0, low = 0, rate = 1, gap = 0 } = {}) {
  const on = list.flatMap(([k, at]) => {
    const r = ready('gun-' + REC[k]) ? play('gun-' + REC[k], { v: v * REC_GAIN * (0.9 + Math.random() * 0.2), at: at * dur, rate: rate * wob(), pan, low, dur: k === 'shell' ? gap : 0 }) : null;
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
// wi: weapon index; dur: reload seconds; v: loudness; shells: how many go in (shotgun); pan: -1 left .. 1 right. Returns stop(),
// for when the reload is cut short (a weapon switch, a heal)
export function sfxReload(wi, dur, v = 1, shells = 4, pan = 0) {
  if (!ac || muted || v <= 0.02) return () => {};
  const n = Math.max(1, Math.min(8, shells)), list = wi === 1 ? [...Array(n).keys()].map(i => ['shell', 0.1 + 0.72 * (i + 0.42) / n]).concat([['pumpBack', 0.88], ['pumpFwd', 0.945]]) : RELOADS[wi];
  if (!list) return () => {};
  return steps(list, dur, v, { pan, low: v < 0.6 ? 2500 + 12000 * v : 0, rate: wi === 2 ? 0.92 : 1, gap: 0.72 * dur / n + 0.08 });
}
export const sfx = {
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
  step: (v = 1) => { noise(0.06, 700 + Math.random() * 400, 0.16 * v, 'bandpass', 1.4); tone(85 + Math.random() * 20, 0.05, 0.07 * v, 'sine', 55); },
  land: (v = 1) => { noise(0.12, 500, 0.25 * v, 'bandpass', 1); tone(70, 0.09, 0.12 * v, 'sine', 45); },
  heal: () => { tone(520, 0.12, 0.12, 'sine', 780); setTimeout(() => tone(780, 0.2, 0.12, 'sine'), 120); },
  glider: () => noise(0.5, 500, 0.2, 'bandpass', 0.8),
  pad: () => { tone(260, 0.3, 0.16, 'sine', 900); noise(0.25, 900, 0.1, 'bandpass', 1.5); },
  toss: () => noise(0.15, 600, 0.15, 'bandpass', 2),
  slide: () => noise(0.45, 700, 0.22, 'bandpass', 0.6),
  stun: v => { noise(0.5, 1200, 0.5 * v, 'bandpass', 3); tone(220, 0.5, 0.25 * v, 'sine', 110); },
  flash: v => { noise(0.3, 5000, 0.6 * v, 'highpass'); tone(3200, 1.2, 0.12 * v, 'sine', 3000); },
};
