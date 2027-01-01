import { MOVE, R } from './config.js';

// Remote snapshots give foot position but no grounded flag. Use the same
// footprint as moveEntity, with room for quantization and interpolation.
function supported(pos, solids) {
  if (Math.abs(pos.y) <= 0.12) return true;
  for (const b of solids.at(pos)) {
    if (Math.abs(pos.y - b.max.y) <= 0.12 &&
        pos.x + R > b.min.x && pos.x - R < b.max.x &&
        pos.z + R > b.min.z && pos.z - R < b.max.z) return true;
  }
  return false;
}

export function resetStride(e) {
  e.stepDistance = e.stepSpeed = 0;
}

// Return 0 between contacts, 1 for a step, 2 for a sprint with gear noise.
export function stride(e, speed, dt, solids) {
  // Let interpolation settle after a dismount or a large correction. A
  // stationary target can still have several frames of apparent velocity.
  if (e.remote) {
    if (e.seated || e.drop || speed > 2 * MOVE.slide) e.stepWait = 0.15;
    else if (e.stepWait > 0) e.stepWait = Math.max(0, e.stepWait - dt);
  }
  if (dt <= 0 || !e.alive || e.seated || e.vehicle || e.drop || e.knock ||
      e.slide > 0 || e.slideK > 0.1 || speed < 1.2 ||
      (e.remote ? e.stepWait > 0 || !supported(e.pos, solids) : !e.onGround)) {
    resetStride(e);
    return 0;
  }
  // A network update can briefly move the interpolated model faster than
  // a runner. Bound the distance and smooth the walk/run decision.
  if (e.remote) {
    speed = Math.min(speed, MOVE.slide);
    const prev = e.stepSpeed || 0;
    e.stepSpeed = prev + (speed - prev) * Math.min(1, dt * 10);
  }
  const run = e.remote ? e.stepSpeed > 7.5 : e.sprint;
  const length = run ? 2.5 : 1.9;
  e.stepDistance = (e.stepDistance || 0) + speed * dt;
  if (e.stepDistance < length) return 0;
  e.stepDistance -= length;
  return run ? 2 : 1;
}
