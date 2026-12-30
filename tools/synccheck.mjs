import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/progress.js';

const now = 1e12;
const sync = (incoming, cloud) => P.capGain(incoming, cloud, undefined, now, []);
function save(xp, kills, heads) {
  const p = P.newProgress();
  p.xp = xp;
  p.wk.splice(0, kills.length, ...kills);
  p.wh.splice(0, heads.length, ...heads);
  return p;
}

test('a higher XP device preserves previous weapon milestones without adding shared history twice', () => {
  const cloud = save(32000, [250, 8], [50, 3]);
  const device = save(32400, [100, 11], [10, 4]);
  device.camo[1] = 'woodland';
  const before = structuredClone([cloud, device]);
  const { save: merged, capped } = sync(device, cloud);
  assert.equal(capped, false);
  assert.deepEqual(merged.wk.slice(0, 2), [250, 11]);
  assert.deepEqual(merged.wh.slice(0, 2), [50, 4]);
  assert.ok(P.camoUnlocked(merged, 0, 'gold'));
  assert.equal(merged.camo[1], 'woodland');
  assert.deepEqual(sync(device, merged).save, merged);
  assert.deepEqual([cloud, device], before);
});

test('a tied loadout edit can unequip a camo without losing eligibility for Nebula', () => {
  const cloud = save(100000, [250, 250, 250], [50, 50, 50]);
  cloud.camo[0] = 'nebula';
  const device = save(cloud.xp, [250], [50]);
  const merged = sync(device, cloud).save;
  assert.equal(merged.camo[0], 'factory');
  assert.ok(P.camoUnlocked(merged, 0, 'nebula'));
});

test('missing kills on one weapon do not fund unlocks on another', () => {
  const cloud = save(30000, [250], [50]);
  const device = save(30100, [0, 250], [0, 50]);
  device.camo[1] = 'gold';
  const out = sync(device, cloud);
  assert.equal(out.capped, true);
  assert.deepEqual(out.save.wk, cloud.wk);
  assert.deepEqual(out.save.wh, cloud.wh);
  assert.equal(out.save.camo[1], 'factory');
});

test('headshots require new kills on that weapon and counts never regress', () => {
  const cloud = save(30000, [250, 10], [49, 2]);
  const device = save(30100, [250, 11], [50, 0]);
  device.camo[0] = 'gold';
  const out = sync(device, cloud);
  assert.deepEqual(out.save.wh.slice(0, 2), [49, 2]);
  assert.equal(out.save.wk[1], 11);
  assert.equal(out.save.camo[0], 'factory');
});

test('normal updates still progress through a headshot milestone', () => {
  const cloud = save(30000, [250], [49]);
  const device = save(30150, [251], [50]);
  device.camo[0] = 'gold';
  assert.deepEqual(sync(device, cloud).save, device);
});

test('a capped device keeps offline progress and restores cloud milestones without shop grants', () => {
  const cloud = save(30000, [250], [50]);
  cloud.ev = ['frostfest'];
  cloud.matches = 40; cloud.wins = 6;
  const device = save(80000, [0, 280], [0, 60]);
  device.owned = ['cherry'];
  device.camo[0] = 'cherry';
  device.camo[1] = 'gold';
  const r = sync(device, cloud);
  assert.ok(r.capped);
  r.save.ev = P.unionEv(device, cloud); // API combines event looks after applying the cap.
  const restored = P.restoreCapped(device, r.save, []);
  assert.equal(restored.xp, 80000);
  assert.deepEqual(restored.wk.slice(0, 2), [250, 280]);
  assert.equal(restored.camo[0], 'factory');
  assert.equal(restored.camo[1], 'gold');
  assert.deepEqual(restored.ev, ['frostfest']);
  assert.equal(restored.matches, 40);
  assert.equal(restored.wins, 6);
  assert.deepEqual(P.restoreCapped(restored, r.save, []), restored);
});

test('repeated syncs preserve cloud counts and cannot multiply the accepted XP budget', () => {
  let seed = 742;
  const rand = n => Math.floor(((seed = seed * 16807 % 2147483647) / 2147483647) * n);
  const randomSave = () => {
    const p = P.newProgress();
    p.wk = p.wk.map(() => rand(300));
    p.wh = p.wk.map(n => rand(n + 1));
    p.matches = rand(200);
    p.wins = rand(p.matches + 1);
    return p;
  };
  for (let i = 0; i < 1000; i++) {
    const a = randomSave(), b = randomSave();
    a.xp = rand(500000);
    b.xp = a.xp + rand(60000);
    const result = sync(b, a);
    const p = result.save;
    const accepted = p.xp - a.xp;
    assert.ok(accepted >= 0 && accepted <= P.SYNC_XP.max);
    let extra = 0;
    for (let w = 0; w < p.wk.length; w++) {
      const kills = p.wk[w] - a.wk[w], heads = p.wh[w] - a.wh[w];
      assert.ok(kills >= 0 && heads >= 0 && heads <= kills);
      extra += kills;
      for (const [id] of P.CAMOS) {
        if (P.camoUnlocked(a, w, id)) assert.ok(P.camoUnlocked(p, w, id));
      }
    }
    assert.ok(extra * P.XP.kill <= accepted);
    assert.ok(p.matches >= a.matches && p.wins >= a.wins);
    const retry = P.capGain(b, p, result.at, now, []);
    assert.deepEqual(retry.save, p);
  }
});

