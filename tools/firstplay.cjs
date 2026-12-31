// node tools/firstplay.cjs [--high] [--cold|--late|--late-preview|--no-preview|--no-detail|--offline]
// Real frames and the actual loading screen. Only the model responses are controlled.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const tier = process.argv.includes('--high') ? 'high' : 'low';
  const mode = process.argv.find(a => ['--cold','--no-preview','--no-detail','--offline','--late','--late-preview'].includes(a)) || '--delay';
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
    if (mode !== '--cold') await page.route('**/models/*.glb', async route => {
      const preview = route.request().url().endsWith('operator.v1.glb');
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
      if (!['--offline','--late','--cold'].includes(mode)) {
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
    if (mode === '--late' || mode === '--offline') assert.equal(await page.evaluate(() => qa.arms.name),'backupArms');
    if (mode === '--delay' || mode === '--no-detail') assert.ok(await page.evaluate(() => qa.preview));
    await page.evaluate(() => {
      const {g} = qa;
      g.switchWeapon(g.player,1);
      g.player.ammo[1]--;
      g.startReload(g.player);
    });
    await page.waitForFunction(() => qa.reloaded);
    release();
    if (!['--offline','--no-detail'].includes(mode)) {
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
    assert.equal(requests.filter(p => p.endsWith('operator.v1.glb')).length,1);
    assert.equal(requests.filter(p => p.endsWith('soldier.v1.glb')).length,1);
    if (mode === '--cold') {
      await page.reload({waitUntil:'domcontentloaded'});
      await run();
      assert.ok(await page.evaluate(() => !!qa.arms && !qa.missing));
    }
    assert.deepEqual(errors,[]);
  } finally { release(); await browser?.close(); server.kill(); }
}
main().catch(e => { console.error(e.stack.split('?')[0]); process.exitCode=1; });
