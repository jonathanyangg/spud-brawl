import { boxes } from './kit.js';

// This runs for every solid on every sight or shot query. Direct component
// access avoids dynamic property lookups, and the nearest hit bounds the ray.
function rayBox(o, d, { min, max }, limit) {
  let near = 0, far = limit;
  if (Math.abs(d.x) < 1e-9) {
    if (o.x < min.x || o.x > max.x) return null;
  } else {
    const a = (min.x - o.x) / d.x, b = (max.x - o.x) / d.x;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  if (Math.abs(d.z) < 1e-9) {
    if (o.z < min.z || o.z > max.z) return null;
  } else {
    const a = (min.z - o.z) / d.z, b = (max.z - o.z) / d.z;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < min.y || o.y > max.y) return null;
  } else {
    const a = (min.y - o.y) / d.y, b = (max.y - o.y) / d.y;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return near;
}
export function rayWorld(o, d, maxT) {
  let best = maxT;
  if (d.y < -1e-6) { const t = -o.y / d.y; if (t < best) best = t; }
  for (const b of boxes) {
    const t = rayBox(o, d, b, best);
    if (t !== null && t < best) best = t;
  }
  return best;
}
