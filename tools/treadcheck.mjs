import test from 'node:test';
import assert from 'node:assert/strict';
import { movementGrid } from '../public/nearby.js';
import { stairUnder, stepFoot } from '../public/treads.js';

const flight = { x: 0, z: 0, dx: 1, dz: 0, n: 6, rise: 3.2/6, run: .8, y0: 0 };
const treads = Array.from({ length: 6 }, (_, i) => ({
  min: { x: i*.8, y: 0, z: -1 }, max: { x: (i+1)*.8, y: (i+1)*flight.rise, z: 1 }, flight
}));
const grid = movementGrid(treads);
test('restrict contact to stair solids, including the leading edge of the collision radius', () => {
  assert.equal(stairUnder({x:-.37, y:0, z:0}, grid), flight);
  assert.equal(stairUnder({x:-.4, y:0, z:0}, grid), null);
  assert.equal(stairUnder({x:1, y:1, z:1.5}, grid), null);
  assert.equal(stairUnder({x:1, y:3, z:0}, grid), null);
  assert.equal(stairUnder({x:3, y:0, z:0}, grid), null);
  assert.equal(stairUnder({x:1, y:1, z:0}, movementGrid(treads.map(({min,max}) => ({min,max})))), null);
});
test('upper storeys do not attract feet through the floor', () => {
  const high = {...flight, y0:6.4};
  const both = movementGrid([...treads, ...treads.map(b => ({
    flight:high, min:{...b.min, y:6.4}, max:{...b.max, y:6.4+b.max.y}
  }))]);
  assert.equal(stairUnder({x:2,y:1.6,z:0},both),flight);
  assert.equal(stairUnder({x:2,y:8,z:0},both),high);
});
test('same rise and forward reach on all four orientations', () => {
  for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const f = {x:0,y:.14,z:-.25};
    stepFoot(f, {x:dx*.45,y:flight.rise,z:dz*.45}, -dx, -dz, {...flight,dx,dz}, .14);
    assert.ok(f.y > .55 && f.y <= .64);
    assert.ok(f.z <= -.349 && f.x === 0);
  }
});
