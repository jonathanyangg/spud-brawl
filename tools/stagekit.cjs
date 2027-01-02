// node tools/teammatch.cjs --invite --finish --stagekit [--high]
const assert = require('node:assert/strict');
module.exports = async ({host,phone,draw,wait,tier}) => {
  const tap = id => phone.tap('[data-f="'+id+'"]',{timeout:12000});
  const capture = async (pg,label) => {
    if (process.env.CAPTURE_DIR) await pg.screenshot({
      path:process.env.CAPTURE_DIR+'/'+tier+'-'+label+'.png',timeout:60000
    });
  };
  const inspect = async (pg,own) => {
    await draw(pg);
    return pg.evaluate(async own => {
      const {ST} = await import('/stage.js');
      const peer = [...__spud.net.remotes.values()][0];
      const mesh = ST.men.get(own ? 'me' : peer.peer).mesh;
      const u = mesh.userData, m = u.model;
      if (!own && (mesh !== window.rig || window.readyButton !== document.getElementById('lobbyReady')))
        throw Error('Peer update replaced the lobby rig or Ready control');
      return [m.gunId,m.suppressed,u.muzzle.position.z,m.camo.material.map?.name];
    },own);
  };
  const layouts = async () => {
    for (const [width,height] of [[568,320],[844,390],[390,844],[320,568]]) {
      await phone.setViewportSize({width,height});
      await phone.evaluate(() => window.dispatchEvent(new Event('resize')));
      await draw(phone);
      const layout = await phone.evaluate(async () => {
        const {onScreen} = await import('/stage.js');
        const box = document.querySelector('#turner').getBoundingClientRect();
        const list = document.querySelector('.uni').getBoundingClientRect();
        const [x,top] = onScreen(0,1.89,0), bottom = onScreen(0,0,0)[1];
        const controls = [...document.querySelectorAll('[data-turn]')].every(btn => {
          const b = btn.getBoundingClientRect();
          return b.width>=44 && b.height>=44 && document.elementFromPoint(b.x+22,b.y+22)===btn;
        });
        return [top>=box.top && bottom<=box.bottom, list.right<=box.left+1 || list.top>=box.bottom-1,
          document.elementFromPoint(x,(top+bottom)/2)?.id,controls];
      });
      assert.deepEqual(layout,[true,true,'turner',true],width+'x'+height+' '+layout);
      await capture(phone,'operator-'+width);
    }
    await phone.tap('[data-turn="1"]');
    await draw(phone);
    assert.ok(await phone.evaluate(async () => (await import('/stage.js')).ST.yaw>0));
  };
  const equip = async (part,label) => {
    await phone.tap('#tab-guns');
    await tap('smith');
    await tap('muzzle');
    await tap('o_'+part);
    const fitted = part==='sup';
    assert.equal(await phone.evaluate(()=>__spud.prog.att[0].includes('sup')),fitted);
    await phone.tap('#ft [data-k=Escape]');
    await phone.tap('#tab-play');
    await phone.evaluate(async () => (await import('/netsync.js')).netSend(true));
    await wait(host,on => [...__spud.net.remotes.values()][0]?.su === on,fitted);
    const own = await inspect(phone,true);
    const remote = await inspect(host,false);
    assert.equal(await host.evaluate(()=>[...__spud.net.remotes.values()][0].sk),'olive');
    console.log(label,own,remote);
    await capture(host,label);
    const expected = [0,fitted,fitted ? -.432 : -.318,'woodland'];
    assert.deepEqual(own,expected);
    assert.deepEqual(remote,expected);
    await phone.tap('#tab-op');
    assert.deepEqual(await inspect(phone,true),expected);
    await capture(phone,label+'-op');
    if (label==='on') {
      await layouts();
      await tap('u_tiger');
      await draw(phone);
      assert.deepEqual(await phone.evaluate(async () => {
        const {ST} = await import('/stage.js');
        const u = ST.men.get('me').mesh.userData;
        return [u.uniM.map?.name,__spud.prog.uniform,u.model.suppressed];
      }),['tiger','olive',true]);
      await capture(phone,'locked');
    }
    await phone.tap('#tab-play');
  };
  await equip('sup','on');
  await equip('none','off');
  // An old or invalid save must not advertise a locked heavy suppressor.
  await phone.evaluate(() => { __spud.prog.att[0] = ['mono']; });
  await phone.tap('#tab-op');
  assert.deepEqual(await inspect(phone,true),[0,false,-.318,'woodland']);
  await phone.tap('#tab-play');
  await equip('sup','restored');
  await tap('leave');
  await wait(phone,() => __spud.state==='menu');
  assert.deepEqual(await inspect(phone,true),[0,true,-.432,'woodland']);
  await capture(phone,'menu');
};
