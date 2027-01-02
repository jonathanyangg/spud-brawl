// node tools/teammatch.cjs --mixed --views [--double] [--no-rig|--recover-rig]
const assert = require('node:assert/strict');
module.exports = async ({host,guest,both,wait,reconnect,double,releaseRig,shot}) => {
  await host.setViewportSize({width:800,height:450});
  const check = async (id, label, loaded) => {
    const camo = id === 0 || double ? 'woodland' : 'factory';
    const first = await host.evaluate(async ([id,camo])=>{
      const {vm,vmGun} = await import('/viewmodel.js');
      const {lookTexture} = await import('/skins.js');
      const p = qa.player;
      p.pos.set(3,0,-11.2);
      p.pitch = p.yaw = 0;
      qa.game.switchWeapon(p,p.guns.findIndex(g=>g.id===id));
      qa.advance(10);
      document.querySelector('#loading').classList.remove('show');
      qa.draw();
      qa.send();
      return [vm.id,vmGun(id).visible,vmGun(id).userData.camoM.map === (camo==='factory'?null:lookTexture(camo))];
    },[id,camo]);
    assert.deepEqual(first,[id,true,true]);
    await shot('first-'+label);
    await wait(guest,([id,camo])=>qa.other()?.weapon===id && qa.other().cm===camo && qa.other().alive,[id,camo]);
    const peer = await guest.evaluate(async camo=>{
      const {lookTexture} = await import('/skins.js');
      const {renderer,camera,scene,poseSoldier} = qa.game;
      const r=qa.other(), u=r.mesh.userData;
      r.pos.copy(r.target); r.yaw=r.tyaw;
      poseSoldier(r,0);
      const model=u.model || u.fallbackGun;
      camera.position.copy(r.pos); camera.position.x+=1.55; camera.position.y+=1.45; camera.position.z-=1.05;
      camera.lookAt(r.pos.x,r.pos.y+1.35,r.pos.z-.31);
      camera.fov=39; camera.updateProjectionMatrix();
      document.querySelector('#loading').classList.remove('show');
      renderer.render(scene,camera);
      return [!!u.model,model?.gunId,model?.camo.material.map===(camo==='factory'?null:lookTexture(camo))];
    },camo);
    if(process.env.CAPTURE_DIR) await guest.screenshot({path:process.env.CAPTURE_DIR+'/peer-'+label+'.png'});
    console.log(label,first,peer);
    assert.deepEqual(peer,[loaded,id,true]);
  };
  await check(0,'reward',false);
  await check(1,'swap',false);
  const recover = process.argv.includes('--recover-rig');
  if (recover) await guest.evaluate(()=>{
    const u=qa.other().mesh.userData;
    qa.previous = {gun:u.fallbackGun.gun, muzzle:u.muzzle, mesh:qa.other().mesh};
    delete navigator.onLine;
    for (let i=0;i<5;i++) dispatchEvent(new Event('online'));
  });
  releaseRig();
  const loaded = !process.argv.includes('--no-rig');
  if (loaded) await wait(guest,()=>qa.other()?.mesh.userData.model);
  if (recover) assert.deepEqual(await guest.evaluate(()=>{
    const r=qa.other(), u=r.mesh.userData;
    return [r.mesh===qa.previous.mesh, !qa.previous.gun.parent, u.muzzle===qa.previous.muzzle,
      u.muzzle.parent===u.model.gun, u.model.gunId, u.model.camo.material.map===u.gunM.map];
  }),[true,true,true,true,1,true]);
  await check(1,'settled',loaded);
  await reconnect(host,guest);
  await check(0,'returned',loaded);
  await check(1,'secondary',loaded);
  await both(pg=>pg.evaluate(()=>__spud.enterLobby()));
  await both(pg=>wait(pg,()=>qa.other()?.lobby));
  await both(async pg=>{
    const own = pg===host;
    const result = await pg.evaluate(async own=>{
      const {ST} = await import('/stage.js');
      const {lookTexture} = await import('/skins.js');
      __spud.renderLobbyUI();
      qa.draw();
      const u=ST.men.get(own?'me':qa.other().peer).mesh.userData;
      const m=u.model || u.fallbackGun;
      return [m.gunId,m.camo.material.map===lookTexture('woodland')];
    },own);
    assert.deepEqual(result,[0,true]);
  });
  for (const [width,height] of [[800,450],[640,360],[568,320],[1024,640]]) {
    await host.setViewportSize({width,height});
    const gap = await host.evaluate(()=>{
      window.dispatchEvent(new Event('resize'));
      __spud.renderLobbyUI();
      qa.draw();
      const [a,b]=[...document.querySelectorAll('.seat')].map(s=>s.getBoundingClientRect());
      return b.left-a.right;
    });
    assert.ok(gap>=6,'nameplate gap '+gap+' at '+width);
    await shot('lobby-'+width);
  }
  console.log('Saved primary restored in both lobby views');

};
