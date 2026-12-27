// The battle pass's camo patterns, worked out pixel by pixel from noise that wraps at the edges, so they tile without a
// seam. Each is (u, v, colours) -> colour, with u and v from 0 to 1. Pure maths, no canvas: skins.js puts them on one.
const h = (i, j, s) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// value noise on a lattice of nx by ny cells that repeats after one tile
function noise(u, v, nx, ny, s) {
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy);
  const i0 = mod(i, nx), i1 = mod(i + 1, nx), j0 = mod(j, ny), j1 = mod(j + 1, ny), p = h(i0, j0, s), q = h(i0, j1, s);
  return (p + (h(i1, j0, s) - p) * a) * (1 - b) + (q + (h(i1, j1, s) - q) * a) * b;
}
function fbm(u, v, nx, ny, s, oct = 4) { let t = 0, a = 0.5, w = 0; for (let o = 0; o < oct; o++) { t += a * noise(u, v, nx, ny, s + o * 17); w += a; a *= 0.5; nx *= 2; ny *= 2; } return t / w; }
// the nearest points of a jittered grid: [distance, distance to the second, the cell's own random number, its centre]
function cells(u, v, n, s, ax = 1, ay = 1) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let d1 = 9, d2 = 9, id = 0, cu = 0, cv = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const ci = mod(i + a, n), cj = mod(j + b, n), px = i + a + h(ci, cj, s), py = j + b + h(ci, cj, s + 1), d = Math.hypot((px - x) * ax, (py - y) * ay);
    if (d < d1) { d2 = d1; d1 = d; id = h(ci, cj, s + 2); cu = px / n; cv = py / n; } else if (d < d2) d2 = d;
  }
  return [d1, d2, id, cu, cv];
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], lit = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// lines of equal height, like a map's: 1 on a line, fading to 0 beside it. w: how wide, in steps
const line = (f, w) => { const d = Math.abs(f - Math.round(f)); return 1 - sm(w * 0.5, w, d); };
const cloth = (u, v) => 0.93 + 0.1 * noise(u, v, 128, 128, 5) + 0.04 * noise(u, v, 32, 32, 6); // a little grain, so nothing looks printed

