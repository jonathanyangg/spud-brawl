// Self-checks: progression and economy logic (pure), then the relay (starts the server on a spare port and drives it
// with raw sockets), then /api with no env vars, with Stripe only, and against a mock Supabase; then a headless browser.
import { spawn } from 'node:child_process';
import { createServer, get as httpGet } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import Stripe from 'stripe';
import * as P from './public/progress.js';
import * as E from './public/economy.js';
import { buildNav, navToward } from './public/nav.js';
import { AMMO_OF, RARITY, WEAPONS, WNAMES } from './public/config.js';
import { ATTACH, SLOTS, attachFits, withPart } from './public/attachments.js';
import { check as balance } from './tools/balance.mjs';
import { BUILDS, brGun, gunTitle, nextPart, packGun, partsOf, unpackGun } from './public/brguns.js';

// ---------- progression ----------
{
  // level math
  assert.deepEqual(P.levelInfo(0), { level: 1, into: 0, need: 600 });
  assert.deepEqual(P.levelInfo(599), { level: 1, into: 599, need: 600 });
  assert.deepEqual(P.levelInfo(600), { level: 2, into: 0, need: 800 });
  assert.deepEqual(P.levelInfo(600 + 800 + 5), { level: 3, into: 5, need: 1000 });
  let total = 0; for (let l = 1; l < P.MAX_LEVEL; l++) total += P.xpToNext(l);
  assert.equal(P.levelInfo(total - 1).level, P.MAX_LEVEL - 1);
  assert.deepEqual(P.levelInfo(total), { level: P.MAX_LEVEL, into: 0, need: 0 }, 'max level');
  assert.equal(P.levelInfo(1e12).level, P.MAX_LEVEL, 'capped');
  const xpFor = lv => { let x = 0; for (let l = 1; l < lv; l++) x += P.xpToNext(l); return x; };

  // uniforms unlock by level
  const p = P.newProgress();
  assert.ok(P.uniformUnlocked(p, 'olive')); assert.ok(!P.uniformUnlocked(p, 'woodland'));
  assert.ok(!P.uniformUnlocked(p, 'factory'), 'factory is a gun look, not a uniform');
  assert.ok(!P.uniformUnlocked(p, 'nope'));
  p.xp = xpFor(3); assert.ok(P.uniformUnlocked(p, 'woodland')); assert.ok(!P.uniformUnlocked(p, 'desert'));

  // award: XP, level-ups, kill counts, unlock labels, fresh count
  const q = P.newProgress();
  let r = P.award(q, 100, { kill: { w: 0, head: true } });
  assert.equal(q.xp, 100); assert.deepEqual(q.wk, [1, 0, 0, 0, 0, 0]); assert.deepEqual(q.wh, [1, 0, 0, 0, 0, 0]);
  assert.equal(r.levelUp, null); assert.deepEqual(r.unlocks, []);
  r = P.award(q, 3000, { match: true, win: true });
  assert.equal(r.levelUp, P.level(q)); assert.ok(r.levelUp >= 4);
  assert.ok(r.unlocks.includes('Woodland uniform') && r.unlocks.includes('Extended mag'), r.unlocks.join());
  assert.equal(q.fresh, r.unlocks.length); assert.equal(q.matches, 1); assert.equal(q.wins, 1);
  // each new thing is marked until you look at it, and the marks survive a reload; made-up ones don't
  assert.ok(P.isNew(q, 'uwoodland') && q.news.includes(P.partKey('ext', 0)) && P.newsFor(q, 0).map(k => P.newsName(q, k)).includes('Extended mag'));
  const nw = P.loadProgress(JSON.stringify({ ...q, news: [...q.news, 'ugold', 'junk', q.news[0]] })); assert.deepEqual([nw.news, nw.fresh], [q.news, q.fresh]);
  assert.ok(P.looked(nw, 'uwoodland')); assert.ok(!P.looked(nw, 'uwoodland')); assert.ok(!P.isNew(nw, 'uwoodland')); assert.equal(nw.fresh, q.fresh - 1);
  assert.deepEqual([P.loadProgress(JSON.stringify({ fresh: 5 })).fresh, P.newsFor(P.newProgress(), 0)], [0, []], 'an old save has a count but no names');
  P.award(q, 50, { kill: { w: WEAPONS.length, head: false } }); assert.deepEqual(q.wk, [1, 0, 0, 0, 0, 0], 'frag kills count toward no gun');
  P.award(q, -500); assert.equal(q.xp, 3150, 'negative XP is ignored');

  // camos unlock per gun by kills and headshots
  const c = P.newProgress();
  assert.ok(P.camoUnlocked(c, 1, 'factory')); assert.ok(!P.camoUnlocked(c, 1, 'woodland'));
  for (let i = 0; i < 9; i++) P.award(c, 0, { kill: { w: 1 } });
  r = P.award(c, 0, { kill: { w: 1 } });
  assert.deepEqual(r.unlocks, ['Woodland camo \u00b7 Shotgun']);
  assert.deepEqual(r.earned, [{ key: 'c1woodland', label: r.unlocks[0] }], 'match reward identifies the weapon without parsing its label');
  assert.ok(P.camoUnlocked(c, 1, 'woodland')); assert.ok(!P.camoUnlocked(c, 0, 'woodland'), 'per gun');
  c.wk[1] = 150; c.wh[1] = 24; assert.ok(!P.camoUnlocked(c, 1, 'crimson')); assert.equal(P.camoNeed(c, 1, 'crimson'), '24/25 headshots');
  c.wh[1] = 25; assert.ok(P.camoUnlocked(c, 1, 'crimson'));
  assert.equal(P.camoNeed(c, 1, 'gold'), '150/250 kills, 25/50 headshots');
  c.wk = [250, 250, 250, 0, 0, 0]; c.wh = [50, 50, 49, 0, 0, 0];
  assert.ok(P.camoUnlocked(c, 0, 'gold')); assert.ok(!P.camoUnlocked(c, 0, 'nebula'), 'nebula needs gold on three');
  c.wh[2] = 50; assert.ok(P.camoUnlocked(c, 0, 'nebula'));
  c.wk[4] = 250; assert.ok(P.camoUnlocked(c, 4, 'gold'), 'RPG gold needs no headshots'); assert.equal(P.camoNeed(c, 4, 'crimson'), '');

  // loading saves: good ones round-trip, bad values are dropped
  const good = P.newProgress(); good.xp = xpFor(20); good.wk = [300, 300, 300]; good.wh = [60, 60, 60];
  good.wk.push(0, 0, 0); good.wh.push(0, 0, 0);
  good.uniform = 'night'; good.camo = ['nebula', 'gold', 'tiger', 'factory', 'factory', 'factory']; good.att = [['ext', 'laser'], ['fast'], [], [], [], []];
  good.loadout = [3, 4, 5]; good.nade = 'flash'; good.bestAim = 31;
  assert.deepEqual(P.loadProgress(JSON.stringify(good)), good, 'round trip (nebula on gun 0 included)');
  for (const raw of [null, '', 'garbage{', '42', 'null', '[]', '"x"']) assert.deepEqual(P.loadProgress(raw), P.newProgress(), `bad save ${raw}`);
  const bad = P.loadProgress(JSON.stringify({
    xp: -5, matches: 'lots', wins: 1.7, fresh: Infinity, wk: [5, -1, 'x'], wh: { 0: 3 },
    uniform: 'gold', camo: ['desert', '__proto__', 'nope'], att: [['sup', 'sup', 'ext', 'laser', 'zzz'], 'ext', null],
  }));
  assert.equal(bad.xp, 0); assert.equal(bad.matches, 0); assert.equal(bad.wins, 1); assert.equal(bad.fresh, 0);
  assert.deepEqual(bad.wk, [5, 0, 0, 0, 0, 0]); assert.deepEqual(bad.wh, [3, 0, 0, 0, 0, 0]);
  assert.equal(bad.uniform, 'olive', 'locked uniform dropped'); assert.deepEqual(bad.camo, P.newProgress().camo, 'locked and unknown camos dropped');
  assert.deepEqual(bad.att, P.newProgress().att, 'locked attachments dropped at level 1');
  const lo = P.loadProgress(JSON.stringify({ loadout: [4, 3, 3, 9, 'x', 5, 0], nade: 'flash' }));
  assert.deepEqual(lo.loadout, [3, 5, 0], 'RPG locked at level 1, dupes and junk dropped, max 3'); assert.equal(lo.nade, 'frag', 'flashbang locked at level 1');
  assert.deepEqual(P.loadProgress('{"loadout":[]}').loadout, [0, 1, 2], 'empty loadout falls back');
  const hi = P.loadProgress(JSON.stringify({ xp: xpFor(16), att: [['sup', 'sup', 'ext', 'laser', 'zzz'], 'ext', ['toString']] }));
  assert.deepEqual(hi.att.slice(0, 3), [['sup', 'ext'], [], []], 'deduped, unknown dropped, max 2 without kills');
  const knifeAtt = P.loadProgress(JSON.stringify({ xp: xpFor(16), att: [[], [], [], [], ['ext'], ['sup']] }));
  assert.deepEqual(knifeAtt.att[4], []); assert.deepEqual(knifeAtt.att[5], [], 'RPG and knife take no attachments');

  // attachment mods: applied to a copy, never to WEAPONS
  const m = P.newProgress(); m.xp = xpFor(16);
  m.att = [['ext', 'fast'], ['laser', 'sup'], [], [], [], []]; // an older save: ext and fast now share the magazine slot
  const g = P.loadoutWeapons(m);
  assert.equal(g[0].mag, 45); assert.ok(Math.abs(g[0].reload - 1.6 * 1.15) < 1e-9); assert.deepEqual(g[0].att, ['ext'], 'the first of the two stays');
  assert.deepEqual(P.loadProgress(JSON.stringify(m)).att[0], ['ext'], 'and the save loads that way');
  assert.equal(g[1].hipK, 0.7); assert.equal(g[1].sup, true); assert.ok(Math.abs(g[1].range - 30 * 0.8) < 1e-9);
  assert.deepEqual(g[2], { ...WEAPONS[2], att: [] }, 'a gun without parts is the plain gun'); assert.notEqual(g[2], WEAPONS[2]);
  assert.equal(WEAPONS[0].mag, 30); assert.equal(WEAPONS[1].sup, undefined, 'WEAPONS untouched');
  const k = P.newProgress(); k.loadout = [5, 3]; assert.deepEqual(P.loadoutWeapons(k).map(w => w.name), ['Knife', 'AR'], 'loadout order');
  m.xp = 0; assert.equal(P.loadoutWeapons(m)[0].mag, 30, 'locked attachments do nothing');

  // parts are earned on each gun by itself, and so is how many it carries
  const e = P.newProgress(); e.wk[3] = 354; e.wh[3] = 50;
  assert.ok(!P.attachUnlocked(e, 'brake', 3)); assert.deepEqual(P.attachNeed(e, 'brake', 3), { text: 'Get 355 kills and 50 headshots with the AR', short: '354/355 kills, 50/50 headshots', done: 404 / 405 });
  assert.equal(P.attachNeed(e, 'sup', 3).text, 'Reach level 12');
  assert.deepEqual(P.award(e, 0, { kill: { w: 3 } }).unlocks, ['Muzzle brake \u00b7 AR']);
  assert.ok(P.attachUnlocked(e, 'brake', 3)); assert.ok(!P.attachUnlocked(e, 'brake', 0), 'only on that gun'); assert.ok(!P.attachUnlocked(e, 'choke', 3), 'a shotgun part');
  assert.equal(P.carryMax(e, 3), 4); assert.equal(P.carryMax(e, 0), 2); assert.deepEqual(P.carryNext(e, 3), [5, 500]); e.wk[3] = 499;
  assert.ok(P.award(e, 0, { kill: { w: 3 } }).unlocks.includes('AR carries 5 parts')); assert.equal(P.carryNext(e, 3), undefined);
  e.att[3] = ['brake', 'comp', 'long', 'holo', 'tac', 'vert', 'light']; assert.deepEqual(P.armedWeapon(e, 3).att, ['brake', 'long', 'holo', 'tac', 'vert'], 'one per slot, five at most');
  assert.deepEqual(withPart(['brake', 'long'], 'comp'), ['long', 'comp'], 'a part takes the place of the one in its slot');
  // the table: every part has a slot and a rule, the ladder has no long gaps, and the numbers are fair
  for (const [id, a] of Object.entries(ATTACH)) assert.ok(SLOTS.some(([s]) => s === a.slot) && (a.unlock.level || a.unlock.kills) && a.desc, id);
  for (let i = 0; i < 4; i++) { const at = Object.keys(ATTACH).filter(a => attachFits(a, i) && ATTACH[a].unlock.kills).map(a => ATTACH[a].unlock.kills).sort((x, y) => x - y); assert.ok(at.length >= 10 && at.every((k, j) => k - (at[j - 1] || 0) <= 130 && k !== at[j - 1]), `${WEAPONS[i].name}: ${at}`); }
  assert.deepEqual(balance().bad, [], 'attachment balance (node tools/balance.mjs for the full list)');

  // premium looks: never by level or kills, only when the server says you own them
  const rich = P.newProgress(); rich.xp = 1e9; rich.wk.fill(1e6); rich.wh.fill(1e6);
  for (const id in P.PREMIUM) {
    assert.ok(P.LOOKS[id], `${id} has a look`);
    assert.ok(!P.uniformUnlocked(rich, id) && !P.camoUnlocked(rich, 0, id), `${id} does not unlock by playing`);
    assert.ok(!P.UNIFORMS.some(u => u[0] === id) && !P.CAMOS.some(c => c[0] === id), `${id} is not in the free lists`);
  }
  P.setOwned(rich, ['hazard', 'cherry', 'bogus', 'hazard', '__proto__']);
  assert.deepEqual(rich.owned, ['hazard', 'cherry'], 'unknown and duplicate ids dropped');
  assert.ok(P.uniformUnlocked(rich, 'hazard')); assert.ok(!P.uniformUnlocked(rich, 'cherry'), 'a camo is not a uniform');
  assert.ok(WEAPONS.every((w, i) => P.camoUnlocked(rich, i, 'cherry')), 'a bought camo fits every weapon');
  assert.ok(!P.camoUnlocked(rich, 0, 'hazard')); assert.equal(P.camoNeed(rich, 0, 'cherry'), '');
  rich.uniform = 'hazard'; rich.camo[2] = 'cherry';
  const back = P.loadProgress(JSON.stringify(rich));
  assert.equal(back.uniform, 'hazard'); assert.equal(back.camo[2], 'cherry'); assert.deepEqual(back.owned, ['hazard', 'cherry'], 'local cache round-trips');
  const srv = P.loadProgress(JSON.stringify({ ...rich, owned: ['hazard', 'cherry', 'toxic'] }), ['cherry']);
  assert.deepEqual(srv.owned, ['cherry'], 'the owned argument (the server) beats the save'); assert.equal(srv.uniform, 'olive'); assert.equal(srv.camo[2], 'cherry');
  assert.deepEqual(P.loadProgress('garbage', ['toxic']).owned, ['toxic']);
  P.setOwned(rich, []);
  assert.equal(rich.uniform, 'olive', 'unowned uniform taken off'); assert.equal(rich.camo[2], 'factory', 'unowned camo taken off');
  assert.equal(rich.camo[0], 'factory');

  // cloud save merge: more XP wins, ties keep the first (the incoming edit)
  const lo2 = { xp: 5 }, hi2 = { xp: 9 }, tie = { xp: 9 };
  assert.equal(P.mergeProgress(lo2, hi2), hi2); assert.equal(P.mergeProgress(hi2, lo2), hi2); assert.equal(P.mergeProgress(tie, hi2), tie);

  // cloud XP cap: a bucket of SYNC_XP.perMin a minute, up to SYNC_XP.max
  const MIN = 60000, T = 1e12, { perMin, max } = P.SYNC_XP;
  const saveOf = (xp, kills = 0, extra = {}) => { const s = P.newProgress(); s.xp = xp; s.wk[0] = kills; return Object.assign(s, extra); };
  let cg = P.capGain(saveOf(1000, 5), null, undefined, T);
  assert.equal(cg.capped, false, 'a normal first sync goes through'); assert.equal(cg.save.xp, 1000);
  cg = P.capGain(saveOf(10_000_000, 99999), null, undefined, T);
  assert.equal(cg.capped, true); assert.equal(cg.save.xp, max, 'a first sync gets one full bucket'); assert.equal(cg.save.wk[0], 0, 'kills past what the XP allows are not taken');
  assert.equal(cg.at, T, 'and the bucket is empty after');
  cg = P.capGain(saveOf(max + 10 * perMin), saveOf(max), T, T + 10 * MIN);
  assert.equal(cg.capped, false, 'ten minutes of play at the cap rate gets in'); assert.equal(cg.at, T + 10 * MIN);
  cg = P.capGain(saveOf(max + 20 * perMin), saveOf(max), T, T + 10 * MIN);
  assert.equal(cg.save.xp, max + 10 * perMin, 'faster than that is trimmed');
  cg = P.capGain(saveOf(1100), saveOf(1000), T - 60 * MIN, T);
  assert.equal(cg.capped, false); assert.ok(Math.abs(cg.at - (T - (max - 100) / perMin * MIN)) < 1, 'unused XP stays in the bucket (up to max)');
  cg = P.capGain(saveOf(5000, 0, { wins: 50, matches: 50 }), saveOf(4000), T - 60 * MIN, T);
  assert.equal(cg.save.xp, 5000); assert.equal(cg.save.wins, 2, '1000 XP is two wins at most'); assert.equal(cg.save.matches, 5);
  const camoCheat = saveOf(1000, 300); camoCheat.camo[0] = 'gold'; camoCheat.wh[0] = 300;
  cg = P.capGain(camoCheat, saveOf(900), T - 60 * MIN, T);
  assert.equal(cg.save.wk[0], 0); assert.equal(cg.save.camo[0], 'factory', 'unlocks from trimmed kills come off');
  assert.equal(P.capGain(saveOf(900), saveOf(900), T, T + 1).capped, false, 'no gain: an Armory edit goes through');
  console.log('progress ok');
}

