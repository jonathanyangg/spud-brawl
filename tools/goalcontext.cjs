// node tools/masterymatch.cjs --context [--touch]
const assert = require('node:assert/strict');
const { once } = require('node:events');
const WebSocket = require('ws');

module.exports = async page => {
  const pin = {wi:0, camo:'gold'};
  const note = page.locator('#ui .pausedGoal');
  const card = page.locator('#ui .playGoal');
  const render = game => page.evaluate(async game => {
    __spud.settings.game = game;
    (await import('/front.js')).go('play');
  }, game);
  const check = async (reason, name, shot) => {
    const message = reason ? 'SMG · Gold paused ' + reason : '';
    assert.equal(await note.count(), Number(!!message));
    if (message) assert.equal(await note.textContent(), message);
    if (name) assert.ok((await card.textContent()).includes(name), name);
    else assert.equal(await card.count(), 0);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-track-guest'))), pin);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => {
      const action = document.querySelector('#lobbyReady, #playBtn');
      const r = action.getBoundingClientRect();
      return document.elementFromPoint(r.x+12,r.y+12)?.closest('button') === action &&
        [...document.querySelectorAll('#ui .pausedGoal,#ui .playGoal')].every(el => {
          const box = el.getBoundingClientRect();
          return el.scrollWidth <= el.clientWidth+1 && box.top >= r.bottom &&
            box.bottom <= el.parentElement.getBoundingClientRect().bottom+1;
        });
    }), 'notice, goal and action visible in ' + shot);
    if (process.env.CAPTURE_DIR) await page.screenshot({animations:'disabled',path:process.env.CAPTURE_DIR+'/'+shot+'.png'});
  };
  await page.evaluate(pin => localStorage.setItem('spudbrawl-track-guest', JSON.stringify(pin)),pin);
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  if (touch) await page.setViewportSize({width:320,height:568});
  await render('snipe');
  await check('Sniper only','Sniper','sniper');
  if (touch) await page.tap('#playBtn');
  else await page.click('#playBtn');
  await page.evaluate(async () => (await import('/game.js')).setState('paused'));
  await page.locator('#loading').waitFor({state:'hidden'});
  if (touch) await page.setViewportSize({width:568,height:320});
  assert.match(await page.textContent('#pauseGoal'), /Gold paused.*Sniper only.*Sniper.*Woodland/s);
  assert.ok(await page.evaluate(() => {
    const r = document.querySelector('#resumeBtn').getBoundingClientRect();
    const goal = document.querySelector('#pauseGoal').getBoundingClientRect();
    return goal.bottom <= innerHeight && goal.right <= innerWidth &&
      document.elementFromPoint(r.x+12,r.y+12)?.closest('button')?.id === 'resumeBtn';
  }), 'pause goal fits alongside Resume');
  if (process.env.CAPTURE_DIR) await page.screenshot({animations:'disabled',path:process.env.CAPTURE_DIR+'/pause.png'});
  await page.evaluate(async () => (await import('/game.js')).toMenu());
  if (touch) await page.setViewportSize({width:320,height:568});
  await render('aim');
  await check('Practice gives no camo progress',null,'practice');
  await page.evaluate(() => { __spud.prog.loadout = [1,2,3]; });
  await render('ffa');
  await check('Add SMG to your loadout','Shotgun','loadout');
  await page.evaluate(() => { __spud.prog.loadout = [1,2,0]; });
  await render('ffa');
  await check('', 'Tracking · SMG','restored');
  const leader = new WebSocket('ws://localhost:28776/ws?room=goals&id=leader01&key=test-leader-local-12345&game=ffa&pub=0');
  try {
    await once(leader,'open');
    await page.evaluate(async () => (await import('/menu.js')).joinCode('goals'));
    await page.waitForFunction(() => __spud.net.status === 'ready', null, {polling:100});
    for (const [game,reason,name] of [['snipe','Sniper only','Sniper'],['ffa','','Tracking · SMG']]) {
      leader.send(JSON.stringify({t:'set',game}));
      await page.waitForFunction(async game => (await import('/game.js')).game === game, game, {polling:100});
      await page.evaluate(() => __spud.renderLobbyUI());
      assert.ok(await page.locator('#lobbyReady').isVisible());
      await check(reason,name,'room-'+game);
    }
  } finally { leader.close(); }
  console.log('Mode, practice, loadout, room leader change and automatic return passed');
};
