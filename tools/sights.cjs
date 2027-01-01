// node tools/sights.cjs [--touch] [--high]
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const touch = process.argv.includes('--touch'), tier = process.argv.includes('--high') ? 'high' : 'low';
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: '28774' } });
  let browser;
  try {
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Server failed'); })]);
    browser = await chromium.launch();
    const page = await browser.newPage({ hasTouch: touch, viewport: touch ? {width:844,height:390} : {width:1024,height:640} });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(quality => {
      window.requestAnimationFrame = () => 0;
      localStorage.spudbrawl = JSON.stringify({ quality, game:'ffa', map:'depot', bots:0 });
      localStorage.setItem('spudbrawl-progress', JSON.stringify({xp:90000, wk:[500,500,500,500], wh:[100,100,100,100]}));
    }, tier);
    await page.goto('http://localhost:28774/', {timeout:120000});
    await page.evaluate(async () => {
      __spud.startGame();
      document.querySelector('#loading').style.display = 'none';
      const g = await import('/game.js'), p = g.player;
      const {keys} = await import('/player.js');
      const {armedWeapon} = await import('/progress.js');
      for (const b of g.ents) if (b.ai) { b.mesh.visible = false; b.alive = false; b.respawnAt = Infinity; }
      window.setupSight = (id, optic) => {
        g.prog.att[id] = optic ? [optic] : [];
        const slot = p.weapon === 0 ? 1 : 0;
        const others = [0,1,2,3].filter(i => i !== id);
        p.guns = p.guns.map((_,i) => armedWeapon(g.prog, i === slot ? id : others.shift()));
        p.ammo = p.guns.map(w => w.mag);
        g.switchWeapon(p,slot);
        const [x,z] = __spud.SPAWNS[0];
        p.pos.set(x,0,z); p.yaw = Math.atan2(x,z); p.pitch = 0;
        keys[g.binds.scope] = false;
        __spud.step(9);
      };
      window.sample = (mode) => {
        keys[g.binds.scope] = mode !== 'reload';
        keys[g.binds.right] = mode === 'move';
        if (mode === 'kick') g.vm.kick = 1;
        if (mode === 'bright') p.pitch = 1.1;
        if (mode === 'lane') { p.pitch = 0; p.yaw -= 0.64; }
        if (mode === 'reload') { p.ammo[p.weapon]--; g.startReload(p); }
        __spud.step(mode === 'aim' ? 14 : mode === 'reload' ? 9 : mode === 'move' ? 4 : 1);
        const u = g.vmGun(g.vm.id).userData, q = u.G.sight.clone().applyMatrix4(g.vm.root.matrix);
        const px = innerHeight / (2*Math.tan(Math.PI/6));
        const ray = g.eyePos(p).addScaledVector(g.fwdVec(p.yaw,p.pitch),10).project(g.camera);
        const scope = document.querySelector('#scope circle').getBoundingClientRect();
        const scopeError = Math.hypot(scope.x + scope.width/2 - innerWidth/2, scope.y + scope.height/2 - innerHeight/2);
        return { id:g.vm.id, kind:u.G.reticle.kind, scope:!document.querySelector('#scope').hidden,
          error:scope.width ? scopeError : Math.hypot(q.x,q.y)*px / -q.z, aim:Math.hypot(ray.x*innerWidth,ray.y*innerHeight)/2,
          reload:!document.querySelector('#reloadTxt').hidden, zoom:g.zoomed };
      };
    });
    const capture = async name => {
      if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR + '/' + tier + (touch ? '-touch-' : '-') + name + '.png',timeout:60000});
    };
    if (process.argv.includes('--motion')) {
      await require('./sightmotion.cjs')(page, capture, touch);
      assert.deepEqual(errors, []);
      return;
    }
    for (const [id,optic] of [[0,''],[1,''],[3,''],[0,'holo'],[3,'x3'],[2,''],[2,'x10'],[3,'iron']]) {
      const name = id + '-' + (optic || 'base');
      await page.evaluate(([id,optic]) => setupSight(id,optic), [id,optic]);
      if (!optic) await capture(name + '-hip');
      const aim = await page.evaluate(() => sample('aim'));
      await capture(name);
      const kick = await page.evaluate(() => sample('kick'));
      const bright = await page.evaluate(() => sample('bright'));
      if (optic || !id) await capture(name + '-bright');
      if (process.env.CAPTURE_DIR && ['holo','x3','x10'].includes(optic)) {
        await page.evaluate(() => sample('lane'));
        await capture(name + '-lane');
      }
      const move = await page.evaluate(() => sample('move'));
      const reload = await page.evaluate(() => sample('reload'));
      if (!optic) await capture(name + '-reload');
      console.log(name, aim.kind, 'offset px', aim.error.toFixed(2), kick.error.toFixed(2), 'ray',aim.aim.toFixed(2), 'scope',aim.scope);
      assert.ok([aim,kick,bright,move].every(x => x.error < 0.1 && x.aim < 0.1), 'sight and pre-spread aim ray centered');
      assert.equal(aim.id,id);
      assert.ok(aim.zoom && bright.zoom && !reload.zoom && reload.reload && !reload.scope);
      assert.equal(aim.scope,id === 2);
    }
    if (touch) assert.ok(await page.evaluate(() => {
      const rect = id => document.getElementById(id).getBoundingClientRect();
      return rect('botleft').right <= innerWidth/2 - 50 && rect('wbox').left >= innerWidth/2 + 50;
    }), 'clearance at the receiver');
    if (touch) for (const [width,height] of [[720,405],[844,390],[915,412]]) {
      await page.setViewportSize({width,height});
      const gap = await page.evaluate(() => {
        const box = sel => document.querySelector(sel).getBoundingClientRect();
        return box('.tPad').left - box('#wbox').right;
      });
      assert.ok(gap >= 4, 'ammo clear of controls at ' + width + ', actual gap ' + gap);
    }
    // Rebuilding fitted optics must release unique GPU resources without
    // invalidating the cached shared reticle texture.
    const retired = await page.evaluate(async () => {
      const { vmGun, dressGuns } = await import('/viewmodel.js');
      const dress = id => dressGuns(__spud.prog.camo, 'olive', (i,k) => i === 0 && k === id);
      dress('holo');
      const m = vmGun(0).userData.sight.root.children[0], events = [];
      for (const [name,obj] of Object.entries({geometry:m.geometry,material:m.material,map:m.material.map}))
        obj.addEventListener('dispose', () => events.push(name));
      dress('x3');
      dress('holo');
      return [events, vmGun(0).userData.sight.root.children[0].material.map === m.material.map];
    });
    assert.deepEqual(retired, [['geometry','material'], true]);
    assert.deepEqual(errors,[]);
  } finally { await browser?.close(); server.kill(); }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
