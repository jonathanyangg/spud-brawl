// Saved progression: XP and levels, uniforms, weapon camos and attachments. Pure logic, no DOM.
// Progress lives in this browser's localStorage, so it is per device and easy to edit; fine among friends.
// Signed-in players also keep a cloud copy; coins and owned shop items live only on the server.
import { PERKS, PERK_DEFAULT, WEAPONS, THROWABLES } from './config.js';
import { ATTACH, CARRY, applyParts, attachFits } from './attachments.js';
export { ATTACH };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const N = WEAPONS.length;

export const MAX_LEVEL = 55;
export const ZOMBIE_XP_SCALE = 0.4;
export const XP = { kill: 100, head: 50, frag: 50, streak: 50, match: 200, win: 500 };
export const xpToNext = level => 400 + 200 * level;
export function levelInfo(xp) {
  let level = 1, need = xpToNext(1);
  while (level < MAX_LEVEL && xp >= need) { xp -= need; level++; need = xpToNext(level); }
  return level >= MAX_LEVEL ? { level, into: 0, need: 0 } : { level, into: xp, need };
}

// Looks are shared by uniforms and guns. 'factory' keeps the model's own colors.
export const LOOKS = {
  factory:  { name: 'Factory',    pattern: 'none' },
  olive:    { name: 'Olive drab', pattern: 'solid',   colors: ['#55593f'] },
  woodland: { name: 'Woodland',   pattern: 'blotch',  colors: ['#5b6b3a', '#3b4a2a', '#7a6a45', '#22261a'] },
  desert:   { name: 'Desert',     pattern: 'blotch',  colors: ['#c8b07a', '#a88b5a', '#8a6d43', '#e0cfa0'] },
  urban:    { name: 'Urban',      pattern: 'digital', colors: ['#8a8d90', '#5d6166', '#b8bbbd', '#3c3f43'] },
  arctic:   { name: 'Arctic',     pattern: 'digital', colors: ['#e8eef2', '#b8c4cc', '#8c9aa5', '#ffffff'] },
  night:    { name: 'Night ops',  pattern: 'digital', colors: ['#23283a', '#1a1d28', '#353b52', '#0e1016'] },
  tiger:    { name: 'Tiger',      pattern: 'tiger',   colors: ['#d98a2b', '#1b1712'] },
  blaze:    { name: 'Blaze',      pattern: 'tiger',   colors: ['#e5432d', '#ffb02e'] },
  crimson:  { name: 'Crimson',    pattern: 'blotch',  colors: ['#8b1a1a', '#5a1010', '#b02828', '#2a0808'] },
  royal:    { name: 'Royal',      pattern: 'blotch',  colors: ['#4b2a7a', '#2f1a52', '#c9a227', '#6a3fa8'] },
  gold:     { name: 'Gold',       pattern: 'metal',   colors: ['#f6d26b', '#b8860b'] },
  nebula:   { name: 'Nebula',     pattern: 'nebula',  colors: ['#1a0f2e', '#7b3fe4', '#e040fb', '#40c4ff'] },
  // premium: coin shop or daily spin only (see PREMIUM)
  hazard:   { name: 'Hazard',     pattern: 'tiger',   colors: ['#f2c230', '#141414'] },
  toxic:    { name: 'Toxic',      pattern: 'digital', colors: ['#1d2a12', '#7cff3a', '#3d6b1a', '#b6ff7a'] },
  cherry:   { name: 'Cherry',     pattern: 'blotch',  colors: ['#f6d4dc', '#e88aa6', '#c2456b', '#fff4f6'] },
  carbon:   { name: 'Carbon',     pattern: 'digital', colors: ['#2a2c30', '#1a1b1e', '#3a3d42', '#0d0e10'] },
  glacier:  { name: 'Glacier',    pattern: 'metal',   colors: ['#d8f3ff', '#5fb4e0'] },
  spud:     { name: 'Golden Spud', pattern: 'metal',  colors: ['#e8b85c', '#8a5a1e'] },
  lucky:    { name: 'Lucky',      pattern: 'blotch',  colors: ['#2f8f3a', '#1d5e26', '#f6d26b', '#7fd36b'] },
  // event looks: earned by playing the event (see EVENT_LOOKS)
  frostfest: { name: 'Frost Fest', pattern: 'digital', colors: ['#dff3ff', '#7cc4ef', '#2f6fb0', '#ffffff'] },
};
// Event uniforms: [look, how to get it]. Finishing a match of the event adds the look to the save's ev list, and it
// stays unlocked after the event ends. Like level unlocks, the game grants it, so it's cosmetic trust among friends.
export const EVENT_LOOKS = [['frostfest', 'Win a Frost Fest match (7 hard bots)']];
const cleanEv = v => (Array.isArray(v) ? [...new Set(v)].filter(id => EVENT_LOOKS.some(([e]) => e === id)) : []);
// two saves' event looks together, so a cloud sync never takes one away
export const unionEv = (a, b) => cleanEv([...(a?.ev || []), ...(b?.ev || [])]);
// Premium looks never unlock by level or kills: they are bought with coins (server-side) or won on the free daily spin.
// price 0 = spin only, never for sale. Owned ids come from the server's profile.
export const PREMIUM = {
  hazard:  { kind: 'uniform', price: 600 },
  toxic:   { kind: 'uniform', price: 900 },
  cherry:  { kind: 'camo',    price: 500 },
  carbon:  { kind: 'camo',    price: 700 },
  glacier: { kind: 'camo',    price: 1200 },
  spud:    { kind: 'uniform', price: 0 },
  lucky:   { kind: 'camo',    price: 0 },
};
export const premiumOf = kind => Object.keys(PREMIUM).filter(id => PREMIUM[id].kind === kind);
// uniforms unlock by level: [look, level]
export const UNIFORMS = [['olive', 1], ['woodland', 3], ['desert', 6], ['urban', 10], ['arctic', 14], ['night', 18], ['tiger', 24], ['blaze', 30], ['royal', 38], ['gold', 50]];
// gun camos unlock per weapon: [look, kills, headshots]; nebula needs gold on any three weapons
export const CAMOS = [['factory', 0, 0], ['woodland', 10, 0], ['desert', 25, 0], ['urban', 50, 0], ['tiger', 100, 0], ['crimson', 150, 25], ['gold', 250, 50], ['nebula', Infinity, Infinity]];

