// node tools/teammatch.cjs --mixed [--double]
const assert = require('node:assert/strict');
module.exports = async ({host,guest,both,wait,reconnect,double,views,releaseRig}) => {
  const start = double ? 8 : 0;
  const shot = async name => {
    if (process.env.CAPTURE_DIR) await host.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png',timeout:60000});
  };
  const stats = () => host.evaluate(() => [qa.player.kills,...__spud.prog.wk.slice(0,2),__spud.prog.wh[1]]);
  const kill = async (weapon,head,count) => {
    await guest.evaluate(() => {
      if (!qa.player.alive) qa.game.respawn(qa.player);
      // Controlled last hit on a low-health target in the same firing lane.
      qa.player.pos.set(5,0,-17);
      qa.player.hp = 10;
      qa.player.protectUntil = qa.player.armor = 0;
      qa.send();
    });
    await wait(host,()=>qa.other().alive);
    await host.evaluate(([w,h]) => {
      qa.player.pos.set(3,0,-11.2);
      qa.game.switchWeapon(qa.player,w);
      qa.sync.netEvent('h',qa.other().peer,13,h,w);
    },[weapon,head]);
    await wait(host,n=>qa.player.kills===n,count);
  };
  assert.deepEqual(await stats(),[0,9,start,0]);
  await kill(1,1,1);
  await reconnect(host,guest);
  await kill(1,0,2);
  assert.deepEqual(await stats(),[2,9,start+2,1]);
  await host.evaluate(()=>{qa.game.setState('paused');qa.draw();});
  await shot('pause');
  const pause = await host.textContent('#pauseGoal');
  await host.evaluate(()=>qa.game.setState('playing'));
  await kill(0,0,3);
  assert.deepEqual(await stats(),[3,10,start+2,1]);
  await both(pg=>pg.evaluate(()=>qa.game.endGame(qa.net.myPeer==='driver01'?qa.player:qa.other())));
  await host.setViewportSize({width:1024,height:720});
  await shot('results');
  console.log(pause,await host.textContent('#mastery'));
  assert.match(pause,/Shotgun · 2 kills this match · Switch to SMG/);
  assert.match(await host.textContent('#mastery'),/SMG · 1 kill this match/);
  const row = host.locator('.weaponContributions li');
  assert.equal(await row.count(),1);
  assert.match(await row.textContent(),/Shotgun.*2 kills · 1 headshot/s);
  assert.match(await row.textContent(),double ? /Desert · 15 kills left/ : /Woodland · 8 kills left/);
  for (const [width,height] of [[320,568],[640,360]]) {
    await host.setViewportSize({width,height});
    await row.evaluate(el=>el.scrollIntoView({block:'nearest'}));
    assert.ok(await row.evaluate(el=>{
      const details=document.querySelector('#overDetails');
      return details.scrollWidth<=details.clientWidth+1 &&
        el.getBoundingClientRect().bottom<=document.querySelector('#againBtn').getBoundingClientRect().top+1;
    }));
    await shot('results-'+width);
  }
  await host.setViewportSize({width:320,height:568});
  for (const gun of double ? ['Shotgun','SMG'] : ['SMG']) {
    const button = host.getByRole('button',{name:'Equip Woodland on '+gun});
    if (double) {
      assert.ok((await button.boundingBox()).height >= 44);
      await button.tap();
    } else await button.click();
    assert.equal(await host.getByRole('button',{name:'Equipped Woodland on '+gun}).isDisabled(),true);
  }
  await shot('equipped');
  const round = await host.evaluate(()=>qa.net.m);
  await both(pg=>pg.evaluate(()=>{qa.game.playAgain();window.timer=setInterval(()=>qa.sync.netSend(false),80);}));
  await both(pg=>wait(pg,m=>qa.net.m===m && qa.other()?.m===m,round+1));
  await both(pg=>pg.evaluate(()=>clearInterval(window.timer)));
  assert.deepEqual(await stats(),[0,10,start+2,1]);
  assert.equal(await host.evaluate(()=>__spud.prog.camo[0]),'woodland');
  if (double) assert.equal(await host.evaluate(()=>__spud.prog.camo[1]),'woodland');
  if (views) await require('./earnedviews.cjs')({host,guest,both,wait,reconnect,double,releaseRig,shot});
  else {
    await host.evaluate(()=>qa.game.endGame(qa.player));
    assert.equal(await row.count(),0);
  }
  console.log('Reconnect, mixed credit, pause, results, equip and rematch passed');
};