// ---------- battle royale guns: decided by the loot, never by who holds them ----------
{
  const body = w => Math.ceil(100 / (w.dmg * w.pellets) - 1e-9), before = JSON.stringify(WEAPONS);
  for (let w = 0; w < 5; w++) for (let b = 0; b < (w < 4 ? BUILDS.length : 1); b++) for (let r = 0; r < RARITY.length; r++) {
    const g = brGun(w, r, b), ids = partsOf(w, r, b), at = `${gunTitle(g)}: ${ids}`;
    assert.equal(ids.length, w < 4 ? r + 1 : 0, at + ' one more part each rarity');
    assert.deepEqual(g.att, ids, at + ' every part fits the gun'); assert.equal(new Set(ids.map(a => P.ATTACH[a].slot)).size, ids.length, at + ' one part a slot');
    if (r) assert.deepEqual(partsOf(w, r - 1, b), ids.slice(0, -1), at + ' keeps the parts it had');
    assert.equal(nextPart(g), r === 4 ? null : w === 4 ? 'tune' : partsOf(w, r + 1, b)[r + 1], at + ' next part');
    assert.ok(g.dmg <= WEAPONS[w].dmg * 1.12 + 1e-9, at + ' rarity stays a small bonus'); if (w === 2 || w === 3) assert.equal(body(g), body(WEAPONS[w]), at + ' no fewer body shots');
    assert.deepEqual(unpackGun(packGun(w, r, b)), { w, r, b });
  }
  assert.equal(JSON.stringify(WEAPONS), before, 'the weapon table is never changed');
  assert.deepEqual(unpackGun(23), { w: 3, r: 2, b: 0 }, 'id + 10 x rarity still reads');
  for (const bad of [-1, 5, 6, 9, 50, 53, 99, 104, 400, 403, 1000, 1e9, 3.5, NaN, Infinity, '3', null, undefined, {}, [3]]) assert.equal(unpackGun(bad), null, `not a gun: ${bad}`);
  assert.equal(nextPart(WEAPONS[5]), null, 'no kit on the knife');
}

// ---------- economy ----------
{
  assert.equal(E.SPIN_TOTAL, 100, 'weights read as percentages');
  assert.ok(E.SPIN.every(s => (s.coins > 0) !== !!s.item), 'each segment pays coins or an item');
  for (const s of E.SPIN) if (s.item) assert.equal(P.PREMIUM[s.item].price, 0, `${s.item} is spin-only, never sold`);
  assert.deepEqual(E.pickSpin(0), { seg: 0, coins: 25, item: null, dupe: false });
  assert.equal(E.pickSpin(0.2999).seg, 0); assert.equal(E.pickSpin(0.30).seg, 1);
  assert.equal(E.pickSpin(0.9599).seg, 5); assert.deepEqual(E.pickSpin(0.96), { seg: 6, coins: 0, item: 'spud', dupe: false });
  assert.deepEqual(E.pickSpin(0.99999), { seg: 7, coins: 0, item: 'lucky', dupe: false });
  assert.deepEqual(E.pickSpin(0.97, ['spud']), { seg: 6, coins: E.DUPE_COINS, item: null, dupe: true }, 'owned item pays coins');
  for (const r of [1, 2, -1, NaN, 'x', undefined]) assert.ok(E.pickSpin(r).seg >= 0 && E.pickSpin(r).seg < E.SPIN.length, `out of range r=${r}`);
  const counts = E.SPIN.map(() => 0); for (let i = 0; i < 10000; i++) counts[E.pickSpin(i / 10000).seg]++;
  assert.deepEqual(counts, E.SPIN.map(s => s.w * 100), 'a uniform sweep lands exactly on the weights');

  const day = E.SPIN_COOLDOWN_MS, t0 = Date.UTC(2026, 0, 1);
  assert.deepEqual(E.spinState(null, t0), { ready: true, next: t0 }, 'never spun');
  assert.deepEqual(E.spinState('not a date', t0), { ready: true, next: t0 });
  assert.deepEqual(E.spinState(new Date(t0).toISOString(), t0 + 1000), { ready: false, next: t0 + day });
  assert.deepEqual(E.spinState(t0, t0 + day - 1), { ready: false, next: t0 + day });
  assert.deepEqual(E.spinState(t0, t0 + day), { ready: true, next: t0 + day }, 'ready exactly 24h later');

  assert.deepEqual(E.buyCheck('cherry', 500, []), { ok: true, price: 500 });
  assert.equal(E.buyCheck('cherry', 499, []).error, 'Not enough coins');
  assert.equal(E.buyCheck('cherry', 9999, ['cherry']).error, 'Already owned');
  assert.equal(E.buyCheck('spud', 9999, []).error, 'Not for sale', 'spin-only looks are never sold');
  for (const bad of ['nope', '__proto__', 'toString', 42, null]) assert.equal(E.buyCheck(bad, 1e9, []).error, 'Unknown item');
  assert.equal(E.buyCheck('cherry', '9999', []).error, 'Not enough coins', 'coins must be a number');
  assert.deepEqual(E.COIN_PACKS.map(p => [p.coins, p.cents]), [[500, 99], [1200, 199], [3000, 499]]);
  assert.equal(E.packById('medium').coins, 1200); assert.equal(E.packById('huge'), null);
  console.log('economy ok');
}

// ---------- ground pathfinding ----------
{
  // a wall across the middle of a 20 x 20 yard (x from -10 to 10, along z = 0) with a 2 m gap at x = 6..8
  const box = (x0, x1, z0, z1, y0 = 0, y1 = 3) => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });
  const nav = buildNav([box(-10, 6, -0.2, 0.2), box(8, 10, -0.2, 0.2), box(-3, -2, 5, 6, 0, 0.4), box(-3, -2, -6, -5, 2.9, 3.2)], 10);
  let x = -5, z = -5, steps = 0;
  while (Math.hypot(x + 5, z - 5) > 0.5 && steps++ < 200) {
    const p = navToward(nav, x, z, -5, 5); assert.ok(p, 'there is a way round');
    const d = Math.hypot(p.x - x, p.z - z); x += (p.x - x) / d * Math.min(d, 0.5); z += (p.z - z) / d * Math.min(d, 0.5);
    assert.ok(!(Math.abs(z) < 0.2 && (x < 6 || x > 8)), `walked through the wall at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
  assert.ok(steps < 200, 'got there through the gap');
  assert.equal(navToward(buildNav([box(-10, 10, -0.2, 0.2)], 10), -5, -5, -5, 5), null, 'sealed off: no path');
  const open = buildNav([], 10); assert.deepEqual(navToward(open, 0, 0, 0.3, 0.2), { x: 0.3, z: 0.2 }, 'same cell: straight there');
  console.log('nav ok');
}

// ---------- relay ----------

// every server runs with the account/payment env vars stripped, plus whatever a test adds
const ACCOUNT_VARS = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'SITE_URL'];
const servers = [];
async function startServer(port, extra = {}) {
  const env = { ...process.env, PORT: String(port), ...extra };
  for (const k of ACCOUNT_VARS) if (!(k in extra)) delete env[k];
  const child = spawn(process.execPath, ['server.js'], { env, stdio: 'pipe' }); servers.push(child);
  child.stderr.on('data', d => { if (!/coin packs stay off|accounts stay off|without our metadata|SITE_URL is not set|^\s*$/.test(d)) process.stderr.write(d); });
  await new Promise((res, rej) => { child.stdout.once('data', res); child.once('exit', c => rej(new Error(`server exited ${c}`))); });
  return child;
}
process.on('exit', () => { for (const c of servers) c.kill(); });

// ports of this run's own, so two runs at once (or a server left over) don't collide
const P0 = 20000 + (process.pid % 4000) * 10;
const PORT = P0 + 9, base = `ws://localhost:${PORT}/ws`;
await startServer(PORT);

// key: each test player's secret; the default is the same for every connect of an id, so reconnects match
const keyOf = id => `${id}-secret-key-0000`;
const open = (room, id, map = '', game = '', key = keyOf(id)) => new Promise((res, rej) => {
  const ws = new WebSocket(`${base}?room=${room}&id=${id}&key=${key}&map=${map}&game=${game}`); ws.msgs = [];
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'room') { ws.map = m.map; ws.game = m.game; ws.cfg = m.cfg; ws.team = m.team; } else ws.msgs.push(m); });
  ws.on('open', () => res(ws)); ws.on('error', rej);
});
const tick = () => new Promise(r => setTimeout(r, 100));