const fill = v => Array.from({ length: N }, () => (typeof v === 'function' ? v() : v));
export const newProgress = () => ({ xp: 0, wk: fill(0), wh: fill(0), uniform: 'olive', camo: fill('factory'), att: fill(() => []),
  loadout: [0, 1, 2], nade: 'frag', perks: [...PERK_DEFAULT], matches: 0, wins: 0, fresh: 0, news: [], bestAim: 0, owned: [], ev: [] }); // news: what's unlocked and not looked at yet (keys as in unlockLabels); fresh: how many
const cleanOwned = v => (Array.isArray(v) ? [...new Set(v)].filter(id => Object.hasOwn(PREMIUM, id)) : []);
// localStorage is user-editable: keep only well-formed values.
// owned: the server's list of premium items; when given it replaces whatever the save claims.
export function loadProgress(raw, owned) {
  const p = newProgress(); let o = null;
  try { o = JSON.parse(raw); } catch (e) {}
  if (owned !== undefined) p.owned = cleanOwned(owned);
  if (!o || typeof o !== 'object') return p;
  if (owned === undefined) p.owned = cleanOwned(o.owned); // a local cache of what the server said; cosmetic only
  const n = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  p.ev = cleanEv(o.ev);
  p.xp = n(o.xp); p.matches = n(o.matches); p.wins = n(o.wins); p.bestAim = n(o.bestAim);
  for (let i = 0; i < N; i++) { p.wk[i] = n(o.wk?.[i]); p.wh[i] = n(o.wh?.[i]); }
  for (let i = 0; i < N; i++) { // after all kill counts: nebula depends on other weapons
    if (camoUnlocked(p, i, o.camo?.[i])) p.camo[i] = o.camo[i];
    if (Array.isArray(o.att?.[i]) && !WEAPONS[i].noAtt) p.att[i] = cleanAtt(p, i, o.att[i]);
  }
  if (uniformUnlocked(p, o.uniform)) p.uniform = o.uniform;
  if (Array.isArray(o.loadout)) {
    const l = [...new Set(o.loadout)].filter(i => weaponUnlocked(p, i)).slice(0, 3);
    if (l.length) p.loadout = l;
  }
  if (throwableUnlocked(p, o.nade)) p.nade = o.nade;
  if (Array.isArray(o.perks)) for (let i = 0; i < PERKS.length; i++) if (perkUnlocked(p, i, o.perks[i])) p.perks[i] = o.perks[i];
  if (Array.isArray(o.news)) { const has = unlockLabels(p); p.news = [...new Set(o.news)].filter(k => has.has(k)); p.fresh = p.news.length; }
  return p;
}

