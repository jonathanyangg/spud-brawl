// The battle pass: the season, its 50 tiers and what each one gives, the weekly challenges, and the rules for counting,
// claiming, checking a save and joining two of them. Pure logic, no DOM: the server cleans cloud saves with it too.
// Everything on it is a look, a title, an emblem or a card. Nothing here may ever change how a match plays.
//
// Pace: a tier costs 9,000 pass XP and the first is open from the start, so the last needs 441,000. XP earned in matches
// counts one for one, and each week's challenges add 20,000. From the XP table (kill 100, headshot +50, streak +50 a step,
// match 200, win 500), 8 to 12 kills in a match of about 7 minutes comes to roughly 8,000 to 12,000 XP an hour. With three
// quarters of the challenges done, 4 hours a week at the slow end reaches tier 50 in week 10, 4 hours at 12,000 in week 7,
// and 6 hours in week 6. Every week's challenges stay open until the season ends, so starting late costs nothing.

const DAY = 86400000, WEEK = 7 * DAY;
// what can be earned: id -> kind and name. Uniforms and camos are drawn from LOOKS in progress.js; the rest in emblems.js.
// Ids are kept in saves for good: never rename or reuse one
const kind = (k, list) => Object.fromEntries(Object.entries(list).map(([id, name]) => [id, { id, kind: k, name }]));
export const ITEMS = {
  ...kind('uniform', { ridge: 'Ridgeline', marsh: 'Marshland', reed: 'Reedbed', scree: 'Scree', ashfall: 'Ashfall', firstlight: 'First Light' }),
  ...kind('camo', { rattle: 'Rattlecan', weave: 'Ballistic Weave', dapple: 'Dapple', shear: 'Shear', maproom: 'Map Room', salvage: 'Salvage', stonewash: 'Stonewash', casehard: 'Case Hardened', layered: 'Layered Steel', cinder: 'Cinder' }),
  ...kind('title', { t_ground: 'New Ground', t_point: 'Point Man', t_breach: 'Breacher', t_watch: 'Night Watch', t_calm: 'Dead Calm', t_high: 'High Ground', t_frost: 'Frostbitten', t_hands: 'Quick Hands', t_last: 'Last Round', t_retreat: 'No Retreat', t_signal: 'Ghost Signal', t_front: 'Cold Front' }),
  ...kind('emblem', { e_stripes: 'Three Stripes', e_boots: 'Snow Track', e_spade: 'Dig In', e_lantern: 'Lantern', e_peak: 'North Face', e_knives: 'Crossed Blades', e_canopy: 'Canopy', e_mast: 'Radio Mast', e_compass: 'Bearing', e_flake: 'Hard Frost', e_owl: 'Night Owl', e_wolf: 'Grey Wolf', e_spud: 'Iron Spud' }),
  ...kind('card', { k_ridge: 'Snow Line', k_wire: 'The Wire', k_contour: 'Contour', k_rotor: 'Rotor Wash', k_rail: 'Railhead', k_beams: 'Searchlights', k_tracer: 'Tracer Fire', k_blizzard: 'Whiteout', k_dawn: 'Daybreak' }),
};
export const KINDS = { uniform: 'Uniform', camo: 'Gun camo', title: 'Title', emblem: 'Emblem', card: 'Player card' };

