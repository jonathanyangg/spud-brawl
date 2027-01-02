// node tools/wavematch.cjs --cue
const assert = require('node:assert/strict');
module.exports = async ({leader,partner,wait,both})=>{
  const shot = async (pg,name)=>{
    if(process.env.CAPTURE_DIR) await pg.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png',timeout:60000});
  };
  await both(pg=>pg.evaluate(async()=>{
    await document.fonts.ready;
    __spud.step(1);
    window.cues=[];
    new MutationObserver(records=>{
      for(const record of records) for(const node of record.addedNodes)
        if(node.classList?.contains('waveCue')) cues.push(node.textContent);
    }).observe(document.getElementById('toast'),{childList:true});
  }));
  const nextWave = (runner=leader) => runner.evaluate(async()=>{
    const z=await import('/modes/zombies.js');
    for(const enemy of [...z.Z.list]) z.zombieDied(enemy,null);
    z.Z.toSpawn=0; z.Z.breakUntil=qa.game.now+.01;
    qa.advance(3); qa.sync.netSend(true);
  });
  await partner.evaluate(()=>qa.game.setState('paused'));
  assert.equal(await partner.textContent('#pauseWave b'),'Reach wave 2');
  await nextWave();
  await wait(partner,()=>__spud.Z.wave===2);
  if(process.env.CAPTURE_DIR) await leader.waitForTimeout(330); // toast fade-in
  await shot(leader,'record');
  await shot(partner,'paused');
  assert.equal(await partner.textContent('#pauseWave span'),'Goal reached');
  assert.deepEqual(await both(pg=>pg.evaluate(()=>cues)),[['New best · Wave 2'],['Goal reached · Wave 2']]);
  assert.deepEqual(await both(pg=>pg.evaluate(()=>localStorage.getItem('spudbrawl-wave-guest'))),['1',null]);
  await partner.evaluate(()=>qa.game.setState('playing'));
  await leader.evaluate(()=>{qa.sync.netSend(true);qa.sync.netSend(true);});
  // Transfer the active wave and replay its snapshot on reconnect.
  // The harness disables animation frames. Keep the successor current during reconnect.
  await partner.evaluate(()=>{qa.sync.netSend(true);window.pulse=setInterval(()=>qa.sync.netSend(true),150);});
  await leader.evaluate(()=>disconnectRelay());
  await wait(partner,()=>qa.net.host===qa.net.myPeer);
  await both(pg=>wait(pg,()=>qa.net.status==='ready' && qa.net.remotes.size===1));
  await wait(leader,()=>qa.net.host===qa.peer().peer);
  await partner.evaluate(()=>{qa.advance(1); qa.sync.netSend(true);});
  await both(pg=>wait(pg,()=>qa.game.hostPeer()===qa.net.host));
  await partner.evaluate(()=>clearInterval(window.pulse));
  await nextWave(partner);
  await wait(leader,()=>__spud.Z.wave===3);
  assert.deepEqual(await both(pg=>pg.evaluate(()=>cues.length)),[1,1]);
  assert.equal(await partner.textContent('#toast'),'Wave 3');
  await leader.evaluate(()=>qa.game.setState('paused'));
  assert.equal(await leader.textContent('#pauseWave b'),'Wave 3');
  await shot(leader,'best');
  console.log('Two peers, first goal and returning best, paused update, host transfer, reconnect and no replay passed');
};
