// Shore profile follows the long north/south spine. The eastern quay ends in a short straight wall.
// Each row is [northing (z), western edge, eastern edge], in metres.
export const shore = [
  [-96, -5, 5], [-91, -11, 18], [-83, -14, 27], [-78, -24, 28], [-69, -33, 40],
  [-63, -39, 49], [-53, -44, 53], [-42, -55, 51], [-35, -60, 58],
  [-30, -61, 75], [-21, -66, 75], [-14, -72, 75], [-7, -75, 75],
  [8, -74, 75], [14, -70, 75], [20, -66, 75], [27, -64, 75],
  [35, -58, 75], [41, -59, 46], [49, -57, 32], [59, -55, 23],
  [64, -48, 19], [72, -39, 12], [78, -38, 2], [88, -31, -6], [93, -24, -16],
];

export function edge(z, side) {
  let lo = 0, hi = shore.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (shore[mid][0] < z) lo = mid; else hi = mid;
  }
  const a = shore[lo], b = shore[hi];
  return a[side] + (b[side] - a[side]) * (z - a[0]) / (b[0] - a[0]);
}

export function inland(x, z, margin = 0) {
  return z >= -96 + margin && z <= 93 - margin && x >= edge(z, 1) + margin && x <= edge(z, 2) - margin;
}
export function stayInland(p, margin = 1.45) {
  p.z = Math.max(-96 + margin, Math.min(93 - margin, p.z));
  p.x = Math.max(edge(p.z, 1) + margin, Math.min(edge(p.z, 2) - margin, p.x));
  return p;
}

// Keep the industrial apron, recreation yard and hilltop flat. The gullies in between
// are walkable and block shots. The two headlands taper back down towards sea level.
export function terrainY(x, z) {
  const east = (38 - x) * 0.75;
  const west = Math.max(5, 9 + (x + 26) * 0.8);
  const end = z < 0 ? Math.max(0, (40 + z) * 1.5) : Math.max(2, (39 - z) * 1.4 + 2);
  const h = Math.max(0, Math.min(9, east, west, end));
  if (Math.abs(z) <= 66) return h;
  const t = (Math.abs(z) - 66) / 28;
  return Math.max(0, h * (1 - t) + Math.sin(t * Math.PI) * (3.5 + 1.2 * Math.sin(0.24 * x + z * 0.1)));
}

// Use the same surface for visibility, bullets, supply drops and landing.
export function groundHit(o, d, limit) {
  if (Math.min(o.y, o.y + d.y * limit) > 9) return limit;
  if (d.x === 0 && d.z === 0) return d.y < 0 ? Math.min(limit, Math.max(0, (terrainY(o.x, o.z) - o.y) / d.y)) : limit;
  const closing = 1.5 * Math.abs(d.z) + Math.abs(d.x) - d.y;
  if (closing <= 0) return limit;
  let t = 0;
  while (t < limit) {
    const gap = o.y + d.y * t - terrainY(o.x + d.x * t, o.z + d.z * t);
    if (gap < 0.003) return t;
    t += Math.max(0.1, gap / closing);
  }
  return limit;
}
