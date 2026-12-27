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
// adsMove walking speed while aiming, moveK the spread moving adds. sup: no flash, no red dot on enemy maps, quiet
export const ATTACH = {
  sup:    { slot: 'muzzle', name: 'Suppressor',        unlock: { level: 12 }, desc: 'Quiet, no flash, no red dot. 15% less range', mod: w => { w.sup = true; w.range *= 0.85; } },
  comp:   { slot: 'muzzle', name: 'Compensator',       unlock: { kills: 40 }, guns: [0, 2, 3], desc: '20% less recoil. Wider hip fire', mod: w => { w.kick *= 0.8; x(w, 'hipK', 1.15); } },
  brake:  { slot: 'muzzle', name: 'Muzzle brake',      unlock: { kills: 180, heads: 30 }, desc: '32% less recoil. Aims 15% slower', mod: w => { w.kick *= 0.68; x(w, 'adsK', 0.85); } },
  choke:  { slot: 'muzzle', name: 'Full choke',        unlock: { kills: 90 }, guns: [1], desc: 'Pellets land 22% tighter. 15% more recoil', mod: w => { w.spread *= 0.78; w.kick *= 1.15; } },
  mono:   { slot: 'muzzle', name: 'Heavy suppressor',  unlock: { kills: 400, heads: 80 }, desc: 'Quiet with no range lost. Aims 18% slower, 3% slower on foot', mod: w => { w.sup = true; x(w, 'adsK', 0.82); x(w, 'speed', 0.97); } },
  long:   { slot: 'barrel', name: 'Long barrel',       unlock: { kills: 60 }, desc: '20% more range. Aims 12% slower', mod: w => { w.range *= 1.2; x(w, 'adsK', 0.88); } },
  short:  { slot: 'barrel', name: 'Short barrel',      unlock: { kills: 130 }, desc: 'Aims 18% faster, 2% faster on foot. 20% less range', mod: w => { w.range *= 0.8; x(w, 'adsK', 1.18); x(w, 'speed', 1.02); } },
  heavy:  { slot: 'barrel', name: 'Heavy barrel',      unlock: { kills: 300, heads: 60 }, desc: '20% more accurate. 4% slower on foot', mod: w => { w.spread *= 0.8; x(w, 'speed', 0.96); } },
  iron:   { slot: 'optic',  name: 'Iron sights',       unlock: { kills: 50 }, guns: [0, 1, 3], desc: 'Aims 15% faster. Less zoom', mod: w => { x(w, 'adsK', 1.15); w.fov += 5; } },
  holo:   { slot: 'optic',  name: 'Holographic sight', unlock: { kills: 80 }, guns: [0, 1, 3], desc: 'A wide, clear window. A little more zoom', mod: w => { w.fov -= 4; } },
  x3:     { slot: 'optic',  name: '3x scope',          unlock: { kills: 220, heads: 40 }, guns: [0, 3], desc: 'Closer view for long shots. Aims 15% slower', mod: w => { w.fov = 34; x(w, 'adsK', 0.85); } },
  x10:    { slot: 'optic',  name: '10x scope',         unlock: { kills: 150, heads: 50 }, guns: [2], desc: 'Nearly twice the zoom. Aims 20% slower', mod: w => { w.fov = 13; x(w, 'adsK', 0.8); } },
  laser:  { slot: 'laser',  name: 'Laser sight',       unlock: { level: 8 }, desc: '35% tighter hip fire', mod: w => { x(w, 'hipK', 0.65); } },
  tac:    { slot: 'laser',  name: 'Tactical laser',    unlock: { kills: 200, heads: 25 }, desc: 'Aims 15% faster, 10% tighter hip fire. 8% more recoil', mod: w => { x(w, 'adsK', 1.15); x(w, 'hipK', 0.9); w.kick *= 1.08; } },
  vert:   { slot: 'grip',   name: 'Vertical grip',     unlock: { kills: 30 }, guns: [0, 1, 3], desc: '15% less recoil. 6% slower while aiming', mod: w => { w.kick *= 0.85; x(w, 'adsMove', 0.94); } },
  angled: { slot: 'grip',   name: 'Angled grip',       unlock: { kills: 110 }, guns: [0, 1, 3], desc: 'Aims 14% faster. 8% wider hip fire', mod: w => { x(w, 'adsK', 1.14); x(w, 'hipK', 1.08); } },
  stubby: { slot: 'grip',   name: 'Stubby grip',       unlock: { kills: 260, heads: 35 }, guns: [0, 1, 3], desc: 'Moving spoils your aim 35% less. Aims 8% slower', mod: w => { x(w, 'moveK', 0.65); x(w, 'adsK', 0.92); } },
  bipod:  { slot: 'grip',   name: 'Folded bipod',      unlock: { kills: 120 }, guns: [2], desc: '30% less recoil. 4% slower on foot', mod: w => { w.kick *= 0.7; x(w, 'speed', 0.96); } },
  ext:    { slot: 'mag',    name: 'Extended mag',      unlock: { level: 4 }, desc: '50% bigger magazine. 15% slower reload', mod: w => { w.mag = Math.round(w.mag * 1.5); w.reload *= 1.15; } },
  fast:   { slot: 'mag',    name: 'Fast mag',          unlock: { level: 16 }, desc: 'Reloads 30% faster', mod: w => { w.reload *= 0.7; } },
  drum:   { slot: 'mag',    name: 'Drum mag',          unlock: { kills: 350, heads: 50 }, guns: [0, 1, 3], desc: 'Twice the magazine. 35% slower reload, 5% slower on foot', mod: w => { w.mag = Math.round(w.mag * 2); w.reload *= 1.35; x(w, 'speed', 0.95); } },
  light:  { slot: 'stock',  name: 'Light stock',       unlock: { kills: 70 }, desc: '3% faster on foot, 10% faster while aiming. 12% more recoil', mod: w => { x(w, 'speed', 1.03); x(w, 'adsMove', 1.1); w.kick *= 1.12; } },
  padded: { slot: 'stock',  name: 'Padded stock',      unlock: { kills: 160, heads: 20 }, desc: '18% less recoil. 3% slower on foot', mod: w => { w.kick *= 0.82; x(w, 'speed', 0.97); } },
  nostock: { slot: 'stock', name: 'No stock',          unlock: { kills: 450, heads: 60 }, guns: [0, 1, 3], desc: 'Aims 22% faster, 5% faster on foot. 35% more recoil', mod: w => { x(w, 'adsK', 1.22); x(w, 'speed', 1.05); w.kick *= 1.35; } },
  hv:     { slot: 'ammo',   name: 'High-velocity rounds', unlock: { kills: 240, heads: 45 }, desc: '15% more range, 8% more accurate. 15% more recoil', mod: w => { w.range *= 1.15; w.spread *= 0.92; w.kick *= 1.15; } },
  subs:   { slot: 'ammo',   name: 'Subsonic rounds',   unlock: { kills: 320, heads: 70 }, guns: [0, 2, 3], desc: 'No red dot when you fire. 22% less range', mod: w => { w.hush = true; w.range *= 0.78; } },
};
export const attachFits = (id, wi) => Object.hasOwn(ATTACH, id) && wi >= 0 && wi <= 3 && (!ATTACH[id].guns || ATTACH[id].guns.includes(wi));
export const attachFor = (wi, slot) => Object.keys(ATTACH).filter(id => ATTACH[id].slot === slot && attachFits(id, wi));
// a build with this part in its slot, whatever was there before
export const withPart = (list, id) => [...list.filter(a => ATTACH[a].slot !== ATTACH[id].slot), id];
// puts parts on a weapon: changes and returns w, which must be a copy. w.att keeps what is on it, for drawing it
export function applyParts(w, ids) { w.att = ids.filter(id => attachFits(id, w.id)); for (const id of w.att) ATTACH[id].mod(w); return w; }
