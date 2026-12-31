import test from 'node:test';
import assert from 'node:assert/strict';
import { PHASES, advanceCircle, damageDue, readStorm, stormRow } from '../public/storm.js';

const shrink = () => ({
  fx: 12, fz: -10, fr: 38, x: 10, z: -8, r: 30, tx: 8, tz: -6, tr: 22,
  waitEnd: 50, shrinkEnd: 60, phase: 2, dps: 8, tick: 55.25, pulse: 110
});
const wire = s => JSON.parse(JSON.stringify(stormRow(s, 55)));
const noPhase = () => assert.fail('early phase change');

test('promotion during shrink follows the original path on a different clock', () => {
  const old = shrink(), next = { fx: -90, fz: 88, fr: 102, phase: 0 };
  assert.deepEqual(wire(old).slice(0, 9), [10, -8, 30, 8, -6, 22, -5, 5, 8]);
  assert.ok(readStorm(next, wire(old), 13, 64));
  for (let i = 0; i < 100; i++) {
    advanceCircle(next, 13 + i / 20, noPhase);
    advanceCircle(old, 55 + i / 20, noPhase);
    for (const key of ['x', 'z', 'r', 'dps', 'phase']) assert.ok(Math.abs(next[key] - old[key]) < 1e-8, key);
  }
  advanceCircle(next, 18, () => next.phase++);
  assert.deepEqual([next.x, next.z, next.r, next.phase], [8, -6, 22, 3]);
});

test('legacy rows preserve every waiting phase and a terminal storm never reopens', () => {
  for (const [i, ph] of PHASES.entries()) {
    const next = {};
    assert.ok(readStorm(next, [1, 2, 100, 3, 4, ph[2] * 2, 10, 20, 3], 400, 64));
    assert.equal(next.phase, i);
    advanceCircle(next, 409, noPhase);
    assert.equal(next.r, 100);
    advanceCircle(next, 415, noPhase);
    assert.equal(next.r, 50 + ph[2]);
    assert.equal(next.dps, ph[3]);
  }
  const closed = wire({ ...shrink(), r: 0, tr: 0, waitEnd: Infinity, shrinkEnd: Infinity, phase: 5, dps: 18 });
  for (const row of [closed, closed.slice(0, 9)]) {
    const s = {};
    assert.ok(readStorm(s, row, 0, 64));
    advanceCircle(s, 3000, noPhase);
    assert.deepEqual([s.phase, s.r, s.dps, s.waitEnd], [5, 0, 18, Infinity]);
  }
});

test('a host update just before the damage frame cannot eat or double the pending tick', () => {
  const s = {}, old = shrink();
  readStorm(s, wire(old), 0, 64);
  assert.equal(damageDue(s, 0.22), false);
  old.pulse++; old.tick += 0.5;
  readStorm(s, stormRow(old, 55.25), 0.25, 64);
  assert.equal(damageDue(s, 0.25), true);
  readStorm(s, stormRow(old, 55.25), 0.25, 64);
  assert.equal(damageDue(s, 0.25), false);
  assert.equal(damageDue(s, 0.749), false);
  assert.equal(damageDue(s, 0.75), true);
  assert.equal(s.pulse, 112);
});

test('ten simulated seconds retain twenty damage pulses across frame rates and handoff', () => {
  for (const fps of [20, 30, 60, 144]) {
    const host = { ...shrink(), pulse: 0, tick: 0.5 }, next = {};
    readStorm(next, stormRow(host, 0), 0, 64);
    for (let i = 1; i <= 10 * fps; i++) {
      const now = i / fps;
      damageDue(host, now);
      if (now < 4.73 && i % 2 === 0) readStorm(next, stormRow(host, now), now, 64);
      damageDue(next, now);
    }
    assert.equal(host.pulse, 20);
    assert.equal(next.pulse, 20);
  }
});

test('invalid data cannot corrupt the circle or index an unknown phase', () => {
  const s = shrink();
  for (const row of [null, [], [1], [NaN, ...wire(s)]]) assert.equal(readStorm(s, row, 1, 64), false);
  assert.deepEqual(s, shrink());
  const row = wire(s); row[9] = 99;
  assert.ok(readStorm(s, row, 1, 64));
  assert.equal(s.phase, 2);
});

test('after a suspended tab wakes, the outstanding tick fires without a burst of old hits', () => {
  const s = {}, host = shrink();
  readStorm(s, wire(host), 3, 64);
  host.pulse += 40; host.tick += 20;
  const fresh = stormRow(host, 75);
  readStorm(s, fresh, 3.05, 64);
  assert.equal(damageDue(s, 3.05), true);
  for (let i = 0; i < 3; i++) {
    readStorm(s, fresh, 3.05, 64);
    assert.equal(damageDue(s, 3.05), false);
  }
  assert.equal(damageDue(s, 3.3), true);
  assert.equal(s.pulse, 151);
});
