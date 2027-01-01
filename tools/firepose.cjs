// node tools/teammatch.cjs --firepose [--high]
const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async (host, viewer, wait) => {
  await host.evaluate(async () => {
    qa.advance(35);
    qa.player.guns = (await import('/config.js')).WEAPONS;
    qa.player.pos.set(3,0,-8.5);
    qa.player.yaw = -Math.PI/2;
    qa.player.pitch = 0;
    qa.send();
  });
  await viewer.evaluate(() => qa.advance(35));
  await wait(viewer, () => !!qa.other().mesh.userData.model && qa.other().target.x === 3);
  await viewer.evaluate(async () => {
    const g = qa.game, before = g.scene.onAfterRender;
    g.scene.onAfterRender = r => { qa.renderer = r; };
    qa.draw();
    g.scene.onAfterRender = before;
    qa.fx = await import('/effects.js');
    qa.THREE = await import('three');
  });
  // Simulate the approach on the receiving client, then deliver the shot
  // via the real relay. Keep the shot endpoint independent of muzzle pose.
  for (const [id,pitch,sup=false] of [[3,0],[3,0,true],[0,0],[1,0],[2,0],[3,.34],[3,-.24]]) {
    await viewer.evaluate(id => {
      const e = qa.other(), u = e.mesh.userData;
      qa.game.camera.position.set(3,1.55,-6.1);
      qa.game.camera.lookAt(3,1.3,-8.5);
      e.weapon = id;
      e.yaw = e.tyaw = -Math.PI/2;
      e.pitch = 0;
      e.pos.set(3,0,-8.5);
      e.vel.set(9.4,0,0);
      e.shotAt = -99;
      u.bob = u.model.s.t = 0;

      qa.game.poseSoldier(e,0);
      for (let i=0;i<60;i++) qa.game.poseSoldier(e,1/60);
    }, id);
    await host.evaluate(([id,pitch,sup]) => {
      qa.player.pitch = pitch;
      qa.player.weapon = id;
      qa.player.guns = qa.player.guns.map(w => ({...w,sup}));
      const target = [25,1.62+22*Math.tan(pitch),-8.5];
      qa.sync.netEvent('s', id, ...target, ...(id === 1 ? [25,1.7,-8.4,25,1.5,-8.6] : []));
    }, [id,pitch,sup]);
    await wait(viewer, () => qa.other().shotAt === qa.game.now);
    const {shots, row} = await viewer.evaluate(({id,capture,sup}) => {
      const {game:g,THREE:T,renderer,fx} = qa;
      const e = qa.other(), u = e.mesh.userData, m = u.model, shots = {};
      const camera = g.camera.clone();
      camera.fov = 34;
      camera.updateProjectionMatrix();
      function snap(name, x, z) {
        if (!capture) return;
        camera.position.set(x,1.55,z);
        camera.lookAt(3.25,1.27,-8.5);
        renderer.clear();
        renderer.render(g.scene,camera);
        shots[id+(sup ? '-suppressed-' : '-')+name] = g.canvas.toDataURL().split(',')[1];
      }
      const tick = () => fx.updateEffects(1/60,g.now,camera);
      const carry = m.s.spr;
      // A new shot must interrupt even the first skipped frame at distance.
      if (id === 2) { g.camera.position.z = 90; u.poseN = 0; }
      if (id === 3) snap('carry',3,-6.1);
      g.poseSoldier(e,1/60);
      tick();
      const geom = g.scene.children.find(o=>o.geometry?.attributes.aA && o.geometry.attributes.aB).geometry;
      const start = () => new T.Vector3().fromBufferAttribute(geom.attributes.aA,0);
      const from = start(), end = new T.Vector3().fromBufferAttribute(geom.attributes.aB,0);
      const muzzle = g.muzzleOf(e);
      const axis = new T.Vector3(0,0,-1).transformDirection(m.gun.matrixWorld);
      const count = geom.instanceCount;
      let split = 0;
      for (let i = 1; i < count; i++)
        split = Math.max(split,from.distanceTo(new T.Vector3().fromBufferAttribute(geom.attributes.aA,i)));
      const angle = axis.angleTo(end.clone().sub(from))*180/Math.PI;
      const hands = ['Left','Right'].map(side => {
        const left = side === 'Left';
        const f = (left ? new T.Vector3(.62,.3,-.75) : new T.Vector3(-.12,-.32,-1)).normalize();
        const n = left ? new T.Vector3(.12,1,.12) : new T.Vector3(-1,.05,-.12);
        n.addScaledVector(f,-n.dot(f)).normalize();
        const wrist = m.bones[side+'Hand'].getWorldPosition(new T.Vector3());
        const palm = m.gun.worldToLocal(wrist).addScaledVector(f,.082).addScaledVector(n,.028);
        const grip = m.g[side.toLowerCase()];
        return [Math.hypot(palm.x-grip.x,palm.y-grip.y),palm.z-grip.z];
      });
      snap('side',3, -6.1);
      if (id === 3) snap('front',5.4,-7.4);
      const glow = g.scene.children.find(o=>o.geometry?.attributes.aAdd);
      const flashes = glow.geometry.instanceCount, strength = geom.attributes.aCol.getW(0);
      let pixels;
      if (id === 3 && !e.pitch) {
        // Keep the game camera and actual shot. Compare with effects hidden
        // against a light and dark backstop, then move it in front as cover.
        camera.position.set(3,1.55,-6.1);
        camera.lookAt(3.25,1.27,-8.5);
        const wall = new T.Mesh(new T.PlaneGeometry(8,8), new T.MeshBasicMaterial());
        const rays = g.scene.children.find(o=>o.geometry === geom);
        const gl = renderer.getContext();
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const read = () => {
          renderer.clear();
          renderer.render(g.scene,camera);
          const buf = new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
          return buf;
        };
        const compare = (z,color) => {
          wall.position.set(3,1,z);
          wall.material.color.setHex(color);
          const on = read();
          rays.visible = glow.visible = false;
          const off = read();
          rays.visible = true;
          glow.visible = !!flashes;
          let changed = 0;
          for(let i=0;i<on.length;i+=4) if (on[i]-off[i]>5) changed++;
          return changed;
        };
        g.scene.add(wall);
        pixels = [compare(-9,0xcccccc),compare(-9,0x222222),compare(-7,0x222222)];
        wall.removeFromParent();
        wall.geometry.dispose();
        wall.material.dispose();
      }
      e.pos.x += .14;
      g.poseSoldier(e,1/60);
      tick();
      const drift = start().distanceTo(from);
      for (let i=0;i<5;i++) tick();
      // An older event must keep its original origin if a swap wins the race.
      fx.streak(from,end,false,e);
      e.weapon = (id+1)%4;
      tick();
      const swapped = start().distanceTo(from);
      for (let i=0;i<5;i++) tick();
      e.weapon = id;
      e.shotAt = -99;
      e.rlOn = true;
      e.rlLen = 2;
      e.rlAt = g.now-.84;
      g.poseSoldier(e,0);
      const hand = () => m.bones.LeftHand.getWorldPosition(new T.Vector3());
      const belt = hand();
      if (id === 3) snap('reload',3,-6.1);
      e.rlOn = false;
      e.vel.set(0,0,0);
      g.poseSoldier(e,0);
      const reloadTravel = hand().distanceTo(belt);
      return {shots,row:{id,flashes,strength,pixels,carry,angle,hands,error:muzzle.distanceTo(from),drift,end:end.toArray(),count,split,swapped,reloadTravel}};
    }, {id,sup,capture:!pitch && !!process.env.CAPTURE_DIR});
    if (process.env.CAPTURE_DIR) {
      fs.mkdirSync(process.env.CAPTURE_DIR,{recursive:true});
      for (const [name,data] of Object.entries(shots))
        fs.writeFileSync(process.env.CAPTURE_DIR+'/'+name+'.png',Buffer.from(data,'base64'));
    }
    const label = JSON.stringify(row);
    console.log(id, pitch, row.angle.toFixed(2), row.error.toFixed(6), row.reloadTravel.toFixed(2));
    assert.equal(row.flashes,sup ? 0 : 2,label);
    assert.equal(row.strength < .4,sup,label);
    if (row.pixels) {
      console.log({sup,pixels:row.pixels});
      const [bright,dark,covered] = row.pixels;
      assert.ok(bright > 0 && dark > 0 && covered === 0,label);
    }
    assert.ok(row.carry > .95 && row.angle < 3, label);
    assert.ok(row.hands.every(([off,along]) => off < .015 && Math.abs(along) <= .145), label);
    assert.ok(row.error < .00001 && row.drift === 0 && row.swapped < .00001, label);
    assert.ok(row.reloadTravel > .15, label);
    assert.ok(row.count === (id === 1 ? 3 : 1) && row.split === 0, label);
    assert.ok(row.end[0] === 25 && Math.abs(row.end[1] - 1.62 - 22*Math.tan(pitch)) < .001 && row.end[2] === -8.5, label);
  }
};
