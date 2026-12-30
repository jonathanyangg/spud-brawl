// Run from the repo root with Playwright and Chromium installed.
// Uses only an isolated local relay. No accounts, public rooms or paid services.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = 28771;
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  let browser;
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Local Depot relay could not start'); })
    ]);
    browser = await chromium.launch();
    const errors = [];
    const clients = await Promise.all([0, 1].map(async id => {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        localStorage.spudbrawl = JSON.stringify({ quality: 'low', map: 'depot' });
        // Simulate losing the host connection without calling leaveRoom.
        window.WebSocket = class extends WebSocket {
          send(data) {
            if (!window.delayMs) return super.send(data);
            setTimeout(() => { if (this.readyState === 1) super.send(data); }, window.delayMs);
          }
          constructor(...args) {
            super(...args);
            window.disconnectRelay = () => this.close();
          }
        };
        window.requestAnimationFrame = () => 0;
      });
      await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
      await page.evaluate(async id => {
        const game = await import('/game.js'), sync = await import('/netsync.js');
        const { net, player, settings } = __spud;
        let clock = performance.now() + 500;
        window.qa = {
          net, player, sync, game, peer: () => net.remotes.values().next().value,
          advance(count) { for (let i = 0; i < count; i++) game.tick(clock += 50, false); }
        };
        document.querySelector('#nameIn').value = 'QA' + id;
        Object.assign(settings, { mode: 'online', room: 'depotcheck', game: 'ffa', bots: 0, pub: false, map: 'depot' });
        __spud.startGame();
      }, id);
      return page;
    }));
    const both = fn => Promise.all(clients.map(fn));
    const wait = (page, fn, arg) => page.waitForFunction(fn, arg, { polling: 100, timeout: 30000 });
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1 && qa.net.map === 'depot'));
    await both(pg => pg.evaluate(() => {
      qa.net.ready = true;
      qa.sync.netSend(true);
      __spud.renderLobbyUI();
    }));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing' && qa.peer().alive;
    }));
    await both(pg => pg.evaluate(() => qa.advance(65))); // spawn protection

    // Both clients walk separate routes with delayed outgoing packets. Sample
    // each endpoint on the opposite client after its normal interpolation.
    async function walk(routes) {
      const ends = await both((pg, id) => pg.evaluate(async ([x, z, dir, goal, height]) => {
        const { keys } = await import('/player.js');
        const p = qa.player;
        window.delayMs = 80;
        p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.onGround = true;
        p.yaw = -dir * Math.PI / 2;
        keys.KeyW = true;
        for (let i = 0; i < 36 && dir * (goal - p.pos.x) > 0; i++) {
          qa.advance(1);
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        keys.KeyW = false;
        qa.advance(6);
        if (dir * (p.pos.x - goal) < 0 || Math.abs(p.pos.y - height) > .01 || !p.onGround)
          throw Error('Route blocked at ' + p.pos.toArray().join(','));
        qa.sync.netSend(true);
        return p.pos.toArray();
      }, routes[id]));
      await both((pg, id) => wait(pg, end => {
        qa.sync.updateRemotes(.05);
        return qa.peer().pos.toArray().every((v, i) => Math.abs(v - end[i]) < .05);
      }, ends[1 - id]));
      await both(pg => pg.evaluate(() => { window.delayMs = 0; }));
    }
    for (const z of [8.5, 21]) {
      await walk([[-2.7, -z, 1, 2.3, 0], [2.7, z, -1, -2.3, 0]]);
      await walk([[2.7, -z, -1, -2.3, 0], [-2.7, z, 1, 2.3, 0]]);
    }
    await walk([[-14.8, -12, 1, -8.5, 3.2], [-14.8, 12, 1, -8.5, 3.2]]);
    console.log('Two clients covered all four doorways in each direction and both platform stairs with 80 ms send delay');

    async function exchange(x0, x1, z, blocked) {
      for (const shooter of [0, 1]) {
        await both((pg, id) => pg.evaluate(({ x, id, z }) => {
          const p = qa.player;
          p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.onGround = true; p.hp = 100;
          p.yaw = (id ? 1 : -1) * Math.PI / 2; p.pitch = 0;
          // Remove random spread to isolate grazing shots within centimetres.
          p.guns[p.weapon] = { ...p.guns[p.weapon], spread: 0 };
          qa.advance(10);
          qa.sync.netSend(true);
        }, { x: id ? x1 : x0, id, z }));
        await both((pg, id) => wait(pg, ({ x, z }) => {
          const r = qa.peer();
          return r.alive && Math.abs(r.target.z - z) < .01 && Math.abs(r.target.x - x) < .01;
        }, { x: id ? x0 : x1, z }));
        await both(pg => pg.evaluate(() => qa.sync.updateRemotes(1)));
        const seq = await clients[shooter].evaluate(() => {
          const before = qa.net.seq;
          if (!__spud.tryFire(qa.player) || qa.net.seq <= before) throw Error('No shot sent');
          return qa.net.seq;
        });
        const receiver = clients[1 - shooter];
        await wait(receiver, seq => qa.net.lastSeq.get(qa.peer().peer) >= seq, seq);
        const hp = await receiver.evaluate(() => qa.player.hp);
        assert.ok(blocked ? hp === 100 : hp < 100, `shooter ${shooter}, z=${z}, blocked=${blocked}, received HP=${hp}`);
        await new Promise(resolve => setTimeout(resolve, 320)); // respect the relay fire rate
      }
    }
    for (const z of [-21, -8.5, 8.5, 21]) {
      await exchange(-2.55, 2.55, z, false);
      await exchange(-2.55, 2.55, z + 2, true);
    }
    // Verify automatic reconnection and a shared rematch after host transfer.
    const host = (await both(pg => pg.evaluate(() => qa.net.host === qa.net.myPeer))).indexOf(true);
    assert.notEqual(host, -1);
    await clients[host].evaluate(() => disconnectRelay());
    await wait(clients[1 - host], () => qa.net.host === qa.net.myPeer);
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
    await wait(clients[host], () => qa.net.host === qa.peer().peer);
    await both(pg => pg.evaluate(() => {
      qa.game.endGame(qa.player);
      qa.sync.netSend(true);
    }));
    await both(pg => wait(pg, () => __spud.state === 'over' && document.querySelector('#mastery')));
    const first = await clients[0].evaluate(() => qa.net.m);
    await both(pg => pg.evaluate(() => document.querySelector('#againBtn').click()));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'over') qa.advance(1);
      return __spud.state === 'playing';
    }));
    await both(pg => wait(pg, m => __spud.state === 'playing' && qa.net.m === m && qa.peer().m === m, first + 1));
    await both(pg => pg.evaluate(() => qa.advance(65)));
    await exchange(-2.55, 2.55, -8.5, false);
    await both(pg => pg.evaluate(() => qa.game.endGame(qa.player)));
    assert.deepEqual(errors, []);
    console.log('Depot multiplayer passed — 16 freight shots, host transfer, reconnect and two rematch shots');
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
