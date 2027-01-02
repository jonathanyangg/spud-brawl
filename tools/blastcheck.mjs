import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Scene, PerspectiveCamera } from 'three';
import { blastCover, blockedStep, plumeWalls } from '../public/cover.js';
import { boxes } from '../public/kit.js';
import { initEffects, clearEffects, boom, updateEffects, puff } from '../public/effects.js';

const pos = new Vector3(0,.18,0);
const box = (x,y,z,w,h,d) => ({min:new Vector3(x,y,z),max:new Vector3(x+w,y+h,z+d)});
const panel = box(.15,0,-1,.04,3,2);
test('blast uses nearby panels, skips floor and distant boxes, preserves openings', () => {
  boxes.splice(0,boxes.length,panel,box(-5,-1,-5,10,1,10),box(12,0,-1,1,2,2));
  const cover = blastCover(pos,0);
  assert.deepEqual(cover.walls,[panel]);
  assert.equal(cover.right,.15);
  assert.equal(cover.radius,.15);
  assert.ok(blockedStep(cover.walls,pos,.9,0,0));
  assert.ok(!blockedStep(cover.walls,pos,-.9,0,0));
  const door = pos.clone().setZ(1.5);
  assert.ok(!blockedStep(cover.walls,door,.9,0,0));
  assert.ok(blastCover(door,0).right > 10);
  assert.ok(!blockedStep(cover.walls,pos.clone().setY(4),.9,0,0));
});
test('smoke and sparks stay inside thin walls at multiple update rates and release bounds on reuse', t => {
  const scene = new Scene(), camera = new PerspectiveCamera();
  initEffects(scene);
  // Seed 10 sends a spark under a panel in the 30 Hz pass.
  let seed = 10;
  t.mock.method(Math, 'random', () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296));
  const [cloud,rays,mark] = scene.children;
  const {aPos,aBounds} = cloud.geometry.attributes;
  boxes.splice(0,boxes.length,panel,box(-.19,0,-1,.04,3,2),box(-1,0,.15,2,3,.04),box(-1,0,-.19,2,3,.04));
  for (const hz of [20,30,60,120]) {
    clearEffects();
    boom(pos);
    for (let i=0;i<hz;i++) {
      updateEffects(1/hz,i/hz,camera);
      for (const [mesh,attr] of [[cloud,aPos],[rays,rays.geometry.attributes.aA],[rays,rays.geometry.attributes.aB]]) {
        for (let j=0;j<mesh.geometry.instanceCount;j++) {
          if (mesh === rays) assert.ok(attr.getY(j) >= 0);
          assert.ok(Math.abs(attr.getX(j))<=.151 && Math.abs(attr.getZ(j))<=.151);
        }
      }
    }
    assert.ok(cloud.geometry.instanceCount>=17);
    assert.ok(Math.abs(aBounds.getX(0)+.15)<.001);
  }
  assert.ok(mark.scale.x<=.301);
  clearEffects();
  puff(pos);
  updateEffects(.01,0,camera);
  assert.equal(cloud.geometry.instanceCount,1);
  assert.ok(aBounds.getX(0)<-10);
});
test('drag bounds exclude unreachable walls and keep thin panels on either axis', () => {
  const p = {x:0,z:0,vx:4,vz:-8,drag:4,life:2};
  const side = box(1,0,-2,.01,2,2), far = box(1.01,0,-2,1,2,2);
  const end = box(0,0,-2.01,1,2,.01);
  const walls = [side,far,end], out = [];
  assert.deepEqual(plumeWalls(p,walls,out),[side,end]);
  p.life = .1;
  assert.equal(plumeWalls(p,walls,out),null);
  assert.equal(out.length,0);
  p.drag = 0;
  p.life = 1;
  assert.deepEqual(plumeWalls(p,walls,out),walls);
});
test('a moving vehicle remains in the collision list as it enters a plume', () => {
  const vehicle = {...box(5,0,-1,2,2,2),dyn:true};
  const p = {x:0,y:1,z:0,vx:1,vz:0,life:2,drag:4};
  const near = plumeWalls(p,[vehicle],[]);
  assert.deepEqual(near,[vehicle]);
  assert.ok(!blockedStep(near,p,.2,0,0));
  vehicle.min.x = .15;
  vehicle.max.x = 2.15;
  assert.ok(blockedStep(near,p,.2,0,0));
});
