// node tools/wavematch.cjs --rewards [--break]
const assert = require('node:assert/strict');
module.exports = async ({connect,wait,both})=>{
  const rest=process.argv.includes('--break');
  const host=await connect(0);
  await host.evaluate(()=>__spud.renderLobbyUI());
  await host.click('#lobbyReady');
  await wait(host,()=>{
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    return __spud.state==='playing';
  });
  await host.evaluate(rest=>{
    const z=__spud.Z;
    z.wave=rest?12:11;
    z.breakUntil=qa.game.now+(rest?5:.01);
    qa.advance(4);
    qa.sync.netSend(true);
  },rest);
  const guest=await connect(1);
  await wait(guest,()=>__spud.Z.wave===12);
  await guest.evaluate(()=>__spud.renderLobbyUI());
  await guest.tap('#lobbyReady');
  await host.evaluate(()=>qa.sync.netSend(true));
  await wait(guest,()=>__spud.state==='playing' && __spud.Z.wave===12);
  await wait(host,()=>qa.peer().alive);
  if (rest) {
    await host.evaluate(()=>{__spud.Z.breakUntil=qa.game.now+.01;qa.advance(3);qa.sync.netSend(true);});
    await wait(guest,()=>__spud.Z.wave===13);
  }
  await guest.evaluate(()=>__spud.kill(qa.player,qa.player));
  await wait(host,()=>qa.peer().dead);
  await host.evaluate(()=>{__spud.kill(qa.player,qa.player);qa.advance(45);qa.sync.netSend(true);});
  await both(pg=>wait(pg,()=>__spud.state==='over'));
  await guest.evaluate(async()=>{await document.fonts.ready;__spud.step(1);});
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/'+(rest?'break':'late')+'.png',timeout:60000});
  console.log('Guest XP',await guest.evaluate(()=>__spud.prog.xp));
  assert.equal(await guest.evaluate(()=>__spud.prog.xp),260);
  assert.equal(await guest.textContent('#resultLabel'),'Joined on wave '+(rest?13:12));
  assert.equal(await guest.textContent('#waveBonus'),'1 wave +60 XP');
  assert.equal(await guest.textContent('.runRank span'),'Play every wave to rank');
  assert.equal(await guest.locator('.runRank').evaluate(e=>e.parentElement.colSpan),5);
  assert.deepEqual(await guest.evaluate(()=>[window.starts,window.posts]),[1,[]]);
  assert.ok(await guest.evaluate(()=>document.querySelector('#overDetails').scrollWidth<=document.querySelector('#overDetails').clientWidth+1));
  await both(pg=>pg.click('#againBtn'));
  await both(pg=>wait(pg,()=>{
    if (__spud.state==='over') qa.advance(1);
    return __spud.state==='playing' && qa.peer().alive;
  }));
  await host.evaluate(()=>{qa.advance(75);qa.sync.netSend(true);});
  await wait(guest,()=>__spud.Z.wave===1);
  await guest.evaluate(()=>__spud.kill(qa.player,qa.player));
  await wait(host,()=>qa.peer().dead);
  await host.evaluate(()=>{__spud.kill(qa.player,qa.player);qa.advance(45);qa.sync.netSend(true);});
  await both(pg=>wait(pg,()=>__spud.state==='over'));
  assert.deepEqual(await guest.evaluate(()=>[__spud.prog.xp,__spud.prog.matches,window.starts,window.posts]),
    [520,2,2,[['zombies',1,0,2]]]);
  assert.equal(await guest.textContent('.runRank span'),'New best, #1');
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/rematch.png',timeout:60000});
  console.log('Partial run excluded, fresh rematch ranked once');
  // Aim shares the leaderboard row and result card with Zombies.
  await guest.evaluate(()=>{
    qa.game.toMenu();
    Object.assign(__spud.settings,{game:'aim',mode:'bots'});
    __spud.startGame();
    qa.game.AIM.end=-1;
    qa.advance(2);
  });
  await wait(guest,()=>__spud.state==='over');
  await wait(guest,()=>getComputedStyle(document.querySelector('#loading')).visibility==='hidden');
  assert.equal(await guest.locator('#wavePay').isHidden(),true);
  assert.equal(await guest.locator('.runRank').evaluate(e=>e.parentElement.colSpan),2);
  assert.equal(await guest.textContent('#resultLabel'),'Match over');
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/aim.png',timeout:60000});
  console.log('Aim trainer resets wave rewards and uses both columns');
};
