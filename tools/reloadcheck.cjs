// node tools/vehiclematch.cjs --reloads. Hold Web Audio time still so network
// delivery cannot race the first sample. Observe real start and stop calls.
const assert = require('node:assert/strict');
module.exports = async function reloads([host, phone, observer], wait) {
  await host.evaluate(async () => {
    const { brGun } = await import('/brguns.js');
    const { player: p, game } = qa;
    p.guns.push(brGun(1), brGun(1, 3, 2), brGun(0));
    p.ammo.push(1, 1, 3);
    p.res.shells = 2; p.res.light = 12;
    game.fixSlots(p);
    game.switchWeapon(p, 1);
    qa.send();
  });
  await wait(phone, () => qa.net.remotes.get('driver01').weapon === 1 && qa.net.remotes.get('driver01').iv?.[2] === 2);
  await phone.evaluate(async () => {
    const { audioOut } = await import('/audio.js');
    const { ready } = await import('/samples.js');
    qa.loaded = () => ['shell','pump-back','pump-fwd','mag-out','mag-in','rack'].every(k => ready('gun-' + k));
    const { ac } = audioOut();
    await ac.suspend();
    qa.actor = () => qa.net.remotes.get('driver01');
    qa.game.camera.position.copy(qa.actor().pos);
    qa.sounds = [];
    const make = ac.createBufferSource.bind(ac);
    ac.createBufferSource = () => {
      const src = make(), start = src.start.bind(src), stop = src.stop.bind(src);
      const record = {};
      src.start = (t, ...args) => { record.start = t; qa.sounds.push(record); start(t, ...args); };
      src.stop = (t = 0) => { record.stop = t; stop(t); };
      return src;
    };
  });
  await wait(phone, () => qa.loaded());
  const begin = i => host.evaluate(i => {
    qa.game.switchWeapon(qa.player, i);
    qa.game.startReload(qa.player);
    qa.send();
  }, i);
  const counts = () => phone.evaluate(() => [
    qa.sounds.length, qa.sounds.filter(r => r.stop <= r.start).length
  ]);
  await begin(1);
  await wait(phone, () => qa.actor().rlOn);
  await wait(observer, () => qa.net.remotes.get('driver01').rlOn);
  assert.deepEqual(await counts(), [4, 0], 'two shells plus the pump');
  await host.evaluate(() => { qa.player.hp = 81; qa.send(); });
  await wait(phone, () => qa.actor().hp === 81);
  assert.deepEqual(await counts(), [4, 0], 'same snapshot does not replay sounds');
  // No intervening non-reloading presence, even for another shotgun.
  await begin(2);
  await wait(phone, () => qa.actor().iv[0] === 2);
  assert.deepEqual(await counts(), [8, 4], 'changed build replaces pending sounds');
  await begin(3);
  await wait(phone, () => qa.actor().weapon === 0);
  const [total, stopped] = await counts();
  assert.ok(total > 8 && stopped === 8, 'weapon change restarts reload');
  await host.evaluate(() => { qa.game.switchWeapon(qa.player, 0); qa.send(); });
  await wait(phone, () => !qa.actor().rlOn);
  assert.deepEqual(await counts(), [total, total], 'knife switch silences all pending cues');
  await begin(1);
  await wait(phone, () => qa.actor().rlOn);
  await host.evaluate(() => { qa.player.alive = false; qa.send(); });
  await wait(phone, () => !qa.actor().alive);
  assert.deepEqual(await counts(), [total + 4, total + 4], 'death cancels audio');
  await host.evaluate(() => { qa.player.alive = true; qa.send(); });
  await wait(phone, () => qa.actor().rlOn);
  await phone.evaluate(() => { qa.original = qa.actor(); });
  await host.evaluate(() => dropRelay());
  await wait(phone, () => !qa.original.rlOn);
  await wait(phone, () => qa.actor() !== qa.original && qa.actor()?.rlOn);
  assert.deepEqual(await counts(), [total + 12, total + 8], 'reconnect leaves only the new actor audible');
  await phone.evaluate(() => qa.sync.setMatch(qa.net.m + 1));
  assert.deepEqual(await counts(), [total + 12, total + 12], 'rematch cancels pending audio');
  assert.equal(await phone.evaluate(() => qa.actor().rlOn), false);
  console.log('Spatial reload counts, repeated presence, duplicate guns, swap, death, reconnect and rematch passed');
};
