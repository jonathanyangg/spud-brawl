// node tools/vehiclematch.cjs --spectate. Three browsers in a trio against a bot squad.
const assert = require('node:assert/strict');

module.exports = async function checkSpectate(clients, wait) {
  const [host, phone, mate] = clients;
  const all = fn => Promise.all(clients.map(fn));
  const step = (page, n = 1) => page.evaluate(n => { qa.advance(n); qa.send(); }, n);
  const tap = async id => {
    const b = await phone.locator('#' + id).boundingBox();
    assert.ok(b, id + ' visible');
    await phone.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await step(phone, 4);
  };
  const capture = async (name, width) => {
    const height = width === 320 ? 568 : 320;
    await phone.setViewportSize({ width, height });
    await wait(phone, a => Math.abs(qa.game.camera.aspect - a) < .001, width / height);
    await phone.evaluate(() => { qa.advance(18); qa.game.tick(0); });
    if (name !== 'map') {
      const b = await phone.locator('#spec').boundingBox();
      assert.ok(b && (b.y + b.height <= height / 2 || b.y >= height / 2 || b.x >= width / 2 || b.x + b.width <= width / 2),
        'spectator controls leave the camera center clear');
    }
    if (process.env.CAPTURE_DIR) await phone.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '-' + width + '.png' });
  };
  // Rendering is frozen in this harness. Keep the original simulator
  // active through the long touch captures until the intentional disconnect.
  const initial = await host.evaluate(() => {
    qa.keepActive = setInterval(qa.send, 500);
    return qa.net.m;
  });
  await all((pg, i) => pg.evaluate(async i => {
    const { brGun } = await import('/brguns.js');
    const { game, player: p } = qa;
    let clock = performance.now();
    qa.advance = n => { for (let j = 0; j < n; j++) game.tick(clock += 50, false); };
    const [x, z] = __spud.SPAWNS[i];
    p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.onGround = true;
    p.protectUntil = 0;
    if (i !== 1) {
      p.guns.push(brGun(i)); p.ammo.push(i ? 3 : 17);
      game.fixSlots(p); game.switchWeapon(p, 1);
      p.hp = i ? 37 : 84; p.frags = i ? 1 : 2;
      p.heals.medkit = i ? 2 : 1; p.res[i ? 'heavy' : 'light'] = i ? 11 : 52;
    }
    qa.advance(3); qa.send();
  }, i));
  await wait(phone, () => qa.net.bots.size === 3 && qa.net.remotes.get('driver01')?.iv?.[1] === 17 && qa.net.remotes.get('driver03')?.iv?.[1] === 3);
  await phone.evaluate(() => { __spud.boom(qa.player, 200); qa.send(); });
  await wait(host, () => !!qa.net.remotes.get('driver02')?.knock);
  await step(phone, 600);
  assert.equal(await phone.evaluate(() => qa.player.alive), false);
  assert.match(await phone.textContent('#deathBy'), /bled out/i);
  await step(phone, 52);
  assert.ok(await phone.isVisible('#spec'));
  assert.equal(await phone.isVisible('#touch'), false);
  const watch = async id => {
    if (await phone.evaluate(() => qa.game.spec.who?.peer) !== id) await tap('specNext');
    assert.equal(await phone.evaluate(() => qa.game.spec.who?.peer), id);
    assert.ok(await phone.evaluate(() => qa.game.camera.position.distanceTo(qa.game.spec.who.pos) < 5), 'camera at watched teammate');
    const first = id === 'driver01';
    const hud = await phone.evaluate(() => ['hpnum', 'ammo b', 'ammo i', 'nade b'].map(id => +document.querySelector('#' + id)?.textContent));
    assert.deepEqual(hud, first ? [84, 17, 52, 2] : [37, 3, 11, 1]);
    assert.match(await phone.textContent('#wname'), first ? /SMG/ : /Sniper/);
  };
  await watch('driver01');
  await capture('spec', 320);
  await tap('specMap');
  assert.ok(await phone.isVisible('#minimap.big'));
  await capture('map', 320);
  await tap('specMap');
  assert.equal(await phone.isVisible('#minimap.big'), false);
  await capture('spec', 568);
  await watch('driver03');
  await tap('specReady');
  assert.ok(await phone.evaluate(() => qa.net.ready));
  assert.equal(await phone.textContent('#specReady'),'Cancel ready');
  await capture('ready', 568);
  await capture('ready', 320);
  for (const width of [320,568]) {
    await phone.setViewportSize({width,height:width===320?568:320});
    assert.ok(await phone.locator('#specReady').evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  }
  await watch('driver01');
  // Hand the room to the eliminated player. The camera must find another
  // living squadmate, and recover both choices when the first rejoins.
  const bid = await host.evaluate(async () => {
    const { brGun } = await import('/brguns.js');
    const b = qa.game.ents.find(e => e.ai);
    const [x, z] = __spud.SPAWNS[6];
    b.pos.set(x, 0, z); b.hp = 45; b.drop = null; b.landedAt = qa.game.now - 8;
    b.guns.push(brGun(3, 2, 1)); b.weapon = 1; b.ammo[1] = 13;
    b.res.light = 31; b.heals.bandage = 4; b.frags = 2;
    qa.game.startReload(b);
    qa.send();
    return b.bid;
  });
  await wait(phone, id => qa.net.bots.get('b' + id)?.kit?.ammo[1] === 13, bid);
  const clock = await phone.evaluate(id => {
    const b = qa.net.bots.get('b' + id);
    qa.oldBot = b;
    return [b.rlOn, b.rlAt, b.rlAt + b.rlLen];
  }, bid);
  assert.equal(clock[0], true);
  await host.evaluate(() => { clearInterval(qa.keepActive); dropRelay(); });
  await wait(phone, () => qa.net.host === qa.net.myPeer && qa.net.remotes.size === 1);
  assert.deepEqual(await phone.evaluate(id => {
    const b = qa.game.ents.find(e => e.ai && e.bid === id);
    const g = b.guns[b.weapon];
    return [b.drop, b.hp, g.id, g.rar, g.build, b.ammo[b.weapon], b.res.light, b.heals.bandage, b.frags];
  }, bid), [null, 45, 3, 2, 1, 13, 31, 4, 2], 'promoted bot remains on the ground with its kit');
  assert.deepEqual(await phone.evaluate(id => {
    const b = qa.game.ents.find(e => e.ai && e.bid === id);
    return [qa.oldBot.stopReloadSound, b.reloading, b.reloadStart, b.reloadEnd];
  }, bid), [null, ...clock], 'old audio stops while the new host keeps the bot reload clock');
  await step(phone);
  assert.equal(await phone.evaluate(() => qa.game.spec.who?.peer), 'driver03');
  assert.equal(await phone.isVisible('#specNext'), false);
  await all(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 2));
  await step(phone);
  await watch('driver01');
  await host.evaluate(() => { __spud.boom(qa.player, 200); qa.send(); });
  await wait(phone, () => !!qa.net.remotes.get('driver01')?.knock);
  await step(phone);
  await capture('down', 320);
  assert.match(await phone.textContent('#specHp'), /down/i);
  // Eliminate the final standing teammate and let the remaining knock resolve.
  await mate.evaluate(() => { __spud.boom(qa.player, 200); qa.send(); });
  await wait(host, () => qa.net.remotes.get('driver03')?.dead);
  await step(host, 3);
  await all(pg => wait(pg, () => __spud.state === 'over'));
  assert.equal(await phone.isVisible('#spec'), false);
  await all(pg => pg.evaluate(() => {
    if (!qa.net.ready) document.querySelector('#againBtn').click();
    qa.send();
  }));
  await wait(phone, () => {
    qa.game.readyOutFrame();
    return __spud.state === 'playing';
  });
  await all(pg => wait(pg, m => qa.net.m > m && __spud.state === 'playing' && qa.player.alive, initial));
  await step(phone);
  assert.deepEqual(await phone.evaluate(() => [qa.game.spec.who, qa.player.deaths, qa.player.guns.length, qa.player.drop?.stage, qa.net.ready]), [null, 0, 1, 'ride', false]);
  await wait(phone, () => qa.net.remotes.get('driver03')?.m === qa.net.m);
  assert.ok(await phone.evaluate(m => {
    const mate = qa.net.remotes.get('driver03');
    qa.sync.applyRemote('driver03', { v: 1, p: [0, 0, 0], m, dd: 1, rd: 1, hp: 0 });
    return mate.m === qa.net.m && !mate.dead && !mate.ready;
  }, initial), 'late elimination and ready vote cannot leak across rounds');
  // After the rematch, the first two players go out. The reconnecting
  // spectator receives the dead leader and enemy bots before the living mate.
  await all(pg => pg.evaluate(() => { qa.player.drop = null; qa.send(); }));
  await wait(host, () => qa.net.bots.size === 3 && qa.net.remotes.get('driver03')?.m === qa.net.m);
  await phone.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  await wait(host, () => qa.net.remotes.get('driver02')?.dead);
  await host.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  await wait(phone, () => qa.net.remotes.get('driver01')?.dead);
  await step(host, 55);
  assert.equal(await host.evaluate(() => qa.game.spec.who?.peer), 'driver03');
  await host.evaluate(() => { qa.lastSocket = dropRelay; dropRelay(); });
  await wait(host, () => qa.lastSocket !== dropRelay && qa.net.status === 'ready' && qa.net.remotes.size === 2);
  await step(host);
  assert.deepEqual(await host.evaluate(() => [__spud.state, qa.game.spec.who?.peer]), ['playing', 'driver03'],
    'wait for the surviving teammate before declaring a squad wipe');
  console.log('Squad bleed-out, spectator touch controls and HUD, host reconnect and rematch passed');
};
