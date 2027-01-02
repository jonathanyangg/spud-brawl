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
  assert.equal(await guest.textContent('.col .waveTarget b'),'Reach wave 2');
  await guest.tap('#lobbyReady');
  await host.evaluate(()=>qa.sync.netSend(true));
  await wait(guest,()=>__spud.state==='playing' && __spud.Z.wave===12);
  await wait(host,()=>qa.peer().alive);
  if (rest) {
    await host.evaluate(()=>{__spud.Z.breakUntil=qa.game.now+.01;qa.advance(3);qa.sync.netSend(true);});
    await wait(guest,()=>__spud.Z.wave===13);
  }
  assert.equal(await guest.locator('#toast .waveCue').count(),0);
  await guest.evaluate(()=>qa.game.setState('paused'));
  assert.equal(await guest.textContent('#pauseWave span'),'Partial run');
  await guest.evaluate(()=>qa.game.setState('playing'));
  await guest.evaluate(()=>__spud.kill(qa.player,qa.player));
  await wait(host,()=>qa.peer().dead);
  await host.evaluate(()=>{__spud.kill(qa.player,qa.player);qa.advance(45);qa.sync.netSend(true);});
  await both(pg=>wait(pg,()=>__spud.state==='over'));
  await guest.evaluate(async()=>{await document.fonts.ready;__spud.step(1);});
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/'+(rest?'break':'late')+'.png',timeout:60000});
  console.log('Guest XP',await guest.evaluate(()=>__spud.prog.xp));
  assert.equal(await guest.evaluate(()=>__spud.prog.xp),260);
  assert.equal(await guest.textContent('#resultLabel'),'Joined on wave '+(rest?13:12));
  assert.equal(await guest.textContent('#waveRecord span'),'Partial run');
  assert.equal(await guest.evaluate(()=>localStorage.getItem('spudbrawl-wave-guest')),null);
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
  assert.equal(await guest.textContent('#waveRecord span'),'New best · Wave 1');
  assert.equal(await guest.textContent('#waveRecord b'),'Reach wave 2');
  await guest.click('#lobbyBtn');
  await guest.evaluate(()=>{__spud.renderLobbyUI();__spud.step(1);});
  assert.equal(await guest.textContent('.col .waveTarget span'),'Device best · Wave 1');
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/lobby.png',timeout:60000});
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
  assert.equal(await guest.locator('#waveRecord').isHidden(),true);
  assert.equal(await guest.locator('#wavePay').isHidden(),true);
  assert.equal(await guest.locator('.runRank').evaluate(e=>e.parentElement.colSpan),2);
  assert.equal(await guest.textContent('#resultLabel'),'Match over');
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/aim.png',timeout:60000});
  console.log('Aim trainer resets wave rewards and uses both columns');
  await guest.goto(new URL(guest.url()).origin,{timeout:120000});
  await guest.evaluate(async()=>{
    (await import('/game.js')).toMenu();
    const {openFront}=await import('/front.js');
    Object.assign(__spud.settings,{mode:'bots',game:'zombies'});
    openFront('play');
    await document.fonts.ready;
    __spud.step(1);
  });
  assert.equal(await guest.textContent('.col .waveTarget span'),'Device best · Wave 1');
  if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/return.png',timeout:60000});
  console.log('Guest record restored after reload');
  // Advance a solo run through real wave transitions, clearing enemies
  // without granting kill XP. The guest record must improve, then hold.
  for (const waves of [4,2]) {
    await guest.evaluate(async count=>{
      const g=await import('/game.js'), z=await import('/modes/zombies.js');
      g.toMenu();
      Object.assign(__spud.settings,{mode:'bots',game:'zombies'});
      __spud.startGame();
      let clock=Math.max(window.soloClock || 0,performance.now()+500);
      const advance=n=>{for (let i=0;i<n;i++) g.tick(clock+=50,false);};
      const cues=[];
      for(let i=1;i<=count;i++){
        z.Z.breakUntil=g.now+.01;
        advance(2);
        if(z.Z.wave!==i) throw Error('Expected wave '+i);
        if(document.querySelector('#toast .waveCue')) cues.push(i);
        if(i===count) break;
        for(const enemy of [...z.Z.list]) z.zombieDied(enemy,null);
        z.Z.toSpawn=0;
      }
      if(cues.join()!==(count===4?'2':'')) throw Error('Unexpected solo cues '+cues);
      __spud.kill(g.player,g.player);
      advance(46); window.soloClock=clock;
    },waves);
    await wait(guest,()=>__spud.state==='over' && getComputedStyle(document.querySelector('#loading')).visibility==='hidden');
    assert.equal(await guest.textContent('#waveRecord span'),waves===4?'New best · Wave 4':'Device best · Wave 4');
    assert.equal(await guest.textContent('#waveRecord b'),'Reach wave 5');
    if (process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/solo'+waves+'.png',timeout:60000});
  }
  console.log('Solo improvement and shorter follow-up passed');
};
