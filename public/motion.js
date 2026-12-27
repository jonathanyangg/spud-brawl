// Cosmetic motion uses seconds and metres. None of these offsets affect the shot ray.
export const follow = (from, to, rate, dt) => from + (to - from) * -Math.expm1(-rate * dt);

export const newGait = () => ({ phase: 0, weight: 0, strafe: 0, slide: 0, air: 0, impact: 0, footfall: false });

// One half-cycle per footfall, independent of frame rate. The same phase drives
// the sound, the movement of the supporting arm, and the rise between steps.
export function advanceGait(g, dt, speed, lateral, grounded, sprint, slide, reduced) {
  const walking = grounded && !slide && speed > 1.2;
  g.footfall = false;
  if (walking) {
    const before = g.phase;
    g.phase += Math.PI * dt * speed / (sprint ? 2.5 : 1.9);
    g.footfall = Math.floor(before / Math.PI) !== Math.floor(g.phase / Math.PI);
    g.phase %= 2 * Math.PI;
  }
  if (grounded && g.air > 0.35) g.impact = Math.min(1, g.air);
  else g.impact *= Math.exp(-15 * dt);
  g.air = grounded ? 0 : g.air + dt;
  if (reduced) { g.weight = g.strafe = g.slide = g.impact = 0; return; }
  g.weight = follow(g.weight, walking ? Math.min(1.4, speed / 7.4) : 0, 18, dt);
  g.strafe = follow(g.strafe, Math.max(-1, Math.min(1, lateral / 7)), 14, dt);
  g.slide = follow(g.slide, slide ? 1 : 0, 18, dt);
}

// Exact solution of an underdamped spring. A shot displaces the stock at once,
// then it settles past neutral once. Heavy weapons return more slowly.
export function settleRecoil(s, dt, impulse, frequency) {
  const x = s.offset, v = s.velocity, drag = frequency * 0.68;
  const w = Math.sqrt(frequency * frequency - drag * drag);
  const d = Math.exp(-drag * dt), sin = d * Math.sin(w * dt) / w, cos = d * Math.cos(w * dt);
  s.offset = Math.min(1, impulse + x * cos + (v + drag * x) * sin);
  s.velocity = v * cos - (drag * v + frequency * frequency * x) * sin;
  return s.offset;
}
