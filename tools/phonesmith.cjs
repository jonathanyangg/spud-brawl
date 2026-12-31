// node tools/masterymatch.cjs --smith --touch
const assert = require('node:assert/strict');
module.exports = async page => {
  const tap = selector => page.tap(selector, {timeout:15000});
  const pick = id => tap('[data-f="'+id+'"]');
  const size = async (width,height) => {
    await page.setViewportSize({width,height});
    await page.evaluate(async () => { await document.fonts.ready; __spud.step(1); });
  };
  const capture = async name => {
    if (!process.env.CAPTURE_DIR) return;
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
    await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png'});
  };
  await tap('#tab-guns');
  await pick('smith');
  const back = () => tap('#ft [data-k=Escape]');
  const parts = () => page.evaluate(()=>__spud.prog.att[0]);
  const check = async () => {
    const failures = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const panel = document.querySelector('.opts') || document.querySelector('#pls');
      const errors = [];
      const stage = box('#stage'), count = box('.eq');
      if (stage.width < 170 || stage.height < 90 ||
          stage.right > count.left && stage.bottom > count.top + 1) errors.push('preview');
      for (const e of [document.querySelector('.eq'),panel,...panel.querySelectorAll('button,.need,.sb')]) {
        if (e.scrollWidth > e.clientWidth + 1) errors.push('overflow '+e.className+' '+e.scrollWidth+'/'+e.clientWidth);
      }
      for (const e of [...panel.querySelectorAll('button'),document.querySelector('#tab-c1'),document.querySelector('#ft [data-k=Escape]')]) {
        e.scrollIntoView({block:'nearest'});
        const r = e.getBoundingClientRect();
        if (!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) ||
            panel.contains(e) && r.height < 44) errors.push(e.dataset.f || e.id || e.dataset.k);
      }
      panel.scrollTop = 0;
      return errors;
    });
    assert.deepEqual(failures,[],JSON.stringify([page.viewportSize(),failures]));
  };
  for (const [w,h] of [[320,568],[360,740],[844,390],[568,320]]) {
    await size(w,h);
    await capture('slots-'+w);
    await check();
    await pick('muzzle');
    await capture('options-'+w);
    await check();
    assert.match(await page.innerText('[data-f=o_brake] .need'),/355 kills.*50 headshots/);
    await pick('o_brake');
    assert.deepEqual(await parts(),[]);
    await back();
    await tap('#tab-c1');
    await pick('c_gold');
    await capture('camo-'+w);
    assert.equal(await page.locator('[data-f=c_gold]').getAttribute('aria-pressed'),'true');
    assert.ok(await page.evaluate(()=>{
      const stage = document.querySelector('#stage').getBoundingClientRect();
      const tiles = document.querySelector('.camoPanel').getBoundingClientRect();
      return (stage.bottom <= tiles.top || stage.right <= tiles.left) && tiles.bottom <= innerHeight;
    }));
    await pick('c_gold');
    await tap('#tab-c0');
  }
  // Exercise a native touch scroll as well as reachability via scrollIntoView.
  const session = await page.context().newCDPSession(page);
  const swipe = async selector => {
    const {x,y,width,height} = await page.locator(selector).boundingBox();
    const event = (type,frac) => session.send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchEnd' ? [] : [{x:x+width/3,y:y+height*frac}]
    });
    await event('touchStart',0.9);
    for (let i=8;i>0;i--) await event('touchMove',i/10);
    await event('touchEnd');
    await page.waitForFunction(s=>document.querySelector(s).scrollTop>0,selector,{polling:100,timeout:3000});
  };
  await swipe('#pls');
  await pick('muzzle');
  await swipe('.opts');
  await back();
  await session.detach();
  for (const kills of [250,499,500]) {
    await page.evaluate(k=>{__spud.prog.wk[0]=k;},kills);
    await tap('#tab-c1');
    await tap('#tab-c0');
    await check();
  }
  await size(1366,768);
  await page.waitForSelector('#ln path',{state:'attached',timeout:10000});
  assert.equal(await page.locator('#ui > #sb').count(),1);
  await capture('desktop');
  await page.evaluate(()=>{__spud.prog.wk[0]=95;});
  await size(360,740);
  await tap('#tab-c1');
  await tap('#tab-c0');
  await pick('muzzle');
  await pick('o_comp');
  await pick('optic');
  await size(568,320);
  await pick('o_holo');
  assert.match(await page.innerText('.eq'),/2 of 2 parts/);
  await pick('grip');
  await pick('o_vert');
  assert.match(await page.innerText('#full'),/Take one off/);
  assert.deepEqual(await parts(),['comp','holo']);
  await back();
  await pick('optic');
  await pick('o_iron');
  await pick('muzzle');
  await pick('o_none');
  assert.deepEqual(await parts(),['iron']);
  await size(360,740);
  await pick('grip');
  await pick('o_vert');
  await capture('fitted');
  await back();
  await back();
  await tap('#playBtn');
  assert.deepEqual(await page.evaluate(async()=>{
    const g = await import('/game.js');
    const equipped = g.player.guns.find(w=>w.id===0).att;
    g.toMenu();
    return equipped;
  }),['iron','vert']);
  await page.reload({timeout:120000});
  assert.deepEqual(await parts(),['iron','vert']);
  console.log('Phone Gunsmith passed layout, unlock, capacity, swap, removal, match and reload checks');
};