{
  const a = await open('test', 'aaaa1', 'yard', 'zombies');
  a.send(JSON.stringify({ v: 1, n: 'A' }));
  await tick();
  const b = await open('test', 'bbbb2', 'depot', 'gungame');
  await tick();
  assert.equal(a.map, 'yard', 'first joiner picks the map'); assert.equal(b.map, 'yard', 'later joiners get the room map');
  assert.equal(b.game, 'zombies', 'and the room game');
  assert.deepEqual(b.msgs[0], { t: 'p', k: 'aaaa1', tm: 0, pr: { v: 1, n: 'A' } }, 'newcomer gets snapshot, with the seat the server gave');
  const other = await open('elsewhere', 'cccc3', 'nope');
  await tick(); assert.equal(other.map, 'depot', 'unknown map falls back to the default'); assert.equal(other.game, 'ffa', 'unknown game too');
  // Wait for the second ordered frame instead of assuming the first one
  // arrived within 100 ms. Any forwarded junk between them still fails.
  b.send(JSON.stringify({ v: 1, n: 'B' })); b.send('not json');
  b.send(JSON.stringify({ v: 1, n: 'B2' }));
  for (let i = 0; i < 30 && !a.msgs.some(m => m.pr?.n === 'B2'); i++) await tick();
  assert.deepEqual(a.msgs, ['B', 'B2'].map(n => ({ t: 'p', k: 'bbbb2', tm: 0, pr: { v: 1, n } })),
    'relay to others only, junk dropped');
  assert.equal(b.msgs.length, 1, 'no echo to sender');
  await tick();
  assert.equal(other.msgs.length, 0, 'rooms are isolated');
  const fest = await open('festroom', 'ffff1', 'depot', 'fest');
  await tick(); assert.equal(fest.game, 'fest'); assert.equal(fest.map, 'frost', 'the event room plays on its own map');
  assert.equal(fest.cfg.bots, 7); assert.equal(fest.cfg.diff, 'hard', 'the event room has its own bots');
  fest.close();
  const b2 = await open('test', 'bbbb2'); // reconnect with the same id
  // A forwarded frame confirms that the replacement socket owns the seat.
  b2.send(JSON.stringify({ v: 1, n: 'Rejoined' }));
  for (let i = 0; i < 30 && !a.msgs.some(m => m.pr?.n === 'Rejoined'); i++) await tick();
  assert.equal(a.msgs.at(-1).pr?.n, 'Rejoined', 'replacement socket is active');
  assert.ok(!a.msgs.some(m => m.t === 'bye'), 'reconnect does not announce a leave');
  b2.close();
  for (let i = 0; i < 30 && !a.msgs.some(m => m.t === 'bye'); i++) await tick();
  assert.deepEqual(a.msgs.at(-1), { t: 'bye', k: 'bbbb2' }, 'leave is announced');
  const res = await fetch(`http://localhost:${PORT}/%2e%2e/server.js`);
  assert.notEqual(res.status, 200, 'no files outside public');
  assert.equal((await fetch(`http://localhost:${PORT}/%E0`)).status, 404, 'bad encoding does not crash');
  for (const s of [a, b, b2, other]) s.close();
  console.log('relay ok');
}

// ---------- static files: three.js from node_modules, cache headers ----------
{
  const THREE_VER = JSON.parse(readFileSync(new URL('./node_modules/three/package.json', import.meta.url), 'utf8')).version;
  const get = (p, options) => fetch(`http://localhost:${PORT}${p}`, options);
  const vendor = `/vendor/three@${THREE_VER}/`;
  const LONG = /\bmax-age=(\d+)\b.*\bimmutable\b|\bimmutable\b.*\bmax-age=(\d+)\b/;
  for (const p of ['build/three.module.js', 'examples/jsm/utils/SkeletonUtils.js']) {
    const r = await get(vendor + p);
    assert.equal(r.status, 200, `${p} served`);
    assert.match(r.headers.get('content-type'), /javascript/, `${p} is JavaScript`);
    const m = (r.headers.get('cache-control') || '').match(LONG);
    assert.ok(m && +(m[1] || m[2]) >= 30 * 86400, `${p} cached for good: ${r.headers.get('cache-control')}`);
    assert.ok((await r.text()).length > 1000);
  }
  // only build/ and examples/jsm/ of the installed version: not its package.json, not other versions, nothing outside
  for (const p of [vendor + 'package.json', vendor + 'src/Three.js', vendor + 'build', '/vendor/three@0.0.1/build/three.module.js',
    vendor + 'build/../package.json', vendor + 'build/%2e%2e/package.json', vendor + 'build/..%2f..%2fpackage.json',
    vendor + 'build/..%2f..%2f..%2f..%2fserver.js', vendor + 'build/%2e%2e%2f%2e%2e%2f%2e%2e%2f..%2fpackage.json',
    vendor + 'examples/jsm/../../package.json', vendor + 'build/..\\..\\package.json', vendor + 'build/nope.js']) {
    const r = await get(p);
    assert.equal(r.status, 404, `${p} is not served`);
  }
  // fetch tidies '..' out of a URL before sending it; a raw request sends the path exactly as written
  const raw = path => new Promise((res, rej) => httpGet({ host: 'localhost', port: PORT, path }, r => { r.resume(); res(r.statusCode); }).on('error', rej));
  for (const p of ['build/../package.json', 'build/../../../../server.js', 'build/..%2f..%2f..%2f..%2fserver.js', 'build/..%5c..%5cpackage.json', 'examples/jsm/../../package.json'])
    assert.equal(await raw(vendor + p), 404, `raw ${p} is not served`);
  assert.equal(await raw(vendor + 'build/three.module.js'), 200);
  // the page: the import map names the installed version, and the page itself is never cached
  for (const p of ['/', '/index.html']) {
    const r = await get(p), html = await r.text();
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(r.headers.get('cache-control'), 'no-cache', `${p} no-cache`);
    assert.ok(!html.includes('VERSION'), `${p}: version placeholder filled in`);
    const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
    assert.equal(map.three, `${vendor}build/three.module.js`, 'import map points at the installed three');
    assert.equal(map['three/addons/'], `${vendor}examples/jsm/`);
    assert.equal((await get(map.three)).status, 200, 'and that path is served');
  }
  for (const path of ['/', '/game.js', '/style.css', vendor + 'build/three.module.js']) {
    const [plain, zipped] = await Promise.all(['gzip;q=0, *;q=1', 'br, GZip;q=0.7'].map(
      encoding => get(path, { headers: { 'accept-encoding': encoding } })));
    assert.equal(plain.headers.get('content-encoding'), null);
    assert.equal(zipped.headers.get('content-encoding'), 'gzip');
    assert.equal(zipped.headers.get('vary'), 'Accept-Encoding');
    assert.ok(+zipped.headers.get('content-length') < +plain.headers.get('content-length'));
    assert.deepEqual(await zipped.arrayBuffer(), await plain.arrayBuffer());
    const tag = zipped.headers.get('etag');
    assert.ok(tag && tag === plain.headers.get('etag'));
    const hit = await get(path, { headers: { 'if-none-match': '"old", ' + tag } });
    assert.equal(hit.status, 304);
    assert.equal(hit.headers.get('etag'), tag);
    assert.equal(hit.headers.get('cache-control'), zipped.headers.get('cache-control'));
    assert.equal(hit.headers.get('vary'), 'Accept-Encoding');
    assert.equal((await hit.arrayBuffer()).byteLength, 0);
    const miss = await get(path, { method: 'HEAD', headers: { 'if-none-match': '"old"' } });
    assert.equal(miss.status, 200);
    assert.equal(miss.headers.get('etag'), tag);
  }
  for (const path of ['/rooms', '/models/operator.v1.glb']) {
    const r = await get(path, { method: 'HEAD' });
    assert.equal(r.headers.get('content-encoding'), null);
    assert.equal(r.headers.get('etag'), null);
  }
  // game code and styles stay no-cache, so a deploy shows up on the next load
  for (const p of ['/game.js', '/maps/depot.js', '/style.css']) {
    const r = await get(p);
    assert.equal(r.status, 200, p); assert.equal(r.headers.get('cache-control'), 'no-cache', `${p} no-cache`);
  }
  assert.match((await get('/game.js')).headers.get('content-type'), /javascript/);
  for (const [file, limit] of [['soldier.v1.glb', 4096], ['operator.v1.glb', 400]]) { // the soldier model: its own type, and cached for good because its version is in its name
    const r = await fetch(`http://localhost:${PORT}/models/${file}`); assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'model/gltf-binary'); assert.match(r.headers.get('cache-control'), /immutable/);
    assert.ok((await r.arrayBuffer()).byteLength < limit * 1024, file + ' exceeds its size budget');
  }
  console.log('static ok');
}

// ---------- battle royale room lock ----------
{
  const lead = await open('lockroom', 'lead1', 'yard', 'br');
  const mate = await open('lockroom', 'mate2');
  await tick();
  mate.send(JSON.stringify({ t: 'lock', on: true })); await tick(); // not the leader: ignored
  let late = await open('lockroom', 'late3'); await tick();
  assert.ok(!late.msgs.some(m => m.t === 'busy'), 'only the leader can lock');
  late.close(); await tick();
  lead.send(JSON.stringify({ t: 'lock', on: true })); await tick();
  late = await open('lockroom', 'late4'); await tick();
  assert.ok(late.msgs.some(m => m.t === 'busy'), 'a newcomer is turned away while locked');
  mate.close(); await tick();
  const back = await open('lockroom', 'mate2'); await tick();
  assert.ok(!back.msgs.some(m => m.t === 'busy'), 'a player from the match can reconnect');
  const sq = mate.cfg.sq;
  lead.send(JSON.stringify({ t: 'set', sq: 4, map: 'dunes' })); await tick();
  assert.equal(back.cfg.sq, sq, 'settings are ignored while locked'); assert.equal(back.map, 'yard', 'map too');
  lead.send(JSON.stringify({ t: 'lock', on: false })); await tick();
  lead.send(JSON.stringify({ t: 'set', sq: 4 })); await tick();
  assert.equal(back.cfg.sq, 4, 'and take effect once unlocked');
  const after = await open('lockroom', 'late5'); await tick();
  assert.ok(!after.msgs.some(m => m.t === 'busy'), 'unlocked: newcomers get in again');
  for (const s of [lead, back, after, late]) s.close();
  console.log('room lock ok');
}

// ---------- a public id is not enough to take someone's seat ----------
{
  const host = await open('keyroom', 'host1', 'yard', 'ffa');
  const guest = await open('keyroom', 'gues2'); await tick();
  host.send(JSON.stringify({ v: 1, n: 'Host' })); await tick();
  assert.ok(!JSON.stringify(guest.msgs).includes(keyOf('host1')), 'the key is never relayed');
  const fake = await open('keyroom', 'host1', '', '', 'someone-elses-key-9999'); await tick();
  assert.ok(fake.msgs.some(m => m.t === 'taken'), 'wrong key: turned away');
  assert.equal(host.readyState, 1, 'and the real player keeps their seat');
  assert.ok(!guest.msgs.some(m => m.t === 'bye' || m.t === 'host'), 'nobody saw them leave or the lead change');
  const hostBack = await open('keyroom', 'host1'); await tick();
  assert.ok(!hostBack.msgs.some(m => m.t === 'taken'), 'the right key reconnects');
  assert.ok(host.readyState >= 2, 'the old socket was dropped for the new one');
  const noKey = new WebSocket(`${base}?room=keyroom&id=nokey9`);
  const code = await new Promise(r => noKey.on('close', c => r(c)));
  assert.equal(code, 1008, 'no key: refused');
  hostBack.close(); await tick();
  const reuse = await open('keyroom', 'host1', '', '', 'a-new-key-after-leaving'); await tick();
  assert.ok(!reuse.msgs.some(m => m.t === 'taken'), 'once a player leaves an unlocked room their id is free again');
  for (const s of [guest, reuse]) s.close();
  console.log('seat keys ok');
}

