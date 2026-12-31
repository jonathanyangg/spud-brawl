// node tools/vehiclematch.cjs --inventory. Three squadmates in a private room.
const assert = require('node:assert/strict');

module.exports = async function checkInventory(page, mate, wait) {
  await page.setViewportSize({ width: 1024, height: 640 });
  await mate.setViewportSize({ width: 844, height: 390 });
  for (const client of [page, mate]) await client.evaluate(async () => {
    const { player: p, game } = qa;
    const { brGun } = await import('/brguns.js');
    qa.touch = await import('/touch.js');
    const spawn = __spud.SPAWNS[qa.touch.touchUI() ? 2 : 0];
    p.pos.set(spawn[0], 0, spawn[1]);
    p.vel.set(0, 0, 0);
    p.onGround = true;
    p.protectUntil = 0;
    p.guns.push(brGun(0, 2, 1), brGun(1), brGun(2));
    p.ammo = [0, 0, 3, 2];
    p.res.light = 9;
    p.res.shells = 2;
    p.heals.medkit = 1;
    game.fixSlots(p);
    game.switchWeapon(p, 2);
    qa.snapshot = () => p.guns.map((g, i) => [g.id, g.slot, p.ammo[i]]);
    qa.send();
  });
  const loadout = await page.evaluate(() => __spud.prog.loadout);
  const touch = await mate.evaluate(() => {
    qa.touch.updateTouch();
    const emit = (el, type, id, y) => document.querySelector(el).dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: id, clientX: 40, clientY: y }));
    emit('.tStickZone', 'pointerdown', 8, 200);
    emit('#touch', 'pointermove', 8, 120);
    emit('.tFire', 'pointerdown', 9, 100);
    const active = () => [qa.touch.TOUCH.sprint, document.querySelector('.tFire').classList.contains('on')];
    const before = active();
    dispatchEvent(new Event('blur'));
    const after = active();
    emit('.tStickZone', 'pointerdown', 10, 200);
    emit('#touch', 'pointermove', 10, 120);
    emit('#touch', 'lostpointercapture', 10, 120);
    return [before, after, active()];
  });
  const center = async slot => {
    const b = await page.locator('#invGuns [data-s="' + slot + '"]').boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const drag = async slot => {
    await page.mouse.move(...await center(slot));
    await page.mouse.down();
    await page.mouse.move(500, 70, { steps: 3 });
    assert.equal(await page.locator('#invGhost').count(), 1);
  };
  await page.evaluate(() => qa.game.openInv());
  await drag(1);
  const empty = await page.evaluate(() => {
    qa.game.startReload(qa.player);
    qa.game.dropGun(qa.player, 1);
    return __spud.CH.items.at(-1).qty;
  });
  await page.mouse.up();
  await wait(mate, () => __spud.CH.items.some(it => it.kind === 'gun' && it.w === 0));
  const remote = await mate.evaluate(() => __spud.CH.items.find(it => it.kind === 'gun' && it.w === 0).qty);
  const guns = await page.evaluate(() => qa.snapshot());

  assert.deepEqual(touch, [[true, true], [false, false], [false, false]], 'interrupted touch controls');
  assert.deepEqual([empty, remote], [0, 0], 'empty magazine stays empty on both screens');
  assert.deepEqual(await page.evaluate(() => [qa.player.reloading, qa.player.reloadWeapon, qa.player.weapon]),
    [true, 1, 1], 'reload follows the original shotgun when a lower index disappears');
  assert.deepEqual(guns.map(g => g[0]), [5, 1, 2], 'released drag cannot drop the next gun');

  // A touch action is still on screen until the next frame. Change the
  // underlying list while it is open, then tap the old Drop button.
  await mate.locator('[data-k=inv]').tap({ timeout: 5000 });
  assert.equal(await mate.evaluate(() => qa.game.invOpen), true, 'opening tap does not dismiss inventory');
  await mate.evaluate(() => qa.touch.updateTouch());
  await mate.touchscreen.tap(32, 36);
  assert.equal(await mate.evaluate(() => qa.game.invOpen), false, 'separate backdrop tap closes it');
  await mate.evaluate(() => qa.touch.updateTouch());
  await mate.locator('[data-k=inv]').tap({ timeout: 5000 });
  await mate.evaluate(() => qa.touch.updateTouch());
  await mate.locator('#invGuns [data-s="1"]').tap({ timeout: 5000 });
  await mate.evaluate(() => qa.game.dropGun(qa.player, 1));
  await mate.locator('#invTip footer button').tap({ timeout: 5000 });
  assert.deepEqual(await mate.evaluate(() => qa.snapshot()), guns, 'stale touch target');
  await mate.locator('#invItems [data-inv=medkit]').tap({ timeout: 5000 });
  await mate.locator('#invTip footer button').filter({ hasText: 'Drop' }).tap({ timeout: 5000 });
  assert.equal(await mate.evaluate(() => qa.player.heals.medkit), 0);
  console.log('Touch interruption, empty magazines, stale actions and deliberate supply drop passed');

  // Use the ground SMG to fill the gap, then replace the shotgun while
  // dragging it. Its replacement occupies the exact same array index.
  await page.evaluate(() => {
    const { player: p, game } = qa;
    game.closeInv(false);
    const gun = __spud.CH.items.find(it => it.kind === 'gun' && it.w === 0);
    p.pos.set(gun.x, gun.y, gun.z);
    game.useKey(p);
  });
  await wait(page, () => qa.player.guns.length === 4);
  const replacement = await page.evaluate(() => {
    qa.game.openInv();
    return qa.snapshot();
  });
  assert.deepEqual(replacement.at(-1), [0, 1, 0]);
  await drag(2);
  await page.evaluate(() => {
    const p = qa.player;
    __spud.addItem('swap', { kind: 'gun', w: 3, r: 1, b: 0, qty: 6 }, p.pos.x, p.pos.y, p.pos.z);
    qa.game.useKey(p);
  });
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => qa.snapshot()[1]), [3, 2, 6], 'replacement remains equipped');

  const reload = await page.evaluate(() => {
    const { player: p, game } = qa;
    game.closeInv(false);
    game.startReload(p);
    const started = p.reloading;
    game.switchWeapon(p, 2);
    const cancelled = !p.reloading;
    game.switchWeapon(p, 1);
    game.startReload(p);
    game.dropBar.sel = 'light';
    game.openDropBar();
    p.reloadEnd = 0;
    __spud.step(1);
    game.closeDropBar();
    return [started, cancelled, p.ammo[1], p.res.light, p.res.shells, p.heals.medkit];
  });
  assert.deepEqual(reload, [true, true, 15, 0, 2, 1], 'reload cannot redirect a drop to other supplies');
  await page.evaluate(() => {
    qa.player.res.light = 12;
    qa.game.startReload(qa.player);
    qa.game.openInv();
  });
  await drag(2);
  const knocked = await page.evaluate(() => {
    const { player: p, game } = qa;
    __spud.boom(p, 200);
    game.openInv();
    game.dropGun(p, 1);
    return [!!p.knock, p.alive, p.reloading, game.invOpen, p.guns.length];
  });
  await page.mouse.up();
  assert.deepEqual(knocked, [true, true, false, false, 4], 'knock interrupts reload and disallows inventory actions');
  await mate.evaluate(() => qa.sync.netEvent('rv', 'driver01', 'driver02'));
  await wait(page, () => !qa.player.knock && qa.player.hp > 0);
  const saved = await page.evaluate(() => {
    qa.game.openInv();
    return qa.snapshot();
  });
  assert.deepEqual(saved[1], [3, 2, 15]);
  await drag(2);
  await page.evaluate(() => dropRelay());
  await wait(mate, () => !qa.net.remotes.has('driver01'));
  await wait(page, () => qa.net.status === 'ready' && qa.net.remotes.size === 2);
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => qa.snapshot()), saved);
  assert.deepEqual(await page.evaluate(() => [qa.player.res.light, qa.player.heals.medkit, __spud.prog.loadout]),
    [12, 1, loadout], 'revive and reconnect preserve reserves, heals and profile');
  console.log('Swap, interrupted reload, knock, revive, reconnect and saved loadout passed');
};
