import { botSquads, squadBotCount } from './public/squads.js';

// One result for an Island squad round. Health stays client-owned.
// Use locked human seats and complete bot rosters from the assigned simulator.
const SETTLE = 600, REJOIN = 5000, START = 15000;

export function startFinals(room, m, now) {
  const { sq, fill } = room.cfg;
  if (room.game !== 'br' || sq <= 1 || !Number.isSafeInteger(m) || m < 1) return;
  const seats = new Map();
  for (const [id, ws] of room.peers) {
    if (!ws.finals || !Number.isInteger(ws.team) || ws.team < 0 || ws.team >= 12) return;
    seats.set(id, { team: ws.team, started: false, out: false });
  }
  const humans = [...seats.values()];
  const botTeams = botSquads(humans, sq, squadBotCount(humans, room.cfg), fill !== 0);
  if (botTeams.length && ![...room.peers.values()].every(ws => ws.botFinals)) return;
  if (new Set([...humans.map(h => h.team), ...botTeams]).size < 2) return;
  return { m, seats, botTeams, bots: null, startBy: now + START, due: null, places: [], result: null };
}

// The first complete live roster fixes the bot IDs and squads for this round.
// Missing rows, reassigned IDs and stale simulators never count as deaths.
export function observeBots(f, id, runner, p) {
  if (!f.botTeams.length || f.result || id !== runner || !f.seats.has(id) ||
      p.v !== 1 || p.m !== f.m || p.lb !== 0 || p.ov !== 0 ||
      !Array.isArray(p.bt) || p.bt.length !== f.botTeams.length) return false;
  const seen = new Set();
  for (const row of p.bt) {
    if (!Array.isArray(row) || row.length < 23) return false;
    const bid = row[0], team = row[2], alive = row[9];
    if (!Number.isSafeInteger(bid) || bid <= 0 || bid > 0x7fffffff || seen.has(bid) || (alive !== 1 && alive !== 0)) return false;
    if (!f.bots ? !alive : f.bots.get(bid)?.team !== team) return false;
    seen.add(bid);
  }
  if (!f.bots) {
    const remaining = f.botTeams.slice();
    for (const row of p.bt) {
      const i = remaining.indexOf(row[2]);
      if (i < 0) return false;
      remaining.splice(i, 1);
    }
    f.bots = new Map(p.bt.map(row => [row[0], { team: row[2], out: false }]));
    return true;
  }
  let changed = false;
  for (const row of p.bt) {
    const bot = f.bots.get(row[0]);
    if (!row[9] && !bot.out) { bot.out = true; changed = true; }
  }
  return changed;
}

export function observeFinal(f, id, p) {
  const seat = f.seats.get(id);
  if (!seat || f.result || p.v !== 1 || p.m !== f.m || !Array.isArray(p.p) ||
      p.p.length !== 3 || !p.p.every(Number.isFinite) || (p.lb !== 0 && p.lb !== 1) ||
      (p.dd !== 0 && p.dd !== 1) || p.ov !== 0) return false;
  if (seat.out) {
    // A dead player may keep observing or return to the lobby later.
    if (seat.lobby || !p.lb) return false;
    seat.lobby = true;
    return true;
  }
  if (p.lb === 1 && !seat.started) return false;
  if (seat.started && !seat.away && !p.dd && !p.lb) return false;
  seat.lobby = p.lb === 1;
  seat.started = true;
  seat.away = 0;
  seat.out = p.dd === 1 || p.lb === 1;
  return true;
}

export function leaveFinal(f, id, now) {
  const seat = f.seats.get(id);
  if (!seat || f.result) return;
  if (seat.out) { seat.lobby = true; return; }
  seat.away = now + REJOIN;
  f.due = null;
}

// Called on roster changes or a deadline, never once per simulation tick.
// Return a deadline or publish the immutable result. A missing initial
// roster falls back to legacy checks rather than granting a walkover.
export function advanceFinal(f, now) {
  if (f.result) return;
  const live = new Set(), teams = new Set();
  let pending = Infinity;
  if (f.botTeams.length && !f.bots) {
    if (now >= f.startBy) { f.result = { t: 'final', m: f.m, fallback: true }; return; }
    return f.startBy;
  }
  if (f.bots) for (const bot of f.bots.values()) {
    teams.add(bot.team);
    if (!bot.out) live.add(bot.team);
  }
  for (const seat of f.seats.values()) {
    teams.add(seat.team);
    if (!seat.started) {
      if (now >= f.startBy) { f.result = { t: 'final', m: f.m, fallback: true }; return; }
      pending = Math.min(pending, f.startBy);
    } else if (!seat.out) {
      if (seat.away > now) pending = Math.min(pending, seat.away);
      if (!seat.away || seat.away > now) live.add(seat.team);
    }
  }
  if (pending < Infinity) { f.due = null; return pending; }
  // Multiple bot squads may still be fighting after every human has
  // returned to the lobby. No client is simulating that round anymore.
  if (f.bots && live.size > 1 && [...f.seats.values()].every(s => s.lobby || s.away)) {
    f.result = { t: 'final', m: f.m, fallback: true };
    return;
  }
  for (const team of teams) {
    if (live.has(team)) f.places[team] = 0;
    else if (!f.places[team]) f.places[team] = live.size + 1;
  }
  if (live.size > 1) { f.due = null; return; }
  f.due ??= now + SETTLE;
  if (now < f.due) return f.due;
  const win = live.size ? [...live][0] : -1;
  if (win >= 0) f.places[win] = 1;
  f.result = { t: 'final', m: f.m, win, places: f.places };
}
