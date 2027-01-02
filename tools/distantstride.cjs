// node tools/teammatch.cjs --stride [--high]
const assert = require('node:assert/strict');
module.exports = async (host, viewer, wait) => {
  await host.evaluate(() => { qa.advance(35); qa.send(); });
  await viewer.evaluate(() => qa.advance(35));
  await wait(viewer, () => !!qa.other().mesh.userData.model);
  // Use the connected opponent and replay fixed-rate targets synchronously,
  // so browser scheduling and relay jitter cannot change the sample phase.
  assert.equal(await viewer.evaluate(() => __spud.quality().name), process.argv.includes('--high') ? 'high' : 'low');
  const rows = await viewer.evaluate(() => {
    const e = qa.other(), u = e.mesh.userData, m = u.model, g = qa.game;
    const rows = [], slow = __spud.quality().slow;
    g.camera.position.set(0, 1.6, 0);
    g.camera.rotation.set(0, 0, 0);
    g.camera.fov = 75;
    g.camera.updateProjectionMatrix();
    g.tick(0, false); // refresh the culling frustum, then restore the distance reference
    g.camera.position.set(0, 1.6, 0);
    g.camera.fov = 75;
    for (const distance of [7, slow * 1.4, slow * 2.2]) {
      for (const [speed, interval, offset] of [[6.6, 2, 0], [9.4, 2, 0], [9.4, 3, 0], [9.4, 3, 1], [9.4, 3, 2]]) {
        const dt = 1/60;
        e.pos.set(-speed, 0, -distance);
        e.target.copy(e.pos);
        e.yaw = e.tyaw = speed > 8 ? -Math.PI/2 : 0;
        e.vel.set(0, 0, 0);
        u.bob = 0;
        g.poseSoldier(e, 0);
        const ankle = () => m.bones.LeftFoot.getWorldPosition(e.pos.clone());
        let last = ankle(), maxJump = 0, slide = 0, contacts = 0, poses = 0, minSprint = 1;
        for (let i = 1; i <= 108; i++) {
          if ((i + offset) % interval === 0) e.target.x = speed * (i*dt - 1);
          qa.sync.updateRemotes(dt);
          const foot = ankle();
          if (i > 48) {
            if (!u.poseN) poses++;
            minSprint = Math.min(minSprint, m.s.spr);
            maxJump = Math.max(maxJump, foot.distanceTo(last));
            if (foot.y < .155 && last.y < .155) {
              slide += Math.abs(foot.x-last.x);
              contacts++;
            }
          }
          last = foot;
        }
        for (let i = 0; i < 45; i++) qa.sync.updateRemotes(dt);
        const expected = distance < slow ? 60 : distance < slow*2 ? 30 : 20;
        rows.push({ distance, speed, interval, offset, expected, poses, minSprint,
          maxJump, drift: slide/contacts, amp: m.s.amp, height: ankle().y, sprint: m.s.spr, contacts });
      }
    }
    return rows;
  });
  for (const r of rows) {
    const label = JSON.stringify(r);
    assert.equal(r.poses, r.expected, label);
    assert.ok(r.speed > 8 ? r.minSprint > .95 : r.minSprint < .001, label);
    assert.ok(r.contacts > 3 && r.drift < .055 && r.maxJump < .33, label);
    assert.ok(r.amp < .02 && r.sprint < .01 && Math.abs(r.height - .14) < .01, label);
  }
  console.log(rows.length, 'runs, max ankle step', Math.max(...rows.map(r => r.maxJump)),
    'worst mean low ankle drift', Math.max(...rows.map(r => r.drift)));
  const transitions = await viewer.evaluate(() => {
    const e = qa.other(), u = e.mesh.userData, g = qa.game;
    const slow = __spud.quality().slow;
    const dt = 1/60;
    e.pos.set(0, 0, -slow*2.2);
    e.vel.set(0, 0, -9.4);
    e.yaw = 0;
    g.poseSoldier(e, 0);
    const move = frames => {
      for (let i = 0; i < frames; i++) {
        e.pos.addScaledVector(e.vel, dt);
        g.poseSoldier(e, dt);
      }
      return u.model.legInterval;
    };
    const far = move(60), sprint = u.model.s.spr;
    e.shotAt = g.now;
    move(24);
    const fired = u.model.s.spr;
    // Bring the same runner toward the camera through both distance thresholds.
    e.yaw = Math.PI;
    e.vel.z = 9.4;
    const approach = [];
    while (e.pos.z < -slow*.8) {
      const interval = move(1);
      if (interval !== approach.at(-1)) approach.push(interval);
    }
    return { far, sprint, fired, approach };
  });
  assert.equal(transitions.far, 3);
  assert.ok(transitions.sprint > .95 && transitions.fired < .05, JSON.stringify(transitions));
  assert.deepEqual(transitions.approach, [3, 2, 0]);
  // Cross each boundary, then hover on it with small position corrections.
  const changes = await viewer.evaluate(() => {
    const e = qa.other(), m = e.mesh.userData.model, g = qa.game;
    const { near, far, slow } = __spud.quality();
    const levels = [];
    const sample = (distance, fov = 75) => {
      g.camera.fov = fov;
      e.pos.set(0, 0, -Math.sqrt(distance ** 2 - 1.6 ** 2));
      g.poseSoldier(e, 1/60);
      if (!m.lods.every((list, i) => list.length && list.every(o => o.visible === (i === m.lod))))
        throw Error('incomplete soldier mesh');
      return [m.lod, e.mesh.userData.poseTier + 1];
    };
    e.vel.set(6, 0, 0);
    for (const [edge, key] of [[near,0], [far,0], [slow,1], [slow*2,1]]) {
      const sequence = [];
      for (const side of [-1, 1, -1]) {
        for (let i = 0; i < 36; i++) {
          const value = sample(edge + (i < 6 ? side * .85 : i%2 ? .1 : -.1))[key];
          if (sequence.at(-1) !== value) sequence.push(value);
        }
      }
      levels.push(sequence);
    }
    levels.push([75, 10, 75].map(fov => sample(far + 1, fov)[0]));
    return levels;
  });
  console.log('Mesh and stride transitions, scope', changes.map(a => a.length));
  assert.deepEqual(changes, [[0,1,0], [1,2,1], [1,2,1], [2,3,2], [2,0,2]]);
  const cost = await viewer.evaluate(async () => {
    const { blendLegs } = await import('/soldier.js');
    const model = qa.other().mesh.userData.model;
    // Alternate targets to exercise actual slerps. Include both solved and skipped frames.
    const axis = qa.other().pos.clone().set(1, 0, 0);
    const results = [];
    for (let round = 0; round < 7; round++) {
      const t = performance.now();
      for (let i = 0; i < 12000; i++) {
        if (i % 3 === 0) for (const leg of model.legs) leg.q.setFromAxisAngle(axis, i % 2 ? .45 : -.45);
        blendLegs(model, 3, i % 3 === 0);
      }
      results.push((performance.now() - t) * 1000 / 12000);
    }
    blendLegs(model, 0, false);
    return results.sort((a,b) => a-b)[3];
  });
  console.log('Leg blend benchmark (us per actor frame)', cost);
};
