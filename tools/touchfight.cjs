// node tools/teammatch.cjs --invite --touchfight
const assert = require('node:assert/strict');
module.exports = async ({phone, host, wait, shot}) => {
  const step = n => phone.evaluate(n => __spud.step(n), n);
  const rotate = async (width, height) => {
    await phone.setViewportSize({width,height});
    await phone.evaluate(() => window.dispatchEvent(new Event('resize')));
    await step(1);
  };
  const checkPad = async () => {
    const missed = await phone.evaluate(() => [...document.querySelectorAll('.tBtn:not([hidden])')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.left < 0 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth ||
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.tBtn') !== b;
    }).map(b => b.getAttribute('aria-label')));
    assert.deepEqual(missed, []);
  };
  const session = await phone.context().newCDPSession(phone);
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', {type, touchPoints});
  const point = async (selector,id) => {
    const b = await phone.locator(selector).boundingBox();
    assert.ok(b, selector + ' is visible');
    return {id, x:b.x+b.width/2, y:b.y+b.height/2};
  };
  const idle = async () => assert.deepEqual(await phone.evaluate(async () => {
    const {TOUCH} = await import('/touch.js'), {bound} = await import('/game.js');
    const {fireLatch, zoomed, crouchTap} = await import('/player.js');
    return [TOUCH.stick, bound('shoot'), bound('scope'), fireLatch, zoomed, crouchTap, !!document.querySelector('.tBtn.on')];
  }),Array(7).fill(false));
  await checkPad();
  await rotate(568,320);
  await checkPad();
  await step(20);
  const ammo = () => phone.evaluate(() => __spud.player.ammo[0]);
  const full = await ammo();
  await touch('touchStart', await point('.tFire',1), await point('.tCrouch',2));
  await touch('touchCancel');
  await idle();
  await step(1);
  assert.equal(await ammo(), full);
  await phone.tap('.tFire');
  await step(12); // Let the 350 ms post-shot sprint delay expire.
  assert.equal(await ammo(), full-1);
  const stick = await point('.tStickZone',3);
  await touch('touchStart',stick);
  stick.y -= 60;
  await touch('touchMove',stick);
  await step(2);
  assert.ok(await phone.evaluate(()=>__spud.player.sprint));
  const aim = await point('.tAim',4), fire = await point('.tFire',5);
  await touch('touchStart',stick,aim);
  await touch('touchStart',stick,aim,fire);
  const yaw = await phone.evaluate(()=>__spud.player.yaw);
  await touch('touchMove',stick,aim,{...fire,x:fire.x+26,y:fire.y-4});
  await wait(phone, initial=>__spud.player.yaw !== initial, yaw);
  await step(5);
  assert.ok(await phone.evaluate(async ()=>(await import('/player.js')).zoomed));
  assert.ok(await ammo()<full-1);
  await shot('fire');
  await rotate(320,568);
  await wait(phone,()=>!document.querySelector('.tBtn.on'));
  await idle();
  await touch('touchEnd');
  await phone.tap('.tReload');
  await step(3);
  assert.ok(await phone.evaluate(()=>__spud.player.reloading));
  await shot('reload');
  await step(90);
  assert.equal(await ammo(),full);
  await rotate(844,390);
  await checkPad();
  await touch('touchStart',await point('.tFire',6),await point('.tStickZone',7));
  await phone.evaluate(() => {
    const {player,damage,net} = __spud;
    player.protectUntil = player.armor = 0;
    damage(player,500,[...net.remotes.values()][0]);
  });
  await step(2);
  assert.ok(await phone.isHidden('#touch'));
  await idle();
  await wait(host,()=>__spud.player.kills === 1);
  await step(100);
  await checkPad();
  await idle();
  assert.ok(await phone.evaluate(()=>__spud.player.alive));
  assert.equal(await ammo(),full);
  await touch('touchEnd');
  await session.detach();
  await shot('respawn');
  await phone.tap('.tFire');
  await step(4);
  assert.equal(await ammo(),full-1);
  await phone.keyboard.press('w');
  assert.equal(await phone.locator('#touch').count(),0);
  console.log('Room keyboard, multi-touch, cancellation, sprint, ADS drag, fire, rotation, reload, death, respawn and hardware keyboard passed');
};
