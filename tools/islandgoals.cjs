// Run via node tools/masterymatch.cjs --islandgoals [--touch]
const assert = require('node:assert/strict');

module.exports = async (page, touch) => {
  const press = selector => touch ? page.tap(selector,{timeout:90000}) : page.click(selector,{timeout:90000});
  await page.evaluate(async () => {
    localStorage.setItem('spudbrawl-track-guest',JSON.stringify({wi:0,camo:'woodland'}));
    Object.assign(__spud.settings,{game:'br', map:'island'});
    (await import('/front.js')).go('play');
  });
  assert.match(await page.textContent('#ui .playGoal'),/Tracking · SMG · Loot/);
  await press('#playBtn');
  const inspect = async (action, expected, count = 0) => {
    await page.evaluate(async action => {
      const g = await import('/game.js'), p = g.player;
      if (g.state === 'paused') g.setState('playing');
      if (action === 'sniper' || action === 'pickup') {
        p.drop = null;
        p.pos.set(0,0,0);
        __spud.addItem(action,{kind:'gun', w:action === 'sniper' ? 2 : 0, qty:5, r:0, b:0},0,0,0);
        g.useKey(p);
      }
      const slot = p.guns.findIndex(gun => gun.id === 0);
      if (action === 'equip') g.switchWeapon(p,slot);
      if (action === 'drop') g.dropGun(p,slot);
      if (action === 'switch') g.switchWeapon(p,p.guns.findIndex(gun => gun.id === 2));
      if (action.endsWith('kill')) {
        const bot = g.ents.find(e => e.ai && e.alive);
        bot.drop = null;
        bot.protectUntil = 0;
        g.damage(bot,500,p,p.guns[p.weapon].name,false);
      }
      g.setState('paused');
    },action);
    await page.locator('#loading').waitFor({state:'hidden'});
    const panel = page.locator('#pauseGoal');
    assert.match(await panel.textContent(),expected,action);
    assert.match(await panel.textContent(),new RegExp('Tracking · SMG.*Woodland.*'+count+'/10 kills','s'));
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-track-guest'))),{wi:0,camo:'woodland'});
    assert.ok(await panel.evaluate(el => {
      const b = el.getBoundingClientRect(), r = document.querySelector('#resumeBtn').getBoundingClientRect();
      return (b.left >= r.right || b.top >= r.bottom) && b.right <= innerWidth && b.bottom <= innerHeight && el.scrollWidth <= el.clientWidth+1 &&
        document.elementFromPoint(r.x+10,r.y+10)?.closest('#resumeBtn');
    }),action+' fits alongside Resume');
    if (process.env.CAPTURE_DIR) await page.screenshot({animations:'disabled',path:process.env.CAPTURE_DIR+'/'+action+'.png'});
  };
  if (touch) await page.setViewportSize({width:320,height:568});
  await inspect('start',/Holding Knife · Loot SMG/);
  await inspect('sniper',/Holding Sniper · Loot SMG/);
  await inspect('sniper-kill',/Holding Sniper · Loot SMG/);
  if (touch) await page.setViewportSize({width:480,height:320});
  await inspect('pickup',/Holding Sniper · Switch to SMG/);
  await inspect('equip',/SMG · In hand/);
  await inspect('smg-kill',/SMG · In hand/,1);
  await inspect('switch',/Holding Sniper · Switch to SMG/,1);
  await inspect('drop',/Holding Sniper · Loot SMG/,1);
  assert.deepEqual(await page.evaluate(() => [__spud.prog.wk[0],__spud.prog.wk[2]]),[1,1]);
  await page.evaluate(async () => {
    const g = await import('/game.js');
    g.setState('playing');
    g.endGame(g.ents.find(e => e.ai && e.alive));
  });
  assert.match(await page.textContent('#mastery'),/SMG · 1 kill this match/);
  await press('#againBtn');
  await inspect('rematch',/Holding Knife · Loot SMG/,1);
  await page.evaluate(async () => {
    const g = await import('/game.js');
    g.toMenu();
    Object.assign(g.settings,{game:'gungame',map:'depot'});
    (await import('/front.js')).go('play');
  });
  await press('#playBtn');
  await inspect('ladder',/Holding AR · 2 kills to SMG/,1);
  await inspect('ar-kill',/Holding AR · 1 kill to SMG/,1);
  await inspect('ar2-kill',/2 kills to Shotgun/,1);
  await inspect('stage-kill',/1 kill to Shotgun/,2);
  await inspect('stage2-kill',/Holding Shotgun · Tracked stage passed/,3);
  console.log('Island tracked goal, two weapon credits, pickup, equip, swap, drop, report rematch and Gun Game stages passed');
};
