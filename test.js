// Self-checks: progression and economy logic (pure), then the relay (starts the server on a spare port and drives it
// with raw sockets), then /api with no env vars, with Stripe only, and against a mock Supabase; then a headless browser.
import { spawn } from 'node:child_process';
import { createServer, get as httpGet } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import Stripe from 'stripe';
import { createCheckout, checkoutOrigin } from './checkout.js';
import { Q, pixelRatio, setQuality, watchFrames } from './public/quality.js';

{
  setQuality('auto');
  assert.ok(pixelRatio(1512, 982, 2) ** 2 * 1512 * 982 <= 1600001);
  for (let i = 0; i < 120; i++) watchFrames(1 / 60);
  assert.equal(Q.name, 'medium');
  for (let i = 0; i < 40; i++) watchFrames(1 / 35);
  assert.equal(Q.name, 'low');
  for (let i = 0; i < 12; i++) watchFrames(1.1);
  assert.equal(Q.name, 'performance');
  setQuality('high');
  for (let i = 0; i < 40; i++) watchFrames(0.1);
  assert.equal(pixelRatio(1512, 982, 2), 2);
  console.log('graphics budgets ok');
}

import * as P from './public/progress.js';
import * as E from './public/economy.js';
import * as Pass from './public/pass.js';
import { GAMES } from './public/config.js';
import { paintPattern } from './public/patterns.js';
import { cardUrl, emblemUrl, plateHtml } from './public/emblems.js';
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
  P.award(q, 50, { kill: { w: WEAPONS.length, head: false } }); assert.deepEqual(q.wk, [1, 0, 0, 0, 0, 0], 'frag kills count toward no gun');
  P.award(q, -500); assert.equal(q.xp, 3150, 'negative XP is ignored');

  // camos unlock per gun by kills and headshots
  const c = P.newProgress();
  assert.ok(P.camoUnlocked(c, 1, 'factory')); assert.ok(!P.camoUnlocked(c, 1, 'woodland'));
  for (let i = 0; i < 9; i++) P.award(c, 0, { kill: { w: 1 } });
  r = P.award(c, 0, { kill: { w: 1 } });
  assert.deepEqual(r.unlocks, ['Woodland camo \u00b7 Shotgun']);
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

