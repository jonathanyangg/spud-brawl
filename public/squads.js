// Shared by the Island client and relay so both derive the same locked roster.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// which squad each of n bots joins: the players' squads fill up first (unless fill is off: then the players play their
// squads short), then the bots make squads of their own
export function botSquads(hum, sq, n, fill = true) {
  const size = new Map(); for (const h of hum) if (h.team !== undefined) size.set(h.team, (size.get(h.team) || 0) + 1);
  const out = [];
  if (fill) for (const [t, k] of size) for (let i = k; i < sq && out.length < n; i++) out.push(t);
  for (let t = 0; out.length < n; t++) { if (size.has(t)) continue; for (let i = 0; i < sq && out.length < n; i++) out.push(t); }
  return out;
}
// squads: the match holds up to 12 soldiers, so up to 12 / sq squads; the room (or menu) picks how many squads play
export const maxTeams = sq => Math.max(2, Math.floor(12 / Math.max(1, sq)));
// how many bots a squads match needs: bots fill the players' squads (unless fill is off) and make up the other squads
export function squadBotCount(hum, c) {
  const sq = clamp(c.sq | 0, 2, 4), mt = maxTeams(sq), want = clamp(c.teams | 0 || mt, 2, mt);
  const hs = new Set(hum.map(h => h.team)).size, squads = Math.max(want, hs);
  const n = c.fill !== 0 ? squads * sq - hum.length : (squads - hs) * sq;
  return clamp(n, 0, 12 - hum.length);
}
