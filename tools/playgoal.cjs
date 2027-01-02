// Run via tools/masterymatch.cjs --goals [--touch] against the private server.
const assert = require('node:assert/strict');

module.exports = async function checkPlayGoal(page, touch) {
  const goal = page.locator('#ui .playGoal');
  const timeout = process.env.SPUD_SOFTWARE_GL === "1" ? 90000 : 5000;
  const press = async selector => {
    const button = page.locator(selector);
    if (touch) await button.tap({ timeout });
    else await button.click({ timeout });
  };
  const render = async (game, mode = 'bots') => page.evaluate(async ({ game, mode }) => {
    Object.assign(__spud.settings, { game, mode });
    (await import('/front.js')).go('play');
  }, { game, mode });
  const capture = async name => {
    await page.evaluate(async () => { await document.fonts.ready; __spud.step(2); });
    await page.evaluate(() => __spud.step(1));
    if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' });
    assert.ok(await goal.evaluate(el => {
      const r = el.getBoundingClientRect(), parent = el.closest(".col").getBoundingClientRect();
      const action = el.closest(".col").querySelector("#makeBtn") || el.previousElementSibling;
      const button = action.getBoundingClientRect();
      return r.top >= button.bottom && r.bottom <= parent.bottom && el.scrollWidth <= el.clientWidth + 1 &&
        document.elementFromPoint(button.left + 15, button.top + 15)?.closest('button') === action;
    }), 'goal and action fit ' + name);
  };
  await page.evaluate(() => __spud.step(1));
  await page.waitForLoadState('networkidle');
  assert.match(await goal.textContent(), /SMG\s*Woodland\s*0\/10 kills/);
  for (const [width, height] of [[1024, 640], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await capture('first-' + width);
  }
  await page.setViewportSize(touch ? { width: 360, height: 740 } : { width: 1024, height: 640 });
  await press('#tab-guns');
  await press('[data-f=s_0]');
  await press('[data-f=g_1]');
  await press('#tab-play');
  assert.match(await goal.textContent(), /Shotgun/);
  await page.reload();
  assert.match(await goal.textContent(), /Shotgun/);
  for (const [mode, name] of [['moon', 'Knife'], ['snipe', 'Sniper'], ['gungame', 'AR']]) {
    await render(mode);
    assert.ok((await goal.textContent()).includes(name));
  }
  for (const mode of ['aim', 'br']) {
    await render(mode);
    assert.equal(await goal.count(), 0);
  }
  await page.evaluate(() => { __spud.prog.wk[1] = 113; __spud.prog.wh[1] = 17; });
  await render('ffa');
  assert.match(await goal.textContent(), /113\/150 kills\s*17\/25 headshots/);
  for (const [width, height] of [[320, 568], [844, 390], [1024, 640]]) {
    await page.setViewportSize({ width, height });
    await capture('crimson-' + width);
  }
  await page.evaluate(() => { __spud.prog.wk[1] = 150; });
  await render('ffa');
  assert.doesNotMatch(await goal.textContent(), /kills/);
  assert.match(await goal.textContent(), /17\/25 headshots/);
  await render('ffa', 'online');
  assert.equal(await goal.count(), 0);
  await press('[data-f=find]');
  assert.ok(await page.locator('#joinIn').isVisible());
  await render('ffa', 'online');
  await press('[data-f=new]');
  await capture('create');
  await page.setViewportSize({ width: 320, height: 568 });
  await capture("create-320");
  await page.setViewportSize({ width: 1024, height: 640 });
  await press('#makeBtn');
  await page.waitForFunction(() => __spud.net.status === 'ready', null, { polling: 100 });
  await page.evaluate(() => __spud.renderLobbyUI());
  await capture('lobby');
  assert.equal(await page.locator('#lobbyReady').count(), 1);
  console.log('First play, primary swap, reload, modes, room search, create and lobby passed');
};
