import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Object3D, Vector3, PerspectiveCamera } from 'three';
import { initEffects, clearEffects, updateEffects, streak, puff } from '../public/effects.js';

const scene = new Scene(), camera = new PerspectiveCamera();
initEffects(scene);
const [puffs, rays] = scene.children.map(o => o.geometry);
const a = new Vector3(1,0,-4), b = new Vector3(4,0,-4);
const actor = () => ({
  alive:true, remote:true, weapon:0,
  mesh:{ visible:true, userData:{ muzzle:new Object3D() } }
});
const draw = dt => updateEffects(dt,0,camera);
test('one flash per pellet group, sampled at the posed muzzle on a slow frame', () => {
  clearEffects();
  const e = actor();
  for (let i=0;i<8;i++) streak(a,b,false,e,i===0);
  e.mesh.userData.muzzle.position.set(2,0,-4);
  draw(.06);
  assert.equal(rays.instanceCount,8);
  assert.equal(puffs.instanceCount,2);
  assert.equal(puffs.attributes.aPos.getX(0),2);
  assert.equal(puffs.attributes.aPos.getX(1),2);
  e.mesh.userData.muzzle.position.x = 3;
  draw(.01);
  assert.equal(puffs.attributes.aPos.getX(0),2);
  draw(.05);
  assert.equal(puffs.instanceCount,0);
  assert.equal(rays.instanceCount,0);
});
test('suppression follows the firing packet or local bot kit, separate from subsonic ammunition', () => {
  for (const remote of [true,false]) {
    for (const sup of [true,false]) {
      clearEffects();
      const e = {...actor(),remote,su:remote && sup,hush:true,guns:[{sup}]};
      streak(a,b,false,e);
      e.su = e.guns[0].sup = !sup;
      draw(1/60);
      assert.equal(puffs.instanceCount,sup ? 0 : 2);
      assert.equal(rays.instanceCount,1);
      assert.equal(rays.attributes.aCol.getW(0)<.4,sup);
    }
  }
});
test('no double flash in first person or ghost flashes after swap, death, hide or clear', () => {
  clearEffects();
  streak(a,b,true);
  for (const change of [{weapon:2},{alive:false},{mesh:{visible:false}}]) {
    const e = actor();
    streak(a,b,false,e);
    Object.assign(e,change);
  }
  draw(.01);
  assert.equal(puffs.instanceCount,0);
  streak(a,b,false,actor());
  clearEffects();
  draw(.01);
  assert.equal(puffs.instanceCount,0);
  assert.equal(rays.instanceCount,0);
});
test('expired flashes leave room for smoke even after the ring wraps', () => {
  clearEffects();
  puff(a,{life:2});
  const e = actor();
  for (let i=0;i<12;i++) {
    for (let j=0;j<11;j++) streak(a,b,false,e);
    draw(.01);
    assert.equal(puffs.instanceCount,23);
    draw(.08);
    assert.equal(puffs.instanceCount,1);
  }
});
test('full pool rotates replacements and can be reused after clearing', () => {
  clearEffects();
  for (let i=0;i<440;i++) puff(new Vector3(i,0,-4));
  draw(0);
  assert.equal(puffs.instanceCount,220);
  const positions = Array.from({length:220},(_,i)=>puffs.attributes.aPos.getX(i));
  assert.equal(Math.min(...positions),220);
  assert.equal(Math.max(...positions),439);
  clearEffects();
  streak(a,b,false,actor());
  draw(.01);
  assert.equal(puffs.instanceCount,2);
});