export const PATTERNS = {
  // brushed layers that follow the slope, dark branches over the top
  ridge(u, v, c) {
    const a = u + (fbm(u, v, 4, 4, 1) - 0.5) * 0.22, b = v + (fbm(u, v, 4, 4, 2) - 0.5) * 0.16; let o = c[0];
    if (fbm(a, b, 3, 5, 11) > 0.53) o = c[1]; if (fbm(a, b, 3, 6, 23) > 0.585) o = c[2]; if (fbm(a, b, 4, 7, 37) > 0.6) o = c[4];
    if (Math.abs(fbm(a, b, 3, 6, 51, 5) - 0.5) < 0.018 + 0.05 * sm(0.5, 0.7, noise(u, v, 4, 4, 9))) o = c[3];
    return lit(o, cloth(u, v));
  },
  // squares of two sizes: broad shapes with their edges broken up
  marsh(u, v, c) {
    const q = 72, a = Math.floor(u * q) / q, b = Math.floor(v * q) / q, n = h(Math.floor(u * q), Math.floor(v * q), 3) * 0.1 - 0.05; let o = c[0];
    if (fbm(a, b, 3, 4, 5) + n > 0.52) o = c[1]; if (fbm(a, b, 4, 6, 15) + n * 1.2 > 0.585) o = c[2]; if (fbm(a, b, 5, 8, 27) + n * 1.4 > 0.625) o = c[3];
    return lit(o, cloth(u, v));
  },
  // standing reeds, dark water between the stems
  reed(u, v, c) {
    const a = u + (noise(u, v, 3, 3, 1) - 0.5) * 0.09; let o = mix(c[4], c[3], fbm(a, v, 8, 3, 2));
    for (const [n, k, t, s] of [[24, 0, 0.46, 3], [32, 2, 0.55, 4], [44, 1, 0.62, 5], [64, 5, 0.75, 6]]) { const lean = a + (noise(u, v, 6, 2, s + 40) - 0.5) * 0.05, f = noise(lean, v, n, 3, s * 9), x = mod(lean * n, 1); if (f > t) o = lit(c[k], 0.78 + 0.34 * Math.sin(x * Math.PI)); }
    return lit(o, cloth(u, v));
  },
  // broken stone, each piece its own grey with a shadow under its edge
  scree(u, v, c) {
    const a = u + (noise(u, v, 24, 24, 3) - 0.5) * 0.02, b = v + (noise(u, v, 24, 24, 4) - 0.5) * 0.02, [d1, d2, id, cu, cv] = cells(a, b, 11, 7, 1, 1.5), [e1, e2, k] = cells(a, b, 30, 19);
    const big = fbm(u, v, 3, 3, 8) > 0.45, e = big ? d2 - d1 : e2 - e1, i = big ? id : k, up = big ? (b - cv) * 11 : 0;
    return lit(c[Math.floor(i * 5)], (0.8 + 0.2 * noise(u, v, 48, 48, 2) - up * 0.16) * (0.42 + 0.58 * sm(0.02, 0.13, e)) * 1.08);
  },
  // burnt ground under falling ash
  ashfall(u, v, c) {
    const a = u + (fbm(u, v, 5, 5, 1) - 0.5) * 0.16, f = fbm(a, v, 4, 5, 6), o = mix(mix(c[0], c[1], sm(0.46, 0.5, f)), c[2], sm(0.575, 0.6, fbm(a, v, 5, 7, 21))), [d, , id] = cells(u, v, 34, 31), [g, , k] = cells(u, v, 80, 61);
    const fall = fbm(u, v, 4, 4, 44), ash = (id > 0.72 - fall * 0.5 ? 1 - sm(0.12, 0.26, d) : 0) + (k > 0.62 ? 0.55 * (1 - sm(0.16, 0.34, g)) : 0);
    return lit(mix(o, c[3], Math.min(1, ash) * 0.85), cloth(u, v));
  },
  // the hills before sunrise: height lines catching the first of the sun
  firstlight(u, v, c) {
    const a = u + (noise(u, v, 4, 4, 3) - 0.5) * 0.12, f = fbm(a, v, 3, 3, 4, 3), o = mix(mix(c[0], c[1], sm(0.47, 0.5, fbm(a, v, 4, 5, 12))), c[2], sm(0.56, 0.58, fbm(a, v, 5, 6, 29))), sun = sm(0.42, 0.68, noise(u, v, 3, 3, 77));
    const l = line(f * 17, 0.13), glow = line(f * 17, 0.42) * 0.22; return mix(lit(o, cloth(u, v)), mix(lit(c[3], 0.55), c[4], sun), Math.min(1, l * (0.3 + 0.7 * sun) + glow * sun));
  },
  // sprayed on through a net: soft edges, with the net's knots left bare
  rattle(u, v, c) {
    const n = 13, a = u + (noise(u, v, 5, 5, 2) - 0.5) * 0.03, b = v + (noise(u, v, 5, 5, 3) - 0.5) * 0.03, x = Math.abs(mod((a + b) * n, 1) - 0.5) * 2, y = Math.abs(mod((a - b) * n, 1) - 0.5) * 2, hole = sm(0.12, 0.42, Math.min(1 - x, 1 - y));
    const s1 = sm(0.4, 0.58, fbm(u, v, 3, 4, 8)), s2 = sm(0.5, 0.66, fbm(u, v, 4, 5, 19)), s3 = sm(0.56, 0.7, fbm(u, v, 5, 4, 41)), dust = 0.92 + 0.16 * h(Math.floor(u * 256), Math.floor(v * 256), 4);
    return lit(mix(mix(mix(c[0], c[3], s3 * 0.8), c[1], s1 * (0.25 + 0.75 * hole)), c[2], s2 * hole * 0.9), dust);
  },
  // heavy nylon: every other thread goes under
  weave(u, v, c) {
    const n = 48, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), over = (i + j) & 1, fx = x - i, fy = y - j, s = over ? Math.sin(fx * Math.PI) * (0.72 + 0.28 * Math.sin(fy * Math.PI)) : Math.sin(fy * Math.PI) * (0.72 + 0.28 * Math.sin(fx * Math.PI));
    const o = mix(mix(c[0], c[1], sm(0.42, 0.6, fbm(u, v, 3, 3, 5))), c[2], sm(0.5, 0.68, fbm(u, v, 4, 4, 13))); return lit(o, (0.42 + 0.66 * s) * (over ? 1.06 : 0.92) * (0.9 + 0.2 * h(mod(i, n), over ? 1 : mod(j, n), 8)));
  },
  // spots that crowd together into shapes and thin out between them
  dapple(u, v, c) {
    let o = c[0];
    for (const [n, k, t, nx, s, r] of [[30, 4, 0.55, 5, 3, 0.62], [30, 3, 0.56, 4, 14, 0.66], [32, 1, 0.5, 3, 25, 0.72], [34, 2, 0.56, 4, 36, 0.7]]) { const [d, , id, cu, cv] = cells(u, v, n, s), f = fbm(cu, cv, nx, nx, s + 5); if (f + (id - 0.5) * 0.12 > t && d < r * (0.62 + id * 0.5)) o = c[k]; }
    return lit(o, cloth(u, v));
  },
  // hard-edged shards, with a fine rain of strokes across them
  shear(u, v, c) {
    const a = u + v, b = v - u, x = Math.floor(mod(a * 5 + 0.7 * Math.abs(mod(b * 4, 2) - 1) * 2, 10)), k = cells(u + Math.abs(mod(v * 6, 2) - 1) * 0.07, v + Math.abs(mod(u * 4, 2) - 1) * 0.1, 5, 6, 1.6, 0.9), i = Math.floor(k[2] * 4), m = h(x, i, 5) > 0.55 ? (i + 1) % 4 : i;
    const st = h(Math.floor(u * 90), Math.floor((v + h(Math.floor(u * 90), 1, 2)) * 9) % 9, 7) > 0.86 && mod(u * 90, 1) < 0.5; return lit(c[st ? 2 : m], cloth(u, v) * (st ? 0.95 : 1));
  },
  // an old field map: contours, woods, a grid and a route in red pencil
  maproom(u, v, c) {
    const a = u + (noise(u, v, 5, 5, 1) - 0.5) * 0.06, f = fbm(a, v, 3, 3, 6, 4) * 26, i = Math.round(f); let o = lit(c[0], 0.9 + 0.16 * fbm(u, v, 6, 6, 9)); o = mix(o, c[2], 0.55 * sm(0.55, 0.57, fbm(a, v, 4, 4, 33)));
    o = mix(o, c[1], line(f, i % 5 ? 0.16 : 0.3) * (i % 5 ? 0.6 : 0.95)); const g = Math.min(mod(u * 4, 1), mod(v * 4, 1)); if (g < 0.018) o = mix(o, [40, 52, 60], 0.45);
    const y = 0.5 + 0.16 * Math.sin(u * 6.2832) + 0.05 * Math.sin(u * 18.85); if (Math.abs(v - y) < 0.009 && mod(u * 16, 1) < 0.68) o = c[3]; return o;
  },
  // old paint giving way to rust
  salvage(u, v, c) {
    const a = u + (fbm(u, v, 10, 10, 1) - 0.5) * 0.1, f = fbm(a, v, 3, 3, 7, 5), fine = fbm(u, v, 24, 24, 5, 3), rust = mix(mix(c[1], c[2], sm(0.35, 0.6, fine)), c[3], sm(0.6, 0.75, fbm(u, v, 18, 18, 15, 3))), e = sm(0.515, 0.525, f);
    const paint = lit(c[0], (0.9 + 0.18 * fbm(u, v, 6, 6, 3)) * (1 - 0.35 * sm(0.485, 0.515, f)) + (f > 0.505 && f < 0.515 ? 0.22 : 0)), chip = fbm(u, v, 30, 30, 71, 2) > 0.72 ? 1 : 0; return mix(mix(paint, rust, e), c[2], chip * 0.6 * (1 - e));
  },
  // bare steel tumbled with stones: soft mottling and scratches every way
  stonewash(u, v, c) {
    let s = 0; for (const [p, q, k] of [[1, 2, 3], [3, -1, 4], [2, 3, 5], [-1, 3, 6], [4, 1, 7]]) { const n = noise(p * u + q * v, q * u - p * v, 70, 5, k); s += sm(0.84, 0.94, n) * (k % 2 ? 1 : -0.8); }
    return lit(mix(mix(c[0], c[1], sm(0.4, 0.7, fbm(u, v, 5, 5, 2))), c[2], Math.max(0, s) * 0.75), (0.94 + 0.14 * fbm(u, v, 40, 40, 8, 2)) * (1 + Math.min(0, s) * 0.3));
  },
  // colours that heat leaves in steel: straw, purple, then blue
  casehard(u, v, c) {
    const a = u + (fbm(u, v, 3, 3, 1) - 0.5) * 0.5, b = v + (fbm(u, v, 3, 3, 2) - 0.5) * 0.5, f = sm(0.2, 0.8, fbm(a, b, 3, 3, 9)) * 4.6, L = [c[4], c[1], c[1], c[2], c[3], c[0]], i = Math.min(4, Math.floor(f));
    return lit(mix(L[i], L[i + 1], sm(0.1, 0.9, f - i)), 0.86 + 0.3 * fbm(a, b, 14, 14, 4, 3) + 0.1 * noise(u, v, 90, 6, 3));
  },
  // folded steel, etched to show the layers
  layered(u, v, c) {
    const w = fbm(u, v, 3, 3, 3, 3), k = cells(u, v, 4, 8)[0], f = v * 14 + w * 9 + Math.sin(k * 5) * 0.9, t = 0.5 + 0.5 * Math.sin(f * 6.2832), g = 0.5 + 0.5 * Math.sin(f * 18.85 + 1);
    return lit(mix(mix(c[2], c[1], sm(0.1, 0.6, t)), c[0], sm(0.55, 0.95, t) * (0.65 + 0.35 * g)), 0.92 + 0.14 * noise(u, v, 110, 12, 6));
  },
  // charred crust, still burning in the cracks
  cinder(u, v, c) {
    const a = u + (fbm(u, v, 8, 8, 1) - 0.5) * 0.09, b = v + (fbm(u, v, 8, 8, 2) - 0.5) * 0.09, [d1, d2, id] = cells(a, b, 6, 5), [e1, e2] = cells(a, b, 15, 9), heat = sm(0.3, 0.72, fbm(u, v, 3, 3, 12)), e = Math.min(d2 - d1, (e2 - e1) * 1.5 + 0.06 + (1 - heat) * 0.2);
    const crust = lit(mix(c[0], c[1], id), 0.7 + 0.75 * fbm(u, v, 26, 26, 7, 3)), glow = 1 - sm(0.01, 0.2, e), core = 1 - sm(0.0, 0.055, e); return mix(mix(crust, lit(c[2], 0.35 + 0.65 * heat), glow * (0.25 + 0.6 * heat)), mix(c[2], c[3], heat), core * (0.35 + 0.65 * heat));
  },
};
const rgb = x => [parseInt(x.slice(1, 3), 16), parseInt(x.slice(3, 5), 16), parseInt(x.slice(5, 7), 16)];
// a whole tile, S by S, into an RGBA array
export function paintPattern(name, colors, S, out) {
  const f = PATTERNS[name], c = colors.map(rgb);
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k += 4) { const p = f(x / S, y / S, c); out[k] = Math.min(255, p[0]); out[k + 1] = Math.min(255, p[1]); out[k + 2] = Math.min(255, p[2]); out[k + 3] = 255; }
  return out;
}
