// Recorded sounds. Files live in public/snd/ (see docs/sounds.md for where each came from) and load when the first match
// or click starts the audio. play() returns null until its file is ready, so callers can fall back to a made sound.
import { audioOut } from './audio.js';
// name: how many takes there are (snd/<name>-1.v1.mp3, -2 ...). A random take plays each time, never the same twice running
export const TAKES = {
  // foley: docs/sounds-foley.md
  'step-grass': 6, 'step-stone': 6, 'step-wood': 6, 'step-metal': 6, 'step-sand': 6, 'step-snow': 6, 'step-gravel': 6, gear: 4, land: 4, slide: 3, crash: 2,
  boom: 3, 'boom-far': 3, stun: 2, flash: 2, ring: 1, 'ui-hit': 3, 'ui-head': 3, 'ui-kill': 2, hurt: 3, ping: 1, 'ping-enemy': 1,
  chest: 2, pick: 3, heal: 2, bandage: 1, medkit: 1, pin: 2, toss: 2, glider: 1, pad: 1, wind: 1,
};
const bufs = new Map(), last = new Map(); let started = false;
export function loadSamples() {
  const out = audioOut(); if (started || !out) return; started = true;
  for (const [name, n] of Object.entries(TAKES)) for (let i = 1; i <= n; i++) fetch(`/snd/${name}-${i}.v1.mp3`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .then(b => out.ac.decodeAudioData(b)).then(buf => { // mp3 pads the start with silence: skip it, or shots come late
      const d = buf.getChannelData(0); let k = 0; while (k < d.length && Math.abs(d[k]) < 0.012) k++;
      if (!bufs.has(name)) bufs.set(name, []); bufs.get(name).push({ buf, from: k < d.length ? Math.max(0, k / buf.sampleRate - 0.001) : 0 });
    }).catch(e => console.warn(`sound ${name}-${i}:`, e.message));
}
export const ready = name => !!bufs.get(name)?.length;
// v: loudness 0..1+; rate: pitch and speed; at: seconds from now; low: a low-pass in Hz, for far away or behind walls;
// pan: -1 left .. 1 right; dur: cut short with a quick fade; loop. Returns { stop(fade), gain, src, filter } or null
export function play(name, { v = 1, rate = 1, at = 0, low = 0, pan = 0, dur = 0, loop = false } = {}) {
  const out = audioOut(), l = bufs.get(name); if (!out || !l?.length || v <= 0.003) return null;
  let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === last.get(name)) i = (i + 1) % l.length; last.set(name, i);
  const { ac, master } = out, t = ac.currentTime + at, src = ac.createBufferSource(), g = ac.createGain(), { buf, from } = l[i]; let node = src, filter = null;
  src.buffer = buf; src.playbackRate.value = rate; src.loop = loop; g.gain.setValueAtTime(v, t);
  if (low) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; node.connect(f); node = filter = f; }
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); node = p; }
  node.connect(g); g.connect(master); src.start(t, from);
  const stop = (fade = 0.04) => { const n = Math.max(ac.currentTime, t); g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, fade / 3); try { src.stop(n + fade * 2); } catch (e) {} };
  if (dur) { g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.02); src.stop(t + dur + 0.12); }
  return { stop, gain: g, src, filter };
}
