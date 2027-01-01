import { R, STEP } from './config.js';

// The movement grid already contains the individual risers. Only consider
// flights under the player's footprint, including the lip at either end.
export function stairUnder(pos, grid, velocity, vy = 0, previous = null) {
  // Just past the last riser the rendered position still trails the
  // network target. Keep lifting only over a matching solid landing.
  let landing = false;
  const height = previous && previous.y0 + previous.n * previous.rise;
  const past = previous && (pos.x - previous.x) * previous.dx + (pos.z - previous.z) * previous.dz
    - previous.run * previous.n;
  const exiting = previous && past >= 0 && past <= 2 * previous.run &&
    vy >= 0 && vy < 5 && height - pos.y > .005 && height - pos.y < .15;
  let top = -Infinity, flight = null;
  for (const b of grid.at(pos)) {
    if (exiting && Math.abs(b.max.y - height) < .001 && pos.x >= b.min.x && pos.x <= b.max.x &&
        pos.z >= b.min.z && pos.z <= b.max.z) landing = true;
    if (!b.flight || b.max.y <= top || b.max.y > pos.y + STEP + .12) continue;
    if (pos.x + R <= b.min.x || pos.x - R >= b.max.x ||
        pos.z + R <= b.min.z || pos.z - R >= b.max.z) continue;
    top = b.max.y;
    flight = b.flight;
  }
  if (!flight || pos.y - top >= .82) return landing ? previous : null;
  // A sprint up Depot's steps gains over 6 m/s vertically. Allow only
  // the component travelling uphill, plus headroom for snapshot timing.
  if (vy >= 5) {
    const uphill = velocity.x * flight.dx + velocity.z * flight.dz;
    if (vy > Math.min(8, uphill * flight.rise / flight.run + 2)) return null;
  }
  return flight;
}

// Project an ankle onto the flight direction. Lift ahead of the riser
// for toe clearance and ease onto the tread instead of snapping up.
export function stepFoot(f, pos, sy, cy, stairs, ankle) {
  const { x, z, dx, dz, run, rise, n, y0 } = stairs;
  const lx = dx*cy - dz*sy, lz = dx*sy + dz*cy;
  const along = (pos.x-x)*dx + (pos.z-z)*dz;
  let d = along + f.x*lx + f.z*lz;
  // Ease the uphill boot over the lip as the body reaches it. Physics
  // steps up at the edge of its radius, well before the centre crosses.
  const next = Math.ceil(d/run)*run;
  const gap = next - d;
  if (next >= 0 && next < n*run && gap < .4) {
    const reach = Math.max(0, Math.min(1, (d-along+.04)/.16));
    const shift = Math.min(.26, gap) * reach * Math.min(1, (.4-gap)/.16);
    f.x += lx*shift;
    f.z += lz*shift;
    d += shift;
  }
  const i = Math.floor(d/run);
  const toe = Math.max(0, -lz) * .13;
  const lead = Math.max(0, Math.min(1, (d-(i+1)*run+.28+toe)/.21));
  const height = y0 + rise * Math.max(0, Math.min(n, i+1 + lead*lead*(3-2*lead)));
  const offset = Math.max(-.15, Math.min(.5, height-pos.y));
  f.y = Math.max(ankle + offset, f.y + offset * (offset > 0 ? .65 : .4));
}
