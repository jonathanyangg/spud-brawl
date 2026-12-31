// Five clients, two squads, no bots. Freeze rendering and step the storm explicitly.
const assert = require('node:assert/strict');

module.exports = async function endgame(clients, wait) {
  const [host, phone, left, right, rival] = clients;
  const all = fn => Promise.all(clients.map(fn));
  const setup = async () => {
    await all(pg => pg.evaluate(() => {
      const p = qa.player;
      Object.assign(p, { drop: null, protectUntil: 0, hp: 100, armor: 0 });
      p.pos.set(0, 0, 0);
      qa.startXP = __spud.prog.xp;
      qa.round = qa.net.m;
      qa.send();
    }));
    await all(pg => wait(pg, () => qa.net.remotes.size === 4 && [...qa.net.remotes.values()].every(r => r.alive && r.m === qa.round)));
    assert.ok((await all(pg => pg.evaluate(() => qa.net.finals === qa.round))).every(Boolean));
    assert.deepEqual(await all(pg => pg.evaluate(() => qa.player.team)), [0, 0, 0, 0, 1]);
    for (const pg of [left, right]) await pg.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
    await all(pg => wait(pg, () => ['driver04', 'driver05'].every(id => qa.net.myPeer === id || qa.net.remotes.get(id)?.dead)));
  };
  const result = async () => {
    await all(pg => wait(pg, () => __spud.state === 'over'));
    return all(pg => pg.evaluate(() => {
      for (let i = 0; i < 4; i++) { qa.sync.checkWinOnline(); qa.send(); }
      const { xp, wins, matches } = __spud.prog;
      return [document.querySelector('#overTitle').textContent, xp - qa.startXP, wins, matches, qa.player.kills];
    }));
  };
  await setup();
  await host.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  await all(pg => wait(pg, () => qa.net.myPeer === 'driver01' || qa.net.remotes.get('driver01').dead));
  // Only one member of each squad remains. Lose the opponent while
  // spectators are sending updates, then reconnect on the original seat.
  await rival.evaluate(() => { qa.socket = dropRelay; dropRelay(); });
  await wait(host, () => !qa.net.remotes.has('driver03'));
  await phone.evaluate(() => qa.send());
  await wait(rival, () => qa.socket !== dropRelay && qa.net.status === 'ready');
  await all(pg => wait(pg, () => qa.net.remotes.size === 4));
  assert.ok((await all(pg => pg.evaluate(() => __spud.state === 'playing' && !__spud.prog.matches))).every(Boolean));
  // The first elimination reaches the other client just before its own fatal tick.
  await phone.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  await wait(rival, () => qa.net.remotes.get('driver02').dead);
  // Delay this socket's outgoing updates in order, as on a slow uplink.
  await rival.evaluate(() => {
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) { setTimeout(() => send.call(this, data), 380); };
    __spud.kill(qa.player, null); qa.send();
    WebSocket.prototype.send = send;
  });
  assert.deepEqual(await result(), clients.map(() => ['Draw', 200, 0, 1, 0]));
  assert.equal(await phone.textContent('#resultLabel'), 'Match over');
  await all(pg => pg.evaluate(() => { document.querySelector('#againBtn').click(); qa.send(); }));
  await wait(host, () => { qa.game.readyOutFrame(); return __spud.state === 'playing'; });
  await all(pg => wait(pg, () => qa.net.m > qa.round && __spud.state === 'playing'));
  await setup();
  await host.evaluate(() => {
    const s = __spud.storm;
    Object.assign(s, { phase: 4, x: 3, z: 2, r: 6, tx: 5, tz: 4, tr: 0, dps: 18,
      waitEnd: qa.game.now - 5, shrinkEnd: qa.game.now + 5 });
    __spud.kill(qa.player, null); qa.send();
  });
  await wait(phone, () => __spud.storm.r === 6 && qa.net.remotes.get('driver01').dead);
  await host.evaluate(() => dropRelay());
  await wait(phone, () => qa.sync.botHost());
  assert.deepEqual(await phone.evaluate(() => {
    const s = __spud.storm;
    return [s.phase, s.r, s.tx, s.tz, s.dps];
  }), [4, 6, 5, 4, 18]);
  await all(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 4));
  await wait(rival, () => qa.net.remotes.get('driver01').dead);
  await rival.evaluate(async () => {
    const { updateStorm } = await import('/modes/br.js');
    qa.game.damage(qa.player, 95, qa.net.remotes.get('driver02'), 'SMG', false);
    qa.game.setState('paused');
    qa.player.pos.set(100, 0, 100);
    __spud.storm.tick = 0;
    updateStorm(.05); qa.send();
  });
  const rows = await result();
  assert.deepEqual(rows[0], ['Your squad wins!', 700, 1, 2, 0]);
  assert.deepEqual(rows[1].slice(2), [1, 2, 1]);
  assert.ok(rows[1][1] >= 800);
  assert.deepEqual(rows[4].slice(1), [200, 0, 2, 0]);
  assert.deepEqual(await all(pg => pg.textContent('#resultLabel')),
    ['Squad place #1', 'Squad place #1', 'Squad place #1', 'Squad place #1', 'Squad place #2']);
  assert.deepEqual(await phone.locator('#overTbl tbody td:first-child').allTextContents(), ['1', '1', '1', '1', '2']);
  for (const width of [320, 568]) {
    const height = width === 320 ? 568 : 320;
    await phone.setViewportSize({ width, height });
    const b = await phone.locator('#lobbyBtn').boundingBox();
    assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height);
    if (process.env.CAPTURE_DIR) await phone.screenshot({ path: process.env.CAPTURE_DIR + '/result-' + width + '.png' });
  }
  // In the third round the current host dies, returns to lobby and
  // sends no more frames. The other squad can still win on the relay.
  await all(pg => pg.evaluate(() => { document.querySelector('#againBtn').click(); qa.send(); }));
  await wait(phone, () => { qa.game.readyOutFrame(); return __spud.state === 'playing'; });
  await all(pg => wait(pg, () => qa.net.m > qa.round && __spud.state === 'playing'));
  await setup();
  await phone.evaluate(() => { __spud.kill(qa.player, null); qa.game.deathToLobby(false); });
  await wait(rival, () => qa.net.remotes.get('driver02').lobby);
  await host.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  const active = [host, left, right, rival];
  for (const pg of active) await wait(pg, () => __spud.state === 'over');
  assert.deepEqual(await all(pg => pg.evaluate(() => [__spud.prog.matches, __spud.prog.wins, __spud.prog.xp - qa.startXP])),
    [[3, 1, 200], [2, 1, 0], [3, 1, 200], [3, 1, 200], [3, 1, 700]]);
  const b = await rival.locator('#lobbyBtn').boundingBox();
  await rival.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await wait(rival, () => __spud.state === 'lobby');
  await wait(phone, () => __spud.state === 'lobby');
  // Offline, everyone at the exact storm center dies on the same pulse.
  const offline = await phone.evaluate(() => {
    const { settings, prog, ents, storm } = __spud;
    Object.assign(settings, { mode: 'bots', game: 'br', sq: 1, bots: 1 });
    qa.game.startGame();
    for (const e of ents) {
      Object.assign(e, { hp: 1, armor: 0, protectUntil: 0, drop: null, nextShot: Infinity });
      e.pos.set(0, 0, 0);
    }
    Object.assign(storm, { phase: 5, tick: 0, r: 0, dps: 18, waitEnd: Infinity, shrinkEnd: Infinity });
    qa.game.tick(0, false);
    return [document.querySelector('#overTitle').textContent, prog.matches, prog.wins, ents.filter(e => e.alive).length];
  });
  assert.deepEqual(offline, ['Draw', 3, 1, 0]);
  console.log('Draw, rematch, spectator reconnect, final shrink handoff, paused storm kill, single XP payout, active reconnect and idle lobby host passed');
};