export const level = p => levelInfo(p.xp).level;
const owns = (p, id, kind) => Object.hasOwn(PREMIUM, id) && PREMIUM[id].kind === kind && (p.owned || []).includes(id);
export const uniformUnlocked = (p, id) => UNIFORMS.some(([u, l]) => u === id && level(p) >= l) || owns(p, id, 'uniform') || ((p.ev || []).includes(id) && EVENT_LOOKS.some(([e]) => e === id));
// an attachment is earned per gun (kills and headshots with it), or by player level for the first few
export function attachUnlocked(p, id, wi) {
  if (!attachFits(id, wi)) return false; const u = ATTACH[id].unlock;
  return level(p) >= (u.level || 1) && p.wk[wi] >= (u.kills || 0) && p.wh[wi] >= (u.heads || 0);
}
// what a part asks for on this gun: text says it in full, short is how far you are, done goes from 0 to 1
export function attachNeed(p, id, wi) {
  const u = ATTACH[id].unlock; if (u.level) return { text: `Reach level ${u.level}`, short: `Level ${Math.min(level(p), u.level)}/${u.level}`, done: Math.min(1, level(p) / u.level) };
  const k = Math.min(p.wk[wi], u.kills), h = Math.min(p.wh[wi], u.heads || 0);
  return { text: `Get ${plural(u.kills, 'kill')}${u.heads ? ` and ${plural(u.heads, 'headshot')}` : ''} with the ${WEAPONS[wi].name}`, short: `${k}/${u.kills} kills${u.heads ? `, ${h}/${u.heads} headshots` : ''}`, done: (k + h) / (u.kills + (u.heads || 0)) };
}
// the next step in how many parts a gun carries: [parts, kills], or undefined when it carries the most
export const carryNext = (p, wi) => CARRY.find(([, kills]) => p.wk[wi] < kills);
export const carryMax = (p, wi) => CARRY.reduce((n, [parts, kills]) => (p.wk[wi] >= kills ? parts : n), 0);
// only unlocked parts that fit, one per slot, no more than the gun can carry
const cleanAtt = (p, wi, list) => { const slots = new Set(); return [...new Set(list)].filter(a => attachUnlocked(p, a, wi) && !slots.has(ATTACH[a].slot) && slots.add(ATTACH[a].slot)).slice(0, carryMax(p, wi)); };
export const weaponUnlocked = (p, i) => Number.isInteger(i) && i >= 0 && i < N && level(p) >= WEAPONS[i].level;
// perk id in slot i: one of that slot's perks, and you're high enough level for it
export const perkUnlocked = (p, i, id) => (PERKS[i] || []).some(([k, , , l]) => k === id && level(p) >= l);
export const throwableUnlocked = (p, id) => Object.hasOwn(THROWABLES, id) && level(p) >= THROWABLES[id].level;
// weapons that can't headshot (RPG) skip the headshot goals
const hsNeed = (wi, hs) => (WEAPONS[wi].noHead ? 0 : hs);
const isGold = (p, wi) => p.wk[wi] >= 250 && p.wh[wi] >= hsNeed(wi, 50);
export function camoUnlocked(p, wi, id) {
  if (owns(p, id, 'camo')) return true; // a bought camo fits every weapon
  const c = CAMOS.find(c => c[0] === id); if (!c) return false;
  if (id === 'nebula') return WEAPONS.filter((w, i) => isGold(p, i)).length >= 3;
  return p.wk[wi] >= c[1] && p.wh[wi] >= hsNeed(wi, c[2]);
}
// the next step toward a camo, for the Gunsmith
export function camoNeed(p, wi, id) {
  const c = CAMOS.find(c => c[0] === id); if (!c) return '';
  if (id === 'nebula') return 'Gold on any three weapons';
  const parts = [];
  if (p.wk[wi] < c[1]) parts.push(`${p.wk[wi]}/${c[1]} kills`);
  if (p.wh[wi] < hsNeed(wi, c[2])) parts.push(`${p.wh[wi]}/${c[2]} headshots`);
  return parts.join(', ');
}

