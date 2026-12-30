// node tools/masterycheck.mjs
import assert from 'node:assert/strict';
import { masteryGoal, masteryReport, rewardLabels } from '../public/mastery.js';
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

// Leave the primary at Gold and test the suggested route to two more.
const q = newProgress(), counts = q.wk.slice();
counts[0] = 20;
q.wk[0] = 250; q.wh[0] = 50;
q.wk[1] = 248; q.wh[1] = 47; // three headshots can also cover two kills
q.wk[2] = 246; q.wh[2] = 50;
q.wk[4] = 249; // RPG still locked at level 1
assert.equal(masteryReport(q, counts).summary, 'Try Shotgun for Gold');
q.xp = 150000;
assert.equal(masteryReport(q, counts).summary, 'Try RPG for Gold');
q.wk[4]++;
assert.deepEqual(masteryReport(q, counts).target.goals, [['Gold weapons', 2, 3]]);
assert.equal(masteryReport(q, counts).summary, 'Try Shotgun for Gold');
q.wk[1] = 249; q.wh[1] = 49;
const { earned } = award(q, 150, { kill: { w: 1, head: true } });
assert.equal(earned.filter(e => e.key.endsWith('nebula')).length, 6);
assert.equal(rewardLabels(earned).filter(label => label.includes('Nebula')).length, 1);
assert.ok(rewardLabels(earned).includes('Gold camo · Shotgun'));
assert.equal(q.news.filter(k => k.endsWith('nebula')).length, 6);
const saved = structuredClone(q);
assert.deepEqual(masteryReport(q, counts), {
  heading: 'Weapon mastery', title: 'SMG mastered', summary: 'Next · Gold for Sniper',
  target: { wi: 2, camo: 'gold', goals: [['Kills', 246, 250], ['Headshots', 50, 50]] }
});
assert.deepEqual(q, saved);
q.wk[2] = 250;
q.loadout = [0, 5, 3];
assert.equal(masteryReport(q, counts).target.wi, 5, 'tie follows loadout order');
q.wk.fill(250); q.wh.fill(50);
assert.equal(masteryReport(q, counts).title, 'All free camos complete');
assert.deepEqual(masteryReport(q, counts).target.goals, []);
assert.equal(masteryReport(q, counts).target.camo, 'nebula');

// Gun Game moves on after two kills. The report should follow the gun
// earning the unlock without letting a shared reward or a lower score win.
const ladder = newProgress(), tied = [2, 2, 2, 2, 2, 1];
const earnedCamos = [{ key: 'c2nebula' }, { key: 'c5woodland' }, { key: 'c3crimson' }];
assert.equal(masteryReport(ladder, tied, earnedCamos).target.wi, 3);
assert.equal(masteryReport(ladder, tied, earnedCamos.slice(0, 2)).target.wi, 0);
assert.equal(masteryReport(ladder, ladder.wk, earnedCamos).target.wi, 0);
console.log('Weapon mastery checks passed');
