// Guest journey through two score-limit matches using controlled eliminations.
// No account, network players, preloaded progress or unlock overrides.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: '28776' } });
  let browser;
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Local server failed to start'); })
    ]);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.spudbrawl = JSON.stringify({ quality: 'low', game: 'ffa', map: 'depot' });
      window.requestAnimationFrame = () => 0;
    });
    await page.goto('http://localhost:28776/', { timeout: 120000 });
    await page.evaluate(async () => {
      const game = await import('/game.js');
      __spud.startGame();
      window.finishRound = () => {
        const bot = __spud.ents.find(e => e.ai);
        for (let i = 0; i < game.scoreLimit(); i++) {
          if (!bot.alive) game.respawn(bot);
          bot.protectUntil = 0;
          __spud.damage(bot, 200, __spud.player);
        }
        document.getElementById('loading').hidden = true;
        return [__spud.state, __spud.player.kills, __spud.prog.wk[0]];
      };
    });
    const equip = page.locator('#overUnlocks .equipCamo');
    const click = locator => locator.evaluate(button => button.click());
    assert.deepEqual(await page.evaluate(() => finishRound()), ['over', 20, 20]);
    assert.match(await equip.textContent(), /Woodland/);
    assert.equal(await page.locator('#overTbl .me td').nth(2).innerText(),
      (await page.locator('#overLv').innerText()).split(' ').at(-1));
    assert.match(await page.locator('#mastery').innerText(), /20\s*\/\s*25/);
    assert.equal(await page.evaluate(() => __spud.prog.camo[0]), 'factory');
    for (const [width, height] of [[1024, 640], [375, 720], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const fits = await page.evaluate(() => {
        const card = document.querySelector('#over .card');
        const replay = document.querySelector('#againBtn').getBoundingClientRect();
        const details = document.querySelector('#overDetails');
        return details.getBoundingClientRect().bottom <= replay.top && details.scrollWidth <= details.clientWidth + 1 &&
          card.scrollWidth <= card.clientWidth + 1 && replay.top >= 0 && replay.bottom <= innerHeight;
      });
      assert.ok(fits, `Results layout at ${width}x${height}`);
      if (process.env.CAPTURE_DIR) await page.locator('#over .card').screenshot({ path: `${process.env.CAPTURE_DIR}/reward-${width}.png` });
    }
    await click(equip);
    assert.ok(await equip.isDisabled());
    assert.match(await equip.textContent(), /Equipped/);
    await click(page.locator('#againBtn'));
    assert.deepEqual(await page.evaluate(() => [__spud.state, __spud.player.kills, __spud.prog.camo[0]]), ['playing', 0, 'woodland']);
    assert.deepEqual(await page.evaluate(() => finishRound()), ['over', 20, 40]);
    assert.match(await equip.textContent(), /Desert/);
    assert.match(await page.locator('#mastery').innerText(), /40\s*\/\s*50/);
    await page.reload({ timeout: 120000 });
    assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0], __spud.prog.matches]), ['woodland', 40, 2]);
    assert.deepEqual(errors, []);
    console.log('Guest mastery passed — two matches, equip, replay, three layouts and reload');
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