// Challenges: [what to do, how many, pass XP, event, filter]. Seven a week, 20,000 XP in all. The event is one of the
// things award() reports (kill, match, win, cap) or that the game counts (chest, wave). A filter needs every field to
// match; a list means any of them. 'wave' keeps the best one reached, everything else adds up.
const SMG = 0, SHOTGUN = 1, SNIPER = 2, AR = 3, RPG = 4, KNIFE = 5, FRAG = 6, FIELD = ['ffa', 'tdm', 'dom', 'br', 'zombies', 'gungame', 'moon', 'snipe', 'fest'];
const WEEKS = [
  [['Get 25 SMG kills', 25, 2500, 'kill', { w: SMG }], ['Get 15 headshots', 15, 2500, 'kill', { head: 1 }], ['Open 10 chests in Battle Royale', 10, 3000, 'chest'], ['Capture 3 flags in Domination', 3, 3000, 'cap'], ['Reach wave 8 in Zombies', 8, 3500, 'wave'], ['Finish 6 matches', 6, 2500, 'match', { game: FIELD }], ['Get 60 kills in any mode', 60, 3000, 'kill']],
  [['Get 30 AR kills', 30, 2500, 'kill', { w: AR }], ['Win 2 matches', 2, 3000, 'win'], ['Get 10 longshots', 10, 3000, 'kill', { medal: 'Longshot' }], ['Get 25 kills in Team Deathmatch', 25, 3000, 'kill', { game: 'tdm' }], ['Finish 2 Battle Royale matches', 2, 3000, 'match', { game: 'br' }], ['Get 5 frag kills', 5, 2500, 'kill', { w: FRAG }], ['Get 60 kills in any mode', 60, 3000, 'kill']],
  [['Get 25 shotgun kills', 25, 2500, 'kill', { w: SHOTGUN }], ['Get 5 double kills', 5, 3000, 'kill', { medal: 'Double Kill' }], ['Get 80 kills in Zombies', 80, 3000, 'kill', { game: 'zombies' }], ['Capture 5 flags in Domination', 5, 3000, 'cap'], ['Finish 2 Gun Game matches', 2, 3000, 'match', { game: 'gungame' }], ['Get 20 headshots', 20, 2500, 'kill', { head: 1 }], ['Finish 8 matches', 8, 3000, 'match', { game: FIELD }]],
  [['Get 20 sniper kills', 20, 2500, 'kill', { w: SNIPER }], ['Reach a 5 kill streak twice', 2, 3000, 'kill', { streak: 5 }], ['Open 15 chests in Battle Royale', 15, 3000, 'chest'], ['Win 2 team matches', 2, 3000, 'win', { game: ['tdm', 'dom'] }], ['Get 15 knife kills', 15, 3000, 'kill', { w: KNIFE }], ['Get 40 SMG or AR kills', 40, 2500, 'kill', { w: [SMG, AR] }], ['Get 80 kills in any mode', 80, 3000, 'kill']],
  [['Get 30 kills in Domination', 30, 3000, 'kill', { game: 'dom' }], ['Reach wave 10 in Zombies', 10, 3500, 'wave'], ['Get 6 kills in Battle Royale', 6, 3000, 'kill', { game: 'br' }], ['Get 25 headshots', 25, 2500, 'kill', { head: 1 }], ['Get 3 revenge kills', 3, 2500, 'kill', { medal: 'Revenge' }], ['Get 35 AR kills', 35, 2500, 'kill', { w: AR }], ['Win 3 matches', 3, 3000, 'win']],
  [['Get 20 kills in Snipers Only', 20, 3000, 'kill', { game: 'snipe' }], ['Get 8 rocket kills', 8, 3000, 'kill', { w: RPG }], ['Get 8 double kills', 8, 3000, 'kill', { medal: 'Double Kill' }], ['Capture 6 flags in Domination', 6, 3000, 'cap'], ['Get 35 SMG kills', 35, 2500, 'kill', { w: SMG }], ['Finish 3 Battle Royale matches', 3, 3000, 'match', { game: 'br' }], ['Finish 8 matches', 8, 2500, 'match', { game: FIELD }]],
  [['Get 25 knife kills', 25, 3000, 'kill', { w: KNIFE }], ['Get 15 longshots', 15, 3000, 'kill', { medal: 'Longshot' }], ['Get 120 kills in Zombies', 120, 3000, 'kill', { game: 'zombies' }], ['Get 40 kills in Team Deathmatch', 40, 3000, 'kill', { game: 'tdm' }], ['Get 30 shotgun kills', 30, 2500, 'kill', { w: SHOTGUN }], ['Win 3 matches', 3, 3000, 'win'], ['Get 30 headshots', 30, 2500, 'kill', { head: 1 }]],
  [['Reach a 5 kill streak 4 times', 4, 3000, 'kill', { streak: 5 }], ['Open 20 chests in Battle Royale', 20, 3000, 'chest'], ['Get 30 sniper kills', 30, 3000, 'kill', { w: SNIPER }], ['Finish 2 Moon Knives matches', 2, 2500, 'match', { game: 'moon' }], ['Capture 8 flags in Domination', 8, 3000, 'cap'], ['Get 8 frag kills', 8, 2500, 'kill', { w: FRAG }], ['Get 100 kills in any mode', 100, 3000, 'kill']],
  [['Reach wave 12 in Zombies', 12, 3500, 'wave'], ['Get 3 triple kills', 3, 3000, 'kill', { medal: 'Triple Kill' }], ['Get 10 kills in Battle Royale', 10, 3000, 'kill', { game: 'br' }], ['Get 50 SMG or AR kills', 50, 2500, 'kill', { w: [SMG, AR] }], ['Win 3 team matches', 3, 3000, 'win', { game: ['tdm', 'dom'] }], ['Get 35 headshots', 35, 2500, 'kill', { head: 1 }], ['Finish 8 matches', 8, 2500, 'match', { game: FIELD }]],
  [['Get 40 AR kills', 40, 2500, 'kill', { w: AR }], ['Capture 10 flags in Domination', 10, 3000, 'cap'], ['Get 20 longshots', 20, 3000, 'kill', { medal: 'Longshot' }], ['Win 4 matches', 4, 3000, 'win'], ['Finish 3 Battle Royale matches', 3, 3000, 'match', { game: 'br' }], ['Get 10 double kills', 10, 2500, 'kill', { medal: 'Double Kill' }], ['Get 120 kills in any mode', 120, 3000, 'kill']],
];

