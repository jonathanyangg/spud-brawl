// node tools/teammatch.cjs --crowd. Two browsers plus local lobby-only peers.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const WebSocket = require('ws');

module.exports = async function crowd({ host, phone, both, draw, shot, wait, url, code, port }) {
  const peers = [], scores = process.argv.includes('--scores') && require('./scorecheck.cjs');
  const ready = (ws, i, rd) => ws.send(JSON.stringify({
    v: 1, p: [0, 0, 0], m: 1, lb: 1, rd, n: scores ? scores.nameFor(i) : 'Ranger ' + (i + 1), lv: i + 2
  }));
  async function fill(count) {
    while (peers.length < count) {
      const i = peers.length;
      const q = new URLSearchParams({ room: code, id: 'ranger' + i, key: randomUUID() });
      const ws = new WebSocket('ws://localhost:' + port + '/ws?' + q);
      peers.push(ws);
      const [data] = await once(ws, 'message', { signal: AbortSignal.timeout(5000) });
      assert.equal(JSON.parse(data).t, 'room');
      ready(ws, i, 0);
    }
  }
  const roster = (pg, count) => wait(pg, n => __spud.net.remotes.size === n - 1, count);
  async function layout(pg, count) {
    await draw(pg);
    const boxes = await pg.locator('.seat').evaluateAll(nodes => nodes.map(e => e.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length, count);
    boxes.forEach((a, i) => {
      assert.ok(a.width && a.height);
      for (const b of boxes.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          'Overlapping seats in ' + count + '-player room at ' + pg.viewportSize().width);
      }
    });
  }
  try {
    await host.goto(url, { timeout: 120000 });
    await host.evaluate(room => {
      Object.assign(__spud.settings, { room, game: 'tdm', side: 'split', ts: 6, lim: 20, map: 'depot' });
      __spud.startGame();
    }, code);
    await wait(host, () => __spud.net.status === 'ready');
    await fill(5);
    await roster(host, 6);
    await layout(host, 6);
    const lineup = process.argv.includes('--lineup') && require('./lineup.cjs');
    if (lineup) {
      await lineup(host,draw,6,320,568);
      await host.setViewportSize({width:1024,height:640});
    }
    await fill(11);
    await roster(host, 12);
    await phone.goto(url + '#room=' + code, { timeout: 120000 });
    await wait(phone, () => document.querySelector('#roomError')?.textContent.includes('full'));
    assert.equal(await phone.inputValue('#joinIn'), code);
    await shot('full');
    peers.pop().close();
    await roster(host, 11);
    await phone.tap('#joinBtn');
    await both(pg => roster(pg, 12));
    await both(pg => layout(pg, 12));
    for (const pg of [host, phone]) {
      assert.deepEqual(await pg.evaluate(() => {
        const { player, net, game } = __spud;
        const teams = [player, ...net.remotes.values()].map(e => e.team);
        return [game, net.map, net.cfg.ts, net.cfg.lim, teams.filter(t => t === 0).length, teams.filter(t => t === 1).length];
      }), ['tdm', 'depot', 6, 20, 6, 6]);
    }
    if (lineup) {
      await lineup(phone,draw,12,390,844);
      await lineup(phone,draw,12,320,568);
    }
    await shot('portrait');
    const before = await phone.$eval('.seats', e => e.scrollTop = e.scrollHeight);
    assert.ok(before > 0);
    const offset = await phone.$eval('.seats', e => e.scrollTop);
    assert.ok(offset > 0, 'portrait roster scrolls');
    peers.forEach((ws, i) => ready(ws, i, 1));
    await both(pg => wait(pg, () => [...__spud.net.remotes.values()].filter(r => r.ready).length === 10));
    await draw(phone);
    assert.equal(await phone.$eval('.seats', e => e.scrollTop), offset);
    assert.equal(await phone.textContent('#lobbyCount'), '10 of 12 ready');
    await shot('scrolled');
    await phone.setViewportSize({ width: 844, height: 390 });
    await layout(phone, 12);
    await shot('landscape');
    const [leader, guest] = await both(pg => pg.evaluate(() => __spud.net.myPeer));
    const seat = id => '[data-f=seat_' + id + ']';
    await phone.tap(seat(leader));
    assert.equal(await phone.locator('.lpop').count(), 0);
    await host.click(seat('ranger8'));
    await draw(host);
    assert.equal(await host.locator('.lpop h4').textContent(), scores ? scores.nameFor(8) : 'Ranger 9');
    // A transfer arrives while the previous leader is inspecting another seat.
    await host.evaluate(k => __spud.net.room.control({ t: 'lead', k }), guest);
    await both(pg => wait(pg, k => __spud.net.host === k, guest));
    await both(draw);
    assert.equal(await host.locator('.lpop').count(), 0);
    if (lineup) {
      await phone.setViewportSize({width:320,height:568});
      await draw(phone);
      await phone.tap(seat(leader));
      await shot('leader');
      await phone.tap('[data-f=a_no]');
      assert.equal(await phone.locator('.lpop').count(),0);
    }
    await phone.tap(seat(leader));
    await draw(phone);
    assert.equal(await phone.locator('.lpop h4').textContent(), 'LongHostName1234');
    await phone.tap('[data-f=a_lead]');
    await both(pg => wait(pg, k => __spud.net.host === k, leader));
    await both(draw);
    const start = async () => {
      await host.click('#lobbyReady');
      await phone.tap('#lobbyReady');
      await both(pg => wait(pg, () => {
        if (__spud.state === 'lobby') __spud.renderLobbyUI();
        return __spud.state === 'playing';
      }));
    };
    await start();
    const match = await host.evaluate(() => __spud.net.m);
    if (scores) await scores.play({ peers, host, phone, both, wait, match, draw });
    // A controlled final score still travels to the other browser through the relay.
    await host.evaluate(async () => {
      const game = await import('/game.js');
      game.player.kills = game.scoreLimit();
      (await import('/netsync.js')).netSend(true);
      game.endGame(game.winnerNow());
    });
    await wait(phone, () => { if (__spud.state === 'playing') __spud.step(1); return __spud.state === 'over'; });
    if (scores) {
      await scores.results({ host, phone, shot });
      peers.forEach((ws, i) => ready(ws, i, 1));
      await both(pg => wait(pg, () => [...__spud.net.remotes.values()].filter(r => r.ready).length === 10));
    }
    await host.click('#lobbyBtn');
    await phone.tap('#lobbyBtn');
    await both(draw);
    await start();
    for (const pg of [host, phone]) {
      assert.deepEqual(await pg.evaluate(() => {
        const { net, teamScore, prog } = __spud;
        return [net.m, net.map, net.cfg.ts, net.cfg.lim, teamScore(), prog.matches];
      }), [match + 1, 'depot', 6, 20, [0, 0], 1]);
    }
    await both(pg => pg.evaluate(() => __spud.enterLobby()));
    await both(draw);
    await host.click(seat(guest));
    await draw(host);
    assert.equal(await host.locator('.lpop h4').textContent(), 'WWWWWWWWWWWWWWWW');
    await host.click('[data-f=a_kick]');
    await wait(phone, () => document.querySelector('#roomError')?.textContent.includes('removed'));
    assert.equal(await phone.inputValue('#joinIn'), '');
    await roster(host, 11);
    await phone.fill('#joinIn', 'another-room');
    await phone.tap('#joinBtn');
    await wait(phone, () => __spud.net.status === 'ready' && __spud.net.host === __spud.net.myPeer);
    assert.equal(await phone.evaluate(() => __spud.net.remotes.size), 0);
    console.log('Six and twelve seats, vacancy retry, teams, ready scroll, rematch, transfer and kick recovery passed');
  } finally {
    for (const peer of peers) peer.terminate();
  }
};
