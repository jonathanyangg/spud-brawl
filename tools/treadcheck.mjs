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

test('remote sprint allowance follows uphill velocity, not horizontal speed alone', () => {
  const pos = {x:1, y:1, z:0};
  const run = {x:9.4, z:0};
  assert.equal(stairUnder(pos, grid, run, 6.3), flight);
  assert.equal(stairUnder(pos, grid, {x:9.1, z:1.8}, 6.3), flight);
  assert.equal(stairUnder(pos, grid, {x:-9.4, z:0}, 6.3), null);
  assert.equal(stairUnder(pos, grid, {x:0, z:9.4}, 6.3), null);
  assert.equal(stairUnder(pos, grid, run, 8.8), null);
  assert.equal(stairUnder(pos, grid, {x:30, z:0}, 8.8), null);
  assert.equal(stairUnder({...pos,y:3}, grid, run, 6.3), null);
});

test('the last step only carries onto a solid landing at the flight height', () => {
  const pos = {x:5.3, y:3.12, z:0};
  const landing = { min:{x:4.8, y:2.9, z:-1}, max:{x:7, y:3.2, z:1} };
  const platform = movementGrid([...treads, landing]);
  const run = {x:9, z:0};
  assert.equal(stairUnder(pos, platform, run, 1, flight), flight);
  assert.equal(stairUnder(pos, grid, run, 1, flight), null);
  assert.equal(stairUnder(pos, platform, run, 1), null);
  assert.equal(stairUnder({...pos,y:3.2}, platform, run, 0, flight), null);
  assert.equal(stairUnder(pos, platform, run, -2, flight), null);
  assert.equal(stairUnder(pos, platform, run, 7, flight), null);
  assert.equal(stairUnder({...pos,z:1.2}, platform, run, 1, flight), null);
  assert.equal(stairUnder({...pos,x:6.9}, platform, run, 1, flight), null);
  landing.max.y = 3.4;
  assert.equal(stairUnder(pos, platform, run, 1, flight), null);
});
