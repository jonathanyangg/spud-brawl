exports.nameFor = i => 'WWWWWWWWWWWWWW' + String(i).padStart(2, '0');
const assert = require('node:assert/strict');
const capture = async (pg, name) => {
  if (process.env.CAPTURE_DIR) await pg.screenshot({ timeout: 60000, path: process.env.CAPTURE_DIR + '/' + name + '.png' });
};

// Test held scores while the ten relay clients are in the same round as both browsers.
exports.play = async ({ peers, host, phone, both, wait, match, draw }) => {
  peers.forEach((ws, i) => ws.send(JSON.stringify({
    v: 1, p: [i, 0, 0], m: match, lb: 0, rd: 0, a: 1, hp: 100, k: 1, d: 1,
    n: exports.nameFor(i), lv: i + 2
  })));
  await both(pg => wait(pg, m => [...__spud.net.remotes.values()].filter(r =>
    r.m === m && !r.lobby && r.alive && r.kills === 1).length === 10, match));
  await host.evaluate(async () => (await import('/netsync.js')).netSend(true));
  await wait(phone, () => __spud.teamScore().every(n => n === 5));
  await both(draw);
  const diagnostics = [];
  async function check(pg, name) {
    assert.ok(await pg.isVisible('#board'));
    await capture(pg, name);
    diagnostics.push(await pg.evaluate(() => {
      const board = document.querySelector('#boardTbl');
      const rows = [...board.querySelectorAll('tr')].filter(r => r.querySelector('td'));
      const rect = board.querySelector('.me').getBoundingClientRect();
      const pane = board.closest('#boardRows, .card');
      const box = pane.getBoundingClientRect();
      const summary = document.getElementById('boardSummary')?.textContent;
      return { width: innerWidth, count: rows.length, rank: rows.findIndex(r => r.classList.contains('me')) + 1,
        visible: rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 && rect.left >= 0 && rect.right <= innerWidth,
        overflow: pane.scrollWidth - pane.clientWidth,
        summary };
    }));
  }
  await host.keyboard.press('Tab');
  assert.ok(await host.isVisible('#inv'));
  assert.equal(await host.isVisible('#board'), false);
  await host.keyboard.press('Tab');
  assert.equal(await host.isVisible('#inv'), false);
  await host.keyboard.down('KeyL');
  await check(host, 'scores-desktop');
  // Force vertical overflow and scroll with the mouse without changing guns.
  const weapon = await host.evaluate(() => __spud.player.weapon);
  await host.setViewportSize({ width: 640, height: 220 });
  await host.keyboard.press('PageUp');
  await host.mouse.wheel(0, 120);
  await wait(host, () => document.querySelector('#boardRows').scrollTop > 0);
  await host.keyboard.press('PageUp');
  assert.equal(await host.$eval('#boardRows', el => el.scrollTop), 0);
  assert.equal(await host.evaluate(() => __spud.player.weapon), weapon);
  await host.setViewportSize({ width: 1024, height: 640 });
  await host.keyboard.up('KeyL');
  assert.equal(await host.isVisible('#board'), false);
  const session = await phone.context().newCDPSession(phone);
  const touch = (type, touchPoints = []) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const hold = async () => {
    const b = await phone.locator('#touch [data-k=scores]').boundingBox();
    assert.ok(b, 'score control is visible');
    const score = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 };
    await touch('touchStart', [score]);
    return score;
  };
  const input = () => phone.evaluate(() => [__spud.player.weapon, ...__spud.player.ammo, !!__spud.keys.Mouse0]);
  const before = await input();
  for (const [width, height] of [[844, 390], [568, 320], [320, 568]]) {
    await phone.setViewportSize({ width, height });
    await draw(phone);
    const score = await hold();
    await check(phone, 'scores-' + width);
    if (width === 320) {
      const fire = await phone.locator('#touch .tFire').boundingBox();
      await touch('touchStart', [score, { x: fire.x + fire.width / 2, y: fire.y + fire.height / 2, id: 2 }]);
      await draw(phone);
      assert.deepEqual(await input(), before, 'second finger must not activate fire through scores');
      assert.ok(await phone.isVisible('#board'));
    }
    await touch('touchEnd');
    assert.equal(await phone.isVisible('#board'), false);
  }
  await hold();
  await touch('touchCancel');
  assert.equal(await phone.isVisible('#board'), false);
  await hold();
  await phone.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await phone.isVisible('#board'), false);
  await touch('touchEnd');
  await draw(phone);
  assert.deepEqual(await input(), before);
  await session.detach();
  await phone.evaluate(async () => {
    const { addFeed } = await import('/hud.js');
    const [first, second] = [...__spud.net.remotes.values()];
    addFeed(__spud.player, first, 'SMG', true);
    addFeed(first, second, 'SMG', false);
  });
  await phone.waitForTimeout(200); // allow the feed entry animation to finish
  await capture(phone, 'scores-feed');
  assert.ok(await phone.evaluate(() => {
    const box = id => document.querySelector(id).getBoundingClientRect();
    const hp = box('#hpbox'), gun = box('#held'), pad = box('.tPad');
    return hp.left >= 0 && hp.right < gun.left && gun.right <= innerWidth && gun.top >= pad.bottom;
  }), 'health and ammo must fit below the touch controls');
  assert.ok(await phone.$$eval('#feed li', rows => rows.length === 2 && rows.every(row => {
    const rect = row.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= innerWidth && row.scrollWidth <= row.clientWidth + 1;
  })), 'kill feed fits inside portrait viewport');
  console.log('Held scoreboard checks', diagnostics);
  for (const d of diagnostics) {
    assert.equal(d.count, 12);
    assert.ok(d.visible);
    assert.equal(d.overflow, 0);
    if (d.width !== 1024) assert.equal(d.rank, 12);
    assert.match(d.summary, /Blue/i);
    assert.match(d.summary, /Red/i);
    assert.match(d.summary, /20/);
    assert.equal((d.summary.match(/5/g) || []).length, 2, 'team totals must match the relay');
  }
};
exports.results = async ({ host, phone, shot }) => {
  for (const pg of [host, phone]) {
    assert.equal(await pg.locator('#overTbl tr:has(td)').count(), 12);
    assert.equal(await pg.isVisible('#board'), false);
  }
  assert.ok(await phone.$eval('#overDetails', e => e.scrollWidth <= e.clientWidth));
  await shot('scores-results');
  await phone.setViewportSize({ width: 844, height: 390 });
};
