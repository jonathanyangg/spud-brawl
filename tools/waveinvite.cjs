// node tools/wavematch.cjs --invite
const assert = require('node:assert/strict');
module.exports = async ({connect,wait,both})=>{
  const send = pg=>pg.evaluate(()=>qa.sync.netSend(true));
  const shot = async (pg,name)=>{
    await pg.evaluate(async()=>{
      await document.fonts.ready;
      if (__spud.state==='lobby') __spud.renderLobbyUI();
      __spud.step(1);
    });
    if (process.env.CAPTURE_DIR) await pg.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png',timeout:60000});
  };
  const owner=await connect(0);
  await owner.evaluate(()=>__spud.renderLobbyUI());
  await owner.click('#lobbyReady');
  await wait(owner,()=>{
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    return __spud.state==='playing';
  });
  await owner.evaluate(()=>{
    const z=__spud.Z;
    z.wave=1; z.breakUntil=qa.game.now+.01;
    qa.advance(6); qa.sync.netSend(true);
  });
  const guest=await connect(1);
  await wait(guest,()=>qa.net.remotes.size===1 && !qa.net.catchup);
  await shot(guest,'live');
  console.log(await guest.evaluate(()=>[__spud.Z.wave,__spud.Z.left,qa.net.m,document.querySelector('#lobbyMsg').innerText]));
  assert.equal(await guest.textContent('#lobbyReady .n'),'Join wave');
  assert.match(await guest.textContent('#lobbyMsg'),/Wave 2 · 10 zombies left/);
  await guest.tap('#lobbyReady');
  await send(owner);
  await wait(guest,()=>__spud.state==='playing' && __spud.Z.wave===2);
  await wait(owner,()=>qa.peer().alive);
  const wave = pg=>pg.evaluate(()=>[qa.net.m,__spud.Z.wave,qa.game.zLeft(),__spud.Z.list.map(z=>z.zid)]);
  assert.deepEqual(await wave(guest),await wave(owner));
  await guest.evaluate(()=>{window.pulse=setInterval(()=>qa.sync.netSend(true),150);});
  await wait(guest,()=>qa.net.wave?.id===qa.net.myPeer);
  await guest.evaluate(()=>{qa.advance(3);qa.sync.netSend(true);});
  const late=await connect(2);
  await wait(late,()=>qa.net.remotes.size===2 && !qa.net.catchup && qa.net.wave?.id==='wavesquad2');
  await shot(late,'handoff');
  assert.equal(await late.textContent('#lobbyReady .n'),'Join wave');
  await late.tap('#lobbyReady');
  await wait(late,()=>__spud.state==='playing' && __spud.Z.wave===2);
  assert.deepEqual(await wave(late),await wave(guest));
  console.log('Joined substituted runner without owner frames');
  // Stop the substitute's heartbeat after the last living player falls.
  // The next guest taps while the previous live frame is still displayed.
  const arrival=await connect(3);
  await wait(arrival,()=>qa.net.remotes.size===3 && qa.net.wave?.id==='wavesquad2');
  await shot(arrival,'last');
  await guest.evaluate(()=>clearInterval(window.pulse));
  for (const pg of [owner,late]) await pg.evaluate(()=>__spud.kill(qa.player,qa.player));
  await wait(guest,()=>['wavesquad1','wavesquad3'].every(id=>qa.net.remotes.get(id).dead));
  await guest.evaluate(()=>__spud.kill(qa.player,qa.player));
  await arrival.tap('#lobbyReady');
  await guest.evaluate(()=>{qa.advance(1);qa.sync.netSend(true);});
  await wait(arrival,()=>qa.net.remotes.get('wavesquad2').inviteWave?.over);
  await guest.evaluate(()=>{qa.advance(45);qa.sync.netSend(true);});
  for (const pg of [owner,guest,late]) await wait(pg,()=>__spud.state==='over');
  await shot(arrival,'finished');
  assert.deepEqual(await arrival.evaluate(()=>[__spud.state,qa.net.ready,__spud.prog.matches,__spud.prog.xp]),['lobby',true,0,0]);
  for (const pg of [owner,guest,late]) {
    await pg.evaluate(async()=>{window.tickOver=(await import('/menu.js')).updateReadyOut;});
    await pg.click('#againBtn');
  }
  await both(pg=>wait(pg,()=>{
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    if (__spud.state==='over') window.tickOver();
    return __spud.state==='playing';
  }));
  await owner.evaluate(()=>{qa.advance(75);qa.sync.netSend(true);});
  await both(pg=>wait(pg,()=>__spud.Z.wave===1));
  const newRound=await both(pg=>pg.evaluate(()=>[qa.net.m,qa.game.zLeft(),__spud.prog.matches]));
  assert.deepEqual(newRound,[[3,18,1],[3,18,1],[3,18,1],[3,18,0]]);
  console.log('Late overrun skipped, no match XP, four-player rematch passed');
};
