// node tools/teammatch.cjs --invite --finish [--high]
// Frozen frames, real lobby + relay, controlled weapon transitions.
const assert = require('node:assert/strict');

module.exports = async ({ host, phone, both, draw, wait }) => {
  const tier = process.argv.includes('--high') ? 'high' : 'low';
  await host.evaluate(async tier => {
    const g = await import('/game.js');
    g.settings.quality = tier;
    g.applyQuality();
    document.querySelector('#loading').classList.remove('show');
    const { ST } = await import('/stage.js');
    const [peer] = __spud.net.remotes.keys();
    window.rig = ST.men.get(peer).mesh;
    window.readyButton = document.getElementById('lobbyReady');
  }, tier);
  assert.equal(await host.evaluate(() => __spud.quality().name), tier);
  await wait(host, () => window.rig.userData.model && [...__spud.net.remotes.values()][0].mesh.userData.model);
  const check = async (id, camo, lobby = false) => {
    await phone.evaluate(async () => (await import('/netsync.js')).netSend(true));
    await wait(host, ([id, camo, lobby]) => {
      const r = [...__spud.net.remotes.values()][0];
      return r.weapon === id && r.cm === camo && r.lobby === lobby;
    }, [id, camo, lobby]);
    if (lobby) await draw(host);
    const result = await host.evaluate(async ([camo, lobby]) => {
      const { lookTexture } = await import('/skins.js');
      const { ST } = await import('/stage.js');
      const remote = [...__spud.net.remotes.values()][0];
      const mesh = lobby ? ST.men.get(remote.peer).mesh : remote.mesh;
      if (!lobby) (await import('/game.js')).poseSoldier(remote, 0);
      const u = mesh.userData, expected = camo === 'factory' ? null : lookTexture(camo);
      const { metalness, roughness } = u.model.camo.material;
      return [u.model.gunId, metalness, roughness, u.gunM.map === expected, u.model.camo.material.map === expected,
        !lobby || window.rig === mesh, !lobby || window.readyButton === document.getElementById('lobbyReady')];
    }, [camo, lobby]);
    const surface = camo === 'gold' ? [0.55, 0.34] : camo === 'factory' ? [0.25, 0.5] : [0.1, 0.68];
    assert.deepEqual(result, [id, ...surface, true, true, true, true], camo + ' on ' + id + ' lobby=' + lobby + ' ' + result);
    if (lobby && process.env.CAPTURE_DIR) await host.screenshot({
      path: process.env.CAPTURE_DIR + '/' + tier + '-relay-' + camo + '.png', timeout: 60000
    });
  };
  await check(0, 'factory', true);
  const clearance = () => host.evaluate(async () => {
    const { ST, onScreen } = await import('/stage.js');
    const bottom = document.querySelector('#lobbyMsg').getBoundingClientRect().bottom;
    return Math.min(...[...ST.men.values()].map(({ w }) => onScreen(w.x, 1.89, w.z)[1])) - bottom;
  });
  assert.ok(await clearance() > 0, 'desktop room heading above helmets');
  await host.setViewportSize({width: 844, height: 390});
  await host.evaluate(() => window.dispatchEvent(new Event('resize')));
  await draw(host);
  assert.ok(await clearance() > 0, 'landscape room heading above helmets');
  await host.setViewportSize({width: 1024, height: 640});
  await host.evaluate(() => window.dispatchEvent(new Event('resize')));
  await draw(host);
  await phone.tap('[data-f=equip_c0woodland]');
  await check(0, 'woodland', true);
  if (process.argv.includes('--stagekit')) return require('./stagekit.cjs')({host,phone,draw,wait,tier});
  if (process.argv.includes('--peerkit')) return require('./peerkit.cjs')({host,phone,both,wait,tier});
  await phone.tap('#tab-guns');
  await phone.tap('[data-f=s_0]');
  await phone.tap('[data-f=g_1]');
  await phone.tap('#tab-play');
  await check(1, 'desert', true);
  console.log('Host lobby rig and Ready control survived peer equip and primary swap');
  const start = async () => {
    await host.click('#lobbyReady');
    await phone.tap('#lobbyReady');
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing';
    }));
  };
  await start();
  await check(1, 'desert');
  await phone.evaluate(async () => (await import('/game.js')).switchWeapon(__spud.player, 2));
  await check(2, 'gold');
  await phone.evaluate(async () => (await import('/game.js')).respawn(__spud.player));
  await check(1, 'desert');
  console.log('Remote material and model followed Desert → Gold → Desert on swap and respawn');
  await both(pg => pg.evaluate(() => __spud.enterLobby()));
  await both(pg => wait(pg, () => [...__spud.net.remotes.values()][0].lobby));
  await both(draw);
  await host.click('[data-f=mode]');
  await host.click('[data-f=m_gungame]');
  await both(pg => wait(pg, () => __spud.game === 'gungame'));
  await both(draw);
  await start();
  await check(3, 'desert');
  await phone.evaluate(async () => {
    const g = await import('/game.js');
    g.player.kills = 2;
    g.gunGameStep(g.player);
  });
  await check(0, 'woodland');
  console.log('Remote Gun Game followed AR → SMG with matching finishes');
};
