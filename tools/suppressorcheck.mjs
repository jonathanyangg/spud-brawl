import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunModel, gunBuild } from '../public/guns.js';

for (const id of [0,1,2,3]) test('Shared suppressor geometry and muzzle for gun '+id, () => {
  for (const detail of [0,1]) {
    const bare = gunModel(id,detail), tip = bare.muzzle.clone();
    const fitted = gunModel(id,detail,true);
    assert.equal(gunModel(id,detail,true),fitted);
    assert.equal(gunModel(id,detail,false),bare);
    assert.equal(fitted.dispose,undefined);
    assert.notEqual(fitted.dark,bare.dark);
    assert.ok(bare.muzzle.equals(tip));
    assert.ok(fitted.muzzle.z < tip.z);
    fitted.dark.computeBoundingBox();
    assert.ok(Math.abs(fitted.dark.boundingBox.min.z-fitted.muzzle.z)<.0002);
    const own = gunBuild(id,detail,['sup']);
    assert.ok(fitted.muzzle.equals(own.muzzle));
    assert.notEqual(fitted.dark,own.dark);
    own.dispose();
  }
});
test('Ignore suppression flags on RPG and knife', () => {
  for (const id of [4,5]) assert.equal(gunModel(id,0,true),gunModel(id,0));
});
