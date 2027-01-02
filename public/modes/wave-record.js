// Device-only records follow the same guest/account boundary as camo tracking.
const memory = new Map();
const keyFor = owner => 'spudbrawl-wave-' + (owner == null ? 'guest' : 'user-' + owner);

export function waveBest(owner) {
  const key = keyFor(owner);
  let value;
  try { value = Number(localStorage.getItem(key)); } catch {}
  return Math.max(memory.get(key) || 0, Number.isSafeInteger(value) && value > 0 && value < Number.MAX_SAFE_INTEGER ? value : 0);
}

export function finishRecord(startOwner, owner, wave, ranked) {
  if (startOwner !== owner) return null;
  const previous = waveBest(owner);
  if (!ranked || !Number.isSafeInteger(wave) || wave <= previous || wave >= Number.MAX_SAFE_INTEGER)
    return { best: previous, improved: false };
  const key = keyFor(owner);
  try {
    localStorage.setItem(key, String(wave));
    memory.delete(key);
  } catch { memory.set(key, wave); }
  return { best: wave, improved: true };
}

export const waveTargetNumber = best => Math.max(2, best + 1);

// A run can lose eligibility after a disconnect. Only the debrief saves it.
export function waveStatus(best, wave, ranked) {
  if (wave && !ranked) return ['Partial run', 'Play every wave'];
  if (wave >= waveTargetNumber(best)) return [best ? 'Best beaten' : 'Goal reached', 'Wave ' + wave];
  return waveGoal(best);
}

export function waveGoal(best, improved = false) {
  return [best ? (improved ? 'New best' : 'Device best') + ' · Wave ' + best : 'Start on wave 1',
    'Reach wave ' + waveTargetNumber(best)];
}
