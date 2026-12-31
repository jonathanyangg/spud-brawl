// Read-only summary of the free camo track. Match counts never enter the save.
import { GUNGAME, KNIFE, SNIPER, WEAPONS } from './config.js';
import { CAMOS, LOOKS, camoUnlocked, weaponUnlocked } from './progress.js';

export function masteryGoal(p, kills, earned = []) {
  // If no weapon scored, give the player a target for their primary.
  let wi = p.loadout[0];
  for (const { id } of WEAPONS) if (kills[id] > kills[wi]) wi = id;
  // Gun Game often ties several guns at two kills. Prefer a gun that
  // actually earned a camo, ignoring the account-wide Nebula badges.
  for (const { key } of earned) {
    const match = /^c(\d+)([a-z]+)$/.exec(key);
    if (match && match[2] !== 'nebula' && kills[wi] && kills[+match[1]] === kills[wi]) {
      wi = +match[1];
      break;
    }
  }
  return weaponGoal(p, wi);
}

export function weaponGoal(p, wi) {
  const next = CAMOS.find(([id]) => !camoUnlocked(p, wi, id));
  return next ? camoGoal(p, wi, next) : { wi, camo: 'nebula', goals: [] };
}

// Only suggest weapons the player can use in this match. Aim targets
// grant no camo credit and Battle Royale weapons depend on ground loot.
export function playGoal(p, mode) {
  if (mode === 'aim' || mode === 'br') return null;
  const guns = mode === 'snipe' ? [SNIPER] : mode === 'moon' ? [KNIFE]
    : mode === 'gungame' ? GUNGAME : p.loadout;
  for (const wi of guns) {
    const focus = weaponGoal(p, wi);
    // Gold on this gun cannot advance the shared Nebula requirement.
    if (!focus.goals.length || focus.camo === 'nebula') continue;
    return weaponReport(p, focus);
  }
  return null;
}

function camoGoal(p, wi, [camo, total, heads]) {
  if (camo === 'nebula') {
    const gold = WEAPONS.filter(w => camoUnlocked(p, w.id, 'gold')).length;
    return { wi, camo, goals: [['Gold weapons', gold, 3]] };
  }
  const goals = [['Kills', Math.min(p.wk[wi], total), total]];
  if (heads && !WEAPONS[wi].noHead) goals.push(['Headshots', Math.min(p.wh[wi], heads), heads]);
  return { wi, camo, goals };
}

// Choose a concrete follow-up for a completed weapon, or the shortest route
// to another Gold. A headshot also counts as a kill. Break ties by loadout.
const gold = CAMOS.find(([id]) => id === 'gold');
function followUp(p, goldOnly) {
  let best = null, remaining = Infinity;
  for (const wi of new Set([...p.loadout, ...WEAPONS.map(w => w.id)])) {
    if (!weaponUnlocked(p, wi) || camoUnlocked(p, wi, 'gold')) continue;
    const goal = goldOnly ? camoGoal(p, wi, gold) : weaponGoal(p, wi);
    const left = Math.max(...goal.goals.map(([, n, total]) => total - n));
    if (left < remaining) { best = goal; remaining = left; }
  }
  return best;
}

// The report follows the weapon used. Finishing that weapon can leave
// unfinished tracks elsewhere, even after the account-wide Nebula unlock.
export function masteryReport(p, kills, earned, heads) {
  const focus = masteryGoal(p, kills, earned);
  return weaponReport(p, focus, kills[focus.wi], heads?.[focus.wi]);
}

export function weaponReport(p, focus, n = 0, heads = 0) {
  const { wi, camo, goals } = focus;
  const weapon = WEAPONS[wi].name;
  const extra = heads ? ` · ${heads} headshot${heads === 1 ? '' : 's'}` : '';
  const match = n ? `${weapon} · ${n} ${n === 1 ? 'kill' : 'kills'} this match${extra}` : weapon;
  if (!goals.length) {
    const next = followUp(p, false);
    const complete = WEAPONS.every(w => camoUnlocked(p, w.id, 'gold'));
    return {
      heading: 'Weapon mastery', title: complete ? 'All free camos complete' : `${weapon} mastered`,
      summary: next ? `Next · ${LOOKS[next.camo].name} for ${WEAPONS[next.wi].name}` : match,
      target: next || focus
    };
  }
  const next = camo === 'nebula' && followUp(p, true);
  return {
    heading: 'Next camo', title: LOOKS[camo].name, target: focus,
    summary: next ? `Try ${WEAPONS[next.wi].name} for Gold` : camo === 'nebula' ? 'Earn Gold on three weapons' : match
  };
}

// Keep the match contribution separate from the lifetime counters. A bar
// may already be full while the other requirement is still outstanding.
export function matchProgress(p, mode, kills, heads, earned = []) {
  if (mode === 'aim') return null;
  const scored = kills.some(n => n > 0);
  const report = scored ? masteryReport(p, kills, earned, heads) : playGoal(p, mode);
  if (!report) return null;
  const { target: { wi, goals } } = report;
  const summary = scored ? report.summary : `No ${WEAPONS[wi].name} kills this match`;
  const rows = goals.map(([label, count, total]) => {
    const gold = label === 'Gold weapons';
    const before = gold ? count - earned.filter(e => /^c\d+gold$/.test(e.key)).length
      : label === 'Kills' ? p.wk[wi] - kills[wi] : p.wh[wi] - heads[wi];
    const left = total - count;
    const unit = gold ? 'Gold weapon' : label.toLowerCase().slice(0, -1);
    return { count, total, previous: Math.max(0, Math.min(count, before)),
      text: left ? `${left} ${unit}${left === 1 ? '' : 's'} left` : `${label} complete` };
  });
  return { ...report, summary, rows };
}

// The save tracks one news key per weapon. The combat banner announces
// a shared unlock once, without discarding the individual Gunsmith badges.
export function rewardLabels(earned) {
  const labels = [];
  let shared = false;
  for (const { key, label } of earned) {
    if (!/^c\d+nebula$/.test(key)) labels.push(label);
    else if (!shared) {
      labels.push('Nebula camo · All weapons');
      shared = true;
    }
  }
  return labels;
}
