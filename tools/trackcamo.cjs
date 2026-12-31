// node tools/masterymatch.cjs --track [--touch]
const assert = require('node:assert/strict');
module.exports = async (page,touch,release) => {
  const press = s => touch ? page.tap(s,{timeout:90000}) : page.click(s,{timeout:90000});
  const capture = async name => {
    await page.evaluate(async () => {await document.fonts.ready; __spud.step(1);});
    if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'-'+page.viewportSize().width+'.png'});
  };
  const smith = async () => {
    await press('#tab-guns');
    await press('[data-f=smith]');
    await press('#tab-c1');
  };
  const menu = mode => page.evaluate(async mode => {
    const g = await import('/game.js');
    if (g.state !== 'menu') g.toMenu();
    g.settings.game = mode;
    (await import('/front.js')).go('play');
  },mode);
  await smith();
  await press('[data-f=c_desert]');
  await press('[data-f=c_gold]');
  const gold = page.locator('[data-f=c_gold]');
  assert.equal(await gold.getAttribute('aria-pressed'),'true');
  assert.equal(await page.getAttribute('[data-f=c_desert]','aria-pressed'),'false');
  assert.equal(await page.evaluate(()=>__spud.prog.camo[0]),'factory');
  await capture('smith');
  if (release) {
    await menu('ffa');
    release();
    await page.waitForFunction(()=>__spud.prog.xp===80000,null,{polling:100});
    assert.doesNotMatch(await page.textContent('#ui .playGoal'),/Tracking/);
    await smith();
    await press('[data-f=c_crimson]');
    await menu('ffa');
    assert.match(await page.textContent('#ui .playGoal'),/Tracking.*Crimson/s);
    await page.evaluate(()=>document.querySelector('#acctOutBtn').click());
    await menu('ffa');
    assert.match(await page.textContent('#ui .playGoal'),/Tracking.*Gold/s);
    console.log('Guest and mock account tracked different targets');
  }
  await page.reload({timeout:120000});
  const goal = page.locator('#ui .playGoal');
  assert.match(await goal.textContent(),/Tracking · SMG.*Gold.*0\/250 kills.*0\/50 headshots/s);
  await capture('play');
  await menu('snipe');
  assert.match(await goal.textContent(),/Sniper/);
  await menu('aim');
  assert.equal(await goal.count(),0);
  await menu('br');
  assert.match(await goal.textContent(),/Tracking · SMG.*Loot/s);
  await menu('ffa');
  await press('#playBtn');
  await page.evaluate(async () => {
    const g = await import('/game.js');
    const bot = g.ents.find(e=>e.ai);
    for (const name of ['SMG','Shotgun','Shotgun']) {
      if (!bot.alive) g.respawn(bot);
      bot.protectUntil = 0;
      g.damage(bot,500,g.player,name,name==='SMG');
    }
    g.switchWeapon(g.player,1);
    g.setState('paused');
  });
  assert.match(await page.textContent('#pauseGoal'),/Tracking · SMG.*1\/250 kills.*1\/50 headshots/s);
  await page.evaluate(async () => {
    const g = await import('/game.js');
    g.setState('playing');
    g.endGame(g.ents.find(e=>e.ai));
  });
  assert.match(await page.textContent('#mastery'),/Tracking.*Gold.*SMG · 1 kill this match.*249 kills left/s);
  await menu('ffa');
  await smith();
  await press('[data-f=c_gold]');
  assert.equal(await gold.getAttribute('aria-pressed'),'false');
  await menu('ffa');
  assert.match(await goal.textContent(),/Woodland/);
  console.log('Track, replace, reload, mode filtering, swap, mixed match and untrack passed');
};
