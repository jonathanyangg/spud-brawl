// Shared by the game and the relay so the same chest always has the same stack limits.
import { AMMO, AMMO_OF, CHEST_GUNS, KNIFE, RARITY } from './config.js';
import { brGun, rollBuild } from './brguns.js';

// Seeded numbers, so every screen in a room flies the same route and finds the same loot in each chest.
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// the crate's loot: one Epic or Legendary gun, plenty of ammo for it, a parts kit, a medkit, bandages and frags
function supplyLoot(seed, i) {
  const r = rng(hashStr(seed + ':supply' + i)), guns = CHEST_GUNS.filter(([id]) => id !== KNIFE);
  const gid = guns[(r() * guns.length) | 0][0], rar = r() < 0.45 ? 4 : 3, b = rollBuild(gid, r);
  return [{ kind: 'gun', w: gid, qty: brGun(gid, rar, b).mag, r: rar, b }, { kind: 'kit', qty: 1 }, { kind: 'ammo', type: AMMO_OF[gid], qty: AMMO[AMMO_OF[gid]].pack * 2 },
    { kind: 'heal', type: 'medkit', qty: 1 }, { kind: 'heal', type: 'bandage', qty: 2 }, { kind: 'frag', qty: 2 }];
}

const KIT_CHANCE = 0.3; // chests that also hold a parts kit: it takes the gun in your hands up a rarity, with its next part
// what chest i holds this match: a gun by weight with the parts its rarity brings, a pack of its ammo, maybe more ammo,
// a heal, frags or a parts kit. Seeded, and nothing about whoever opens it counts
function rollRarity(r) {
  let x = r() * RARITY.reduce((a, t) => a + t.w, 0);
  for (let i = 0; i < RARITY.length; i++) if ((x -= RARITY[i].w) < 0) return i;
  return 0;
}
export function chestLoot(seed, i, supply = false) {
  if (supply) return supplyLoot(seed, i);
  const r = rng(hashStr(seed + ':c' + i)), out = [];
  let x = r() * CHEST_GUNS.reduce((a, g) => a + g[1], 0), gid = CHEST_GUNS[0][0];
  for (const [id, w] of CHEST_GUNS) if ((x -= w) < 0) { gid = id; break; }
  const rar = rollRarity(r), b = rollBuild(gid, r);
  out.push({ kind: 'gun', w: gid, qty: brGun(gid, rar, b).mag, r: rar, b });
  out.push({ kind: 'ammo', type: AMMO_OF[gid], qty: AMMO[AMMO_OF[gid]].pack });
  if (r() < 0.5) { const t = ['light', 'shells', 'heavy', 'light'][(r() * 4) | 0]; out.push({ kind: 'ammo', type: t, qty: AMMO[t].pack }); }
  const h = r();
  if (h < 0.55) out.push({ kind: 'heal', type: 'bandage', qty: r() < 0.4 ? 2 : 1 });
  else if (h < 0.77) out.push({ kind: 'heal', type: 'medkit', qty: 1 });
  if (r() < 0.4) out.push({ kind: 'frag', qty: r() < 0.35 ? 2 : 1 });
  if (r() < KIT_CHANCE) out.push({ kind: 'kit', qty: 1 });
  return out;
}
