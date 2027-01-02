// Guest journey through two score-limit matches using controlled eliminations.
// --interrupt delays a local mock account and fails guest writes during replay.
// --prolonged keeps guest storage full through account switching and reload.
// --first, --final and --all start 20 eliminations short of Gold #1, #3 and #6.
// --quota blocks both guest stores and tests manual recovery without accounts.
// --touch drives the UI with actual touch events. No external services.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const stage = ['first', 'final', 'all'].find(k => process.argv.includes('--' + k));
  const kit = process.argv.includes('--kit');
  const touch = process.argv.includes('--touch');
  const quota = process.argv.includes('--quota');
  const prolonged = process.argv.includes('--prolonged');
  const interrupt = prolonged || process.argv.includes('--interrupt');
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: '28776' } });
  let browser;
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Local server failed to start'); })
    ]);
    browser = await chromium.launch();
    const page = await browser.newPage({ hasTouch: touch, viewport: touch ?
      { width: 360, height: 740 } : { width: 1024, height: 640 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.spudbrawl = JSON.stringify({ quality: 'low', game: 'ffa', map: 'depot' });
      window.requestAnimationFrame = () => 0;
      window.write = Storage.prototype.setItem;
      window.blockGuest = () => {
        Storage.prototype.setItem = function (key, value) {
          if (this === localStorage && key === 'spudbrawl-progress') throw new DOMException('Full', 'QuotaExceededError');
          return window.write.call(this, key, value);
        };
      };
      if (sessionStorage.full) blockGuest();
    });
    if (stage) {
      assert.ok(!interrupt);
      const { newProgress } = await import('../public/progress.js');
      const p = newProgress();
      p.xp = 150000;
      const weapons = { first: 1, final: 3, all: 6 }[stage];
      p.wk.fill(250, 0, weapons); p.wh.fill(50, 0, weapons);
      p.wk[0] = 230;
      if (weapons > 1) p.camo[1] = 'gold';
      await page.addInitScript(p => {
        if (!localStorage.getItem('spudbrawl-progress')) localStorage.setItem('spudbrawl-progress', JSON.stringify(p));
      }, p);
    }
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
          progress: { ...newProgress(), xp: n === 1 ? 80000 : 90000,
            wk: [51, 0, 0, 0, 0, 0], camo: ['urban', 'factory', 'factory', 'factory', 'factory', 'factory'] } } });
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
    const finish = process.argv.includes('--finish');
    const tier = process.argv.includes('--high') ? 'high' : 'low';
    if (finish) await page.addInitScript(quality => {
      localStorage.spudbrawl = JSON.stringify({ quality, game: 'ffa', map: 'depot', bots: 0 });
      localStorage.setItem('spudbrawl-progress', JSON.stringify({
        wk: [250, 25, 10], wh: [50], camo: ['factory', 'desert', 'woodland'], news: ['c0gold']
      }));
    }, tier);
    await page.goto('http://localhost:28776/', { timeout: 120000 });
    if (process.argv.includes('--portrait')) {
      await require('./portraitplay.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--smith')) {
      await require('./phonesmith.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--islandgoals')) {
      await require('./islandgoals.cjs')(page, touch);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--context')) {
      await require('./goalcontext.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--report')) {
      await require('./reportcheck.cjs')(page, touch);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--track')) {
      await require('./trackcamo.cjs')(page, touch, release);
      assert.deepEqual(errors, []);
      return;
    }
    if (finish) {
      await require('./finish.cjs')(page, tier);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--returncamo')) {
      await require('./returncamo.cjs')(page, touch);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--guestgoals')) {
      await require('./guestgoals.cjs')(page, touch);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--short')) {
      await require('./shortmatch.cjs')(page, touch);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--goals')) {
      await require('./playgoal.cjs')(page, touch);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--modes')) {
      await require('./modecheck.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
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
    const click = async locator => {
      if (kit && !touch) {
        await locator.evaluate(el => el.scrollIntoView({ block:'center' }));
        const { x,y,width,height } = await locator.boundingBox();
        return page.mouse.click(x+width/2,y+height/2);
      }
      if (!touch) return locator.evaluate(button => button.click());
      await locator.evaluate(el => el.scrollIntoView({ block: 'center' }));
      const { x, y, width, height } = await locator.boundingBox();
      await page.touchscreen.tap(x + width / 2, y + height / 2);
    };
    const loadout = async mastered => {
      await page.evaluate(async () => {
        document.querySelector('#tab-guns').click();
        await document.fonts.ready;
      });
      const row = page.locator('[data-f="s_0"] .lv');
      if (touch) {
        assert.equal(await row.locator('b').innerText(), mastered ? 'Try AR' : 'Urban');
        assert.ok(await row.locator('b').isVisible());
      } else {
        assert.match(await page.locator('#inf .camoTarget').innerText(), mastered ? /Woodland for AR/ : /Urban/);
      }
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/guns-' +
        (mastered ? 'mastered' : 'next') + (touch ? '-touch.png' : '.png') });
      assert.ok(await page.locator('.gc .lv').evaluateAll(rows => rows.length > 0 &&
        rows.every(r => r.scrollWidth <= r.clientWidth + 1)), 'Loadout goals fit their rows');
      if (touch) {
        await page.setViewportSize({ width: 320, height: 640 });
        assert.ok(await page.locator('.acts .btn').evaluateAll(buttons => buttons.length === 2 &&
          buttons.every(b => {
            const box = b.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth && box.height >= 44 && b.scrollWidth <= b.clientWidth;
          })), 'Both loadout actions fit at 320px');
      }
    };
    if (stage) {
      assert.deepEqual(await page.evaluate(() => finishRound()), ['over', 20, 250]);
      await page.evaluate(() => document.fonts.ready);
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + stage + (touch ? '-touch.png' : '.png') });
      const report = await page.locator('#mastery').innerText();
      if (stage !== 'final') {
        assert.equal(await page.locator('.sharedCamo').count(), 0);
        assert.match(await equip.textContent(), /Gold/);
        if (stage === 'first') {
          assert.match(report, /Try Shotgun for Gold/);
          assert.match(report, /1\s*\/\s*3/);
        } else {
          assert.match(report, /All free camos complete/);
          assert.equal(await page.locator('#mastery .bar').count(), 0);
        }
        assert.deepEqual(errors, []);
        console.log(stage, 'Gold milestone passed');
        return;
      }
      assert.equal(await page.locator('.sharedCamo').count(), 1);
      assert.equal(await page.locator('.sharedCamo .equipCamo').count(), 6);
      assert.match(report, /SMG mastered/);
      assert.match(report, /Woodland for AR/);
      assert.doesNotMatch(report, /all free camos complete/i);
      const gold = page.locator('.camoReward .equipCamo');
      const nebula = page.locator('.sharedCamo .equipCamo').first();
      await click(gold);
      assert.ok(await gold.isDisabled());
      assert.ok(await nebula.isEnabled());
      await click(nebula);
      assert.ok(await gold.isEnabled());
      assert.ok(await nebula.isDisabled());
      const checkSave = async () => {
        const { camo, news } = await page.evaluate(() => __spud.prog);
        assert.deepEqual(camo, ['nebula', 'gold', 'factory', 'factory', 'factory', 'factory']);
        assert.ok(news.includes('c1nebula') && !news.includes('c0nebula'));
      };
      await checkSave();
      await click(page.locator('#againBtn'));
      assert.equal(await page.evaluate(() => __spud.state), 'playing');
      await checkSave();
      await page.reload({ timeout: 120000 });
      await checkSave();
      await loadout(true);
      assert.deepEqual(errors, []);
      console.log('Third Gold, Nebula choice, next goal, replay and reload passed');
      return;
    }
    if (quota) await page.evaluate(() => {
      window.blockSession = true;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage || window.blockSession) throw new DOMException('Full', 'QuotaExceededError');
        return window.write.call(this, key, value);
      };
    });
    assert.deepEqual(await page.evaluate(() => finishRound()), ['over', 20, 20]);
    assert.match(await equip.textContent(), /Woodland/);
    assert.equal(await page.locator('#overTbl .me td').nth(2).innerText(),
      (await page.locator('#overLv').innerText()).split(' ').at(-1));
    assert.match(await page.locator('#mastery').innerText(), /20\s*\/\s*25/);
    assert.equal(await page.evaluate(() => __spud.prog.camo[0]), 'factory');
    const preview = '#overUnlocks .featured img';
    if (kit) await page.waitForFunction(sel => document.querySelector(sel)?.naturalWidth > 40, preview, {polling:100,timeout:60000});
    for (const [width, height] of [[1024, 640], [375, 720], [320, 568], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const fits = await page.evaluate(() => {
        const card = document.querySelector('#over .card');
        const replay = document.querySelector('#againBtn').getBoundingClientRect();
        const details = document.querySelector('#overDetails');
        return details.getBoundingClientRect().bottom <= replay.top && details.scrollWidth <= details.clientWidth + 1 &&
          card.scrollWidth <= card.clientWidth + 1 && replay.top >= 0 && replay.bottom <= innerHeight;
      });
      assert.ok(fits, `Results layout at ${width}x${height}`);
      if (quota) {
        assert.equal(await page.locator('#acct').isVisible(), false);
        assert.equal(await page.locator('#over .guestSave').getAttribute('data-save'), 'memory');
        assert.ok(await page.evaluate(() => {
          const box = s => document.querySelector(s).getBoundingClientRect();
          const notice = box('#over .guestSave'), details = box('#overDetails'), retry = box('#over .guestSave button');
          return notice.bottom <= details.top && details.height >= 80 && retry.width >= 44 && retry.height >= 36 &&
            document.elementFromPoint(retry.x + 10, retry.y + 10)?.closest('button')?.textContent === 'Retry save';
        }), 'retry control clear of rewards at ' + width);
      }
      if (process.env.CAPTURE_DIR) await page.locator('#over .card').screenshot({ path: `${process.env.CAPTURE_DIR}/reward-${width}.png` });
    }
    if (kit || touch) await page.setViewportSize(touch ? {width:360,height:740} : {width:1024,height:640});
    if (quota) {
      const retry = page.locator('#over .guestSave button');
      await click(retry);
      assert.match(await page.locator('#over .guestSave').textContent(), /Still unsaved/);
      await page.evaluate(() => { window.blockSession = false; });
      await click(retry);
      assert.match(await page.locator('#over .guestSave').textContent(), /only in this tab/);
    }
    if (interrupt) await page.evaluate(long => {
      if (long) sessionStorage.full = '1';
      blockGuest();
    }, prolonged);
    await click(equip);
    assert.ok(await equip.isDisabled());
    assert.match(await equip.textContent(), /Equipped/);
    if (kit) assert.equal(await equip.evaluate(el => getComputedStyle(el).opacity), '1');
    if (kit && process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/equipped.png'});
    await click(page.locator('#againBtn'));
    assert.deepEqual(await page.evaluate(() => [__spud.state, __spud.player.kills, __spud.prog.camo[0]]), ['playing', 0, 'woodland']);
    if (kit) await require('./kitcheck.cjs')(page,preview,'rematch');
    if (quota) assert.equal(await page.locator('.guestSave:visible').count(), 0, 'no combat overlay');
    assert.deepEqual(await page.evaluate(() => finishRound()), ['over', 20, 40]);
    assert.match(await equip.textContent(), /Desert/);
    assert.match(await page.locator('#mastery').innerText(), /40\s*\/\s*50/);
    if (quota) {
      assert.equal(await page.locator('#over .guestSave').getAttribute('data-save'), 'tab');
      await click(page.locator('#menuBtn'));
      assert.match(await page.locator('#ui .playGoal').textContent(), /SMG\s*Urban\s*40\/50 kills/);
      const retry = page.locator('#ui .guestSave button');
      assert.ok(await retry.isVisible());
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/menu.png` });
      await click(page.locator('#me'));
      assert.match(await page.locator('#profile .guestSave').textContent(), /only in this tab/);
      await click(page.locator('#tab-play'));
      await page.evaluate(() => { Storage.prototype.setItem = window.write; });
      if (touch) await click(retry);
      else await retry.press('Enter');
      assert.equal(await page.locator('.guestSave:visible').count(), 0);
      assert.deepEqual(await page.evaluate(() => {
        const p = JSON.parse(localStorage.getItem('spudbrawl-progress'));
        return [__spud.state, p.wk[0], p.matches, p.camo[0], p.xp === __spud.prog.xp];
      }), ['menu', 40, 2, 'woodland', true]);
    }
    if (interrupt) {
      assert.equal(reads, 1);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).wk[0]), 20);
      const xp = await page.evaluate(() => __spud.prog.xp);
      await page.evaluate(async long => {
        if (!long) Storage.prototype.setItem = window.write;
        document.dispatchEvent(new Event('visibilitychange'));
        (await import('/game.js')).toMenu();
      }, prolonged);
      await page.waitForFunction(() => __spud.prog.xp === 90000, null, { polling: 100 });
      assert.equal(reads, 2, 'read a fresh account after replay');
      assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0]]), ['urban', 51]);
      assert.equal(await page.locator('.newFinish').count(), 0, 'guest unlock hidden on account');
      if (prolonged) {
        // Reload once while still signed in. The account must not replace
        // the temporary guest copy, even on a subsequent visibility change.
        await page.reload({ timeout: 120000 });
        await page.waitForFunction(() => __spud.prog.xp === 90000, null, { polling: 100 });
        assert.deepEqual(await page.evaluate(() => {
          document.dispatchEvent(new Event('visibilitychange'));
          return [__spud.prog.camo[0], __spud.prog.wk[0]];
        }), ['urban', 51]);
      }
      await page.evaluate(() => document.querySelector('#acctOutBtn').click());
      assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0]]), ['woodland', 40]);
      if (prolonged) {
        await page.reload({ timeout: 120000 });
        assert.ok(await page.locator('[data-f="equip_c0desert"]').isVisible(), 'guest reward restored on sign-out and reload');
        const stats = () => page.evaluate(() => {
          const p = __spud.prog;
          return [p.xp, p.matches, p.wk[0], p.camo[0], p.owned];
        });
        assert.deepEqual(await stats(), [xp, 2, 40, 'woodland', []], 'restore guest after reload while full');
        await page.evaluate(() => {
          sessionStorage.removeItem('full');
          Storage.prototype.setItem = window.write;
          document.dispatchEvent(new Event('visibilitychange'));
          dispatchEvent(new Event('pagehide'));
        });
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).xp), xp);
        await page.reload({ timeout: 120000 });
        assert.deepEqual(await stats(), [xp, 2, 40, 'woodland', []], 'flush once when writable');
      }
    }
    await page.reload({ timeout: 120000 });
    assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0], __spud.prog.matches]), ['woodland', 40, 2]);
    if (!interrupt) assert.match(await page.locator('#ui .playGoal').textContent(), /SMG\s*Urban\s*40\/50 kills/);
    if (kit) {
      await page.evaluate(() => __spud.startGame());
      await require('./kitcheck.cjs')(page,null,'reload');
      assert.deepEqual(errors,[]);
      console.log('Guest camo preview, equip, inventory, first-person material, next goal, replay and reload passed');
      return;
    }
    await loadout(false);
    if (interrupt) {
      // A direct invite starts in the lobby, bypassing the main menu.
      await page.evaluate(() => sessionStorage.removeItem('started'));
      await page.goto('http://localhost:28776/api/config');
      await page.goto('http://localhost:28776/#room=masterycheck', { timeout: 120000 });
      await page.waitForFunction(() => __spud.state === 'lobby' && __spud.prog.xp === 90000, null, { polling: 100 });
      assert.equal(reads, prolonged ? 4 : 3);
      assert.deepEqual(await page.evaluate(() => [__spud.prog.camo[0], __spud.prog.wk[0]]), ['urban', 51]);
    }
    assert.deepEqual(errors, []);
    console.log(interrupt ? 'Interrupted login and guest write recovered' : 'Guest mastery passed — two matches, equip, replay, four layouts and reload');
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
