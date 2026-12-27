// Pixel budgets apply to the 3D drawing buffer only. DOM text and aiming coordinates stay in CSS pixels.
export const TIERS = {
  performance: { px: 0.6, pixels: 480000, shadow: 0, every: 4, maps: false, near: 3, far: 10, slow: 8, bodies: 3 },
  low: { px: 1, pixels: 1000000, shadow: 0, every: 3, maps: false, near: 5, far: 15, slow: 12, bodies: 4 },
  medium: { px: 1.25, pixels: 1600000, shadow: 1024, every: 2, maps: true, near: 8, far: 22, slow: 20, bodies: 7 },
  high: { px: 2, pixels: Infinity, shadow: 2048, every: 1, maps: true, near: 12, far: 32, slow: 30, bodies: 10 },
};
const ORDER = Object.keys(TIERS);
export const Q = { name: 'high', ...TIERS.high, auto: true, scale: 1 };
export const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
export function pixelRatio(w, h, dpr) {
  return Math.min(dpr, Q.px, Math.sqrt(Q.pixels / (w * h)));
}
// Keep texture and shadow quality while recovering from smaller frame overruns.
// Change the buffer in discrete steps. A failed recovery backs off for 30 s.
let sum = 0, n = 0, settle = 0, stable = 0, cooldown = 0, recovery = 0;
const scales = [0.8, 0.9, 1];
export function settleFrames() { sum = n = stable = 0; settle = 0.6; }
export function setQuality(want, software = false) {
  Q.auto = !Object.hasOwn(TIERS, want);
  const name = Q.auto ? (software ? 'performance' : isPhone() ? 'low' : 'medium') : want;
  Object.assign(Q, TIERS[name], { name, scale: 1 });
  cooldown = recovery = 0;
  settleFrames();
}
// A slow GPU can spend more than a second per frame. Don't discard those samples.
// Ignore isolated load stalls and let visibilitychange reset the window after a background tab.
export function watchFrames(sec) {
  if (!Q.auto || Q.name === 'performance' || sec <= 0) return false;
  if (settle > 0) { settle -= sec; return false; }
  sum += Math.min(sec, 0.15);
  if (++n < 6 || sum < 0.75) return false;
  const fps = n / sum, elapsed = sum;
  sum = n = 0;
  cooldown = Math.max(0, cooldown - elapsed);
  recovery = Math.max(0, recovery - elapsed);
  const level = scales.indexOf(Q.scale);
  if (fps >= 56) {
    stable = fps >= 59 ? stable + elapsed : 0;
    if (Q.scale === 1 || stable < 5 || cooldown > 0) return false;
    Q.scale = scales[level + 1];
    recovery = 3;
  } else {
    if (recovery > 0) cooldown = 30;
    recovery = 0;
    if (fps >= 42 && level > 0) {
      Q.scale = scales[level - 1];
    } else {
      const name = fps < 25 ? 'performance' : ORDER[ORDER.indexOf(Q.name) - 1];
      Object.assign(Q, TIERS[name], { name, scale: 1 });
    }
  }
  settleFrames();
  return true;
}
