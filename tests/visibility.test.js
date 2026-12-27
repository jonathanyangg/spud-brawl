import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Ray, Vector3 } from 'three';
import {
  collectWalls, prepareVisibility, hidden, cullMatch, restoreMatch, collectBatches, cullWorld, resetBatches,
} from '../public/visibility.js';

const unit = new BoxGeometry();
const camera = () => new PerspectiveCamera(60, 16 / 9, 0.1, 100);
function box(x, y, z, w = 1, h = 1, d = 1, options = {}) {
  const mesh = new Mesh(unit, new MeshBasicMaterial(options));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  return mesh;
}
function prepare(cam, walls, ...size) {
  const world = new Group();
  world.add(...walls);
  collectWalls(world, unit);
  prepareVisibility(cam, ...size);
}
const isHidden = b => hidden(...b.min.toArray(), ...b.max.toArray());
afterEach(() => {
  restoreMatch();
  resetBatches();
  collectBatches(new Group());
  collectWalls(new Group(), unit);
});

test('opaque walls hide only fully covered bounds, preserving gaps, nearer objects and near-plane crossings', () => {
  for (const size of [[], [576, 324], [1920, 1080]]) {
    const cam = camera();
    prepare(cam, [box(-2.25, 0, -5, 4, 5, 0.2), box(2.25, 0, -5, 4, 5, 0.2)], ...size);
    assert.ok(hidden(-4, -1, -11, -3, 1, -10));
    assert.equal(hidden(-4, -1, -11, 1, 1, -10), false, 'slot between walls');
    assert.equal(hidden(7, -1, -11, 10, 1, -10), false, 'peeking round edge');
    assert.equal(hidden(-1.5, -1, -4, -1, 1, -3), false, 'in front');
    assert.equal(hidden(-0.4, -0.1, -2, -0.1, 0.1, -0.05), false, 'near-plane crossing');
    assert.ok(hidden(15, -1, -10, 16, 1, -9), 'entirely offscreen');
    prepare(cam, [box(0, 0, -0.2, 4, 4, 0.3)], ...size);
    assert.equal(hidden(-4, -1, -11, -3, 1, -10), false, 'near-clipped wall cannot occlude');
  }
});

test('invisible, translucent, cutout and rotated boxes do not occlude', () => {
  const cam = camera();
  for (const options of [{ transparent: true }, { visible: false }, { depthWrite: false }, { alphaTest: 0.4 }, { alphaHash: true }]) {
    prepare(cam, [box(0, 0, -5, 10, 10, 0.1, options)]);
    assert.equal(hidden(-1, -1, -11, 1, 1, -10), false, JSON.stringify(options));
  }
  const invisible = box(0, 0, -5, 10, 10, 0.1), rotated = invisible.clone();
  invisible.visible = false;
  rotated.rotation.y = 0.15;
  prepare(cam, [invisible, rotated]);
  assert.equal(hidden(-1, -1, -11, 1, 1, -10), false);
});

// Independent oracle. A single unobstructed ray reaching a target pixel rules
// out culling, including on either side of an opening at an oblique angle.
test('exact and coarse occlusion preserve every sampled sight line through a doorway', () => {
  const targetHit = new Vector3(), wallHit = new Vector3(), width = 96, height = 54;
  for (const size of [[], [width, height]]) {
    let exposed = 0, occluded = 0;
    for (const x of [-4, 0, 4]) {
      const cam = camera();
      cam.position.set(x, 1.5, 1);
      cam.lookAt(0, 0, -10);
      const walls = [box(-3, 0, -5, 5, 5, 0.35), box(3, 0, -5, 5, 5, 0.35), box(0, 2, -5, 1, 1, 0.35)];
      prepare(cam, walls, ...size);
      const bounds = walls.map(w => new Box3().setFromObject(w));
      const samples = [];
      for (let y = 0; y < height; y++) for (let i = 0; i < width; i++) {
        const dir = new Vector3(2 * (i + 0.5) / width - 1, 2 * (y + 0.5) / height - 1, 0);
        const ray = new Ray(cam.position, dir.unproject(cam).sub(cam.position).normalize());
        let depth = Infinity;
        for (const b of bounds) if (ray.intersectBox(b, wallHit)) depth = Math.min(depth, wallHit.distanceToSquared(cam.position));
        samples.push({ ray, depth });
      }
      for (let i = -12; i <= 12; i++) for (const y of [-1, 1, 3]) {
        const b = new Box3().setFromObject(box(i * 0.7, y, -10, 0.9, 1.6, 0.6));
        const visible = samples.some(({ ray, depth }) =>
          ray.intersectBox(b, targetHit) && targetHit.distanceToSquared(cam.position) < depth);
        if (visible) {
          exposed++;
          assert.equal(isHidden(b), false, 'camera x=' + x + ', target=' + [i * 0.7, y]);
        } else if (isHidden(b)) occluded++;
      }
    }
    assert.ok(exposed > 0 && occluded > 0, 'exercise visible and culled cases');
  }
});

test('match and world culling preserve ally tags and restore only temporarily hidden objects', () => {
  const cam = camera(), target = () => box(0, 0, -12);
  prepare(cam, [box(0, 0, -4, 12, 10, 0.2)]);
  const enemy = target(), ally = target(), chute = target(), seat = target(), dead = target();
  const chest = target(), crate = target(), item = target();
  ally.userData.tag = { visible: true };
  enemy.userData.tag = { visible: false };
  dead.visible = false;
  cullMatch([{ mesh: enemy }, { mesh: ally }, { mesh: chute, drop: {} }, { mesh: seat, seated: true }, { mesh: dead }],
    { list: [{ mesh: chest }, { mesh: crate, falling: true }], items: [{ mesh: item, kind: 'gun' }] });
  const world = new Group(), solid = target(), behind = box(0, 0, 5), near = box(0, 0, -0.2);
  const glass = box(0, 0, -12, 1, 1, 1, { transparent: true }), off = box(25, 0, -6), invisible = target();
  invisible.visible = false;
  world.add(solid, behind, near, glass, off, invisible);
  collectBatches(world);
  cullWorld();
  const removed = [enemy, chest, item, solid, behind, off], kept = [ally, chute, seat, crate, near, glass];
  assert.ok(removed.every(o => !o.visible));
  assert.ok(kept.every(o => o.visible));
  restoreMatch();
  assert.ok([...removed, ...kept].every(o => o.visible));
  assert.ok(!dead.visible && !invisible.visible);
});

test('sector culling follows the camera, then restores the original index and full draw range for shadows', () => {
  const cam = camera(), world = new Group();
  const g = new PlaneGeometry(160, 12, 80, 6), mesh = new Mesh(g, new MeshBasicMaterial());
  mesh.position.set(4, 0, -14);
  const original = g.index.array.slice();
  world.add(mesh);
  collectBatches(world);
  const passes = [];
  for (const x of [-38, 45]) {
    cam.position.x = x;
    prepareVisibility(cam);
    cullWorld();
    const n = g.drawRange.count;
    assert.ok(n > 0 && n < original.length && n % 3 === 0);
    const drawn = new Set(g.index.array.subarray(0, n));
    passes.push(drawn);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const p = new Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrixWorld).project(cam);
      if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1) assert.ok(drawn.has(i), 'visible vertex ' + i);
    }
    restoreMatch();
  }
  assert.notDeepEqual(passes[0], passes[1]);
  resetBatches();
  assert.deepEqual(g.index.array, original);
  assert.deepEqual(g.drawRange, { start: 0, count: Infinity });
});
