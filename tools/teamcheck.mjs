import assert from 'node:assert/strict';
import test from 'node:test';
import { teamTally } from '../public/team-tally.js';

test('a different seat cannot move earlier kills or earn them again', () => {
  const t = teamTally();
  t.observe('first', 0, 3);
  t.observe('second', 1, 2);
  for (const n of [0, 2, 3, 3]) t.observe('first', 1, n);
  assert.deepEqual(t.total, [3, 2]);
  t.observe('first', 1, 4);
  assert.deepEqual(t.total, [3, 3]);
  assert.deepEqual(teamTally().total, [0, 0]);
});

test('invalid counters and absent seats cannot update a tally', () => {
  const t = teamTally();
  for (const k of [null, 0, -1, 1.25, NaN, Infinity, '3']) t.observe('first', 0, k);
  for (const seat of [undefined, -1, 2, '0']) t.observe('first', seat, 4);
  assert.deepEqual(t.total, [0, 0]);
});

test('replaying or delaying a presence never scores an extra kill', () => {
  const t = teamTally(), expected = [0, 0];
  for (let k = 1; k <= 8; k++) {
    for (let n = 0; n < 12; n++) {
      const id = 'peer' + n, team = (n + k) % 2;
      t.observe(id, team, k);
      expected[team]++;
      t.observe(id, 1 - team, k - 1);
      t.observe(id, team, k);
      assert.deepEqual(t.total, expected);
    }
  }
});

test('a late host keeps departed kills on the original team across multiple takeovers', () => {
  const original = teamTally();
  original.observe('peer1', 1, 3);
  assert.equal(original.history(), undefined);
  original.remember('peer1');
  const next = teamTally();
  next.sync(original.history(), [0, 3]);
  next.observe('peer1', 0, 3);
  next.observe('peer1', 0, 4);
  next.sync(original.history(), [0, 3]);
  assert.deepEqual(next.total, [1, 3]);
  const last = teamTally();
  last.observe('peer1', 0, 4);
  last.sync(next.history(), [1, 3]);
  last.sync(next.history(), [1, 3]);
  assert.deepEqual(last.total, [1, 3]);
});

test('invalid or excessive history is ignored and records are bounded', () => {
  const t = teamTally();
  t.sync([null, ['a', 1, 0], ['peer1', -1, 1], ['peer2', 999, 0], ['peer3', 1, 1], ['peer4', 1, 1]], [1, 1]);
  assert.deepEqual(t.total, [1, 1]);
  for (let i = 0; i < 200; i++) {
    t.observe('test' + i, 1, 1);
    t.remember('test' + i);
  }
  assert.equal(t.history().length, 199);
  const before = [...t.total];
  t.sync([['extra', 2, 0]], [2, 0]);
  assert.deepEqual(t.total, before);
});

test('a full-length 100–99 match can restore every distinct scorer', () => {
  const host = teamTally(), next = teamTally();
  for (let i = 0; i < 199; i++) {
    const id = String(i).padStart(10, '0');
    host.observe(id, i % 2, 1);
    host.remember(id);
  }
  const rows = host.history();
  next.sync(rows, host.total);
  for (const [id, blue] of rows) next.observe(id, blue, 1);
  assert.deepEqual(next.total, [100, 99]);
  assert.equal(next.history().length, 199);
});
