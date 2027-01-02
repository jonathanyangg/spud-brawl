// node tools/firstplay.cjs [--high] [--swaps] [--cold|--late|--late-preview|--no-preview|--no-detail|--offline|--recover]
// Real frames and the actual loading screen. Only the model responses are controlled.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const tier = process.argv.includes('--high') ? 'high' : 'low';
  const mode = process.argv.find(a => ['--cold','--no-preview','--no-detail','--offline','--recover','--late','--late-preview'].includes(a)) || '--delay';
  const port = process.env.QA_PORT || '28784';
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: port } });
  let browser, release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await Promise.race([once(server.stdout,'data'), once(server,'exit').then(() => { throw Error('server'); })]);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport:{width:800,height:480}, deviceScaleFactor:process.env.SPUD_SOFTWARE_GL ? 0.5 : 1 });
    page.setDefaultTimeout(120000);
    const errors = [], requests = [];
    page.on('pageerror',e => errors.push(e.message));
    page.on('request',r => { if (r.url().endsWith('.glb')) requests.push(new URL(r.url()).pathname); });
    const recovery = mode === '--recover';
    let previews = 0;
    if (mode !== '--cold') await page.route('**/models/*.glb', async route => {
      const preview = route.request().url().endsWith('operator.v1.glb');
      if (recovery) {
        if (!preview || ++previews === 1) return route.abort();
        await gate;
      }
      if (mode === '--offline' || mode === (preview ? '--no-preview' : '--no-detail')) return route.abort();
      if (mode === '--late' || (preview ? mode === '--late-preview' : mode === '--delay')) await gate;
      await route.continue().catch(() => {});
    });
    await page.addInitScript(quality => {
      localStorage.spudbrawl = JSON.stringify({quality, game:'ffa', map:'depot', bots:0});
    },tier);
    const shot = async name => {
      if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR + '/' + tier + mode + '-' + name + '.png'});
    };
    const run = async () => {
      await page.waitForFunction(() => window.__spud && document.querySelector('#playBtn'));
      await page.evaluate(async () => {
        const g = await import('/game.js'), {ST} = await import('/stage.js');
        window.qa = {g,ST,frames:0,missing:0};
        const scene = g.vm.root.parent;
        scene.onAfterRender = () => {
          const q = window.qa;
          if (g.state !== 'playing' || !g.player.alive || getComputedStyle(document.querySelector('#loading')).opacity !== '0') return;
          q.frames++;
          let hand;
          scene.traverseVisible(o => { if (o.isSkinnedMesh || o.name === 'backupArms') hand = o; });
          if (!hand) q.missing++;
          if (q.arms && q.arms.isSkinnedMesh && q.arms !== hand) q.replaced = true;
          q.arms = hand;
          if (hand?.isSkinnedMesh && !hand.material.normalMap) q.preview = true;
          if (g.player.reloading) q.reloaded = true;
        };
      });
      if (!['--offline','--recover','--late','--cold'].includes(mode)) {
        await page.waitForFunction(() => qa.ST.men.get('me')?.mesh.userData.model);
        await shot('operator');
      }
      await page.click('#playBtn');
      await page.evaluate(() => { for (const e of __spud.ents) if (e.ai) {
        e.alive = false; e.mesh.visible = false; e.respawnAt = Infinity;
      } });
      await page.waitForFunction(() => qa.frames >= 2);
      await shot('play');
      console.log(tier,mode,await page.evaluate(() => [qa.frames,qa.missing,!!qa.arms,!!qa.arms?.material?.normalMap]),requests);
    };
    await page.goto('http://localhost:' + port + '/',{waitUntil:'domcontentloaded'});
    await run();
    assert.ok(await page.evaluate(() => !!qa.arms && !qa.missing));
    if (recovery || mode === '--late' || mode === '--offline') assert.equal(await page.evaluate(() => qa.arms.name),'backupArms');
    if (mode === '--delay' || mode === '--no-detail') assert.ok(await page.evaluate(() => qa.preview));
    await page.evaluate(() => {
      const {g} = qa;
      g.switchWeapon(g.player,1);
      g.player.ammo[1]--;
      g.startReload(g.player);
    });
    await page.waitForFunction(() => qa.reloaded);
    release();
    if (recovery) {
      await page.evaluate(() => {
        for (let i=0;i<5;i++) window.dispatchEvent(new Event('online'));
      });
      await page.waitForFunction(() => !!qa.arms?.isSkinnedMesh, null, {timeout:30000});
      assert.ok(await page.evaluate(() => qa.preview && !qa.g.vm.root.parent.getObjectByName('backupArms')));
      await shot('restored');
    } else if (!['--offline','--no-detail'].includes(mode)) {
      await page.waitForFunction(() => !!qa.arms?.material?.normalMap);
      assert.ok(await page.evaluate(() => !qa.g.vm.root.parent.getObjectByName('backupArms')));
    }
    if (mode === '--delay' || mode === '--late-preview') {
      await page.waitForFunction(() => !__spud.MODELS.pending);
      const variants = await page.evaluate(() => ['operator', 'soldier'].map(name =>
        __spud.MODELS.files.get('/models/' + name + '.v1.glb').variant));
      assert.deepEqual(variants, mode === '--delay' ? ['scene', 'materials'] : ['skipped', 'scene']);
    }
    await page.waitForFunction(() => !qa.g.player.reloading && qa.g.vm.id === 1);
    assert.ok(await page.evaluate(() => !qa.missing && !qa.replaced));
    if (mode === '--delay' || mode === '--late') await shot('detail');
    const count = requests.filter(p => p.endsWith('operator.v1.glb')).length;
    if (mode === '--offline') assert.ok(count >= 1 && count <= 3);
    else assert.equal(count,recovery ? 2 : 1);
    assert.equal(requests.filter(p => p.endsWith('soldier.v1.glb')).length,1);
    if (mode === '--cold') {
      await page.reload({waitUntil:'domcontentloaded'});
      await run();
      assert.ok(await page.evaluate(() => !!qa.arms && !qa.missing));
    }
    // Run last because fixed steps advance simulation beyond the browser clock.
    if (process.argv.includes('--swaps')) await page.evaluate(async () => {
      const {g} = qa, p = g.player, {keys} = await import('/player.js');
      const {WEAPONS} = await import('/config.js');
      const check = (ok, label) => { if (!ok) throw Error(label); };
      let clock = performance.now() + 100;
      function step(n = 1) {
        while (n--) g.tick(clock += 16, false);
      }
      p.guns = [{...WEAPONS[0], att:['holo']}, WEAPONS[1], WEAPONS[2], WEAPONS[5], WEAPONS[0]];
      p.ammo = p.guns.map(w => w.mag);
      const models = [0,1,2,5].map(id => g.vmGun(id));
      function equip(slot) {
        g.switchWeapon(p,slot);
        step();
        check(models.every(m => m.visible === (m === g.vmGun(p.guns[slot].id))), 'wrong visible weapon');
      }
      equip(0);
      step(25);
      check(g.vmGun(0).userData.key === 'holo', 'missing holographic sight');
      check(g.tryFire(p) && g.vm.kick > 0, 'SMG did not fire');
      equip(1);
      const light = g.vm.root.parent.children.find(o => o.isPointLight);
      check(!light.intensity && !g.vm.kick, 'SMG flash or kick on shotgun');
      step(20);
      check(!g.vmGun(1).userData.pump.position.z, 'shotgun cycled on equip');
      p.ammo[1]--;
      g.startReload(p);
      step(30);
      equip(3);
      check(!p.reloading && !p.rlStop, 'reload continued on knife');
      keys[g.binds.scope] = true;
      equip(2);
      step(40);
      check(g.camera.fov < 40 && !g.vm.switchT, 'equip froze under scope');
      check(g.tryFire(p), 'sniper did not fire');
      step(20);
      keys[g.binds.scope] = false;
      step();
      check(!g.vm.kick, 'stale scoped recoil');
      equip(0);
      equip(4);
      check(!g.vmGun(0).userData.key, 'sight leaked to bare SMG');
      equip(1);
      const shell = g.vm.root.getObjectByName('reloadShell');
      function reload(count, missing = count) {
        const i = p.weapon;
        p.ammo[i] = p.guns[i].mag - missing;
        const expected = p.ammo[i] + count;
        g.startReload(p);
        let seen = 0, visible = false;
        for (let i = 0; i < 160 && p.reloading; i++) {
          step();
          if (shell.visible && !visible) seen++;
          visible = shell.visible;
        }
        check(seen === count && p.ammo[i] === expected, 'shell count ' + seen + '/' + count);
      }
      for (const count of [1,3,6]) reload(count);

      // An empty ground pickup can have less than a magazine in reserve.
      g.settings.game = 'br';
      g.settings.bots = 3;
      __spud.newBrSeed('test');
      g.startGame();
      p.drop = null;
      p.onGround = true;
      p.vel.set(0,0,0);
      p.res.shells = 2;
      __spud.addItem('partial', {kind:'gun', w:1, r:0, b:0, qty:1}, p.pos.x, p.pos.y, p.pos.z);
      g.useKey(p);
      check(g.vm.id === 1 && p.ammo[p.weapon] === 1, 'pickup failed');
      reload(2,5);
      check(p.res.shells === 0, 'reserve mismatch');
      check(g.tryFire(p), 'pickup did not fire');
      g.dropGun(p,p.weapon);
      step();
      check(g.vm.id === 5 && !light.intensity && !g.vm.kick, 'shot persisted on knife');
    });
    assert.deepEqual(errors,[]);
  } finally { release(); await browser?.close(); server.kill(); }
}
main().catch(e => { console.error(e.stack.split('?')[0]); process.exitCode=1; });
