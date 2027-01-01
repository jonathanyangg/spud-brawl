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

// One short list per explosion shared by smoke, dust, sparks and debris.
// Distances cover the longest chip flight (10 m/s for up to .99 s).
export function blastCover(pos, floor) {
  const walls = [];
  let radius = Infinity;
  // Bound the facing quads at walls aligned with the blast. A doorway
  // directly across from the origin must stay open.
  let left = -1e5, right = 1e5, back = -1e5, front = 1e5;
  for (const box of boxes) {
    const { min, max } = box;
    if (max.y <= floor + .01 || min.y > pos.y + 10 || max.y < pos.y - 10) continue;
    const dx = Math.max(0, min.x-pos.x, pos.x-max.x);
    const dz = Math.max(0, min.z-pos.z, pos.z-max.z);
    if (dx > 10 || dz > 10) continue;
    walls.push(box);
    if (min.y <= pos.y && max.y >= pos.y) {
      if (!dz && pos.x > max.x) left = Math.max(left,max.x);
      if (!dz && pos.x < min.x) right = Math.min(right,min.x);
      if (!dx && pos.z > max.z) back = Math.max(back,max.z);
      if (!dx && pos.z < min.z) front = Math.min(front,min.z);
    }
    if (min.y <= floor + .1) radius = Math.min(radius, Math.hypot(dx,dz));
  }
  return { walls, radius, origin:pos, left, right, back, front };
}

// The displacement is unnormalised. A limit of one tests the whole step,
// including particles which would jump over a thin panel on slow frames.
const step = { x:0, y:0, z:0 };
export function blockedStep(walls, origin, dx, dy, dz) {
  step.x = dx; step.y = dy; step.z = dz;
  for (const b of walls) if (rayBox(origin, step, b, 1) !== null) return true;
  return false;
}

// Exponential drag bounds horizontal travel by speed / drag. The simulation
// damps before moving, so even an irregular sequence of frames stays inside
// this rectangle. Collision can stop horizontal motion but never reverse it.
export function plumeWalls(p, walls, out) {
  out.length = 0;
  const span = p.drag ? Math.min(p.life, 1 / p.drag) : p.life;
  const x = p.x + p.vx * span, z = p.z + p.vz * span;
  const x0 = Math.min(x,p.x)-1e-6, x1 = Math.max(x,p.x)+1e-6;
  const z0 = Math.min(z,p.z)-1e-6, z1 = Math.max(z,p.z)+1e-6;
  for (const b of walls) {
    // Vehicles can enter this footprint while the smoke is still rising.
    if (!b.dyn && (b.max.x < x0 || b.min.x > x1 || b.max.z < z0 || b.min.z > z1)) continue;
    out.push(b);
  }
  return out.length ? out : null;
}
