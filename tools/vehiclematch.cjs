// Two original Spud Island clients and an isolated local relay, with no accounts.
// Freeze animation and advance the driving and interpolation functions directly.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = 28797;
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  let browser;
  try {
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Local relay unavailable'); })]);
    browser = await chromium.launch();
    const errors = [], clients = [];
    const wait = (pg, fn, arg) => pg.waitForFunction(fn, arg, { polling: 80, timeout: 30000 });
    for (const peer of ['driver01', 'driver02']) {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      page.on('pageerror', e => errors.push(e.name));
      await page.addInitScript(() => {
        localStorage.spudbrawl = JSON.stringify({ quality: 'low', map: 'island', game: 'br' });
        window.requestAnimationFrame = () => 0;
        window.WebSocket = class extends WebSocket {
          constructor(url) { super(url); window.dropRelay = () => this.close(); }
        };
      });
      await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
      await page.evaluate(async id => {
        const { net, settings, player } = __spud;
        const game = await import('/game.js'), sync = await import('/netsync.js'), cars = await import('/vehicles.js');
        net.myPeer = id;
        window.qa = { net, game, sync, cars, player, car: () => cars.VEH[0], other: () => net.remotes.values().next().value,
          send: () => sync.netSend(true), settle: () => { for (let i = 0; i < 35; i++) cars.updateVehicles(.05); } };
        document.querySelector('#nameIn').value = id;
        Object.assign(settings, { mode: 'online', room: 'tractorqa', game: 'br', map: 'island', bots: 0, sq: 1, pub: false });
        __spud.startGame();
      }, peer);
      await wait(page, () => qa.net.status === 'ready');
      clients.push(page);
    }
    const both = fn => Promise.all(clients.map(fn)), [driver, observer] = clients;
    await both(pg => wait(pg, () => qa.net.remotes.size === 1 && qa.net.map === 'island'));
    await both(pg => pg.evaluate(() => { qa.net.ready = true; qa.send(); __spud.renderLobbyUI(); }));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing' && qa.other().alive;
    }));
    await both(pg => pg.evaluate(() => { qa.player.drop = null; qa.send(); }));
    const route = await driver.evaluate(() => {
      const v = qa.car(), origin = [v.x, v.z];
      qa.cars.enterVehicle(qa.player, v);
      for (let i = 0; i < 16; i++) qa.cars.driveVehicle(qa.player, .05, 1, 0);
      qa.send();
      return [Math.hypot(v.x - origin[0], v.z - origin[1]), qa.cars.vehicleState(v)];
    });
    assert.ok(route[0] > .2, 'the tractor moved');
    const seated = () => qa.car().driver === qa.other() && qa.other().vehicle === qa.car() && qa.other().seated;
    await wait(observer, seated);
    const observed = () => observer.evaluate(() => {
      qa.settle();
      const v = qa.car();
      return [qa.cars.vehicleState(v), v.driver === qa.other(), qa.other()?.seated,
        Math.abs((v.box.min.x + v.box.max.x) / 2 - v.x) < .01];
    });
    assert.deepEqual(await observed(), [route[1], true, true, true]);
    await driver.evaluate(() => { qa.game.setState('paused'); qa.send(); });
    await wait(observer, () => !qa.other().alive && !qa.other().dead);
    const paused = await observed();
    console.log('Paused tractor seat retained', paused[1], paused[2]);
    assert.deepEqual(paused.slice(1), [true, true, true]);
    await driver.evaluate(() => { qa.game.setState('playing'); qa.send(); });
    await wait(observer, seated);
    await driver.evaluate(() => dropRelay());
    await wait(observer, () => qa.net.host === qa.net.myPeer);
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
    await wait(observer, seated);
    assert.deepEqual(await observed(), [route[1], true, true, true]);
    await driver.evaluate(() => { qa.cars.exitVehicle(qa.player); qa.send(); });
    await wait(observer, () => !qa.car().driver && !qa.other().seated && !qa.other().vehicle);
    await both(pg => pg.evaluate(() => { qa.cars.enterVehicle(qa.player, qa.car()); }));
    await both(pg => pg.evaluate(() => qa.send()));
    await wait(observer, seated);
    const owners = await both(pg => pg.evaluate(() => [!!qa.player.vehicle, !!qa.other().vehicle, qa.other().seated]));
    assert.deepEqual(owners, [[true, false, false], [false, true, true]]);
    // On a third player's view, either order must choose the same seat.
    // Exercise the actual receiver against the existing tractor and collider.
    const checks = await observer.evaluate(() => {
      const v = qa.car(), { remoteVehicle, releaseDriver, vehicleState } = qa.cars;
      const low = { peer: 'aaa1', remote: true }, high = { peer: 'zzz2', remote: true };
      releaseDriver(qa.other());
      const packet = vehicleState(v);
      const claim = who => remoteVehicle(who, packet, qa.net.myPeer);
      const results = [];
      for (const order of [[high, low], [low, high]]) {
        for (const who of order) claim(who);
        results.push(v.driver === low && low.seated && low.vehicle === v && !high.seated && !high.vehicle);
        releaseDriver(low);
      }
      // Last driver turned in place just before leaving. The collision box
      // must reach the same final heading as the mesh after interpolation.
      packet[4] = 0;
      claim(high); releaseDriver(high); qa.settle();
      results.push(!v.target && v.yaw === 0 && v.mesh.rotation.y === 0 && !v.driver);
      packet[4] = 2 * Math.PI + 0.25;
      claim(low); qa.settle();
      results.push(Math.abs(v.yaw - .25) < .001);
      return results;
    });
    assert.deepEqual(checks, [true, true, true, true]);
    assert.deepEqual(errors, []);
    console.log('Spud Island drive, collider, pause, reconnect, exit and simultaneous claims ok');
  } finally { await browser?.close(); server.kill(); }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
