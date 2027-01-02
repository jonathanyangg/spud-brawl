// Use --lineup with tools/teammatch.cjs --invite or --crowd.
const assert = require('node:assert/strict');
module.exports = async (pg, draw, count, width, height) => {
  await pg.setViewportSize({width,height});
  await pg.evaluate(() => window.dispatchEvent(new Event('resize')));
  await draw(pg);
  await pg.waitForFunction(async n => {
    const {ST} = await import('/stage.js');
    return ST.men.size===n && [...ST.men.values()].every(m=>m.mesh.userData.model);
  },count,{polling:100});
  await draw(pg);
  const result = await pg.evaluate(async () => {
    const {ST,onScreen} = await import('/stage.js');
    const box = s => document.querySelector(s).getBoundingClientRect();
    const top = box('#lobbyMsg').bottom, panel = box('#ui .col'), seats = box('.seats'), ready = box('#lobbyReady');
    const clear = [...ST.men.values()].every(({w}) => {
      const [x,y] = onScreen(w.x,1.91,w.z);
      return x>0 && x<innerWidth && y>=top && onScreen(w.x,1.17,w.z)[1]<panel.top;
    });
    return {clear, panel:panel.bottom<=seats.top, action:ready.top>=panel.top && ready.bottom<=panel.bottom &&
      !!document.elementFromPoint(ready.left+12,ready.top+12)?.closest('#lobbyReady')};
  });
  const name = count+'-'+width;
  if (process.env.CAPTURE_DIR) await pg.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png',timeout:60000});
  assert.deepEqual(result,{clear:true,panel:true,action:true},name+' '+JSON.stringify(result));
  console.log('Lineup clear',name);
};
