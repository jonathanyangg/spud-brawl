// Recorded sounds. Files live in public/snd/ (see docs/sounds.md for where each came from) and load when the first match
// or click starts the audio. play() returns null until its file is ready, so callers can fall back to a made sound.
import { audioOut } from './audio.js';
import { channel } from './space.js';
// name: how many takes there are (snd/<name>-1.v1.mp3, -2 ...). A random take plays each time, never the same twice running
export const TAKES = {
  // foley: docs/sounds-foley.md
  'step-grass': 6, 'step-stone': 6, 'step-wood': 6, 'step-metal': 6, 'step-sand': 6, 'step-snow': 6, 'step-gravel': 6, gear: 4, land: 4, 'slide-soft': 3, 'slide-hard': 3, 'slide-gravel': 3, crash: 2,
  boom: 3, 'boom-far': 3, stun: 2, flash: 2, ring: 1, 'ui-hit': 3, 'ui-head': 3, 'ui-kill': 2, hurt: 3, ping: 1, 'ping-enemy': 1,
  chest: 2, pick: 3, heal: 2, bandage: 1, medkit: 1, pin: 2, toss: 2, glider: 1, pad: 1, wind: 1, blimp: 1, 'blimp-jump': 1,
  // guns: the shot up close, its open-air tail, the same shot from far off, through a suppressor
  'gun-smg': 4, 'gun-smg-tail': 2, 'gun-smg-far': 2, 'gun-smg-sup': 3, 'gun-ar': 4, 'gun-ar-tail': 2, 'gun-ar-far': 2, 'gun-ar-sup': 3,
  'gun-shotgun': 4, 'gun-shotgun-tail': 2, 'gun-shotgun-far': 2, 'gun-shotgun-sup': 3, 'gun-sniper': 3, 'gun-sniper-tail': 2, 'gun-sniper-far': 2, 'gun-sniper-sup': 3,
  'gun-sup-tail': 2, 'gun-rpg': 3, 'gun-rpg-far': 1, 'gun-knife': 4,
  // guns: loading and working them
  'gun-mag-out': 3, 'gun-mag-in': 4, 'gun-bolt-catch': 2, 'gun-rack': 3, 'gun-shell': 4, 'gun-pump-back': 2, 'gun-pump-fwd': 2, 'gun-bolt-up': 2, 'gun-bolt-back': 2,
  'gun-bolt-fwd': 2, 'gun-bolt-down': 2, 'gun-tube': 2, 'gun-latch': 2, 'gun-dry': 2,
};
const bufs = new Map(), last = new Map(); let started = false;
export function loadSamples() {
  const out = audioOut(); if (started || !out) return; started = true;
  for (const [name, n] of Object.entries(TAKES)) for (let i = 1; i <= n; i++) fetch(`/snd/${name}-${i}.v1.mp3`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .then(b => out.ac.decodeAudioData(b)).then(buf => { // mp3 pads the start with silence: skip it, or shots come late
      const k = startOf(buf.getChannelData(0), buf.sampleRate);
      if (!bufs.has(name)) bufs.set(name, []); bufs.get(name).push({ buf, from: Math.max(0, k / buf.sampleRate - 0.001) });
    }).catch(e => console.warn(`sound ${name}-${i}:`, e.message));
}
// where a sound really starts. mp3 also smears a faint echo in front of a sharp hit: if the hit comes within 25 ms, start at the hit
function startOf(d, sr) {
  let pk = 0, k = 0, h; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
  while (k < d.length && Math.abs(d[k]) < 0.012) k++; if (k === d.length) return 0;
  h = k; while (Math.abs(d[h]) < pk * 0.3) h++;
  return h - k < sr * 0.025 ? h : k;
}
export const ready = name => !!bufs.get(name)?.length;
// v: loudness 0..1+; rate: pitch and speed; at: seconds from now; low: a low-pass in Hz, for far away or behind walls;
// from: who or where in the world it comes from (space.js), nothing for a sound in your own ears; dur: cut short with a
// quick fade; loop. Returns { stop(fade), gain, src, filter } or null
export function play(name, { v = 1, rate = 1, at = 0, low = 0, from: where = null, dur = 0, loop = false } = {}) {
  const out = audioOut(), l = bufs.get(name); if (!out || !l?.length || v <= 0.003) return null;
  let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === last.get(name)) i = (i + 1) % l.length; last.set(name, i);
  const { ac, master } = out, t = ac.currentTime + at, src = ac.createBufferSource(), g = ac.createGain(), { buf, from } = l[i]; let node = src, filter = null;
  src.buffer = buf; src.playbackRate.value = rate; src.loop = loop; g.gain.setValueAtTime(v, t);
  if (low) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; node.connect(f); node = filter = f; }
  node.connect(g); g.connect(where ? channel(where, loop ? 1e9 : at + (dur ? dur + 0.12 : (buf.duration - from) / rate)) : master); src.start(t, from);
  const stop = (fade = 0.04) => {
    const n = ac.currentTime;
    // Fading from a future start time still lets the attack click through.
    // Silence queued samples before they start, fade only audible ones.
    g.gain.cancelScheduledValues(n);
    if (n <= t) g.gain.setValueAtTime(0, n);
    else g.gain.setTargetAtTime(0, n, fade / 3);
    try { src.stop(n <= t ? n : n + fade * 2); } catch (e) {}
  };
  if (dur) { g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.02); src.stop(t + dur + 0.12); }
  return { stop, gain: g, src, filter };
}
