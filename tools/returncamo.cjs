// node tools/masterymatch.cjs --returncamo [--touch]
const assert = require('node:assert/strict');
module.exports = async (page, touch) => {
  const press = s => touch ? page.tap(s) : page.click(s);
  const reload = () => page.reload({ timeout: 120000 });
  const equip = '[data-f="equip_c0woodland"]';
  const status = () => page.evaluate(() => {
    const p = __spud.prog;
    return [p.wk[0], p.matches, p.camo[0], p.news.includes('c0woodland'), p.loadout];
  });
  await press('#playBtn');
  await page.evaluate(async () => {
    const g = await import('/game.js'), bot = g.ents.find(e => e.ai);
    for (let i = 0; i < 10; i++) {
      if (!bot.alive) g.respawn(bot);
      bot.protectUntil = 0;
      g.damage(bot, 500, g.player, 'SMG', false);
    }
    g.setState('paused');
  });
  const earned = [10, 0, 'factory', true, [0, 1, 2]];
  assert.deepEqual(await status(), earned);
  if (touch) await press('#quitBtn');
  else await reload();
  assert.deepEqual(await status(), earned);
  assert.ok(await page.locator(equip).isVisible());
  for (const [width, height] of [[1024,640], [480,320], [320,568]]) {
    await page.setViewportSize({width, height});
    await page.evaluate(async () => {
      document.querySelector('#loading').classList.remove('show');
      await document.fonts.ready;
      __spud.step(1);
    });
    if (process.env.CAPTURE_DIR) await page.screenshot({path: process.env.CAPTURE_DIR + '/unlock-' + width + '.png'});
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('#playBtn,.newFinish button')].every(b => {
      const r = b.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44 && b.scrollWidth <= b.clientWidth + 1 &&
        document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)?.closest('button') === b;
    })), 'Play, Equip and Dismiss reachable at ' + width);
  }
  const other = await page.evaluate(() => __spud.prog.news.filter(k => k !== 'c0woodland'));
  if (touch) await press(equip);
  else {
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.f), 'equip_c0woodland');
    await page.keyboard.press('Enter');
  }
  const equipped = [10, 0, 'woodland', false, [0, 1, 2]];
  assert.deepEqual(await status(), equipped);
  assert.deepEqual(await page.evaluate(() => __spud.prog.news), other);
  await reload();
  assert.deepEqual(await status(), equipped);
  assert.equal(await page.locator('.newFinish').count(), 0);
  await press('#playBtn');
  await page.evaluate(async () => {
    const g = await import('/game.js'), bot = g.ents.find(e => e.ai);
    for (let i = 0; i < 15; i++) {
      if (!bot.alive) g.respawn(bot);
      bot.protectUntil = 0;
      g.damage(bot, 500, g.player, 'SMG', false);
    }
    g.toMenu();
  });
  await press('[data-f="dismiss_c0desert"]');
  await reload();
  assert.equal(await page.locator('.newFinish').count(), 0);
  assert.deepEqual(await status(), [25, 0, 'woodland', false, [0, 1, 2]]);
  assert.ok(await page.evaluate(async () => (await import('/progress.js')).camoUnlocked(__spud.prog, 0, 'desert')));
  console.log('Interrupted Woodland equip, reload, Desert dismissal and ownership passed');
};
