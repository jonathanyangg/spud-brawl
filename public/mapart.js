// A map seen from above, drawn from its real walls and roofs: lighter the higher they are, with their shadows, the
// stairs and which way they climb, and the jump pads. The minimap and the full map cut their pictures from this.
import { LIMIT, PADS, STAIRS, boxes, currentMap, groundAt } from './world.js';
import { shore } from './maps/ridge.js';
import { clamp } from './util.js';

const T = { ground: '#1a2127', low: '#333d45', mid: '#4f5d67', high: '#71818c', top: '#94a5b0', line: '#0a0e12', shadow: 'rgba(0,0,0,.42)', stair: '#d5e2ea', grid: 'rgba(190,215,232,.07)', pad: '#6cc0ff' };

// The same cross sections used for the playable boundary. Leave the clip in place
// for structures so the coast stays legible even under the shadows of high walls.
function islandRelief(g, X, k) {
  g.beginPath();
  for (const [z, west] of shore) g.lineTo(X(west), X(z));
  for (let i = shore.length - 1; i >= 0; i--) g.lineTo(X(shore[i][2]), X(shore[i][0]));
  g.closePath();
  g.strokeStyle = '#225567'; g.lineWidth = 4 * k; g.stroke();
  g.strokeStyle = '#80a9ae'; g.lineWidth = k; g.stroke();
  g.clip();
  // Draw contour bands in horizontal runs, once when the map is loaded.
  const bands = ['#202c2e', '#273434', '#2e3c39', '#35443e', '#3c4b43'];
  const band = (x, z) => Math.min(bands.length - 1, Math.floor(groundAt(x, z) / 2));
  for (let z = shore[0][0]; z < shore[shore.length - 1][0]; z++) {
    let start = -LIMIT, level = band(start, z);
    for (let x = start + 1; x <= LIMIT; x++) {
      const next = band(x, z);
      if (next === level && x < LIMIT) continue;
      g.fillStyle = bands[level]; g.fillRect(X(start), X(z), (x - start) * k + 1, k + 1);
      start = x; level = next;
    }
  }
}
// north (-z) is up. The canvas carries k (pixels a metre) and at(v), where a coordinate sits on it
export function drawMap() {
  const px = clamp(Math.round(LIMIT * 26), 900, 1900), c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'), H = LIMIT + 1, k = px / (2 * H), X = v => (v + H) * k, line = Math.max(1, k * 0.09);
  const island = currentMap === 'rock';
  g.fillStyle = island ? '#0d2433' : T.ground; g.fillRect(0, 0, px, px); g.lineJoin = g.lineCap = 'round';
  if (island) { g.save(); islandRelief(g, X, k); }
  g.strokeStyle = T.grid; g.lineWidth = line * 0.7; g.beginPath(); for (let v = -Math.floor(H / 10) * 10; v < H; v += 10) { g.moveTo(X(v), 0); g.lineTo(X(v), px); g.moveTo(0, X(v)); g.lineTo(px, X(v)); } g.stroke();
  const area = b => (b.max.x - b.min.x) * (b.max.z - b.min.z), levels = new Map();
  for (const b of boxes) {
    const y = b.max.y - (b.base ?? 0);
    if (b.dyn || y < 0.3 || area(b) > H * H * 1.4) continue;
    const q = Math.round(y * 2) / 2;
    if (!levels.has(q)) levels.set(q, []);
    levels.get(q).push(b);
  }
  const rects = (bs, s = 0) => { g.beginPath(); for (const b of bs) g.rect(X(b.min.x) + s, X(b.min.z) + s, Math.max(1, (b.max.x - b.min.x) * k), Math.max(1, (b.max.z - b.min.z) * k)); };
  for (const [h, bs] of [...levels].sort((a, b) => a[0] - b[0])) {
    g.fillStyle = T.shadow; rects(bs, Math.min(h, 9) * 0.16 * k); g.fill();
    g.strokeStyle = T.line; g.lineWidth = line * 2; rects(bs); g.stroke(); // touching boxes of one height merge into one outline
    g.fillStyle = h < 1.3 ? T.low : h < 3.6 ? T.mid : h < 6.5 ? T.high : T.top; rects(bs); g.fill();
  }
  g.strokeStyle = T.stair; g.lineWidth = line; g.beginPath(); // stairs: treads and an arrow pointing up
  for (const s of STAIRS) {
    if (s.pad) continue; const [ax, az] = s.foot, [bx, bz] = s.top, L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, W = 0.7;
    for (let d = 0; d < L; d += 0.6) { const x = ax + ux * d, z = az + uz * d; g.moveTo(X(x - uz * W), X(z + ux * W)); g.lineTo(X(x + uz * W), X(z - ux * W)); }
    g.moveTo(X(ax), X(az)); g.lineTo(X(bx), X(bz)); for (const q of [1, -1]) { g.moveTo(X(bx), X(bz)); g.lineTo(X(bx - ux * 0.8 - uz * 0.5 * q), X(bz - uz * 0.8 + ux * 0.5 * q)); }
  }
  g.stroke();
  g.strokeStyle = T.pad; g.lineWidth = line * 1.7; for (const p of PADS) { g.beginPath(); g.arc(X(p.x), X(p.z), 0.9 * k, 0, 7); g.stroke(); }
  if (island) g.restore();
  c.k = k; c.at = X; return c;
}
