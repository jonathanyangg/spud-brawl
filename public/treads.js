import { R, STEP } from './config.js';

// The movement grid already contains the individual risers. Only consider
// flights under the player's footprint, including the lip at either end.
export function stairUnder(pos, grid) {
  let top = -Infinity, flight = null;
  for (const b of grid.at(pos)) {
    if (!b.flight || b.max.y <= top || b.max.y > pos.y + STEP + .12) continue;
    if (pos.x + R <= b.min.x || pos.x - R >= b.max.x ||
        pos.z + R <= b.min.z || pos.z - R >= b.max.z) continue;
    top = b.max.y;
    flight = b.flight;
  }
  return pos.y - top < .82 ? flight : null;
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
