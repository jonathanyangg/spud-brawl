// WebSocket pongs can continue while a browser suspends game frames.
// Assign only the Zombies, Island or Domination simulation. Room order, settings and kick privileges
// remain with the actual room leader. The relay never simulates enemies.
export const WAVE_TIMEOUT = 5000;

// The substitute must already have the current Island roster. Never
// promote a lobby, a stale rematch or a partial catch-up snapshot.
function islandRunner(room, now) {
  const f = room.final;
  if (!f?.bots || f.result) return room.wave ?? null;
  const host = room.peers.keys().next().value;
  const current = room.wave?.id ?? host;
  let candidate;
  for (const [id, ws] of room.peers) {
    const p = ws.pres;
    if (!ws.botFinals || ws.readyState !== 1 || !room.inMatch.has(id) ||
        p?.m !== f.m || p.lb !== 0 || p.ov !== 0 || !(now - ws.waveFrame < WAVE_TIMEOUT)) continue;
    if (id === current) return room.wave ?? null;
    if (!candidate && Array.isArray(p.bs) && p.bs.length === f.bots.size &&
        new Set(p.bs).size === p.bs.length && p.bs.every(bid => f.bots.has(bid))) candidate = id;
  }
  if (!candidate) return room.wave ?? null;
  return candidate === host ? null : { id: candidate, match: f.m };
}

export function chooseRunner(room, now) {
  if (room.game === 'br') return islandRunner(room, now);
  const peers = room.peers;
  const host = peers.keys().next().value;
  const active = room.wave?.id ?? host;
  const current = peers.get(active);
  const match = room.wave?.match ?? current?.pres?.m;
  if (!Number.isSafeInteger(match) || match < 1) return null;
  const inMatch = p => p?.pres?.m === match && p.pres.lb !== 1 && p.pres.ov !== 1;
  const fresh = p => p.readyState === 1 && now - p.waveFrame < WAVE_TIMEOUT;
  // Leave legacy handoff rules intact. Never elect across match boundaries.
  // Keep the terminal snapshot authoritative until the next match. Clearing
  // the override before relaying it would make peers ignore the scoreboard.
  if (current?.pres?.m === match && current.pres.ov === 1) return room.wave ?? null;
  if (current && !inMatch(current)) return null;
  let candidate;
  for (const [id, peer] of peers) {
    if (!inMatch(peer)) continue;
    if (room.game === 'dom') {
      if (peer.pres.dh !== 1) {
        // Do not start a handoff in mixed rooms. If an older client arrives
        // mid-handoff, wait for the owner to receive the current flags first.
        const owner = peers.get(host);
        if (room.wave && current && (!inMatch(owner) || !fresh(owner) || owner.pres.ds !== 1)) return room.wave;
        return null;
      }
      // A late joiner needs a playable flag snapshot before taking over.
      if (peer.pres.ds !== 1) continue;
    } else if (peer.pres.wh !== 1 || peer.pres.zr !== 1) return null;
    if (!candidate && fresh(peer)) candidate = id;
  }
  if (current && fresh(current)) return room.wave ?? null;
  // Avoid bouncing back to an equally stale owner when every tab sleeps.
  if (room.game === 'dom' && !candidate && current) return room.wave ?? null;
  if (!candidate || candidate === host) return null;
  return { id: candidate, match };
}

export function updateRunner(room, now) {
  if (room.game !== 'zombies' && room.game !== 'dom' && !room.final?.bots) return;
  if (now < room.nextWaveCheck) return;
  room.nextWaveCheck = now + 250;
  const next = chooseRunner(room, now);
  if (next?.id === room.wave?.id && next?.match === room.wave?.match) return;
  room.wave = next;
  const msg = JSON.stringify({ t: 'wave', wave: next });
  for (const peer of room.peers.values()) if (peer.readyState === 1) peer.send(msg);
}
