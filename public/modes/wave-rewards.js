// Personal participation stays local to this run. A lobby preview or a
// reconnect snapshot can show a much higher wave than the player has seen.
export function waveRun() {
  let first = 0, last = 0, played = 0;
  return {
    observe(wave, left, over) {
      if (over || !(left > 0) || !Number.isInteger(wave) || wave <= last) return;
      if (!first) first = wave;
      last = wave;
      played++;
    },
    result(reached) {
      return { first, played, bonus: 60 * played, ranked: played > 0 && played === reached && last === reached };
    }
  };
}
