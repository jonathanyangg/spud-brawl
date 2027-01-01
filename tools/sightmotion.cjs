// node tools/sights.cjs --motion [--high] [--touch]
const assert = require('node:assert/strict');
module.exports = async (page,capture,touch) => {
  if (touch) await page.setViewportSize({width:640,height:360});
  const sweeps = await page.evaluate(async () => {
    const {vm, vmGun, advanceVM, poseVM} = await import('/viewmodel.js');
    const results = [];
    for (const [id,optic] of [[0,'holo'],[3,''],[3,'x3']]) {
      setupSight(id,optic);
      const u = vmGun(id).userData;
      for (const hz of [30,60,120]) {
        const dt = 1/hz;
        vm.ads = 0; vm.spr = 1; vm.switchT = 0;
        let peak = 0, lit = 0, frames = 0;
        for (let i=0; i<hz*1.5; i++) {
          const now = i*dt;
          if (i === Math.floor(hz*.6)) vm.switchT = .3;
          advanceVM(dt);
          poseVM({id,dt,now,height:innerHeight,aiming:now<1.2,speed:.8,sprint:false,
            reload:now<1.2 ? 0 : (now-1.2)/2,shot:2,ammo:5});
          const mark = u.sight.root.children[0];
          if (!u.sight.root.visible || !mark.visible || mark.material.opacity < .01) continue;
          const q = u.G.sight.clone().applyMatrix4(vm.root.matrix);
          const offset = Math.hypot(q.x,q.y)*innerHeight/(2*Math.tan(Math.PI/6)*-q.z);
          if (!Number.isFinite(offset) || q.z >= 0) throw Error('Invalid sight projection');
          peak = Math.max(peak,offset);
          if (now > .35 && now < .55) lit++;
          frames++;
        }
        results.push({optic:optic||'dot',hz,peak,lit,frames});
      }
    }
    return results;
  });
  console.log('Peak visible offsets (px)',sweeps.map(s=>s.optic+'@'+s.hz+'='+s.peak.toFixed(2)).join(' '));
  await page.evaluate(() => {setupSight(0,'holo'); sample('aim');});
  await capture('settled');
  const scope = await page.evaluate(async () => {
    const g = await import('/game.js'), p = g.player;
    p.ammo[p.weapon]--;
    g.startReload(p);
    __spud.step(8);
    return {reload:p.reloading,zoom:g.zoomed};
  });
  await capture('interrupted');
  assert.ok(scope.reload && !scope.zoom);
  const state = await page.evaluate(async () => {
    const g = await import('/game.js'), p = g.player;
    g.switchWeapon(p,p.guns.findIndex(w => w.id === 2));
    __spud.step(10);
    return {reload:p.reloading,active:!document.querySelector('#scope').hidden,ads:g.vm.ads};
  });
  await capture('masked');
  const after = await page.evaluate(async () => {
    const g = await import('/game.js'), {keys} = await import('/player.js');
    keys[g.binds.scope] = false;
    __spud.step(1);
    return g.vm.ads;
  });
  await capture('release');
  const spawn = await page.evaluate(async () => {
    const g = await import('/game.js'), p = g.player;
    setupSight(0,'holo'); sample('aim');
    g.switchWeapon(p,p.weapon === 0 ? 1 : 0);
    g.respawn(p); g.refreshVM();
    return [g.vm.ads,g.vm.switchT,g.vm.spr,g.vm.swayX,g.vm.swayY];
  });
  console.log({state,after,spawn});
  assert.ok(sweeps.every(s=>s.peak < .1 && s.lit > 0),'visible optic must stay centered');
  assert.ok(state.active && !state.reload && state.ads > .99 && after > .29 && after < .31);
  assert.deepEqual(spawn,[0,0,0,0,0]);
};