// The season. To start the next one: move this into PAST, and write a new PASS with its own id, dates and rewards. Saves
// roll over when they load: anything reached but not claimed is handed over, earned things stay, progress starts again.
export const PASS = {
  id: 's1', n: 1, name: 'Cold Front', start: Date.UTC(2026, 11, 27), end: Date.UTC(2026, 11, 27) + 10 * WEEK, tiers: 50, tierXp: 9000,
  // A paid track fits here, and stays off: with premium false nobody can claim from it and no screen mentions it. Turning
  // it on also takes prices, a way to buy (api.js) and the server putting the season in the profile's owned list (paidFor)
  premium: false, paid: [],
  // No coins on the pass: they live on the server alone (api.js), and a claim happens in the player's own game
  free: ['t_ground', 'e_stripes', 'rattle', 'k_ridge', 'ridge', 'e_boots', 't_point', 'weave', 'e_spade', 'k_wire',
    't_breach', 'dapple', 'e_lantern', 'marsh', 't_watch', 'k_contour', 'e_peak', 'shear', 't_calm', 'e_knives',
    'k_rotor', 'maproom', 'reed', 't_high', 'e_canopy', 'salvage', 'k_rail', 't_frost', 'e_mast', 'stonewash',
    'k_beams', 'scree', 't_hands', 'e_compass', 'k_tracer', 't_last', 'casehard', 'e_flake', 'k_blizzard', 'ashfall',
    't_retreat', 'e_owl', 'layered', 'k_dawn', 't_signal', 'e_wolf', 'cinder', 'e_spud', 't_front', 'firstlight'],
  weeks: WEEKS,
};
export const PAST = [];

// ---------- the season's clock ----------
export const passOn = (now, S = PASS) => now >= S.start && now < S.end;
export const weekOpen = (w, now, S = PASS) => now >= S.start + w * WEEK; // w counts from 0
export const openWeeks = (now, S = PASS) => S.weeks.filter((_, w) => weekOpen(w, now, S)).length;
export const daysLeft = (now, S = PASS) => Math.max(0, Math.ceil((S.end - now) / DAY));
export const opensIn = (w, now, S = PASS) => Math.max(0, Math.ceil((S.start + w * WEEK - now) / DAY));

