// Guest journey through two score-limit matches using controlled eliminations.
// --interrupt delays a local mock account and fails guest writes during replay.
// No external account, network players, preloaded guest progress or unlock overrides.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const interrupt = process.argv.includes('--interrupt');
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
    let release, requested, reads = 0;
    const started = new Promise(resolve => { requested = resolve; });
    if (interrupt) {
      const gate = new Promise(resolve => { release = resolve; });
      const { newProgress } = await import('../public/progress.js');
      await page.route('**/api/config', route => route.fulfill({ json: { accounts: true } }));
      await page.route('**/api/me', async route => {
        const n = ++reads;
        if (n === 1) { requested(); await gate; }
        await route.fulfill({ json: { id: 'mock', email: 'demo@example.invalid', owned: [], coins: 0,
          progress: { ...newProgress(), xp: n === 1 ? 80000 : 90000 } } });
      });
      await page.route('**/api/progress', route => route.abort());
      await page.route('**/api/run', route => route.abort());
      await page.addInitScript(() => {
        if (sessionStorage.started) return;
        sessionStorage.started = '1';
        localStorage.setItem('spudbrawl-auth', JSON.stringify({ login: crypto.randomUUID(),
          access_token: crypto.randomUUID(), refresh_token: crypto.randomUUID(), expires_at: Date.now() / 1000 + 3600 }));
      });
    }
    await page.goto('http://localhost:28776/', { timeout: 120000 });
    if (interrupt) await Promise.race([started, page.waitForTimeout(30000).then(() => { throw Error('Missing profile request'); })]);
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
    if (interrupt) {
      const response = page.waitForResponse('**/api/me');
      release();
      await (await response).finished();
    }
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
    if (interrupt) await page.evaluate(() => {
      window.write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'spudbrawl-progress') throw new DOMException('Full', 'QuotaExceededError');
        return window.write.call(this, key, value);
      };
    });
    await click(equip);
    assert.ok(await equip.isDisabled());
    assert.match(await equip.textContent(), /Equipped/);
    await click(page.locator('#againBtn'));
    assert.deepEqual(await page.evaluate(() => [__spud.state, __spud.player.kills, __spud.prog.camo[0]]), ['playing', 0, 'woodland']);
    assert.deepEqual(await page.evaluate(() => finishRound()), ['over', 20, 40]);
    assert.match(await equip.textContent(), /Desert/);
    assert.match(await page.locator('#mastery').innerText(), /40\s*\/\s*50/);
    if (interrupt) {
      assert.equal(reads, 1);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).wk[0]), 20);
      await page.evaluate(async () => {
        Storage.prototype.setItem = window.write;
        document.dispatchEvent(new Event('visibilitychange'));
        (await import('/game.js')).toMenu();
      });
      await page.waitForFunction(() => __spud.prog.xp === 90000, null, { polling: 100 });
      assert.equal(reads, 2, 'read a fresh account after replay');
      await page.evaluate(() => document.querySelector('#acctOutBtn').click());
      assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0]]), ['woodland', 40]);
    }
    await page.reload({ timeout: 120000 });
    assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0], __spud.prog.matches]), ['woodland', 40, 2]);
    if (interrupt) {
      // A direct invite starts in the lobby, bypassing the main menu.
      await page.evaluate(() => sessionStorage.removeItem('started'));
      await page.goto('http://localhost:28776/api/config');
      await page.goto('http://localhost:28776/#room=masterycheck', { timeout: 120000 });
      await page.waitForFunction(() => __spud.state === 'lobby' && __spud.prog.xp === 90000, null, { polling: 100 });
      assert.equal(reads, 3);
    }
    assert.deepEqual(errors, []);
    console.log(interrupt ? 'Interrupted login and guest write recovered' : 'Guest mastery passed — two matches, equip, replay, three layouts and reload');
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