test('deferred weapon progress catches up across multiple capped syncs exactly once', () => {
  const device = save(75000, [400, 300], [70, 30]);
  device.camo[0] = 'gold';
  let r = sync(device, null);
  assert.equal(r.save.xp, 30000);
  assert.equal(r.save.wk[0], 0);
  for (const elapsed of [0, 60, 120]) {
    r = P.capGain(device, r.save, r.at, now + elapsed * 60000, [], r.deferred);
    assert.equal(r.save.xp, Math.min(device.xp, 30000 * (1 + elapsed / 60)));
    assert.equal(r.save.wk[0], elapsed < 120 ? 0 : 400);
  }
  assert.equal(r.capped, false);
  assert.equal(r.deferred, undefined);
  assert.deepEqual(r.save, device);
  assert.deepEqual(P.capGain(device, r.save, r.at, now + 7200000, []).save, device);
});

test('deferred XP cannot be spent on another weapon or supplied by local storage', () => {
  const first = sync(save(40000, [400], [50]), null);
  const other = save(40000, [0, 400], [0, 50]);
  other.deferred = { xp: 30000, wk: other.wk };
  assert.equal(P.loadProgress(JSON.stringify(other)).deferred, undefined);
  const r = P.capGain(other, first.save, first.at, now + 3600000, [], first.deferred);
  assert.equal(r.capped, true);
  assert.equal(r.save.wk[1], 0);
  assert.equal(r.deferred, undefined);
});

test('no unused credit goes to impossible kill counts', () => {
  const result = sync(save(40000, [401], [0]), null);
  assert.equal(result.deferred, undefined);
  assert.equal(result.save.wk[0], 0);
});

test('Zombies saves at every kill converge to one end-of-run save without discounted cloud kills', () => {
  for (const reset of [1, 3, 10]) {
    const device = P.newProgress();
    let r = { save: null };
    const upload = () => P.capGain(structuredClone(device), r.save, r.at, now, [], r.deferred);
    for (let i = 0; i < 10; i++) {
      const streak = Math.min(i % reset, 5);
      const xp = Math.round((P.XP.kill + P.XP.streak * streak) * P.ZOMBIE_XP_SCALE);
      P.award(device, xp, { kill: { w: 1, head: false } });
      r = upload();
      assert.ok(r.save.wk[1] * P.XP.kill <= r.save.xp);
      const retry = upload();
      assert.deepEqual(retry.save, r.save);
      assert.deepEqual(retry.deferred, r.deferred);
    }
    if (reset === 1) {
      assert.equal(r.save.xp, 400);
      assert.equal(r.save.wk[1], 0);
      assert.equal(r.deferred.xp, 400);
    }
    P.award(device, P.XP.match + 60 * 10, { match: true });
    device.camo[1] = 'woodland';
    r = upload();
    assert.equal(r.deferred, undefined);
    assert.equal(r.save.wk[1], 10);
    assert.equal(r.save.camo[1], 'woodland');
    assert.deepEqual(r.save, sync(device, null).save);
  }
});

test('a partial Zombie streak cannot fund another gun or invent credit', () => {
  const first = sync(save(400, [10], [2]), null);
  assert.equal(first.deferred.xp, 400);
  const other = P.capGain(save(1000, [0, 10], [0, 2]), first.save, first.at, now, [], first.deferred);
  assert.equal(other.save.wk[1], 0);
  assert.equal(other.deferred.xp, 600);
  assert.equal(sync(save(399, [10], [0]), null).deferred, undefined);
});

test('mixed uploads cannot spend any part of the same XP twice', () => {
  let seed = 615, r = { save: P.newProgress() };
  const rand = n => Math.floor(((seed = seed * 16807 % 2147483647) / 2147483647) * n);
  for (let i = 0; i < 2000; i++) {
    const device = structuredClone(r.save);
    const w = rand(3), kills = rand(12);
    device.wk[w] += kills;
    device.xp += rand(4) === 0 ? 0 : kills * [39, 40, 80, 100, 140][rand(5)];
    if (rand(4) === 0) device.wk[rand(3)] = 0;
    const before = r;
    r = P.capGain(device, before.save, before.at, now + i * 15000, [], before.deferred);
    const accepted = r.save.xp - before.save.xp;
    const cost = r.save.wk.reduce((n, k, j) => n + (k - before.save.wk[j]) * P.XP.kill, 0);
    assert.ok(cost + (r.deferred?.xp || 0) <= accepted + (before.deferred?.xp || 0));
    assert.ok(r.save.wk.every((n, j) => n >= before.save.wk[j]));
  }
});

test('a throttled Zombie upload retains only admitted XP until the wave bonus pays full price', () => {
  const device = save(400, [10], [0]);
  let r = P.capGain(device, P.newProgress(), now - 10000, now, []);
  assert.equal(r.save.xp, 100);
  assert.equal(r.deferred?.xp, 100);
  assert.equal(r.save.wk[0], 0);
  r = P.capGain(device, r.save, r.at, now + 30000, [], r.deferred);
  assert.equal(r.deferred?.xp, 400);
  assert.equal(r.save.wk[0], 0);
  device.xp += 600;
  r = P.capGain(device, r.save, r.at, now + 90000, [], r.deferred);
  assert.equal(r.save.wk[0], 10);
  assert.equal(r.deferred, undefined);
  assert.equal(P.capGain(save(399, [10], [0]), P.newProgress(), now - 10000, now, []).deferred, undefined);
});
