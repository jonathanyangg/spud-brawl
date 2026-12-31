// Run via node tools/teammatch.cjs --inventory [--jitter] on the private relay.
const assert = require('node:assert/strict');

module.exports = async function inventoryCheck(page, peer, reconnect) {
  await page.setViewportSize({ width: 1024, height: 640 });
  const crouch = await page.evaluate(() => {
    qa.game.openInv();
    return qa.game.binds.crouch;
  });
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  for (let i = 0; i < 24; i++) {
    const pad = i % 3 === 2;
    await page.evaluate(pad => {
      const p = qa.player, site = __spud.PADS[0];
      if (pad) p.pos.set(site.x, site.y, site.z);
      else p.pos.set(-31, 0, -25);
      p.vel.set(0, 0, 0);
      Object.assign(p, { slide: 0, slideReady: 0, launched: false, onGround: true, sprint: true, yaw: 0 });
    }, pad);
    await page.keyboard.press(crouch);
    const sample = await page.evaluate(() => {
      qa.advance(1);
      const p = qa.player;
      return [qa.game.invOpen, p.alive, p.slide > 0, p.launched, p.vel.y > 0];
    });
    assert.deepEqual(sample, [true, true, !pad, pad, pad], 'inventory movement trial ' + i);
  }
  console.log('16 grounded slides and 8 pad overrides passed');
  await page.keyboard.up('ShiftLeft');
  const guns = () => page.evaluate(() => qa.player.guns.map(g => g.id));
  const loadout = await page.evaluate(() => __spud.prog.loadout);
  const before = await guns(), swapped = [before[1], before[0], ...before.slice(2)];
  const center = async slot => {
    const b = await page.locator('#invGuns [data-s="' + slot + '"]').boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const drag = async () => {
    await page.mouse.move(...await center(0));
    await page.mouse.down();
    await page.mouse.move(...await center(1), { steps: 3 });
    assert.equal(await page.locator('#invGhost').count(), 1);
  };
  const released = async reason => {
    assert.deepEqual(await page.evaluate(() => [qa.game.invDrag, !!document.querySelector('#invGhost'),
      !!document.querySelector('#invGuns .drag, #invGuns .over')]), [-1, false, false], reason);
    await page.mouse.up();
    assert.deepEqual(await guns(), before, reason);
  };
  await drag();
  await page.keyboard.press(crouch);
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  assert.equal(await page.evaluate(async () => (await import('/player.js')).crouchTap), false);
  await released('lost focus');
  assert.equal(await page.evaluate(() => !!__spud.keys.KeyW), false);
  await page.keyboard.up('KeyW');
  await drag();
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })));
  await released('pointer cancelled');
  await drag();
  await page.keyboard.press(crouch);
  await page.evaluate(() => __spud.kill(qa.player, null));
  assert.equal(await page.evaluate(() => qa.game.invOpen), false, 'death closes before the next frame');
  await released('death');
  await page.evaluate(() => {
    qa.game.respawn(qa.player);
    qa.game.openInv();
    window.write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('spudbrawl-')) throw new DOMException('Full', 'QuotaExceededError');
      return write.call(this, key, value);
    };
    __spud.prog.xp = 4200;
    __spud.prog.wk[0] = 20;
    __spud.prog.camo[0] = 'woodland';
    qa.game.saveProgress();
  });
  await page.evaluate(() => qa.advance(1));
  assert.equal(await page.evaluate(() => qa.player.crouchOn), false, 'queued crouch must not cross death');
  await drag();
  await reconnect(page, peer);
  await released('connection lost');
  await page.keyboard.down('KeyW');
  await drag();
  await page.evaluate(() => {
    for (const event of ['pointercancel', 'pointerup']) dispatchEvent(new PointerEvent(event, { pointerId: 99 }));
  });
  assert.equal(await page.locator('#invGhost').count(), 1, 'another pointer cannot finish the drag');
  await page.keyboard.up('KeyW');
  await page.mouse.up();
  assert.deepEqual(await guns(), swapped);
  assert.equal(await page.evaluate(() => !!__spud.keys.KeyW), false);
  await reconnect(page, peer);
  await page.evaluate(() => {
    qa.game.closeInv(false);
    qa.game.respawn(qa.player);
  });
  assert.deepEqual(await guns(), swapped, 'match order after reconnect and respawn');
  assert.deepEqual(await page.evaluate(async () => {
    const d = await import('/device-progress.js');
    const state = d.guestSaveState();
    Storage.prototype.setItem = window.write;
    d.retryGuest();
    const p = JSON.parse(localStorage.getItem(d.GUEST_KEY));
    return [state, d.guestSaveState(), p.xp, p.wk[0], p.camo[0], p.loadout];
  }), ['memory', 'device', 4200, 20, 'woodland', loadout]);
  await page.evaluate(() => qa.game.playAgain());
  assert.deepEqual(await guns(), before, 'online rematch restores the saved loadout');
  console.log('Inventory interruptions, ordered respawn and guest recovery passed');
};
