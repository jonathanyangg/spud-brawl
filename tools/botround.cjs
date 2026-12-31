// node tools/vehiclematch.cjs --botround. Two browsers, one human duo
// against a bot duo. Step the actual game clock only on the new simulator.
const assert = require('node:assert/strict');

module.exports = async function botRound(clients, wait) {
  const [owner, phone] = clients;
  const both = fn => Promise.all(clients.map(fn));
  const setup = async () => {
    await both(pg => pg.evaluate(async () => {
      qa.bots = await import('/bots.js');
      qa.local = () => qa.game.ents.filter(e => e.ai);
      qa.round = qa.net.m;
      qa.startXP = __spud.prog.xp;
      Object.assign(qa.player, { drop: null, protectUntil: 0, hp: 100, armor: 0 });
      qa.player.pos.set(0, 0, 0);
      qa.send();
    }));
    await both(pg => wait(pg, () => qa.net.finals === qa.round && qa.other()?.m === qa.round && qa.other().alive));
    const ids = await owner.evaluate(() => {
      qa.net.rosterAt = 0;
      qa.bots.updateRoster();
      qa.send();
      return qa.local().map(b => b.bid);
    });
    assert.equal(new Set(ids).size, 2);
    await wait(phone, bids => qa.net.bots.size === 2 && bids.every(id => qa.net.bots.get('b' + id)?.alive), ids);
    assert.deepEqual(await phone.evaluate(() => [qa.player.team, qa.other().team, ...Array.from(qa.net.bots.values(), b => b.team)]), [0, 0, 1, 1]);
    return ids;
  };
  const result = async () => {
    await both(pg => wait(pg, () => __spud.state === 'over'));
    return both(pg => pg.evaluate(() => {
      const text = id => document.getElementById(id).textContent;
      const { matches, wins, xp } = __spud.prog;
      return [text('overTitle'), text('resultLabel'), matches, wins, qa.player.kills, xp - qa.startXP];
    }));
  };
  const rematch = async () => {
    await both(pg => pg.evaluate(() => { document.getElementById('againBtn').click(); qa.send(); }));
    await wait(owner, () => { qa.game.readyOutFrame(); return __spud.state === 'playing'; });
    await both(pg => wait(pg, () => qa.net.m > qa.round && __spud.state === 'playing'));
  };

  await setup();
  await phone.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  await wait(owner, () => qa.other().dead);
  await owner.evaluate(() => { __spud.kill(qa.player, null); qa.send(); });
  assert.deepEqual(await result(), clients.map(() => ['Squad 2 wins', 'Squad place #2', 1, 0, 0, 200]));

  await rematch();
  const [gone, last] = await setup();
  await owner.evaluate(() => {
    const [dead, survivor] = qa.local();
    __spud.kill(dead, null);
    survivor.drop = null; survivor.hp = 45; survivor.pos.set(4, 0, 0);
    Object.assign(__spud.storm, {
      phase: 4, x: 0, z: 0, r: 20, tx: 0, tz: 0, tr: 0, dps: 18,
      waitEnd: qa.game.now - 1, shrinkEnd: qa.game.now + 10
    });
    qa.send();
  });
  await wait(phone, ([a, b]) => __spud.storm.r === 20 && qa.net.bots.get('b' + a)?.alive === false &&
    qa.net.bots.get('b' + b)?.hp === 45, [gone, last]);

  // The owner keeps its socket open but stops sending game frames.
  // Only the phone sends fresh presences during the simulation timeout.
  await wait(phone, () => { qa.send(); return qa.sync.botHost(); });
  await wait(owner, () => !qa.sync.botHost());
  assert.deepEqual(await both(pg => pg.evaluate(() => [qa.net.status, qa.net.host, qa.local().length])),
    [['ready', 'driver01', 0], ['ready', 'driver01', 2]]);
  const after = await phone.evaluate(() => {
    const survivor = qa.local().find(b => b.alive);
    const snapshot = qa.local().map(b => [b.bid, b.alive, b.hp]);
    survivor.nextShot = Infinity;
    let clock = performance.now();
    for (let i = 0; i < 80; i++) qa.game.tick(clock += 50, false);
    qa.send();
    return [snapshot, __spud.storm.r, qa.local().filter(b => b.alive).map(b => b.bid)];
  });
  assert.deepEqual(after[0], [[gone, false, 0], [last, true, 45]]);
  assert.deepEqual(after[2], [last], 'no respawn after four seconds');
  assert.ok(after[1] > 0 && after[1] < 15, 'the last circle kept shrinking');
  await wait(owner, () => __spud.storm.r < 15 && qa.net.bots.size === 2);

  // A waking owner does not gain control of the bots. The promoted
  // simulator reports the owner's final kill through its event ring.
  await owner.evaluate(bid => qa.sync.netEvent('h', 'b' + bid, 75, 0, 2, ''), last);
  await wait(phone, () => qa.local().every(b => !b.alive));
  await phone.evaluate(() => {
    for (let i = 0; i < 4; i++) qa.send();
  });
  await wait(owner, () => qa.player.kills === 1);
  const [shooter, teammate] = await result();
  assert.deepEqual(teammate, ['Your squad wins!', 'Squad place #1', 2, 1, 0, 700]);
  assert.deepEqual(shooter.slice(0, 5), ['Your squad wins!', 'Squad place #1', 2, 1, 1]);
  assert.ok(shooter[5] >= 800, 'the last kill paid out alongside the win');
  await rematch();
  await setup();
  assert.deepEqual(await both(pg => pg.evaluate(() => [qa.sync.botHost(), qa.player.kills, __spud.prog.matches])),
    [[true, 0, 2], [false, 0, 2]]);
  // A defeated leader can return to the lobby without freezing the
  // bots. Lose that owner's socket while the phone already simulates.
  await phone.evaluate(() => qa.send());
  await owner.evaluate(() => { __spud.kill(qa.player, null); qa.game.deathToLobby(false); });
  await wait(phone, () => { qa.send(); return qa.other()?.lobby && qa.sync.botHost(); });
  const ids = await phone.evaluate(() => qa.local().map(b => b.bid));
  await owner.evaluate(() => { qa.socket = dropRelay; dropRelay(); });
  await wait(phone, () => qa.net.host === qa.net.myPeer);
  assert.deepEqual(await phone.evaluate(() => qa.local().map(b => b.bid)), ids);
  await phone.evaluate(() => qa.send());
  await wait(owner, () => qa.socket !== dropRelay && qa.net.status === 'ready' && qa.net.bots.size === 2);
  await phone.evaluate(() => {
    for (const b of qa.local()) __spud.kill(b, qa.player);
    qa.send();
  });
  await wait(phone, () => __spud.state === 'over');
  assert.deepEqual(await phone.evaluate(() => [qa.player.kills, __spud.prog.wins, __spud.prog.matches]), [2, 2, 3]);
  assert.deepEqual(await owner.evaluate(() => [__spud.state, __spud.prog.matches]), ['lobby', 2]);
  console.log('Bot victory, silent-owner handoff, storm progress, surviving bot HP, final kill credit and rematch passed');
};
