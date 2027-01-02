const assert = require('node:assert/strict');
module.exports = async ({host,phone,draw,wait}) => {
  const shot = async name => {
    await draw(host);
    if (process.env.CAPTURE_DIR) await host.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png',timeout:60000});
  };
  const start = async () => {
    await host.tap('#lobbyReady');
    await wait(host,()=>{
      if (__spud.state==='lobby') __spud.renderLobbyUI();
      return __spud.state==='playing';
    });
    await draw(host);
    return host.evaluate(()=>__spud.ents.filter(e=>e.ai).length);
  };
  await shot('empty');
  const action = () => host.textContent('#lobbyReady .n');
  assert.equal(await action(),'Practice alone');
  assert.match(await host.textContent('#lobbyMsg'),/No opponents/);
  await host.tap('#lobbyReady');
  assert.equal(await action(),'Cancel ready');
  assert.equal(await host.isVisible('#lobbyAddBots'),false);
  await host.tap('#lobbyReady');
  assert.equal(await action(),'Practice alone');
  await phone.goto(host.url(),{timeout:120000});
  for (const pg of [host,phone]) {
    await wait(pg,()=>__spud.net.remotes.size===1);
    await draw(pg);
    assert.equal(await pg.isVisible('#lobbyAddBots'),false);
    assert.equal(await pg.textContent('#lobbyReady .n'),'Ready up');
  }
  await phone.tap('#lobbyLeave');
  await wait(host,()=>!__spud.net.remotes.size);
  await draw(host);
  assert.equal(await start(),0);
  assert.match(await host.textContent('#netStatus'),/practice alone/);
  await host.evaluate(async()=>{const g=await import('/game.js');g.endGame(g.player);});
  assert.match(await host.textContent('#overReady'),/No opponents/);
  await host.tap('#lobbyBtn');
  await draw(host);
  await host.tap('#lobbyAddBots');
  await wait(host,()=>__spud.net.cfg.bots===3);
  await shot('bots');
  assert.equal(await action(),'Ready up');
  assert.match(await host.textContent('#lobbyMsg'),/3 bots/);
  assert.deepEqual(await host.evaluate(()=>[__spud.settings.bots,JSON.parse(localStorage.spudbrawl).bots,__spud.net.ready]),[0,0,false]);
  assert.equal(await start(),3);
  await shot('match');
  assert.equal(await host.isVisible('#touch'),true);
  assert.match(await host.textContent('#netStatus'),/3 bots/);
  assert.ok(await host.evaluate(()=>__spud.ents.some(e=>e.ai && e.name===document.querySelector('#sLeadL').textContent)));
  console.log('Private practice, cancellation, saved preferences and 3 bot spawn passed');
};