// ---------- progress ----------
// a save's part: s the season, xp earned in matches, ch counts by challenge id. What a finished challenge pays is worked
// out from its count, so the two can't disagree. What has been claimed is p.got, a list of item ids kept across seasons
export const newPass = (S = PASS) => ({ s: S.id, xp: 0, ch: {} });
const challengeList = S => S.list ||= S.weeks.flatMap((l, w) => l.map(([name, need, xp, on, filter = {}], i) => ({ id: `${w + 1}${'abcdefg'[i]}`, week: w, name, need, xp, on, filter })));
export const challenges = (S = PASS) => challengeList(S);
export const passXp = (pass, S = PASS) => pass.xp + challenges(S).reduce((t, c) => t + ((pass.ch[c.id] || 0) >= c.need ? c.xp : 0), 0);
export function tierInfo(xp, S = PASS) {
  const tier = Math.min(S.tiers, 1 + Math.floor(xp / S.tierXp));
  return tier >= S.tiers ? { tier, into: 0, need: 0 } : { tier, into: xp - (tier - 1) * S.tierXp, need: S.tierXp };
}
export const passTier = (p, S = PASS) => tierInfo(passXp(p.pass, S), S).tier;
const paidFor = (p, S) => S.premium && (p.owned || []).includes('pass-' + S.id);
// the item on a tier (from 1) of a track, or null
export const rewardAt = (tier, S = PASS, track = 'free') => S[track][tier - 1] || null;
// the tier an item comes from, for the menus: { tier, season }
export function itemFrom(id) { for (const S of [PASS, ...PAST]) for (const track of ['free', 'paid']) { const i = S[track].indexOf(id); if (i >= 0) return { tier: i + 1, season: S }; } return null; }
export const hasItem = (p, id, k) => Object.hasOwn(ITEMS, id) && (!k || ITEMS[id].kind === k) && (p.got || []).includes(id);
export const gotOf = (p, k) => (p.got || []).filter(id => ITEMS[id]?.kind === k);
const reachable = (p, S) => { const t = passTier(p, S), out = S.free.slice(0, t); return paidFor(p, S) ? [...out, ...S.paid.slice(0, t)] : out; };
export const claimable = (p, S = PASS) => reachable(p, S).filter(id => id && !p.got.includes(id));
export function claim(p, id, S = PASS) { if (!claimable(p, S).includes(id)) return false; p.got.push(id); return true; }

// Something happened in a match: { t: 'kill' | 'match' | 'win' | 'cap' | 'chest' | 'wave', and what filters ask about }.
// Counts it toward every open challenge it fits and returns the ones it finished
const fits = (f, e) => Object.entries(f).every(([k, v]) => (k === 'medal' ? (e.medals || []).includes(v) : k === 'head' ? !!e.head : Array.isArray(v) ? v.includes(e[k]) : e[k] === v));
export function count(p, e, now, S = PASS) {
  if (!passOn(now, S)) return [];
  const done = [];
  for (const c of challenges(S)) {
    const have = p.pass.ch[c.id] || 0; if (c.on !== e.t || have >= c.need || !weekOpen(c.week, now, S) || !fits(c.filter, e)) continue;
    const v = Math.min(c.need, e.t === 'wave' ? Math.max(have, e.n | 0) : have + 1);
    if (v > have) p.pass.ch[c.id] = v; if (v >= c.need) done.push(c);
  }
  return done;
}

// ---------- saves ----------
// A save's pass, checked: match XP no higher than the save's own total, counts within each challenge, and only things this
// season's tiers have reached (things from past seasons are taken as they are). A save from an earlier season rolls over
export function cleanPass(o, xp, owned, S = PASS, past = PAST) {
  const int = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const read = T => { const q = newPass(T); q.xp = Math.min(int(o.pass?.xp), xp); for (const c of challenges(T)) { const n = Math.min(c.need, int(o.pass?.ch?.[c.id])); if (n) q.ch[c.id] = n; } return q; };
  const got = Array.isArray(o.got) ? [...new Set(o.got)].filter(id => typeof id === 'string' && Object.hasOwn(ITEMS, id)) : [];
  const same = o.pass?.s === S.id, was = past.find(T => T.id === o.pass?.s), pass = same ? read(S) : newPass(S), now = new Set(reachable({ pass, owned }, S));
  if (was) for (const id of reachable({ pass: read(was), owned }, was)) if (id && !got.includes(id)) got.push(id);
  return { pass, got: got.filter(id => ![...S.free, ...S.paid].includes(id) || now.has(id)) };
}
// Two saves of the same player: everything either has earned, and the further count of each. Changes p; true if it gained anything
export function joinPass(p, other) {
  const was = JSON.stringify([p.pass, p.got]);
  if (other.pass.s === p.pass.s) { p.pass.xp = Math.max(p.pass.xp, other.pass.xp); for (const id in other.pass.ch) p.pass.ch[id] = Math.max(p.pass.ch[id] || 0, other.pass.ch[id]); }
  p.got = [...new Set([...p.got, ...other.got])];
  return JSON.stringify([p.pass, p.got]) !== was;
}
