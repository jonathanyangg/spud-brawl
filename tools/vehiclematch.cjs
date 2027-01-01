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
    const flight = process.argv.includes('--flight'), revive = process.argv.includes('--revive');
    const botround = process.argv.includes('--botround');
    const endgame = process.argv.includes('--endgame');
    const reloads = process.argv.includes('--reloads'), loot = reloads || process.argv.includes('--loot'), spectate = process.argv.includes('--spectate');
    const inventory = botround || endgame || spectate || loot || flight || revive || process.argv.includes('--inventory');
    const peers = botround ? ['driver01', 'driver02'] : endgame ? ['driver01', 'driver02', 'driver04', 'driver05', 'driver03'] : inventory ? ['driver01', 'driver02', 'driver03'] : ['driver01', 'driver02'];
    for (const peer of peers) {
      const page = await browser.newPage({ hasTouch: inventory && peer === 'driver02', viewport: { width: 640, height: 360 } });
      page.on('pageerror', e => errors.push(e.name));
      if (process.argv.includes('--steps') && process.argv.includes('--fallback')) {
        await page.route(/\/snd\/(?:land|slide-\w+)-.*\.mp3$/, route => route.abort());
      }
      await page.addInitScript(() => {
        localStorage.spudbrawl = JSON.stringify({ quality: 'low', map: 'island', game: 'br' });
        window.requestAnimationFrame = () => 0;
        window.WebSocket = class extends WebSocket {
          constructor(url) { super(url); window.dropRelay = () => this.close(); }
        };
      });
      await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
      await page.evaluate(async ({ id, inventory, revive, trio }) => {
        const { net, settings, player } = __spud;
        const game = await import('/game.js'), sync = await import('/netsync.js'), cars = await import('/vehicles.js');
        net.myPeer = id;
        window.qa = { net, game, sync, cars, player, car: () => cars.VEH[0], other: () => net.remotes.values().next().value,
          send: () => sync.netSend(true), settle: () => { for (let i = 0; i < 35; i++) cars.updateVehicles(.05); } };
        document.querySelector('#nameIn').value = revive && id === 'driver01' ? 'WWWWWWWWWWWWWW01' : id;
        if (revive || trio) Object.assign(settings, { fill: 0, teams: 2 });
        Object.assign(settings, { mode: 'online', room: 'tractorqa', game: 'br', map: 'island', bots: 0, sq: trio ? 3 : inventory ? 2 : 1, pub: false });
        __spud.startGame();
      }, { id: peer, inventory, revive: botround || revive || spectate || endgame, trio: flight || loot || spectate });
      await wait(page, () => qa.net.status === 'ready');
      clients.push(page);
    }
    const both = fn => Promise.all(clients.map(fn)), [driver, observer] = clients;
    await both(pg => wait(pg, n => qa.net.remotes.size === n && qa.net.map === 'island', peers.length - 1));
    await both(pg => pg.evaluate(() => { qa.net.ready = true; qa.send(); __spud.renderLobbyUI(); }));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing' && qa.other().alive;
    }));
    if (flight) {
      await require('./flightcheck.cjs')(clients, wait);
      assert.deepEqual(errors, []);
      return;
    }
    await both(pg => pg.evaluate(() => { qa.player.drop = null; qa.send(); }));
    if (process.argv.includes('--steps')) {
      await require('./stepcheck.cjs')(clients, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (botround) {
      await require('./botround.cjs')(clients, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (endgame) {
      await require('./endgamecheck.cjs')(clients, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (loot || spectate) {
      await require(reloads ? './reloadcheck.cjs' : spectate ? './specCheck.cjs' : './lootcheck.cjs')(clients, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (inventory) {
      await require(revive ? './revivecheck.cjs' : './brinventory.cjs')(driver, observer, wait);
      assert.deepEqual(errors, []);
      return;
    }
    const spawnPose = await driver.evaluate(() => qa.cars.vehicleState(qa.car()));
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
    // Disconnect the observer before the driver moves again. The relay
    // retains only the final presence, which has no occupied seat.
    await observer.evaluate(() => dropRelay());
    await wait(driver, () => !qa.net.remotes.size);
    const parked = await driver.evaluate(() => {
      for (let i = 0; i < 10; i++) qa.cars.driveVehicle(qa.player, .05, 1, .25);
      qa.cars.exitVehicle(qa.player); qa.send();
      return qa.cars.vehicleState(qa.car());
    });
    assert.notDeepEqual(parked.slice(1, 5), route[1].slice(1, 5));
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
    await wait(observer, () => !qa.car().driver && !qa.other().seated && !qa.other().vehicle);
    assert.deepEqual(await observed(), [parked, false, false, true], 'parked pose and collision after an unseen exit');
    // A change of driver produces a newer park. Delayed copies of the
    // first park may not move an occupied vehicle or undo the second park.
    const original = await driver.evaluate(() => qa.cars.parkedState(qa.net.myPeer, true));
    assert.equal(original.length, 1);
    const moved = await observer.evaluate(records => {
      qa.cars.enterVehicle(qa.player, qa.car());
      for (let i = 0; i < 18; i++) qa.cars.driveVehicle(qa.player, .05, -1, -.3);
      const before = qa.cars.vehicleState(qa.car());
      qa.cars.syncParked(records, qa.other().peer, true);
      const after = qa.cars.vehicleState(qa.car());
      qa.cars.exitVehicle(qa.player); qa.send();
      return [before, after, qa.cars.vehicleState(qa.car())];
    }, original);
    assert.deepEqual(moved[0], moved[1]);
    assert.notDeepEqual(moved[2], parked);
    await wait(driver, () => qa.car().parkRev === 2);
    const cached = await driver.evaluate(records => {
      const { syncParked, vehicleState, parkedState } = qa.cars;
      syncParked(records, qa.net.myPeer, true);
      syncParked([[0, 1, 0, 1, 0, 3, 'fakeowner']], qa.other().peer, false);
      syncParked([[0, 1, 0, 1, null, 3, qa.other().peer]], qa.other().peer, false);
      return [vehicleState(qa.car()), parkedState(qa.net.myPeer, true), parkedState(qa.net.myPeer, false)];
    }, original);
    assert.deepEqual(cached[0], moved[2]);
    assert.equal(cached[1].length, 1);
    assert.equal(cached[1][0][6], 'driver02');
    assert.equal(cached[2], undefined);
    console.log('Missed parking recovered, meters moved', Math.hypot(parked[1] - route[1][1], parked[3] - route[1][3]).toFixed(2));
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
    // A rematch must not keep the previous parked transform, even if a
    // packet carrying that parking state arrives after reset.
    const rematch = await driver.evaluate(records => {
      const previous = qa.net.m, id = qa.other().peer;
      qa.game.beginMatch(previous + 1, false);
      qa.sync.applyRemote(id, { v: 1, p: [0, 0, 0], m: previous, vp: records });
      return [qa.cars.vehicleState(qa.car()), qa.car().parkRev, qa.car().parked];
    }, cached[1]);
    assert.deepEqual(rematch, [spawnPose, 0, null]);
    assert.deepEqual(errors, []);
    console.log('Spud Island drive, collider, pause, reconnect, parking, simultaneous claims and rematch ok');
  } finally { await browser?.close(); server.kill(); }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
