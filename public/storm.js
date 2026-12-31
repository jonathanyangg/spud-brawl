// Storm times are offsets in seconds. Each browser has its own match clock.
export const PHASES = [[25, 20, 30, 3], [20, 18, 19, 5], [18, 16, 11, 8], [15, 14, 5, 12], [12, 12, 0, 18]]; // wait, shrink, target radius, damage/s
const PERIOD = 0.5;
const round = n => Math.round(n * 100) / 100;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export function stormRow(s, now) {
  // Preserve the original nine fields for older clients.
  return [round(s.x), round(s.z), round(s.r), round(s.tx), round(s.tz), round(s.tr),
    round(Math.min(999, s.waitEnd - now)), round(Math.min(999, s.shrinkEnd - now)), s.dps,
    s.phase, Math.floor(clamp(s.tick - now, 0, PERIOD) * 1000 + 1e-8) / 1000, s.pulse];
}

export function readStorm(s, row, now, limit) {
  if (!Array.isArray(row) || row.length < 9) return false;
  for (let i = 0; i < 9; i++) if (!Number.isFinite(row[i])) return false;
  const [x, z, r, tx, tz, tr, wait, end, dps, phase, until, pulse] = row;
  const bound = limit * 1.6;
  s.x = s.fx = clamp(x, -bound, bound); s.z = s.fz = clamp(z, -bound, bound);
  s.r = s.fr = clamp(r, 0, bound);
  s.tx = clamp(tx, -bound, bound); s.tz = clamp(tz, -bound, bound);
  s.tr = clamp(tr, 0, s.r);
  s.dps = clamp(dps, 0, 50);
  // A legacy host's target radius identifies the phase. Only a finished
  // circle has zero radius and sends 999 for both infinite deadlines.
  const closed = !s.r && !s.tr && wait === 999 && end === 999;
  s.phase = closed ? PHASES.length : Number.isInteger(phase) && phase >= 0 && phase < PHASES.length
    ? phase : Math.max(0, PHASES.findIndex(p => Math.abs(p[2] * limit / 32 - s.tr) < 0.01));
  // Resume the remaining segment from the transmitted position. The local
  // starting circle was randomly chosen and may be on the other side of the map.
  s.shrinkEnd = closed ? Infinity : now + clamp(end, 0, 999);
  s.waitEnd = closed ? Infinity : Math.min(s.shrinkEnd, now + clamp(wait, 0, 999));
  if (Number.isInteger(pulse) && pulse >= 0 && pulse < 1e7 && Number.isFinite(until)) {
    // A newer packet can arrive just before our damage frame. Keep the
    // outstanding hit, without replaying a backlog after a long suspension.
    if (!s.synced) s.pulse = pulse;
    s.synced = true;
    s.pulse = clamp(s.pulse, Math.max(0, pulse - 1), pulse + 1);
    s.tick = now + clamp(until, 0, PERIOD) + (s.pulse - pulse) * PERIOD;
  }
  return true;
}

export function advanceCircle(s, now, nextPhase) {
  if (now >= s.shrinkEnd) {
    s.x = s.tx; s.z = s.tz; s.r = s.tr;
    s.dps = PHASES[s.phase][3];
    nextPhase();
  } else if (now >= s.waitEnd) {
    const k = (now - s.waitEnd) / (s.shrinkEnd - s.waitEnd);
    s.x = s.fx + (s.tx - s.fx) * k; s.z = s.fz + (s.tz - s.fz) * k; s.r = s.fr + (s.tr - s.fr) * k;
    s.dps = PHASES[s.phase][3];
  }
}

export function damageDue(s, now) {
  if (now + 1e-8 < s.tick) return false;
  s.tick = s.tick + PERIOD > now ? s.tick + PERIOD : now + PERIOD;
  s.pulse++;
  return true;
}
