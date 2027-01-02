// Read-only summary of the free camo track. Match counts never enter the save.
import { GUNGAME, KNIFE, SNIPER, WEAPONS } from './config.js';
import { canTrack } from './tracking.js';
import { CAMOS, LOOKS, camoUnlocked, weaponUnlocked } from './progress.js';

// Show one unseen reward without changing slots. Only offer the highest
// earned finish per weapon, so equipping Gold never prompts for Woodland.
// Nebula has one marker per weapon but is a single account-wide milestone.
export function pendingCamo(p) {
  for (const wi of new Set([...p.loadout, ...WEAPONS.map(w => w.id)])) {
    if (!weaponUnlocked(p, wi)) continue;
    for (let i = CAMOS.length - 1; i > 0; i--) {
      const camo = CAMOS[i][0], key = 'c' + wi + camo;
      if (camo === 'nebula' && wi !== p.loadout[0] && p.camo[wi] !== camo) continue;
      if (!camoUnlocked(p, wi, camo)) continue;
      if (p.camo[wi] !== camo && p.news.includes(key)) return { wi, camo, key };
      break;
    }
  }
  return null;
}

export function masteryGoal(p, kills, earned = [], mode) {
  // If no weapon scored, give the player a target for their primary.
  let wi = mode === 'gungame' ? GUNGAME[0] : p.loadout[0];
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

// A pin follows a weapon, not a slot. Keep the automatic suggestion in
// modes where the weapon cannot be used. Practice never earns progress.
export function trackedTarget(p, mode, held, pin) {
  if (!pin || !canTrack(pin.camo)) return null;
  const { wi, camo } = pin;
  if (!Number.isInteger(wi) || !WEAPONS[wi] || !weaponUnlocked(p, wi) || camoUnlocked(p, wi, camo)) return null;
  if (goalRestriction(p, mode, held, wi)) return null;
  return camoGoal(p, wi, CAMOS.find(([id]) => id === camo));
}

// Shared by the recommendation and the explanation for a saved goal.
// Only pass a validated weapon from the current owner's tracking preference.
export function goalRestriction(p, mode, held, wi) {
  if (mode === 'aim') return 'Practice gives no camo progress';
  if (mode === 'snipe') return wi === SNIPER ? '' : 'Sniper only';
  if (mode === 'moon') return wi === KNIFE ? '' : 'Knife only';
  if (mode === 'gungame') return GUNGAME.includes(wi) ? '' : 'Outside the weapon rotation';
  if (mode === 'br' || wi === held || p.loadout.includes(wi)) return '';
  return 'Add ' + WEAPONS[wi].name + ' to your loadout';
}

// Island starts with a knife. Recheck the live bag when Pause opens, since
// replacing a weapon can leave the same inventory slot selected.
export function islandGoalHint(wi, held, guns) {
  if (held == null) return wi === KNIFE ? 'Starting weapon' : 'Loot on Island';
  if (held === wi) return 'In hand';
  const action = guns.some(gun => gun.id === wi) ? 'Switch to' : 'Loot';
  return `Holding ${WEAPONS[held].name} · ${action} ${WEAPONS[wi].name}`;
}

// A paused match knows the weapon in hand, even if the saved loadout
// changed after spawning. Before landing, Island has no guaranteed gun.
export function playGoal(p, mode, held) {
  if (mode === 'aim') return null;
  const guns = held != null ? [held] : mode === 'br' ? []
    : mode === 'snipe' ? [SNIPER] : mode === 'moon' ? [KNIFE]
    : mode === 'gungame' ? GUNGAME : p.loadout;
  let first;
  for (const wi of guns) {
    const focus = weaponGoal(p, wi);
    if (!focus.goals.length || focus.camo === 'nebula') continue;
    if (mode !== 'gungame' || held != null) return weaponReport(p, focus);
    first ??= focus;
    // A headshot advances both counters. Prefer the first stage where
    // this run can finish the camo, then fall back to a lifetime goal.
    const budget = wi === KNIFE ? 1 : 2;
    if (focus.goals.every(([, n, total]) => total - n <= budget)) return weaponReport(p, focus);
  }
  return first ? weaponReport(p, first) : null;
}

// A tracked stage can be ahead of the player or already over this round.
export function ladderGoalHint(wi, held, kills) {
  if (wi === held) return ladderHint(held, kills);
  const distance = GUNGAME.indexOf(wi) - GUNGAME.indexOf(held);
  const remaining = distance * 2 - kills % 2;
  const action = distance < 0 ? 'Tracked stage passed' :
    remaining + (remaining === 1 ? ' kill to ' : ' kills to ') + WEAPONS[wi].name;
  return 'Holding ' + WEAPONS[held].name + ' · ' + action;
}

export function ladderHint(wi, kills) {
  const stage = GUNGAME.indexOf(wi);
  if (stage < 0) return '';
  if (kills == null) return 'Stage ' + (stage + 1);
  if (stage === GUNGAME.length - 1) return '1 kill to win';
  const left = 2 - kills % 2;
  return left + (left === 1 ? ' kill to ' : ' kills to ') + WEAPONS[GUNGAME[stage + 1]].name;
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
export function masteryReport(p, kills, earned, heads, mode) {
  const focus = masteryGoal(p, kills, earned, mode);
  return weaponReport(p, focus, kills[focus.wi], heads?.[focus.wi]);
}

function weaponMatchLabel(wi, n, heads) {
  const weapon = WEAPONS[wi].name;
  const extra = heads ? ` · ${heads} headshot${heads === 1 ? '' : 's'}` : '';
  return n ? `${weapon} · ${n} ${n === 1 ? 'kill' : 'kills'} this match${extra}` : weapon;
}

export function weaponReport(p, focus, n = 0, heads = 0) {
  const { wi, camo, goals } = focus;
  const weapon = WEAPONS[wi].name;
  const match = weaponMatchLabel(wi, n, heads);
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
export function matchProgress(p, mode, kills, heads, earned = [], held, pin) {
  if (mode === 'aim') return null;
  const scored = kills.some(n => n > 0);
  const tracked = trackedTarget(p, mode, held, pin);
  // A completed pin is removed from preferences. Keep its weapon in focus
  // for this report only, and only when this match earned that exact finish.
  const finished = pin && Number.isInteger(pin.wi) && canTrack(pin.camo) && WEAPONS[pin.wi] && kills[pin.wi] > 0 &&
    earned.some(e => e.key === 'c' + pin.wi + pin.camo) && camoUnlocked(p, pin.wi, pin.camo);
  const focus = tracked || (finished && weaponGoal(p, pin.wi));
  const report = focus ? weaponReport(p, focus, kills[focus.wi], heads[focus.wi])
    : scored ? masteryReport(p, kills, earned, heads, mode) : playGoal(p, mode, mode === 'br' ? held : undefined);
  if (!report) return null;
  const { target: { wi, goals } } = report;
  if (tracked) report.heading = 'Tracking';
  const summary = (tracked ? kills[wi] : scored) ? report.summary : `No ${WEAPONS[wi].name} kills this match`;
  const rows = goals.map(([label, count, total]) => {
    const gold = label === 'Gold weapons';
    const before = gold ? count - earned.filter(e => /^c\d+gold$/.test(e.key)).length
      : label === 'Kills' ? p.wk[wi] - kills[wi] : p.wh[wi] - heads[wi];
    const left = total - count;
    const unit = gold ? 'Gold weapon' : label.toLowerCase().slice(0, -1);
    return { count, total, previous: Math.max(0, Math.min(count, before)),
      text: left ? `${left} ${unit}${left === 1 ? '' : 's'} left` : `${label} complete` };
  });
  // Nebula and mastery can replace the tally with a recommendation for
  // another weapon. Only omit a gun when its tally is already visible.
  const featured = summary === weaponMatchLabel(wi, kills[wi], heads[wi]) ? wi : undefined;
  return { ...report, summary, rows, contributions: otherWeaponProgress(p, kills, heads, featured) };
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

// The main card stays on the tracked goal or leading weapon. Include the
// remaining credited guns, even if their current finish was just unlocked.
function otherWeaponProgress(p, kills, heads, featured) {
  return WEAPONS.filter(({id}) => id !== featured && kills[id] > 0)
    .sort((a,b) => kills[b.id] - kills[a.id])
    .map(({id: wi, name}) => {
      const { camo, goals } = weaponGoal(p, wi);
      const n = kills[wi], h = heads[wi];
      const tally = n + (n === 1 ? ' kill' : ' kills') +
        (h ? ' · ' + h + (h === 1 ? ' headshot' : ' headshots') : '');
      const remaining = goals.filter(([, count, total]) => count < total)
        .map(([label,count,total]) => {
          const left = total - count;
          const unit = label === 'Gold weapons' ? 'Gold weapon' : label.toLowerCase().slice(0,-1);
          return left + ' ' + unit + (left === 1 ? '' : 's');
        });
      return { wi, name, tally, camo, next: remaining.length ?
        LOOKS[camo].name + ' · ' + remaining.join(' + ') + ' left' : 'Mastered' };
    });
}
