import test from 'node:test';
import assert from 'node:assert/strict';
import { brGun } from '../public/brguns.js';
import { KNIFE } from '../public/config.js';
import { encodeBotKit, decodeBotKit, restoreBotKit } from '../public/botkit.js';

const bot = () => ({
  guns: [brGun(KNIFE), brGun(0, 3, 2), brGun(1, 4, 3), brGun(4, 1, 0)],
  ammo: [1, 0, 3, 1], weapon: 1, frags: 4, heals: { bandage: 1, medkit: 2 },
  res: { light: 11, heavy: 4, shells: 7, rockets: 3 }, landedAt: 75
});
const wire = (b, by = '') => JSON.parse(JSON.stringify(encodeBotKit(b, 90, by)));

test('BR kit roundtrip preserves rarity, attachments, empty mags and every reserve', () => {
  const b = bot(), row = wire(b), kit = decodeBotKit(row, 0);
  for (const key of ['guns', 'ammo', 'weapon', 'frags', 'heals', 'res']) assert.deepEqual(kit[key], b[key]);
  assert.equal(decodeBotKit(wire(b), 0, kit), kit);
  b.ammo[1] = 1;
  assert.equal(decodeBotKit(wire(b), 0, kit).ammo[1], 1);
  assert.equal(kit.ammo[1], 0);
});

test('an empty pack and malformed or mismatched inventories never reuse stale gear', () => {
  const b = bot(), row = wire(b), kit = decodeBotKit(row, 0);
  assert.equal(decodeBotKit(row, 1, kit), null);
  for (const invalid of [null, undefined, {}, row.slice(1), [...row, 0, 30], ...[
    [0, 4], [1, 181], [4, -1], [5, 11], [6, 4], [7, 7], [8, Infinity],
    [9, 'a'.repeat(17)], [10, '1'], [11, 2], [12, 999], [13, 999], [14, KNIFE]
  ].map(([i, n]) => row.with(i, n))]) assert.equal(decodeBotKit(invalid, 0, kit), null);
  const knife = wire({ ...b, guns: [brGun(KNIFE)], weapon: 0 });
  assert.equal(decodeBotKit(knife, KNIFE, kit).guns.length, 1);
});

test('promoted bot resumes current ammo, health and reload without respawn protection', () => {
  const b = bot(), next = { drop: { stage: 'ride' }, protectUntil: 5 };
  restoreBotKit(next, { hp: 31, kit: decodeBotKit(wire(b), 0), rlOn: true, rlAt: 44, rlLen: 2 }, 45);
  assert.equal(next.drop, null);
  assert.equal(next.hp, 31);
  assert.equal(next.protectUntil, 0);
  assert.equal(next.landedAt, 30);
  assert.equal(next.reloading, true);
  assert.equal(next.reloadEnd, 46);
  assert.equal(next.reloadWeapon, 1);
  assert.deepEqual(next.ammo, b.ammo);
  assert.deepEqual(next.res, b.res);
});

test('knock credit resolves against the new roster and survives another handoff', () => {
  const by = { peer: 'b20' }, b = { ...bot(), knock: { hp: 18, by, wname: 'Sniper', head: true } };
  const next = {}, kit = decodeBotKit(wire(b, by.peer), 0);
  restoreBotKit(next, { hp: 0, knock: { hp: 18 }, kit }, 90, id => id === by.peer && by);
  assert.deepEqual(next.knock, b.knock);
  assert.equal(next.knock.by, by);
  assert.deepEqual(wire(next, next.knock.by.peer), wire(b, by.peer));
});

test('legacy peer preserves its stage without granting new weapons or ammo', () => {
  for (const stage of ['ride', 'fall', 'glide']) {
    const b = { guns: [brGun(KNIFE)], drop: { jumpT: .5 } };
    restoreBotKit(b, { hp: 55, drop: { stage } }, 91);
    assert.equal(b.guns.length, 1);
    assert.equal(b.hp, 55);
    assert.equal(b.drop.stage, stage);
    assert.equal(b.drop.jumpT, .5);
  }
});
