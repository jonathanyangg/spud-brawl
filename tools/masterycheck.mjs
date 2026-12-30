// node tools/masterycheck.mjs
import assert from 'node:assert/strict';
import { masteryGoal } from '../public/mastery.js';
import { award, newProgress } from '../public/progress.js';

const p = newProgress();
const kills = p.wk.slice();
p.loadout = [1, 0, 2];
assert.deepEqual(masteryGoal(p, kills), { wi: 1, camo: 'woodland', goals: [['Kills', 0, 10]] });
kills[0] = 3;
p.wk[0] = 9;
assert.equal(masteryGoal(p, kills).camo, 'woodland');
award(p, 100, { kill: { w: 0 } });
assert.deepEqual(masteryGoal(p, kills), { wi: 0, camo: 'desert', goals: [['Kills', 10, 25]] });

p.wk[0] = 180; p.wh[0] = 20;
assert.deepEqual(masteryGoal(p, kills).goals, [['Kills', 150, 150], ['Headshots', 20, 25]]);
p.wh[0] = 25;
assert.equal(masteryGoal(p, kills).camo, 'gold');

// An RPG can reach Gold without any headshots. Nebula counts Gold across weapons.
kills[4] = 4; p.wk[4] = 100;
assert.deepEqual(masteryGoal(p, kills).goals, [['Kills', 100, 150]]);
p.wk[4] = 250;
assert.deepEqual(masteryGoal(p, kills), { wi: 4, camo: 'nebula', goals: [['Gold weapons', 1, 3]] });
for (const i of [0, 1]) { p.wk[i] = 250; p.wh[i] = 50; }
const before = structuredClone(p);
assert.deepEqual(masteryGoal(p, kills).goals, []);
assert.deepEqual(p, before);
console.log('Weapon mastery checks passed');
