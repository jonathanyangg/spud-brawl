import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIERS, distanceTier } from '../public/quality.js';

for (const [name, { near, far, slow }] of Object.entries(TIERS)) {
  for (const [kind, a, b] of [
    ['soldier', near, far], ['infected', near*.55, far*.55],
    ['stride', slow, slow*2], ['infected stride', slow*.4, slow],
  ]) {
    test(name + ' ' + kind + ' holds detail through small corrections and accepts jumps', () => {
      const pick = (d, last) => distanceTier(d, a, b, last);
      for (const [edge, lower] of [[a, 0], [b, 1]]) {
        assert.equal(pick(edge-.01), lower);
        assert.equal(pick(edge+.01), lower+1);
        for (const previous of [lower, lower+1]) {
          assert.equal(pick(edge-.1, previous), previous);
          assert.equal(pick(edge+.1, previous), previous);
          assert.equal(pick(edge-.61, previous), lower);
          assert.equal(pick(edge+.61, previous), lower+1);
        }
      }
      assert.equal(pick(0, 2), 0);
      assert.equal(pick(100, 0), 2);
    });
  }
}
