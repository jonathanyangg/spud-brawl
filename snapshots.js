// Encode each sender once per flush, then batch the rows for each recipient.
// Plain JSON clients stay on the original path. Never use unfiltered hit reports.
import { META, EVENTS, FULL, POSE_BYTES } from './public/snapshot.js';

function field(json) {
  const b = Buffer.allocUnsafe(2 + Buffer.byteLength(json));
  b.writeUInt16LE(b.length - 2);
  b.write(json, 2);
  return b;
}

export function encodeRow(peer, full = false) {
  const { p, yw, pt, cr, sl, ev, ...fields } = peer.state;
  const { slot, team, playerId } = peer;
  // The browser already rounds poses to hundredths. Preserve unfamiliar formats
  // (including older clients) without wrapping large coordinates or angles.
  const values = [p?.[0], p?.[1], p?.[2], yw, pt, cr, sl];
  if (!Array.isArray(p) || p.length !== 3 || !Array.isArray(ev) ||
      !values.every((v, i) => Number.isFinite(v) && Math.abs(v) <= (i === 3 ? 21474836 : 327.67))) {
    if (!full) peer.meta = undefined;
    return Buffer.concat([Buffer.from([slot | FULL, team]), field('["' + playerId + '",' + peer.last + ']')]);
  }
  const pose = Buffer.allocUnsafe(POSE_BYTES);
  pose[0] = slot;
  pose.writeInt8(team, 1);
  pose.writeInt16LE(Math.round(p[0] * 100), 2);
  pose.writeInt16LE(Math.round(p[1] * 100), 4);
  pose.writeInt16LE(Math.round(p[2] * 100), 6);
  pose.writeInt32LE(Math.round(yw * 100), 8);
  pose.writeInt16LE(Math.round(pt * 100), 12);
  pose.writeInt16LE(Math.round(cr * 100), 14);
  pose.writeInt16LE(Math.round(sl * 100), 16);

  const parts = [pose];
  const meta = JSON.stringify([playerId, fields]);
  if (full || meta !== peer.meta) {
    pose[0] |= META;
    parts.push(field(meta));
    if (!full) peer.meta = meta;
  }
  const fresh = full ? ev : ev.filter(e => Number.isFinite(e?.[0]) && e[0] > peer.sentSeq);
  if (fresh.length) {
    pose[0] |= EVENTS;
    parts.push(field(JSON.stringify(fresh)));
    if (!full) for (const e of fresh) peer.sentSeq = Math.max(peer.sentSeq, e[0]);
  }
  return parts.length === 1 ? pose : Buffer.concat(parts);
}

// Once queued on the TCP stream a stale update can't be replaced. Bound the
// backlog and let a stalled client reconnect with a fresh baseline.
export function sendBounded(peer, data) {
  if (peer.readyState !== 1) return;
  if (peer.bufferedAmount > 256 * 1024) peer.terminate();
  else peer.send(data);
}

export function flush(room) {
  if (!room.pending?.size) return;
  clearTimeout(room.timer);
  room.timer = null;
  const rows = [];
  for (const peer of room.pending) {
    try { rows.push([peer, encodeRow(peer)]); }
    catch (e) {
      if (!(e instanceof RangeError)) throw e;
      peer.last = null; peer.terminate(); // unencodable input, e.g. excessive nesting
    }
  }
  room.pending.clear();
  for (const peer of room.peers.values()) {
    if (!peer.compact) continue;
    const batch = [];
    for (const [source, row] of rows) if (source !== peer) batch.push(row);
    if (batch.length) sendBounded(peer, batch.length === 1 ? batch[0] : Buffer.concat(batch));
  }
}

export function publish(room, peer, state, batch = true) {
  const prev = peer.state;
  peer.state = state;
  if (!room.compactCount) { peer.meta = undefined; return; }
  room.pending ??= new Set();
  room.pending.add(peer);
  // Only supersede poses. Flush a new event before it can rotate out of the
  // ring. Do the same for first sight, match starts, deaths and lobby changes.
  if (!batch || room.peers.size <= 3 || !prev || state.m !== prev.m || state.lb !== prev.lb || state.a !== prev.a ||
      state.dd !== prev.dd || state.rd !== prev.rd || state.ov !== prev.ov ||
      // botState clears this pulse as soon as the host sends it.
      (Array.isArray(state.bt) && state.bt.some(bot => bot?.[12] === 1)) ||
      (Array.isArray(state.ev) && state.ev.some(e => Number.isFinite(e?.[0]) && e[0] > peer.sentSeq))) {
    flush(room);
  } else {
    room.timer ??= setTimeout(flush, 8, room);
  }
}
