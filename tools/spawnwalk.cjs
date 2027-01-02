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
  // Compact landscape gives the heading strip to connection warnings only.
  assert.ok(await guest.isVisible('#compass'));
  assert.ok(await guest.isHidden('#netStatus'));
  await guest.evaluate(() => document.querySelector('#netStatus').classList.remove('connected'));
  assert.ok(await guest.isVisible('#netStatus'));
  assert.ok(await guest.isHidden('#compass'));
  await guest.evaluate(() => document.querySelector('#netStatus').classList.add('connected'));
  await shot('respawn');
  // Walk out while the shooter backs up in the open lane. Synchronize on
  // actual peer snapshots so a delayed relay cannot masquerade as movement.
  await guest.keyboard.down('w');
  await host.keyboard.down('s');
  const pair = [guest,host];
  let positions;
  for (let group=0; group<6; group++) {
    positions = await Promise.all(pair.map(page => page.evaluate(() => {
      for (let i=0; i<6; i++) qa.frame();
      qa.send();
      return [qa.player.pos.x,qa.player.pos.z];
    })));
    await Promise.all(pair.map((page,i) => wait(page, ([x,z]) =>
      qa.other().alive && Math.hypot(qa.other().target.x-x,qa.other().target.z-z)<.02,positions[1-i])));
  }
  await guest.keyboard.up('w');
  await host.keyboard.up('s');
  const [x,z,yaw] = start.slice(4);
  const distance = -(positions[0][0]-x)*Math.sin(yaw) - (positions[0][1]-z)*Math.cos(yaw);
  assert.ok(distance > 3.3, 'Walked forward after respawn: ' + distance);
  assert.ok(Math.hypot(positions[1][0]-lane[0][0],positions[1][1]-lane[0][1]) > 2);
  await wait(host, () => qa.other().deaths === 1 && qa.other().alive);
  await guest.evaluate(() => qa.draw());
  await shot('exit');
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