// ---------- hit reports no real game could make are thrown out ----------
{
  const SG = WEAPONS.findIndex(w => w.name === 'Shotgun'), AR = WEAPONS.findIndex(w => w.name === 'AR');
  const host = await open('hitroom', 'hhost1', 'yard', 'ffa');
  const shot = await open('hitroom', 'shoot2'), tgt = await open('hitroom', 'targ3'); await tick();
  const bots = [[7, 'Bot', -1, 10, 0, 0, 0, 0, 3, 1], [8, 'Down', -1, 0, 0, 5, 0, 0, 3, 0]];
  const pres = (p, ev, extra = {}) => JSON.stringify({ v: 1, p, dd: 0, lb: 0, ev, ...extra });
  // Wait for the exact forwarded presence, even when filtering leaves an
  // empty event ring. A timer alone can read the previous shot instead.
  let frameNumber = 0;
  async function forward(sender, recipient, id, raw) {
    const tag = ++frameNumber;
    const frame = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        recipient.off('message', receive);
        reject(new Error('Missing hit test frame ' + tag + ' from ' + id));
      }, 3000);
      function receive(data) {
        const m = JSON.parse(data);
        if (m.t !== 'p' || m.k !== id || m.pr.testFrame !== tag) return;
        clearTimeout(timer);
        recipient.off('message', receive);
        resolve();
      }
      recipient.on('message', receive);
    });
    sender.send(JSON.stringify({ ...JSON.parse(raw), testFrame: tag }));
    await frame;
  }
  await forward(host, tgt, 'hhost1', pres([0, 0, 0], [], { bt: bots }));
  await forward(tgt, shot, 'targ3', pres([300, 0, 0], []));
  const hitsFrom = (ws, k) => ws.msgs.filter(m => m.t === 'p' && m.k === k).at(-1)?.pr.ev.map(e => e[0]) ?? [];
  let ev = [[1, 'h', 'targ3', 40, 0, SG, '']]; // 300 m away with a shotgun
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], ev));
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'a shotgun hit from 300 m is dropped');
  await forward(tgt, shot, 'targ3', pres([20, 0, 0], []));
  ev = [...ev, [2, 'h', 'targ3', 40, 0, SG, '']];
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], ev));
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [2], 'from 20 m it goes through, and the dropped one stays dropped');
  ev = [...ev, [3, 'h', 'targ3', 5000, 1, AR, '']];
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], ev));
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [2], 'more than one shot can do');
  ev = [...ev, ...Array.from({ length: 30 }, (_, i) => [4 + i, 'h', 'targ3', 70, 1, AR, ''])];
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], ev));
  const got = hitsFrom(tgt, 'shoot2');
  assert.ok(got.length > 3 && got.length < 31, `the AR's fire rate caps damage per second (${got.length - 1} of 30 kept)`);
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], [], { dd: 1 }));
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], [[40, 'h', 'targ3', 10, 0, AR, '']], { dd: 1 }));
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'no hits while you are dead');
  await forward(shot, tgt, 'shoot2', pres([0, 0, 0], [[41, 'h', 'targ3', 10, 0, AR, 'b7']]));
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], "only the host's game shoots for bots");
  await forward(host, tgt, 'hhost1', pres([0, 0, 0], [], { dd: 1, bt: bots }));
  await forward(host, tgt, 'hhost1', pres([0, 0, 0], [[1, 'h', 'targ3', 10, 0, AR, 'b7'], [2, 'h', 'targ3', 10, 0, AR, 'b8'], [3, 'h', 'b7', 10, 0, AR, '']], { dd: 1, bt: bots }));
  assert.deepEqual(hitsFrom(tgt, 'hhost1'), [1], "the host's live bot still shoots while the host is down; a downed bot and the dead host don't");
  // no shooter position: no range check, so no hit
  const ZW = WNAMES.indexOf('Zombie');
  async function positionHit(seq, p, damage = 10, weapon = AR) {
    await forward(shot, tgt, 'shoot2', pres(p, [[seq, 'h', 'targ3', damage, 0, weapon, '']]));
    return hitsFrom(tgt, 'shoot2');
  }
  assert.deepEqual(await positionHit(50, undefined), [], 'a hit with no position is dropped');
  assert.deepEqual(await positionHit(51, [0, 'x', 0]), [], 'and with a broken one');
  assert.deepEqual(await positionHit(52, [0, 0, 0]), [52], 'the same hit with a position goes through');
  assert.deepEqual(await positionHit(53, [0, 0, 0], 100, ZW), [], 'a Zombie hit in free-for-all is dropped');
  for (const s of [host, shot, tgt]) s.close();
  const zh = await open('zroom', 'zhost1', 'yard', 'zombies'), zv = await open('zroom', 'zvic2'); await tick();
  await forward(zv, zh, 'zvic2', pres([2, 0, 0], []));
  await forward(zh, zv, 'zhost1', pres([0, 0, 0], [[1, 'h', 'zvic2', 25, 0, ZW, '']]));
  assert.deepEqual(hitsFrom(zv, 'zhost1'), [1], 'a zombie bite in Zombies goes through');
  await forward(zh, zv, 'zhost1', pres([0, 0, 0], [[1, 'h', 'zvic2', 25, 0, ZW, ''], ...Array.from({ length: 60 }, (_, i) => [2 + i, 'h', 'zvic2', 35, 0, ZW, ''])]));
  const bites = hitsFrom(zv, 'zhost1');
  assert.ok(bites.length > 20 && bites.length < 61, `a flood of bites on one player is cut off (${bites.length} of 61 kept)`);
  await forward(zh, zv, 'zhost1', pres([0, 0, 0], [[70, 'h', 'zvic2', 101, 0, ZW, '']]));
  assert.deepEqual(hitsFrom(zv, 'zhost1'), [], 'and one bite is never more than 100');
  for (const s of [zh, zv]) s.close();
  console.log('hit checks ok');
}

// ---------- flood limits ----------
{
  const spam = await open('floodroom', 'spam1'); await tick();
  const closed = new Promise(r => spam.on('close', c => r(c)));
  for (let i = 0; i < 2000; i++) spam.send('{"v":1}');
  assert.equal(await closed, 1008, 'a socket that floods is closed');
  const calm = await open('floodroom2', 'calm1'), peer = await open('floodroom2', 'calm2'); await tick();
  for (let i = 0; i < 20; i++) { calm.send(JSON.stringify({ v: 1, i })); await new Promise(r => setTimeout(r, 25)); }
  await tick();
  assert.equal(peer.msgs.filter(m => m.t === 'p').length, 20, 'a normal 40-a-second stream all gets through');
  for (const s of [calm, peer]) s.close();

  // small caps on a server of its own: 2 rooms, 3 sockets an address
  const FP = P0 + 3; await startServer(FP, { MAX_ROOMS: '2', MAX_PER_IP: '3', TRUST_PROXY: '0' });
  // The handshake can finish well before the relay admits or rejects us.
  // Wait for a room message or the close code, including after a full room.
  const at = (room, id, ip, port = FP) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}/ws?room=${room}&id=${id}&key=${keyOf(id)}`,
      ip ? { headers: { 'x-forwarded-for': ip } } : {});
    const timer = setTimeout(() => {
      reject(new Error('No admission or close for ' + id));
      ws.terminate();
    }, 5000);
    ws.msgs = [];
    ws.on('message', data => {
      const msg = JSON.parse(data);
      ws.msgs.push(msg);
      if (msg.t === 'room') { clearTimeout(timer); resolve(ws); }
    });
    ws.on('close', code => { ws.code = code; clearTimeout(timer); resolve(ws); });
    ws.on('error', error => { clearTimeout(timer); reject(error); });
  });
  const r1 = await at('r1', 'room1'), r2 = await at('r2', 'room2'), r3 = await at('r3', 'room3');
  assert.ok(r3.msgs.some(m => m.t === 'full'), 'no third room');
  const r1b = await at('r1', 'room1b'); // r3 closed, so this is the third socket again
  assert.ok(r1b.msgs.some(m => m.t === 'room'), 'existing rooms still take players');
  const r1c = await at('r1', 'room1c');
  assert.equal(r1c.code, 1008, 'a fourth socket from one address is refused');
  const r1x = await at('r1', 'room1x', '203.0.113.9');
  assert.equal(r1x.code, 1008, 'with no proxy trusted, a made-up x-forwarded-for gets round nothing');
  await new Promise(resolve => { r1b.once('close', resolve); r1b.close(); });
  const r1d = await at('r1', 'room1d');
  assert.ok(r1d.code === undefined, 'a slot frees up when one closes');
  for (const s of [r1, r2, r1d]) s.close();
  // behind a trusted proxy, each forwarded address has its own cap
  const TP = P0 + 2; await startServer(TP, { MAX_PER_IP: '1', TRUST_PROXY: '1' });
  const p1 = await at('tp', 'prox1', '198.51.100.1, 10.0.0.1', TP), p2 = await at('tp', 'prox2', '10.9.9.9, 198.51.100.2', TP);
  assert.ok(p1.code === undefined && p2.code === undefined, 'two forwarded addresses, one socket each');
  const p3 = await at('tp', 'prox3', '198.51.100.7, 10.0.0.1', TP);
  assert.equal(p3.code, 1008, 'the last forwarded entry (the one the proxy saw) is the address that counts');
  for (const s of [p1, p2]) s.close();
  console.log('flood limits ok');
}
{
  // /rooms reports a locked room as in progress (it has to be public to be listed)
  const pubOpen = id => new Promise((res, rej) => { const ws = new WebSocket(`${base}?room=pubbr&id=${id}&key=${keyOf(id)}&game=br&pub=1`); ws.msgs = []; ws.on('message', d => ws.msgs.push(JSON.parse(d))); ws.on('open', () => res(ws)); ws.on('error', rej); });
  const lead = await pubOpen('plead1'); await tick();
  const list = async () => (await (await fetch(`http://localhost:${PORT}/rooms`)).json()).find(r => r.code === 'pubbr');
  assert.equal((await list()).busy, false, 'listed as open');
  lead.send(JSON.stringify({ t: 'lock', on: true })); await tick();
  assert.equal((await list()).busy, true, 'listed as in progress');
  lead.close(); await tick();
  console.log('rooms busy ok');
}
{
  // the leader can kick someone out, and they can't come back to that room; only the leader can kick
  const open = (id, extra = '') => new Promise((res, rej) => { const ws = new WebSocket(`${base}?room=kickme&id=${id}&key=${keyOf(id)}${extra}`); ws.msgs = []; ws.on('message', d => ws.msgs.push(JSON.parse(d))); ws.on('close', () => { ws.closed = true; }); ws.on('open', () => res(ws)); ws.on('error', rej); });
  const lead = await open('klead1', '&game=ffa&map=island'), them = await open('kthem1'), other = await open('kother1'); await tick();
  assert.equal(lead.msgs.find(m => m.t === 'room').map, 'depot', 'Spud Island is battle royale only');
  // Each settings request yields one room update, even for a rejected map.
  // Check that specific response instead of racing the previous room state.
  async function changeRoom(settings) {
    const previous = lead.msgs.length;
    lead.send(JSON.stringify({ t: 'set', ...settings }));
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const room = lead.msgs.slice(previous).find(m => m.t === 'room');
      if (room) return [room.game, room.map];
      await tick();
    }
    assert.fail('No room update for ' + JSON.stringify(settings));
  }
  assert.deepEqual(await changeRoom({ map: 'island' }), ['ffa', 'depot'], 'the leader cannot pick it for free-for-all');
  assert.deepEqual(await changeRoom({ game: 'br', map: 'island' }), ['br', 'island'], 'battle royale can play it');
  assert.deepEqual(await changeRoom({ game: 'tdm' }), ['tdm', 'depot'], 'leaving battle royale moves off it');
  other.send(JSON.stringify({ t: 'kick', k: 'kthem1' })); await tick();
  assert.ok(!them.closed, 'only the leader kicks');
  // Socket close and the leader's departure notice arrive independently.
  // Bound the wait as for room changes, then check every protocol assertion.
  async function waitForKick(socket, departure) {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && (!socket.closed || (departure && !departure()))) await tick();
  }
  const departed = () => lead.msgs.some(m => m.t === 'bye' && m.k === 'kthem1');
  lead.send(JSON.stringify({ t: 'kick', k: 'kthem1' }));
  await waitForKick(them, departed);
  assert.ok(them.msgs.some(m => m.t === 'kicked') && them.closed, 'kicked and closed');
  assert.ok(departed(), 'everyone sees them go');
  const back = await open('kthem1'); await waitForKick(back);
  assert.ok(back.msgs.some(m => m.t === 'kicked') && back.closed, 'no way back in');
  for (const s of [lead, other]) s.close(); await tick();
  console.log('kick and island ok');
}

