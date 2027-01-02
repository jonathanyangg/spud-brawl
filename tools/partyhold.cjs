// node tools/teammatch.cjs --invite --party
// Freeze the reconnect timer, not the relay. Advance the actual room clock.
const assert = require('node:assert/strict');
module.exports = async ({host,phone,wait,both,draw}) => {
  const capture = async (pg,name) => {
    if (process.env.CAPTURE_DIR) await pg.screenshot({path: process.env.CAPTURE_DIR+'/'+name+'.png',timeout:60000});
  };
  const tick = pg => pg.evaluate(async()=>{
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    else if (__spud.state==='over') (await import('/menu.js')).updateReadyOut();
  });
  const disconnect = async (pg,other) => {
    await pg.evaluate(()=>{
      const timer=window.setTimeout;
      window.setTimeout=(fn,...args)=>{
        if (fn.name!=='connect') return timer(fn,...args);
        window.setTimeout=timer;
        window.restoreRelay=fn;
        return 0;
      };
      dropRelay();
    });
    await wait(pg,()=>!!window.restoreRelay);
    await wait(other,()=>!__spud.net.remotes.size && __spud.net.host===__spud.net.myPeer);
    await both(tick);
  };
  const resume = async pg=>{
    await pg.evaluate(()=>{window.restoreRelay();delete window.restoreRelay;});
    await both(p=>wait(p,()=>__spud.net.status==='ready' && [...__spud.net.remotes.values()][0]?.ready));
  };
  const hold = async (pg,state)=>{
    if(state==='lobby') await draw(pg);
    assert.ok(await pg.isVisible(state==='lobby'?'#lobbySolo':'#overSolo'));
    await capture(pg,state+'-waiting');
    await pg.waitForTimeout(3600);
    await tick(pg);
    const status=await pg.evaluate(()=>[__spud.state,__spud.net.ready,__spud.net.goAt]);
    console.log(state,'after the original countdown',status);
    assert.deepEqual(status,[state,true,0]);
  };
  const start = async ()=>{
    await both(pg=>pg.evaluate(async()=>{window.tickOver=(await import('/menu.js')).updateReadyOut;}));
    await both(pg=>wait(pg,()=>{
      if (__spud.state==='lobby') __spud.renderLobbyUI();
      if (__spud.state==='over') window.tickOver();
      return __spud.state==='playing';
    }));
    const rounds=await both(pg=>pg.evaluate(()=>__spud.net.m));
    assert.equal(rounds[0],rounds[1]);
    return rounds[0];
  };
  await host.click('#lobbyReady');
  await phone.tap('#lobbyReady');
  await both(pg=>wait(pg,()=>[...__spud.net.remotes.values()][0]?.ready));
  await both(tick);
  await disconnect(host,phone);
  await hold(phone,'lobby');
  await resume(host);
  // The previous button can still be on screen until the next frame.
  await phone.evaluate(async()=>{ (await import('/menu.js')).confirmSolo(); });
  assert.equal(await phone.evaluate(()=>__spud.net.goAt),0);
  await both(tick);
  assert.equal(await phone.isVisible('#lobbySolo'),false);
  await disconnect(host,phone);
  await phone.tap('#lobbySolo');
  assert.ok(await phone.evaluate(()=>__spud.net.goAt>performance.now()));
  await phone.tap('#lobbyReady');
  assert.deepEqual(await phone.evaluate(()=>[__spud.net.ready,__spud.net.goAt]),[false,0]);
  await phone.tap('#lobbyReady');
  await resume(host);
  const round=await start();
  assert.ok(round>1);
  await both(pg=>wait(pg,()=>[...__spud.net.remotes.values()][0]?.m===__spud.net.m));
  const finish = async ()=>{
    await both(pg=>pg.evaluate(async()=>{
      const g=await import('/game.js');
      g.endGame(g.player);
      (await import('/netsync.js')).netSend(true);
    }));
    await host.click('#againBtn');
    await phone.tap('#againBtn');
    await both(pg=>wait(pg,()=>[...__spud.net.remotes.values()][0]?.ready));
    await both(tick);
    await disconnect(host,phone);
    await hold(phone,'over');
  };
  await finish();
  await resume(host);
  assert.equal(await start(),round+1);
  await finish();
  await phone.tap('#overSolo');
  assert.ok(await phone.evaluate(()=>__spud.net.goAt>performance.now()));
  await capture(phone,'solo');
  await wait(phone,()=>{
    if (__spud.state==='over') window.tickOver();
    return __spud.state==='playing';
  });
  assert.equal(await phone.evaluate(()=>__spud.net.m),round+2);
  console.log('Long disconnects, host handoff and shared rematch passed');
};
