// A human's kill count is cumulative for one match. Returning to a new
// team only credits that team with kills earned after the seat change.
// At a 100-point limit a 100–99 finish can include 199 distinct scorers.
const maxScorers = 199;
export function teamTally() {
  const seen = new Map(), total = [0, 0];
  const departed = new Set();
  let archive;
  function remember(id) {
    if (!seen.has(id) || departed.has(id) || departed.size >= maxScorers) return;
    departed.add(id);
    archive = undefined;
  }
  return {
    total,
    observe(id, team, kills) {
      if ((team !== 0 && team !== 1) || !Number.isSafeInteger(kills)) return;
      const row = seen.get(id) || [0, 0];
      const gain = kills - row[0] - row[1];
      if (gain <= 0) return;
      total[team] += gain;
      row[team] += gain;
      seen.set(id, row);
      if (departed.has(id)) archive = undefined;
    },
    remember,
    // Normally absent. Preserve the split for scorers who disconnected,
    // including when a new peer joins after their departure and takes over.
    history() {
      if (!departed.size) return undefined;
      return archive ??= Array.from(departed, id => [id, ...seen.get(id)]);
    },
    sync(records, scores) {
      if (!Array.isArray(records) || !scores) return;
      const remaining = [...scores];
      for (const row of records.slice(0, maxScorers)) {
        if (!Array.isArray(row) || row.length !== 3) continue;
        const [id, blue, red] = row;
        if (typeof id !== 'string' || !/^[a-z0-9]{4,16}$/.test(id)) continue;
        if (departed.size >= maxScorers && !departed.has(id)) continue;
        if (!Number.isSafeInteger(blue) || !Number.isSafeInteger(red) || blue < 0 || red < 0 ||
            blue + red < 1 || blue > remaining[0] || red > remaining[1]) continue;
        remaining[0] -= blue;
        remaining[1] -= red;
        const previous = seen.get(id) || [0, 0];
        if (blue + red < previous[0] + previous[1]) continue;
        if (blue !== previous[0] || red !== previous[1]) {
          total[0] += blue - previous[0];
          total[1] += red - previous[1];
          seen.set(id, [blue, red]);
          archive = undefined;
        }
        remember(id);
      }
    }
  };
}
