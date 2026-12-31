// node tools/masterymatch.cjs --guestgoals [--touch]
const assert = require('node:assert/strict');

module.exports = async (page, touch) => {
  const pause = page.locator('#pauseGoal .playGoal');
  const capture = async (name, width, height, selector = '#pauseGoal') => {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      document.querySelector('#loading').classList.remove('show');
      await document.fonts.ready;
      __spud.step(1);
    });
    if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '-' + width + '.png' });
    assert.ok(await page.locator(selector).evaluate(el => {
      const b = el.getBoundingClientRect();
      const btn = document.querySelector(el.id === 'pauseGoal' ? '#resumeBtn' : '#playBtn');
      const r = btn.getBoundingClientRect();
      return b.width > 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.left >= 0 &&
        el.scrollWidth <= el.clientWidth + 1 && document.elementFromPoint(r.x + 10, r.y + 10)?.closest('button') === btn;
    }), name + ' fits and leaves primary action available at ' + width);
  };
  const press = selector => touch ? page.tap(selector) : page.click(selector);
  await press('#playBtn');
  await page.evaluate(async () => {
    const g = await import('/game.js');
    const bot = g.ents.find(e => e.ai);
    for (let i = 0; i < 3; i++) {
      if (!bot.alive) g.respawn(bot);
      bot.protectUntil = 0;
      g.damage(bot, 500, g.player, 'SMG', false);
    }
    g.setState('paused');
  });
  assert.match(await pause.textContent(), /SMG.*Woodland.*3\/10 kills/s);
  await capture('pause', 320, 568);
  await page.reload({ timeout: 120000 });
  assert.match(await page.textContent('#ui .playGoal'), /3\/10 kills/);
  const menu = mode => page.evaluate(async mode => {
    const g = await import('/game.js');
    if (g.state !== 'menu') g.toMenu();
    Object.assign(g.settings, { game: mode, map: mode === 'br' ? 'island' : 'depot' });
    (await import('/front.js')).go('play');
  }, mode);
  await menu('gungame');
  assert.match(await page.textContent('#ui .playGoal'), /Stage 1 · AR · Career camo/);
  assert.doesNotMatch(await page.textContent('#ft'), /Carrying/);
  await capture('ladder', 1024, 640, '#ui .playGoal');
  await press('#playBtn');
  await page.evaluate(async () => {
    const g = await import('/game.js');
    for (const b of g.ents.filter(e => e.ai).slice(0, 2)) {
      b.protectUntil = 0; g.damage(b, 500, g.player, 'AR', false);
    }
    g.setState('paused');
  });
  assert.match(await pause.textContent(), /SMG · 2 kills to Shotgun/);
  assert.match(await pause.textContent(), /3\/10 kills/);
  await capture('stage', 480, 320);
  await capture('stage', 568, 320);
  await menu('br');
  assert.equal(await page.locator('#ui .playGoal').count(), 0);
  await capture('island', 320, 568, '.lootGoal');
  await press('#playBtn');
  await page.evaluate(async () => {
    const g = await import('/game.js'), p = g.player;
    p.drop = null;
    p.pos.set(0, 0, 0);
    __spud.addItem('test', { kind: 'gun', w: 2, qty: 5, r: 0, b: 0 }, 0, 0, 0);
    g.useKey(p);
    g.setState('paused');
  });
  assert.match(await pause.textContent(), /Sniper.*Woodland.*0\/10 kills/s);
  await capture('pickup', 1024, 640);
  await capture('pickup', 320, 568);
  await page.evaluate(async () => {
    const g = await import('/game.js');
    g.setState('playing');
    g.endGame(g.ents.find(e => e.ai));
  });
  assert.match(await page.textContent('#mastery'), /No Sniper kills this match/);
  await menu('aim');
  await press('#playBtn');
  await page.evaluate(async () => (await import('/game.js')).setState('paused'));
  assert.equal(await pause.count(), 0);
  console.log('Guest interruption, ladder progression, Island pickup, no-kill report and Aim exclusion passed');
};
