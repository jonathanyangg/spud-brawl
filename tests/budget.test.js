import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Q, setQuality, settleFrames, watchFrames } from '../public/quality.js';
import { indexBoxes } from '../public/collision.js';

test('Auto avoids loading high-cost effects on software WebGL and honours manual choices', () => {
  setQuality('auto', true);
  assert.deepEqual([Q.auto, Q.name, Q.maps, Q.shadow], [true, 'performance', false, 0]);
  setQuality('high', true);
  assert.deepEqual([Q.auto, Q.name, Q.maps, Q.shadow], [false, 'high', true, 2048]);
  setQuality('auto', false);
  assert.equal(Q.name, 'medium');
});

test('Auto preserves lighting for small overruns, recovers gradually and backs off after a failed increase', () => {
  const run = (fps, seconds) => { for (let i = 0; i < fps * seconds; i++) watchFrames(1 / fps); };
  setQuality('auto');
  run(60, 3);
  assert.equal(Q.scale, 1);
  run(50, 1.6);
  assert.deepEqual([Q.name, Q.scale, Q.shadow], ['medium', 0.9, 1024]);
  settleFrames();
  run(60, 7);
  assert.equal(Q.scale, 1);
  run(50, 1.6);
  assert.equal(Q.scale, 0.9);
  run(60, 10);
  assert.equal(Q.scale, 0.9);
  run(60, 26);
  assert.equal(Q.scale, 1);
  run(20, 2);
  assert.equal(Q.name, 'performance');
  for (const tier of ['high', 'medium', 'low', 'performance']) {
    setQuality(tier);
    run(30, 4);
    assert.deepEqual([Q.name, Q.scale], [tier, 1]);
  }
});

// Independent reference, including rays parallel to slab boundaries and starts inside a box.
function linear(list, o, d, limit) {
  for (const b of list) {
    let start = 0, end = Infinity;
    for (const a of 'xyz') {
      if (Math.abs(d[a]) < 1e-9) {
        if (o[a] < b.min[a] || o[a] > b.max[a]) { end = -1; break; }
      } else {
        const u = (b.min[a]-o[a])/d[a], v = (b.max[a]-o[a])/d[a];
        start = Math.max(start, Math.min(u,v));
        end = Math.min(end, Math.max(u,v));
      }
    }
    if (start <= end && start < limit) limit = start;
  }
  return limit;
}
test('indexed collisions match full scans and include moving vehicles', () => {
  let seed = 392;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const point = () => ({ x: rand() * 100 - 50, y: rand()*10, z: rand() * 100 - 50 });
  const boxes = Array.from({ length: 160 }, () => {
    const min = point();
    return { min, max: {x: min.x + rand()*12, y: min.y + 3, z: min.z + rand()*8} };
  });
  const tree = indexBoxes(boxes);
  for (let i = 0; i < 2500; i++) {
    const p = i < boxes.length ? boxes[i].min : point();
    const d = {x:i%2 ? 0 : rand()-.5, y:i%3 ? -1 : 0, z:i%5 ? rand()-.5 : 0};
    const limit = rand()*100;
    assert.equal(tree.ray(p,d,limit), linear(boxes,p,d,limit));
    const close = b => p.x >= b.min.x-1.6 && p.x <= b.max.x+1.6 && p.z >= b.min.z-1.6 && p.z <= b.max.z+1.6;
    assert.deepEqual(tree.nearby(p).filter(close),boxes.filter(close));
  }
  const car = {min:{x:60,y:0,z:0},max:{x:65,y:2,z:4}};
  boxes.push(car);
  const o = {x:64,y:5,z:2}, d = {x:0,y:-1,z:0};
  assert.ok(tree.nearby(o).includes(car));
  assert.equal(tree.ray(o,d,100),3);
  car.max.y = 1;
  assert.equal(tree.ray(o,d,100),4);
  boxes.pop();
  assert.equal(tree.ray(o,d,100),100);
});
