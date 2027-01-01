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

// Nearby players and bots. Use the reported position for transitions:
// interpolating down a staircase can leave feet between two floors.
export const LAND = 3, SLIDE = 4;

export function endScrape(e) {
  e.scrape?.stop(0.08);
  e.scrape = null;
}

export function resetMovement(e) {
  resetStride(e);
  endScrape(e);
  e.contactY = undefined;
  e.slideArmed = false;
  e.flightTime = 0;
}

export function movementCue(e, speed, dt, solids) {
  const step = stride(e, speed, dt, solids);
  if (dt <= 0 || !e.alive || e.drop || e.knock || e.vehicle || e.seated || e.stepWait > 0) {
    resetMovement(e);
    return 0;
  }
  const p = e.remote ? e.target : e.pos;
  const ground = e.remote ? supported(p, solids) : e.onGround;
  // No impact on first sight, a vertical correction or a stale airborne snapshot.
  if (e.contactY !== undefined && Math.abs(p.y - e.contactY) > 2.5) resetMovement(e);
  if (!ground) {
    endScrape(e);
    e.slideArmed = false;
    if (e.contactY !== undefined) {
      e.flightTime += dt;
      e.peakY = Math.max(e.peakY, p.y);
      if (e.peakY - p.y > 0.12) e.descending = true;
      e.stillTime = p.y === e.contactY ? e.stillTime + dt : 0;
      e.contactY = p.y;
      if (e.stillTime > 0.35) resetMovement(e);
    }
    return 0;
  }
  // A single elevated snapshot followed by a correction is not a fall.
  const landed = e.flightTime > 0.35 && e.descending && e.peakY - p.y > 0.7;
  if (landed) e.impact = Math.min(1, e.flightTime);
  e.descending = false;
  e.contactY = e.peakY = p.y;
  e.flightTime = e.stillTime = 0;
  if (e.slideK < 0.15) {
    endScrape(e);
    e.slideArmed = true;
  } else if (e.slideK > 0.5 && e.slideArmed && speed > 2) {
    e.slideArmed = false;
    return SLIDE;
  }
  return landed ? LAND : step;
}
