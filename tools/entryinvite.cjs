// node tools/entryinvite.cjs — real animation frames and local private room.
// Hold detail separately on each client. Upgrade the host while it is
// ready and the touch guest after both have spawned.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = 28787, url = 'http://localhost:' + port + '/', code = 'spud-entry';
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  const errors = [], releases = [];
  const recover = process.argv.includes('--recover');
  let browser;
  try {
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Local relay unavailable'); })]);
    browser = await chromium.launch();
    const wait = (page, fn) => page.waitForFunction(fn, undefined, { polling: 100, timeout: 120000 })
      .catch(e => { throw Error(fn.toString() + ' ' + e.message); });
    const client = async touch => {
      const page = await browser.newPage({ hasTouch: touch, viewport: touch ?
        { width: 640, height: 360 } : { width: 800, height: 500 } });
      page.setDefaultTimeout(120000);
      page.on('pageerror', e => errors.push(e.name));
      const gate = new Promise(resolve => releases.push(resolve));
      let previews = 0;
      await page.route('**/models/{operator,soldier}.v1.glb', async route => {
        const preview = route.request().url().endsWith('operator.v1.glb');
        if (recover && (!preview || ++previews===1)) return route.abort();
        if (!recover && preview) return route.continue();
        await gate;
        await route.continue().catch(() => {}); // teardown can cancel a held request
      });
      await page.addInitScript(touch => {
        localStorage.spudbrawl = JSON.stringify({ quality: 'low', room: 'spud-entry', game: 'ffa', map: 'depot',
          pub: false, mode: 'online', bots: 0, name: touch ? 'Guest' : 'Host' });
      }, touch);
      return page;
    };
    const host = await client(false), guest = await client(true);
    const both = fn => Promise.all([host, guest].map(fn));
    const shot = async (pg, name) => {
      if (process.env.CAPTURE_DIR) await pg.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' });
    };
    await host.goto(url, { waitUntil: 'domcontentloaded' });
    await host.evaluate(() => __spud.startGame());
    await wait(host, () => __spud.state === 'lobby' && __spud.net.status === 'ready');
    assert.equal(host.url(), url + '#room=' + code);
    await guest.goto(host.url(), { waitUntil: 'domcontentloaded' });
    if (recover) {
      await both(pg => wait(pg, async () => {
        const { ST } = await import('/stage.js');
        return __spud.state === 'lobby' && ST.men.size===2 &&
          [...ST.men.values()].every(m=>m.mesh.userData.fallbackGun);
      }));
      await host.click('#lobbyReady');
      await wait(guest, () => __spud.net.remotes.values().next().value.ready);
      await both(pg=>pg.evaluate(async ()=>{
        const {ST} = await import('/stage.js');
        window.before = {ST, meshes:[...ST.men.values()].map(m=>m.mesh), button:document.querySelector('#lobbyReady')};
        dispatchEvent(new Event('online'));
      }));
      await shot(host,'lobby-before');
      for (const release of releases) release();
      await both(pg=>wait(pg,()=>before.meshes.every(m=>m.userData.model?.gunId>=0)));
      await both(async pg=>{
        assert.ok(await pg.evaluate(()=>before.button===document.querySelector('#lobbyReady') &&
          [...before.ST.men.values()].every((m,i)=>m.mesh===before.meshes[i] && !m.mesh.userData.fallbackGun)));
      });
      assert.ok(await host.evaluate(()=>__spud.net.ready));
      await shot(host,'lobby-restored');
      await guest.tap('#lobbyReady');
      await both(pg=>wait(pg,async ()=>{
        const {vm} = await import('/viewmodel.js');
        let arms=false;
        vm.root.parent.traverseVisible(m=>{if(m.isSkinnedMesh) arms=true;});
        return __spud.state==='playing' && arms && __spud.net.remotes.size===1;
      }));
      assert.deepEqual(errors,[]);
      console.log('Both lobbies recovered in place, stayed ready and spawned with skinned arms');
      return;
    }
    await both(pg => wait(pg, async () => {
      const { ST } = await import('/stage.js');
      return __spud.state === 'lobby' && __spud.net.remotes.size === 1 && ST.men.size === 2 &&
        __spud.MODELS.files.get('/models/soldier.v1.glb')?.state === 'loading' &&
        [...ST.men.values()].every(m => m.mesh.userData.model?.gunId >= 0);
    }));
    await both(async pg => {
      const status = await pg.evaluate(async () => {
        const { ST } = await import('/stage.js'), { vm } = await import('/viewmodel.js');
        const models = __spud.MODELS.files;
        const rigs = [...ST.men.values()].map(m => m.mesh.userData.model);
        const remote = __spud.net.remotes.values().next().value.mesh.userData.model;
        const scene = vm.root.parent;
        const qa = window.entry = { ST, rigs, remote, frames: 0, missing: 0, replacements: 0 };
        scene.onAfterRender = () => {
          if (__spud.state !== 'playing') return;
          qa.frames++;
          let arms;
          scene.traverseVisible(m => { if (m.isSkinnedMesh) arms = m; });
          if (!arms) qa.missing++;
          else if (!qa.arms) qa.arms = arms;
          else if (qa.arms !== arms) qa.replacements++;
        };
        return [models.get('/models/operator.v1.glb')?.state, models.get('/models/soldier.v1.glb')?.state,
          rigs.every(r => r.mats.every(m => m.map && !m.normalMap)), !!remote];
      });
      assert.deepEqual(status, ['ready', 'loading', true, true]);
    });
    await shot(host, 'invite-preview');
    await host.click('#lobbyReady');
    await wait(guest, () => __spud.net.remotes.values().next().value.ready);
    releases[0]();
    await wait(host, () => entry.rigs.every(r => r.mats.every(m => !!m.normalMap)));
    assert.ok(await host.evaluate(() => __spud.state === 'lobby' && __spud.net.ready &&
      [...entry.ST.men.values()].every((m,i) => m.mesh.userData.model === entry.rigs[i])));
    console.log('Host detailed while ready with both preview rigs intact');
    await guest.tap('#lobbyReady');
    await both(pg => wait(pg, () => entry.frames >= 3 && __spud.player.onGround));
    assert.ok(await guest.evaluate(() => {
      const { player, net } = __spud;
      entry.start = player.pos.clone();
      entry.match = net.m;
      return !entry.arms.material.normalMap && net.remotes.values().next().value.mesh.userData.model === entry.remote;
    }));
    await shot(guest, 'invite-hands');
    releases[1]();
    await wait(guest, () => entry.arms.material.normalMap && entry.remote.mats.every(m => !!m.normalMap));
    await guest.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await shot(guest, 'invite-detail');
    assert.ok(await guest.evaluate(() => __spud.net.m === entry.match && __spud.player.pos.distanceTo(entry.start) < 0.01));
    await both(async pg => {
      const status = await pg.evaluate(() => [__spud.state, __spud.net.ready, __spud.net.remotes.size,
        entry.remote === __spud.net.remotes.values().next().value?.mesh.userData.model,
        !!entry.arms?.material.normalMap, entry.missing, entry.replacements, entry.frames]);
      const frames = status.pop();
      console.log(pg === host ? 'Host' : 'Guest', frames, 'view-model frames');
      assert.deepEqual(status, ['playing', false, 1, true, true, 0, 0]);
    });
    assert.deepEqual(errors, []);
    console.log('Invite and countdown passed. Both clients drew hands from the first gameplay frame. Detail preserved guest position and rigs.');
  } finally {
    for (const release of releases) release();
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.stack.split('?')[0]); process.exitCode = 1; });
