// A player's kill counter is cumulative for a match. Keep their contribution
// after a disconnect and credit only later increases to a new seat's team.
// Bot kills have their own lifecycle (the host can refill bot slots).
export function teamTally() {
  const seen = new Map(), total = [0, 0];
  return {
    total,
    observe(id, team, kills) {
      if ((team !== 0 && team !== 1) || !Number.isSafeInteger(kills)) return;
      const previous = seen.get(id) || 0;
      if (kills <= previous) return;
      total[team] += kills - previous;
      seen.set(id, kills);
    }
  };
}
