import test from 'node:test';
import assert from 'node:assert/strict';
import { faceRemoteShot, poseFacing } from '../public/shot-facing.js';

const actor = () => ({ mesh:{userData:{}}, weapon:3, alive:true, remote:true, yaw:0, tyaw:1.6, pitch:.2 });
test('a later snapshot cannot redirect the firing frame or change simulation aim', () => {
  const e = actor(), u = e.mesh.userData;
  faceRemoteShot(e);
  e.tyaw = -.5;
  e.pitch = -.1;
  assert.ok(poseFacing(e, 1/60));
  assert.equal(u.renderYaw, 1.6);
  assert.equal(u.firePitch, .2);
  assert.equal(e.yaw, 0);
  assert.equal(e.pitch, -.1);
  assert.equal(poseFacing(e, 1/60), false);
  assert.equal(u.firePitch, null);
  assert.ok(u.renderYaw > 1 && u.renderYaw < 1.6);
});
test('the next turn takes the short path across the yaw boundary', () => {
  const e = actor(), u = e.mesh.userData;
  e.tyaw = Math.PI-.05;
  faceRemoteShot(e);
  poseFacing(e,1/60);
  e.tyaw = -Math.PI+.05;
  poseFacing(e,1/60);
  assert.ok(u.renderYaw > Math.PI-.05 && u.renderYaw < Math.PI);
});
test('sustained fire does not swing back toward the previous direction', () => {
  for (const hz of [20,30,60,120]) {
    const e = actor(), u = e.mesh.userData;
    for (let i=0;i<hz;i++) {
      if (i < hz/2 && i%6 === 0) faceRemoteShot(e);
      e.yaw += (e.tyaw-e.yaw)*16/hz;
      poseFacing(e,1/hz);
      assert.ok(Math.abs((u.renderYaw ?? e.yaw)-e.tyaw)<.0001);
    }
    assert.equal(u.renderYaw,null);
  }
});
test('a swap, death, drop, seat, knock or host takeover discards queued aim', () => {
  for (const change of [{weapon:0},{alive:false},{drop:{}},{seated:true},{knock:{}},{remote:false}]) {
    const e = actor();
    faceRemoteShot(e);
    Object.assign(e,change);
    assert.equal(poseFacing(e,1/60),false);
    assert.equal(e.mesh.userData.renderYaw,null);
    assert.equal(e.mesh.userData.firePitch,null);
  }
});