// ---------- /api with no env vars: off, and says so ----------
const call = async (port, method, path, { body, token, headers = {} } = {}) => {
  const r = await fetch(`http://localhost:${port}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
{
  const c = await call(PORT, 'GET', '/api/config');
  assert.equal(c.status, 200); assert.equal(c.json.accounts, false); assert.equal(c.json.payments, false); assert.match(c.json.error, /not configured/);
  for (const [m, path] of [['GET', '/api/me'], ['POST', '/api/progress'], ['POST', '/api/spin'], ['POST', '/api/buy'], ['POST', '/api/checkout'], ['POST', '/api/stripe/webhook']]) {
    const r = await call(PORT, m, path, { body: m === 'POST' ? {} : undefined, token: 'whatever' });
    assert.equal(r.status, 503, `${m} ${path} is 503 when unconfigured`); assert.match(r.json.error, /not configured/);
  }
  assert.equal((await call(PORT, 'GET', '/api/nope')).status, 404);
  console.log('api off ok');
}

// ---------- Stripe set, Supabase not: webhook signatures are still checked, nothing is sold ----------
const WHSEC = 'whsec_test_secret', stripeLocal = new Stripe('sk_test_dummy');
const signed = (event, secret = WHSEC) => { const payload = JSON.stringify(event); return { body: payload, headers: { 'stripe-signature': stripeLocal.webhooks.generateTestHeaderString({ payload, secret }), 'content-type': 'application/json' } }; };
const paidEvent = (id, metadata, extra = {}) => ({ id: 'evt_' + id, type: 'checkout.session.completed',
  data: { object: { id, object: 'checkout.session', payment_status: 'paid', amount_total: 99, currency: 'usd', metadata, ...extra } } });
{
  const port = P0 + 7; await startServer(port, { STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: WHSEC });
  assert.equal((await call(port, 'GET', '/api/config')).json.payments, false, 'no coin packs without accounts');
  const ev = paidEvent('cs_1', { uid: '11111111-1111-4111-8111-111111111111', coins: '500' });
  let r = await call(port, 'POST', '/api/stripe/webhook', { body: JSON.stringify(ev) });
  assert.equal(r.status, 400, 'no signature'); assert.equal(r.json.error, 'Bad signature');
  r = await call(port, 'POST', '/api/stripe/webhook', signed(ev, 'whsec_wrong'));
  assert.equal(r.status, 400, 'signed with the wrong secret');
  const tampered = signed(ev); tampered.body = tampered.body.replace('"500"', '"50000"');
  assert.equal((await call(port, 'POST', '/api/stripe/webhook', tampered)).status, 400, 'body changed after signing');
  r = await call(port, 'POST', '/api/stripe/webhook', signed(ev));
  assert.equal(r.status, 503, 'good signature gets past the check, then needs accounts (Stripe will retry)');
  console.log('webhook signature ok');
}

// ---------- the whole API against a mock Supabase ----------
const UA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', UB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USERS = { 'tok-a': { id: UA, email: 'a@example.com' }, 'tok-b': { id: UB, email: 'b@example.com' } };
const db = new Map(), purchases = new Set(), otp = [], scores = new Map(); // scores: uid:board -> row
// Mirrors supabase/schema.sql: each rpc is one atomic step (JS is single-threaded, so it really is)
let beforeProgressWrite;
const mock = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
  const out = (status, obj) => res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }).end(obj === undefined ? '' : JSON.stringify(obj));
  if (req.method === 'OPTIONS') return out(204);
  if (u.pathname === '/auth/v1/user') {
    const user = req.headers.apikey === 'anon-key' && USERS[(req.headers.authorization || '').replace('Bearer ', '')];
    return user ? out(200, user) : out(401, { msg: 'bad jwt' });
  }
  if (u.pathname === '/auth/v1/otp') { otp.push({ body, redirect: u.searchParams.get('redirect_to'), apikey: req.headers.apikey }); return out(200, {}); }
  if (u.pathname === '/auth/v1/logout') return out(204);
  if (u.pathname === '/auth/v1/token') { // refresh: r-b is good once, and rotates
    if (u.searchParams.get('grant_type') !== 'refresh_token' || body.refresh_token !== 'r-b') return out(400, { error: 'invalid_grant' });
    return out(200, { access_token: 'tok-b', refresh_token: 'r-b2', expires_in: 3600 });
  }
  if (req.headers.apikey !== 'service-key' || req.headers.authorization !== 'Bearer service-key') return out(401, { message: 'service key required' });
  if (u.pathname === '/rest/v1/profiles') {
    const id = (u.searchParams.get('id') || '').replace('eq.', '');
    if (req.method === 'GET') return out(200, db.has(id) ? [db.get(id)] : []);
    if (req.method === 'POST') { if (!db.has(body.id)) db.set(body.id, { coins: 0, last_spin: null, owned: [], progress: null }); return out(201); }
    if (req.method === 'PATCH') {
      if (beforeProgressWrite) await beforeProgressWrite();
      const row = db.get(id), rev = row.progress?.revision;
      if (req.headers.prefer !== 'return=representation' || u.searchParams.get('select') !== 'id') return out(400, {});
      if (u.searchParams.get('progress->>revision') !== (rev == null ? 'is.null' : 'eq.' + rev)) return out(200, []);
      Object.assign(row, body);
      return out(200, [{ id }]);
    }
  }
  if (u.pathname === '/rest/v1/scores' && req.method === 'GET') {
    const board = (u.searchParams.get('board') || '').replace('eq.', ''), uid = (u.searchParams.get('user_id') || '').replace('eq.', '');
    const rows = [...scores.values()].filter(r => r.board === board && (!uid || r.user_id === uid))
      .sort((a, b) => b.score - a.score || b.extra - a.extra || a.at - b.at).slice(0, +(u.searchParams.get('limit') || 1000));
    return out(200, rows.map(({ at, board: _, ...r }) => r));
  }
  if (u.pathname === '/rest/v1/rpc/submit_score') {
    const k = `${body.uid}:${body.b}`, old = scores.get(k);
    const better = !old || body.s > old.score || (body.s === old.score && body.x > old.extra);
    const row = better ? { user_id: body.uid, board: body.b, name: body.nm, score: body.s, extra: body.x, at: Date.now() } : { ...old, name: body.nm };
    scores.set(k, row);
    const rank = 1 + [...scores.values()].filter(r => r.board === body.b && (r.score > row.score || (r.score === row.score && r.extra > row.extra))).length;
    return out(200, [{ best: row.score, best_extra: row.extra, rank }]);
  }
  const row = body && db.get(body.uid);
  if (u.pathname === '/rest/v1/rpc/claim_spin') {
    const cd = parseInt(body.cooldown) * 1000;
    if (!row || (row.last_spin && Date.now() - new Date(row.last_spin) < cd)) return out(200, []);
    row.coins += Math.max(0, body.reward_coins); row.last_spin = new Date().toISOString();
    if (body.reward_item && !row.owned.includes(body.reward_item)) row.owned.push(body.reward_item);
    return out(200, [{ coins: row.coins, last_spin: row.last_spin, owned: row.owned }]);
  }
  if (u.pathname === '/rest/v1/rpc/buy_item') {
    if (!row || !(body.price > 0) || row.coins < body.price || row.owned.includes(body.item)) return out(200, []);
    row.coins -= body.price; row.owned.push(body.item);
    return out(200, [{ coins: row.coins, owned: row.owned }]);
  }
  if (u.pathname === '/rest/v1/rpc/credit_purchase') {
    if (purchases.has(body.session_id)) return out(200, false);
    purchases.add(body.session_id); db.get(body.uid).coins += body.add_coins; return out(200, true);
  }
  out(404, { message: 'no route' });
});
await new Promise(r => mock.listen(P0 + 6, r));
const MOCK_ENV = { SUPABASE_URL: `http://localhost:${P0 + 6}/`, SUPABASE_ANON_KEY: 'anon-key', SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: WHSEC };
const AP = P0 + 5; await startServer(AP, { ...MOCK_ENV, RUN_TIME_SCALE: '0.01' }); // minimum run times x 0.01: Aim Trainer 0.55 s
{
  const cfg = await call(AP, 'GET', '/api/config');
  assert.deepEqual({ ...cfg.json, packs: cfg.json.packs.length }, { accounts: true, supabaseUrl: `http://localhost:${P0 + 6}`, supabaseAnonKey: 'anon-key', payments: true, packs: 3, testMode: true });
  assert.ok(!JSON.stringify(cfg.json).includes('service-key') && !JSON.stringify(cfg.json).includes(WHSEC), 'secrets never sent');

  // every call checks the token with Supabase
  for (const token of [undefined, 'tok-nobody']) for (const [m, path] of [['GET', '/api/me'], ['POST', '/api/spin'], ['POST', '/api/buy'], ['POST', '/api/progress'], ['POST', '/api/checkout']]) {
    assert.equal((await call(AP, m, path, { token, body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${path} needs a real token (${token})`);
  }
  let r = await call(AP, 'GET', '/api/me', { token: 'tok-a' });
  assert.deepEqual(r.json, { id: UA, email: 'a@example.com', coins: 0, owned: [], spinReady: true, nextSpin: r.json.nextSpin, progress: null }, 'profile made on first call');

  // cloud save: more XP wins both ways; shop looks you don't own are dropped; owned is never stored in the save
  const mine = P.newProgress(); mine.xp = 1000; mine.uniform = 'hazard'; mine.owned = ['hazard'];
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: mine } });
  assert.equal(r.json.kept, 'yours'); assert.equal(r.json.progress.xp, 1000); assert.equal(r.json.progress.uniform, 'olive'); assert.deepEqual(r.json.progress.owned, []);
  assert.equal(db.get(UA).progress.xp, 1000); assert.ok(!('owned' in db.get(UA).progress));
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: 10 } } });
  assert.equal(r.json.kept, 'cloud'); assert.equal(r.json.progress.xp, 1000); assert.equal(db.get(UA).progress.xp, 1000, 'less XP never overwrites');
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: -5, wk: 'junk', loadout: [99] } } });
  assert.equal(r.json.kept, 'cloud', 'junk sanitizes to a fresh save, which loses');
  assert.equal((await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: 'not json{' })).status, 400);
  assert.equal((await call(AP, 'GET', '/api/me', { token: 'tok-a' })).json.progress.xp, 1000);
  assert.ok(Number.isFinite(db.get(UA).progress.at), 'the bucket time is stored with the save');
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: 10_000_000 } } });
  assert.equal(r.json.kept, 'capped', 'a huge jump is trimmed'); assert.ok(db.get(UA).progress.xp < 1000 + P.SYNC_XP.max);
  // an event look earned on a save with less XP still reaches the cloud, and is never taken away
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: 10, ev: ['frostfest', 'junk'] } } });
  assert.equal(r.json.kept, 'cloud'); assert.deepEqual(r.json.progress.ev, ['frostfest']); assert.deepEqual(db.get(UA).progress.ev, ['frostfest']);
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: db.get(UA).progress.xp + 100 } } });
  assert.notEqual(r.json.kept, 'cloud'); assert.deepEqual(r.json.progress.ev, ['frostfest'], 'a winning save without it keeps it'); assert.deepEqual(db.get(UA).progress.ev, ['frostfest']);
  assert.ok(!('at' in r.json.progress) && !('at' in (await call(AP, 'GET', '/api/me', { token: 'tok-a' })).json.progress), 'at is never sent back');

  assert.ok(!('revision' in (await call(AP, 'GET', '/api/me', { token: 'tok-a' })).json.progress));
  // A second device is ahead on another weapon. Repeating the sync must
  // not double-count shared kills or let old stats fund a different camo.
  {
    const previous = db.get(UA).progress;
    const cloud = P.newProgress();
    cloud.xp = 32000; cloud.wk[0] = 250; cloud.wh[0] = 50;
    db.get(UA).progress = cloud;
    const submit = async progress => (await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress } })).json;
    // Pause a real request just before its UPDATE and let another device finish.
    const race = (slow, fast) => {
      beforeProgressWrite = async () => {
        beforeProgressWrite = null;
        assert.equal((await submit(fast)).kept, 'yours');
      };
      return submit(slow);
    };
    db.get(UA).progress = null;
    const stale = await race({ xp: 100, revision: 'client' }, { xp: 1000, wk: [10] });
    assert.equal(stale.kept, 'cloud');
    assert.equal(stale.progress.xp, 1000);
    assert.equal(stale.progress.wk[0], 10);
    const firstRev = db.get(UA).progress.revision;
    assert.ok(firstRev && firstRev !== 'client');
    const event = await race({ xp: 0, ev: ['frostfest'] }, { xp: 2000, wk: [20] });
    assert.equal(event.progress.xp, 2000);
    assert.deepEqual(db.get(UA).progress.ev, ['frostfest']);
    assert.notEqual(db.get(UA).progress.revision, firstRev);
    const ahead = await race({ xp: 4000 }, { xp: 3000, wk: [30] });
    assert.equal(ahead.progress.wk[0], 30);
    assert.deepEqual(ahead.progress.ev, ['frostfest']);
    assert.ok(!('revision' in ahead.progress));
    let attempts = 0;
    beforeProgressWrite = () => { db.get(UA).progress.revision = 'winner-' + ++attempts; };
    const progress = { xp: 5000 };
    const conflict = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress } });
    beforeProgressWrite = null;
    assert.equal(conflict.status, 409);
    assert.equal(attempts, 4);
    assert.equal(db.get(UA).progress.xp, 4000);
    assert.equal((await submit(progress)).progress.xp, 5000);
    db.get(UA).progress = cloud;
    const second = P.newProgress();
    second.xp = 33000; second.wk[1] = 10; second.camo[1] = 'woodland';
    const merged = await submit(second);
    assert.equal(merged.kept, 'yours');
    assert.ok(P.camoUnlocked(merged.progress, 0, 'gold'));
    assert.equal(merged.progress.camo[1], 'woodland');
    assert.deepEqual((await submit(second)).progress, merged.progress);
    assert.deepEqual((await submit(cloud)).progress, merged.progress);
    second.wk[2] = 250; second.wh[2] = 50; second.camo[2] = 'gold';
    assert.equal((await submit(second)).kept, 'capped');
    assert.deepEqual(db.get(UA).progress.wk.slice(0, 3), [250, 10, 0]);
    assert.equal(db.get(UA).progress.camo[2], 'factory');
    // Only the server carries the XP already admitted for this offline save.
    db.get(UA).progress = null;
    const long = P.newProgress();
    long.xp = 40000; long.wk[0] = 400; long.wh[0] = 50; long.camo[0] = 'gold';
    long.deferred = { xp: 40000, wk: long.wk };
    const first = await submit(long);
    assert.equal(first.kept, 'capped');
    assert.equal(first.progress.wk[0], 0);
    assert.ok(!('deferred' in first.progress));
    assert.equal(db.get(UA).progress.deferred.xp, P.SYNC_XP.max);
    await submit({ xp: 0, ev: ['frostfest'] });
    assert.equal(db.get(UA).progress.deferred.xp, P.SYNC_XP.max);
    const edit = await submit(first.progress);
    assert.equal(edit.progress.xp, P.SYNC_XP.max);
    assert.equal(db.get(UA).progress.deferred.xp, P.SYNC_XP.max);
    db.get(UA).progress.at -= 3600000;
    const complete = await submit(long);
    assert.equal(complete.kept, 'yours');
    assert.equal(complete.progress.wk[0], 400);
    assert.equal(complete.progress.camo[0], 'gold');
    assert.deepEqual(complete.progress.ev, ['frostfest']);
    assert.equal(db.get(UA).progress.deferred, undefined);
    assert.deepEqual((await submit(long)).progress, complete.progress);
    // The XP paid during a Zombie streak must survive duplicate saves
    // until the wave bonus can cover the full cost of those same kills.
    db.get(UA).progress = null;
    const streak = P.newProgress();
    streak.wk[1] = 10; streak.xp = 400; streak.camo[1] = 'woodland';
    for (let i = 0; i < 2; i++) {
      const mid = await submit(streak);
      assert.equal(mid.kept, 'capped');
      assert.equal(mid.progress.wk[1], 0);
      assert.equal(db.get(UA).progress.deferred.xp, 400);
    }
    streak.xp += P.XP.match + 60 * 10;
    streak.matches++;
    const over = await submit(streak);
    assert.equal(over.kept, 'yours');
    assert.equal(over.progress.camo[1], 'woodland');
    assert.equal(over.progress.matches, 1);
    assert.equal(db.get(UA).progress.deferred, undefined);
    assert.deepEqual((await submit(streak)).progress, over.progress);
    // A near-empty XP bucket can split even the pre-bonus upload.
    db.get(UA).progress = { ...P.newProgress(), at: Date.now() - 10000 };
    const split = { ...streak, xp: 400, matches: 0 };
    const part = await submit(split);
    assert.equal(part.kept, 'capped');
    assert.ok(part.progress.xp >= 100 && part.progress.xp < 400);
    assert.equal(part.progress.wk[1], 0);
    assert.equal(db.get(UA).progress.deferred.xp, part.progress.xp);
    assert.ok(!('deferred' in part.progress));
    db.get(UA).progress.at -= 60000;
    assert.equal((await submit(split)).progress.wk[1], 0);
    assert.equal(db.get(UA).progress.deferred.xp, 400);
    db.get(UA).progress.at -= 60000;
    const paid = await submit({ ...streak, xp: 1000 });
    assert.equal(paid.progress.wk[1], 10);
    assert.equal(paid.progress.camo[1], 'woodland');
    assert.equal(db.get(UA).progress.deferred, undefined);
    db.get(UA).progress = previous;
  }

  // daily spin: server picks, once per 24h, and two clicks at once only pay once
  r = await call(AP, 'POST', '/api/spin', { token: 'tok-a' });
  assert.equal(r.status, 200); const w = r.json.reward;
  assert.equal(r.json.coins, w.coins); assert.equal(r.json.spinReady, false); assert.ok(r.json.nextSpin > Date.now() + E.SPIN_COOLDOWN_MS - 60000);
  if (w.item) assert.deepEqual(r.json.owned, [w.item]);
  r = await call(AP, 'POST', '/api/spin', { token: 'tok-a' });
  assert.equal(r.status, 429); assert.equal(r.json.spinReady, false); assert.ok(r.json.nextSpin > Date.now());
  db.get(UA).last_spin = new Date(Date.now() - E.SPIN_COOLDOWN_MS - 1000).toISOString();
  const before = db.get(UA).coins;
  const both = await Promise.all([1, 2, 3].map(() => call(AP, 'POST', '/api/spin', { token: 'tok-a' })));
  assert.deepEqual(both.map(x => x.status).sort(), [200, 429, 429], 'three clicks, one spin');
  const won = both.find(x => x.status === 200).json.reward;
  assert.equal(db.get(UA).coins, before + won.coins);

  // shop: priced by the server, coins spent once, spin-only looks never sold
  Object.assign(db.get(UA), { coins: 550, owned: [] });
  r = await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item: 'cherry', price: 1 } });
  assert.equal(r.status, 200); assert.deepEqual(r.json, { coins: 50, owned: ['cherry'] }, 'client price ignored');
  assert.equal((await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item: 'cherry' } })).json.error, 'Already owned');
  assert.equal((await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item: 'carbon' } })).json.error, 'Not enough coins');
  assert.equal((await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item: 'spud' } })).status, 409, 'spin-only');
  assert.equal((await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item: 'coins' } })).status, 400);
  Object.assign(db.get(UA), { coins: 900 });
  const buys = await Promise.all(['hazard', 'carbon'].map(item => call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item } })));
  assert.equal(buys.filter(x => x.status === 200).length, 1, '900 coins buys 600 or 700, not both'); assert.ok(db.get(UA).coins >= 0);
  // a bought camo survives the cloud save; another user's purchases are theirs alone
  const camoSave = P.newProgress(); camoSave.xp = db.get(UA).progress.xp; camoSave.camo[0] = 'cherry'; // a tie: an Armory edit
  assert.equal((await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: camoSave } })).json.progress.camo[0], 'cherry');
  assert.equal((await call(AP, 'POST', '/api/progress', { token: 'tok-b', body: { progress: camoSave } })).json.progress.camo[0], 'factory');

  // checkout validates the pack before talking to Stripe
  assert.equal((await call(AP, 'POST', '/api/checkout', { token: 'tok-a', body: { pack: 'free' } })).status, 400);

  // webhook: credits once per session, only for paid sessions with our metadata
  Object.assign(db.get(UA), { coins: 0 });
  const ev = paidEvent('cs_test_1', { uid: UA, pack: 'small', coins: '500' });
  r = await call(AP, 'POST', '/api/stripe/webhook', signed(ev));
  assert.equal(r.status, 200); assert.equal(r.json.credited, true); assert.equal(db.get(UA).coins, 500);
  r = await call(AP, 'POST', '/api/stripe/webhook', signed(ev));
  assert.equal(r.json.credited, false, 'replayed event'); assert.equal(db.get(UA).coins, 500, 'credited once');
  r = await call(AP, 'POST', '/api/stripe/webhook', signed(paidEvent('cs_test_2', { uid: UA, coins: '500' }, { payment_status: 'unpaid' })));
  assert.equal(r.json.ignored, true, 'unpaid');
  r = await call(AP, 'POST', '/api/stripe/webhook', signed(paidEvent('cs_test_3', { uid: UA, coins: '99999' })));
  assert.equal(r.json.ignored, true, 'coins must match a pack'); assert.equal(db.get(UA).coins, 500);
  assert.equal((await call(AP, 'POST', '/api/stripe/webhook', signed(paidEvent('cs_test_4', { uid: UA, coins: '500' }), 'whsec_nope'))).status, 400);
  // leaderboards: anyone reads; only signed-in players post, possible scores only, from a run token, best kept, not too often
  const runOf = async (tok, board) => (await call(AP, 'POST', '/api/run', { token: tok, body: { board } })).json.run;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  assert.equal((await call(AP, 'POST', '/api/run', { body: { board: 'aim' } })).status, 401, 'a run token needs a sign-in');
  assert.equal((await call(AP, 'POST', '/api/run', { token: 'tok-a', body: { board: 'chess' } })).status, 400, 'and a real board');
  assert.equal((await call(AP, 'POST', '/api/score', { body: { board: 'aim', score: 10 } })).status, 401, 'posting needs a sign-in');
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'chess', score: 10 } })).status, 400, 'unknown board');
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 9999, extra: 50 } })).status, 400, 'impossible score');
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 12.5, extra: 50 } })).status, 400, 'whole numbers');
  let run = await runOf('tok-a', 'aim'); await wait(650);
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 241, extra: 90, run } })).status, 400, 'over the Aim Trainer maximum');
  run = await runOf('tok-a', 'zombies'); await wait(650);
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'zombies', score: 2, extra: 500, run } })).status, 400, 'more kills than that wave had zombies');
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 40, extra: 70 } })).status, 400, 'no run token');
  run = await runOf('tok-a', 'zombies'); await wait(650);
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 40, extra: 70, run } })).status, 400, "another board's token");
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-b', body: { board: 'zombies', score: 3, extra: 20, run } })).status, 400, "another player's token");
  run = await runOf('tok-a', 'aim');
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 40, extra: 70, run } })).status, 400, 'too soon after the run started');
  run = await runOf('tok-a', 'zombies'); await wait(150);
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'zombies', score: 40, extra: 300, run } })).status, 400, 'wave 40 that fast');
  run = await runOf('tok-a', 'zombies'); await wait(300);
  r = await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'zombies', score: 3, extra: 20, run } });
  assert.equal(r.status, 200, 'a zombies run that took long enough for wave 3'); assert.equal(r.json.best, 3);
  run = await runOf('tok-a', 'aim'); await wait(650);
  r = await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 40, extra: 70, name: 'Ann​', run } });
  assert.deepEqual(r.json, { board: 'aim', best: 40, bestExtra: 70, rank: 1, newBest: true });
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 40, extra: 70, run } })).status, 400, 'a token posts once');
  run = await runOf('tok-a', 'aim'); await wait(650);
  assert.equal((await call(AP, 'POST', '/api/score', { token: 'tok-a', body: { board: 'aim', score: 50, extra: 70, run } })).status, 429, 'one run per 15 s');
  run = await runOf('tok-b', 'aim'); await wait(650);
  r = await call(AP, 'POST', '/api/score', { token: 'tok-b', body: { board: 'aim', score: 55, extra: 60, name: 'Bo', run } });
  assert.equal(r.json.rank, 1); assert.equal(scores.get(`${UA}:aim`).name, 'Ann', 'names cleaned');
  r = await call(AP, 'GET', '/api/leaderboard?board=aim');
  assert.deepEqual(r.json, { board: 'aim', top: [{ name: 'Bo', score: 55, extra: 60 }, { name: 'Ann', score: 40, extra: 70 }], mine: null }, 'public, no ids');
  r = await call(AP, 'GET', '/api/leaderboard?board=aim', { token: 'tok-a' });
  assert.deepEqual(r.json.mine, { score: 40, extra: 70, rank: 2 }); assert.equal(r.json.top[1].me, true);
  assert.equal((await call(AP, 'GET', '/api/leaderboard?board=nope')).status, 400);
  console.log('api ok');
}

// ---------- headless browser ----------
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.log('browser checks skipped: playwright not installed'); }
if (chromium) {
  const browser = await chromium.launch();
  const page = async (port, opts = {}) => {
    const ctx = await browser.newContext({ deviceScaleFactor: process.env.SPUD_SOFTWARE_GL === '1' ? 0.375 : 1, reducedMotion: 'reduce', locale: 'en-US', ...opts }), pg = await ctx.newPage();
    await ctx.addInitScript(() => { if (location.protocol === 'http:' && !localStorage.getItem('spudbrawl')) localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'low' })); }); // these check behaviour; the full graphics are slow to draw without a graphics card
    pg.setDefaultNavigationTimeout(90000); // Allow shader compilation on software WebGL.
    pg.errors = []; pg.on('pageerror', e => pg.errors.push(e.message));
    pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pg.errors.push(m.text()); });
    return pg;
  };
  // three.js comes from our own server (node_modules), so the game should always load; if it doesn't (no WebGL in this
  // browser, say), say why and skip rather than fail every check below
  const probe = await page(PORT);
  await probe.goto(`http://localhost:${PORT}/`);
  const loaded = await probe.waitForFunction(() => window.__spud?.state === 'menu', null, { timeout: 30000 }).then(() => true, () => false);
  const why = loaded ? '' : (probe.errors.join('; ') || 'window.__spud never reached the menu');
  if (loaded) assert.equal(await probe.evaluate(() => {
    const handled = !window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F4', cancelable: true }));
    __spud.setHitDebug(false);
    return handled;
  }), true, 'localhost retains the hit overlay shortcut and test hook');
  await probe.context().close();
  if (!loaded) console.log(`browser checks skipped: the game did not load (${why})`);
  if (loaded) try {
    // no env vars: the game is exactly as before, no account UI anywhere
    const pg = await page(PORT);
    // Use the same server under a hostname outside the localhost-only debug gate.
    await pg.goto(`http://127.0.0.1:${PORT}/`);
    assert.deepEqual(await pg.evaluate(async () => {
      const game = await import('/game.js');
      const handled = !window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F4', cancelable: true }));
      return [game.state, '__spud' in window, 'setHitDebug' in game, handled];
    }), ['menu', false, false, false], 'no debug hook, overlay export or F4 shortcut outside localhost');
    await pg.waitForLoadState('networkidle');
    for (const id of ['acct', 'spinOv', 'coinOv']) assert.equal(await pg.isHidden('#' + id), true, `#${id} hidden with no env vars`);
    assert.equal(await pg.isVisible('#playBtn'), true);
    for (const t of ['op', 'guns', 'set', 'play']) { // every tab opens its own screen, and none of them sells anything
      await pg.click('#tab-' + t); assert.equal(await pg.getAttribute('#front', 'data-s'), t, `the ${t} tab opens`);
      assert.ok(!/coins|shop/i.test(await pg.innerText('#ui')), `nothing for sale on ${t}`);
    }
    await pg.click('#tab-op'); assert.equal(await pg.locator('#ui [data-key="hazard"]').count(), 0, 'shop looks are not listed');
    await pg.click('#me'); assert.equal(await pg.isVisible('#nameIn'), true); assert.equal(await pg.isHidden('#acct'), true, 'no account panel on the profile');
    await pg.click('#tab-play'); await pg.click('#playBtn'); await pg.waitForFunction(async () => (await import('/game.js')).state !== 'menu');
    assert.deepEqual(pg.errors, [], 'no page errors');
    console.log('browser (accounts off) ok');
    await pg.context().close(); // don't leave its match running behind the checks below

    // battle royale: a new player and one with everything unlocked are the same soldier
    const maxed = { xp: 1e7, wk: Array(6).fill(5000), wh: Array(6).fill(5000), att: [['mono', 'heavy', 'holo', 'tac', 'drum'], ['mono', 'heavy', 'holo', 'tac', 'drum'], ['mono', 'heavy', 'x10', 'tac', 'fast'], ['mono', 'heavy', 'x3', 'tac', 'drum'], [], []], loadout: [3, 0, 2], perks: ['quick', 'rush', 'legs'], nade: 'flash' };
    const inBR = async save => {
      const q = await page(PORT);
      await q.addInitScript(s => { localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'low', game: 'br', map: 'depot', bots: 3, name: s ? 'amimutted' : 'Newbie' })); if (s) localStorage.setItem('spudbrawl-progress', JSON.stringify(s)); }, save);
      await q.goto(`http://localhost:${PORT}/`); await q.waitForFunction(() => window.__spud?.state === 'menu');
      assert.match(await q.innerText('#ui'), /everyone starts equal/i, 'the menu says so');
      const out = await q.evaluate(() => {
        const s = __spud, p = s.player, menu = p.guns.length; s.newBrSeed('test'); s.startGame(); const start = p.guns.map(g => ({ ...g })); p.protectUntil = 0; p.drop = null; p.onGround = true; p.vel.set(0, 0, 0);
        s.newBrSeed('test'); const loot = s.CH.list.map(c => s.chestLoot(c.i)), guns = [];
        for (const [w, r, b] of [[3, 2, 2], [0, 0, 0], [2, 4, 1], [4, 1, 0], [1, 3, 3]]) {
          p.guns.length = p.ammo.length = 1; p.weapon = 0; const id = `t${w}`; s.addItem(id, { kind: 'gun', w, r, b, qty: 99 }, p.pos.x, p.pos.y, p.pos.z); s.useKey(p);
          const i = p.weapon, g = p.guns[i], spread = s.currentSpread(p); p.ammo[i] = 0; p.res = { light: 9, shells: 9, heavy: 9, rockets: 9 }; s.startReload(p); guns.push({ g: { ...g }, spread, reload: +(p.reloadEnd - p.reloadStart).toFixed(4) }); p.reloading = false;
          if (r < 4) { s.addItem(id + 'k', { kind: 'kit', qty: 1 }, p.pos.x, p.pos.y, p.pos.z); s.useKey(p); guns.push({ ...p.guns[p.weapon] }); }
        }
        // a drop goes out and comes back the same; nonsense comes back as nothing
        const gun = { kind: 'gun', w: 3, qty: 7, r: 4, b: 3 }, kit = { kind: 'kit', qty: 1 }, sent = s.decItems(s.encItems([gun, kit])), bad = s.decItems([0, 5, 1, 0, 53, 9, 0, 403, 9, 0, 999, 9, 0, -3, 9, 0, 3.5, 9, 9, 0, 1]), big = s.decItems([0, 3, 999]);
        // the drop key: what you put down stays there until you've walked away and come back
        const key = (t, c) => document.dispatchEvent(new KeyboardEvent(t, { code: c })), light = () => p.res.light, drops = [], stand = (x, z) => { p.pos.set(x, 0, z); p.vel.set(0, 0, 0); }, [cx, cz] = [s.SPAWNS[0][0], s.SPAWNS[0][1]]; stand(cx, cz); s.step(30);
        p.res = { light: 90, shells: 0, heavy: 0, rockets: 0 }; p.weapon = 0; s.CH.items.length = 0; key('keydown', 'KeyF'); key('keyup', 'KeyF'); drops.push(light(), s.CH.items.length);
        const at = p.pos.clone(), it = s.CH.items[0]; s.ents.forEach(e => { if (e !== p) e.alive = false; }); s.step(40); drops.push(light()); it.x += 9; s.step(2); it.x -= 9; p.pos.copy(at); s.step(4); drops.push(light());
        // out of the blimp you can be shot, falling or gliding; aboard you can't, and the dead don't stay up there
        const foe = s.ents.find(e => e.ai), sky = {}; for (const stage of ['ride', 'fall', 'glide']) {
          Object.assign(foe, { alive: true, hp: 100, armor: 0, protectUntil: 0, drop: { stage, at: 0 } }); foe.pos.set(p.pos.x + 12, 40, p.pos.z); foe.yaw = 0.7; foe.pitch = 0; p.pos.y = 40; p.crouch = 0;
          const m = s.hitC(foe, 1.25, foe.pos.clone()), o = s.eyePos(p), d = m.sub(o).normalize(); p.yaw = Math.atan2(-d.x, -d.z); p.pitch = Math.asin(d.y); p.guns = [s.WEAPONS[3]]; p.ammo = [30]; p.weapon = 0; p.nextShot = 0; p.reloading = false; p.onGround = true; p.vel.set(0, 0, 0); s.tryFire(p); sky[stage] = foe.hp < 100; }
        s.kill(foe, p); sky.after = foe.drop; p.pos.copy(at);
        // open every chest at once: more than the ground can hold, and still every gun is there
        s.newBrSeed('full'); s.startGame(); p.protectUntil = 0; p.drop = null; p.pos.set(500, 0, 500); for (let k = 0; k < 40; k++) s.addItem('junk' + k, { kind: 'ammo', type: 'light', qty: 30 }, 0, 0, 0); s.CH.list.forEach(c => s.openChest(c.i, p)); for (let k = 0; k < 140; k++) s.addItem('more' + k, { kind: 'ammo', type: 'light', qty: 30 }, 0, 0, 0);
        const gunsLeft = s.CH.list.every(c => s.CH.items.some(i => i.kind === 'gun' && i.id.startsWith('c' + c.i + ':'))); p.pos.copy(at);
        s.boom(p, 50); return { sky, gunsLeft, menu, start, loot, guns, sent, bad, big, drops, hp: p.hp, nade: s.throws(p) };
      });
      assert.deepEqual(q.errors, [], 'no page errors'); await q.context().close(); return out;
    };
    const fresh = await inBR(null), vet = await inBR(maxed);
    assert.deepEqual(vet, { ...fresh, menu: vet.menu }, 'the same start, loot, guns, spread, reload and blast damage');
    assert.deepEqual(fresh.start.map(g => g.name), ['Knife']); assert.equal(fresh.hp, 50, 'no perk softens a blast');
    assert.ok(fresh.loot.length > 5 && fresh.loot.every(l => l[0].kind === 'gun' && l[0].qty === brGun(l[0].w, l[0].r, l[0].b).mag && l[1].type === AMMO_OF[l[0].w]), 'every chest holds a gun and its ammo');
    assert.equal(fresh.guns[0].reload, +brGun(3, 2, 2).reload.toFixed(4), 'no perk speeds a reload'); assert.deepEqual(fresh.guns[0].g.att, ['sup', 'vert', 'holo']);
    assert.deepEqual([fresh.guns[1].rar, fresh.guns[1].att], [3, ['sup', 'vert', 'holo', 'ext']], 'a kit adds the next part');
    assert.deepEqual(fresh.sent, [{ kind: 'gun', w: 3, r: 4, b: 3, qty: 7 }, { kind: 'kit', qty: 1 }]); assert.deepEqual(fresh.bad, [], 'guns that cannot exist are dropped'); assert.equal(fresh.big[0].qty, 30, 'no more rounds than its magazine');
    assert.deepEqual(fresh.sky, { ride: false, fall: true, glide: true, after: null }, 'you can be shot out of the sky, but not on the blimp'); assert.ok(fresh.gunsLeft, 'no chest loses its gun when a lot is on the ground');
    assert.deepEqual(fresh.drops, [60, 1, 60, 90], 'a dropped pack stays down until you come back for it');
    console.log('battle royale fairness ok');

    // the inventory outside battle royale: numbers on hover, a new gun order that outlives a respawn, and nothing drops
    {
      const q = await page(PORT); await q.addInitScript(() => localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'low', game: 'ffa', map: 'depot', bots: 1, name: 'Newbie' })));
      await q.goto(`http://localhost:${PORT}/`); await q.waitForFunction(() => window.__spud?.state === 'menu');
      let r = await q.evaluate(async () => {
        const s = __spud, p = s.player, G = await import('/game.js'), $ = id => document.getElementById(id), names = () => p.guns.map(g => g.name), tile = i => document.querySelector(`[data-inv=g${i}]`); s.startGame(); s.step(2);
        p.protectUntil = Infinity; // keep the bot from killing the player during mouse input
        // the mouse coming loose as the inventory opens doesn't turn the view
        const look = () => [p.yaw, p.pitch].join(), nudge = () => { const e = new MouseEvent('mousemove', { bubbles: true, buttons: 1 }); Object.defineProperty(e, 'movementX', { value: 90 }); Object.defineProperty(e, 'movementY', { value: 40 }); document.dispatchEvent(e); };
        G.openInv(); const v0 = look(); nudge(); window.__still = look() === v0; G.closeInv(false);
        const before = names(), held = p.guns[p.weapon].name; G.openInv(); tile(1).dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' })); const tip = $('invTip').innerText.replace(/\s+/g, ' ');
        tile(1).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); const kept = names();
        window.__bk = { before, held, tip, kept }; return window.__bk;
      }), swapped = [r.before[1], r.before[0], ...r.before.slice(2)];
      // drag with the real mouse while running: letting go of a key mid-drag counts, and crouch slides with the inventory open
      const mid = async i => { const o = await q.locator(`#invGuns [data-s="${i}"]`).boundingBox(); return [o.x + o.width / 2, o.y + o.height / 2]; }, held = () => q.evaluate(() => Object.keys(__spud.keys).filter(k => __spud.keys[k]).join());
      const drag = async (from, to, during) => { await q.mouse.move(...from); await q.mouse.down(); await q.mouse.move(from[0] + 12, from[1]); await q.mouse.move(...to, { steps: 3 }); await during?.(); await q.mouse.up(); }, names = () => q.evaluate(() => __spud.player.guns.map(g => g.name));
      await q.keyboard.down('KeyW'); await q.keyboard.down('ShiftLeft');
      // Sample the first simulation tick after the real keydown. A render
      // frame between Playwright calls can otherwise consume the crouch tap.
      const crouch = await q.evaluate(async () => {
        const code = (await import('/game.js')).binds.crouch;
        document.addEventListener('keydown', e => {
          if (e.code !== code) return;
          const p = __spud.player;
          // Fixed Depot spawn. A jump pad legitimately ends a slide in the same tick.
          p.pos.set(-31, 0, -25); p.vel.set(0, 0, 0);
          p.sprint = true; p.onGround = true; p.slideReady = 0;
          __spud.step(1); window.__slid = p.slide > 0;
        }, { once: true });
        return code;
      });
      await q.keyboard.press(crouch);
      const slid = await q.evaluate(() => window.__slid); await q.keyboard.up('ShiftLeft');
      await drag(await mid(0), await mid(1), () => q.keyboard.up('KeyW')); const stuck = await held(), after = await names(); await drag(await mid(0), [640, 60]); const out = await names();
      r = { ...r, after, out, ...await q.evaluate(async () => { const s = __spud, p = s.player, G = await import('/game.js'), names = () => p.guns.map(g => g.name), still = p.guns[p.weapon].name, open = G.invOpen;
        G.closeInv(); for (let i = 0; i < 3; i++) { G.openInv(); G.closeInv(); } await new Promise(d => setTimeout(d, 600)); const state = s.state; G.respawn(p); const back = names(); s.startGame(); return { still, open, state, back, next: names(), hidden: document.getElementById('inv').hidden }; }) };
      assert.ok(await q.evaluate(() => window.__still), 'the view holds still while the inventory is open');
      assert.ok(slid, 'you can slide with the inventory open'); assert.equal(stuck, '', 'a key let go of while dragging a gun is let go of'); assert.ok(r.open, 'a drag does not close it'); assert.equal(r.state, 'playing', 'opening and closing it fast does not pause');
      assert.match(r.tip, /Damage .*Fire rate .*Magazine .*Range /, 'hovering a gun shows its numbers'); assert.deepEqual(r.kept, r.before, 'right click drops nothing');
      assert.deepEqual([r.after, r.out, r.back], [swapped, swapped, swapped], 'a swap sticks, and dragging out drops nothing'); assert.equal(r.still, r.held, 'the gun in your hands stays there');
      assert.deepEqual(r.next, r.before, 'a new match starts from your loadout'); assert.ok(r.hidden); assert.deepEqual(q.errors, [], 'no page errors'); await q.context().close(); console.log('inventory ok');
    }

    // accounts on (mock Supabase): magic link, balance, spin, buy, sign out
    const b = await page(AP), profile = async () => { await b.waitForFunction(() => window.__spud?.state === 'menu'); await b.click('#me'); }; // the account is on the profile screen
    const signedIn = async () => { await profile(); await b.waitForSelector('#acctIn:not([hidden])'); };
    await b.goto(`http://localhost:${AP}/`);
    await profile(); await b.waitForSelector('#acct:not([hidden]) #acctOut:not([hidden])');
    await b.fill('#acctEmail', 'b@example.com'); await b.click('#acctSend');
    await b.waitForFunction(() => /Check b@example.com/.test(document.getElementById('acctMsg').textContent));
    assert.deepEqual(otp.at(-1), { body: { email: 'b@example.com', create_user: true }, redirect: `http://localhost:${AP}/`, apikey: 'anon-key' });
    const saved = P.newProgress(), guest = P.newProgress();
    saved.xp = 1000; saved.wk[0] = 10;
    guest.xp = 2000; guest.wk[1] = 10; guest.camo[1] = 'woodland';
    await b.evaluate(p => localStorage.setItem('spudbrawl-progress', JSON.stringify(p)), guest);
    Object.assign(db.get(UB), { coins: 700, last_spin: null, owned: [], progress: saved });
    await b.goto('about:blank'); // the link opens as a fresh page load
    await b.goto(`http://localhost:${AP}/#access_token=tok-b&refresh_token=r-b&expires_in=3600&token_type=bearer&type=magiclink`);
    await signedIn();
    await b.waitForFunction(() => document.getElementById('acctCoins').textContent === '700 coins');
    assert.equal(await b.evaluate(() => location.hash), '', 'tokens cleared from the address bar');
    await b.waitForFunction(() => __spud.prog.wk[0] === 10 && __spud.prog.wk[1] === 10);
    assert.equal(await b.evaluate(() => __spud.prog.camo[1]), 'woodland');
    assert.deepEqual(db.get(UB).progress.wk.slice(0, 2), [10, 10]);
    assert.equal(await b.textContent('#acctEmailOut'), 'b@example.com');
    assert.equal(await b.isVisible('#coinBtn'), true, 'coin packs shown with Stripe configured');
    await b.click('#coinBtn'); assert.equal(await b.locator('#coinPacks button').count(), 3); assert.equal(await b.isVisible('#coinTest'), true);
    await b.click('#coinDone');

    await b.click('#spinBtn'); await b.click('#spinGo');
    await b.waitForFunction(() => /won|already own/.test(document.getElementById('spinMsg').textContent));
    assert.match(await b.textContent('#spinWhen'), /Next free spin in 2[34]:\d\d:\d\d/);
    assert.equal(await b.isDisabled('#spinGo'), true);
    const coinsNow = db.get(UB).coins;
    await b.click('#spinDone');
    assert.equal(await b.textContent("#acctCoins"), `${coinsNow.toLocaleString("en-US")} coins`);

    db.get(UB).coins = Math.max(coinsNow, 600);
    await b.reload(); await signedIn();
    assert.equal(await b.evaluate(() => __spud.prog.camo[1]), 'woodland', 'equipped after reload');
    await b.click('#tab-op');
    await b.click('#ui [data-key="hazard"]'); await b.click('#armBuy');
    await b.waitForFunction(() => /bought and equipped/.test(document.getElementById('say').textContent));
    assert.equal(await b.evaluate(() => window.__spud.prog.uniform), 'hazard');
    assert.ok(db.get(UB).owned.includes('hazard'));
    assert.equal(await b.getAttribute('#ui [data-key="hazard"]', 'aria-pressed'), 'true');
    await b.waitForTimeout(4500); // the batched cloud push
    assert.deepEqual(await b.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).wk.slice(0, 2)), [0, 10], 'account play leaves the guest slot intact');
    assert.equal(db.get(UB).progress.uniform, 'hazard', 'equipped look saved to the cloud');

    await b.click('#me'); await b.click('#acctOutBtn');
    await b.waitForSelector('#acctOut:not([hidden])');
    assert.equal(await b.evaluate(() => window.__spud.prog.uniform), 'olive', 'shop looks come off when signed out');
    // an expired session refreshes itself on load (rotating the refresh token); a dead one signs out
    await b.evaluate(() => localStorage.setItem('spudbrawl-auth', JSON.stringify({ access_token: 'stale', refresh_token: 'r-b', expires_at: 1 })));
    await b.reload(); await signedIn();
    assert.equal(await b.evaluate(() => __spud.prog.uniform), 'hazard', 'a guest tie cannot unequip a purchase');
    assert.equal(db.get(UB).progress.uniform, 'hazard');
    assert.deepEqual(await b.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-auth'))).then(s => [s.access_token, s.refresh_token]), ['tok-b', 'r-b2']);
    await b.evaluate(() => localStorage.setItem('spudbrawl-auth', JSON.stringify({ access_token: 'stale', refresh_token: 'used', expires_at: 1 })));
    await b.reload(); await profile(); await b.waitForFunction(() => /session ended/.test(document.getElementById('acctMsg').textContent));
    assert.equal(await b.isVisible('#acctOut'), true);
    // A lower-XP guest has independent progress. Switch accounts, change
    // local stats during the first POST and recover both saves after reload.
    const beforeSwitch = structuredClone(db.get(UB).progress);
    const independent = P.newProgress();
    independent.ev = ['frostfest'];
    independent.xp = 1000; independent.wk[2] = 10; independent.camo[2] = 'woodland';
    await b.evaluate(p => localStorage.setItem('spudbrawl-progress', JSON.stringify(p)), independent);
    const other = P.newProgress();
    other.xp = 5000; other.wk[0] = 50;
    db.get(UA).progress = other;
    let syncCalls = 0;
    await b.route('**/api/progress', async route => {
      syncCalls++;
      if (syncCalls === 1) return route.fulfill({ status: 409, json: {} });
      const response = await route.fetch();
      if (syncCalls === 2) await b.evaluate(async () => {
        __spud.prog.xp += 100; __spud.prog.wk[2]++;
        (await import('/game.js')).saveProgress();
      });
      await route.fulfill({ response });
    });
    await b.goto('about:blank');
    await b.goto(`http://localhost:${AP}/#access_token=tok-a&refresh_token=r-b&expires_in=3600&token_type=bearer&type=magiclink`);
    await signedIn();
    assert.equal(syncCalls, 3);
    await b.unroute('**/api/progress');
    assert.equal(await b.evaluate(() => __spud.prog.xp), 5000);
    assert.equal(db.get(UA).progress.wk[2], 0);
    assert.equal(await b.locator('#localCopies button').count(), 0);
    assert.deepEqual(db.get(UA).progress.ev, ['frostfest']);
    const peer = await b.context().newPage();
    await peer.goto(`http://localhost:${AP}/api/config`);
    await peer.evaluate(() => localStorage.removeItem('spudbrawl-auth'));
    await b.waitForSelector('#acctOut:not([hidden])');
    assert.equal(await b.evaluate(() => __spud.prog.xp), 1100);
    await peer.close();
    await b.reload(); await profile();
    assert.deepEqual(await b.evaluate(() => [__spud.prog.xp, __spud.prog.wk[2], __spud.prog.camo[2], __spud.prog.owned]), [1100, 11, 'woodland', []]);
    assert.equal(await b.locator('#localCopies button').count(), 0, 'no account data in guest backups');
    // Older local recovery copies still work and remain distinguishable.
    await b.evaluate(p => localStorage.setItem('spudbrawl-local-copies', JSON.stringify([p, { ...p, matches: 1 }])), independent);
    await b.reload(); await profile();
    const copies = b.locator('#localCopies button');
    assert.equal(new Set(await copies.allTextContents()).size, 2);
    await copies.first().click();
    assert.equal(await b.evaluate(() => __spud.prog.xp), 1000);
    await b.locator('#localCopies button').filter({ hasText: '1100 XP' }).click();
    assert.equal(await b.evaluate(() => __spud.prog.xp), 1100);
    assert.deepEqual(db.get(UB).progress, beforeSwitch, 'the other account is untouched');
    assert.deepEqual(b.errors, [], 'no page errors');
    console.log('browser (accounts on) ok');
  } finally { await browser.close(); }
  else await browser.close();
}
mock.close();
console.log('all ok');
process.exit(0);
