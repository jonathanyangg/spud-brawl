// node tools/vehiclematch.cjs --revive. Three island clients on a local relay.
const assert = require('node:assert/strict');

module.exports = async function checkRevive(downed, medic, wait) {
  const session = await medic.context().newCDPSession(medic);
  const touch = (type, touchPoints = []) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const hold = async selector => {
    const b = await medic.locator(selector).boundingBox();
    assert.ok(b, selector + ' visible');
    const point = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 };
    await touch('touchStart', [point]);
    return point;
  };
  const step = (pg, n = 1) => pg.evaluate(n => { __spud.step(n); qa.send(); }, n);
  // Tiny stick motion is in the dead zone. Deliberate movement must
  // interrupt both actions, even while a second finger keeps Use down.
  const interrupt = async (field, held = []) => {
    const stick = { x: 52, y: 435, id: 2 };
    await touch('touchStart', [...held, stick]);
    assert.ok(await medic.evaluate(() => qa.stick.stick), 'stick held');
    await touch('touchMove', [...held, { ...stick, y: stick.y - 2 }]);
    await step(medic);
    assert.ok(await medic.evaluate(key => !!qa.player[key], field), field + ' survives stick dead zone');
    await touch('touchMove', [...held, { ...stick, y: stick.y - 38 }]);
    // Chromium can coalesce touchmove until the next compositor frame.
    await medic.waitForFunction(() => qa.stick.f > 0, null, { polling: 20, timeout: 3000 });
    await step(medic);
    assert.equal(await medic.evaluate(key => !!qa.player[key], field), false, field + ' cancels on movement');
    await touch('touchEnd');
    await step(medic, 12);
  };
  const shot = async (pg, name) => {
    if (process.env.CAPTURE_DIR) await pg.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png', timeout: 60000 });
  };
  await medic.setViewportSize({ width: 320, height: 568 });
  for (const pg of [downed, medic]) {
    await pg.evaluate(offset => {
      const { player: p } = qa;
      const [x, z] = __spud.SPAWNS[0];
      p.pos.set(x, 0, z + offset);
      p.vel.set(0, 0, 0);
      p.onGround = true;
      p.yaw = 0;
      p.armor = 0;
      p.protectUntil = 0;
      p.heals.medkit = 1;
      p.heals.bandage = 2;
      p.hp = offset ? 45 : 100;
      qa.send();
    }, pg === medic ? 1.5 : 0);
  }
  await medic.evaluate(async () => {
    qa.stick = (await import('/touch.js')).TOUCH;
    const { brGun } = await import('/brguns.js');
    const { player: p, game } = qa;
    p.guns.push(brGun(0));
    p.ammo.push(1);
    p.res.light = 20;
    game.fixSlots(p);
    game.switchWeapon(p, p.guns.length - 1);
    game.startReload(p);
  });
  await downed.evaluate(() => { __spud.boom(qa.player, 200); qa.send(); });
  await wait(medic, () => !!qa.net.remotes.get('driver01')?.knock);
  await step(downed);
  await shot(downed, 'down');
  await step(medic, 3);
  assert.equal(await medic.evaluate(() => __spud.nearKnocked(qa.player)?.peer), 'driver01');
  assert.ok(await medic.evaluate(() => qa.player.reloading));
  await shot(medic, 'prompt');
  assert.ok(await medic.isVisible('#prompt'));
  assert.equal(await medic.isVisible('#reloadTxt'), false, 'revive prompt takes priority over reload');
  await hold('.tUse');
  await step(medic, 18);
  assert.equal(await medic.evaluate(() => qa.player.rev?.who.peer), 'driver01');
  assert.deepEqual(await medic.evaluate(() => {
    const { game, player: p } = qa;
    game.startReload(p);
    game.startHeal(p, 'medkit');
    return [!!p.rev, !!p.reloading, !!p.useT, p.heals.medkit];
  }), [true, false, false, 1], 'revive cancels reload and excludes new reloads and heals');
  await shot(medic, 'revive-320');
  await touch('touchCancel');
  await step(medic);
  assert.equal(await medic.evaluate(() => qa.player.rev), null);
  assert.ok(await downed.evaluate(() => !!qa.player.knock));
  await interrupt('rev', [await hold('.tUse')]);
  assert.ok(await downed.evaluate(() => !!qa.player.knock));
  await medic.setViewportSize({ width: 568, height: 320 });
  await step(medic);
  await hold('.tUse');
  await step(medic, 40);
  await wait(downed, () => qa.net.remotes.get('driver02')?.revP > .3);
  await step(downed);
  await shot(downed, 'being-revived');
  await shot(medic, 'revive-568');
  await step(medic, 65);
  await touch('touchEnd');
  await wait(downed, () => !qa.player.knock && qa.player.hp > 0);
  assert.equal(await downed.evaluate(() => qa.player.hp), 30);
  await step(downed);
  await wait(medic, () => !qa.net.remotes.get('driver01')?.knock);
  await medic.setViewportSize({ width: 320, height: 568 });
  await step(medic);
  await medic.tap('.tMed');
  await interrupt('useT');
  assert.equal(await medic.evaluate(() => qa.player.heals.medkit), 1, 'interrupted heal keeps the medkit');
  await medic.tap('.tMed');
  await step(medic, 40);
  assert.equal(await medic.evaluate(() => qa.player.useT?.type), 'medkit');
  await medic.tap('.tReload');
  assert.equal(await medic.evaluate(() => qa.player.reloading), false);
  await shot(medic, 'heal');
  await step(medic, 65);
  assert.deepEqual(await medic.evaluate(() => [qa.player.hp, qa.player.heals.medkit, qa.player.heals.bandage, qa.player.useT, qa.player.rev]),
    [100, 0, 2, null, null]);
  assert.equal(await medic.isVisible('#useBar'), false);
  await medic.tap('.tReload');
  assert.ok(await medic.evaluate(() => qa.player.reloading), 'normal reload resumes after healing');
  await session.detach();
  console.log('Touch revive cancellation, second hold, relayed recovery and medkit passed');
};
