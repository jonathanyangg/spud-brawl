// Local Chromium only. Hold Depot's sky across the switch to Island.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = process.env.QA_PORT || '28867';
  const server = spawn(process.execPath,['server.js'], {cwd:process.env.QA_ROOT || process.cwd(),env:{PORT:port}});
  let browser, release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(() => {throw Error('server');})]);
    browser = await chromium.launch();
    const page = await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:0.375});
    const errors = [];
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/sky_depot.v1.webp', async route => {await gate; await route.continue().catch(()=>{});});
    await page.addInitScript(() => {
      localStorage.spudbrawl = JSON.stringify({quality:'low',mode:'bots',game:'ffa',map:'depot',bots:2});
      window.requestAnimationFrame = () => 0;
      let seed = 42;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    });
    const wait = fn => page.waitForFunction(fn,null,{polling:100});
    await page.goto('http://localhost:'+port+'/',{waitUntil:'domcontentloaded'});
    await wait(() => window.__spud && !__spud.MODELS.pending);
    await page.evaluate(async () => {
      const g = await import('/game.js'), vehicles = await import('/vehicles.js'), br = await import('/modes/br.js');
      window.qa = {g,vehicles,br,disposed:0};
      Object.assign(g.settings,{game:'br',map:'island'});
      g.startGame();
    });
    await wait(() => qa.g.scene.background?.image?.src?.endsWith('/sky.v1.webp'));
    await page.evaluate(() => {
      qa.sky = qa.g.scene.background;
      qa.sky.addEventListener('dispose',()=>qa.disposed++);
    });
    const loaded = page.waitForResponse(r=>r.url().endsWith('sky_depot.v1.webp'));
    release();
    await (await loaded).finished();
    await page.evaluate(async () => {
      const img = new Image();
      img.src = '/textures/sky_depot.v1.webp';
      await img.decode();
      await new Promise(resolve => setTimeout(resolve,100));
    });
    const sky = await page.evaluate(async () => {
      const {g} = qa;
      g.settings.quality = 'high'; g.applyQuality();
      const high = !!g.scene.environment && g.scene.background === qa.sky;
      const env = g.scene.environment;
      let freed = false;
      const { WebGLRenderTarget } = await import('three');
      const old = WebGLRenderTarget.prototype.dispose;
      WebGLRenderTarget.prototype.dispose = function() {
        if (env && this.texture === env) freed = true;
        old.call(this);
      };
      g.settings.quality = 'low'; g.applyQuality();
      WebGLRenderTarget.prototype.dispose = old;
      return {disposed:qa.disposed,high,low:!g.scene.environment,freed};
    });
    console.log('Sky',sky);
    const results = await page.evaluate(rounds => {
      const {g,vehicles:v,br} = qa, {player:p,CH,FLIGHT,VEH} = __spud;
      const samples = [];
      const counts = () => [__spud.info().textures,__spud.info().geometries,CH.items.length,VEH.length];
      let correctUniforms = 0, released = 0;
      let stale = 0, swaps = 0, chests = 0, moved = 0, glides = 0;
      for (let i=0;i<rounds;i++) {
        const car = VEH[0], chest = CH.list[0];
        if (!car || !chest || p.drop?.stage !== 'ride') throw Error('Island spawn');
        FLIGHT.t0 = g.now - FLIGHT.dur * 0.5;
        br.dropPress(p);
        p.drop.at -= 1;
        br.dropPress(p);
        if (p.drop.stage === 'glide') glides++;
        const uniform = i % 2 ? 'desert' : 'woodland';
        g.prog.uniform = uniform;
        g.dropCamera(p,0.05);
        const self = g.scene.children.find(o => o.userData.canopy?.visible && !g.ents.some(e=>e.mesh === o));
        if (self?.userData.uniM.map?.name === uniform) correctUniforms++;
        self.userData.uniM.addEventListener('dispose',()=>released++);
        p.drop = null; g.hideSelf(); p.onGround = true; p.vel.set(0,0,0);
        for (const c of CH.list.slice(0,6)) {
          g.openChest(c.i,p);
          if (c.open) chests++;
        }
        for (const item of CH.items.filter(it=>it.kind==='gun')) {
          p.pos.set(item.x,item.y,item.z);
          const old = p.guns[p.weapon], n = p.guns.length;
          g.useKey(p);
          if (n === p.guns.length && old !== p.guns[p.weapon]) swaps++;
        }
        const x = car.x, z = car.z;
        v.enterVehicle(p,car);
        for (let k=0;k<10;k++) v.driveVehicle(p,0.05,1,0);
        if (Math.hypot(car.x-x,car.z-z)>0.01) moved++;
        v.exitVehicle(p);
        __spud.step(1);
        samples.push(counts());
        const removed = [...CH.items,...CH.list,...VEH].map(o=>o.mesh);
        __spud.kill(p,g.ents.find(e=>e.ai));
        g.playAgain();
        stale += removed.filter(m=>m.parent).length;
        if (p.vehicle || CH.items.length || CH.byId.size || CH.list.some(c=>c.open)) throw Error('Rematch state leaked');
      }
      const changes = [];
      for (const map of ['yard','island','yard','island']) {
        const old = [...VEH,...CH.list].map(o=>o.mesh);
        g.settings.map = map;
        g.startGame();
        __spud.step(1);
        stale += old.filter(m=>m.parent).length;
        const boxCount = __spud.boxes.filter(b=>b.dyn).length;
        if (boxCount !== VEH.length || VEH.some(v=>!__spud.boxes.includes(v.box))) throw Error('Vehicle collisions');
        changes.push([map,...counts()]);
      }
      return {samples,stale,swaps,chests,moved,glides,correctUniforms,released,changes};
    },process.argv.includes('--long') ? 16 : 6);
    console.log(results);
    assert.deepEqual(errors,[]);
    assert.equal(results.stale,0);
    assert.equal(results.glides,results.samples.length);
    assert.equal(results.moved,results.samples.length);
    assert.equal(results.chests,results.samples.length*6);
    assert.ok(results.swaps>=results.samples.length);
    if (!process.env.QA_ROOT) {
      assert.deepEqual(sky,{disposed:0,high:true,low:true,freed:true});
      assert.equal(results.correctUniforms,results.samples.length);
      assert.equal(results.released,results.samples.length);
    }
  } finally {release();await browser?.close();server.kill();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
