// node tools/teammatch.cjs --clearance [--ffa]
const assert = require('node:assert/strict');
module.exports = async (host, phone, wait) => {
  await host.evaluate(() => {
    qa.advance(34);
    qa.player.pos.set(2.55,0,-8.5);
    qa.player.yaw = Math.PI/2;
    qa.send();
    setInterval(qa.send,500);
  });
  await phone.evaluate(async () => {
    qa.advance(34);
    const p = qa.player;
    p.pos.set(-2.55,0,-8.5);
    p.yaw = -Math.PI/2;
    p.pitch = 0;
    const {brGun} = await import('/brguns.js');
    p.guns[p.weapon] = brGun(1,0,1);
    p.ammo[p.weapon] = 1;
    qa.game.refreshVM();
    qa.advance(2);
    qa.send();
    await document.fonts.ready;
  });
  await wait(phone,()=> Math.abs(qa.other().target.x-2.55)<.01);
  await host.evaluate(()=>qa.sync.netEvent('h',qa.other().peer,25,0,0));
  await wait(phone,()=>qa.player.hp===75);
  await phone.setViewportSize({width:640,height:360});
  await phone.tap('.tReload');
  const results = [];
  for (const [width,height] of [[640,360],[844,390],[568,320],[720,405],[568,405],[915,412]]) {
    await phone.setViewportSize({width,height});
    for (const delta of [-.55,0,.55]) {
      const z = -8.5+delta;
      await host.evaluate(z=>{qa.player.pos.z=z;qa.send();},z);
      await wait(phone,z=>Math.abs(qa.other().target.z-z)<.01,z);
      const row = await phone.evaluate(()=>{
        qa.sync.updateRemotes(1);
        qa.draw();
        const box = s => document.querySelector(s).getBoundingClientRect();
        const reload = box('#reloadTxt'), pad = box('.tPad'), weapon = box('#wbox');
        const buttons = [...document.querySelectorAll('.tPad .tBtn')].filter(b=>b.offsetWidth);
        const reachable = buttons.length>0 && buttons.every(b=>{
          const r = b.getBoundingClientRect();
          return r.width>=44 && r.height>=44 && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        });
        const label = document.querySelector('#wname');
        const muzzle = qa.game.vmGun(1).userData.muzzle.clone().applyMatrix4(qa.game.vm.root.matrix);
        const muzzleY = muzzle.y*innerHeight/(2*Math.tan(Math.PI/6)*muzzle.z);
        const foot = qa.other().pos.clone().project(qa.game.camera);
        const y = (1-foot.y)*innerHeight/2;
        return {reachable,x:Math.round(foot.x*innerWidth/2), clearance:Math.round(reload.top-y),
          muzzleY:Math.round(muzzleY), clipped:label.scrollWidth>label.clientWidth+1,
          gap:pad.left-Math.max(weapon.right,reload.right), bottom:weapon.top-reload.bottom,
          damage:+document.querySelector('#dmgdir').style.opacity,
          low:!!document.querySelector('#ammo.lo'), name:document.querySelector('#wname').textContent,
          active:reload.height>0 && getComputedStyle(document.querySelector('#reloadTxt')).visibility==='visible'};
      });
      results.push(row);
      if (!delta) {
        assert.ok(row.reachable, "touch targets reachable");
        console.log(width,'foot clearance',row.clearance,'control gap',row.gap,'muzzle',row.muzzleY);
        if (process.env.CAPTURE_DIR) await phone.screenshot({path:process.env.CAPTURE_DIR+'/reload-'+width+'x'+height+'.png'});
      }
    }
  }
  await phone.setViewportSize({width:640,height:360});
  const barrel = [];
  for (const id of [0,1,2,3,4]) {
    const offset = await phone.evaluate(async id => {
      const {game:g,player:p} = qa;
      const slot = p.weapon === 0 ? 1 : 0;
      p.guns[slot] = (await import('/brguns.js')).brGun(id,0,1);
      p.ammo[slot] = 0;
      g.switchWeapon(p,slot);
      qa.advance(Math.floor((p.reloadEnd-p.reloadStart)*9));
      qa.draw();
      if (!p.reloading || g.vm.id !== id) throw Error('Expected mid-reload');
      const q = g.vmGun(id).userData.muzzle.clone().applyMatrix4(g.vm.root.matrix);
      return Math.round(q.y*innerHeight/(2*Math.tan(Math.PI/6)*q.z));
    },id);
    barrel.push(offset);
    if (process.env.CAPTURE_DIR) await phone.screenshot({path:process.env.CAPTURE_DIR+'/weapon-'+id+'.png'});
  }
  console.log('Barrel clearance at 360p',barrel);
  assert.ok(barrel.every(y=>y>=20),'reload barrels clear the crosshair');
  assert.ok(results.every(r=>r.active && r.reachable && r.low && r.name==='Marksman Shotgun' && r.damage>0));
  assert.ok(results.some(r=>r.x<0) && results.some(r=>r.x>0));
  assert.ok(results.every(r=>r.clearance>=4 && r.gap>=4 && r.bottom>=4 && !r.clipped && r.muzzleY>=20),'target and control clearance');
};
