// Compare map ray distances against the original slab algorithm. Include rays
// starting inside cover or on its faces, and nearly parallel directions.
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
const ctx = new Proxy({}, { get: () => () => ctx, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const kit = await import('../public/kit.js');
const { rayWorld } = await import('../public/cover.js');

function reference(origin, direction, limit) {
  let best = direction.y < -1e-6 ? Math.min(limit, -origin.y / direction.y) : limit;
  outer: for (const { min, max } of kit.boxes) {
    let near = 0, far = Infinity;
    for (const k of 'xyz') {
      if (Math.abs(direction[k]) < 1e-9) {
        if (origin[k] < min[k] || origin[k] > max[k]) continue outer;
      } else {
        const a = (min[k] - origin[k]) / direction[k], b = (max[k] - origin[k]) / direction[k];
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
        if (near > far) continue outer;
      }
    }
    best = Math.min(near, best);
  }
  return best;
}

let seed = 317;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const scene = new Scene();
for (const name of ['depot', 'yard', 'dunes', 'frost', 'stack', 'highrise', 'island']) {
  kit.clearMap(scene);
  (await import(`../public/maps/${name}.js`)).default();
  const samples = [];
  for (let i = 0; i < 1500; i++) {
    const pos = new Vector3((random() * 2 - 1) * kit.LIMIT, random() * 12, (random() * 2 - 1) * kit.LIMIT);
    const dir = new Vector3(random() - .5, random() - .5, random() - .5);
    if (i % 5 === 0) pos.copy(kit.boxes[i % kit.boxes.length].min);
    if (i % 7 === 0) dir.set(0, -1, 0);
    if (i % 11 === 0) dir.set(-1, 0, 1e-12);
    if (i % 13 === 0) dir.set(0, 1e-9, 1);
    dir.normalize();
    const range = [0, .5, 8, 30, 100, Infinity][i % 6];
    const expected = reference(pos, dir, range);
    const actual = rayWorld(pos, dir, range);
    assert.ok(actual === expected || Math.abs(actual - expected) < 1e-9,
      `${name} ray ${i} expected ${expected}, got ${actual}`);
    samples.push([pos, dir, range]);
  }
  if (process.argv.includes('--bench')) {
    const times = [];
    let hits = 0;
    for (let round = 0; round < 7; round++) {
      const start = performance.now();
      for (const [p, d, range] of samples) if (rayWorld(p, d, range) < range) hits++;
      times.push(performance.now() - start);
    }
    console.log(name, times.sort((a, b) => a - b)[3].toFixed(2), 'ms per batch', hits, 'hits across runs');
  } else console.log(name, samples.length, 'rays passed');
}
