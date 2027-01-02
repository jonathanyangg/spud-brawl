// node tools/teammatch.cjs --invite --late-room
const assert = require('node:assert/strict');
module.exports = async ({host,phone,draw,wait,shot,both}) => {
  const send = pg => pg.evaluate(async()=> (await import('/netsync.js')).netSend(true));
  await draw(host);
  if (!process.argv.includes('--practice')) {
    await host.tap('#lobbyAddBots');
    await wait(host,()=>__spud.net.cfg.bots===3);
    await draw(host);
  }
  await host.tap('#lobbyReady');
  await wait(host,()=>{
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    return __spud.state==='playing';
  });
  await draw(host);
  const round=await host.evaluate(()=>{window.copied=null;return __spud.net.m;});
  await host.tap('[aria-label="Pause"]');
  await wait(host,()=>__spud.state==='paused');
  await draw(host); // Refresh touch visibility before capturing the paused frame.
  assert.ok(await host.isHidden('#touch'));
  if (process.env.CAPTURE_DIR) await host.screenshot({path:process.env.CAPTURE_DIR+'/pause.png',timeout:60000});
  await host.tap('#pInviteBtn');
  await wait(host,()=>!!window.copied);
  const link=await host.evaluate(()=>window.copied);
  assert.equal(link,host.url());
  await host.evaluate(()=>{if (__spud.net.cfg.bots) __spud.player.kills=19;});
  await send(host);
  await phone.goto(link,{timeout:120000});
  await both(pg=>wait(pg,()=>__spud.net.remotes.size===1));
  await draw(phone);
  await shot('join');
  const bots=process.argv.includes('--practice') ? 0 : 3;
  const kills=bots ? 19 : 0;
  assert.equal(await phone.textContent('#lobbyReady .n'),'Join match');
  assert.ok((await phone.textContent('#lobbyMsg')).includes('Top score '+kills+' of 20'));
  await phone.tap('#lobbyReady');
  if (!process.argv.includes('--finish-race')) {
    await send(host);
    await wait(phone,()=>__spud.state==='playing');
    await draw(phone);
    assert.deepEqual(await phone.evaluate(()=>[__spud.net.m,__spud.net.bots.size,[...__spud.net.remotes.values()][0].kills]),[round,bots,kills]);
    assert.deepEqual(await host.evaluate(()=>[__spud.net.m,__spud.player.kills]),[round,kills]);
    await phone.evaluate(()=>window.dropRelay());
    await wait(phone,()=>window.joins===2 && __spud.net.remotes.size===1);
    assert.deepEqual(await phone.evaluate(()=>[__spud.state,__spud.net.m,__spud.net.bots.size]),['playing',round,bots]);
    // Reload as a fresh guest before the leader's winning snapshot.
    await phone.reload({timeout:120000});
    await wait(phone,()=>__spud.net.remotes.size===1);
    await draw(phone);
    await phone.tap('#lobbyReady');
  }
  await host.evaluate(()=>{__spud.player.kills=20;});
  await send(host);
  await wait(phone,()=>[...__spud.net.remotes.values()][0]?.kills===20);
  await host.evaluate(async()=>{const g=await import('/game.js');g.endGame(g.player);});
  await send(host);
  await wait(phone,()=>[...__spud.net.remotes.values()][0]?.over);
  await draw(phone);
  assert.deepEqual(await phone.evaluate(()=>[__spud.state,__spud.prog.matches,__spud.net.ready]),['lobby',0,true]);
  await phone.tap('#lobbyReady');
  await shot('finished');
  assert.match(await phone.textContent('#lobbyMsg'),/Match over/);
  await phone.tap('#lobbyReady');
  await wait(host,()=>[...__spud.net.remotes.values()][0]?.ready);
  await host.tap('#againBtn');
  await host.evaluate(async()=>{window.tickOver=(await import('/menu.js')).updateReadyOut;});
  await both(pg=>wait(pg,()=>{
    if (__spud.state==='over') window.tickOver();
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    return __spud.state==='playing';
  }));
  assert.deepEqual(await both(pg=>pg.evaluate(()=>[__spud.net.m,__spud.player.kills])),[[round+1,0],[round+1,0]]);
  console.log('Late invite, finish boundary and rematch passed',bots,'bots');
};