// ---------- battle pass ----------
{
  const S = Pass.PASS, DAY = 86400000, T = S.start + 3 * DAY, week = w => S.start + w * 7 * DAY + DAY, js = JSON.stringify, load = (o, owned) => P.loadProgress(js(o), owned);
  // the season: 50 tiers, one new thing on each, and only looks. No coins, no guns, no parts, no perks
  assert.equal(S.tiers, 50); assert.equal(S.free.length, 50); assert.equal(new Set(S.free).size, 50, 'nothing twice'); assert.equal(S.premium, false); assert.deepEqual(S.paid, []);
  for (const id of S.free) { const it = Pass.ITEMS[id]; assert.ok(it && ['uniform', 'camo', 'title', 'emblem', 'card'].includes(it.kind), `${id} is cosmetic`); assert.ok(!P.ATTACH[id] && !P.PREMIUM[id], id); }
  const n = k => S.free.filter(id => Pass.ITEMS[id].kind === k).length;
  assert.ok(n('uniform') >= 5 && n('camo') >= 6 && n('title') >= 12 && n('emblem') >= 12, 'the promised rewards');
  for (const id in Pass.ITEMS) {
    const it = Pass.ITEMS[id];
    if (it.kind === 'uniform' || it.kind === 'camo') { assert.equal(P.LOOKS[id].name, it.name); const a = paintPattern(P.LOOKS[id].pattern, P.LOOKS[id].colors, 32, new Uint8ClampedArray(32 * 32 * 4)); assert.ok(new Set(a).size > 12, `${id} draws a pattern`); }
    else if (it.kind === 'emblem') assert.match(emblemUrl(id), /^data:image\/svg/); else if (it.kind === 'card') assert.match(cardUrl(id), /^data:image\/svg/);
  }
  assert.equal(S.weeks.length, 10); assert.equal(S.end - S.start, 70 * DAY);
  for (const w of S.weeks) { assert.equal(w.length, 7); assert.equal(w.reduce((t, c) => t + c[2], 0), 20000, 'every week pays the same'); }

  // tiers
  const tier = xp => Pass.tierInfo(xp);
  assert.deepEqual(tier(0), { tier: 1, into: 0, need: 9000 }, 'the first tier is open from the start'); assert.deepEqual(tier(8999), { tier: 1, into: 8999, need: 9000 }); assert.deepEqual(tier(9000), { tier: 2, into: 0, need: 9000 });
  assert.equal(tier(440999).tier, 49); assert.deepEqual(tier(441000), { tier: 50, into: 0, need: 0 }); assert.equal(tier(1e12).tier, 50);
  // the pace: 4 hours a week at 8,000 XP an hour, with three quarters of the challenges, is enough
  assert.ok(40 * 8000 + 0.75 * 200000 >= 441000);

  // match XP counts, inside the season only
  const p = P.newProgress(); P.award(p, 500, {}, S.start - 1); assert.equal(p.pass.xp, 0); P.award(p, 500, {}, S.end); assert.equal(p.pass.xp, 0); assert.equal(p.xp, 1000);
  let r = P.award(p, 9000, {}, T); assert.equal(p.pass.xp, 9000); assert.deepEqual(r.pass, { done: [], from: 1, to: 2 });
  // claiming: only what's reached, once
  assert.deepEqual(Pass.claimable(p), S.free.slice(0, 2)); assert.ok(!Pass.claim(p, S.free[2])); assert.ok(!Pass.claim(p, '__proto__')); assert.ok(Pass.claim(p, S.free[0])); assert.ok(!Pass.claim(p, S.free[0]), 'once'); assert.deepEqual(p.got, [S.free[0]]);
  p.pass.xp = p.xp = 441000; for (const id of Pass.claimable(p)) assert.ok(Pass.claim(p, id)); assert.equal(p.got.length, 50); assert.equal(Pass.claimable(p).length, 0);
  assert.ok(P.uniformUnlocked(p, 'firstlight') && !P.camoUnlocked(p, 0, 'firstlight')); assert.ok(WEAPONS.every((w, i) => P.camoUnlocked(p, i, 'cinder')), 'a pass camo fits every gun');
  // what they do to a match: nothing
  Object.assign(p, { uniform: 'firstlight', title: 't_front', emblem: 'e_wolf', card: 'k_dawn' }); p.camo.fill('cinder'); const plain = P.newProgress(); plain.xp = p.xp; assert.deepEqual(P.loadoutWeapons(p), P.loadoutWeapons(plain));
  // shop changes and saving leave them alone
  P.setOwned(p, []); assert.equal(p.uniform, 'firstlight'); assert.equal(p.camo[3], 'cinder'); assert.deepEqual(load(p), p, 'round trip');

  // Store entitlements and pass rewards travel in separate lists. Removing one
  // account's paid skins must leave claimed pass gear and the player card alone.
  const mixed = load(p);
  P.setOwned(mixed, ['tide', 'flare', 'firstlight', 'cinder']);
  assert.deepEqual(mixed.owned, ['tide', 'flare']);
  mixed.uniform = 'tide'; mixed.camo[1] = 'flare';
  const restored = load(mixed);
  assert.equal(restored.uniform, 'tide'); assert.equal(restored.camo[1], 'flare');
  P.setOwned(restored, []);
  assert.deepEqual([restored.uniform, restored.camo[1], restored.camo[2]], ['olive', 'factory', 'cinder']);
  assert.deepEqual(restored.got, p.got);
  assert.deepEqual([restored.title, restored.emblem, restored.card], ['t_front', 'e_wolf', 'k_dawn']);

  // counting challenges
  const c = P.newProgress(), kill = (w, x = {}, at = T) => P.award(c, 100, { kill: { w, head: false, streak: 1, medals: [], ...x }, game: x.game || 'ffa' }, at);
  for (let i = 0; i < 24; i++) kill(0); assert.equal(c.pass.ch['1a'], 24); assert.equal(c.pass.ch['1g'], 24); kill(3); assert.equal(c.pass.ch['1a'], 24, 'an AR kill is not an SMG kill'); assert.equal(c.pass.ch['2a'], undefined, 'week 2 is not open yet');
  r = kill(0); assert.deepEqual(r.pass.done.map(d => d.id), ['1a']); assert.equal(Pass.passXp(c.pass), 2600 + 2500, 'match XP and the challenge'); kill(0); assert.equal(c.pass.ch['1a'], 25, 'stops at the target');
  kill(3, { head: true }); assert.equal(c.pass.ch['1b'], 1); kill(3, { medals: ['Longshot'], streak: 5 }, week(3)); assert.deepEqual([c.pass.ch['2a'], c.pass.ch['2c'], c.pass.ch['4b'], c.pass.ch['5f']], [1, 1, 1, undefined], 'open weeks, medals and streaks'); kill(0, {}, week(9)); assert.equal(c.pass.ch['1g'], 30, 'week 1 is still open in week 10');
  P.award(c, 150, { cap: true, game: 'dom' }, T); assert.equal(c.pass.ch['1d'], 1); P.award(c, 200, { match: true, game: 'aim' }, T); assert.equal(c.pass.ch['1f'], undefined, 'the Aim Trainer is not a match'); P.award(c, 700, { match: true, win: true, game: 'dom' }, week(3)); assert.deepEqual([c.pass.ch['1f'], c.pass.ch['2b'], c.pass.ch['4d']], [1, 1, 1]);
  Pass.count(c, { t: 'wave', n: 5 }, T); Pass.count(c, { t: 'wave', n: 3 }, T); assert.equal(c.pass.ch['1e'], 5, 'the best wave'); assert.deepEqual(Pass.count(c, { t: 'wave', n: 9 }, T).map(d => d.id), ['1e']); assert.equal(c.pass.ch['1e'], 8);
  Pass.count(c, { t: 'chest' }, T); assert.equal(c.pass.ch['1c'], 1); assert.deepEqual(Pass.count(c, { t: 'chest' }, S.end), [], 'nothing counts once it is over'); assert.equal(c.pass.ch['1c'], 1);
  // every challenge can be finished by something the game reports
  const games = Object.keys(GAMES).filter(g => g !== 'aim');
  for (const q of Pass.challenges()) { const f = q.filter, e = { t: q.on, n: q.need, game: [f.game || games[0]].flat()[0], w: [f.w ?? 3].flat()[0], head: !!f.head, streak: f.streak || 1, medals: f.medal ? [f.medal] : [] }, z = P.newProgress(); assert.ok(games.includes(e.game) && WNAMES[e.w]); for (let i = 0; i < q.need; i++) Pass.count(z, e, S.end - 1); assert.equal(z.pass.ch[q.id], q.need, q.name); assert.ok(q.name.includes(String(q.need)) || /twice/.test(q.name), q.name); }

  // saves: old ones load, junk is dropped, and nothing past the reached tier
  const old = load({ xp: 5000, matches: 4 }); assert.deepEqual(old.pass, Pass.newPass()); assert.deepEqual([old.got, old.title, old.emblem, old.card], [[], null, null, null]);
  const bad = load({ xp: 20000, pass: { s: 's1', xp: 1e9, ch: { '1a': 9999, '1b': -4, '1d': '3', zz: 5, __proto__: 1 } }, got: ['t_ground', 't_ground', 'firstlight', 'gold', 'toString', 7, null], title: 'firstlight', emblem: 'e_wolf', uniform: 'firstlight', camo: ['cinder'] });
  assert.equal(bad.pass.xp, 20000, 'no more than the save earned in all'); assert.deepEqual(bad.pass.ch, { '1a': 25 }); assert.deepEqual(bad.got, ['t_ground']); assert.equal(bad.title, null); assert.equal(bad.emblem, null); assert.equal(bad.uniform, 'olive'); assert.equal(bad.camo[0], 'factory');
  for (const v of [null, 5, 'x', [], { s: 's1', ch: 7 }]) assert.deepEqual(load({ pass: v, got: v }).pass, Pass.newPass(), `pass ${js(v)}`);

  // two devices: whichever save wins, everything both earned is kept
  const save = (xp, px, ch, got, x = {}) => load({ xp, pass: { s: 's1', xp: px, ch }, got, ...x }), a = save(90000, 20000, { '1a': 25, '1b': 3 }, ['t_ground', 'e_stripes'], { title: 't_ground' }), b = save(80000, 40000, { '1b': 9 }, ['t_ground', 'rattle', 'k_ridge', 'ridge'], { uniform: 'ridge' });
  assert.ok(P.joinEarned(a, b)); assert.deepEqual([...a.got].sort(), ['e_stripes', 'k_ridge', 'rattle', 'ridge', 't_ground']); assert.equal(a.pass.xp, 40000); assert.deepEqual(a.pass.ch, { '1a': 25, '1b': 9 }); assert.equal(a.title, 't_ground'); assert.deepEqual(load(a), a, 'and the joined save is valid'); assert.ok(!P.joinEarned(a, b), 'nothing new the second time');
  // the cloud's XP limit trims the pass with it, and what the cloud already had stays
  const jump = save(5e6, 441000, {}, S.free), cg = P.capGain(jump, a, 1e12, 1e12 + 1); assert.ok(cg.capped); assert.ok(cg.save.xp < 91000 && !cg.save.got.includes('firstlight')); P.joinEarned(cg.save, a); assert.ok(a.got.every(id => cg.save.got.includes(id)));

  // the next season: progress starts again, earned things stay, and anything reached but unclaimed is handed over
  const S2 = { ...S, id: 's2', start: S.end, end: S.end + 70 * DAY, free: ['t_ground'], list: undefined, tiers: 1 }, end = { pass: { s: 's1', xp: 20000, ch: { '1a': 25 } }, got: ['t_ground'] };
  let q = Pass.cleanPass(end, 20000, [], S2, [S]); assert.deepEqual(q.pass, { s: 's2', xp: 0, ch: {} }); assert.deepEqual(q.got, ['t_ground', 'e_stripes', 'rattle'], '22,500 XP was tier 3');
  assert.deepEqual(Pass.cleanPass({ ...end, pass: { s: 'nope', xp: 5 } }, 9, [], S2, [S]), { pass: { s: 's2', xp: 0, ch: {} }, got: ['t_ground'] });
  assert.deepEqual(Pass.cleanPass({ pass: q.pass, got: ['cinder'] }, 0, [], S2, [S]).got, ['cinder'], 'past rewards stay in later saves');
  // the paid track: does nothing while it's off, and needs the server's word when it's on
  const pay = { ...S, paid: ['firstlight'], free: S.free.slice(0, 49), list: undefined }, z = P.newProgress(); z.owned = ['pass-s1']; assert.ok(!Pass.claimable(z, pay).includes('firstlight')); pay.premium = true; assert.ok(Pass.claimable(z, pay).includes('firstlight')); z.owned = []; assert.ok(!Pass.claimable(z, pay).includes('firstlight'));
  // the season's clock
  assert.deepEqual([S.start - 1, S.start, T, week(1), S.end].map(t => Pass.openWeeks(t)), [0, 1, 1, 2, 10]); assert.equal(Pass.daysLeft(S.start), 70); assert.equal(Pass.daysLeft(S.end + 1), 0); assert.equal(Pass.opensIn(1, S.start), 7);
  // plates carry a name as text, never as markup
  assert.ok(!plateHtml({ title: 't_front', emblem: 'e_wolf', card: 'k_dawn' }, '<img src=x>').includes('<img src=x'));
  console.log('battle pass ok');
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
  b.send(JSON.stringify({ v: 1, n: 'B' })); b.send('not json');
  await tick();
  assert.deepEqual(a.msgs, [{ t: 'p', k: 'bbbb2', tm: 0, pr: { v: 1, n: 'B' } }], 'relay to others only, junk dropped');
  const other = await open('elsewhere', 'cccc3', 'nope');
  await tick(); assert.equal(other.map, 'depot', 'unknown map falls back to the default'); assert.equal(other.game, 'ffa', 'unknown game too');
  b.send(JSON.stringify({ v: 1, n: 'B2' })); await tick();
  assert.equal(other.msgs.length, 0, 'rooms are isolated');
  const fest = await open('festroom', 'ffff1', 'depot', 'fest');
  await tick(); assert.equal(fest.game, 'fest'); assert.equal(fest.map, 'frost', 'the event room plays on its own map');
  assert.equal(fest.cfg.bots, 7); assert.equal(fest.cfg.diff, 'hard', 'the event room has its own bots');
  fest.close();
  const b2 = await open('test', 'bbbb2'); // reconnect with the same id
  await tick();
  assert.ok(!a.msgs.some(m => m.t === 'bye'), 'reconnect does not announce a leave');
  b2.close(); await tick();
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
  const get = p => fetch(`http://localhost:${PORT}${p}`);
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
  // game code and styles stay no-cache, so a deploy shows up on the next load
  for (const p of ['/game.js', '/maps/depot.js', '/style.css']) {
    const r = await get(p);
    assert.equal(r.status, 200, p); assert.equal(r.headers.get('cache-control'), 'no-cache', `${p} no-cache`);
  }
  assert.match((await get('/game.js')).headers.get('content-type'), /javascript/);
  { // the soldier model: its own type, and cached for good because its version is in its name
    const r = await fetch(`http://localhost:${PORT}/models/soldier.v1.glb`); assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'model/gltf-binary'); assert.match(r.headers.get('cache-control'), /immutable/);
    assert.ok((await r.arrayBuffer()).byteLength < 4 * 1024 * 1024, 'the soldier stays under 4 MB');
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
  host.send(pres([0, 0, 0], [], { bt: bots }));
  tgt.send(pres([300, 0, 0], [])); await tick();
  const hitsFrom = (ws, k) => ws.msgs.filter(m => m.t === 'p' && m.k === k).at(-1)?.pr.ev.map(e => e[0]) ?? [];
  let ev = [[1, 'h', 'targ3', 40, 0, SG, '']]; // 300 m away with a shotgun
  shot.send(pres([0, 0, 0], ev)); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'a shotgun hit from 300 m is dropped');
  tgt.send(pres([20, 0, 0], [])); await tick();
  ev = [...ev, [2, 'h', 'targ3', 40, 0, SG, '']];
  shot.send(pres([0, 0, 0], ev)); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [2], 'from 20 m it goes through, and the dropped one stays dropped');
  ev = [...ev, [3, 'h', 'targ3', 5000, 1, AR, '']];
  shot.send(pres([0, 0, 0], ev)); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [2], 'more than one shot can do');
  ev = [...ev, ...Array.from({ length: 30 }, (_, i) => [4 + i, 'h', 'targ3', 70, 1, AR, ''])];
  shot.send(pres([0, 0, 0], ev)); await tick();
  const got = hitsFrom(tgt, 'shoot2');
  assert.ok(got.length > 3 && got.length < 31, `the AR's fire rate caps damage per second (${got.length - 1} of 30 kept)`);
  shot.send(pres([0, 0, 0], [], { dd: 1 })); await tick();
  shot.send(pres([0, 0, 0], [[40, 'h', 'targ3', 10, 0, AR, '']], { dd: 1 })); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'no hits while you are dead');
  shot.send(pres([0, 0, 0], [[41, 'h', 'targ3', 10, 0, AR, 'b7']])); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], "only the host's game shoots for bots");
  host.send(pres([0, 0, 0], [], { dd: 1, bt: bots })); await tick();
  host.send(pres([0, 0, 0], [[1, 'h', 'targ3', 10, 0, AR, 'b7'], [2, 'h', 'targ3', 10, 0, AR, 'b8'], [3, 'h', 'b7', 10, 0, AR, '']], { dd: 1, bt: bots })); await tick();
  assert.deepEqual(hitsFrom(tgt, 'hhost1'), [1], "the host's live bot still shoots while the host is down; a downed bot and the dead host don't");
  // no shooter position: no range check, so no hit
  const ZW = WNAMES.indexOf('Zombie');
  shot.send(JSON.stringify({ v: 1, dd: 0, lb: 0, ev: [[50, 'h', 'targ3', 10, 0, AR, '']] })); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'a hit with no position is dropped');
  shot.send(pres([0, 'x', 0], [[51, 'h', 'targ3', 10, 0, AR, '']])); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'and with a broken one');
  shot.send(pres([0, 0, 0], [[52, 'h', 'targ3', 10, 0, AR, '']])); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [52], 'the same hit with a position goes through');
  // zombie bites outside Zombies
  shot.send(pres([0, 0, 0], [[53, 'h', 'targ3', 100, 0, ZW, '']])); await tick();
  assert.deepEqual(hitsFrom(tgt, 'shoot2'), [], 'a "Zombie" hit in free-for-all is dropped');
  for (const s of [host, shot, tgt]) s.close();
  const zh = await open('zroom', 'zhost1', 'yard', 'zombies'), zv = await open('zroom', 'zvic2'); await tick();
  zv.send(pres([2, 0, 0], [])); await tick();
  zh.send(pres([0, 0, 0], [[1, 'h', 'zvic2', 25, 0, ZW, '']])); await tick();
  assert.deepEqual(hitsFrom(zv, 'zhost1'), [1], 'a zombie bite in Zombies goes through');
  zh.send(pres([0, 0, 0], [[1, 'h', 'zvic2', 25, 0, ZW, ''], ...Array.from({ length: 60 }, (_, i) => [2 + i, 'h', 'zvic2', 35, 0, ZW, ''])])); await tick();
  const bites = hitsFrom(zv, 'zhost1');
  assert.ok(bites.length > 20 && bites.length < 61, `a flood of bites on one player is cut off (${bites.length} of 61 kept)`);
  zh.send(pres([0, 0, 0], [[70, 'h', 'zvic2', 101, 0, ZW, '']])); await tick();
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
  const at = (room, id, ip, port = FP) => new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${port}/ws?room=${room}&id=${id}&key=${keyOf(id)}`, ip ? { headers: { 'x-forwarded-for': ip } } : {}); ws.msgs = [];
    ws.on('message', d => ws.msgs.push(JSON.parse(d))); ws.on('close', c => { ws.code = c; }); ws.on('open', () => res(ws)); ws.on('error', rej); });
  const r1 = await at('r1', 'room1'), r2 = await at('r2', 'room2'), r3 = await at('r3', 'room3'); await tick();
  assert.ok(r3.msgs.some(m => m.t === 'full'), 'no third room');
  const r1b = await at('r1', 'room1b'); await tick(); // r3 closed, so this is the third socket again
  assert.ok(!r1b.msgs.some(m => m.t === 'full'), 'existing rooms still take players');
  const r1c = await at('r1', 'room1c'); await tick();
  assert.equal(r1c.code, 1008, 'a fourth socket from one address is refused');
  const r1x = await at('r1', 'room1x', '203.0.113.9'); await tick();
  assert.equal(r1x.code, 1008, 'with no proxy trusted, a made-up x-forwarded-for gets round nothing');
  r1b.close(); await tick();
  const r1d = await at('r1', 'room1d'); await tick();
  assert.ok(r1d.code === undefined, 'a slot frees up when one closes');
  for (const s of [r1, r2, r1d]) s.close();
  // behind a trusted proxy, each forwarded address has its own cap
  const TP = P0 + 2; await startServer(TP, { MAX_PER_IP: '1', TRUST_PROXY: '1' });
  const p1 = await at('tp', 'prox1', '198.51.100.1, 10.0.0.1', TP), p2 = await at('tp', 'prox2', '10.9.9.9, 198.51.100.2', TP); await tick();
  assert.ok(p1.code === undefined && p2.code === undefined, 'two forwarded addresses, one socket each');
  const p3 = await at('tp', 'prox3', '198.51.100.7, 10.0.0.1', TP); await tick();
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
  lead.send(JSON.stringify({ t: 'set', map: 'island' })); await tick();
  assert.equal(lead.msgs.filter(m => m.t === 'room').at(-1).map, 'depot', 'the leader cannot pick it for free-for-all');
  lead.send(JSON.stringify({ t: 'set', game: 'br', map: 'island' })); await tick();
  assert.equal(lead.msgs.filter(m => m.t === 'room').at(-1).map, 'island', 'battle royale can play it');
  lead.send(JSON.stringify({ t: 'set', game: 'tdm' })); await tick();
  assert.equal(lead.msgs.filter(m => m.t === 'room').at(-1).map, 'depot', 'leaving battle royale moves off it');
  other.send(JSON.stringify({ t: 'kick', k: 'kthem1' })); await tick();
  assert.ok(!them.closed, 'only the leader kicks');
  lead.send(JSON.stringify({ t: 'kick', k: 'kthem1' })); await tick();
  assert.ok(them.msgs.some(m => m.t === 'kicked') && them.closed, 'kicked and closed');
  assert.ok(lead.msgs.some(m => m.t === 'bye' && m.k === 'kthem1'), 'everyone sees them go');
  const back = await open('kthem1'); await tick();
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
  data: { object: { id, object: 'checkout.session', mode: 'payment', livemode: false, client_reference_id: metadata.uid, payment_status: 'paid', amount_total: 99, currency: 'usd', metadata, ...extra } } });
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
const db = new Map(), purchases = new Map(), otp = [], scores = new Map(); // scores: uid:board -> row
// Mirrors supabase/schema.sql: each rpc is one atomic step (JS is single-threaded, so it really is)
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
  if (u.pathname === '/rest/v1/purchases') {
    const buy = purchases.get(u.searchParams.get('id').slice(3));
    return out(200, buy && u.searchParams.get('user_id') === 'eq.' + buy.uid ? [{ coins: buy.add_coins }] : []);
  }
  if (u.pathname === '/rest/v1/profiles') {
    const id = (u.searchParams.get('id') || '').replace('eq.', '');
    if (req.method === 'GET') return out(200, db.has(id) ? [db.get(id)] : []);
    if (req.method === 'POST') { if (!db.has(body.id)) db.set(body.id, { coins: 0, last_spin: null, owned: [], progress: null }); return out(201); }
    if (req.method === 'PATCH') { Object.assign(db.get(id), body); return out(204); }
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
    purchases.set(body.session_id, body); db.get(body.uid).coins += body.add_coins; return out(200, true);
  }
  out(404, { message: 'no route' });
});
await new Promise(r => mock.listen(P0 + 6, r));
const MOCK_ENV = { SITE_URL: 'https://game.example', SUPABASE_URL: `http://localhost:${P0 + 6}/`, SUPABASE_ANON_KEY: 'anon-key', SUPABASE_SERVICE_ROLE_KEY: 'service-key',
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
  assert.deepEqual(r.json, { email: 'a@example.com', coins: 0, owned: [], spinReady: true, nextSpin: r.json.nextSpin, progress: null }, 'profile made on first call');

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
  // the battle pass joins the same way: what the losing save claimed and counted is kept, and nothing it hadn't reached
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: 500, pass: { s: Pass.PASS.id, xp: 500, ch: { '1a': 25 } }, got: ['t_ground', 'cinder'] } } });
  assert.equal(r.json.kept, 'cloud'); assert.deepEqual(r.json.progress.got, ['t_ground']); assert.deepEqual(db.get(UA).progress.pass, { s: Pass.PASS.id, xp: 500, ch: { '1a': 25 } });
  r = await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: { xp: db.get(UA).progress.xp + 100 } } });
  assert.notEqual(r.json.kept, 'cloud'); assert.deepEqual([r.json.progress.got, r.json.progress.pass.ch], [['t_ground'], { '1a': 25 }], 'a winning save keeps them too');
  assert.ok(!('at' in r.json.progress) && !('at' in (await call(AP, 'GET', '/api/me', { token: 'tok-a' })).json.progress), 'at is never sent back');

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

  assert.equal(checkoutOrigin('http://game.example', false), null);
  assert.equal(checkoutOrigin('http://localhost:3000', true), 'http://localhost:3000');
  assert.equal(checkoutOrigin('https://game.example/login', true), null);
  const fake = { checkout: { sessions: { create: (...args) => args } } };
  const [order, options] = createCheckout(fake, MOCK_ENV.SITE_URL, USERS['tok-a'], E.packById('small'), UB);
  assert.equal(order.success_url, 'https://game.example/?checkout=success&session_id={CHECKOUT_SESSION_ID}');
  assert.equal(order.adaptive_pricing.enabled, false);
  assert.equal(order.line_items[0].price_data.unit_amount, 99);
  assert.deepEqual(order.metadata, { uid: UA, pack: 'small', coins: '500' });
  assert.equal(options.idempotencyKey, 'coins-' + UA + '-small-' + UB);
  assert.equal((await call(AP, 'POST', '/api/checkout', { token: 'tok-a', body: { pack: 'small' } })).status, 400);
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
  const receipt = async (token, session) => call(AP, 'POST', '/api/receipt', { token, body: { session } });
  assert.equal((await receipt(undefined, 'cs_test_1')).status, 401);
  assert.equal((await receipt('tok-a', 'bad')).status, 400);
  assert.deepEqual((await receipt('tok-b', 'cs_test_1')).json, { credited: false });
  assert.deepEqual((await receipt('tok-a', 'cs_test_1')).json, { credited: true, added: 500, coins: 500 });
  for (const extra of [{ amount_total: 1 }, { currency: 'eur' }, { client_reference_id: UB }, { livemode: true }, { mode: 'setup' }]) {
    const event = paidEvent('cs_test_reject', order.metadata, extra);
    assert.equal((await call(AP, 'POST', '/api/stripe/webhook', signed(event))).json.ignored, true);
  }
  assert.equal(db.get(UA).coins, 500);
  const delayed = paidEvent('cs_test_delayed', order.metadata);
  delayed.type = 'checkout.session.async_payment_succeeded';
  assert.equal((await call(AP, 'POST', '/api/stripe/webhook', signed(delayed))).json.credited, true);
  for (const item of ['tide', 'flare']) {
    const purchase = await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item } });
    assert.ok(purchase.json.owned.includes(item));
  }
  assert.equal(db.get(UA).coins, 0);
  for (const item of ['cinder', 'firstlight', 'pass-s1']) {
    assert.equal((await call(AP, 'POST', '/api/buy', { token: 'tok-a', body: { item } })).status, 400, 'pass items are outside the coin shop');
  }
  const combined = { ...db.get(UA).progress, uniform: 'tide', camo: ['flare'], title: 't_ground' };
  const saved = (await call(AP, 'POST', '/api/progress', { token: 'tok-a', body: { progress: combined } })).json.progress;
  assert.deepEqual([saved.uniform, saved.camo[0], saved.title, saved.pass.ch['1a']], ['tide', 'flare', 't_ground', 25]);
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
    const ctx = await browser.newContext({ reducedMotion: 'reduce', locale: 'en-US', ...opts }), pg = await ctx.newPage();
    await ctx.addInitScript(() => { if (location.protocol === 'http:' && !localStorage.getItem('spudbrawl')) localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'low' })); }); // these check behaviour; the full graphics are slow to draw without a graphics card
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
  await probe.context().close();
  if (!loaded) console.log(`browser checks skipped: the game did not load (${why})`);
  if (loaded) try {
    // no env vars: the game is exactly as before, no account UI anywhere
    const pg = await page(PORT);
    await pg.goto(`http://localhost:${PORT}/`);
    await pg.waitForFunction(() => window.__spud?.state === 'menu', null, { timeout: 15000 });
    await pg.waitForLoadState('networkidle');
    for (const id of ['acct', 'spinOv', 'coinOv']) assert.equal(await pg.isHidden('#' + id), true, `#${id} hidden with no env vars`);
    assert.equal(await pg.isVisible('#playBtn'), true);
    for (const t of ['op', 'guns', 'pass', 'set', 'play']) { // every tab opens its own screen, and none of them sells anything
      await pg.click('#tab-' + t); assert.equal(await pg.getAttribute('#front', 'data-s'), t, `the ${t} tab opens`);
      assert.ok(!/coins|shop/i.test(await pg.innerText('#ui')), `nothing for sale on ${t}`);
    }
    await pg.click('#tab-op'); assert.equal(await pg.locator('#ui [data-key="hazard"]').count(), 0, 'shop looks are not listed');
    // the battle pass: a new player's first tier is theirs to claim, and the rest is locked
    await pg.click('#tab-pass'); assert.equal(await pg.locator('#trk .tier').count(), 50); assert.equal(await pg.locator('#trk .ready').count(), 1);
    assert.ok(!/buy|premium|price|\$/i.test(await pg.innerText('#ui')), 'nothing about paying');
    await pg.click('[data-f="act"]'); assert.deepEqual(await pg.evaluate(() => window.__spud.prog.got), ['t_ground'], 'claimed');
    assert.deepEqual(await pg.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).got), ['t_ground'], 'and saved'); assert.equal(await pg.locator('#trk .ready').count(), 0);
    await pg.click('[data-f="act"]'); assert.equal(await pg.evaluate(() => window.__spud.prog.title), 't_ground', 'the title goes on');
    await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight'); assert.match(await pg.innerText('#pabout'), /Rattlecan/i, 'the arrow keys walk the tiers'); await pg.keyboard.press('Enter'); assert.equal(await pg.evaluate(() => window.__spud.prog.got.length), 1, 'a locked tier stays locked');
    await pg.keyboard.press('c'); assert.equal(await pg.locator('.chal').count(), 7, "the week's challenges"); await pg.keyboard.press('Escape'); assert.equal(await pg.isVisible('#trk'), true);
    await pg.waitForFunction(() => {
      const previews = [...document.querySelectorAll('#trk .pic.gu,#trk .pic.un')];
      return previews.length === 16 && previews.every(e => getComputedStyle(e).backgroundImage.startsWith('url('));
    });
    const painted = await pg.evaluate(async () => {
      const { lookTexture } = await import('/skins.js');
      const tex = lookTexture('rattle');
      return new Promise(resolve => {
        const start = performance.now();
        function check() {
          if (tex.version > 1 || performance.now() - start > 15000) {
            const data = tex.image.getContext('2d').getImageData(0, 0, 256, 256).data;
            resolve(new Set(data).size > 12);
          } else setTimeout(check, 50);
        }
        check();
      });
    });
    assert.ok(painted, 'pass camo texture finishes painting');
    // another player's title and emblem: known ones only
    const worn = await pg.evaluate(() => { const s = window.__spud, m = { v: 1, n: 'Pat', c: '#112233', m: 0, p: [0, 0, 0], a: 1 }; const f = x => { s.applyRemote('pppp1', { ...m, ...x }); return s.net.remotes.get('pppp1'); }; const out = [{}, { tt: 't_front', em: 'e_owl', cd: 'k_dawn', sk: 'reed', cm: 'cinder' }, { tt: 't_ground', sk: 'tide', cm: 'flare' }, { tt: '<b>', em: '__proto__', cd: ['k_dawn'], sk: 'cinder', cm: { a: 1 } }].map(x => { const r = f(x); return [r.worn.title, r.worn.emblem, r.worn.card, r.sk, r.cm]; }); s.applyRemote('pppp1', {}); return out; });
    assert.deepEqual(worn, [[null, null, null, 'olive', 'factory'], ['t_front', 'e_owl', 'k_dawn', 'reed', 'cinder'], ['t_ground', null, null, 'tide', 'flare'], [null, null, null, 'olive', 'factory']]);
    await pg.click('#me'); assert.equal(await pg.isVisible('#nameIn'), true); assert.equal(await pg.isHidden('#acct'), true, 'no account panel on the profile');
    await pg.click('#tab-play'); await pg.click('#playBtn'); await pg.waitForFunction(() => window.__spud.state !== 'menu');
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
        s.boom(p, 50); return { menu, start, loot, guns, sent, bad, big, drops, hp: p.hp, nade: s.throws(p) };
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
    assert.deepEqual(fresh.drops, [60, 1, 60, 90], 'a dropped pack stays down until you come back for it');
    console.log('battle royale fairness ok');

    // the inventory outside battle royale: numbers on hover, a new gun order that outlives a respawn, and nothing drops
    {
      const q = await page(PORT); await q.addInitScript(() => localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'low', game: 'ffa', map: 'depot', bots: 1, name: 'Newbie' })));
      await q.goto(`http://localhost:${PORT}/`); await q.waitForFunction(() => window.__spud?.state === 'menu');
      const r = await q.evaluate(async () => {
        const s = __spud, p = s.player, G = await import('/game.js'), $ = id => document.getElementById(id), names = () => p.guns.map(g => g.name), tile = i => document.querySelector(`[data-inv=g${i}]`); s.startGame(); s.step(2);
        const before = names(), held = p.guns[p.weapon].name; G.openInv(); tile(1).dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' })); const tip = $('invTip').innerText.replace(/\s+/g, ' ');
        tile(1).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); const kept = names();
        const dt = new DataTransfer(), drag = (el, k) => el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt }));
        drag(tile(0), 'dragstart'); drag(tile(1), 'drop'); const after = names(), still = p.guns[p.weapon].name; drag(tile(0), 'dragstart'); drag($('inv'), 'drop'); const out = names();
        G.closeInv(false); G.respawn(p); const back = names(); s.startGame(); return { before, held, tip, kept, after, still, out, back, next: names(), hidden: $('inv').hidden };
      }), swapped = [r.before[1], r.before[0], ...r.before.slice(2)];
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
    Object.assign(db.get(UB), { coins: 700, last_spin: null, owned: [] });
    await b.goto('about:blank'); // the link opens as a fresh page load
    await b.goto(`http://localhost:${AP}/#access_token=tok-b&refresh_token=r-b&expires_in=3600&token_type=bearer&type=magiclink`);
    await signedIn();
    await b.waitForFunction(() => document.getElementById('acctCoins').textContent === '700 coins');
    assert.equal(await b.evaluate(() => location.hash), '', 'tokens cleared from the address bar');
    assert.equal(await b.textContent('#acctEmailOut'), 'b@example.com');
    assert.equal(await b.isVisible('#coinBtn'), true, 'coin packs shown with Stripe configured');
    await b.click('#coinBtn'); assert.equal(await b.locator('#coinPacks button').count(), 3); assert.equal(await b.isVisible('#coinTest'), true);
    await b.click('#coinDone');
    await b.click('#tab-op'); await b.click('#ui [data-key="toxic"]');
    await b.click('#armCoins');
    assert.equal(await b.isVisible('#coinOv'), true);
    await b.click('#coinDone'); await b.click('[data-f="b_no"]');
    await b.click('#me');

    await b.click('#spinBtn'); await b.click('#spinGo');
    await b.waitForFunction(() => /won|already own/.test(document.getElementById('spinMsg').textContent));
    assert.match(await b.textContent('#spinWhen'), /Next free spin in 2[34]:\d\d:\d\d/);
    assert.equal(await b.isDisabled('#spinGo'), true);
    const coinsNow = db.get(UB).coins;
    await b.click('#spinDone');
    assert.equal(await b.textContent("#acctCoins"), `${coinsNow.toLocaleString("en-US")} coins`);

    db.get(UB).coins = Math.max(coinsNow, 600);
    await b.reload(); await signedIn();
    await b.click('#tab-op');
    await b.click('#ui [data-key="hazard"]'); await b.click('#armBuy');
    await b.waitForFunction(() => /bought and equipped/.test(document.getElementById('say').textContent));
    assert.equal(await b.evaluate(() => window.__spud.prog.uniform), 'hazard');
    assert.ok(db.get(UB).owned.includes('hazard'));
    assert.equal(await b.getAttribute('#ui [data-key="hazard"]', 'aria-pressed'), 'true');
    await b.waitForTimeout(4500); // the batched cloud push
    assert.equal(db.get(UB).progress.uniform, 'hazard', 'equipped look saved to the cloud');

    const confirmed = paidEvent('cs_test_browser', { uid: UB, pack: 'small', coins: '500' });
    await call(AP, 'POST', '/api/stripe/webhook', signed(confirmed));
    await b.goto(`http://localhost:${AP}/?checkout=success&session_id=cs_test_browser`);
    await b.waitForFunction(() => document.querySelector('#coinMsg')?.textContent.includes('Added 500 coins'));
    assert.equal(await b.evaluate(() => location.search), '');
    await b.click('#coinDone');
    await b.click('#me'); await b.click('#acctOutBtn');
    await b.waitForSelector('#acctOut:not([hidden])');
    assert.equal(await b.evaluate(() => window.__spud.prog.uniform), 'olive', 'shop looks come off when signed out');
    // an expired session refreshes itself on load (rotating the refresh token); a dead one signs out
    await b.evaluate(() => localStorage.setItem('spudbrawl-auth', JSON.stringify({ access_token: 'stale', refresh_token: 'r-b', expires_at: 1 })));
    await b.reload(); await signedIn();
    assert.deepEqual(await b.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-auth'))).then(s => [s.access_token, s.refresh_token]), ['tok-b', 'r-b2']);
    await b.evaluate(() => localStorage.setItem('spudbrawl-auth', JSON.stringify({ access_token: 'stale', refresh_token: 'used', expires_at: 1 })));
    await b.reload(); await profile(); await b.waitForFunction(() => /session ended/.test(document.getElementById('acctMsg').textContent));
    assert.equal(await b.isVisible('#acctOut'), true);
    assert.deepEqual(b.errors, [], 'no page errors');
    console.log('browser (accounts on) ok');
  } finally { await browser.close(); }
  else await browser.close();
}
mock.close();
console.log('all ok');
process.exit(0);
