// node tools/teammatch.cjs --spawnwalk [--stack]
const assert = require('node:assert/strict');

module.exports = async function spawnWalk(host, guest, wait, map) {
  const shot = async name => {
    if (process.env.CAPTURE_DIR) await guest.screenshot({
      path: process.env.CAPTURE_DIR + '/' + map + '-' + name + '.png', timeout: 60000
    });
  };
  // Stage a clear firing lane on each map. Let the normal weapon, relay and
  // death timer drive the transition instead of injecting damage across walls.
  const lane = await host.evaluate(() => {
    const g = qa.game;
    for (const [x,z] of __spud.SPAWNS) for (const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
      const dir = g.fwdVec(yaw,0);
      const body = qa.player.pos.clone().set(x,0,z);
      const start = body.clone().addScaledVector(dir,-4);
      const end = body.clone().addScaledVector(dir,6);
      if (!g.canStand({pos:end}) || !g.canStand({pos:start})) continue;
      start.y = 1.3;
      if (g.rayWorld(start,dir,11) === 11) return [[x,z,yaw],[end.x,end.z,yaw+Math.PI]];
    }
    throw Error('No open firing lane');
  });
  await Promise.all([host,guest].map((page,i) => page.evaluate(([x,z,yaw]) => {
    qa.advance(45);
    qa.player.pos.set(x,0,z);
    qa.player.vel.set(0,0,0);
    qa.player.yaw = yaw;
    qa.send();
  },lane[i])));
  await Promise.all([host,guest].map((page,i) => wait(page, ([x,z]) =>
    Math.hypot(qa.other().target.x-x,qa.other().target.z-z)<.02,lane[1-i])));
  await guest.evaluate(() => { qa.advance(20); qa.draw(); });
  await host.evaluate(() => {
    qa.advance(20);
    const p = qa.player;
    p.guns[p.weapon] = {...p.guns[p.weapon], spread:0, kick:0};
    p.pitch = -.055;
    __spud.keys.Mouse0 = true;
    qa.advance(24);
    __spud.keys.Mouse0 = false;
    qa.send();
  });
  await wait(guest, () => !qa.player.alive);
  await guest.evaluate(() => {
    qa.advance(33);
    qa.draw();
    qa.send();
  });
  await wait(host, () => !qa.other().alive && qa.player.kills === 1);
  assert.ok(await guest.isVisible('#killcamTag'));
  assert.ok(await guest.evaluate(() => qa.game.camera.position.distanceTo(qa.other().pos) < 7));
  await shot('killcam');
  await guest.evaluate(() => {
    qa.advance(52);
    qa.draw();
    qa.send();
  });
  await wait(host, () => qa.other().alive);
  assert.ok(await guest.isHidden('#killcamTag'));
  assert.ok(await guest.isHidden('#death'));
  const start = await guest.evaluate(() => {
    const {player:p, game:g} = qa;
    return [p.alive, p.hp, g.canStand(p), p.protectUntil > g.now, p.pos.x, p.pos.z, p.yaw];
  });
  assert.deepEqual(start.slice(0,4),[true,100,true,true]);
  await shot('respawn');
  await guest.keyboard.down('w');
  const distance = await guest.evaluate(([x,z,yaw]) => {
    for (let i=0; i<16; i++) qa.frame();
    const p = qa.player;
    qa.send();
    return -(p.pos.x-x)*Math.sin(yaw) - (p.pos.z-z)*Math.cos(yaw);
  }, start.slice(4));
  await guest.keyboard.up('w');
  assert.ok(distance > 1, 'Walked forward after respawn: ' + distance);
  await wait(host, () => qa.other().deaths === 1 && qa.other().alive);
  // Probe the damage boundary at 60 Hz, then model a stationary target
  // taking one 13 HP body hit every 100 ms. No protection extension.
  const timing = await guest.evaluate(() => {
    const {game:g,player:p} = qa;
    const hit = () => __spud.damage(p,13,qa.other());
    for (let i=0; i<120 && g.now<p.protectUntil; i++) {
      hit();
      if (p.hp !== 100) throw Error('Damage before expiry');
      qa.frame();
    }
    hit();
    const first = g.now-p.protectUntil, hp = p.hp;
    for (let i=0; i<7; i++) {
      for (let j=0; j<6; j++) qa.frame();
      hit();
    }
    return {first,hp,dead:!p.alive,lethal:g.now-p.protectUntil};
  });
  assert.ok(timing.first >= 0 && timing.first < .017);
  assert.equal(timing.hp,87);
  assert.ok(timing.dead && Math.abs(timing.lethal-.7)<.018);
  console.log(map,timing);
  console.log(map, 'killcam, peer score, protected respawn and forward travel', distance.toFixed(2));
};
