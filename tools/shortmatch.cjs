// node tools/masterymatch.cjs --short [--touch]. Controlled kills in a lost
// match, followed by a real Play Again and an uneventful second match.
const assert = require('node:assert/strict');

module.exports = async function shortMatch(page, touch) {
  const card = page.locator('#mastery');
  const check = async (name, width, height) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const ok = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const replay = box('#againBtn'), goal = box('#mastery'), details = box('#overDetails');
      return replay.bottom <= innerHeight && replay.top >= details.bottom && goal.bottom <= details.bottom + 1 &&
        document.elementFromPoint(replay.x + 12, replay.y + 12)?.closest('button')?.id === 'againBtn' &&
        [...document.querySelectorAll('#mastery, #mastery .targets>div')].every(el => el.scrollWidth <= el.clientWidth + 1);
    });
    assert.ok(ok, name + ' ' + width);
    if (process.env.CAPTURE_DIR) await page.locator('#over .card').screenshot({
      path: process.env.CAPTURE_DIR + '/' + name + '-' + width + '.png'
    });
  };
  await page.evaluate(async () => {
    const g = await import('/game.js');
    window.lose = shots => {
      const bot = __spud.ents.find(e => e.ai);
      for (const [weapon, head] of shots) {
        if (!bot.alive) g.respawn(bot);
        bot.protectUntil = 0;
        g.damage(bot, 500, __spud.player, weapon, head);
      }
      if (!bot.alive) g.respawn(bot);
      bot.kills = g.scoreLimit();
      g.endGame(bot);
      document.getElementById('loading').hidden = true;
    };
    g.startGame();
    lose([['SMG', true], ['Shotgun', false], ['SMG', false], ['SMG', false]]);
  });
  assert.match(await card.textContent(), /SMG · 3 kills this match · 1 headshot/);
  assert.match(await card.textContent(), /7 kills left/);
  assert.equal(await card.locator('.earned').evaluate(e => e.style.width), '30%');
  await check('first', 1024, 640);
  await check('first', 320, 568);
  assert.equal(await page.evaluate(() => !!document.pointerLockElement), false, 'results must release late pointer lock');
  if (touch) await page.locator('#againBtn').tap();
  else await page.locator('#againBtn').click();
  assert.equal(await page.evaluate(() => __spud.state), 'playing');
  await page.evaluate(() => lose([]));
  assert.match(await card.textContent(), /No SMG kills this match/);
  assert.doesNotMatch(await card.textContent(), /headshot/);
  assert.equal(await card.locator('.earned').evaluate(e => e.style.width), '0%');
  await check('empty', 320, 568);
  await page.evaluate(() => {
    const p = __spud.prog;
    p.wk[0] = 149; p.wh[0] = 22; p.xp = 40000;
    __spud.startGame();
    lose([['SMG', true], ['SMG', true]]);
  });
  assert.match(await card.textContent(), /Kills complete/);
  assert.match(await card.textContent(), /1 headshot left/);
  assert.deepEqual(await card.locator('.earned').evaluateAll(nodes => nodes.map(el => parseFloat(el.style.width).toFixed(2))), ['0.67', '8.00']);
  for (const [width, height] of [[320, 568], [844, 390], [1024, 640]]) await check('headshots', width, height);
  console.log('Short loss, mixed weapons, zero-kill replay and capped progress passed');
};
