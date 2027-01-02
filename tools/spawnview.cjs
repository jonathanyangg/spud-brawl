// Run from the repo root with Playwright and Chromium installed.
// Uses only an isolated local relay. No accounts, public rooms or paid services.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = 28827;
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  let browser;
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Local Depot relay could not start'); })
    ]);
    browser = await chromium.launch();
    const errors = [];
    const page = await browser.newPage({ hasTouch:true, viewport: { width: 640, height: 360 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 0;
      localStorage.spudbrawl = JSON.stringify({ mode: 'bots', map: 'depot', quality: 'low', game: 'ffa' });
    });
    await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
    await page.evaluate(async () => {
      __spud.startGame();
    });
    const scan = map => page.evaluate(async map => {
      const g = await import('/game.js'), {EYE} = await import('/config.js');
      g.setMap(map);
      let adjusted = 0, samples = 0, blocked = 0, remaining = 0, worst = null;
      for (const [x,z] of __spud.SPAWNS) {
        for (const dx of [-.5,0,.5]) for (const dz of [-.5,0,.5]) for (const turn of [-.4,0,.4]) {
          const pos = __spud.player.pos.clone().set(x+dx,0,z+dz);
          const oldEye = pos.clone().setY(EYE);
          const oldYaw = Math.atan2(pos.x,pos.z) + turn;
          const oldDistance = g.rayWorld(oldEye,g.fwdVec(oldYaw,0),5);
          if (!g.canStand({pos})) adjusted++;
          g.placeSpawn({pos},[x,z],dx,dz);
          if (!g.canStand({pos})) throw Error('Invalid spawn '+[map,x,z]);
          const eye = pos.clone().setY(EYE);
          const yaw = Math.atan2(pos.x,pos.z) + turn;
          const next = g.spawnView(pos,yaw);
          const distance = a => g.rayWorld(eye,g.fwdVec(a,0),5);
          const before = distance(yaw), after = distance(next);
          if (after < before || (before >= 4 && yaw !== next)) throw Error('Degraded spawn view');
          samples++;
          if (oldDistance < 4) blocked++;
          if (after < 4) remaining++;
          if (!dx && !dz && !turn && (!worst || before < worst.before)) worst = {x,z,yaw,next,before,after};
        }
      }
      return {map,adjusted,samples,blocked,remaining,worst};
    },map);
    const result = await scan('depot');
    console.log(result);
    assert.ok(result.blocked > 0);
    assert.equal(result.remaining,0);
    if (process.env.CAPTURE_DIR) for (const key of ['yaw','next']) {
      await page.evaluate(({x,z,angle}) => {
        const p = __spud.player;
        p.pos.set(x,0,z); p.yaw = angle; p.pitch = 0;
        __spud.step(2);
      },{...result.worst,angle:result.worst[key]});
      await page.screenshot({path:process.env.CAPTURE_DIR+'/'+key+'.png',timeout:60000});
    }
    const maps = await page.evaluate(async () => Object.keys((await import('/world.js')).MAPS));
    for (const map of maps.filter(m => m !== 'depot')) {
      const {adjusted,samples,blocked,remaining} = await scan(map);
      console.log({map,adjusted,samples,blocked,remaining});
      assert.equal(remaining,0,map);
    }
    assert.deepEqual(errors,[]);
  } finally {
    server.kill();
    await browser?.close();
  }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
