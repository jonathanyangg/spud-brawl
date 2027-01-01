// node tools/teammatch.cjs --stairs [--high]
const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async (host, viewer, wait) => {
  await host.evaluate(() => { qa.advance(35); qa.send(); });
  await viewer.evaluate(() => qa.advance(35));
  await wait(viewer, () => !!qa.other().mesh.userData.model);
  assert.equal(await viewer.evaluate(() => __spud.quality().name), process.argv.includes('--high') ? 'high' : 'low');
  const { rows, shots, jump, landings, settled } = await viewer.evaluate(capture => {
    const g = qa.game, e = qa.other(), u = e.mesh.userData, m = u.model;
    const rows = [], shots = {};
    const before = g.scene.onAfterRender;
    let renderer;
    g.scene.onAfterRender = r => { renderer = r; };
    qa.draw();
    g.scene.onAfterRender = before;
    const camera = g.camera.clone();
    camera.fov = 42;
    camera.updateProjectionMatrix();
    function snap(name, x, y, z) {
      camera.position.set(x, y, z);
      camera.lookAt(e.pos.x, e.pos.y + .78, e.pos.z);
      renderer.clear();
      renderer.render(g.scene, camera);
      shots[name] = g.canvas.toDataURL().split(',')[1];
    }
    // Replay 30 Hz snapshots from the local movement solver on the connected
    // opponent. Use the six known platform treads as an independent reference.
    const dt = 1/60;
    const stepAt = x => Math.max(0, Math.min(6, Math.floor((x+14)/.8)+1)) * 3.2/6;
    for (const dir of [1, -1]) {
      const p = qa.player;
      p.pos.set(dir === 1 ? -15.5 : -8, dir === 1 ? 0 : 3.2, -12);
      p.vel.set(dir * 4, 0, 0);
      p.onGround = true;
      e.pos.copy(p.pos);
      e.target.copy(p.pos);
      e.yaw = e.tyaw = -dir*Math.PI/2;
      e.vel.set(0,0,0);
      u.bob = m.s.t = 0;
      g.camera.position.set(-12, 2.5, -7);
      g.camera.lookAt(-12, 2, -12);
      g.tick(0, false);
      g.camera.position.set(-12, 2.5, -7);
      g.poseSoldier(e, 0);
      let toeDepth = 0, heelDepth = 0, air = 0, worst = 0, impacts = 0, peak = 0;
      for (let i = 1; i <= 160; i++) {
        if (i === 113) p.vel.x = 0;
        g.moveEntity(p, dt);
        if (!(i % 2)) e.target.copy(p.pos);
        const airborne = e.flightTime;
        qa.sync.updateRemotes(dt);
        if (airborne > .35 && !e.flightTime && e.impact) impacts++;
        if (m.s.air > .3) air++;
        peak = Math.max(peak, m.s.air);
        for (const side of ['Left','Right']) {
          const foot = m.bones[side+'Foot'].getWorldPosition(e.pos.clone());
          const toe = m.bones[side+'ToeBase'].getWorldPosition(e.pos.clone());
          const heel = foot.clone().lerp(toe, -.35); // estimate behind the ankle
          toeDepth = Math.max(toeDepth, stepAt(toe.x) - toe.y);
          heelDepth = Math.max(heelDepth, stepAt(heel.x) - heel.y);
          worst = Math.max(worst, stepAt(foot.x) - foot.y + .14);
        }
        if (capture && [52,62,70].includes(i)) {
          snap((dir === 1 ? 'side' : 'down') + i, e.pos.x-.45, e.pos.y+1.1, -8.2);
          if (dir === 1 && i === 62) snap('front', e.pos.x+3, e.pos.y+3.1, -10);
        }
      }
      rows.push({dir, toeDepth, heelDepth, air, peak, worst, impacts, y:e.pos.y});
    }
    // A real jump on the third tread should still leave and regain contact.
    const p = qa.player;
    p.pos.set(-12, 1.6, -12);
    p.vel.set(0, 0, 0);
    e.pos.copy(p.pos);
    e.target.copy(p.pos);
    g.poseSoldier(e, 0);
    let jump = 0, landings = 0;
    for (let i = 0; i < 130; i++) {
      if (i === 30) p.vel.y = 8.8;
      g.moveEntity(p, dt);
      if (!(i % 2)) e.target.copy(p.pos);
      const flight = e.flightTime;
      qa.sync.updateRemotes(dt);
      jump = Math.max(jump, m.s.air);
      if (flight > .35 && !e.flightTime && e.impact) landings++;
      if (capture && i === 57) snap('jump', -12.45, 4.25, -8.2);
    }
    return { rows, shots, jump, landings, settled: m.s.air };
  }, !!process.env.CAPTURE_DIR);
  if (process.env.CAPTURE_DIR) {
    fs.mkdirSync(process.env.CAPTURE_DIR, { recursive:true });
    for (const [name, data] of Object.entries(shots))
      fs.writeFileSync(process.env.CAPTURE_DIR+'/'+name+'.png', Buffer.from(data, 'base64'));
  }
  console.log(rows, {jump,landings,settled});
  assert.ok(jump > .8 && settled < .05);
  assert.equal(landings, 1);
  for (const row of rows) {
    assert.ok(Math.abs(row.y - (row.dir === 1 ? 3.2 : 0)) < .01);
    assert.equal(row.impacts, 0);
    assert.equal(row.air, 0);
    assert.ok(row.worst < .025 && row.toeDepth < .05 && row.heelDepth < .05);
  }
};
