// node tools/masterymatch.cjs --touch --portrait [--finish]
const assert = require('node:assert/strict');
module.exports = async page => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    document.querySelector('#loading').classList.remove('show');
    await document.fonts.ready;
    window.stage = await import('/stage.js');
    window.front = await import('/front.js');
    __spud.step(1);
  });
  const draw = async label => {
    await page.evaluate(() => __spud.step(1));
    if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+label+'.png'});
  };
  const tap = id => page.tap('[data-f="'+id+'"]',{timeout:12000});
  for (const mode of ['bots','online']) {
    await page.evaluate(mode => {
      __spud.settings.mode=mode;
      front.go('play');
    },mode);
    for (const [width,height] of [[320,568],[390,844],[844,390],[360,740]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await draw(mode+width);
      if (width>height) continue;
      const visible = await page.evaluate(() => {
        const box = document.querySelector('#ui .col').getBoundingClientRect();
        const btn = document.querySelector('#ui .row');
        const r = btn.getBoundingClientRect(), top = document.querySelector('#hd').getBoundingClientRect().bottom;
        return [stage.onScreen(0,1.89,0)[1]>=top, stage.onScreen(0,1.2,0)[1]<box.top,
          r.top>=box.top && r.bottom<=box.bottom, btn.contains(document.elementFromPoint(r.x+12,r.y+12)),top,stage.onScreen(0,1.89,0)[1],box.top];
      });
      assert.ok(visible.slice(0,4).every(Boolean),mode+width+' '+visible);
    }
  }
  if (process.argv.includes('--finish')) {
    await tap('equip_c0gold');
    assert.equal(await page.evaluate(()=>__spud.prog.camo[0]),'gold');
  }
  await tap('find');
  await draw('find');
  await page.fill('#joinIn','spud-portrait');
  await page.tap('#joinBtn');
  await page.waitForFunction(()=>__spud.state==='lobby' && __spud.net.status==='ready',null,{polling:100});
  await page.evaluate(()=>__spud.renderLobbyUI());
  await draw('lobby');
  await tap('leave');
  await tap('net');
  await tap('go');
  await page.waitForFunction(()=>__spud.state==='playing',null,{polling:100});
  console.log('Portrait Play, join, leave and offline start passed');
};
