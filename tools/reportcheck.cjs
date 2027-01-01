// node tools/masterymatch.cjs --report [--touch]
const assert = require('node:assert/strict');
module.exports = async (page, touch) => {
  const press = s => touch ? page.tap(s, {timeout:90000}) : page.click(s, {timeout:90000});
  const finish = (smg, shotgun) => page.evaluate(async ([smg, shotgun]) => {
    const g = await import('/game.js');
    const bot = g.ents.find(e => e.ai);
    for (const [i,n] of [smg,shotgun].entries()) {
      if (n) g.switchWeapon(g.player,i);
      for (let k = 0; k < n; k++) {
        if (!bot.alive) g.respawn(bot);
        bot.protectUntil = 0;
        g.damage(bot,500,g.player,g.player.guns[i].name,false);
      }
    }
    g.endGame(bot);
  }, [smg,shotgun]);
  const card = page.locator('#mastery');
  const action = '#mastery .trackGoal';
  const pin = () => page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-track-guest')));
  await press('#tab-guns');
  await press('[data-f=smith]');
  await press('#tab-c1');
  await press('[data-f=c_woodland]');
  await page.evaluate(async () => (await import('/front.js')).go('play'));
  assert.match(await page.textContent('#ui .playGoal'), /Tracking.*SMG.*Woodland/s);
  await press('#playBtn');
  await finish(0,0);
  assert.match(await card.textContent(), /No SMG kills this match/);
  await press('#againBtn');
  await finish(9,0);
  assert.match(await card.textContent(), /1 kill left/);
  await press('#againBtn');
  await finish(1,3);
  assert.match(await card.textContent(), /Desert.*SMG · 1 kill this match.*15 kills left/s);
  assert.equal(await pin(), null);
  await press('.equipCamo');
  assert.equal(await page.evaluate(() => __spud.prog.camo[0]), 'woodland');
  const snapshot = () => page.evaluate(() => JSON.stringify(__spud.prog));
  const before = await snapshot();
  // Controlled kills can finish while the normal map transition is still up.
  await page.locator('#loading').waitFor({state:'hidden'});
  for (const [width,height] of touch ? [[568,320],[320,568]] : [[1024,640],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(() => document.fonts.ready);
    await page.locator(action).scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => {
      const button = document.querySelector('.trackGoal').getBoundingClientRect();
      const details = document.querySelector('#overDetails');
      const replay = document.querySelector('#againBtn').getBoundingClientRect();
      return details.scrollWidth <= details.clientWidth + 1 && button.width >= 44 && button.height >= 36 &&
        replay.top >= button.bottom && replay.bottom <= innerHeight &&
        document.elementFromPoint(button.x+8,button.y+8)?.closest('.trackGoal');
    }), 'reachable action at ' + width);
    if (process.env.CAPTURE_DIR) await page.screenshot({animations:'disabled',path:process.env.CAPTURE_DIR+'/report-'+width+'.png'});
  }
  await page.evaluate(() => {
    Storage.prototype.setItem = function(key, value) {
      if (key === 'spudbrawl-track-guest') throw new DOMException('Full','QuotaExceededError');
      return window.write.call(this, key, value);
    };
  });
  await press(action);
  assert.match(await card.textContent(), /Session only/);
  assert.equal(await pin(), null);
  await page.evaluate(() => { Storage.prototype.setItem = window.write; });
  await press(action);
  assert.equal(await page.getAttribute(action,'aria-pressed'),'false');
  await press(action);
  assert.equal(await page.getAttribute(action,'aria-pressed'),'true');
  assert.deepEqual(await pin(), {wi:0,camo:'desert'});
  await press(action);
  assert.equal(await pin(), null);
  await press(action);
  assert.equal(await snapshot(),before);
  await press('#againBtn');
  await page.evaluate(async () => (await import('/game.js')).setState('paused'));
  assert.match(await page.textContent('#pauseGoal'), /Tracking.*SMG.*Desert.*10\/25/s);
  await page.reload({timeout:120000});
  assert.match(await page.textContent('#ui .playGoal'), /Tracking.*SMG.*Desert.*10\/25/s);
  assert.equal(await page.evaluate(() => __spud.prog.camo[0]), 'woodland');
  await page.evaluate(async () => {
    (await import('/game.js')).settings.game = 'snipe';
    (await import('/front.js')).go('play');
  });
  await press('#playBtn');
  await finish(0,0);
  assert.match(await card.textContent(), /Sniper/);
  assert.equal(await page.locator(action).count(), 0);
  assert.deepEqual(await pin(), {wi:0,camo:'desert'});
  console.log('Zero, partial, mixed unlock, equip, track, rematch, reload and hidden pin passed');
};
