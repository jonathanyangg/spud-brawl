// node tools/teammatch.cjs --turn --jitter [--high] [--suppressed | --subsonic]
const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async (host, viewer, wait) => {
  const quiet = process.argv.includes('--suppressed') ? 1 : process.argv.includes('--subsonic') ? 2 : 0;
  await host.evaluate(quiet => {
    qa.advance(65);
    const p = qa.player;
    p.pos.set(3,0,-11.2);
    p.vel.set(0,0,0);
    p.yaw = p.pitch = 0;
    p.guns[p.weapon] = {...__spud.WEAPONS[3], spread:0, kick:0, sup:quiet===1, hush:quiet===2,
      att:quiet===1 ? ['sup'] : quiet===2 ? ['subs'] : []};
    qa.game.refreshVM();
    p.ammo[p.weapon] = 30;
    __spud.keys.KeyW = __spud.keys.ShiftLeft = true;
    qa.send();
  },quiet);
  await viewer.evaluate(async () => {
    qa.advance(65);
    qa.build = (await import('/guns.js')).gunBuild;
    (await import('/audio.js')).initAudio();
    qa.sounds = [];
    qa.T = await import('three');
    const g = qa.game, saved = g.scene.onAfterRender;
    g.scene.onAfterRender = r => { qa.renderer = r; };
    qa.draw();
    g.scene.onAfterRender = saved;
    qa.player.pos.set(5,0,-17);
    qa.player.yaw = .2;
    __spud.keys.KeyD = true;
  });
  await wait(viewer, () => !!qa.other().mesh.userData.model && qa.other().target.x === 3);
  // Step both game loops in 50 ms groups. Wait for each moving snapshot
  // through the jittered relay, so packet order is deterministic on software GL.
  const shots = [], recovery = [];
  let rounds = 0;
  for (let phase=0; phase<54; phase++) {
    const packet = await host.evaluate(i => {
      const p = qa.player, start = p.ammo[p.weapon];
      __spud.keys.Mouse0 = i >= 19 && i < 30;
      for (let k=0;k<3;k++) {
        if (i >= 21) p.yaw = -Math.PI/2;
        qa.frame();
      }
      qa.send();
      return {x:p.pos.x,z:p.pos.z,fired:start-p.ammo[p.weapon],sprint:p.sprint};
    },phase);
    await wait(viewer, ({x,z}) => Math.abs(qa.other().target.x-x)<.006 && Math.abs(qa.other().target.z-z)<.006, packet);
    const result = await viewer.evaluate(({i,capture}) => {
      const {game:g,T,renderer} = qa, e=qa.other(), m=e.mesh.userData.model;
      __spud.keys.KeyD = i%16 < 8;
      __spud.keys.KeyA = !__spud.keys.KeyD;
      const out = {};
      for (let k=0;k<3;k++) {
        qa.frame();
        if (i >= 21 && i <= 30 && Math.abs(g.angDiff(e.mesh.rotation.y,e.tyaw)) > .01)
          throw Error('Reversed toward the pre-shot heading');
        if (!k && e.shotAt != null && g.now-e.shotAt < .02) {
          const geom = g.scene.children.find(o=>o.geometry?.attributes.aA && o.geometry.attributes.aB).geometry;
          const from = new T.Vector3().fromBufferAttribute(geom.attributes.aA,0);
          const end = new T.Vector3().fromBufferAttribute(geom.attributes.aB,0);
          const muzzle = g.muzzleOf(e);
          const axis = new T.Vector3(0,0,-1).transformDirection(m.gun.matrixWorld);
          const puffs = g.scene.children.find(o=>o.geometry?.attributes.aAdd).geometry;
          let flash = 0;
          for (let j=0;j<puffs.instanceCount;j++) {
            if (puffs.attributes.aAdd.getX(j) && new T.Vector3().fromBufferAttribute(puffs.attributes.aPos,j).distanceTo(muzzle)<.00001) flash++;
          }
          out.flash = flash;
          const expected = qa.build(3,0,e.su ? ['sup'] : []);
          out.device = [e.su,e.hush,e.mesh.userData.muzzle.position.distanceTo(expected.muzzle),
            geom.attributes.aCol.getW(0)];
          expected.dispose();
          out.shot = [i, axis.angleTo(end.sub(from))*180/Math.PI, from.distanceTo(muzzle),e.yaw,e.tyaw];
        }
        if (!k && capture && (i===18 || i===21 || i===48)) {
          const cam = g.camera.clone();
          cam.fov = 38;
          cam.updateProjectionMatrix();
          cam.position.copy(e.pos).add(new T.Vector3(0,1.55,2.6));
          cam.lookAt(e.pos.x+.25,e.pos.y+1.24,e.pos.z);
          renderer.clear();
          renderer.render(g.scene,cam);
          out.snap = g.canvas.toDataURL().split(',')[1];
        }
      }
      out.carry = m.s.spr;
      return out;
    },{i:phase,capture:!!process.env.CAPTURE_DIR});
    if (result.snap) {
      fs.mkdirSync(process.env.CAPTURE_DIR,{recursive:true});
      fs.writeFileSync(process.env.CAPTURE_DIR+'/'+phase+'.png',Buffer.from(result.snap,'base64'));
    }
    if (result.shot) {
      shots.push(result.shot);
      const [sup,hush,error,alpha] = result.device;
      assert.deepEqual([sup,hush],[quiet===1,quiet!==0]);
      assert.equal(result.flash,quiet===1 ? 0 : 2);
      assert.ok(error < .00001,'Muzzle offset from expected tip: '+error);
      assert.ok(quiet===1 ? alpha > .29 && alpha <= .32 : alpha > .9);
    }
    rounds += packet.fired;
    assert.equal(packet.fired, Number(!!result.shot), 'shot delivery at '+phase);
    recovery.push(result.carry);
  }
  assert.equal(rounds,4);
  const samples = await viewer.evaluate(() => qa.sounds.filter(s=>s==='gun-ar' || s==='gun-ar-sup'));
  assert.deepEqual(samples,Array(rounds).fill(quiet===1 ? 'gun-ar-sup' : 'gun-ar'));
  assert.equal(shots[0][0],21);
  assert.ok(Math.abs(shots[0][3]-shots[0][4]) > 1, 'simulation keeps its gradual turn');
  for (const [,angle,offset] of shots) assert.ok(angle < 4 && offset < .00001, JSON.stringify(shots));
  assert.ok(recovery[18] > .95 && recovery.slice(21,35).every(v=>v < .01));
  assert.ok(recovery[48] > .95);
  if (process.env.CAPTURE_DIR) {
    await host.evaluate(() => {
      __spud.keys.KeyW = __spud.keys.ShiftLeft = false;
      qa.advance(12);
      qa.draw();
    });
    await host.screenshot({path:process.env.CAPTURE_DIR+'/shooter.png',timeout:60000});
  }
  const bot = await viewer.evaluate(async () => {
    const {syncBots} = await import('/bots.js');
    const {game:g,T} = qa;
    const state = [4,'Runner',1,-3,0,-8.5,0,0,3,1,0,0,0,0,100];
    syncBots([state]);
    state[6] = -Math.PI/2;
    state[12] = 1;
    syncBots([state]);
    qa.frame();
    const b = qa.net.bots.get('b4');
    const a = g.scene.children.find(o=>o.geometry?.attributes.aA && o.geometry.attributes.aB).geometry.attributes;
    return { endX:a.aB.getX(0), rotation:b.mesh.rotation.y,
      offset:new T.Vector3().fromBufferAttribute(a.aA,0).distanceTo(g.muzzleOf(b)) };
  });
  assert.ok(bot.endX > 2 && Math.abs(bot.rotation+Math.PI/2) < .001 && bot.offset < .00001, JSON.stringify(bot));
  console.log('Burst angles',shots.map(r=>r[1].toFixed(2)),'sprint recovery',recovery[48], 'bot',bot);
};
