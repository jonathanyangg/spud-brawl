// node tools/masterymatch.cjs --kit [--touch]
const assert = require('node:assert/strict');
module.exports = async (page,preview,stage) => {
  const snap = async name => {
    if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+stage+'-'+name+'.png'});
  };
  const appearance = await page.evaluate(async () => {
    const {vm,vmGun} = await import('/viewmodel.js');
    const {player} = __spud;
    const gun = vmGun(vm.id);
    document.getElementById('loading').hidden = true;
    return [player.guns[player.weapon].id,vm.id,gun.visible,gun.userData.camoM.map?.name];
  });
  assert.deepEqual(appearance,[0,0,true,'woodland']);
  await page.evaluate(() => __spud.step(1));
  await snap('play');
  await page.evaluate(async () => (await import('/game.js')).openInv());
  const slot = '#invGuns .invGun.on img';
  await page.waitForFunction(sel => {
    const image = document.querySelector(sel);
    return image?.src.startsWith('data:image/') && image.naturalWidth > 40;
  },slot,{polling:100,timeout:60000});
  if (preview) assert.ok(await page.evaluate(([a,b])=>document.querySelector(a).src === document.querySelector(b).src,[slot,preview]));
  await snap('inventory');
  await page.evaluate(async () => (await import('/game.js')).closeInv(false));
};
