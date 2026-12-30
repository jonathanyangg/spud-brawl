// Run with node tools/masterymatch.cjs --modes. Real mode transitions with
// controlled damage and spawn times, no live accounts or render loop.
const assert = require('node:assert/strict');

module.exports = async function checkModes(page) {
  const P = await import('../public/progress.js');
  for (const mode of ['zombies', 'gungame', 'tdm', 'aim']) {
    const seed = P.newProgress();
    const wi = mode === 'gungame' ? 3 : 0;
    if (mode === 'zombies') { seed.xp = 100; seed.wk[0] = 6; }
    else { seed.xp = 40000; seed.wk[wi] = 148; seed.wh[wi] = 24; }
    const result = await page.evaluate(async ({ mode, seed }) => {
      const g = await import('/game.js');
      const { updateZombies } = await import('/modes/zombies.js');
      const { updateAim } = await import('/modes/aim.js');
      const { settings, prog, player, Z, AIM, ents } = __spud;
      Object.assign(prog, seed);
      Object.assign(settings, { game: mode, mode: 'bots', ts: 2 });
      g.startGame();
      if (__spud.game !== mode) throw Error('Wrong mode');
      const saves = [];
      if (mode === 'aim') {
        Object.assign(AIM, { shots: 15, hits: 12, end: -1 });
        updateAim();
      } else if (mode === 'zombies') {
        Object.assign(Z, { wave: 1, toSpawn: 7 });
        for (let i = 0; i < 4; i++) {
          Z.nextSpawn = -1;
          updateZombies(0);
          g.damage(Z.list[0], 500, player, 'SMG', false);
          saves.push(structuredClone(prog));
        }
        Object.assign(Z, { over: true, overAt: -1 });
        updateZombies(0);
      } else {
        const bot = ents.find(e => e.ai && (mode === 'gungame' || e.team !== player.team));
        for (let i = 0; i < g.scoreLimit(); i++) {
          if (!bot.alive) g.respawn(bot);
          bot.protectUntil = 0;
          const gun = mode === 'gungame' ? player.guns[0].name : i < 2 ? 'SMG' : 'Frag';
          g.damage(bot, 500, player, gun, i === 1);
        }
      }
      return { state: __spud.state, prog, saves, report: document.querySelector('#mastery')?.textContent,
        level: document.querySelector('#overTbl .me td:nth-child(3)')?.textContent };
    }, { mode, seed });
    const { prog, saves, report, level } = result;
    assert.equal(result.state, 'over', mode);
    assert.equal(prog.matches, 1);
    if (mode === 'aim') {
      assert.equal(prog.bestAim, 12);
      assert.equal(report, undefined);
      assert.deepEqual(prog.wk, seed.wk);
      assert.deepEqual(prog.wh, seed.wh);
    } else {
      if (mode === 'zombies') {
        assert.equal(prog.xp, 640);
        assert.equal(prog.wk[0], 10);
        assert.match(report, /Desert/);
        let r = { save: seed };
        for (const snapshot of [...saves, prog]) {
          r = P.capGain(snapshot, r.save, r.at, 1e12, [], r.deferred);
          assert.ok((r.save.wk[0] - 6) * P.XP.kill <= r.save.xp - seed.xp);
        }
        assert.deepEqual(r.save, prog);
      } else {
        assert.equal(prog.wins, 1);
        assert.deepEqual(prog.wk, mode === 'gungame' ? [2,2,2,150,2,1] : [150,0,0,0,0,0]);
        assert.equal(prog.wh[wi], 25);
        assert.match(report, mode === 'gungame' ? /GoldAR · 2 kills/ : /GoldSMG · 2 kills/);
      }
      assert.equal(Number(level), P.level(prog), mode + ' scoreboard level');
      const camo = mode === 'zombies' ? 'Woodland' : 'Crimson';
      await page.getByRole('button', { name: 'Equip ' + camo + ' on ' + (wi ? 'AR' : 'SMG') }).evaluate(b => b.click());
      prog.camo[wi] = camo.toLowerCase();
    }
    await page.reload({ timeout: 120000 });
    const loaded = await page.evaluate(() => __spud.prog);
    for (const key of ['xp','wk','wh','matches','wins','camo','bestAim']) assert.deepEqual(loaded[key], prog[key], mode + ' ' + key);
    console.log(mode, 'match, report and reload passed');
  }
};
