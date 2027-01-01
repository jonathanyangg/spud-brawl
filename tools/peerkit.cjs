// node tools/teammatch.cjs --invite --finish --peerkit [--high]
// The guest tapped Equip in the lobby. Use the ordinary remote update,
// including skipped pose frames, instead of forcing poseSoldier(remote,0).
const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async ({host,phone,both,wait,tier}) => {
  await host.click('#lobbyReady');
  await phone.tap('#lobbyReady');
  await both(pg => wait(pg, () => {
    if (__spud.state === 'lobby') __spud.renderLobbyUI();
    return __spud.state === 'playing';
  }));
  await both(pg => pg.evaluate(async () => {
    window.game = await import('/game.js');
    window.sync = await import('/netsync.js');
    window.peer = () => [...__spud.net.remotes.values()][0];
  }));
  await host.evaluate(() => {
    const before = game.scene.onAfterRender;
    game.scene.onAfterRender = r => { window.renderer = r; };
    __spud.step(1);
    game.scene.onAfterRender = before;
  });
  const check = async (slot,finish,label) => {
    await phone.evaluate(([slot,finish,label]) => {
      const p = game.player;
      if (label === 'swap' || label === 'sniper' || label === 'same-finish') game.switchWeapon(p,slot);
      const id = p.guns[p.weapon].id;
      if (label === 'factory' || label === 'restored' || label === 'same-finish') {
        game.prog.camo[id] = finish;
        game.dressVM();
      }
      if (id!==slot || game.prog.camo[id]!==finish) throw Error('Unexpected sender kit at '+label);
      p.pos.set(3,0,-8.5);
      p.yaw = -Math.PI/2;
      p.pitch = 0;
      sync.netSend(true);
    },[slot,finish,label]);
    await wait(host, ([slot,finish]) => peer()?.alive && peer().weapon===slot && peer().cm===finish &&
      peer().target.x===3 && peer().mesh.userData.model, [slot,finish]);
    const {shot,...row} = await host.evaluate(async capture => {
      const e = peer(), u = e.mesh.userData;
      // Exercise the first frame of the distant animation budget. Use a
      // second, close camera only for inspecting the rendered result.
      game.camera.position.set(3,1.6,90);
      e.yaw = e.tyaw;
      u.poseN = 0;
      sync.updateRemotes(1/60);
      const m = u.model, mat = m.camo.material;
      let shot;
      if (capture) {
        const c = game.camera.clone();
        c.position.set(3,1.52,-6.5);
        c.lookAt(3.35,1.29,-8.5);
        c.fov = 33;
        c.updateProjectionMatrix();
        renderer.clear();
        renderer.render(game.scene,c);
        shot = game.canvas.toDataURL().split(',')[1];
      }
      return {shot,id:m.gunId,finish:mat.map?.name || 'factory',visible:m.gun.visible,base:mat.color.getHex(),rough:mat.roughness,metal:mat.metalness};
    },!!process.env.CAPTURE_DIR);
    if (shot) fs.writeFileSync(process.env.CAPTURE_DIR+'/'+tier+'-'+label+'.png',Buffer.from(shot,'base64'));
    console.log(label,row.id,row.finish);
    assert.equal(row.id,slot,label);
    assert.equal(row.finish,finish,label);
    assert.ok(row.visible);
    assert.equal(row.base,finish==='factory' ? 0x2b2e33 : 0xffffff);
    assert.deepEqual([row.metal,row.rough],finish==='gold' ? [.55,.34] : finish==='factory' ? [.25,.5] : [.1,.68]);
    const skipped = await host.evaluate(() => {
      const u = peer().mesh.userData;
      u.poseN = 0;
      sync.updateRemotes(1/60);
      return u.poseN;
    });
    assert.equal(skipped,1,'unchanged distant rigs keep their animation budget');
  };
  await check(0,'woodland','spawn');
  // Change only the muzzle device, keeping the weapon ID and camo fixed.
  for (const quiet of [1,2,0]) {
    await phone.evaluate(quiet => {
      const p = game.player;
      p.guns[p.weapon] = {...p.guns[p.weapon],sup:quiet===1,hush:quiet===2};
      sync.netSend(true);
    },quiet);
    await wait(host,q => peer().su===(q===1) && peer().hush===(q!==0),quiet);
    await check(0,'woodland',['bare','suppressed','subsonic'][quiet]);
    const correct = await host.evaluate(async () => {
      const {gunModel} = await import('/guns.js');
      const e = peer(), u = e.mesh.userData;
      const expected = gunModel(e.weapon,0,e.su);
      return u.model.dark.geometry===expected.dark && u.muzzle.position.equals(expected.muzzle);
    });
    assert.ok(correct,'same weapon, muzzle mode '+quiet);
  }
  await check(1,'desert','swap');
  await check(2,'gold','sniper');
  await phone.evaluate(() => {
    const p = game.player;
    p.protectUntil = 0;
    game.damage(p,200,peer(),'SMG');
    sync.netSend(true);
  });
  await wait(host, () => peer().dead && !peer().mesh.visible);
  await phone.evaluate(() => game.respawn(game.player));
  await check(0,'woodland','respawn');
  await check(0,'factory','factory');
  await check(0,'woodland','restored');
  await check(1,'woodland','same-finish');
  await phone.evaluate(() => game.switchWeapon(game.player,0));
  await check(0,'woodland','back');
  await phone.evaluate(() => dropRelay());
  await wait(host, () => !peer());
  await both(pg => wait(pg, () => __spud.net.status==='ready' && !!peer()));
  await check(0,'woodland','rejoin');
  const next = await host.evaluate(() => __spud.net.m+1);
  await both(pg => pg.evaluate(m => game.beginMatch(m,false),next));
  await both(pg => wait(pg,m => peer()?.m===m,next));
  await check(0,'woodland','rematch');
};