// The server's owned list changed (sign-in, purchase, spin, sign-out): take it, and drop equipped looks you no longer own.
export function setOwned(p, owned) {
  p.owned = cleanOwned(owned);
  if (!uniformUnlocked(p, p.uniform)) p.uniform = 'olive';
  for (let i = 0; i < N; i++) if (!camoUnlocked(p, i, p.camo[i])) p.camo[i] = 'factory';
  return p;
}
// Cloud save merge: keep the save with more XP; a tie keeps a (the newer edit, e.g. a loadout change).
export const mergeProgress = (a, b) => (b.xp > a.xp ? b : a);

// The server sometimes accepts only part of the device's progress. Keep
// unsynced play on this device while restoring milestones already in the cloud.
// Never combine XP or trust the device's cached ownership of shop items.
export function restoreCapped(mine, cloud, owned) {
  const higher = (list, other) => list.map((n, i) => Math.max(n, other[i]));
  return loadProgress(JSON.stringify({
    ...mine, wk: higher(mine.wk, cloud.wk), wh: higher(mine.wh, cloud.wh),
    matches: Math.max(mine.matches, cloud.matches), wins: Math.max(mine.wins, cloud.wins),
    ev: unionEv(mine, cloud)
  }), owned);
}

// The cloud can't trust a save's XP (the game runs on the player's machine), so it limits how fast it can grow:
// a bucket that fills at perMin XP a minute of real time, up to max (a first sync gets a full bucket).
// The server budgets kill, match and win increases against the XP it accepted.
export const SYNC_XP = { perMin: 600, max: 30000 };
// mine, cloud: cleaned saves (cloud null on a first sync); at: when the cloud's bucket was last drawn on (ms, or none);
// owned: the account's shop items. Returns { save, capped, at }: save is mine itself when nothing had to change.
// pending is read from the stored profile only. Never take it from the request.
export function capGain(mine, cloud, at, now, owned, pending) {
  const base = cloud || newProgress();
  const budget = Number.isFinite(at) && at <= now ? Math.min(SYNC_XP.max, (SYNC_XP.perMin * (now - at)) / 60000) : SYNC_XP.max;
  const gain = Math.max(0, mine.xp - base.xp), xpIn = Math.min(gain, Math.floor(budget));
  // Different devices can be ahead on different weapons. Count only positive
  // deltas against the XP budget. Losing stats elsewhere cannot fund a camo.
  const added = mine.wk.map((kills, i) => Math.max(0, kills - base.wk[i]));
  // When the XP bucket fills partway through a long offline save, the
  // accepted XP must still count toward that same set of kills on retry.
  const cost = added.reduce((sum, n) => sum + n, 0) * XP.kill;
  const continues = pending && Number.isSafeInteger(pending.xp) && pending.xp > 0 &&
    pending.xp <= base.xp && mine.wk.every((n, i) => n >= pending.wk?.[i]);
  const prior = continues ? pending.xp : 0;
  const killsUp = cost > xpIn + prior;
  let deferred;
  // A save between Zombie kills and the end-of-run bonus can be short.
  // Carry only XP already admitted against this weapon history. The lower
  // rate permits waiting, never granting a kill below the full price.
  // A throttled upload can also be waiting for the wave bonus. Check
  // eligibility against the submitted gain, but bank only the admitted part.
  // Keep the full-price requirement for oversized partial histories.
  const partialUpload = xpIn < gain && cost <= gain + prior;
  const waitingForBonus = (xpIn === gain || cost <= SYNC_XP.max) && cost * ZOMBIE_XP_SCALE <= gain + prior;
  const eligible = partialUpload || waitingForBonus;
  if (killsUp && eligible && xpIn + prior > 0) {
    deferred = { xp: xpIn + prior, wk: [...mine.wk] };
  } else if (cost === 0 && pending) {
    // Another device can change its loadout before the offline save retries.
    deferred = pending;
  }
  const wk = base.wk.map((n, i) => killsUp ? n : n + added[i]);
  const wh = base.wh.map((n, i) => Math.max(n, Math.min(mine.wh[i], n + (wk[i] - base.wk[i]))));
  const matches = Math.max(base.matches, Math.min(mine.matches, base.matches + Math.floor(xpIn / XP.match)));
  const wins = Math.max(base.wins, Math.min(mine.wins, base.wins + Math.floor(xpIn / XP.win)));
  const next = now - ((budget - xpIn) * 60000) / SYNC_XP.perMin;
  const capped = xpIn < gain || killsUp || matches < mine.matches || wins < mine.wins ||
    wh.some((n, i) => n < mine.wh[i]);
  // Restoring a cloud milestone isn't a cap. The client should install the
  // merged result and keep the winning device's valid loadout choices.
  if (!capped && matches === mine.matches && wins === mine.wins &&
      wk.every((n, i) => n === mine.wk[i] && wh[i] === mine.wh[i])) return { save: mine, capped, at: next, deferred };
  const o = { ...mine, xp: base.xp + xpIn, wk, wh, matches, wins };
  return { save: loadProgress(JSON.stringify(o), owned), capped, at: next, deferred };
}

