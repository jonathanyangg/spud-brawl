// Read-only summary of the free camo track. Match counts never enter the save.
import { WEAPONS } from './config.js';
import { CAMOS, camoUnlocked } from './progress.js';

export function masteryGoal(p, kills) {
  // If no weapon scored, give the player a target for their primary.
  let wi = p.loadout[0];
  for (const { id } of WEAPONS) if (kills[id] > kills[wi]) wi = id;
  return weaponGoal(p, wi);
}

export function weaponGoal(p, wi) {
  const next = CAMOS.find(([id]) => !camoUnlocked(p, wi, id));
  if (!next) return { wi, camo: 'gold', goals: [] };
  const [camo, total, heads] = next;
  if (camo === 'nebula') {
    const gold = WEAPONS.filter(w => camoUnlocked(p, w.id, 'gold')).length;
    return { wi, camo, goals: [['Gold weapons', gold, 3]] };
  }
  const goals = [['Kills', Math.min(p.wk[wi], total), total]];
  if (heads && !WEAPONS[wi].noHead) goals.push(['Headshots', Math.min(p.wh[wi], heads), heads]);
  return { wi, camo, goals };
}
