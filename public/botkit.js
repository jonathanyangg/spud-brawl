// Optional tail of the existing BR bot row. The knife is always first.
// Held index, reserves, heals, frags, seconds on ground, knock attribution,
// then one packed weapon and magazine count per non-knife gun.
import { AMMO, FRAGS, HEALS, KNIFE, MAX_SLOTS, WNAMES } from './config.js';
import { brGun, packGun, unpackGun } from './brguns.js';

const HEADER = 12;
const count = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
export function encodeBotKit(b, now, by) {
  const k = b.knock;
  const row = [b.weapon, b.res.light, b.res.shells, b.res.heavy, b.res.rockets,
    b.heals.bandage, b.heals.medkit, b.frags, Math.min(99, Math.max(0, Math.floor(now - b.landedAt))),
    by, k ? WNAMES.indexOf(k.wname) : -1, k?.head ? 1 : 0];
  for (let i = 1; i < b.guns.length; i++) {
    const g = b.guns[i];
    row.push(packGun(g.id, g.rar, g.build), b.ammo[i]);
  }
  return row;
}

export function decodeBotKit(row, held, previous) {
  if (!Array.isArray(row) || row.length < HEADER || row.length > HEADER + 2 * (MAX_SLOTS - 1) || row.length % 2) return null;
  if (previous && previous.guns[previous.weapon].id === held && row.length === previous.raw.length &&
      row.every((v, i) => previous.raw[i] === v)) return previous;
  const [weapon, light, shells, heavy, rockets, bandage, medkit, frags, age, by, cause, head] = row;
  if (!count(weapon, (row.length - HEADER) / 2) || !count(light, AMMO.light.max) ||
      !count(shells, AMMO.shells.max) || !count(heavy, AMMO.heavy.max) || !count(rockets, AMMO.rockets.max) ||
      !count(bandage, HEALS.bandage.max) || !count(medkit, HEALS.medkit.max) || !count(frags, FRAGS.max) ||
      !count(age, 99) || typeof by !== 'string' || by.length > 16 || (cause !== -1 && !count(cause, WNAMES.length - 1)) || !count(head, 1)) return null;
  const guns = [brGun(KNIFE)], ammo = [guns[0].mag];
  for (let i = HEADER; i < row.length; i += 2) {
    const g = unpackGun(row[i]); if (!g) return null;
    const gun = brGun(g.w, g.r, g.b);
    if (!count(row[i + 1], gun.mag)) return null;
    guns.push(gun); ammo.push(row[i + 1]);
  }
  if (guns[weapon].id !== held) return null;
  return { guns, ammo, weapon, res: { light, shells, heavy, rockets }, heals: { bandage, medkit },
    frags, age, by, wname: WNAMES[cause], head: head === 1, raw: row };
}

// Promotion is a continuation, not a spawn. A legacy host only supplied the
// visible gun type. Keep the starting knife rather than minting ammunition.
export function restoreBotKit(b, nb, now, resolve) {
  const k = nb.kit;
  b.hp = nb.hp; b.protectUntil = 0; b.pitch = nb.pitch; b.crouch = nb.crouch;
  b.landedAt = now - (k?.age ?? 99);
  if (nb.drop) b.drop = { ...b.drop, stage: nb.drop.stage, at: now };
  else b.drop = null;
  if (nb.knock) {
    const by = k?.by && resolve(k.by);
    b.knock = { hp: nb.knock.hp, by: by && by !== b ? by : null, wname: k?.wname || 'Storm', head: !!k?.head };
  }
  if (!k) return;
  b.guns = k.guns; b.weapon = k.weapon; b.prevWeapon = 0;
  b.res = k.res; b.ammo = k.ammo; b.heals = k.heals; b.frags = k.frags;
  if (nb.rlOn && !nb.knock && !nb.drop && b.weapon !== 0) {
    b.reloading = true; b.reloadWeapon = b.weapon;
    b.reloadStart = nb.rlAt; b.reloadEnd = nb.rlAt + nb.rlLen;
  }
}
