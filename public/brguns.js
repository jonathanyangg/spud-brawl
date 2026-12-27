// Battle royale guns: what a gun from a chest carries, the same for everyone. Pure data and rules, no DOM.
// Nothing here may read the player's save: your unlocks, level and perks stay outside the match
// (docs/battle-royale-fairness.md says why). A gun is three small numbers: which weapon, its rarity, and its build.
import { RARITY, WEAPONS } from './config.js';
import { ATTACH, applyParts } from './attachments.js';

// the four builds, and the parts each gun gets in order. Common has the first part, Legendary all five, and a parts
// kit adds the next one, so a build is always the same gun and you can learn it. One part per slot
export const BUILDS = ['Rush', 'Marksman', 'Quiet', 'Heavy'];
const PARTS = [
  [['laser', 'angled', 'light', 'fast', 'short'], ['long', 'holo', 'comp', 'stubby', 'hv'], ['sup', 'vert', 'laser', 'holo', 'ext'], ['vert', 'brake', 'drum', 'laser', 'padded']], // SMG
  [['laser', 'light', 'fast', 'angled', 'short'], ['choke', 'long', 'holo', 'padded', 'hv'], ['sup', 'laser', 'vert', 'ext', 'holo'], ['vert', 'padded', 'ext', 'laser', 'heavy']], // Shotgun
  [['tac', 'light', 'fast', 'short', 'comp'], ['long', 'bipod', 'x10', 'hv', 'padded'], ['sup', 'fast', 'light', 'bipod', 'tac'], ['bipod', 'brake', 'ext', 'heavy', 'padded']], // Sniper
  [['angled', 'laser', 'light', 'fast', 'short'], ['x3', 'comp', 'long', 'stubby', 'hv'], ['sup', 'vert', 'holo', 'ext', 'laser'], ['vert', 'brake', 'drum', 'laser', 'padded']], // AR
];
const whole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
export const partsOf = (w, r, b) => (PARTS[w] ? PARTS[w][b].slice(0, r + 1) : []); // none on the RPG: rarity is all it has
// the part a kit would add to this gun; null: it can't take one. The RPG just goes up a rarity
export const nextPart = g => (g.kind === 'melee' || !((g.rar | 0) < RARITY.length - 1) ? null : partsOf(g.id, (g.rar | 0) + 1, g.build | 0)[(g.rar | 0) + 1] || 'tune');
// a gun of the match: a copy of the weapon with its rarity and parts on it
export function brGun(w, r = 0, b = 0) {
  const g = applyParts({ ...WEAPONS[w] }, partsOf(w, r, b)); if (g.kind === 'melee') return g;
  g.rar = r; g.build = b; g.dmg *= RARITY[r].dmg; g.reload *= RARITY[r].reload; return g;
}
export const rollBuild = (w, r) => (PARTS[w] ? Math.floor(r() * BUILDS.length) : 0);
// "Rare Quiet SMG"
export const gunTitle = g => (g.kind === 'melee' ? g.name : `${RARITY[g.rar | 0].name} ${styleName(g)}`);
export const styleName = g => (PARTS[g.id] && g.build !== undefined ? BUILDS[g.build] + ' ' : '') + g.name;
export const partNames = g => (g.att || []).map(id => ATTACH[id].name);
// one number on the network: weapon + 10 x rarity + 100 x build. Anything that isn't a gun a chest can hold is null
export const packGun = (w, r, b) => w + 10 * (r | 0) + 100 * (b | 0);
export function unpackGun(n) {
  if (!whole(n, 999)) return null; const w = n % 10, r = Math.floor(n / 10) % 10, b = Math.floor(n / 100);
  return WEAPONS[w] && WEAPONS[w].kind !== 'melee' && whole(r, RARITY.length - 1) && whole(b, PARTS[w] ? BUILDS.length - 1 : 0) ? { w, r, b } : null;
}
