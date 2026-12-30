// WebSocket pongs can continue while a browser suspends game frames.
// Assign only the wave simulation. Room order, settings and kick privileges
// remain with the actual room leader. The relay never simulates enemies.
export const WAVE_TIMEOUT = 5000;

export function chooseRunner(room, now) {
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
    if (peer.pres.wh !== 1 || peer.pres.zr !== 1) return null;
    if (!candidate && fresh(peer)) candidate = id;
  }
  if (current && fresh(current)) return room.wave ?? null;
  if (!candidate || candidate === host) return null;
  return { id: candidate, match };
}

export function updateRunner(room, now) {
  if (room.game !== 'zombies') return;
  if (now < room.nextWaveCheck) return;
  room.nextWaveCheck = now + 250;
  const next = chooseRunner(room, now);
  if (next?.id === room.wave?.id && next?.match === room.wave?.match) return;
  room.wave = next;
  const msg = JSON.stringify({ t: 'wave', wave: next });
  for (const peer of room.peers.values()) if (peer.readyState === 1) peer.send(msg);
}
