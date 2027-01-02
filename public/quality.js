// Graphics quality: low, medium or high, picked in Settings. Auto starts from the kind of device and steps down when the
// frame rate stays low (it never steps back up by itself, so the picture doesn't keep changing).
//   px: most pixels per screen pixel; shadow: shadow map size, every: frames between shadow updates;
//   maps: bumps and gloss on photo surfaces, and light from the sky; near/far: metres to the simpler soldiers;
//   slow: metres after which a soldier's pose is only worked out every other frame; bodies: how many stay on the ground
export const TIERS = {
  low: { px: 1, shadow: 1024, every: 3, maps: false, near: 5, far: 15, slow: 12, bodies: 4 },
  medium: { px: 1.5, shadow: 2048, every: 1, maps: true, near: 8, far: 22, slow: 20, bodies: 7 },
  high: { px: 2, shadow: 2048, every: 1, maps: true, near: 12, far: 32, slow: 30, bodies: 10 },
};
const ORDER = ['low', 'medium', 'high'];
export const Q = { name: 'high', ...TIERS.high, auto: true };
export const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
export function setQuality(want) { Q.auto = !TIERS[want]; const n = Q.auto ? (isPhone() ? 'low' : 'high') : want; Object.assign(Q, TIERS[n], { name: n }); }
// call once a frame with the real time it took; true when Auto has just stepped down
let sum = 0, n = 0, settle = 0;
export function watchFrames(sec) {
  if (!Q.auto || Q.name === 'low') return false;
  if (sec > 1) { sum = n = 0; settle = 2; return false; } // the tab was away, or something was loading
  if (settle > 0) { settle -= sec; return false; }
  sum += sec; if (++n < 30 || sum < 3) return false;
  const fps = n / sum; sum = n = 0; if (fps >= 45) return false;
  const next = ORDER[ORDER.indexOf(Q.name) - 1]; Object.assign(Q, TIERS[next], { name: next }); settle = 3; return true;
}
export const settleFrames = () => { sum = n = 0; settle = 3; };

// A small overlap keeps camera bob and network corrections from repeatedly
// swapping tiers. Start at the nominal threshold and allow jumps across both.
export function distanceTier(d, near, far, last) {
  const a = Math.min(.6, near * .04), b = Math.min(.6, far * .04);
  if (d < near + (last == null ? 0 : last === 0 ? a : -a)) return 0;
  return d < far + (last == null ? 0 : last === 2 ? -b : b) ? 1 : 2;
}
