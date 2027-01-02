// node tools/teammatch.cjs --team-invite [--dom]
const assert = require('node:assert/strict');
module.exports = async ({host,connect,wait,mode})=>{
  const dom=mode==='dom', limit=dom ? 150 : 20;
  const tick=pg=>pg.evaluate(()=>{__spud.renderLobbyUI();qa.draw();});
  const capture=async(pg,name)=>{
    if (process.env.CAPTURE_DIR) await pg.screenshot({path:process.env.CAPTURE_DIR+'/'+mode+'-'+name+'.png',timeout:60000});
  };
  await tick(host);
  await host.click('#lobbyReady');
  await wait(host,()=>{
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    return __spud.state==='playing';
  });
  await host.evaluate(limit=>{
    qa.advance(2);
    if (qa.game.game==='dom') qa.cod.DOM.score=[limit-1,5];
    else qa.player.kills=limit-1;
    qa.send();
  },limit);
  const guest=await connect('driver02');
  await guest.setViewportSize({width:320,height:568});
  await wait(guest,()=>qa.net.remotes.size===1 && !qa.net.catchup);
  await tick(guest);
  await capture(guest,'join');
  console.log(await guest.evaluate(()=>[__spud.state,qa.net.tscore,qa.player.team,qa.net.bots.size,document.querySelector('#lobbyMsg').innerText]));
  assert.equal(await guest.textContent('#lobbyReady .n'),'Join match');
  assert.match(await guest.textContent('#lobbyCount'),/Your team · Red/);
  assert.ok((await guest.textContent('#lobbyMsg')).includes('Blue '+(limit-1)));
  await guest.evaluate(()=>qa.send());
  await wait(host,()=>qa.other()?.m===qa.net.m);
  const seats=()=>host.evaluate(()=>{
    qa.net.rosterAt=0;
    qa.frame();
    qa.send();
    return __spud.ents.filter(e=>e.ai).map(e=>e.team);
  });
  assert.deepEqual(await seats(),[1]);
  await guest.click('#lobbyReady');
  await host.evaluate(()=>qa.send());
  await wait(guest,()=>__spud.state==='playing');
  await wait(host,()=>!qa.other().lobby);
  assert.deepEqual(await seats(),[]);
  await wait(guest,()=>qa.net.bots.size===0);
  const scores=pg=>pg.evaluate(()=>qa.game.teamScore());
  for (const pg of [host,guest]) assert.deepEqual(await scores(pg),[limit-1,dom?5:0]);
  // Open a fresh seat at the deciding point.
  const late=await connect('driver03');
  await wait(late,()=>qa.net.remotes.size===2 && !qa.net.catchup);
  await tick(late);
  assert.equal(await late.textContent('#lobbyReady .n'),'Join match');
  await late.click('#lobbyReady');
  await host.evaluate(dom=>{
    if (dom) qa.cod.DOM.score[0]++;
    else qa.player.kills++;
    qa.send();
    qa.sync.checkWinOnline();
    qa.send();
  },dom);
  await wait(guest,()=>__spud.state==='over');
  await wait(late,()=>qa.net.remotes.get('driver01').over);
  await tick(late);
  assert.deepEqual(await late.evaluate(()=>[__spud.state,qa.net.ready,__spud.prog.matches]),['lobby',true,0]);
  await capture(late,'finish');
  for (const pg of [host,guest]) {
    assert.deepEqual(await scores(pg),[limit,dom?5:0]);
    await pg.click('#againBtn');
    await pg.evaluate(async()=>{window.tickOver=(await import('/menu.js')).updateReadyOut;});
  }
  await Promise.all([host,guest,late].map(pg=>wait(pg,()=>{
    if (__spud.state==='over') window.tickOver();
    if (__spud.state==='lobby') __spud.renderLobbyUI();
    return __spud.state==='playing';
  })));
  for (const pg of [host,guest,late]) assert.deepEqual(await scores(pg),[0,0]);
  console.log(mode,'invite, seat exchange, finish and rematch passed');
};
