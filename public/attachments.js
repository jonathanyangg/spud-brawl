// Gun attachments: what each one is, where it goes, what it changes and how it is earned. Pure data and rules, no DOM.
// Every one except the first few trades something away, so a full build is different, not simply better.
// Battle royale guns use the same table, but never a player's own unlocks (see modes/br.js).
// Weapon ids: 0 SMG, 1 Shotgun, 2 Sniper, 3 AR.

// where parts go, in menu order. A gun carries one per slot
export const SLOTS = [['muzzle', 'Muzzle'], ['barrel', 'Barrel'], ['optic', 'Optic'], ['laser', 'Laser'], ['grip', 'Underbarrel'], ['mag', 'Magazine'], ['stock', 'Stock'], ['ammo', 'Ammo']];
// how many a gun can carry at once: [parts, kills with that gun]
export const CARRY = [[2, 0], [3, 100], [4, 250], [5, 500]];

const x = (w, k, by) => { w[k] = (w[k] ?? 1) * by; };
// slot; name; desc: what it does; guns: which it fits (none: all four); mod: its effect on a copy of the weapon
// unlock: { level } is your player level; { kills, heads } are counted on that gun
// Fields beyond the ones in WEAPONS, all multipliers with 1 as normal: hipK hip-fire spread, adsK how fast you aim,
// adsMove walking speed while aiming, moveK the spread moving adds. sup: no flash, no red dot on enemy maps, quiet.
// hush: no red dot, but still loud and with a flash. Together, parts never add more than 25% range: the server drops
// hits from further (hitcheck.js). tools/balance.mjs checks the whole table; run it after changing a number
export const ATTACH = {
  sup:    { slot: 'muzzle', name: 'Suppressor',        unlock: { level: 12 }, desc: 'Quiet, no flash, no red dot. 20% less range', mod: w => { w.sup = true; w.range *= 0.8; } },
  comp:   { slot: 'muzzle', name: 'Compensator',       unlock: { kills: 45 }, guns: [0, 2, 3], desc: '14% less recoil. Aims 8% slower', mod: w => { w.kick *= 0.86; x(w, 'adsK', 0.92); } },
  brake:  { slot: 'muzzle', name: 'Muzzle brake',      unlock: { kills: 355, heads: 50 }, desc: '20% less recoil. Aims 14% slower, 15% wider hip fire', mod: w => { w.kick *= 0.8; x(w, 'adsK', 0.86); x(w, 'hipK', 1.15); } },
  choke:  { slot: 'muzzle', name: 'Full choke',        unlock: { kills: 45 }, guns: [1], desc: 'Pellets land 12% tighter. 15% more recoil', mod: w => { w.spread *= 0.88; w.kick *= 1.15; } },
  mono:   { slot: 'muzzle', name: 'Heavy suppressor',  unlock: { kills: 760, heads: 135 }, desc: 'Quiet, no flash, no red dot, no range lost. Aims 14% slower', mod: w => { w.sup = true; x(w, 'adsK', 0.86); } },
  long:   { slot: 'barrel', name: 'Long barrel',       unlock: { kills: 125 }, desc: '15% more range, 6% more accurate. Aims 12% slower', mod: w => { w.range *= 1.15; w.spread *= 0.94; x(w, 'adsK', 0.88); } },
  short:  { slot: 'barrel', name: 'Short barrel',      unlock: { kills: 225 }, desc: 'Aims 16% faster, 2% faster on foot. 15% less range, 12% less accurate', mod: w => { w.range *= 0.85; w.spread *= 1.12; x(w, 'adsK', 1.16); x(w, 'speed', 1.02); } },
  heavy:  { slot: 'barrel', name: 'Heavy barrel',      unlock: { kills: 570, heads: 95 }, desc: '14% more accurate, 4% less recoil. 4% slower on foot', mod: w => { w.spread *= 0.86; w.kick *= 0.96; x(w, 'speed', 0.96); } },
  iron:   { slot: 'optic',  name: 'Iron sights',       unlock: { kills: 95 }, guns: [0, 1, 3], desc: 'Aims 14% faster. Less zoom', mod: w => { x(w, 'adsK', 1.14); w.fov += 6; } },
  holo:   { slot: 'optic',  name: 'Holographic sight', unlock: { kills: 70 }, guns: [0, 1, 3], desc: 'A wide, clear window and a little more zoom. Aims 8% slower', mod: w => { w.fov -= 6; x(w, 'adsK', 0.92); } },
  x3:     { slot: 'optic',  name: '3x scope',          unlock: { kills: 405, heads: 60 }, guns: [0, 3], desc: 'Zooms in to 3x for long shots. Aims 20% slower', mod: w => { w.fov = 29; x(w, 'adsK', 0.8); } },
  x10:    { slot: 'optic',  name: '7x scope',          unlock: { kills: 430, heads: 85 }, guns: [2], desc: 'Zooms in to 7x, up from 4x. Aims 20% slower', mod: w => { w.fov = 12.5; x(w, 'adsK', 0.8); } },
  laser:  { slot: 'laser',  name: 'Laser sight',       unlock: { level: 8 }, desc: '30% tighter hip fire', mod: w => { x(w, 'hipK', 0.7); } },
  tac:    { slot: 'laser',  name: 'Tactical laser',    unlock: { kills: 310, heads: 40 }, desc: 'Aims 10% faster, 10% tighter hip fire. 12% more recoil', mod: w => { x(w, 'adsK', 1.1); x(w, 'hipK', 0.9); w.kick *= 1.12; } },
  vert:   { slot: 'grip',   name: 'Vertical grip',     unlock: { kills: 25 }, guns: [0, 1, 3], desc: '10% less recoil. 8% slower while aiming', mod: w => { w.kick *= 0.9; x(w, 'adsMove', 0.92); } },
  angled: { slot: 'grip',   name: 'Angled grip',       unlock: { kills: 190 }, guns: [0, 1, 3], desc: 'Aims 14% faster. 10% more recoil', mod: w => { x(w, 'adsK', 1.14); w.kick *= 1.1; } },
  stubby: { slot: 'grip',   name: 'Stubby grip',       unlock: { kills: 455, heads: 70 }, guns: [0, 1, 3], desc: 'Moving spoils your aim 35% less. Aims 8% slower', mod: w => { x(w, 'moveK', 0.65); x(w, 'adsK', 0.92); } },
  bipod:  { slot: 'grip',   name: 'Folded bipod',      unlock: { kills: 85 }, guns: [2], desc: '16% less recoil. 4% slower on foot', mod: w => { w.kick *= 0.84; x(w, 'speed', 0.96); } },
  ext:    { slot: 'mag',    name: 'Extended mag',      unlock: { level: 4 }, desc: '50% bigger magazine. 15% slower reload', mod: w => { w.mag = Math.round(w.mag * 1.5); w.reload *= 1.15; } },
  fast:   { slot: 'mag',    name: 'Fast mag',          unlock: { level: 16 }, desc: 'Reloads 25% faster. Aims 6% slower', mod: w => { w.reload *= 0.75; x(w, 'adsK', 0.94); } },
  drum:   { slot: 'mag',    name: 'Drum mag',          unlock: { kills: 690, heads: 120 }, guns: [0, 1, 3], desc: 'Twice the magazine. 30% slower reload, 4% slower on foot', mod: w => { w.mag = Math.round(w.mag * 2); w.reload *= 1.3; x(w, 'speed', 0.96); } },
  light:  { slot: 'stock',  name: 'Light stock',       unlock: { kills: 155 }, desc: '3% faster on foot, 13% faster while aiming. 18% more recoil', mod: w => { x(w, 'speed', 1.03); x(w, 'adsMove', 1.1); w.kick *= 1.18; } },
  padded: { slot: 'stock',  name: 'Padded stock',      unlock: { kills: 265, heads: 30 }, desc: '16% less recoil. 2% slower on foot', mod: w => { w.kick *= 0.84; x(w, 'speed', 0.98); } },
  nostock: { slot: 'stock', name: 'No stock',          unlock: { kills: 830, heads: 150 }, guns: [0, 1, 3], desc: 'Aims 20% faster, 4% faster on foot. 30% more recoil, 10% less accurate', mod: w => { x(w, 'adsK', 1.2); x(w, 'speed', 1.04); w.kick *= 1.3; w.spread *= 1.1; } },
  hv:     { slot: 'ammo',   name: 'High-velocity rounds', unlock: { kills: 510, heads: 80 }, desc: '8% more range, 6% more accurate. 15% more recoil', mod: w => { w.range *= 1.08; w.spread *= 0.94; w.kick *= 1.15; } },
  subs:   { slot: 'ammo',   name: 'Subsonic rounds',   unlock: { kills: 630, heads: 110 }, guns: [0, 2, 3], desc: 'No red dot when you fire, 7% less recoil. 20% less range', mod: w => { w.hush = true; w.kick *= 0.93; w.range *= 0.8; } },
};
export const attachFits = (id, wi) => Object.hasOwn(ATTACH, id) && wi >= 0 && wi <= 3 && (!ATTACH[id].guns || ATTACH[id].guns.includes(wi));
export const attachFor = (wi, slot) => Object.keys(ATTACH).filter(id => ATTACH[id].slot === slot && attachFits(id, wi));
// a build with this part in its slot, whatever was there before
export const withPart = (list, id) => [...list.filter(a => ATTACH[a].slot !== ATTACH[id].slot), id];
// puts parts on a weapon: changes and returns w, which must be a copy. w.att keeps what is on it, for drawing it
export function applyParts(w, ids) { w.att = ids.filter(id => attachFits(id, w.id)); for (const id of w.att) ATTACH[id].mod(w); return w; }
