// node tools/teammatch.cjs --invite. Private local relay and real UI inputs.
const assert = require('node:assert/strict');
module.exports = async function checkInvite(browser, port, wait) {
  const url = 'http://localhost:' + port + '/', code = 'spud-long-room-12345';
  const errors = [];
  async function client(touch) {
    const page = await browser.newPage({ hasTouch: touch, viewport: touch ?
      { width: 320, height: 568 } : { width: 1024, height: 640 } });
    page.on('pageerror', e => errors.push(e.name));
    page.setDefaultTimeout(20000);
    await page.addInitScript(touch => {
      localStorage.spudbrawl = JSON.stringify({ quality: 'low', game: 'ffa', mode: 'online', bots: 0,
        pub: false, name: touch ? 'WWWWWWWWWWWWWWWW' : 'LongHostName1234' });
      window.requestAnimationFrame = () => 0;
      window.joins = 0;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async link => { window.copied = link; } } });
      window.WebSocket = class extends WebSocket {
        constructor(url) { super(url); window.joins++; }
      };
    }, touch);
    return page;
  }
  const host = await client(false), phone = await client(true);
  const both = fn => Promise.all([host, phone].map(fn));
  const draw = pg => pg.evaluate(async () => {
    await document.fonts.ready;
    if (__spud.state === 'lobby') __spud.renderLobbyUI();
    __spud.step(1);
  });
  const shot = async name => {
    if (!process.env.CAPTURE_DIR) return;
    await draw(phone);
    await phone.screenshot({ timeout: 60000, path: process.env.CAPTURE_DIR + '/' + name + '.png' });
  };
  if (process.argv.includes('--crowd')) {
    await require('./crowdcheck.cjs')({ host, phone, both, draw, shot, wait, url, code, port });
    assert.deepEqual(errors, []);
    return;
  }
  await host.goto(url + '?debug=1', { timeout: 120000 });
  await host.click('[data-f=new]');
  await host.fill('#roomIn', code);
  await host.click('[data-f=inv]');
  assert.equal(await host.evaluate(() => window.copied), url + '#room=' + code);
  assert.equal(await host.inputValue('#roomIn'), code);
  await host.click('#makeBtn');
  await wait(host, () => __spud.net.status === 'ready');
  const link = host.url();
  assert.equal(link, url + '#room=' + code);
  await phone.goto(link, { timeout: 120000 });
  await both(pg => wait(pg, () => __spud.net.remotes.size === 1));
  await both(draw);
  await phone.tap('#lobbyLeave');
  await wait(host, () => __spud.net.remotes.size === 0);
  await phone.route('**/rooms', route => route.fulfill({ json: [
    { code: 'busy', game: 'br', map: 'island', players: 3, max: 12, busy: true },
    { code: 'full', game: 'ffa', map: 'depot', players: 8, max: 8 }
  ] }));
  await phone.tap('[data-f=find]');
  await phone.tap('[data-f=r_busy]');
  await phone.tap('[data-f=r_full]');
  for (const bad of ['', '!!!', code + 'x', url + '#room=%']) {
    await phone.fill('#joinIn', bad);
    await phone.press('#joinIn', 'Enter');
    assert.ok(await phone.$eval('#joinIn', e => !e.validity.valid));
  }
  assert.equal(await phone.evaluate(() => window.joins), 1);
  await host.evaluate(async () => (await import('/netsync.js')).sendLock(true));
  await phone.fill('#joinIn', code.toUpperCase());
  await phone.press('#joinIn', 'Enter');
  await wait(phone, () => document.querySelector('#roomError')?.textContent.includes('in progress'));
  assert.equal(await phone.inputValue('#joinIn'), code);
  await shot('busy');
  await host.evaluate(async () => (await import('/netsync.js')).sendLock(false));
  await phone.fill('#joinIn', link);
  await phone.setViewportSize({ width: 320, height: 320 });
  // Complete an older poll last while the user is editing the invite.
  await phone.evaluate(async () => {
    const { roomList } = await import('/menu.js');
    const fetchRooms = window.fetch;
    let finish;
    window.fetch = () => new Promise(resolve => { finish = resolve; });
    const old = roomList.now();
    window.fetch = fetchRooms;
    await roomList.now();
    finish(Response.json([]));
    await old;
  });
  assert.equal(await phone.locator('#roomList .room').count(), 2);
  assert.equal(await phone.evaluate(() => document.activeElement.id), 'joinIn');
  await shot('entry');
  await phone.tap('#joinBtn');
  await both(pg => wait(pg, () => __spud.net.remotes.size === 1));
  assert.equal(await phone.evaluate(() => window.joins), 3);
  await phone.setViewportSize({ width: 320, height: 568 });
  await both(draw);
  await phone.tap('.seat:not([data-f=seat_me])');
  assert.equal(await phone.locator('.lpop').count(), 0);
  await shot('lobby');
  await phone.setViewportSize({ width: 844, height: 390 });
  await shot('wide');
  await phone.setViewportSize({ width: 320, height: 568 });
  await shot('portrait');
  const rect = sel => phone.locator(sel).boundingBox();
  const status = await rect('#lobbyMsg'), ready = await rect('#lobbyReady');
  assert.ok(status.y + status.height <= ready.y);
  const seats = await phone.locator('.seat').evaluateAll(nodes => nodes.map(e => e.getBoundingClientRect().toJSON()));
  assert.ok(seats[0].right <= seats[1].left && seats[1].right <= 320);
  await host.click('.seat:not([data-f=seat_me])');
  await draw(host);
  await host.click('[data-f=a_no]');
  await host.click('#lobbyReady');
  await phone.tap('#lobbyReady');
  await both(pg => wait(pg, () => {
    if (__spud.state === 'lobby') __spud.renderLobbyUI();
    return __spud.state === 'playing';
  }));
  const match = await host.evaluate(() => __spud.net.m);
  await host.evaluate(async () => {
    const game = await import('/game.js');
    game.player.kills = game.scoreLimit();
    (await import('/netsync.js')).netSend(true);
    game.endGame(game.player);
  });
  await wait(phone, () => { if (__spud.state === 'playing') __spud.step(1); return __spud.state === 'over'; });
  await shot('results');
  const snapshot = () => both(pg => pg.evaluate(() => [__spud.state, __spud.net.m, __spud.prog.matches, __spud.net.ready, __spud.net.host === __spud.net.myPeer]));
  assert.deepEqual(await snapshot(), [['over', match, 1, false, true], ['over', match, 1, false, false]]);
  assert.ok(await phone.$eval('#overDetails', e => e.scrollWidth <= e.clientWidth));
  assert.equal(await phone.locator('#overTbl td:nth-child(4)').first().innerText(), '20');
  await host.click('#againBtn');
  await phone.tap('#againBtn');
  assert.ok((await snapshot()).every(row => row[3]));
  await both(pg => pg.evaluate(async () => { window.readyFrame = (await import('/menu.js')).readyOutFrame; }));
  await both(pg => wait(pg, () => {
    window.readyFrame();
    return __spud.state === 'playing';
  }));
  assert.deepEqual(await snapshot(), [['playing', match + 1, 1, false, true], ['playing', match + 1, 1, false, false]]);
  assert.deepEqual(errors, []);
  console.log('Desktop + touch invite, manual rejoin, countdown, score and rematch ok');
};
