import test from 'node:test';
import assert from 'node:assert/strict';
import { movementGrid } from '../public/nearby.js';
import { LAND, SLIDE, movementCue, resetMovement, resetStride, stride } from '../public/strides.js';

const actor = () => ({ alive: true, pos: {x: 0, y: 0, z: 0}, onGround: true });
const platform = { min: {x: 0, z: -1, y: 1}, max: {x: 4, z: 1, y: 2} };
const grid = movementGrid([platform]);

function track(e, speed, hz = 60, seconds = 2) {
  const sounds = [];
  for (let i = 0; i < hz * seconds; i++) {
    const cue = stride(e, speed, 1/hz, grid);
    if (cue) sounds.push(cue);
  }
  return sounds;
}

test('locally simulated bots and remote actors match player distances across frame rates', () => {
  for (const hz of [20, 30, 60, 120]) {
    for (const remote of [true, false]) {
      const e = { ...actor(), remote };
      assert.deepEqual(track(e, 6.6, hz), Array(6).fill(1));
      resetStride(e);
      e.sprint = true;
      assert.deepEqual(track(e, 9.4, hz), Array(7).fill(2));
    }
  }
});

test('remote support includes step edges and rejects a jump apex or empty space', () => {
  const e = { ...actor(), remote: true };
  Object.assign(e.pos, {x: 4.32, y: 2.05});
  assert.equal(track(e, 6).length, 6);
  e.pos.x = 4.5;
  assert.deepEqual(track(e, 6), []);
  e.pos.x = 2;
  e.pos.y = 2.6;
  assert.deepEqual(track(e, 6), []);
  e.pos.y = 1.4;
  assert.deepEqual(track(e, 6), []);
});

test('no step debt on landing, revival, dismount or leaving a slide', () => {
  for (const state of [{slide: .2}, {slideK: .6}, {vehicle: {}}, {seated: true},
    {alive: false}, {knock: {}}, {drop: {}}, {onGround: false}]) {
    const e = { ...actor(), ...state, stepDistance: 1.89 };
    assert.deepEqual(track(e, 8), []);
    assert.equal(e.stepDistance, 0);
    Object.assign(e, { vehicle: null, seated: false, drop: null, knock: null, slide: 0, slideK: 0 }, actor());
    assert.equal(stride(e, 6.6, 0.05), 0);
  }
});

test('ordinary ground and local bots do not query the grid', () => {
  const fail = { at() { throw Error('unexpected lookup'); } };
  const a = actor(), b = { ...actor(), remote: true };
  a.pos.y = 2;
  for (let i = 0; i < 60; i++) for (const e of [a,b]) stride(e, 6, 1/60, fail);
});

test('interpolated presence at 10–30 Hz preserves cadence without extra gear sounds', () => {
  for (const fps of [20, 30, 60, 120]) for (const hz of [10, 15, 30]) {
    for (const speed of [6.6, 9.4]) {
      const e = { ...actor(), remote: true }, cues = [];
      let x = 0;
      for (let frame = 0; frame < fps * 10; frame++) {
        const target = Math.floor(frame * hz / fps) * speed / hz;
        const dx = (target - x) * (1 - Math.pow(0.0001, 1/fps));
        x += dx;
        const cue = stride(e, dx * fps, 1/fps, grid);
        if (cue) cues.push(cue);
      }
      assert.ok(Math.abs(cues.length - x / (speed === 6.6 ? 1.9 : 2.5)) < 2);
      // A sprint can begin with a walking step as the receiver accelerates.
      if (speed === 6.6) assert.ok(cues.every(c => c === 1));
      else assert.ok(cues.slice(1).every(c => c === 2));
    }
  }
});

function receiver() {
  const e = { ...actor(), target: { x: 10, y: 0, z: 0 }, remote: true, slideK: 0 };
  const at = (y, speed = 0, dt = .05, solids = grid) => {
    e.target.y = y;
    return movementCue(e, speed, dt, solids);
  };
  return {e, at};
}

test('a full jump lands once, including low-rate packets held for several frames', () => {
  for (const hz of [20, 60, 120]) {
    const {e, at} = receiver();
    at(0);
    const cues = [];
    for (let i = 0; i < hz; i++) {
      const t = Math.floor(i * 10 / hz) / 10;
      const cue = at(Math.max(0, 8.8 * t - 12 * t * t), 0, 1/hz);
      if (cue) cues.push(cue);
    }
    assert.deepEqual(cues, [LAND]);
    assert.ok(e.impact > .5 && e.impact <= 1);
  }
});

test('stairs, a short hop and walking onto a platform do not sound like a fall', () => {
  const {e, at} = receiver();
  const stairs = movementGrid(Array.from({length: 10}, (_, i) => ({
    min: { x: i, z: -1, y: 0 }, max: { x: i+1, z: 1, y: (i+1)*.3 }
  })));
  for (let i = 9; i >= 0; i--) {
    e.target.x = i + .5;
    assert.notEqual(at((i+1)*.3, 6, .05, stairs), LAND);
  }
  e.target.x = 10;
  for (const y of [0,.2,.3,.4,.5,.5,.45,.4,.3,.2,0]) assert.notEqual(at(y), LAND);
  e.target.x = 2;
  for (let i = 0; i < 10; i++) assert.notEqual(at(2), LAND);
});

test('first sight, disconnect, corrections and stale snapshots cannot manufacture landings', () => {
  for (const interrupt of [({e}) => resetMovement(e), ({at}) => at(1, 55),
    ({at}) => at(6), ({at}) => at(1, 0, 0),
    ({at}) => { for (let i = 0; i < 12; i++) at(1); },
    ({e, at}) => { e.seated = true; at(1); e.seated = false; }]) {
    const r = receiver();
    r.at(0);
    for (let i = 0; i < 10; i++) r.at(1.8 - i * .1);
    interrupt(r);
    assert.equal(r.at(0), 0);
  }
  const { at } = receiver();
  at(0);
  for (let i = 0; i < 8; i++) at(1.4);
  assert.equal(at(0), 0);
  const fresh = receiver();
  for (let i = 12; i >= 0; i--) assert.equal(fresh.at(i * .12), 0);
});

test('slide requires a grounded start, stops on interruption and cannot replay mid-slide', () => {
  for (const state of [{alive:false}, {knock:{}}, {drop:{}}, {seated:true}, {slideK:0}]) {
    const { e, at } = receiver();
    e.slideK = 1;
    assert.equal(at(0, 9), 0);
    e.slideK = 0;
    at(0);
    e.slideK = .8;
    assert.equal(at(0, 0), 0);
    assert.equal(at(0, 9), SLIDE);
    let stops = 0;
    e.scrape = {stop: () => stops++};
    for (let i = 0; i < 8; i++) assert.equal(at(0, 8), 0);
    Object.assign(e, state);
    at(0);
    resetMovement(e);
    assert.equal(stops, 1);
  }
});

test('locally simulated bots use physics and bypass grid queries', () => {
  const b = actor(), fail = { at() { throw Error('unexpected lookup'); } };
  const tick = () => movementCue(b, 0, .05, fail);
  tick();
  b.onGround = false;
  for (let i = 0; i < 10; i++) { b.pos.y = 1.8 - i/10; tick(); }
  b.onGround = true; b.pos.y = 0;
  assert.equal(tick(), LAND);
  assert.equal(tick(), 0);
});
