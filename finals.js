// One result for a human-only Island round. Health stays client-owned.
// Only the server's locked seats and each player's own presence count.
const SETTLE = 600, REJOIN = 5000, START = 15000;

export function startFinals(room, m, now) {
  const { sq, teams, fill } = room.cfg;
  if (room.game !== 'br' || sq <= 1 || !Number.isSafeInteger(m) || m < 1) return;
  const seats = new Map(), sizes = new Map();
  for (const [id, ws] of room.peers) {
    if (!ws.finals || !Number.isInteger(ws.team) || ws.team < 0 || ws.team >= 12) return;
    seats.set(id, { team: ws.team, started: false, out: false });
    sizes.set(ws.team, (sizes.get(ws.team) || 0) + 1);
  }
  // Match squadBotCount, including automatic maximum teams and squad fill.
  const wanted = Math.min(teams || 12, Math.floor(12 / sq));
  if (sizes.size < 2 || sizes.size < wanted || (fill && [...sizes.values()].some(n => n !== sq))) return;
  return { m, seats, startBy: now + START, due: null, places: [], result: null };
}

export function observeFinal(f, id, p) {
  const seat = f.seats.get(id);
  if (!seat || f.result || seat.out || p.v !== 1 || p.m !== f.m || !Array.isArray(p.p) ||
      p.p.length !== 3 || !p.p.every(Number.isFinite) || (p.lb !== 0 && p.lb !== 1) ||
      (p.dd !== 0 && p.dd !== 1) || p.ov !== 0) return false;
  if (p.lb === 1 && !seat.started) return false;
  if (seat.started && !seat.away && !p.dd && !p.lb) return false;
  seat.started = true;
  seat.away = 0;
  seat.out = p.dd === 1 || p.lb === 1;
  return true;
}

export function leaveFinal(f, id, now) {
  const seat = f.seats.get(id);
  if (!seat || f.result || seat.out) return;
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
