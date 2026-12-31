// A display preference only. Never attach it to progress or upload it.
import { weaponUnlocked, CAMOS, camoUnlocked } from './progress.js';
import { WEAPONS } from './config.js';

const temporary = new Map();
const keyFor = owner => 'spudbrawl-track-' + (owner == null ? 'guest' : 'user-' + owner);
export const canTrack = camo => CAMOS.some(([id]) => id === camo && id !== 'factory' && id !== 'nebula');

export function saveTrack(owner, goal) {
  const key = keyFor(owner);
  try {
    if (goal) localStorage.setItem(key, JSON.stringify({wi:goal.wi,camo:goal.camo}));
    else localStorage.removeItem(key);
    temporary.delete(key);
    return true;
  } catch {
    temporary.set(key, goal);
    return false;
  }
}

export function readTrack(owner, p) {
  const key = keyFor(owner);
  let goal;
  try { goal = temporary.has(key) ? temporary.get(key) : JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
  if (!goal || !Number.isInteger(goal.wi) || !WEAPONS[goal.wi] || !canTrack(goal.camo) || !weaponUnlocked(p,goal.wi)) return null;
  if (camoUnlocked(p,goal.wi,goal.camo)) {
    saveTrack(owner,null);
    return null;
  }
  return goal;
}
