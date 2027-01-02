import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshLambertMaterial, Object3D, Vector3 } from 'three';
import { gunModel } from '../public/guns.js';
import { fallbackWeapon, idleSoldier, dropModel } from '../public/soldier.js';

function makeRig() {
  const root = new Group(), aim = new Group(), muzzle = new Object3D();
  root.add(aim);
  const old = new Mesh(), gunM = new MeshLambertMaterial();
  aim.add(muzzle,old);
  root.userData = { aim, muzzle, ownGun:[old], gunM, ownMaterials:[gunM],
    supportArm:new Object3D(), supportHand:new Object3D() };
  return root;
}

test('delayed rigs use the shared gun geometry, grip and muzzle on every swap', () => {
  const root=makeRig(), u=root.userData;
  const original=u.ownGun[0];
  for (const id of [0,1,2,3,4,5,0]) {
    for (const suppressed of id < 4 ? [false,true] : [false]) {
      fallbackWeapon(u,id,suppressed,true);
      const m=u.fallbackGun, g=gunModel(id,0,suppressed);
      assert.equal(original.parent,null);
      assert.equal(u.aim.children.length,1);
      assert.equal(m.camo.geometry,g.camo);
      assert.equal(m.camo.material,u.gunM);
      assert.equal(m.pump.visible,!!g.pump);
      assert.equal(m.extra.visible,!!g.mag);
      assert.equal(m.glass.visible,!!g.glass);
      assert.equal(u.muzzle.parent,m.gun);
      assert.ok(u.muzzle.position.equals(g.muzzle));
      if (g.left) assert.ok(u.supportHand.position.equals(g.left.clone().add(m.gun.position)));
      const tip=new Vector3(0,0,u.supportArm.scale.z/2).applyQuaternion(u.supportArm.quaternion).add(u.supportArm.position);
      assert.ok(tip.distanceTo(u.supportHand.position)<1e-6);
      fallbackWeapon(u,id,suppressed,false);
      assert.equal(m.gun.visible,false);
      fallbackWeapon(u,id,suppressed,true);
      assert.equal(m.gun.visible,true);
    }
  }
});

test('lobby hides empty hands and retirement leaves cached parts intact', () => {
  const a=makeRig(), b=makeRig();
  idleSoldier(a,0,null);
  assert.equal(a.userData.fallbackGun.gun.visible,false);
  for (const root of [a,b]) idleSoldier(root,0,1);
  const mesh=b.userData.fallbackGun.camo;
  assert.equal(mesh.geometry,a.userData.fallbackGun.camo.geometry);
  let releases=0;
  mesh.geometry.addEventListener('dispose',()=>releases++);
  a.userData.gunM.addEventListener('dispose',()=>releases++);
  dropModel(a);
  dropModel(a);
  assert.equal(releases,1);
  assert.equal(b.userData.fallbackGun.gun.visible,true);
});
