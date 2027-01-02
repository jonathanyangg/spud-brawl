// node tools/teammatch.cjs --invite. Private local relay and real UI inputs.
// Add --returncamo to join with an unseen guest unlock and equip while ready.
const assert = require('node:assert/strict');
module.exports = async function checkInvite(browser, port, wait) {
  const url = 'http://localhost:' + port + '/', code = 'spud-long-room-12345';
  const errors = [];
  async function client(touch) {
    const page = await browser.newPage({ hasTouch: touch, viewport: touch ?
      { width: 320, height: 568 } : { width: 1024, height: 640 } });
    if (process.argv.includes('--finish')) await page.emulateMedia({ reducedMotion: 'reduce' });
    page.on('pageerror', e => errors.push(e.name));
    page.setDefaultTimeout(20000);
    await page.addInitScript(touch => {
      localStorage.spudbrawl = JSON.stringify({ quality: 'low', game: 'ffa', mode: 'online', bots: 0,
        pub: false, name: touch ? 'WWWWWWWWWWWWWWWW' : 'LongHostName1234' });
      window.requestAnimationFrame = () => 0;
      window.joins = 0;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async link => { window.copied = link; } } });
      window.WebSocket = class extends WebSocket {
        constructor(url) { super(url); window.joins++; window.dropRelay = () => this.close(); }
      };
    }, touch);
    return page;
  }
  const late = process.argv.includes('--late-room');
  const solo = late || process.argv.includes('--solo-room');
  const host = await client(solo), phone = await client(true);
  const press = selector => solo ? host.tap(selector) : host.click(selector);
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
  if (process.argv.includes('--phoneroom')) {
    await require('./phoneroom.cjs')({host,phone,draw,wait,url,code,shot,both});
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.argv.includes('--crowd')) {
    await require('./crowdcheck.cjs')({ host, phone, both, draw, shot, wait, url, code, port });
    assert.deepEqual(errors, []);
    return;
  }
  await host.goto(url + '?debug=1', { timeout: 120000 });
  await press('[data-f=new]');
  await host.fill('#roomIn', code);
  await press('[data-f=inv]');
  assert.equal(await host.evaluate(() => window.copied), url + '#room=' + code);
  assert.equal(await host.inputValue('#roomIn'), code);
  await press('#makeBtn');
  await wait(host, () => __spud.net.status === 'ready');
  if (solo) {
    if (late) await require('./lateroom.cjs')({host,phone,draw,wait,shot,both});
    else await require('./soloroom.cjs')({host,phone,draw,wait});
    assert.deepEqual(errors,[]);
    return;
  }
  const lineup = process.argv.includes('--lineup') && require('./lineup.cjs');
  if (lineup) await lineup(host,draw,1,320,568);
  const link = host.url();
  assert.equal(link, url + '#room=' + code);
  const returning = process.argv.includes('--returncamo');
  if (returning) await phone.addInitScript(() => {
    if (sessionStorage.seeded) return;
    sessionStorage.seeded = '1';
    localStorage.setItem('spudbrawl-progress', JSON.stringify({ wk: [10], news: ['c0woodland'] }));
  });
  const finish = process.argv.includes('--finish');
  if (finish) await phone.addInitScript(() => {
    localStorage.setItem('spudbrawl-progress', JSON.stringify({
      xp: 50000, wk: [10, 25, 250, 25], wh: [0, 0, 50, 0],
      camo: ['factory', 'desert', 'gold', 'desert'], news: ['c0woodland']
    }));
  });
  await phone.goto(link, { timeout: 120000 });
  await both(pg => wait(pg, () => __spud.net.remotes.size === 1));
  await both(draw);
  if (process.argv.includes('--party')) {
    await require('./partyhold.cjs')({host,phone,wait,both,draw});
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.argv.includes('--touchfight')) {
    await phone.tap('#lobbyLeave');
    await wait(host, () => __spud.net.remotes.size === 0);
    await phone.tap('[data-f=find]');
    await phone.fill('#joinIn', code);
    await phone.press('#joinIn', 'Enter');
    await both(pg => wait(pg, () => __spud.net.remotes.size === 1));
    await both(draw);
    await host.click('#lobbyReady');
    await phone.tap('#lobbyReady');
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing';
    }));
    await both(draw);
    await shot('spawn');
    assert.ok(await phone.isVisible('#touch'), 'Room code entry must preserve phone controls');
    await require('./touchfight.cjs')({phone,host,wait,shot});
    assert.deepEqual(errors, []);
    return;
  }
  if (lineup) {
    await lineup(phone,draw,2,320,568);
    await phone.setViewportSize({width:844,height:390});
    await draw(phone);
    await lineup(phone,draw,2,390,844);
    await host.click('[data-room=mode]');
    assert.ok(await host.$eval('.col',el=>el.scrollTop>0));
    await host.click('[data-f=map]');
    await host.click('.roomNav [data-k=Escape]');
    await host.click('[data-f=map]');
    await host.click('[data-f=p_depot]');
    await phone.tap('[data-room=inv]');
    await wait(phone,()=>document.querySelector('[data-room=inv]').textContent==='Link copied');
    assert.equal(await phone.evaluate(()=>window.copied),link);
    await host.click('[data-room=rdy]');
    assert.equal(await host.evaluate(()=>__spud.net.ready),false);
    await host.click('#lobbyReady');
    await wait(phone,()=>[...__spud.net.remotes.values()][0].ready);
    await phone.tap('#lobbyReady');
    await shot('countdown');
    assert.ok(await phone.locator('#lobbyMsg.go').count());
    assert.deepEqual(errors,[]);
    return;
  }
  if (finish) {
    await require('./finishrelay.cjs')({ host, phone, both, draw, wait });
    assert.deepEqual(errors, []);
    return;
  }
  const goal = async (pg, selector, expected) => {
    const card = pg.locator(selector);
    assert.ok(await card.isVisible(), selector);
    assert.match(await card.textContent(), expected);
  };
  const fresh = /SMG.*Woodland.*0\/10 kills/s;
  if (returning) {
    const equip = '[data-f="equip_c0woodland"]';
    const inventory = () => phone.evaluate(() => {
      const { loadout, wk, camo, news } = __spud.prog;
      return [__spud.state, loadout, wk[0], camo[0], news.includes('c0woodland')];
    });
    const worn = ['lobby', [0, 1, 2], 10, 'woodland', false];
    assert.deepEqual(await inventory(), ['lobby', [0, 1, 2], 10, 'factory', true]);
    await goal(host, '#ui .playGoal', fresh);
    assert.equal(await host.locator(equip).count(), 0);
    await phone.tap('#lobbyReady');
    await wait(host, () => [...__spud.net.remotes.values()][0]?.ready);
    await shot('invite-unlock');
    await phone.tap(equip);
    assert.deepEqual(await inventory(), worn);
    assert.equal(await phone.evaluate(() => __spud.net.ready), true);
    assert.equal(await phone.locator(equip).count(), 0);
    await wait(phone, () => {
      const prev = __spud.net.sendAt;
      __spud.step(1);
      return __spud.net.sendAt > prev;
    });
    await wait(host, () => [...__spud.net.remotes.values()][0]?.cm === 'woodland');
    assert.equal(await host.evaluate(() => [...__spud.net.remotes.values()][0].ready), true);
    await phone.reload({ timeout: 120000 });
    await wait(phone, () => __spud.state === 'lobby' && __spud.net.remotes.size === 1);
    await both(draw);
    assert.deepEqual(await inventory(), worn);
    assert.equal(await phone.locator(equip).count(), 0);
    assert.deepEqual(errors, []);
    console.log('Guest equipped Woodland while ready, host saw it, invite reload kept it');
    return;
  }
  await both(pg => goal(pg, '#ui .playGoal', fresh));
  for (const mode of ['gungame', 'br', 'ffa']) {
    await host.click('[data-f=mode]');
    await host.click('[data-f=m_' + mode + ']');
    await both(pg => wait(pg, m => __spud.game === m, mode));
    await both(draw);
    if (mode === 'br') await both(pg => goal(pg, '#ui .lootGoal', /Find a gun/));
    else await both(pg => goal(pg, '#ui .playGoal', mode === 'ffa' ? fresh : /Stage 1 · AR/));
  }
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
  // A late guest must interrupt even a solo countdown between render ticks.
  await draw(host);
  await host.click('#lobbyReady');
  assert.ok(await host.evaluate(()=>__spud.net.goAt > 0));
  await phone.tap('#joinBtn');
  await both(pg => wait(pg, () => __spud.net.remotes.size === 1));
  assert.equal(await host.evaluate(()=>__spud.net.goAt),0);
  await draw(host);
  await host.click('#lobbyReady');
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
  await wait(phone,()=>[...__spud.net.remotes.values()][0]?.ready);
  await draw(phone);
  assert.equal(await phone.textContent('#lobbyCount'),'1 of 2 ready');
  assert.equal(await phone.textContent('#lobbyReady .n'),'Ready up');
  await phone.tap('#lobbyReady');
  await wait(host,()=>[...__spud.net.remotes.values()][0]?.ready);
  await host.evaluate(()=>__spud.renderLobbyUI());
  assert.ok(await host.evaluate(()=>__spud.net.goAt>0));
  assert.equal(await phone.textContent('#lobbyReady .n'),'Cancel ready');
  assert.ok(await phone.isVisible('#lobbyReady .personalReady'));
  await phone.tap('#lobbyReady');
  await wait(host,()=>!__spud.net.goAt);
  assert.equal(await phone.isVisible('#lobbyReady .personalReady'),false);
  await shot('cancelled');
  await host.keyboard.press('Enter');
  assert.equal(await host.evaluate(()=>__spud.net.ready),false);
  await host.keyboard.press('Enter');
  await wait(phone,()=>[...__spud.net.remotes.values()][0]?.ready);
  await phone.tap('#lobbyReady');
  await wait(host,()=>[...__spud.net.remotes.values()][0]?.ready);
  await host.evaluate(()=>__spud.renderLobbyUI());
  assert.ok(await host.evaluate(()=>__spud.net.goAt>0));
  await phone.evaluate(()=>dropRelay());
  await wait(host,()=>!__spud.net.goAt);
  await wait(phone,()=>window.joins===4 && __spud.net.status==='ready' && __spud.net.remotes.size===1);
  await wait(host,()=>[...__spud.net.remotes.values()][0]?.ready);
  await shot('reconnected');
  await both(pg => wait(pg, () => {
    if (__spud.state === 'lobby') __spud.renderLobbyUI();
    return __spud.state === 'playing';
  }));
  const match = await host.evaluate(() => __spud.net.m);
  // Credit the guest via the relay, then interrupt its connection mid-match.
  await wait(host, () => [...__spud.net.remotes.values()][0]?.alive);
  await host.evaluate(() => {
    const { player, net, damage } = __spud;
    player.protectUntil = player.armor = 0;
    damage(player, 500, [...net.remotes.values()][0]);
  });
  await wait(phone, () => __spud.player.kills === 1 && __spud.prog.wk[0] === 1);
  await phone.evaluate(() => window.dropRelay());
  await wait(phone, () => window.joins === 5 && __spud.net.status === 'ready' && __spud.net.remotes.size === 1);
  await wait(host, () => __spud.net.remotes.size === 1);
  await host.evaluate(async () => {
    const g = await import('/game.js');
    g.respawn(g.player);
    (await import('/netsync.js')).netSend(true);
  });
  await wait(phone, () => [...__spud.net.remotes.values()][0]?.alive);
  const checkProgress = async (kills, matches) => {
    assert.deepEqual(await phone.evaluate(() => [__spud.player.kills, __spud.prog.wk[0], __spud.prog.matches]), [kills, 1, matches]);
    await phone.evaluate(async () => (await import('/game.js')).setState('paused'));
    await goal(phone, '#pauseGoal .playGoal', /SMG.*Woodland.*1\/10 kills/s);
    await phone.evaluate(async () => (await import('/game.js')).setState('playing'));
  };
  await checkProgress(1, 0);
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
  await goal(phone, '#mastery', /SMG · 1 kill this match/);
  await phone.tap('#againBtn');
  await wait(host,()=>[...__spud.net.remotes.values()][0]?.ready);
  assert.match(await phone.textContent('#overReady'),/You’re ready/);
  assert.equal(await phone.textContent('#againBtn'),'Cancel ready');
  await shot('waiting-rematch');
  assert.ok(await phone.locator('#over .actions').evaluate(row=>{
    const buttons=[...row.children];
    return buttons.every(b=>b.offsetTop===buttons[0].offsetTop && b.scrollWidth<=b.clientWidth+1);
  }));
  await host.click('#againBtn');
  await wait(phone,()=>[...__spud.net.remotes.values()][0]?.ready);
  await phone.evaluate(async ()=>(await import('/menu.js')).updateReadyOut());
  assert.match(await phone.textContent('#overReady'),/Rematch in/);
  await phone.tap('#againBtn');
  await wait(host,()=>!__spud.net.goAt);
  assert.equal(await phone.textContent('#againBtn'),'Ready up');
  await phone.tap('#againBtn');
  assert.ok((await snapshot()).every(row => row[3]));
  await both(pg => pg.evaluate(async () => { window.readyFrame = (await import('/menu.js')).readyOutFrame; }));
  await both(pg => wait(pg, () => {
    window.readyFrame();
    return __spud.state === 'playing';
  }));
  assert.deepEqual(await snapshot(), [['playing', match + 1, 1, false, true], ['playing', match + 1, 1, false, false]]);
  await checkProgress(0, 1);
  assert.deepEqual(errors, []);
  console.log('Desktop + touch invite, manual rejoin, countdown, score and rematch ok');
};
