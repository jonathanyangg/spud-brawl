// The relay owns room membership. The leader still starts the round.
export const readyAction = ready => ready ? 'Cancel ready' : 'Ready up';

export function countdown(net, still, lobby, now) {
  const n = 1 + net.remotes.size;
  let waiting = net.ready ? 0 : 1;
  for (const peer of net.remotes.values()) if (!peer.ready) waiting++;
  const leader = net.host === net.myPeer;
  const syncing = net.status !== 'ready' || net.catchup > 0 || !net.host;
  const blocked = syncing || net.finals || still || waiting || (leader && lobby && net.unlockDue);
  // A vote made with other players isn't consent to launch alone.
  const holding = !!net.partyHold && n === 1 && net.ready;
  const canSolo = holding && leader && !blocked;
  const deadline = blocked || holding ? 0 : net.goAt || now + 3000;
  return {n, waiting, still, syncing, canSolo, deadline, go: !!deadline,
    start: leader && !!deadline && now >= deadline,
    left: Math.max(0, Math.ceil((deadline - now) / 1000))};
}

export function readyMessage({n, waiting, still, syncing, canSolo, go, left}, ready, lobby) {
  if (syncing) return 'Connecting to room…';
  if (canSolo) return 'Waiting for another player to join.';
  if (go && n === 1) return lobby ? 'Playing solo.' : left ? 'Solo match in ' + left + '…' : 'Starting solo…';
  if (go) return lobby ? 'Everyone is ready.' : left ? 'Rematch in ' + left + '…' : 'Starting rematch…';
  const personal = ready ? 'You’re ready. ' : '';
  if (still) return personal + 'Waiting for this match to end.';
  if (!waiting) return personal + 'Waiting for the room…';
  if (n === 1) return lobby ? 'Ready up to play solo or invite friends.' : 'Ready up to play again.';
  if (ready) return personal + 'Waiting for ' + waiting + (waiting === 1 ? ' player.' : ' players.');
  return waiting === 1 ? 'Everyone else is ready.' : (n - waiting) + ' of ' + n + ' ready. ' +
    (lobby ? 'Everyone must ready up.' : 'Ready up for a rematch.');
}

// Only these modes use the room's bot count directly for opponents.
// Team seats, squads, waves and special events have different rules.
const directBots = new Set(['ffa', 'gungame', 'moon', 'snipe']);
export function soloBots(net, game) {
  if (!directBots.has(game) || net.pub !== false || net.status !== 'ready' ||
      !net.host || net.host !== net.myPeer || net.remotes.size || net.catchup ||
      net.finals || net.unlockDue) return null;
  return net.cfg?.bots ?? null;
}

// A late invite joins an existing round on the next leader snapshot.
// The previous round's scores must not block a fresh rematch.
export function roundLead(net, round) {
  let high = 0;
  for (const peer of net.remotes.values()) {
    if (peer.m === round && !peer.lobby) high = Math.max(high, peer.kills);
  }
  if (net.m === round) for (const bot of net.bots.values()) high = Math.max(high, bot.kills);
  return high;
}

// Domination points travel with the flags. Individual kills never decide a team match.
export function teamTotals(game, snapshot) {
  const pair = game === 'dom' ? snapshot.dom : snapshot.tsc;
  const i = game === 'dom' ? 6 : 0;
  if (!Array.isArray(pair) || !Number.isSafeInteger(pair[i]) || !Number.isSafeInteger(pair[i+1]) ||
      pair[i] < 0 || pair[i+1] < 0) return null;
  return [pair[i], pair[i+1]];
}

export function validWave(z) {
  return Array.isArray(z?.l) && Number.isInteger(z.w) && z.w >= 0 && z.w <= 9999 &&
    Number.isInteger(z.n) && z.n >= 0 && z.n <= 9999 && (z.o === 0 || z.o === 1);
}

export function inviteRound(net, game, limit) {
  const team = game === 'tdm' || game === 'dom';
  const coop = game === 'zombies';
  if ((!team && !coop && !directBots.has(game)) || net.status !== 'ready' || net.catchup || net.finals) return null;
  const delegated = (game === 'dom' || coop) && net.wave?.match === net.m;
  const host = net.remotes.get(delegated ? net.wave.id : net.host);
  if (!host || host.lobby || host.m <= net.lobbyFrom || host.m < net.m) return null;
  if (coop) {
    if (!host.inviteWave) return null;
    return { wave: host.inviteWave, finished: host.over || host.inviteWave.over };
  }
  if (team) {
    const totals = host.inviteTotals;
    if (!totals) return null;
    return { totals, finished: host.over || Math.max(...totals) >= limit };
  }
  const lead = roundLead(net, host.m);
  return { lead, finished: host.over || lead >= limit };
}

export function canEnterRound(net, game, s, limit) {
  if (game === 'zombies') {
    // The wave ends two seconds before the runner opens the results screen.
    if (s.m < net.m || s.ov === 1 || s.z?.o === 1) return false;
    // Older mixed rooms may elect a different peer to run waves.
    return net.wave?.match !== s.m || validWave(s.z);
  }
  if (game === 'tdm' || game === 'dom') {
    const totals = teamTotals(game, s);
    return (s.m | 0) >= net.m && s.ov !== 1 && (!totals || Math.max(...totals) < limit);
  }
  if (!directBots.has(game)) return true;
  if (s.ov === 1 || (s.k | 0) >= limit) return false;
  // The winning presence can precede the results screen by one frame.
  if (Array.isArray(s.bt) && s.bt.slice(0, 12).some(b => Array.isArray(b) && (b[10] | 0) >= limit)) return false;
  return (s.m | 0) >= net.m && roundLead(net, s.m | 0) < limit;
}