function unlockLabels(p) {
  const out = new Map();
  for (const [u] of [...UNIFORMS, ...EVENT_LOOKS]) if (uniformUnlocked(p, u)) out.set('u' + u, `${LOOKS[u].name} uniform`);
  for (let i = 0; i < N; i++) for (const [c] of CAMOS) if (camoUnlocked(p, i, c)) out.set(`c${i}${c}`, `${LOOKS[c].name} camo · ${WEAPONS[i].name}`);
  for (const a in ATTACH) { const g = [0, 1, 2, 3].filter(i => attachUnlocked(p, a, i)); if (ATTACH[a].unlock.level) { if (g.length) out.set('a' + a, ATTACH[a].name); } else for (const i of g) out.set(`a${i}${a}`, `${ATTACH[a].name} · ${WEAPONS[i].name}`); }
  for (let i = 0; i < N; i++) if (!WEAPONS[i].noAtt && carryMax(p, i) > CARRY[0][0]) out.set(`n${i}${carryMax(p, i)}`, `${WEAPONS[i].name} carries ${carryMax(p, i)} parts`);
  for (let i = 0; i < N; i++) if (weaponUnlocked(p, i)) out.set('w' + i, WEAPONS[i].name);
  for (const t in THROWABLES) if (throwableUnlocked(p, t)) out.set('t' + t, THROWABLES[t].name);
  PERKS.forEach((l, i) => { for (const [id, name] of l) if (perkUnlocked(p, i, id)) out.set('p' + id, `${name} perk`); });
  return out;
}
// Add XP (and a kill or match result); returns the new level, if any, and what just unlocked.
// kill: { w: weapon index (anything past the weapons, like a frag, counts toward no camo), head }; event: an event look earned
export function award(p, xp, { kill, match, win, event } = {}) {
  const before = unlockLabels(p), lvl = level(p);
  p.xp += Math.max(0, Math.round(xp));
  if (kill && kill.w >= 0 && kill.w < N) { p.wk[kill.w]++; if (kill.head) p.wh[kill.w]++; }
  if (match) p.matches++;
  if (win) p.wins++;
  if (event) p.ev = cleanEv([...(p.ev || []), event]);
  const got = [...unlockLabels(p)].filter(([k]) => !before.has(k)), unlocks = got.map(([, v]) => v);
  p.news = [...new Set([...p.news, ...got.map(([k]) => k)])]; p.fresh = p.news.length;
  return { levelUp: level(p) > lvl ? level(p) : null, unlocks, earned: got.map(([key, label]) => ({ key, label })) };
}

// ---------- what's new: marked in the menus until you look at it ----------
// a part earned by level is one key for every gun, one earned by kills has the gun's number in it
export const partKey = (id, wi) => (ATTACH[id].unlock.level ? 'a' + id : `a${wi}${id}`);
export const isNew = (p, ...keys) => keys.some(k => p.news.includes(k));
// everything new for one gun: itself, its camos, its parts and how many it carries
export const newsFor = (p, wi) => p.news.filter(k => (/^[acnw]\d/.test(k) ? +k[1] === wi : k[0] === 'a' && !WEAPONS[wi].noAtt && attachFits(k.slice(1), wi)));
export const newsName = (p, k) => (unlockLabels(p).get(k) || '').split(' \u00b7 ')[0];
// you've looked at these; true if any was new
export function looked(p, ...keys) { const n = p.news.length; p.news = p.news.filter(k => !keys.includes(k)); p.fresh = p.news.length; return p.fresh < n; }

// one weapon with your equipped attachments applied (a copy; WEAPONS is never changed)
export function armedWeapon(p, i) {
  return applyParts({ ...WEAPONS[i] }, WEAPONS[i].noAtt ? [] : cleanAtt(p, i, p.att[i]));
}
// the 3 (or fewer) weapons you carry
export const loadoutWeapons = p => p.loadout.map(i => armedWeapon(p, i));
