// node tools/bake.mjs drydock   or   node tools/bake.mjs rock
// Run again after changing map geometry, dressings or sunlight. No GPU required.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { world, separateFaces, V3 } from '../public/kit.js';
import { layout } from '../public/lightmap.js';
import { LOOKS } from '../public/looks.js';

const name = process.argv[2];
if (!['drydock', 'rock'].includes(name)) throw Error('Choose drydock or rock');
const ctx = new Proxy({}, { get: () => () => ctx, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const map = (await import('../public/maps/' + name + '.js')).default();
separateFaces();
const { faces, width, height } = layout(name);
const count = width * height;
console.log(name, width, height, faces.length, 'faces');
if (height > 4096 || faces.some(f => f.w > width)) throw Error('Reduce sample density');
const ridge = faces.find(f => f.ridge);
if (ridge) {
  const { terrainY } = await import('../public/maps/ridge.js');
  ridge.heights = new Float32Array(ridge.w * ridge.h);
  for (let j = 0; j < ridge.h; j++) for (let i = 0; i < ridge.w; i++) {
    ridge.heights[j * ridge.w + i] = terrainY(-96 + 192 * i / (ridge.w - 1), -96 + 192 * j / (ridge.h - 1));
  }
}

// Use the actual visible silhouettes, including the crane's braces and tree crowns.
const vertices = [], triangles = [], point = new V3();
world.traverseVisible(o => {
  if (!o.isMesh || !o.castShadow && !o.userData.ridge || o.material.transparent) return;
  const g = o.geometry, p = g.attributes.position, offset = vertices.length / 3;
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
    vertices.push(point.x, point.y, point.z);
  }
  for (let i = 0; i < (g.index?.count ?? p.count); i++) triangles.push(3 * (offset + (g.index ? g.index.getX(i) : i)));
});

const size = name === 'rock' ? 4096 : 2688;
const resolution = size / (name === 'rock' ? 278 : 130);
const depth = new Float32Array(size * size);
const projected = new Float64Array(vertices.length);

// Orthographic depth buffer looking back along the light direction.
function rasterize(right, up, light) {
  depth.fill(-Infinity);
  const p = projected;
  for (let i = 0; i < vertices.length; i += 3) {
    point.fromArray(vertices, i);
    p[i] = right.dot(point) + size / 2;
    p[i + 1] = up.dot(point) + size / 2;
    p[i + 2] = light.dot(point);
  }
  for (let k = 0; k < triangles.length; k += 3) {
    const a = triangles[k], b = triangles[k + 1], c = triangles[k + 2];
    const x = p[a], y = p[a + 1], z = p[a + 2];
    const bx = p[b] - x, by = p[b + 1] - y, bz = p[b + 2] - z;
    const cx = p[c] - x, cy = p[c + 1] - y, cz = p[c + 2] - z;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-7) continue;
    const x0 = Math.max(0, Math.ceil(x + Math.min(0, bx, cx))), x1 = Math.min(size - 1, x + Math.max(0, bx, cx));
    const y0 = Math.max(0, Math.ceil(y + Math.min(0, by, cy))), y1 = Math.min(size - 1, y + Math.max(0, by, cy));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const s = ((i - x) * cy - (j - y) * cx) / det;
      const t = ((j - y) * bx - (i - x) * by) / det;
      if (s >= 0 && t >= 0 && s + t <= 1) {
        const d = z + s * bz + t * cz, at = j * size + i;
        if (d > depth[at]) depth[at] = d;
      }
    }
  }
}

const sky = new Float32Array(count), sun = new Float32Array(count);
function illuminate(light, direct) {
  const right = new V3(light.z, 0, -light.x).normalize().multiplyScalar(resolution);
  const up = new V3().crossVectors(light, right);
  rasterize(right, up, light);
  const buffer = direct ? sun : sky;
  for (const f of faces) {
    const { normal, a, u, v, w, h, heights } = f;
    const cosine = light.dot(normal);
    if (!direct && cosine <= 0) continue;
    const weight = direct ? 1 : cosine;
    if (!direct) f.weight = (f.weight || 0) + weight;
    // Offset along the normal by one depth pixel to avoid self-shadowing.
    const origin = point.copy(a).addScaledVector(normal, 0.78 / resolution);
    const x = right.dot(origin) + size / 2 + 0.5, y = up.dot(origin) + size / 2 + 0.5, z = light.dot(origin) + 0.025;
    const dx = right.dot(u) / (w - 1), dy = up.dot(u) / (w - 1), dz = light.dot(u) / (w - 1);
    const ex = right.dot(v) / (h - 1), ey = up.dot(v) / (h - 1), ez = light.dot(v) / (h - 1);
    for (let j = 0; j < h; j++) {
      const line = (f.y + j) * width + f.x;
      const X = x + j * ex, Y = y + j * ey, Z = z + j * ez;
      for (let i = 0; i < w; i++) {
        const lift = heights ? heights[j * w + i] : 0;
        const pixel = ((Y + i * dy + lift * up.y) | 0) * size + ((X + i * dx) | 0);
        if (depth[pixel] <= Z + i * dz + lift * light.y) buffer[line + i] += weight;
      }
    }
  }
}

// Fibonacci hemisphere for indirect light, then a narrow disk for soft sun edges.
const ambientSamples = 64, sunSamples = 12;
for (let i = 0; i < ambientSamples; i++) {
  const y = (i + 0.5) / ambientSamples, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  illuminate(new V3(r * Math.cos(a), y, r * Math.sin(a)), false);
}
const [azimuth, elevation] = LOOKS[map.look].light;
for (let i = 0; i < sunSamples; i++) {
  const r = 0.015 * Math.sqrt((i + 0.5) / sunSamples);
  const a = azimuth + Math.cos(i * 2.399963) * r, e = elevation + Math.sin(i * 2.399963) * r;
  illuminate(new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), true);
}

const pixels = Buffer.alloc(count * 3, 255);
for (const { x, y, w, h, weight } of faces) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = (y + j) * width + x + i;
    // Limit smoothing to this chart, including at thin silhouette edges.
    const l = i ? k - 1 : k, r = i + 1 < w ? k + 1 : k;
    const t = j ? k - width : k, b = j + 1 < h ? k + width : k;
    const ao = weight ? (4 * sky[k] + sky[l] + sky[r] + sky[t] + sky[b]) / (8 * weight) : 0;
    pixels[k * 3] = Math.min(255, Math.round(ao * 32) * 8);
    pixels[k * 3 + 1] = Math.round(255 * sun[k] / sunSamples);
  }
}
const output = fileURLToPath(new URL('../public/textures/baked-' + name + '.png', import.meta.url));
const result = await sharp(pixels, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 9 }).toFile(output);
console.log(output, result.size, 'bytes');
