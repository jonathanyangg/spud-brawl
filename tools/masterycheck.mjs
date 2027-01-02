// node tools/masterycheck.mjs
import assert from 'node:assert/strict';
import { pendingCamo, ladderHint, matchProgress, playGoal, masteryGoal, masteryReport, rewardLabels } from '../public/mastery.js';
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
const menu = newProgress();
const initial = structuredClone(menu);
for (const mode of ['ffa', 'tdm', 'dom', 'fest', 'zombies'])
  assert.deepEqual(playGoal(menu, mode), masteryReport(menu, menu.wk));
for (const mode of ['br', 'aim']) assert.equal(playGoal(menu, mode), null);
assert.equal(playGoal(menu, 'gungame').target.wi, 3);
assert.equal(playGoal(menu, 'snipe').target.wi, 2);
assert.equal(playGoal(menu, 'moon').target.wi, 5);
assert.deepEqual(menu, initial);
menu.wk[0] = 250; menu.wh[0] = 50;
assert.equal(playGoal(menu, 'ffa').target.wi, 1);
menu.wk[2] = 250; menu.wh[2] = 50;
assert.equal(playGoal(menu, 'snipe'), null);
menu.wk[1] = 250; menu.wh[1] = 50;
assert.equal(playGoal(menu, 'ffa'), null);
assert.equal(playGoal(menu, 'gungame').target.wi, 3);
menu.wk.fill(250); menu.wh.fill(50);
assert.equal(playGoal(menu, 'gungame'), null);
const fresh = newProgress(), zero = fresh.wk.slice();
assert.equal(matchProgress(fresh, 'snipe', zero, zero).summary, 'No Sniper kills this match');
assert.equal(matchProgress(fresh, 'moon', zero, zero).target.wi, 5);
assert.equal(matchProgress(fresh, 'gungame', zero, zero).target.wi, 3);
assert.equal(matchProgress(fresh, 'aim', tied, zero), null);
assert.equal(matchProgress(fresh, 'br', zero, zero), null);
assert.equal(matchProgress(menu, 'ffa', zero, zero), null);
assert.equal(matchProgress(menu, 'ffa', tied, zero).rows.length, 0);
fresh.wk[0] = 155; fresh.wh[0] = 24;
const capped = matchProgress(fresh, 'ffa', [2,0,0,0,0,0], [1,0,0,0,0,0]);
assert.deepEqual(capped.rows, [
  { count: 150, total: 150, previous: 150, text: 'Kills complete' },
  { count: 24, total: 25, previous: 23, text: '1 headshot left' }
]);
fresh.wk[0] = 250; fresh.wh[0] = 50;
const shared = matchProgress(fresh, 'ffa', [1,0,0,0,0,0], zero, [{ key: 'c0gold' }]);
assert.deepEqual(shared.rows, [{ count: 1, total: 3, previous: 0, text: '2 Gold weapons left' }]);
fresh.wk[1] = 250; fresh.wh[1] = 50;
fresh.wk[2] = 250; fresh.wh[2] = 50;
fresh.xp = 80000;
const next = matchProgress(fresh, 'ffa', [2,0,0,0,0,0], zero);
assert.equal(next.target.wi, 3);
assert.equal(next.rows[0].previous, 0);
assert.doesNotMatch(next.summary, /2 kills/);
// A reachable ladder unlock beats a fresh AR track, but never point
// at a different weapon while the player is looking at the pause menu.
const guest = newProgress();
guest.wk[5] = 8;
assert.equal(playGoal(guest, 'gungame').target.wi, 3);
guest.wk[5]++;
assert.equal(playGoal(guest, 'gungame').target.wi, 5);
guest.wk[0] = 148; guest.wh[0] = 22;
assert.equal(playGoal(guest, 'gungame').target.wi, 5);
guest.wh[0]++;
assert.equal(playGoal(guest, 'gungame').target.wi, 0);
assert.equal(playGoal(guest, 'gungame', 3).target.wi, 3);
assert.equal(ladderHint(3), 'Stage 1');
assert.equal(ladderHint(3, 1), '1 kill to SMG');
assert.equal(ladderHint(5, 10), '1 kill to win');
assert.equal(playGoal(guest, 'br', 2).target.wi, 2);
assert.equal(matchProgress(guest, 'br', zero, zero, [], 2).summary, 'No Sniper kills this match');
assert.equal(matchProgress(guest, 'br', [0,1,0,0,0,0], zero, [], 2).target.wi, 1);
assert.equal(playGoal(guest, 'aim', 2), null);
assert.equal(matchProgress(guest, 'gungame', tied, zero).target.wi, 3);
const returning = newProgress();
assert.equal(pendingCamo(returning), null);
returning.news.push('c0woodland', 'c0desert', 'c4woodland');
returning.wk[4] = 10;
assert.equal(pendingCamo(returning), null, 'reject stale badges and level-locked RPG');
returning.wk[0] = 10;
assert.deepEqual(pendingCamo(returning), { wi: 0, camo: 'woodland', key: 'c0woodland' });
returning.wk[0] = 25;
assert.equal(pendingCamo(returning).camo, 'desert');
returning.camo[0] = 'desert';
assert.equal(pendingCamo(returning), null, 'no downgrade to unseen Woodland');
returning.xp = 100000;
assert.equal(pendingCamo(returning).wi, 4, 'can dress a newly available gun outside the loadout');
assert.deepEqual(returning.loadout, [0, 1, 2]);
assert.equal(pendingCamo(newProgress()), null, 'no marker inherited on profile switch');
const mixed = newProgress();
const contributions = (k, pin) => matchProgress(mixed, 'ffa', k, [0,1,0,0,0,0], [], 0, pin).contributions;
const tracked = { wi: 0, camo: 'woodland' };
assert.deepEqual(contributions(zero), []);
mixed.wk[1] = 2;
const shot = { wi: 1, name: 'Shotgun', tally: '2 kills · 1 headshot', camo: 'woodland', next: 'Woodland · 8 kills left' };
assert.deepEqual(contributions([0,2,0,0,0,0], tracked), [shot]);
mixed.wk[0] = 10;
assert.deepEqual(contributions([1,2,0,0,0,0], {wi:0, camo:'desert'}), [shot]);
mixed.wk[1] = mixed.wk[4] = 149;
mixed.wh[1] = 24;
const split = contributions([4,2,0,0,3,0]);
assert.deepEqual(split.map(r => r.next), ['Crimson · 1 kill left', 'Crimson · 1 kill + 1 headshot left']);
mixed.wk[0] = 250; mixed.wh[0] = 50;
assert.equal(contributions([4,2,0,0,0,0])[0].next, 'Nebula · 2 Gold weapons left');
mixed.wk[4] = mixed.wk[1] = 250; mixed.wh[1] = 50;
assert.deepEqual(contributions([4,2,0,0,0,0]).map(r => r.next), ['Mastered', 'Mastered']);
console.log('Weapon mastery checks passed');
