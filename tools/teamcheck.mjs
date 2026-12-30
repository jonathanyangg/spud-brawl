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
