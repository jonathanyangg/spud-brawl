// A map seen from above, drawn from its real walls and roofs: lighter the higher they are, with their shadows, the
// stairs and which way they climb, and the jump pads. The minimap and the full map cut their pictures from this.
import { LIMIT, PADS, STAIRS, boxes } from './world.js';
import { clamp } from './util.js';

const T = { ground: '#1a2127', low: '#333d45', mid: '#4f5d67', high: '#71818c', top: '#94a5b0', line: '#0a0e12', shadow: 'rgba(0,0,0,.42)', stair: '#d5e2ea', grid: 'rgba(190,215,232,.07)', pad: '#6cc0ff' };
// north (-z) is up. The canvas carries k (pixels a metre) and at(v), where a coordinate sits on it
export function drawMap() {
  const px = clamp(Math.round(LIMIT * 26), 900, 1900), c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'), H = LIMIT + 1, k = px / (2 * H), X = v => (v + H) * k, line = Math.max(1, k * 0.09);
  g.fillStyle = T.ground; g.fillRect(0, 0, px, px); g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = T.grid; g.lineWidth = line * 0.7; g.beginPath(); for (let v = -Math.floor(H / 10) * 10; v < H; v += 10) { g.moveTo(X(v), 0); g.lineTo(X(v), px); g.moveTo(0, X(v)); g.lineTo(px, X(v)); } g.stroke();
  const area = b => (b.max.x - b.min.x) * (b.max.z - b.min.z), levels = new Map();
  for (const b of boxes) { if (b.dyn || b.max.y < 0.3 || area(b) > H * H * 1.4) continue; const q = Math.round(b.max.y * 2) / 2; if (!levels.has(q)) levels.set(q, []); levels.get(q).push(b); }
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
  c.k = k; c.at = X; return c;
}
