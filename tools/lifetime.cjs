// Local Chromium, scripted frames. QA_ROOT may point at a pre-fix worktree.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = process.env.QA_PORT || '28862';
  const server = spawn(process.execPath, ['server.js'], { cwd:process.env.QA_ROOT || process.cwd(), env:{PORT:port} });
  let browser, release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await Promise.race([once(server.stdout,'data'), once(server,'exit').then(() => {throw Error('server');})]);
    browser = await chromium.launch();
    const page = await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:0.375});
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const recover = process.argv.includes('--recover');
    let previews = 0;
    await page.route('**/models/*.glb', async route => {
      if (recover && (!route.request().url().endsWith('operator.v1.glb') || ++previews === 1)) return route.abort();
      await gate;
      await route.continue().catch(()=>{});
    });
    await page.addInitScript(() => {
      localStorage.spudbrawl = JSON.stringify({quality:'low',mode:'bots',game:'tdm',ts:3,map:'depot'});
      window.requestAnimationFrame = () => 0;
      let seed = 42;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    });
    await page.goto('http://localhost:' + port + '/', {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.__spud?.state === 'menu', null, {polling:100});
    const ghosts = await page.evaluate(async () => {
      const g = await import('/game.js');
      window.qa = {g, retired:[]};
      for (let i = 0; i < 3; i++) {
        qa.retired.push(...g.ents.filter(e=>e.ai).map(e=>e.mesh));
        g.startGame();
        g.corpse(g.player, null);
      }
      g.toMenu();
      return g.scene.children.filter(o=>o.userData.vestM && !g.ents.some(e=>e.mesh===o)).length;
    });
    release();
    if (recover) {
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await page.waitForFunction(() => __spud.MODELS.files.get('/models/operator.v1.glb')?.state === 'ready', null, {polling:100});
      assert.equal(previews,2);
    }
    await page.waitForFunction(() => !__spud.MODELS.pending, null, {polling:100});
    const result = await page.evaluate(async rounds => {
      const {g,retired} = qa;
      const late = retired.filter(m=>m.userData.model).length;
      const samples = [];
      let sharedDrops = 0, expected = 0, disposed = 0, bones = 0;
      const counts = [];
      const watch = resource => {
        expected++;
        const index = counts.push(0) - 1;
        resource.addEventListener('dispose', () => { counts[index]++; disposed++; });
      };
      const shared = new Set();
      g.scene.onBeforeRender = () => {
        let i = 0;
        for (const b of g.ents.filter(e=>e.ai)) {
          const mesh = b.mesh;
          mesh.position.set((i++ - 2) * 0.8,0,-5).applyMatrix4(g.camera.matrixWorld);
          mesh.position.y -= 1;
          mesh.visible = mesh.userData.tag.visible = true;
          mesh.updateMatrixWorld(true);
        }
      };
      g.startGame();
      for (let round=0; round<rounds; round++) {
        __spud.step(1);
        const squad = g.ents.filter(e=>e.ai);
        for (const b of squad) {
          const {model, tag} = b.mesh.userData;
          watch(tag.material.map); watch(tag.material);
          watch(model.camo.material);
          for (const m of model.mats) watch(m);
          const body = model.lods.flat()[0];
          if (body.skeleton.boneTexture) { bones++; watch(body.skeleton.boneTexture); }
          for (const res of [body.geometry,body.material.map,model.camo.geometry]) {
            if (!res || shared.has(res)) continue;
            shared.add(res);
            res.addEventListener('dispose',()=>sharedDrops++);
          }
        }
        samples.push(__spud.info().textures);
        g.corpse(squad[0],g.player);
        g.respawn(squad[0]);
        if (round % 2) g.toMenu();
        g.playAgain();
      }
      const {syncBots, handOffBots} = await import('/bots.js');
      const {applyRemote,net} = await import('/netsync.js');
      const observe = mesh => {
        const u = mesh.userData;
        for (const m of [u.tag.material, u.tag.material.map, ...u.model.mats, u.model.camo.material]) watch(m);
      };
      const state = {v:1, p:[1,0,1], n:'Other', m:1, a:1, lv:1};
      applyRemote('peer1',state);
      const peer = net.remotes.get('peer1');
      watch(peer.mesh.userData.tag.material.map);
      applyRemote('peer1',{...state,lv:2});
      observe(peer.mesh);
      applyRemote('peer1',{});
      syncBots([[85,'Visitor',0,0,0,0,0,0,0,1]]);
      observe(net.bots.get('b85').mesh);
      syncBots([]);
      for (const b of g.ents.filter(e=>e.ai)) observe(b.mesh);
      handOffBots();
      const remaining = g.ents.length;
      const switches = [];
      for (const map of ['yard','depot','yard','depot']) {
        g.settings.map = map;
        g.startGame();
        __spud.step(1);
        const {textures, geometries} = __spud.info();
        switches.push([map,textures,geometries]);
        g.corpse(g.player,null);
        const body = g.scene.children.find(o=>o.userData.model && !g.ents.some(e=>e.mesh===o));
        if (!body) throw Error('No body');
        for (const m of [...body.userData.model.mats,body.userData.model.camo.material]) watch(m);
        __spud.enterLobby();
        g.toMenu();
      }
      return {late,samples,expected,disposed,bones,sharedDrops,remaining,switches,
        once:counts.every(n => n === 1)};
    }, process.argv.includes('--long') ? 24 : 7);
    console.log({ghosts,...result});
    assert.deepEqual(errors,[]);
    assert.ok(result.bones>=30);
    if (!process.env.QA_ROOT) {
      assert.equal(ghosts,0);
      assert.equal(result.late,0);
      assert.equal(result.disposed,result.expected);
      assert.ok(result.once);
      assert.equal(result.sharedDrops,0);
      assert.equal(result.remaining,1);
      assert.ok(result.samples.at(-1)-result.samples[2] < 10, 'textures keep accumulating after warm-up');
    }
  } finally {release();await browser?.close();server.kill();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
