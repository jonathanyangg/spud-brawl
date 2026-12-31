// node tools/vehiclematch.cjs --flight. Real relay, frozen client clocks.
const assert = require('node:assert/strict');

module.exports = async function flight([host, phone, ally], wait) {
  const map = '[data-k=map]';
  const portrait = { width: 320, height: 568 }, landscape = { width: 568, height: 320 };
  const step = (n = 1) => phone.evaluate(n => { __spud.step(n); qa.send(); }, n);
  const capture = async name => {
    if (process.env.CAPTURE_DIR) await phone.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png', timeout: 60000 });
  };
  const point = async (selector, id, x = .5, y = .5) => {
    const b = await phone.locator(selector).boundingBox();
    assert.ok(b, selector + ' visible');
    return { x: b.x + x * b.width, y: b.y + y * b.height, id };
  };
  const tap = async (selector, x, y) => {
    const p = await point(selector, 1, x, y);
    await phone.touchscreen.tap(p.x, p.y);
    await step();
  };
  await phone.setViewportSize(portrait);
  for (const page of [host, phone, ally]) await page.evaluate(async () => {
    qa.pings = (await import('/ping.js')).pings;
  });
  await phone.evaluate(async () => {
    qa.touch = (await import('/touch.js')).TOUCH;
    qa.input = await import('/player.js');
    qa.stage = () => qa.player.drop?.stage;
    qa.held = () => [qa.touch.stick, qa.game.bound('shoot'), qa.input.fireLatch];
  });
  await step();
  assert.equal(await phone.evaluate(() => qa.stage()), 'ride');
  assert.ok(await phone.evaluate(() => Math.abs(qa.game.camera.position.y - __spud.FLIGHT.y) < 32),
    'first frame camera near the blimp, even at maximum pitch');
  assert.equal(await phone.isVisible('.tJump'), false, 'no jump control before reaching the island');
  assert.match(await phone.textContent('#prompt'), /Jump in [0-9]+s/);
  await capture('ride-320');
  await tap(map);
  assert.ok(await phone.isVisible('#minimap.big'));
  await tap('#minimap.big', .25, .65);
  await capture('map-320');
  await wait(host, () => qa.pings.has('driver02'));
  const checkPing = () => {
    const p = qa.pings.get('driver02');
    return Math.abs(p.x / __spud.LIMIT + .5) < .02 && Math.abs(p.z / __spud.LIMIT - .3) < .02;
  };
  assert.ok(await host.evaluate(checkPing), 'squad received the marked position');
  await wait(ally, () => qa.pings.has('driver02'));
  assert.ok(await ally.evaluate(checkPing), 'second squadmate received the marked position');
  await phone.setViewportSize(landscape);
  await step(9);
  await tap('#minimap.big', .75, .35);
  await wait(host, () => qa.pings.get('driver02')?.x > 0);
  await capture('map-568');
  await tap(map);
  assert.equal(await phone.isVisible('#minimap.big'), false);
  // Jump inside the valid window, deploy manually and fly down to the island.
  await phone.evaluate(() => { const f = __spud.FLIGHT; f.t0 = qa.game.now - f.dur * .5; });
  await step();
  await capture('jump-568');
  await tap('.tJump');
  await step(8);
  assert.equal(await phone.evaluate(() => qa.stage()), 'fall');
  assert.match(await phone.textContent('#prompt'), /Open glider.*[0-9]+ m/);
  await capture('fall-568');
  await phone.setViewportSize(portrait);
  await step();
  await capture('fall-320');
  await tap('.tJump');
  assert.equal(await phone.evaluate(() => qa.stage()), 'glide');
  await wait(host, () => qa.net.remotes.get('driver02')?.drop?.stage === 'glide');
  assert.match(await phone.textContent('#prompt'), /Gliding.*[0-9]+ m/);
  await capture('glide-320');
  await step(800);
  assert.equal(await phone.evaluate(() => qa.stage()), undefined);
  await wait(host, () => qa.net.remotes.get('driver02')?.drop === null);
  await capture('land-320');

  // Hold the stick and trigger while opening the map or rotating the phone.
  const session = await phone.context().newCDPSession(phone);
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  for (const open of [true, false]) {
    const fingers = [{ x: 50, y: 440, id: 1 }, await point('.tFire', 2)];
    await touch('touchStart', ...fingers);
    assert.deepEqual(await phone.evaluate(() => qa.held()), [true, true, true]);
    if (open) await touch('touchStart', ...fingers, await point(map, 3));
    else await phone.setViewportSize(landscape);
    await wait(phone, () => !qa.held().some(Boolean));
    await touch('touchEnd');
    if (open) {
      assert.ok(await phone.isVisible('#minimap.big'));
      await tap(map);
    }
  }
  await step();
  const yaw = await phone.evaluate(() => qa.player.yaw);
  await touch('touchStart', { x: 330, y: 125, id: 1 });
  await touch('touchMove', { x: 370, y: 125, id: 1 });
  await wait(phone, old => old !== qa.player.yaw, yaw);
  await touch('touchEnd');

  // Put a known storm edge beside the player. Check damage and the escape cue.
  const hp = await phone.evaluate(() => {
    const p = qa.player;
    p.protectUntil = 0; p.armor = 0;
    Object.assign(__spud.storm, { x: p.pos.x + 59.9, z: p.pos.z, r: 25, tick: 0, dps: 4 });
    return p.hp;
  });
  await step();
  assert.equal(await phone.evaluate(() => qa.player.hp), hp - 2);
  assert.ok(await phone.isVisible('#stormWarning'));
  assert.match(await phone.textContent('#stormWarning'), /Safe E 35 m/);
  await capture('storm-568');
  await tap(map);
  assert.ok(await phone.isVisible('#stormWarning'));
  await capture('storm-map-568');
  await phone.setViewportSize(portrait);
  await step();
  await capture('storm-map-320');
  await tap(map);
  await capture('storm-320');
  await phone.evaluate(() => { __spud.storm.x = qa.player.pos.x; });
  await step();
  assert.equal(await phone.isVisible('#stormWarning'), false);

  // The other squadmate misses the jump window and never presses Jump.
  assert.deepEqual(await host.evaluate(() => {
    const f = __spud.FLIGHT;
    f.t0 = qa.game.now - f.dur * f.inEnd;
    const stages = [];
    let clock = performance.now();
    for (let i = 0; i < 1200 && qa.player.drop; i++) {
      qa.game.tick(clock += 50, false);
      const s = qa.player.drop?.stage ?? 'landed';
      if (s !== stages.at(-1)) stages.push(s);
    }
    return stages;
  }), ['fall', 'glide', 'landed']);
  // A desktop squadmate can still mark with their map key and mouse.
  await host.keyboard.press('KeyM');
  await host.evaluate(() => __spud.step(2));
  assert.ok(await host.isVisible('#minimap.big'));
  const before = await host.evaluate(() => qa.player.yaw);
  const box = await host.locator('#minimap').boundingBox();
  await host.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await wait(phone, () => qa.pings.has('driver01'));
  await host.keyboard.press('KeyM');
  assert.equal(await host.isVisible('#minimap.big'), false);
  assert.equal(await host.evaluate(() => qa.player.yaw), before);
  console.log('Squad map pings, manual and automatic deployment, landing, interrupted controls and storm recovery passed');
};
