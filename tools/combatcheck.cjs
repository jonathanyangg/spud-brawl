// node tools/teammatch.cjs --combat. Real local relay, controlled positions
// and simulation clock. The guest uses the on-screen controls throughout.
const assert = require('node:assert/strict');

module.exports = async function checkCombat(host, phone, wait) {
  async function capture(name) {
    for (const [width, height] of [[320, 568], [568, 320]]) {
      await phone.setViewportSize({ width, height });
      await phone.evaluate(async () => { await document.fonts.ready; qa.draw(); });
      if (process.env.CAPTURE_DIR) {
        await phone.screenshot({ timeout: 60000, path: process.env.CAPTURE_DIR + '/' + name + '-' + width + '.png' });
      }
    }
  }
  // Keep room ownership stable while the other client renders on software GL.
  await host.evaluate(() => { qa.advance(33); qa.send(); setInterval(qa.send, 750); });
  await phone.evaluate(() => { qa.advance(33); qa.player.armor = 50; qa.advance(3); qa.send(); });
  assert.ok(await phone.isVisible('#armorRow'));
  const hit = (pg, head) => pg.evaluate(h => qa.sync.netEvent('h', qa.other().peer, h ? 150 : 75, h ? 1 : 0, 2), head);
  await hit(host, false);
  await wait(phone, () => qa.player.hp === 75 && !qa.player.armor);
  await phone.evaluate(() => qa.advance(3));
  assert.equal(await phone.isVisible('#armorRow'), false);
  assert.ok(await phone.$eval('#dmgdir', e => +e.style.opacity > 0));
  assert.ok(await phone.isVisible('#armorBreak'));
  await capture('damage');
  const [initial, moved, turned] = await phone.evaluate(() => {
    const arrow = () => document.querySelector('#dmgdir').style.transform;
    const p = qa.player, enemy = qa.other(), original = enemy.pos.clone();
    const initial = arrow();
    enemy.pos.copy(p.pos).multiplyScalar(2).sub(original);
    qa.advance(1);
    const moved = arrow();
    p.yaw += Math.PI / 2;
    qa.advance(1);
    const turned = arrow();
    p.yaw -= Math.PI / 2;
    enemy.pos.copy(original);
    return [initial, moved, turned];
  });
  assert.equal(initial, moved, 'damage cue must not track subsequent enemy movement');
  assert.notEqual(initial, turned, 'damage direction responds to turning');
  await phone.evaluate(() => qa.advance(18));
  assert.equal(await phone.isVisible('#armorBreak'), false);
  // Fire, begin reloading, and die before the reload completes.
  await phone.tap('.tFire');
  await phone.evaluate(() => qa.advance(3));
  await phone.tap('.tReload');
  await phone.evaluate(() => qa.advance(2));
  assert.ok(await phone.isVisible('#reloadTxt'));
  const fire = await phone.locator('.tFire').boundingBox();
  await hit(host, true);
  await wait(phone, () => !qa.player.alive && qa.player.deaths === 1);
  await wait(host, () => qa.player.kills === 1);
  // A phone touch in the old fire position during the killcam cannot queue a shot.
  await phone.evaluate(() => qa.advance(18));
  await phone.touchscreen.tap(fire.x + fire.width / 2, fire.y + fire.height / 2);
  await capture('death');
  assert.match(await phone.textContent('#deathHow'), /headshot/);
  assert.ok(await phone.isVisible('#death'));
  assert.equal(await phone.isVisible('#reloadTxt'), false);
  assert.equal(await phone.isVisible('#armorBreak'), false);
  assert.equal(await phone.$eval('#dmgdir', e => +e.style.opacity), 0);
  await phone.evaluate(() => qa.advance(58));
  assert.equal(await phone.evaluate(() => qa.player.alive), false);
  await phone.evaluate(() => { qa.advance(6); qa.send(); });
  assert.equal(await phone.isVisible('#death'), false);
  await wait(host, () => qa.other().alive);
  assert.deepEqual(await phone.evaluate(() => [qa.player.alive, qa.player.hp, qa.player.deaths]), [true, 100, 1]);
  const ammo = () => phone.evaluate(() => qa.player.ammo[qa.player.weapon]);
  const fresh = await ammo();
  assert.equal(fresh, await phone.evaluate(() => qa.player.guns[qa.player.weapon].mag));
  await phone.tap('.tFire');
  await phone.evaluate(() => qa.advance(3));
  assert.equal(await ammo(), fresh - 1);
  await phone.tap('.tReload');
  await phone.evaluate(() => qa.advance(4));
  assert.ok(await phone.evaluate(() => qa.player.reloading));
  await capture('reload');
  await phone.evaluate(() => qa.advance(60));
  assert.equal(await ammo(), fresh);
  await hit(phone, true);
  await wait(host, () => !qa.player.alive);
  await wait(phone, () => qa.player.kills === 1);
  await capture('elimination');
  // Enter the middle capture ring, then let the room owner advance it.
  const xp = await phone.evaluate(() => {
    const f = qa.cod.DOM.flags[1];
    qa.player.pos.set(f.x, f.y, f.z);
    qa.player.vel.set(0, 0, 0);
    qa.advance(3); qa.send();
    return __spud.prog.xp;
  });
  const near = () => {
    const { x, z } = qa.cod.DOM.flags[1], p = qa.other().target;
    return Math.hypot(p.x - x, p.z - z) < 3;
  };
  await wait(host, near);
  await host.evaluate(() => { qa.advance(48); qa.send(); });
  await wait(phone, () => Math.abs(qa.cod.DOM.flags[1].v) > .3);
  await phone.evaluate(() => qa.advance(3));
  assert.match(await phone.textContent('#domMsg'), /Taking B/);
  await capture('taking');
  // Refresh the real player's presence after potentially slow software rendering.
  await phone.evaluate(() => qa.send());
  await wait(host, () => performance.now() - qa.other().domSeen < 1000);
  await host.evaluate(() => { qa.advance(63); qa.send(); });
  await wait(phone, () => qa.cod.DOM.flags[1].own === qa.player.team);
  await phone.evaluate(() => qa.advance(3));
  assert.match(await phone.textContent('#domMsg'), /Holding B/);
  assert.equal(await phone.evaluate(() => __spud.prog.xp), xp + 150);
  await capture('capture');
  console.log('Relay armor break, headshot, four-second respawn, touch fire, reload, return kill and Domination capture passed');
};
