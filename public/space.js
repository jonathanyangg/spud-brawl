// Where a sound comes from. Everyone and everything heard in the world gets a channel: a head-shaped (HRTF) panner at its
// position, so you hear left from right, front from behind and above from below, best on headphones. Loudness with distance
// is up to the caller (distVol and friends), so the panner leaves it alone. A channel follows its owner until it falls silent.
import { audioOut } from './audio.js';
const open = new Map(), MAX_HRTF = 12; // beyond that many at once: plain left and right, which costs next to nothing
const ear = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
const set = (o, names, vals, old) => { if (o[names[0]]) names.forEach((n, i) => { o[n].value = vals[i]; }); else o[old]?.(...vals); }; // older Firefox and Safari only have the setters
const AT = ['positionX', 'positionY', 'positionZ'], WAY = ['forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'];

// from: someone (anything with a pos) or a point. Returns the node to play into
export function channel(from, secs) {
  const { ac, master } = audioOut(); let c = open.get(from);
  if (!c) {
    const into = ac.createGain(), shade = ac.createBiquadFilter(), p = ac.createPanner(), side = ac.createStereoPanner?.();
    p.channelCount = 1; p.channelCountMode = 'explicit'; // one point in space, not a stereo recording
    p.panningModel = [...open.values()].filter(o => o.hrtf).length < MAX_HRTF ? 'HRTF' : 'equalpower'; p.rolloffFactor = 0;
    shade.type = 'highshelf'; shade.frequency.value = 2500;
    into.connect(shade); shade.connect(p); if (side) { p.connect(side); side.connect(master); } else p.connect(master); // a little extra left and right, for speakers
    open.set(from, c = { into, shade, p, side, end: side || p, hrtf: p.panningModel === 'HRTF', until: 0 }); aim(from, c);
  }
  c.until = Math.max(c.until, ac.currentTime + secs); return c.into;
}
function aim(from, c) {
  const q = from.pos || from; let x = q.x - ear.x, y = q.y + (from.pos ? 1.3 : 0) - ear.y, z = q.z - ear.z, d = Math.hypot(x, y, z);
  if (d < 0.6 || from.inside) { x = ear.fx; y = ear.fy; z = ear.fz; d = 1; } // on top of you: no side to it
  set(c.p, AT, [ear.x + x, ear.y + y, ear.z + z], 'setPosition');
  if (c.side) c.side.pan.value = Math.max(-1, Math.min(1, 0.4 * (x * (ear.fy * ear.uz - ear.fz * ear.uy) + y * (ear.fz * ear.ux - ear.fx * ear.uz) + z * (ear.fx * ear.uy - ear.fy * ear.ux)) / d));
  c.shade.gain.value = 7 * Math.min(0, (x * ear.fx + y * ear.fy + z * ear.fz) / d); // behind you it's duller: your ears face forward
}
// every frame: where I am and which way I face, and everything still sounding to where it is now
export function listen(camera) {
  const out = audioOut(); if (!out) return;
  const m = camera.matrixWorld.elements, t = out.ac.currentTime;
  ear.x = camera.position.x; ear.y = camera.position.y; ear.z = camera.position.z; ear.fx = -m[8]; ear.fy = -m[9]; ear.fz = -m[10]; ear.ux = m[4]; ear.uy = m[5]; ear.uz = m[6];
  set(out.ac.listener, AT, [ear.x, ear.y, ear.z], 'setPosition'); set(out.ac.listener, WAY, [ear.fx, ear.fy, ear.fz, ear.ux, ear.uy, ear.uz], 'setOrientation');
  for (const [from, c] of open) if (t > c.until + 0.4) { c.end.disconnect(); open.delete(from); } else aim(from, c);
}
